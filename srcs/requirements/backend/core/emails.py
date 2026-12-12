"""Emails transactionnels du site, envoyés par l'API Brevo (https://developers.brevo.com/reference/sendtransacemail).

Réglages (srcs/.env) : BREVO_API_KEY, BREVO_SENDER_EMAIL, BREVO_SENDER_NAME. Sans clé, aucun email n'est envoyé
(le site fonctionne normalement, un avertissement est écrit dans les logs).

Les envois passent par la tâche Celery core.tasks.send_email (en dehors de la requête, avec nouvelles tentatives),
déclenchée seulement une fois la transaction enregistrée (transaction.on_commit).

  - demande de compte          → email aux organisateur·ices du groupe d'action choisi (voir request_reviewers),
                                 avec les boutons Accepter / Refuser (page /demande/<lien signé> du site)
  - demande de compte acceptée → email à la personne : elle peut se connecter
  - réponse à un formulaire    → email aux gestionnaires des groupes d'action qui affichent ce formulaire
                                 (tâche horaire core.tasks.sync_zetkin_activity)
  - inscriptions aux événements → récapitulatif à 18 h aux gestionnaires de chaque groupe d'action, à la fréquence
                                 choisie par le groupe (tâche core.tasks.send_signup_digests)
  - commentaire de relecture    → email aux auteur·ices de l'article (sauf la personne qui commente)
  - commentaire pris en compte  → email à la personne qui l'a écrit : elle peut relire l'article
"""
import json
import logging
import urllib.error
import urllib.request
from html import escape

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q
from django.template.loader import render_to_string
from django.utils import timezone

logger = logging.getLogger(__name__)

BREVO_URL = "https://api.brevo.com/v3/smtp/email"


class EmailError(Exception):
    """Envoi refusé ou impossible (Brevo injoignable, clé invalide…)."""


def brevo_configured():
    return bool(settings.BREVO_API_KEY and settings.BREVO_SENDER_EMAIL)


