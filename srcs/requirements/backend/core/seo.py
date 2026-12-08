"""Référencement : robots.txt et sitemap.xml, servis à la racine du site (nginx : requirements/nginx/conf/common.conf).

Le sitemap liste les pages publiques, les pages des groupes d'action et les articles publiés. Chaque page existe en
trois langues : en français sans paramètre, en anglais et en allemand avec ?lang=en|de (lu par l'application) ; les
versions sont reliées par des balises hreflang.
"""

from xml.sax.saxutils import escape, quoteattr

from django.http import HttpResponse
from django.views import View

from blog.models import Article
from blog.share import site_url

from .models import ActionGroup

#: Pages fixes de l'application React (voir frontend/src/App.tsx), de la plus importante à la moins importante
STATIC_PAGES = [
    ("/", "1.0"),
    ("/programme", "0.9"),
    ("/inscription-listes-electorales", "0.9"),
    ("/circonscription", "0.8"),
    ("/blog", "0.8"),
    ("/impot-universel", "0.7"),
    ("/je-soutiens", "0.7"),
    ("/mentions-legales", "0.1"),
]
LANGS = ("fr", "en", "de")

#: Espaces réservés aux comptes, outils et API : rien à indexer
DISALLOW = [
    "/api/",
    "/admin/",
    "/redaction/",
    "/connexion",
    "/mot-de-passe/",
    "/demande/",
    "/blog/ecrire",
    "/blog/affiche",
    "/blog/*/modifier",
    "/groupes/*/affiche",
]


class RobotsView(View):
    def get(self, request):
        lines = ["User-agent: *", *(f"Disallow: {path}" for path in DISALLOW), "", f"Sitemap: {site_url(request)}/sitemap.xml", ""]
        return HttpResponse("\n".join(lines), content_type="text/plain; charset=utf-8")


def lang_url(loc, lang):
    """Adresse d'une page dans une langue : le français sans paramètre (langue par défaut), sinon ?lang=en|de."""
    return loc if lang == "fr" else f"{loc}?lang={lang}"


def _url(base, path, lastmod=None, priority=None):
    """Une page dans ses trois langues : une entrée par langue, chacune avec les liens hreflang vers les autres."""
    loc = base + path
    alternates = "".join(
        f'\n    <xhtml:link rel="alternate" hreflang="{lang}" href={quoteattr(lang_url(loc, lang))}/>' for lang in LANGS
    )
    alternates += f'\n    <xhtml:link rel="alternate" hreflang="x-default" href={quoteattr(loc)}/>'
    extra = ""
    if lastmod:
        extra += f"\n    <lastmod>{lastmod.date().isoformat()}</lastmod>"
    if priority:
        extra += f"\n    <priority>{priority}</priority>"
    return "\n".join(
        f"  <url>\n    <loc>{escape(lang_url(loc, lang))}</loc>{extra}{alternates}\n  </url>" for lang in LANGS
    )


class SitemapView(View):
    def get(self, request):
        base = site_url(request)
        urls = [_url(base, path, priority=priority) for path, priority in STATIC_PAGES]
        # Groupes d'action affichés sur la carte (les groupes de quartier de Berlin n'ont pas de page à eux)
        for slug in ActionGroup.objects.filter(is_active=True, parent__isnull=True).exclude(slug="").values_list("slug", flat=True):
            urls.append(_url(base, f"/groupes/{slug}", priority="0.6"))
        # Articles publiés : un article n'existe que dans sa langue, sans variantes
        for slug, updated in (
            Article.objects.filter(status=Article.Status.PUBLISHED).order_by("-published_at").values_list("slug", "updated_at")
        ):
            urls.append(f"  <url>\n    <loc>{escape(f'{base}/blog/{slug}')}</loc>\n    <lastmod>{updated.date().isoformat()}</lastmod>\n    <priority>0.6</priority>\n  </url>")
        xml = (
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
            + "\n".join(urls)
            + "\n</urlset>\n"
        )
        return HttpResponse(xml, content_type="application/xml; charset=utf-8")
