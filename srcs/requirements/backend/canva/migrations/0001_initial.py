import uuid

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="Design",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("title", models.CharField(default="Design sans titre", max_length=200, verbose_name="titre")),
                ("width", models.PositiveIntegerField(default=1080, verbose_name="largeur (px)")),
                ("height", models.PositiveIntegerField(default=1080, verbose_name="hauteur (px)")),
                ("data", models.JSONField(blank=True, default=dict, verbose_name="contenu")),
                ("thumbnail", models.ImageField(blank=True, upload_to="canva/thumbs/", verbose_name="miniature")),
                ("created_at", models.DateTimeField(auto_now_add=True, verbose_name="créé le")),
                ("updated_at", models.DateTimeField(auto_now=True, verbose_name="modifié le")),
                ("owner", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="canva_designs",
                                            to=settings.AUTH_USER_MODEL, verbose_name="compte")),
            ],
            options={"verbose_name": "design", "verbose_name_plural": "designs", "ordering": ["-updated_at"]},
        ),
        migrations.CreateModel(
            name="Upload",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("image", models.ImageField(upload_to="canva/uploads/%Y/%m/", verbose_name="image")),
                ("width", models.PositiveIntegerField(default=0)),
                ("height", models.PositiveIntegerField(default=0)),
                ("created_at", models.DateTimeField(auto_now_add=True, verbose_name="importée le")),
                ("owner", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="canva_uploads",
                                            to=settings.AUTH_USER_MODEL, verbose_name="compte")),
            ],
            options={"verbose_name": "image importée", "verbose_name_plural": "images importées",
                     "ordering": ["-created_at"]},
        ),
    ]
