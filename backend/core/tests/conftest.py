import pytest
from django.contrib.auth import get_user_model
from django.core.cache import cache
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient


@pytest.fixture(autouse=True)
def _clear_cache():
    cache.clear()
    yield
    cache.clear()


def _client_for(username):
    user = get_user_model().objects.create(username=username)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.create(user=user).key}")
    client.user = user
    return client


@pytest.fixture
def api(db):
    return _client_for("alice")


@pytest.fixture
def other_api(db):
    return _client_for("bob")


@pytest.fixture
def job(api):
    res = api.post("/api/jobs/", {
        "title": "Backend Engineer",
        "location": "Berlin",
        "remote_ok": True,
        "min_years": 2,
        "ideal_years": 5,
        "requirements": [
            {"skill": "Python", "weight": 5, "must_have": True},
            {"skill": "JavaScript", "weight": 3, "must_have": False},
        ],
    }, format="json")
    assert res.status_code == 201, res.data
    return res.data
