from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path

from blog.share import ArticleShareView
from core.seo import RobotsView, SitemapView

admin.site.site_header = "Administration — 7e circonscription des Français·es de l'étranger"
admin.site.site_title = "Administration LFI 7e circo"
admin.site.index_title = "Gestion du site"

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("core.urls")),
    path("api/", include("blog.urls")),
    path("api/", include("canva.urls")),
    # Aperçu des liens d'articles pour les robots des réseaux (nginx y renvoie /blog/<slug>)
    path("api/share/articles/<slug:slug>/", ArticleShareView.as_view(), name="article-share"),
    # Référencement (nginx envoie /robots.txt et /sitemap.xml ici)
    path("robots.txt", RobotsView.as_view(), name="robots"),
    path("sitemap.xml", SitemapView.as_view(), name="sitemap"),
]

# En production, nginx sert /media/ ; en développement, c'est Django.
if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
