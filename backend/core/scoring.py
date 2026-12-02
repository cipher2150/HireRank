"""Candidate-job scoring. Pure functions over plain dataclasses: no database access."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Requirement:
    skill: str
    weight: int
    must_have: bool = False


@dataclass(frozen=True)
class JobSpec:
    requirements: tuple[Requirement, ...]
    min_years: float
    ideal_years: float
    location: str = ""
    remote_ok: bool = False


@dataclass(frozen=True)
class CandidateSpec:
    id: int
    name: str
    skills: frozenset[str]
    years: float
    location: str = ""
    open_to_remote: bool = False


@dataclass(frozen=True)
class Weights:
    skills: int
    experience: int
    location: int

    @property
    def total(self):
        return self.skills + self.experience + self.location


def skills_score(requirements, candidate_skills):
    if not requirements:
        raise ValueError("A job must have at least one requirement.")
    total = sum(r.weight for r in requirements)
    matched = sum(r.weight for r in requirements if r.skill in candidate_skills)
    return matched / total


def experience_score(years, min_years, ideal_years):
    if years >= ideal_years:
        return 1.0
    if years < min_years:
        return 0.6 * years / min_years
    return 0.6 + 0.4 * (years - min_years) / (ideal_years - min_years)


def _city(value):
    return " ".join(value.split()).casefold()


def location_score(job, candidate):
    if _city(job.location) and _city(job.location) == _city(candidate.location):
        return 1.0
    if job.remote_ok and candidate.open_to_remote:
        return 0.7
    return 0.0


def score_candidate(job, candidate, weights):
    validate(job, weights)
    scores = {
        "skills": skills_score(job.requirements, candidate.skills),
        "experience": experience_score(candidate.years, job.min_years, job.ideal_years),
        "location": location_score(job, candidate),
    }
    components = {}
    for name, score in scores.items():
        w = getattr(weights, name)
        components[name] = {
            "score": round(score, 4),
            "points": round(100 * w * score / weights.total, 1),
            "max_points": round(100 * w / weights.total, 1),
        }
    total = round(sum(c["points"] for c in components.values()), 1)

    matched = [r.skill for r in job.requirements if r.skill in candidate.skills]
    missing = [r.skill for r in job.requirements if r.skill not in candidate.skills]
    missing_must = [r.skill for r in job.requirements if r.must_have and r.skill not in candidate.skills]

    reasons = [f"Missing must-have: {s}" for s in missing_must]
    reasons.append(f"Matched {len(matched)} of {len(job.requirements)} required skills")
    reasons.append(_experience_reason(candidate.years, job.min_years, job.ideal_years))
    reasons.append(_location_reason(job, candidate, scores["location"]))

    return {
        "id": candidate.id,
        "name": candidate.name,
        "total": 0.0 if missing_must else total,
        "disqualified": bool(missing_must),
        "components": components,
        "matched_skills": matched,
        "missing_skills": missing,
        "reasons": reasons,
    }


def _experience_reason(years, min_years, ideal_years):
    if years >= ideal_years:
        return f"{years:g} years of experience meets the ideal of {ideal_years:g}"
    if years < min_years:
        return f"{years:g} years of experience is below the minimum of {min_years:g}"
    return f"{years:g} years of experience is between the minimum {min_years:g} and ideal {ideal_years:g}"


def _location_reason(job, candidate, score):
    if score == 1.0:
        return f"Located in {job.location}"
    if score > 0:
        return "Remote match: job allows remote and candidate is open to it"
    return "Location does not match and remote is not possible"


def validate(job, weights):
    if weights.total <= 0:
        raise ValueError("Weights must not all be zero.")
    if not job.requirements:
        raise ValueError("A job must have at least one requirement.")


def rank(job, candidates, weights):
    validate(job, weights)
    results = [score_candidate(job, c, weights) for c in candidates]
    results.sort(
        key=lambda r: (r["disqualified"], -r["total"], -r["components"]["skills"]["points"], r["name"].casefold())
    )
    return results
