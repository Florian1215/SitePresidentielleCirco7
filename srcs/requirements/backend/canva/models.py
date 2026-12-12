"""Créateur de visuels (app « Canva », canva.<domaine>) : designs et images importées de chaque compte.

Sans compte, l'app garde les designs dans le navigateur ; connecté·e, ils sont enregistrés ici.
"""
import os
import uuid

from django.conf import settings
from django.db import models


class Role(models.TextChoices):
    """Droits sur un design partagé."""

    VIEW = "view", "Lecture"
    EDIT = "edit", "Modification"


class Design(models.Model):
    """Un visuel : une ou plusieurs pages de même format, au format JSON de l'éditeur (Fabric.js)."""

    class LinkAccess(models.TextChoices):
        NONE = "none", "Seulement les personnes invitées"
        VIEW = "view", "Toute personne connectée qui a le lien : lecture"
        EDIT = "edit", "Toute personne connectée qui a le lien : modification"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="canva_designs",
                              verbose_name="compte")
    title = models.CharField("titre", max_length=200, default="Design sans titre")
    width = models.PositiveIntegerField("largeur (px)", default=1080)
    height = models.PositiveIntegerField("hauteur (px)", default=1080)
    #: {"version": 1, "pages": [{"id": …, "json": {…objets Fabric…}}]}
    data = models.JSONField("contenu", default=dict, blank=True)
    thumbnail = models.ImageField("miniature", upload_to="canva/thumbs/", blank=True)
    link_access = models.CharField("accès par le lien", max_length=8, choices=LinkAccess.choices,
                                   default=LinkAccess.NONE)
    created_at = models.DateTimeField("créé le", auto_now_add=True)
    updated_at = models.DateTimeField("modifié le", auto_now=True)

    class Meta:
        ordering = ["-updated_at"]
        verbose_name = "design"
        verbose_name_plural = "designs"

    def __str__(self):
        return self.title


class DesignAccess(models.Model):
    """Personne invitée sur un design, avec ses droits (lecture ou modification)."""

    design = models.ForeignKey(Design, on_delete=models.CASCADE, related_name="accesses", verbose_name="design")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="canva_shared",
                             verbose_name="compte")
    role = models.CharField("droits", max_length=8, choices=Role.choices, default=Role.VIEW)
    created_at = models.DateTimeField("invité·e le", auto_now_add=True)

    class Meta:
        verbose_name = "partage"
        verbose_name_plural = "partages"
        constraints = [models.UniqueConstraint(fields=["design", "user"], name="canva_access_unique")]

    def __str__(self):
        return f"{self.user} → {self.design} ({self.get_role_display()})"


class Upload(models.Model):
    """Image importée dans l'éditeur (onglet « Importer »), réutilisable dans tous ses designs."""

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="canva_uploads",
                              verbose_name="compte")
    image = models.ImageField("image", upload_to="canva/uploads/%Y/%m/")
    width = models.PositiveIntegerField(default=0)
    height = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField("importée le", auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "image importée"
        verbose_name_plural = "images importées"

    def __str__(self):
        return self.image.name


class SharedPhoto(models.Model):
    """Photo mise à disposition de tout le monde dans l'éditeur (onglet « Médias » → Photos), importée par un·e admin."""

    image = models.ImageField("image", upload_to="canva/photos/%Y/%m/")
    width = models.PositiveIntegerField(default=0)
    height = models.PositiveIntegerField(default=0)
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
                                    related_name="canva_shared_photos", verbose_name="importée par")
    created_at = models.DateTimeField("importée le", auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "photo partagée"
        verbose_name_plural = "photos partagées"

    def __str__(self):
        return os.path.basename(self.image.name)
