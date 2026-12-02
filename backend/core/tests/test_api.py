import time
from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.db import connection, reset_queries
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from core.models import Candidate, Job

pytestmark = pytest.mark.django_db


def make_candidate(api, **overrides):
    data = {
        "name": "Ann Lee", "email": "ann@example.com", "location": "Berlin",
        "years_experience": 4, "open_to_remote": True, "skills": ["Python", "JS"],
    } | overrides
    res = api.post("/api/candidates/", data, format="json")
    assert res.status_code == 201, res.data
    return res.data


def upload(api, text, name="c.csv"):
    f = SimpleUploadedFile(name, text.encode(), content_type="text/csv")
    return api.post("/api/candidates/import/", {"file": f}, format="multipart")


CSV_HEADER = "name,email,location,years_experience,skills,open_to_remote\n"


def csv_rows(n, start=0):
    return CSV_HEADER + "".join(
        f"Person {i},p{i}@example.com,Berlin,{i % 10},python;JS;k8s,true\n" for i in range(start, start + n)
    )


# --- health / auth -------------------------------------------------------------------------------

def test_health_needs_no_auth():
    assert APIClient().get("/api/health/").json() == {"status": "ok"}


def test_endpoints_require_auth():
    client = APIClient()
    for url in ["/api/jobs/", "/api/candidates/", "/api/skills/"]:
        assert client.get(url).status_code == 401


def test_guest_login_seeds_demo_fast():
    started = time.perf_counter()
    res = APIClient().post("/api/auth/guest/")
    elapsed = time.perf_counter() - started
    assert res.status_code == 201
    assert elapsed < 1.0
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Token {res.json()['token']}")
    jobs = client.get("/api/jobs/").json()
    assert len(jobs) == 3
    assert client.get("/api/candidates/").json()["count"] == 40
    ranking = client.get(f"/api/jobs/{jobs[0]['id']}/ranking/").json()
    assert ranking["meta"]["count"] == 40
    results = ranking["results"]
    assert not results[0]["disqualified"] and results[-1]["disqualified"]
    assert results[0]["total"] >= results[1]["total"]


def test_guest_login_is_throttled():
    client = APIClient()
    codes = [client.post("/api/auth/guest/").status_code for _ in range(11)]
    assert codes[:10] == [201] * 10
    assert codes[10] == 429


# --- skills --------------------------------------------------------------------------------------

def test_skill_autocomplete_matches_aliases(api):
    names = [s["name"] for s in api.get("/api/skills/?search=k8s").json()]
    assert names == ["kubernetes"]
    assert "javascript" in [s["name"] for s in api.get("/api/skills/?search=java").json()]
    assert len(api.get("/api/skills/").json()) == 20


def test_alias_js_matches_javascript(api, job):
    cand = make_candidate(api, skills=["JS", "  PYTHON "])
    assert cand["skills"] == ["javascript", "python"]
    result = api.get(f"/api/jobs/{job['id']}/ranking/").json()["results"][0]
    assert result["matched_skills"] == ["python", "javascript"]


# --- jobs ----------------------------------------------------------------------------------------

def test_job_requirements_are_normalized(job):
    assert job["requirements"] == [
        {"skill": "python", "weight": 5, "must_have": True},
        {"skill": "javascript", "weight": 3, "must_have": False},
    ]
    assert (job["weight_skills"], job["weight_experience"], job["weight_location"]) == (6, 3, 1)


def test_job_validation_errors_are_per_field(api):
    res = api.post("/api/jobs/", {
        "title": "", "min_years": 5, "ideal_years": 2, "requirements": [{"skill": "py", "weight": 9}],
    }, format="json")
    assert res.status_code == 400
    assert "title" in res.data
    assert "weight" in res.data["requirements"][0]

    res = api.post("/api/jobs/", {
        "title": "X", "min_years": 5, "ideal_years": 2, "requirements": [{"skill": "py", "weight": 3}],
    }, format="json")
    assert res.status_code == 400 and "ideal_years" in res.data

    res = api.post("/api/jobs/", {"title": "X", "requirements": []}, format="json")
    assert res.status_code == 400 and "requirements" in res.data

    res = api.post("/api/jobs/", {
        "title": "X", "requirements": [{"skill": "py", "weight": 3}, {"skill": "Python", "weight": 2}],
    }, format="json")
    assert res.status_code == 400 and "Duplicate skill: python." in res.data["requirements"]
    assert not Job.objects.exists()


