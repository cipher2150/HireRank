import time

from django.core.cache import cache
from django.db.models.signals import m2m_changed, post_delete, post_save
from django.dispatch import receiver

from .models import Candidate


def _key(owner_id):
    return f"cand_ver:{owner_id}"


def cand_version(owner_id):
    # Start from a timestamp, not 0, so an evicted counter can never come back to an old value.
    cache.add(_key(owner_id), time.time_ns(), None)
    return cache.get(_key(owner_id), 0)


def bump_cand_version(owner_id):
    key = _key(owner_id)
    if cache.add(key, time.time_ns(), None):
        return
    try:
        cache.incr(key)
    except ValueError:
        cache.set(key, time.time_ns(), None)


@receiver(post_save, sender=Candidate)
@receiver(post_delete, sender=Candidate)
def candidate_changed(sender, instance, **kwargs):
    bump_cand_version(instance.owner_id)


@receiver(m2m_changed, sender=Candidate.skills.through)
def candidate_skills_changed(sender, instance, action, **kwargs):
    if action.startswith("post_") and isinstance(instance, Candidate):
        bump_cand_version(instance.owner_id)
