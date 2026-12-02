import pytest

from core.scoring import (
    CandidateSpec,
    JobSpec,
    Requirement,
    Weights,
    experience_score,
    location_score,
    rank,
    score_candidate,
    skills_score,
)

JOB = JobSpec(
    requirements=(Requirement("python", 5, True), Requirement("django", 3), Requirement("docker", 2)),
    min_years=2,
    ideal_years=5,
    location="Berlin",
    remote_ok=True,
)
W = Weights(6, 3, 1)


def cand(id=1, name="Ann", skills=("python", "django", "docker"), years=5, location="Berlin", remote=False):
    return CandidateSpec(id=id, name=name, skills=frozenset(skills), years=years, location=location,
                         open_to_remote=remote)


@pytest.mark.parametrize("years,expected", [(0, 0), (1, 0.3), (2, 0.6), (3.5, 0.8), (5, 1.0), (10, 1.0)])
def test_experience_curve(years, expected):
    assert experience_score(years, 2, 5) == pytest.approx(expected)


def test_experience_edge_cases():
    assert experience_score(0, 0, 4) == pytest.approx(0.6)
    assert experience_score(3, 3, 3) == 1.0
    assert experience_score(1.5, 3, 3) == pytest.approx(0.3)


def test_skills_score_is_weighted():
    assert skills_score(JOB.requirements, {"python"}) == pytest.approx(0.5)
    assert skills_score(JOB.requirements, {"django", "docker"}) == pytest.approx(0.5)
    with pytest.raises(ValueError):
        skills_score((), {"python"})


def test_location_score():
    assert location_score(JOB, cand(location="  berlin ")) == 1.0
    assert location_score(JOB, cand(location="Paris", remote=True)) == 0.7
    assert location_score(JOB, cand(location="Paris")) == 0.0
    onsite = JobSpec(JOB.requirements, 2, 5, "Berlin", remote_ok=False)
    assert location_score(onsite, cand(location="Paris", remote=True)) == 0.0
    assert location_score(JobSpec(JOB.requirements, 2, 5, ""), cand(location="")) == 0.0


def test_perfect_candidate_scores_100():
    r = score_candidate(JOB, cand(), W)
    assert r["total"] == 100.0
    assert not r["disqualified"]
    assert r["components"]["skills"] == {"score": 1.0, "points": 60.0, "max_points": 60.0}
    assert r["missing_skills"] == []


def test_points_sum_to_total():
    r = score_candidate(JOB, cand(skills=("python", "docker"), years=3, location="Paris", remote=True), Weights(7, 2, 3))
    assert sum(c["points"] for c in r["components"].values()) == pytest.approx(r["total"])
    assert sum(c["max_points"] for c in r["components"].values()) == pytest.approx(100, abs=0.2)


def test_missing_must_have_disqualifies():
    r = score_candidate(JOB, cand(skills=("django", "docker")), W)
    assert r["disqualified"]
    assert r["total"] == 0
    assert "Missing must-have: python" in r["reasons"]
    assert r["components"]["experience"]["points"] == 30.0
    assert r["missing_skills"] == ["python"]


def test_all_zero_weights_raise():
    with pytest.raises(ValueError):
        score_candidate(JOB, cand(), Weights(0, 0, 0))
    with pytest.raises(ValueError):
        rank(JOB, [], Weights(0, 0, 0))


def test_ranking_order():
    results = rank(JOB, [
        cand(1, "Zed", skills=("django",)),                                         # disqualified
        cand(2, "Bob", skills=("python", "django")),                               # 48 + 30 + 10 = 88
        cand(3, "Cat", skills=("python",), location="Paris", remote=True),         # 30 + 30 + 7 = 67
        cand(4, "Amy", skills=("python", "django")),                               # 88, name breaks the tie
        cand(5, "Dan", skills=("python", "django", "docker"), years=1.5, location="Paris"),  # 60 + 13.5 = 73.5
    ], W)
    assert [(r["name"], r["total"]) for r in results] == [
        ("Amy", 88.0), ("Bob", 88.0), ("Dan", 73.5), ("Cat", 67.0), ("Zed", 0.0),
    ]


def test_total_tie_broken_by_skill_points():
    job = JobSpec((Requirement("python", 1),), min_years=2, ideal_years=4)
    skilled = cand(1, "Zed", skills=("python",), years=0)   # 50 skills + 0 experience
    seasoned = cand(2, "Amy", skills=(), years=4)           # 0 skills + 50 experience
    results = rank(job, [seasoned, skilled], Weights(5, 5, 0))
    assert results[0]["total"] == results[1]["total"] == 50.0
    assert [r["name"] for r in results] == ["Zed", "Amy"]
