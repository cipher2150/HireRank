import random

from django.db import transaction

from .models import Candidate, Job, JobSkill, clean_skill_name, resolve_skills
from .signals import bump_cand_version

JOBS = [
    {
        "title": "Full-Stack Engineer (React/Django)",
        "location": "Berlin",
        "remote_ok": True,
        "min_years": 2,
        "ideal_years": 5,
        "requirements": [
            ("react", 5, True), ("django", 5, False), ("typescript", 4, False),
            ("postgresql", 3, False), ("docker", 2, False), ("aws", 2, False),
        ],
    },
    {
        "title": "Data Engineer",
        "location": "London",
        "remote_ok": False,
        "min_years": 3,
        "ideal_years": 6,
        "weights": (5, 4, 1),
        "requirements": [
            ("python", 5, True), ("sql", 5, False), ("spark", 4, False), ("airflow", 4, False),
            ("kafka", 3, False), ("aws", 3, False), ("dbt", 2, False),
        ],
    },
    {
        "title": "React Native Developer",
        "location": "Bangalore",
        "remote_ok": True,
        "min_years": 1,
        "ideal_years": 4,
        "requirements": [
            ("react native", 5, True), ("javascript", 4, False), ("typescript", 4, False),
            ("redux", 2, False), ("graphql", 2, False), ("swift", 1, False), ("kotlin", 1, False),
        ],
    },
]

FIRST = [
    "Aisha", "Ben", "Chen", "Diego", "Elena", "Farah", "Gabriel", "Hana", "Ivan", "Jasmine",
    "Kofi", "Lena", "Mateo", "Nadia", "Omar", "Priya", "Quinn", "Rosa", "Sven", "Tara",
]
LAST = [
    "Ahmed", "Becker", "Costa", "Dubois", "Eriksen", "Fischer", "Garcia", "Haddad", "Iyer", "Jensen",
    "Kim", "Lopez", "Mensah", "Novak", "Okafor", "Patel", "Rossi", "Schmidt", "Tanaka", "Wong",
]
CITIES = ["Berlin", "London", "Bangalore", "Amsterdam", "Lisbon", "New York", "Toronto", "Munich"]

# Each profile: core skills (each kept 80% of the time, spelled as one of the variants) + optional extras.
# Spellings mix canonical names and aliases ("JS", "k8s", "reactjs") to exercise normalization.
PROFILES = {
    "fullstack": ([("React", "reactjs", "React.js"), ("Django", "django"), ("TypeScript", "TS")],
                  ["DRF", "Postgres", "Docker", "AWS", "Node.js", "CSS", "JS"]),
    "frontend": ([("React", "React.js"), ("JavaScript", "JS"), ("TypeScript", "TS")],
                 ["HTML", "CSS", "Redux", "GraphQL", "Node.js", "Django"]),
    "data": ([("Python", "py"), ("SQL",), ("Spark", "PySpark")],
             ["Airflow", "Kafka", "dbt", "Pandas", "AWS", "Google Cloud"]),
    "mobile": ([("React Native", "RN"), ("JavaScript", "JS")],
               ["TS", "Redux", "Swift", "Kotlin", "GraphQL"]),
    "devops": ([("Docker",), ("Kubernetes", "k8s")],
               ["Terraform", "AWS", "GCP", "Linux", "Python", "Go", "CI/CD", "Postgres"]),
}


def _people():
    rng = random.Random(42)
    names = rng.sample([(f, la) for f in FIRST for la in LAST], 40)
    profiles = list(PROFILES)
    people = []
    for i, (first, last) in enumerate(names):
        core, extras = PROFILES[profiles[i % len(profiles)]]
        skills = [rng.choice(variants) for variants in core if rng.random() < 0.8]
        skills += rng.sample(extras, rng.randint(1, 4))
        people.append({
            "name": f"{first} {last}",
            "email": f"{first}.{last}@example.com".lower(),
            "location": rng.choice(CITIES),
            "years_experience": rng.choice([0.5, 1, 1.5, 2, 3, 3.5, 4, 5, 6, 7, 8, 10, 12]),
            "open_to_remote": rng.random() < 0.6,
            "skills": skills,
        })
    return people


@transaction.atomic
def seed_demo(user):
    people = _people()
    skills = resolve_skills(
        [name for j in JOBS for name, _, _ in j["requirements"]] + [s for p in people for s in p["skills"]]
    )

    jobs = Job.objects.bulk_create([
        Job(
            owner=user, title=j["title"], location=j["location"], remote_ok=j["remote_ok"],
            min_years=j["min_years"], ideal_years=j["ideal_years"],
            **dict(zip(("weight_skills", "weight_experience", "weight_location"), j.get("weights", (6, 3, 1)))),
        )
        for j in JOBS
    ])
    JobSkill.objects.bulk_create([
        JobSkill(job=job, skill=skills[name], weight=w, must_have=must)
        for job, spec in zip(jobs, JOBS)
        for name, w, must in spec["requirements"]
    ])

    candidates = Candidate.objects.bulk_create([
        Candidate(owner=user, **{k: v for k, v in p.items() if k != "skills"}) for p in people
    ])
    through = Candidate.skills.through
    through.objects.bulk_create([
        through(candidate_id=c.id, skill_id=sid)
        for c, p in zip(candidates, people)
        for sid in {skills[clean_skill_name(s)].id for s in p["skills"]}
    ])
    bump_cand_version(user.id)
    return jobs, candidates
