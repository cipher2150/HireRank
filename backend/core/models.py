from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import F, Q

WEIGHT_VALIDATORS = [MinValueValidator(0), MaxValueValidator(10)]
YEARS_VALIDATORS = [MinValueValidator(0), MaxValueValidator(50)]


class Skill(models.Model):
    name = models.CharField(max_length=100, unique=True)
    # True for the shared seed list; user-created skills stay private to the users who use them.
    curated = models.BooleanField(default=False)

    def __str__(self):
        return self.name


class SkillAlias(models.Model):
    alias = models.CharField(max_length=100, unique=True)
    skill = models.ForeignKey(Skill, on_delete=models.CASCADE, related_name="aliases")

    def __str__(self):
        return f"{self.alias} -> {self.skill.name}"


class Job(models.Model):
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="jobs")
    title = models.CharField(max_length=200)
    location = models.CharField(max_length=120, blank=True)
    remote_ok = models.BooleanField(default=False)
    min_years = models.DecimalField(max_digits=4, decimal_places=1, default=0, validators=YEARS_VALIDATORS)
    ideal_years = models.DecimalField(max_digits=4, decimal_places=1, default=0, validators=YEARS_VALIDATORS)
    weight_skills = models.PositiveSmallIntegerField(default=6, validators=WEIGHT_VALIDATORS)
    weight_experience = models.PositiveSmallIntegerField(default=3, validators=WEIGHT_VALIDATORS)
    weight_location = models.PositiveSmallIntegerField(default=1, validators=WEIGHT_VALIDATORS)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(condition=Q(ideal_years__gte=F("min_years")), name="job_ideal_gte_min"),
        ]

    def __str__(self):
        return self.title


class JobSkill(models.Model):
    job = models.ForeignKey(Job, on_delete=models.CASCADE)
    skill = models.ForeignKey(Skill, on_delete=models.PROTECT)
    weight = models.PositiveSmallIntegerField(default=3, validators=[MinValueValidator(1), MaxValueValidator(5)])
    must_have = models.BooleanField(default=False)

    class Meta:
        ordering = ["id"]
        constraints = [models.UniqueConstraint(fields=["job", "skill"], name="uniq_job_skill")]
        indexes = [models.Index(fields=["job", "must_have"])]


class Candidate(models.Model):
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="candidates")
    name = models.CharField(max_length=200)
    email = models.EmailField()
    location = models.CharField(max_length=120, blank=True)
    years_experience = models.DecimalField(max_digits=4, decimal_places=1, default=0, validators=YEARS_VALIDATORS)
    open_to_remote = models.BooleanField(default=False)
    skills = models.ManyToManyField(Skill, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name", "id"]
        constraints = [models.UniqueConstraint(fields=["owner", "email"], name="uniq_candidate_owner_email")]
        indexes = [
            models.Index(fields=["owner", "location"]),
            models.Index(fields=["owner", "years_experience"]),
        ]

    def __str__(self):
        return self.name


def clean_skill_name(raw):
    return " ".join(str(raw).split()).lower()


def resolve_skills(raw_names):
    """Map raw skill names to Skill rows: alias first, then canonical name, else create.

    Returns {cleaned_name: Skill}. Constant number of queries regardless of input size.
    """
    wanted = {clean_skill_name(n) for n in raw_names} - {""}
    found = {a.alias: a.skill for a in SkillAlias.objects.filter(alias__in=wanted).select_related("skill")}
    rest = wanted - found.keys()
    found |= {s.name: s for s in Skill.objects.filter(name__in=rest)}
    missing = rest - found.keys()
    if missing:
        Skill.objects.bulk_create([Skill(name=n) for n in missing], ignore_conflicts=True)
        found |= {s.name: s for s in Skill.objects.filter(name__in=missing)}
    return found
