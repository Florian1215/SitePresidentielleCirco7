"""Notifications aux groupes d'action : réponses aux formulaires et inscriptions aux événements (données Zetkin).

sync_activity (toutes les heures, tâche core.tasks.sync_zetkin_activity)
  - formulaires : pour chaque formulaire « Je m'engage » (table SignupForm, dans chaque langue), lit ses réponses dans Zetkin.
    Chaque nouvelle réponse → un email aux gestionnaires des groupes d'action dont la page affiche ce formulaire
    (groupes de la ville du formulaire), sauf celles et ceux qui ont coupé ces emails. Formulaire par défaut, ou ville sans gestionnaire → admins du site.
  - événements : pour chaque événement à venir de l'agenda, enregistre les personnes inscrites (table EventSignup).
    Pas d'email ici : elles partent dans le récapitulatif.
  Pas d'envoi de l'historique : une réponse n'est signalée que si elle a été envoyée après la connexion à Zetkin
  et après le dernier changement du formulaire (7 jours au plus) ; au tout premier relevé des inscriptions,
  celles qui existent déjà sont enregistrées sans entrer dans un récapitulatif.

send_digests (à 18 h, tâche core.tasks.send_signup_digests)
  Pour chaque gestionnaire de groupe d'action, selon la fréquence choisie sur son compte (tous les jours, tous les
  3 jours, chaque semaine, jamais) : un email avec les personnes inscrites depuis son dernier récapitulatif aux
  événements de la ville de son groupe. Rien de nouveau : pas d'email.
Les deux réglages (emails des réponses, fréquence du récapitulatif) sont propres à chaque compte (MemberProfile).
"""
import logging
import re
from datetime import datetime, timedelta, timezone as dt_timezone

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from . import zetkin_api
from .emails import group_managers, notify_survey_submission, send_signup_digest, site_admins
from .models import ActionGroup, EventSignup, SignupForm, SurveySubmission, ZetkinEvent, ZetkinToken

logger = logging.getLogger(__name__)

SURVEY_ID = re.compile(r"/surveys/(\d+)")
#: Réponse plus ancienne : enregistrée sans email (ex. relevé interrompu plusieurs jours)
MAX_SUBMISSION_AGE = timedelta(days=7)


def survey_id(url):
    match = SURVEY_ID.search(url or "")
    return int(match.group(1)) if match else None


def _parse_dt(value):
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if timezone.is_aware(dt) else dt.replace(tzinfo=dt_timezone.utc)


def groups_by_city():
    """Groupes d'action affichés, par ville de leur agenda (en minuscules)."""
    by_city = {}
    for group in ActionGroup.objects.filter(is_active=True):
        city = group.calendar_city
        if city:
            by_city.setdefault(city.casefold(), []).append(group)
    return by_city


def wants_survey_emails(user):
    profile = getattr(user, "profile", None)
    return profile is None or profile.survey_emails  # admin sans profil : prévenu·e


def survey_recipients(form, by_city):
    """Groupes qui affichent ce formulaire et comptes à prévenir : leurs gestionnaires qui veulent ces emails
    (réglage de chaque compte). Aucun gestionnaire dans ces groupes → admins du site. Le formulaire par défaut
    s'affiche sur les pages de beaucoup de groupes : on ne sait pas lequel a amené la personne → admins du site."""
    groups = by_city.get(form.city.casefold(), []) if form.city else []
    managers, seen = [], set()
    for group in groups:
        for user in group_managers(group):
            if user.email.lower() not in seen:
                seen.add(user.email.lower())
                managers.append(user)
    if not managers:
        managers = site_admins()
    names = [g.name for g in groups] or ([form.city] if form.city else ["Formulaire par défaut"])
    return [u for u in managers if wants_survey_emails(u)], names


def survey_link(survey, campaigns):
    campaign = campaigns.get(survey)
    if not campaign:
        return ""
    return f"https://app.zetkin.org/organize/{settings.ZETKIN_ORG_ID}/projects/{campaign}/surveys/{survey}"


