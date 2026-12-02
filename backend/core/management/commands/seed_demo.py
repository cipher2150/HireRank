from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

from core.demo import seed_demo


class Command(BaseCommand):
    help = "Create demo jobs and candidates for a user (created if missing)."

    def add_arguments(self, parser):
        parser.add_argument("--username", required=True)

    def handle(self, *args, username, **options):
        user, created = get_user_model().objects.get_or_create(username=username)
        if created:
            user.set_unusable_password()
            user.save()
        if user.jobs.exists() or user.candidates.exists():
            raise CommandError(f"User {username!r} already has data; refusing to seed twice.")
        jobs, candidates = seed_demo(user)
        self.stdout.write(self.style.SUCCESS(f"Seeded {len(jobs)} jobs and {len(candidates)} candidates for {username}."))
