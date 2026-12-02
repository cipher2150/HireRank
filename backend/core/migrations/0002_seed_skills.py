from django.db import migrations

SKILLS = [
    "python", "javascript", "typescript", "react", "react native", "redux", "node.js", "html", "css",
    "django", "django rest framework", "graphql", "postgresql", "mysql", "mongodb", "redis", "sql",
    "docker", "kubernetes", "terraform", "aws", "gcp", "azure", "linux", "ci/cd", "git",
    "java", "go", "kotlin", "swift", "spark", "airflow", "kafka", "dbt", "pandas",
]

ALIASES = {
    "js": "javascript",
    "ts": "typescript",
    "reactjs": "react",
    "react.js": "react",
    "py": "python",
    "k8s": "kubernetes",
    "postgres": "postgresql",
    "google cloud": "gcp",
    "drf": "django rest framework",
    "rn": "react native",
    "node": "node.js",
    "nodejs": "node.js",
    "golang": "go",
    "amazon web services": "aws",
    "pyspark": "spark",
}


def seed(apps, schema_editor):
    Skill = apps.get_model("core", "Skill")
    SkillAlias = apps.get_model("core", "SkillAlias")
    for name in SKILLS:
        Skill.objects.update_or_create(name=name, defaults={"curated": True})
    by_name = {s.name: s for s in Skill.objects.filter(name__in=SKILLS)}
    for alias, name in ALIASES.items():
        SkillAlias.objects.update_or_create(alias=alias, defaults={"skill": by_name[name]})


def unseed(apps, schema_editor):
    apps.get_model("core", "SkillAlias").objects.filter(alias__in=ALIASES).delete()


class Migration(migrations.Migration):
    dependencies = [("core", "0001_initial")]
    operations = [migrations.RunPython(seed, unseed)]