def sync_submissions():
    forms = {}
    for form in SignupForm.objects.all():
        for url in form.all_urls():  # formulaire de chaque langue (français, anglais, allemand)
            sid = survey_id(url)
            if sid:
                forms.setdefault(sid, form)  # même formulaire pour deux villes : la première
    if not forms:
        return {"submissions": 0, "notified": 0}
    try:
        campaigns = {int(s["id"]): (s.get("campaign") or {}).get("id") for s in zetkin_api.get("surveys")}
    except zetkin_api.ZetkinAuthError:
        raise
    except Exception:  # lien « Voir dans Zetkin » seulement : facultatif
        campaigns = {}
    by_city = groups_by_city()
    now = timezone.now()
    connected = ZetkinToken.objects.values_list("created_at", flat=True).first() or now
    new = notified = 0
    for sid, form in forms.items():
        try:
            submissions = zetkin_api.fetch_survey_submissions(sid)
        except zetkin_api.ZetkinAuthError:
            raise
        except Exception:
            logger.exception("Réponses du formulaire Zetkin %s illisibles", sid)
            continue
        since = max(connected, form.updated_at, now - MAX_SUBMISSION_AGE)
        known = set(SurveySubmission.objects.filter(zetkin_id__in=[s["id"] for s in submissions])
                    .values_list("zetkin_id", flat=True))
        for s in submissions:
            if s["id"] in known:
                continue
            submitted = _parse_dt(s["submitted"])
            recent = submitted is not None and submitted > since
            with transaction.atomic():
                row = SurveySubmission.objects.create(
                    zetkin_id=s["id"], survey_id=s["survey_id"], survey_title=s["survey_title"][:300],
                    name=s["name"][:200], email=s["email"][:254], submitted_at=submitted,
                    notified=not recent,
                )
                new += 1
                if not row.notified:
                    recipients, names = survey_recipients(form, by_city)
                    notify_survey_submission(row, recipients, names, survey_link(sid, campaigns))
                    row.notified = True
                    row.save(update_fields=["notified"])
                    notified += 1
    return {"submissions": new, "notified": notified}


def sync_signups():
    token = ZetkinToken.objects.first()
    first_time = token is not None and token.signups_synced_at is None
    now = timezone.now()
    added = removed = 0
    for event in ZetkinEvent.objects.upcoming():
        try:
            people = zetkin_api.fetch_event_signups(event.zetkin_id)
        except zetkin_api.ZetkinAuthError:
            raise
        except Exception:
            logger.exception("Inscrit·es de l'événement Zetkin %s illisibles", event.zetkin_id)
            continue
        with transaction.atomic():
            known = {s.person_id: s for s in event.signups.all()}
            for pid, person in people.items():
                fields = {"name": person["name"][:200], "email": person["email"][:254], "phone": person["phone"][:60]}
                signup = known.get(pid)
                if signup is None:
                    EventSignup.objects.create(event=event, person_id=pid, seen_at=now, initial=first_time, **fields)
                    added += 1
                else:
                    # Email ou téléphone connus plus tard (personne placée comme participante) : mis à jour
                    changed = [k for k, v in fields.items() if v and getattr(signup, k) != v]
                    if changed:
                        for k in changed:
                            setattr(signup, k, fields[k])
                        signup.save(update_fields=changed)
            gone = [pid for pid in known if pid not in people]
            if gone:
                removed += event.signups.filter(person_id__in=gone).delete()[0]
    if token is not None:
        ZetkinToken.objects.filter(pk=token.pk).update(signups_synced_at=now)
    return {"signups_added": added, "signups_removed": removed}


def sync_activity():
    """Relevé horaire. Zetkin pas connecté : avertissement et rien d'autre (pas de nouvelle tentative)."""
    try:
        return {**sync_submissions(), **sync_signups()}
    except zetkin_api.ZetkinAuthError as err:
        logger.warning("Relevé Zetkin (inscriptions, formulaires) impossible : %s", err)
        return None


PERIOD_LABELS = {1: "depuis hier", 3: "ces trois derniers jours", 7: "cette semaine"}


def digest_due(profile, today):
    days = profile.signup_digest_days
    if not days:
        return False
    if profile.signup_digest_sent_at is None:
        return True
    return (today - timezone.localdate(profile.signup_digest_sent_at)).days >= days


def send_digests(now=None):
    """Un récapitulatif par gestionnaire, à la fréquence choisie sur son compte, pour les événements de la ville
    de son groupe d'action. Renvoie le nombre d'emails envoyés."""
    now = now or timezone.now()
    today = timezone.localdate(now)
    sent = 0
    for group in ActionGroup.objects.filter(is_active=True):
        city = group.calendar_city
        if not city:
            continue
        for user in group_managers(group):
            profile = user.profile
            if not digest_due(profile, today):
                continue
            since = profile.signup_digest_sent_at or now - timedelta(days=profile.signup_digest_days)
            signups = (EventSignup.objects.filter(initial=False, seen_at__gt=since, seen_at__lte=now,
                                                  event__city__iexact=city)
                       .select_related("event").order_by("event__start", "seen_at"))
            events = {}
            for s in signups:
                events.setdefault(s.event, []).append(s)
            if events:
                rows = [(e, people, e.signups.count()) for e, people in events.items()]
                send_signup_digest(group, [user], rows, PERIOD_LABELS.get(profile.signup_digest_days, ""))
                sent += 1
            profile.signup_digest_sent_at = now
            profile.save(update_fields=["signup_digest_sent_at"])
    return sent
