"""API du créateur de visuels (app « Canva ») : designs et images importées du compte connecté.

Un design appartient à son compte propriétaire, qui peut le partager :
  - avec des personnes invitées (DesignAccess), en lecture ou en modification ;
  - par son lien (Design.link_access) : toute personne connectée au site qui a le lien, en lecture ou en modification.
Les photos partagées (SharedPhoto) sont visibles de tout le monde et importées par les admins du site.
Lecture : ouvrir et dupliquer. Modification : en plus, enregistrer (contenu, titre, format). Seul le compte
propriétaire supprime le design et règle le partage. Sans droit, un design répond 404 ; les images importées
restent réservées à leur compte.
"""
import base64
import binascii
import io
import json
import os
import uuid

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.db import transaction
from django.db.models import Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from PIL import Image, ImageOps, UnidentifiedImageError
from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from core.members import is_site_admin

from .models import Design, DesignAccess, Role, SharedPhoto, Upload

#: Designs listés sur l'accueil de l'app (les plus récents)
LIST_LIMIT = 60
#: Contenu d'un design (JSON) : les images importées y sont des liens, pas des fichiers
MAX_DATA_BYTES = 8 * 1024 * 1024
MAX_SIDE = 2400  # px : images importées (export jusqu'en 3×, affiches A4 incluses)
MAX_UPLOAD_BYTES = 30 * 1024 * 1024  # même limite que nginx (client_max_body_size)
THUMB_SIDE = 480
MAX_PAGE_SIDE = 10000


def _name(user):
    return user.get_full_name() or user.get_username()


def design_role(design, user):
    """Droits de `user` sur le design : "owner", "edit", "view" ou None."""
    if design.owner_id == user.id:
        return "owner"
    roles = {design.link_access} - {Design.LinkAccess.NONE}
    access = DesignAccess.objects.filter(design=design, user=user).first()
    if access:
        roles.add(access.role)
    return Role.EDIT if Role.EDIT in roles else (Role.VIEW if roles else None)


def design_for(request, pk, need="view"):
    """Design visible par la personne connectée avec au moins les droits `need` (view < edit < owner), sinon 404
    (pas de droit) ou 403 (lecture seule)."""
    design = Design.objects.select_related("owner").filter(pk=pk).first()
    role = design_role(design, request.user) if design else None
    if role is None:
        raise Http404
    rank = {"view": 0, "edit": 1, "owner": 2}
    if rank[role] < rank[need]:
        raise PermissionDenied("Vous n'avez pas les droits pour faire cela sur ce design.")
    design.role = role
    return design


def design_summary(design, request):
    role = getattr(design, "role", "owner")
    return {
        "id": str(design.id),
        "role": role,
        "owner_name": _name(design.owner) if role != "owner" else None,
        "title": design.title,
        "width": design.width,
        "height": design.height,
        "thumbnail": design.thumbnail.url if design.thumbnail else None,
        "pages": len(design.data.get("pages", [])) if isinstance(design.data, dict) else 0,
        "created_at": design.created_at,
        "updated_at": design.updated_at,
    }


def design_payload(design, request):
    return {**design_summary(design, request), "data": design.data}


def _thumbnail_file(data_url):
    """Miniature envoyée par l'éditeur (« data:image/…;base64,… ») → JPEG de THUMB_SIDE px au plus."""
    if not isinstance(data_url, str) or "," not in data_url or not data_url.startswith("data:image/"):
        raise serializers.ValidationError({"thumbnail": "Miniature invalide."})
    try:
        raw = base64.b64decode(data_url.split(",", 1)[1], validate=True)
        img = Image.open(io.BytesIO(raw))
        img.load()
    except (binascii.Error, ValueError, UnidentifiedImageError, OSError):
        raise serializers.ValidationError({"thumbnail": "Miniature illisible."})
    img = img.convert("RGB")
    img.thumbnail((THUMB_SIDE, THUMB_SIDE))
    buffer = io.BytesIO()
    img.save(buffer, "JPEG", quality=80, optimize=True)
    return ContentFile(buffer.getvalue(), name=f"{uuid.uuid4().hex}.jpg")


class DesignSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=200, required=False, allow_blank=True)
    width = serializers.IntegerField(min_value=1, max_value=MAX_PAGE_SIDE, required=False)
    height = serializers.IntegerField(min_value=1, max_value=MAX_PAGE_SIDE, required=False)
    data = serializers.JSONField(required=False)
    thumbnail = serializers.CharField(required=False, allow_blank=True)

    def validate_data(self, value):
        if isinstance(value, str):
            try:
                value = json.loads(value)
            except ValueError:
                raise serializers.ValidationError("Contenu illisible.")
        if not isinstance(value, dict) or not isinstance(value.get("pages", []), list):
            raise serializers.ValidationError("Contenu invalide.")
        if len(json.dumps(value)) > MAX_DATA_BYTES:
            raise serializers.ValidationError("Design trop lourd : réduisez le nombre de pages ou d'images.")
        return value


