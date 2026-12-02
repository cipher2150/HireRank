from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("jobs", views.JobViewSet, basename="job")
router.register("candidates", views.CandidateViewSet, basename="candidate")

urlpatterns = [
    path("health/", views.health),
    path("auth/guest/", views.guest_login),
    path("skills/", views.skills),
    path("", include(router.urls)),
]