def test_job_weights_cannot_all_be_zero(api, job):
    res = api.patch(f"/api/jobs/{job['id']}/", {
        "weight_skills": 0, "weight_experience": 0, "weight_location": 0,
    }, format="json")
    assert res.status_code == 400


def test_changing_requirements_bumps_updated_at(api, job):
    res = api.patch(f"/api/jobs/{job['id']}/", {
        "requirements": [{"skill": "Django", "weight": 4, "must_have": False}],
    }, format="json")
    assert res.status_code == 200
    assert res.data["requirements"] == [{"skill": "django", "weight": 4, "must_have": False}]
    assert res.data["updated_at"] > job["updated_at"]


def test_job_delete(api, job):
    assert api.delete(f"/api/jobs/{job['id']}/").status_code == 204
    assert api.get("/api/jobs/").json() == []


# --- candidates ----------------------------------------------------------------------------------

def test_candidate_crud_search_and_pagination(api):
    c = make_candidate(api)
    assert api.post("/api/candidates/", {
        "name": "Dup", "email": "ANN@example.com", "years_experience": 1,
    }, format="json").data["email"] == ["A candidate with this email already exists."]

    res = api.patch(f"/api/candidates/{c['id']}/", {"skills": ["k8s"]}, format="json")
    assert res.data["skills"] == ["kubernetes"]
    assert api.get("/api/candidates/?search=kubernetes").json()["count"] == 1
    assert api.get("/api/candidates/?search=nobody").json()["count"] == 0

    for i in range(30):
        make_candidate(api, name=f"P{i:02}", email=f"p{i}@example.com", skills=[])
    page = api.get("/api/candidates/?ordering=-name").json()
    assert page["count"] == 31 and len(page["results"]) == 25
    assert page["results"][0]["name"] == "P29"

    assert api.delete(f"/api/candidates/{c['id']}/").status_code == 204
    assert api.get("/api/candidates/").json()["count"] == 30


def test_candidate_years_validated(api):
    res = api.post("/api/candidates/", {"name": "X", "email": "x@example.com", "years_experience": 51},
                   format="json")
    assert res.status_code == 400 and "years_experience" in res.data


# --- isolation -----------------------------------------------------------------------------------

def test_users_cannot_see_or_change_each_others_data(api, other_api, job):
    cand = make_candidate(api, skills=["secret-internal-tool"])
    jid, cid = job["id"], cand["id"]

    assert other_api.get("/api/jobs/").json() == []
    assert other_api.get("/api/candidates/").json()["count"] == 0
    for method, url in [
        ("get", f"/api/jobs/{jid}/"), ("patch", f"/api/jobs/{jid}/"), ("delete", f"/api/jobs/{jid}/"),
        ("get", f"/api/jobs/{jid}/ranking/"),
        ("get", f"/api/candidates/{cid}/"), ("patch", f"/api/candidates/{cid}/"),
        ("delete", f"/api/candidates/{cid}/"),
    ]:
        assert getattr(other_api, method)(url, {}, format="json").status_code == 404, (method, url)
    assert other_api.get("/api/skills/?search=secret").json() == []
    assert api.get("/api/skills/?search=secret").json()[0]["name"] == "secret-internal-tool"

    # Same email in another account is a separate candidate; import must not touch alice's row.
    assert upload(other_api, CSV_HEADER + "Bob's Ann,ann@example.com,Paris,1,go,false\n").json()["created"] == 1
    assert Candidate.objects.get(owner=api.user).name == "Ann Lee"
    assert Job.objects.get(id=jid).owner == api.user


# --- CSV import ----------------------------------------------------------------------------------

def test_csv_import_upserts_and_reports_row_errors(api):
    make_candidate(api, email="p1@example.com", name="Old Name")
    text = csv_rows(3) + "Bad,not-an-email,Berlin,abc,python,maybe\n" + "Dup,p0@example.com,Berlin,1,,false\n"
    res = upload(api, text)
    assert res.status_code == 200
    body = res.json()
    assert (body["created"], body["updated"]) == (2, 1)
    assert [e["row"] for e in body["errors"]] == [4, 5]
    assert set(body["errors"][0]["errors"]) == {"email", "years_experience", "open_to_remote"}

    updated = api.get("/api/candidates/?search=p1@example.com").json()["results"][0]
    assert updated["name"] == "Person 1"
    assert updated["skills"] == ["javascript", "kubernetes", "python"]