def _apply(design, validated):
    for field in ("width", "height", "data"):
        if field in validated:
            setattr(design, field, validated[field])
    if "title" in validated:
        design.title = validated["title"].strip() or "Design sans titre"
    thumb = validated.get("thumbnail")
    if thumb:
        old = design.thumbnail.name if design.thumbnail else None
        design.thumbnail.save(f"{uuid.uuid4().hex}.jpg", _thumbnail_file(thumb), save=False)
        if old:
            design.thumbnail.storage.delete(old)


class DesignsView(APIView):
    """GET : derniers designs du compte (sans leur contenu) · POST : nouveau design."""

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "canva"

    def get(self, request):
        """Designs du compte et designs où il est invité (pas ceux seulement ouverts par leur lien)."""
        shared = dict(DesignAccess.objects.filter(user=request.user).values_list("design_id", "role"))
        designs = (Design.objects.filter(Q(owner=request.user) | Q(pk__in=shared.keys()))
                   .select_related("owner").defer("data")[:LIST_LIMIT])
        out = []
        for d in designs:
            if d.owner_id != request.user.id:
                link = {d.link_access} - {Design.LinkAccess.NONE}
                d.role = Role.EDIT if Role.EDIT in link | {shared[d.pk]} else Role.VIEW
            # Nombre de pages : sans charger tout le contenu, on ne le connaît pas ; l'accueil n'en a pas besoin
            out.append({k: v for k, v in design_summary(d, request).items() if k != "pages"})
        return Response(out)

    def post(self, request):
        serializer = DesignSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        design = Design(owner=request.user)
        design.role = "owner"
        _apply(design, serializer.validated_data)
        design.save()
        return Response(design_payload(design, request), status=status.HTTP_201_CREATED)


class DesignView(APIView):
    """GET : design complet (lecture) · PATCH : enregistrement (titre, format, contenu, miniature ; modification)
    · DELETE (propriétaire)."""

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "canva"

    def get(self, request, pk):
        return Response(design_payload(design_for(request, pk), request))

    def patch(self, request, pk):
        design = design_for(request, pk, need="edit")
        serializer = DesignSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        _apply(design, serializer.validated_data)
        design.save()
        return Response(design_summary(design, request))

    def delete(self, request, pk):
        design = design_for(request, pk, need="owner")
        if design.thumbnail:
            design.thumbnail.delete(save=False)
        design.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class DesignDuplicateView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "canva"

    def post(self, request, pk):
        source = design_for(request, pk)  # lecture suffit : la copie appartient à la personne connectée
        copy = Design(owner=request.user, title=f"{source.title} (copie)"[:200], width=source.width,
                      height=source.height, data=source.data)
        if source.thumbnail:
            source.thumbnail.open("rb")
            copy.thumbnail.save(f"{uuid.uuid4().hex}.jpg", ContentFile(source.thumbnail.read()), save=False)
            source.thumbnail.close()
        copy.save()
        copy.role = "owner"
        return Response(design_summary(copy, request), status=status.HTTP_201_CREATED)


def sharing_payload(design):
    return {
        "link_access": design.link_access,
        "people": [
            {"id": a.user_id, "name": _name(a.user), "role": a.role}
            for a in design.accesses.select_related("user").order_by("created_at")
        ],
    }


