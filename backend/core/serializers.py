from django.db import transaction
from rest_framework import serializers

from .models import Candidate, Job, JobSkill, Skill, clean_skill_name, resolve_skills


class SkillSerializer(serializers.ModelSerializer):
    class Meta:
        model = Skill
        fields = ["id", "name"]


class RequirementSerializer(serializers.Serializer):
    skill = serializers.CharField(max_length=100)
    weight = serializers.IntegerField(min_value=1, max_value=5)
    must_have = serializers.BooleanField(default=False)


class JobSerializer(serializers.ModelSerializer):
    requirements = RequirementSerializer(many=True, source="jobskill_set")

    class Meta:
        model = Job
        fields = [
            "id", "title", "location", "remote_ok", "min_years", "ideal_years",
            "weight_skills", "weight_experience", "weight_location",
            "requirements", "created_at", "updated_at",
        ]
        read_only_fields = ["created_at", "updated_at"]

    def validate_requirements(self, value):
        if not value:
            raise serializers.ValidationError("Add at least one requirement.")
        return value

    def validate(self, attrs):
        def current(field):
            return attrs.get(field, getattr(self.instance, field, Job._meta.get_field(field).default))

        if current("ideal_years") < current("min_years"):
            raise serializers.ValidationError({"ideal_years": ["Ideal years must be at least the minimum years."]})
        if current("weight_skills") + current("weight_experience") + current("weight_location") <= 0:
            raise serializers.ValidationError({"weight_skills": ["At least one weight must be above zero."]})
        return attrs

    def _write_requirements(self, job, reqs):
        skills = resolve_skills(r["skill"] for r in reqs)
        rows, seen = [], set()
        for r in reqs:
            skill = skills[clean_skill_name(r["skill"])]
            if skill.id in seen:
                raise serializers.ValidationError({"requirements": [f"Duplicate skill: {skill.name}."]})
            seen.add(skill.id)
            rows.append(JobSkill(job=job, skill=skill, weight=r["weight"], must_have=r["must_have"]))
        JobSkill.objects.filter(job=job).delete()
        JobSkill.objects.bulk_create(rows)

    @transaction.atomic
    def create(self, validated_data):
        reqs = validated_data.pop("jobskill_set")
        job = Job.objects.create(**validated_data)
        self._write_requirements(job, reqs)
        return job

    @transaction.atomic
    def update(self, instance, validated_data):
        reqs = validated_data.pop("jobskill_set", None)
        if reqs is not None:
            self._write_requirements(instance, reqs)
        # Saving even when only requirements changed bumps updated_at, which keys the ranking cache.
        instance = super().update(instance, validated_data)
        if hasattr(instance, "_prefetched_objects_cache"):
            instance._prefetched_objects_cache.clear()
        return instance


class CandidateSerializer(serializers.ModelSerializer):
    skills = serializers.ListField(
        child=serializers.CharField(max_length=100), max_length=100, required=False, write_only=True
    )

    class Meta:
        model = Candidate
        fields = [
            "id", "name", "email", "location", "years_experience", "open_to_remote",
            "skills", "created_at", "updated_at",
        ]
        read_only_fields = ["created_at", "updated_at"]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["skills"] = sorted(s.name for s in instance.skills.all())
        return data

    def validate_email(self, value):
        value = value.lower()
        qs = Candidate.objects.filter(owner=self.context["request"].user, email=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("A candidate with this email already exists.")
        return value

    @transaction.atomic
    def create(self, validated_data):
        names = validated_data.pop("skills", [])
        candidate = Candidate.objects.create(**validated_data)
        candidate.skills.set(resolve_skills(names).values())
        return candidate

    @transaction.atomic
    def update(self, instance, validated_data):
        names = validated_data.pop("skills", None)
        instance = super().update(instance, validated_data)
        if names is not None:
            instance.skills.set(resolve_skills(names).values())
        if hasattr(instance, "_prefetched_objects_cache"):
            instance._prefetched_objects_cache.clear()
        return instance


class CsvRowSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=200)
    email = serializers.EmailField()
    location = serializers.CharField(max_length=120, allow_blank=True, required=False, default="")
    years_experience = serializers.DecimalField(max_digits=4, decimal_places=1, min_value=0, max_value=50)
    skills = serializers.CharField(allow_blank=True, required=False, default="")
    open_to_remote = serializers.BooleanField(required=False, default=False)

    def validate_email(self, value):
        return value.lower()

    def validate_skills(self, value):
        names = [n for n in (clean_skill_name(s) for s in value.split(";")) if n]
        if any(len(n) > 100 for n in names):
            raise serializers.ValidationError("Each skill must be at most 100 characters.")
        return names


class WeightsSerializer(serializers.Serializer):
    skills = serializers.IntegerField(min_value=0, max_value=10, required=False)
    experience = serializers.IntegerField(min_value=0, max_value=10, required=False)
    location = serializers.IntegerField(min_value=0, max_value=10, required=False)