def test_csv_import_rejects_bad_files(api):
    assert upload(api, "name,email\nA,a@example.com\n").status_code == 400
    assert upload(api, csv_rows(1001)).status_code == 400
    assert upload(api, CSV_HEADER + "x" * (1024 * 1024)).status_code == 400
    assert api.post("/api/candidates/import/", {}, format="multipart").status_code == 400


def test_csv_import_uses_constant_queries(api):
    # Test-client requests reset connection.queries_log, so reset before measuring for real counts.
    reset_queries()
    with CaptureQueriesContext(connection) as small:
        upload(api, csv_rows(5))
    n_small = len(small)
    reset_queries()
    with CaptureQueriesContext(connection) as large:
        assert upload(api, csv_rows(50, start=100)).json()["created"] == 50
    assert len(large) == n_small > 0


# --- ranking: weights, caching, query count -------------------------------------------------------

def test_ranking_weights_override_and_validation(api, job):
    make_candidate(api)
    url = f"/api/jobs/{job['id']}/ranking/"
    assert api.get(url).json()["meta"]["weights"] == {"skills": 6, "experience": 3, "location": 1}
    res = api.get(url + "?skills=10&experience=0&location=0").json()
    assert res["meta"]["weights"] == {"skills": 10, "experience": 0, "location": 0}
    assert res["results"][0]["total"] == 100.0
    assert api.get(url + "?skills=11").status_code == 400
    assert api.get(url + "?skills=abc").status_code == 400
    assert api.get(url + "?skills=0&experience=0&location=0").status_code == 400


def test_ranking_cache_hit_and_invalidation(api, job):
    cand = make_candidate(api)
    url = f"/api/jobs/{job['id']}/ranking/"
    assert api.get(url).json()["meta"]["cache"] == "miss"
    assert api.get(url).json()["meta"]["cache"] == "hit"
    assert api.get(url + "?skills=5").json()["meta"]["cache"] == "miss"

    api.patch(f"/api/candidates/{cand['id']}/", {"years_experience": 1}, format="json")
    assert api.get(url).json()["meta"]["cache"] == "miss"
    assert api.get(url).json()["meta"]["cache"] == "hit"

    api.patch(f"/api/candidates/{cand['id']}/", {"skills": ["go"]}, format="json")
    assert api.get(url).json()["meta"]["cache"] == "miss"

    api.patch(f"/api/jobs/{job['id']}/", {"title": "Renamed"}, format="json")
    assert api.get(url).json()["meta"]["cache"] == "miss"

    upload(api, csv_rows(2))
    res = api.get(url).json()
    assert res["meta"]["cache"] == "miss" and res["meta"]["count"] == 3

    api.delete(f"/api/candidates/{cand['id']}/")
    assert api.get(url).json()["meta"]["count"] == 2


def test_ranking_query_count_is_constant(api, job, django_assert_num_queries):
    url = f"/api/jobs/{job['id']}/ranking/"
    upload(api, csv_rows(5))
    reset_queries()
    with CaptureQueriesContext(connection) as small:
        assert api.get(url).json()["meta"]["count"] == 5
    n_small = len(small)  # captured_queries is read lazily from the live log, so freeze it now
    assert n_small > 0
    upload(api, csv_rows(45, start=100))
    reset_queries()
    with django_assert_num_queries(n_small):
        meta = api.get(url).json()["meta"]
    assert (meta["count"], meta["cache"]) == (50, "miss")


# --- management commands -------------------------------------------------------------------------

def test_seed_demo_and_cleanup_guests_commands():
    call_command("seed_demo", "--username", "demo")
    demo = get_user_model().objects.get(username="demo")
    assert demo.jobs.count() == 3 and demo.candidates.count() == 40

    old = get_user_model().objects.create(username="guest_old")
    get_user_model().objects.filter(pk=old.pk).update(date_joined=timezone.now() - timedelta(hours=30))
    call_command("seed_demo", "--username", "guest_old")
    get_user_model().objects.create(username="guest_new")

    call_command("cleanup_guests", "--hours", "24")
    assert set(get_user_model().objects.values_list("username", flat=True)) == {"demo", "guest_new"}
    assert not Candidate.objects.filter(owner_id=old.pk).exists()
