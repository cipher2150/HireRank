import csv
import hashlib
import io
import json
import secrets
import time

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import filters, status, viewsets
from rest_framework.authtoken.models import Token
from rest_framework.decorators import action, api_view, authentication_classes, permission_classes, throttle_classes
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle

from . import scoring
from .demo import seed_demo
from .models import Candidate, Job, Skill, resolve_skills
from .serializers import CandidateSerializer, CsvRowSerializer, JobSerializer, SkillSerializer, WeightsSerializer
from .signals import bump_cand_version, cand_version

RANKING_LIMIT = 1000
CSV_MAX_BYTES = 1024 * 1024
CSV_MAX_ROWS = 1000
CSV_COLUMNS = ["name", "email", "location", "years_experience", "skills", "open_to_remote"]


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def health(request):
    return Response({"status": "ok"})


class GuestThrottle(AnonRateThrottle):
    scope = "guest"


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([GuestThrottle])
def guest_login(request):
    with transaction.atomic():
        user = get_user_model()(username=f"guest_{secrets.token_hex(6)}")
        user.set_unusable_password()
        user.save()
        seed_demo(user)
        token = Token.objects.create(user=user)
    return Response({"token": token.key}, status=status.HTTP_201_CREATED)


@api_view(["GET"])
def skills(request):
    q = request.query_params.get("search", "").strip().lower()
    user = request.user
    qs = Skill.objects.filter(
        Q(curated=True) | Q(candidate__owner=user) | Q(jobskill__job__owner=user)
    )
    if q:
        qs = qs.filter(Q(name__icontains=q) | Q(aliases__alias__icontains=q))
    ids = qs.values("id").distinct()
    return Response(SkillSerializer(Skill.objects.filter(id__in=ids).order_by("name")[:20], many=True).data)


class JobViewSet(viewsets.ModelViewSet):
    serializer_class = JobSerializer

    def get_queryset(self):
        return Job.objects.filter(owner=self.request.user).prefetch_related("jobskill_set__skill")

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)

    @action(detail=True, methods=["get"])
    def ranking(self, request, pk=None):
        started = time.perf_counter()
        job = self.get_object()
        params = WeightsSerializer(data=request.query_params)
        params.is_valid(raise_exception=True)
        weights = scoring.Weights(
            skills=params.validated_data.get("skills", job.weight_skills),
            experience=params.validated_data.get("experience", job.weight_experience),
            location=params.validated_data.get("location", job.weight_location),
        )
        spec = scoring.JobSpec(
            requirements=tuple(
                scoring.Requirement(js.skill.name, js.weight, js.must_have) for js in job.jobskill_set.all()
            ),
            min_years=float(job.min_years),
            ideal_years=float(job.ideal_years),
            location=job.location,
            remote_ok=job.remote_ok,
        )
        try:
            scoring.validate(spec, weights)
        except ValueError as exc:
            raise ValidationError({"weights": [str(exc)]}) from exc

        weights_dict = {"skills": weights.skills, "experience": weights.experience, "location": weights.location}
        digest = hashlib.sha1(json.dumps(sorted(weights_dict.items())).encode()).hexdigest()[:12]
        key = f"rank:{job.id}:{job.updated_at.timestamp()}:{cand_version(request.user.id)}:{digest}"

        results = cache.get(key)
        hit = results is not None
        if not hit:
            candidates = (
                Candidate.objects.filter(owner=request.user).prefetch_related("skills").order_by("id")[:RANKING_LIMIT]
            )
            specs = [
                scoring.CandidateSpec(
                    id=c.id,
                    name=c.name,
                    skills=frozenset(s.name for s in c.skills.all()),
                    years=float(c.years_experience),
                    location=c.location,
                    open_to_remote=c.open_to_remote,
                )
                for c in candidates
            ]
            results = scoring.rank(spec, specs, weights)
            cache.set(key, results, 60 * 60)

        return Response({
            "results": results,
            "meta": {
                "cache": "hit" if hit else "miss",
                "ms": round((time.perf_counter() - started) * 1000, 2),
                "count": len(results),
                "weights": weights_dict,
            },
        })


class CandidatePagination(PageNumberPagination):
    page_size = 25


class CandidateViewSet(viewsets.ModelViewSet):
    serializer_class = CandidateSerializer
    pagination_class = CandidatePagination
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ["name", "email", "skills__name"]
    ordering_fields = ["name", "email", "location", "years_experience", "open_to_remote", "created_at"]
    ordering = ["name", "id"]

    def get_queryset(self):
        return Candidate.objects.filter(owner=self.request.user).prefetch_related("skills")

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)

    @action(detail=False, methods=["post"], url_path="import", parser_classes=[MultiPartParser])
    def import_csv(self, request):
        upload = request.FILES.get("file")
        if upload is None:
            raise ValidationError({"file": ["Upload a CSV file."]})
        if upload.size > CSV_MAX_BYTES:
            raise ValidationError({"file": ["File is larger than 1 MB."]})
        try:
            text = upload.read().decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise ValidationError({"file": ["File must be UTF-8 encoded."]}) from exc

        reader = csv.DictReader(io.StringIO(text))
        missing = [c for c in CSV_COLUMNS if c not in (reader.fieldnames or [])]
        if missing:
            raise ValidationError({"file": [f"Missing columns: {', '.join(missing)}."]})
        rows = list(reader)
        if len(rows) > CSV_MAX_ROWS:
            raise ValidationError({"file": [f"At most {CSV_MAX_ROWS} rows are allowed."]})

        valid, errors, seen = [], [], set()
        for i, row in enumerate(rows, start=1):
            ser = CsvRowSerializer(data={k: (v or "").strip() for k, v in row.items() if k in CSV_COLUMNS})
            if not ser.is_valid():
                errors.append({"row": i, "errors": ser.errors})
            elif ser.validated_data["email"] in seen:
                errors.append({"row": i, "errors": {"email": ["Duplicate email in this file."]}})
            else:
                seen.add(ser.validated_data["email"])
                valid.append(ser.validated_data)

        created, updated = self._upsert(request.user, valid)
        return Response({"created": created, "updated": updated, "errors": errors})

    @staticmethod
    def _upsert(user, rows):
        if not rows:
            return 0, 0
        fields = ["name", "location", "years_experience", "open_to_remote"]
        skills = resolve_skills(n for r in rows for n in r["skills"])
        with transaction.atomic():
            existing = {c.email: c for c in Candidate.objects.filter(owner=user, email__in=[r["email"] for r in rows])}
            to_create, to_update = [], []
            for r in rows:
                cand = existing.get(r["email"])
                if cand is None:
                    cand = Candidate(owner=user, email=r["email"])
                    to_create.append(cand)
                else:
                    to_update.append(cand)
                for f in fields:
                    setattr(cand, f, r[f])
                r["obj"] = cand
            Candidate.objects.bulk_create(to_create)
            # bulk_update skips auto_now, so set updated_at explicitly.
            now = timezone.now()
            for c in to_update:
                c.updated_at = now
            Candidate.objects.bulk_update(to_update, fields + ["updated_at"])

            through = Candidate.skills.through
            through.objects.filter(candidate__in=to_update).delete()
            through.objects.bulk_create(
                [
                    through(candidate_id=r["obj"].id, skill_id=sid)
                    for r in rows
                    for sid in {skills[n].id for n in r["skills"]}
                ]
            )
        # Bulk operations fire no signals, so invalidate cached rankings by hand.
        bump_cand_version(user.id)
        return len(to_create), len(to_update)
