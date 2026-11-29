"""API Zetkin avec connexion : inscriptions aux événements et réponses aux formulaires (données non publiques).

Contrairement à l'agenda (core/zetkin.py, flux public), ces données demandent le compte d'un·e organisateur·ice.
Connexion OAuth 2 (comme le SDK officiel zetkin.js) :
  1. application enregistrée auprès de Zetkin Foundation (info@zetkin.org) → ZETKIN_CLIENT_ID / ZETKIN_CLIENT_SECRET,
     avec comme adresse de retour <site>/api/zetkin/callback/
  2. une seule fois, un·e admin du site clique « Connecter Zetkin » dans l'admin (/api/zetkin/connect/) et se connecte
     à Zetkin avec un compte organisateur·ice de l'organisation : le jeton est enregistré (table ZetkinToken)
  3. ensuite, la tâche horaire renouvelle le jeton toute seule (refresh_token)
Sans identifiants ou sans connexion, rien n'est relevé (avertissement dans les logs), le reste du site fonctionne.
"""
import base64
import json
import logging
import urllib.error
import urllib.parse
import urllib.request
from datetime import timedelta

from django.conf import settings
from django.utils import timezone

from .zetkin import USER_AGENT

logger = logging.getLogger(__name__)


class ZetkinAuthError(Exception):
    """Pas de connexion à Zetkin utilisable : identifiants absents, jamais connecté, ou connexion révoquée."""


def configured():
    return bool(settings.ZETKIN_CLIENT_ID and settings.ZETKIN_CLIENT_SECRET)


def authorize_url(redirect_uri, state):
    query = urllib.parse.urlencode({
        "response_type": "code", "client_id": settings.ZETKIN_CLIENT_ID,
        "redirect_uri": redirect_uri, "state": state, "scope": "",
    })
    return f"{settings.ZETKIN_API_URL}/oauth/authorize/?{query}"


def _token_request(fields):
    """POST sur /oauth/token/ (identifiants de l'application en HTTP Basic, comme client-oauth2)."""
    credentials = base64.b64encode(f"{settings.ZETKIN_CLIENT_ID}:{settings.ZETKIN_CLIENT_SECRET}".encode()).decode()
    request = urllib.request.Request(
        f"{settings.ZETKIN_API_URL}/oauth/token/",
        data=urllib.parse.urlencode(fields).encode(),
        headers={"Authorization": f"Basic {credentials}", "Content-Type": "application/x-www-form-urlencoded",
                 "Accept": "application/json", "User-Agent": USER_AGENT},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return json.loads(response.read())
    except urllib.error.HTTPError as err:
        body = err.read()[:300]
        if err.code in (400, 401):
            raise ZetkinAuthError(f"Zetkin refuse la connexion ({err.code}) : {body!r}") from err
        raise


def _store(data, token=None):
    from .models import ZetkinToken

    token = token or ZetkinToken.objects.first() or ZetkinToken()
    token.access_token = data["access_token"]
    # Zetkin peut ne pas renvoyer de nouveau refresh_token : on garde l'ancien
    token.refresh_token = data.get("refresh_token") or token.refresh_token
    expires_in = data.get("expires_in")
    token.expires_at = timezone.now() + timedelta(seconds=int(expires_in)) if expires_in else None
    token.save()
    return token


def exchange_code(code, redirect_uri):
    """Retour de la page de connexion Zetkin : échange le code contre un jeton, enregistré en base."""
    return _store(_token_request({"grant_type": "authorization_code", "code": code, "redirect_uri": redirect_uri}))


def _refresh(token):
    if not token.refresh_token:
        raise ZetkinAuthError("Connexion Zetkin expirée : reconnectez-la depuis l'admin (« Connecter Zetkin »).")
    return _store(_token_request({"grant_type": "refresh_token", "refresh_token": token.refresh_token}), token)


def _current_token():
    from .models import ZetkinToken

    if not configured():
        raise ZetkinAuthError("ZETKIN_CLIENT_ID / ZETKIN_CLIENT_SECRET absents.")
    token = ZetkinToken.objects.first()
    if token is None:
        raise ZetkinAuthError("Zetkin n'est pas connecté : admin → « Connecter Zetkin ».")
    if token.expires_at and token.expires_at <= timezone.now() + timedelta(minutes=2):
        token = _refresh(token)
    return token


def get(path):
    """GET authentifié sur l'API Zetkin (chemin relatif à l'organisation : « surveys/12/submissions »).
    Renvoie le contenu de « data ». Jeton refusé : renouvelé une fois, puis ZetkinAuthError."""
    url = f"{settings.ZETKIN_API_URL}/orgs/{settings.ZETKIN_ORG_ID}/{path}"
    token = _current_token()
    for attempt in range(2):
        request = urllib.request.Request(url, headers={
            "Authorization": f"Bearer {token.access_token}", "Accept": "application/json", "User-Agent": USER_AGENT,
        })
        try:
            with urllib.request.urlopen(request, timeout=20) as response:
                return json.loads(response.read())["data"]
        except urllib.error.HTTPError as err:
            if err.code == 401 and attempt == 0:
                token = _refresh(token)
                continue
            if err.code in (401, 403):
                raise ZetkinAuthError(f"Zetkin refuse l'accès à {path} ({err.code}).") from err
            raise


def _person_name(p):
    return " ".join(filter(None, ((p.get("first_name") or "").strip(), (p.get("last_name") or "").strip()))) \
        or (p.get("name") or "").strip()


def fetch_event_signups(action_id):
    """Personnes inscrites à un événement : {id de la personne: {"name", "email", "phone"}}.
    Zetkin distingue les « réponses » (la personne s'est inscrite, pas encore placée) et les participant·es
    (placé·es par un·e organisateur·ice) : les deux comptent comme inscrit·es."""
    people = {}
    for r in get(f"actions/{action_id}/responses"):
        person = r.get("person") or {}
        pid = person.get("id") or r.get("id")
        if pid:
            people[int(pid)] = {"name": _person_name(person), "email": "", "phone": ""}
    for p in get(f"actions/{action_id}/participants"):
        if p.get("id") and not p.get("cancelled"):
            people[int(p["id"])] = {"name": _person_name(p), "email": (p.get("email") or "").strip(),
                                    "phone": (p.get("phone") or "").strip()}
    return people


def fetch_survey_submissions(survey_id):
    """Réponses à un formulaire : [{"id", "survey_id", "survey_title", "name", "email", "submitted"}]."""
    submissions = []
    for s in get(f"surveys/{survey_id}/submissions"):
        respondent = s.get("respondent") or {}
        survey = s.get("survey") or {}
        submissions.append({
            "id": int(s["id"]),
            "survey_id": int(survey.get("id") or survey_id),
            "survey_title": (survey.get("title") or "").strip(),
            "name": _person_name(respondent),
            "email": (respondent.get("email") or "").strip(),
            "submitted": s.get("submitted"),
        })
    return submissions