class DesignSharingView(APIView):
    """Partage d'un design (propriétaire seulement).

    GET : réglages · PUT {link_access, people: [{id, role}]} : remplace les réglages (une personne absente de la
    liste perd son accès).
    """

    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "canva"

    def get(self, request, pk):
        return Response(sharing_payload(design_for(request, pk, need="owner")))

    def put(self, request, pk):
        design = design_for(request, pk, need="owner")
        link = request.data.get("link_access", design.link_access)
        if link not in Design.LinkAccess.values:
            return Response({"link_access": ["Valeur inconnue."]}, status=status.HTTP_400_BAD_REQUEST)
        people = request.data.get("people", [])
        if not isinstance(people, list):
            return Response({"people": ["Liste attendue."]}, status=status.HTTP_400_BAD_REQUEST)
        wanted = {}
        for p in people:
            try:
                uid, role = int(p["id"]), p.get("role", Role.VIEW)
            except (KeyError, TypeError, ValueError):
                return Response({"people": ["Personne invalide."]}, status=status.HTTP_400_BAD_REQUEST)
            if role not in Role.values:
                return Response({"people": ["Droits inconnus."]}, status=status.HTTP_400_BAD_REQUEST)
            if uid != design.owner_id:
                wanted[uid] = role
        users = set(get_user_model().objects.filter(pk__in=wanted, is_active=True).values_list("pk", flat=True))
        if users != set(wanted):
            return Response({"people": ["Compte inconnu."]}, status=status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            design.link_access = link
            design.save(update_fields=["link_access"])
            design.accesses.exclude(user_id__in=wanted).delete()
            for uid, role in wanted.items():
                DesignAccess.objects.update_or_create(design=design, user_id=uid, defaults={"role": role})
        return Response(sharing_payload(design))


class PeopleView(APIView):
    """GET ?q= : comptes du site à inviter sur un design (nom seulement, 10 au plus)."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        q = request.query_params.get("q", "").strip()
        if len(q) < 2:
            return Response([])
        users = get_user_model().objects.filter(is_active=True).exclude(pk=request.user.pk)
        for word in q.split()[:3]:
            users = users.filter(Q(first_name__icontains=word) | Q(last_name__icontains=word)
                                 | Q(username__icontains=word))
        return Response([{"id": u.pk, "name": _name(u)} for u in users.order_by("first_name", "last_name")[:10]])


def upload_payload(upload):
    return {"id": upload.id, "url": upload.image.url, "width": upload.width, "height": upload.height}


def _shrink(upload):
    """Réoriente l'image (EXIF) et la réduit à MAX_SIDE px ; PNG si elle a de la transparence, sinon JPEG."""
    original = Image.open(upload)
    rotated = original.getexif().get(0x0112, 1) not in (0, 1)  # orientation EXIF
    if not rotated and max(original.size) <= MAX_SIDE and original.format in ("JPEG", "PNG", "WEBP", "GIF"):
        upload.seek(0)
        return ContentFile(upload.read(), name=os.path.basename(upload.name)[-100:]), original.size
    img = ImageOps.exif_transpose(original)
    img.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)
    buffer = io.BytesIO()
    if img.mode in ("RGBA", "LA", "P"):
        img.save(buffer, "PNG", optimize=True)
        ext = ".png"
    else:
        img.convert("RGB").save(buffer, "JPEG", quality=88, optimize=True, progressive=True)
        ext = ".jpg"
    name = os.path.splitext(os.path.basename(upload.name))[0][:80] + ext
    return ContentFile(buffer.getvalue(), name=name), img.size


class UploadSerializer(serializers.Serializer):
    image = serializers.ImageField()

    def validate_image(self, value):
        if value.size > MAX_UPLOAD_BYTES:
            raise serializers.ValidationError("Image trop lourde (30 Mo maximum).")
        return value


class UploadsView(APIView):
    """GET : images importées du compte · POST (multipart, champ « image ») : nouvelle image."""

    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "canva_upload"

    def get(self, request):
        return Response([upload_payload(u) for u in Upload.objects.filter(owner=request.user)[:200]])

    def post(self, request):
        serializer = UploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            content, (width, height) = _shrink(serializer.validated_data["image"])
        except (UnidentifiedImageError, OSError):
            return Response({"image": ["Image illisible."]}, status=status.HTTP_400_BAD_REQUEST)
        upload = Upload(owner=request.user, width=width, height=height)
        upload.image.save(content.name, content, save=False)
        upload.save()
        return Response(upload_payload(upload), status=status.HTTP_201_CREATED)


class UploadView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk):
        upload = get_object_or_404(Upload, pk=pk, owner=request.user)
        upload.image.delete(save=False)
        upload.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


def _store_image(model, file, **fields):
    """Image réduite (voir _shrink) enregistrée dans une nouvelle instance de `model`."""
    content, (width, height) = _shrink(file)
    obj = model(width=width, height=height, **fields)
    obj.image.save(content.name, content, save=False)
    obj.save()
    return obj


class SharedPhotosView(APIView):
    """GET : photos partagées (tout le monde) · POST (multipart, « image ») : nouvelle photo (admins du site)."""

    parser_classes = [MultiPartParser]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "canva_upload"

    def get_permissions(self):
        return [AllowAny()] if self.request.method == "GET" else [IsAuthenticated()]

    def get_throttles(self):
        return [] if self.request.method == "GET" else super().get_throttles()

    def get(self, request):
        return Response([upload_payload(p) for p in SharedPhoto.objects.all()[:500]])

    def post(self, request):
        if not is_site_admin(request.user):
            raise PermissionDenied("Réservé aux admins du site.")
        serializer = UploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            photo = _store_image(SharedPhoto, serializer.validated_data["image"], uploaded_by=request.user)
        except (UnidentifiedImageError, OSError):
            return Response({"image": ["Image illisible."]}, status=status.HTTP_400_BAD_REQUEST)
        return Response(upload_payload(photo), status=status.HTTP_201_CREATED)


class SharedPhotoView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk):
        if not is_site_admin(request.user):
            raise PermissionDenied("Réservé aux admins du site.")
        # Le fichier reste : des designs peuvent encore l'utiliser
        get_object_or_404(SharedPhoto, pk=pk).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
