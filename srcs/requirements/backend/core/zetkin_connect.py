"""Connexion du site à Zetkin (OAuth), faite une fois par un·e admin depuis l'admin Django.

GET /api/zetkin/connect/   → redirige vers la page de connexion Zetkin
GET /api/zetkin/callback/  → retour de Zetkin : le jeton est enregistré (table ZetkinToken), retour à l'admin

L'adresse de retour à déclarer auprès de Zetkin Foundation est <DJANGO_SITE_URL>/api/zetkin/callback/.
Le compte Zetkin utilisé doit pouvoir lire les événements et les formulaires de l'organisation (organisateur·ice).
"""
import secrets
from functools import wraps

from django.contrib import messages
from django.contrib.auth.views import redirect_to_login
from django.shortcuts import redirect
from django.urls import reverse

from . import zetkin_api
from .emails import site_url
from .members import is_site_admin

STATE_KEY = "zetkin_oauth_state"


def _redirect_uri(request):
    return f"{site_url(request)}{reverse('zetkin-callback')}"


def _admin_page():
    return redirect("admin:core_zetkintoken_changelist")


def site_admin_required(view):
    """Comme l'accès à l'admin : connexion par /admin, réservé aux admins du site."""
    @wraps(view)
    def wrapper(request):
        if not (request.user.is_active and is_site_admin(request.user)):
            return redirect_to_login(request.get_full_path(), reverse("admin:login"))
        return view(request)
    return wrapper


@site_admin_required
def connect(request):
    if not zetkin_api.configured():
        messages.error(request, "ZETKIN_CLIENT_ID / ZETKIN_CLIENT_SECRET absents de srcs/.env.")
        return _admin_page()
    state = secrets.token_urlsafe(24)
    request.session[STATE_KEY] = state
    return redirect(zetkin_api.authorize_url(_redirect_uri(request), state))


@site_admin_required
def callback(request):
    state = request.session.pop(STATE_KEY, None)
    if not state or not secrets.compare_digest(state, request.GET.get("state", "")):
        messages.error(request, "Connexion Zetkin refusée (lien expiré) : recommencez.")
        return _admin_page()
    if "code" not in request.GET:
        messages.error(request, f"Connexion Zetkin annulée ({request.GET.get('error', 'pas de code')}).")
        return _admin_page()
    try:
        zetkin_api.exchange_code(request.GET["code"], _redirect_uri(request))
    except Exception as err:  # noqa: BLE001 : message affiché à l'admin
        messages.error(request, f"Connexion Zetkin impossible : {err}")
        return _admin_page()
    messages.success(request, "Zetkin est connecté : inscriptions et réponses aux formulaires relevées chaque heure.")
    return _admin_page()