def send_now(to_email, to_name, subject, text, html=None):
    """Envoie un email (HTML et sa version texte) à une personne. Lève EmailError en cas d'échec."""
    if not html:
        html = "<html><body>" + "".join(f"<p>{escape(p).replace(chr(10), '<br>')}</p>" for p in text.split("\n\n")) + "</body></html>"
    payload = {
        "sender": {"email": settings.BREVO_SENDER_EMAIL, "name": settings.BREVO_SENDER_NAME or settings.BREVO_SENDER_EMAIL},
        "to": [{"email": to_email, **({"name": to_name} if to_name else {})}],
        "subject": subject,
        "textContent": text,
        "htmlContent": html,
    }
    req = urllib.request.Request(
        BREVO_URL,
        data=json.dumps(payload).encode(),
        headers={"api-key": settings.BREVO_API_KEY, "accept": "application/json", "content-type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            resp.read()
    except urllib.error.HTTPError as err:
        raise EmailError(f"Brevo HTTP {err.code} : {err.read()[:500]!r}") from err
    except (urllib.error.URLError, TimeoutError, OSError) as err:
        raise EmailError(f"Brevo injoignable : {err}") from err


def queue_email(to_email, to_name, subject, text, html=None):
    """Envoi en tâche de fond, après l'enregistrement de la transaction en cours."""
    if not to_email:
        return
    if not brevo_configured():
        logger.warning("Email « %s » non envoyé à %s : BREVO_API_KEY / BREVO_SENDER_EMAIL absents.", subject, to_email)
        return
    from .tasks import send_email

    transaction.on_commit(lambda: send_email.delay(to_email, to_name, subject, text, html))


def site_url(request=None):
    """Adresse publique du site : DJANGO_SITE_URL, sinon celle de la requête."""
    if settings.SITE_URL:
        return settings.SITE_URL.rstrip("/")
    return request.build_absolute_uri("/").rstrip("/") if request is not None else ""


def full_name(user):
    return " ".join(filter(None, (user.first_name, user.last_name))) or user.get_username()


def group_responsibles(group):
    """Comptes responsables d'un groupe d'action : ses gestionnaires, et les admins / super-utilisateur·ices dont
    c'est le groupe (profil), avec ou sans email."""
    from .members import ADMINS_GROUP, MANAGERS_GROUP

    if group is None:
        return get_user_model().objects.none()
    return (
        get_user_model().objects.filter(is_active=True, profile__action_group=group)
        .filter(Q(groups__name=MANAGERS_GROUP) | Q(groups__name=ADMINS_GROUP) | Q(is_superuser=True))
        .select_related("profile").distinct().order_by("pk")
    )


def group_managers(group):
    """Responsables du groupe à qui écrire (group_responsibles avec un email). Un seul compte par adresse, même si
    plusieurs comptes la partagent (ex. super-utilisateur + compte gestionnaire)."""
    return _unique_emails(group_responsibles(group).exclude(email=""))


def site_admins():
    """Admins du site (rôle « admin » ou super-utilisateur·ices) avec un email."""
    from .members import ADMINS_GROUP

    admins = (
        get_user_model().objects.filter(is_active=True).exclude(email="")
        .filter(Q(groups__name=ADMINS_GROUP) | Q(is_superuser=True)).distinct().order_by("pk")
    )
    return _unique_emails(admins)


def _unique_emails(users):
    by_email = {}
    for user in users:
        by_email.setdefault(user.email.lower(), user)
    return list(by_email.values())


def request_reviewers(group):
    """Comptes prévenus d'une demande de compte : seulement les personnes du groupe d'action demandé qui peuvent
    l'accepter (group_managers). Les autres admins ne reçoivent rien (ils voient les demandes sur la page « Membres »).
    Aucun : aucun email."""
    reviewers = group_managers(group)
    if group is not None and not reviewers:
        logger.warning("Demande de compte pour « %s » : aucun·e organisateur·ice avec un email à prévenir.", group)
    return reviewers


def render_html(template, request=None, **context):
    site = site_url(request)
    return render_to_string(f"emails/{template}.html", {
        "site": site, "site_label": site.split("://", 1)[-1], **context,
    })


def notify_registration(user, group, request=None):
    """Nouvelle demande de compte : chaque gestionnaire du groupe d'action (ou admin) reçoit les informations de la
    personne et deux boutons, Accepter / Refuser, avec un lien signé qui lui est propre (voir members.request_token)."""
    from .members import request_token

    site = site_url(request)
    group_name = group.name if group else "Aucun groupe d'action"
    subject = "Nouvelle demande d'inscription"
    for reviewer in request_reviewers(group):
        url = f"{site}/demande/{request_token(user, reviewer)}"
        accept_url, refuse_url = f"{url}?action=accepter", f"{url}?action=refuser"
        text = (
            f"{subject}\n\n{full_name(user)}\n{user.email}\n{group_name}\n\n"
            f"Accepter : {accept_url}\nRefuser : {refuse_url}"
        )
        html = render_html("registration", request, subject=subject, member=user, group_name=group_name,
                           accept_url=accept_url, refuse_url=refuse_url,
                           preheader=f"{full_name(user)} · {group_name}")
        queue_email(reviewer.email, full_name(reviewer), subject, text, html)


def notify_account_accepted(user, request=None):
    """Demande acceptée : la personne peut maintenant se connecter."""
    url = f"{site_url(request)}/connexion"
    subject = "Votre compte est validé"
    text = f"Bienvenue {user.first_name} !\n\nVotre compte est validé.\n\nSe connecter : {url}"
    html = render_html("accepted", request, subject=subject, member=user, login_url=url,
                       preheader="Vous pouvez maintenant vous connecter.")
    queue_email(user.email, full_name(user), subject, text, html)


def _when(dt):
    return timezone.localtime(dt).strftime("%d/%m/%Y à %H:%M") if dt else ""


def notify_survey_submission(submission, recipients, group_names, zetkin_url=""):
    """Nouvelle réponse à un formulaire « Je m'engage » : un email à chaque responsable (comptes du site)."""
    title = submission.survey_title or f"formulaire {submission.survey_id}"
    subject = f"Nouvelle réponse au formulaire « {title} »"
    who = submission.name or "Une personne (anonyme)"
    groups = ", ".join(group_names)
    text = "\n\n".join(filter(None, [
        subject,
        "\n".join(filter(None, [who, submission.email, groups])),
        f"Envoyée le {_when(submission.submitted_at)}" if submission.submitted_at else "",
        f"Voir dans Zetkin : {zetkin_url}" if zetkin_url else "",
    ]))
    html = render_html("survey_submission", subject=subject, submission=submission, who=who, form_title=title,
                       group_names=groups, submitted=_when(submission.submitted_at), zetkin_url=zetkin_url,
                       preheader=f"{who} · {title}")
    for user in recipients:
        queue_email(user.email, full_name(user), subject, text, html)


def send_signup_digest(group, recipients, events, period_label):
    """Récapitulatif des inscriptions : `events` = [(ZetkinEvent, [EventSignup nouvelles], total d'inscrit·es)]."""
    count = sum(len(signups) for _, signups, _ in events)
    subject = (f"{count} nouvelle inscription à vos événements" if count == 1
               else f"{count} nouvelles inscriptions à vos événements")
    lines = [subject, f"{group.name} · {period_label}"]
    rows = []
    for event, signups, total in events:
        date = timezone.localtime(event.start).strftime("%d/%m/%Y %H:%M")
        people = [" · ".join(filter(None, (s.name or f"Personne {s.person_id}", s.email, s.phone))) for s in signups]
        lines.append(f"{event.title} — {date}\n{total} inscrit·es au total\n" + "\n".join(f"- {p}" for p in people))
        rows.append({"event": event, "date": date, "signups": signups, "total": total})
    html = render_html("signup_digest", subject=subject, group=group, period_label=period_label, rows=rows,
                       preheader=f"{group.name} · {period_label}")
    for user in recipients:
        queue_email(user.email, full_name(user), subject, "\n\n".join(lines), html)


def _comment_excerpt(text, limit=600):
    text = text.strip()
    return text if len(text) <= limit else text[:limit].rsplit(" ", 1)[0] + "…"


def notify_review_comment(comment, request=None):
    """Nouveau commentaire de relecture : un email à chaque auteur·ice de l'article (compte créateur et
    co-signataires), sauf la personne qui vient de commenter."""
    article = comment.article
    commenter = full_name(comment.author) if comment.author else "Quelqu'un"
    url = f"{site_url(request)}/blog/{article.slug}#commentaires"
    subject = f"Nouveau commentaire sur « {article.title} »"
    excerpt = _comment_excerpt(comment.text)
    text = (
        f"{commenter} a laissé un commentaire de relecture sur votre article « {article.title} » :\n\n"
        f"{excerpt}\n\nVoir le commentaire : {url}"
    )
    html = render_html("review_comment", request, subject=subject, commenter=commenter, article=article,
                       excerpt=excerpt, url=url, preheader=f"{commenter} : {excerpt[:90]}")
    signers = [article.author, *article.authors.all()]
    recipients = _unique_emails(u for u in signers if u and u.is_active and u.email and u.pk != comment.author_id)
    for user in recipients:
        queue_email(user.email, full_name(user), subject, text, html)


def notify_review_comment_done(comment, by, request=None):
    """Commentaire marqué « pris en compte » : la personne qui l'a écrit est invitée à relire l'article."""
    reviewer = comment.author
    if reviewer is None or not reviewer.is_active or not reviewer.email or reviewer.pk == by.pk:
        return
    article = comment.article
    who = full_name(by)
    url = f"{site_url(request)}/blog/{article.slug}#commentaires"
    subject = f"Votre commentaire sur « {article.title} » a été pris en compte"
    excerpt = _comment_excerpt(comment.text)
    text = (
        f"{who}, auteur·ice de l'article « {article.title} », a pris en compte votre commentaire :\n\n"
        f"{excerpt}\n\nRegardez si l'article vous convient maintenant : {url}"
    )
    html = render_html("review_comment_done", request, subject=subject, who=who, article=article,
                       excerpt=excerpt, url=url, preheader="Regardez si l'article vous convient maintenant.")
    queue_email(reviewer.email, full_name(reviewer), subject, text, html)
