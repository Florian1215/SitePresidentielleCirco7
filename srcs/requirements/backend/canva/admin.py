from django.contrib import admin
from django.utils.html import format_html

from .models import Design, DesignAccess, SharedPhoto, Upload


class DesignAccessInline(admin.TabularInline):
    model = DesignAccess
    extra = 0
    autocomplete_fields = ["user"]
    readonly_fields = ["created_at"]


@admin.register(Design)
class DesignAdmin(admin.ModelAdmin):
    inlines = [DesignAccessInline]
    list_display = ["preview", "title", "owner", "link_access", "width", "height", "updated_at"]
    list_display_links = ["preview", "title"]
    list_filter = ["updated_at"]
    search_fields = ["title", "owner__email", "owner__first_name", "owner__last_name"]
    readonly_fields = ["id", "owner", "created_at", "updated_at", "preview"]
    exclude = ["data"]

    @admin.display(description="Aperçu")
    def preview(self, obj):
        if not obj.thumbnail:
            return "—"
        return format_html('<img src="{}" style="max-height:60px;max-width:90px;border-radius:4px">', obj.thumbnail.url)


@admin.register(Upload)
class UploadAdmin(admin.ModelAdmin):
    list_display = ["preview", "owner", "width", "height", "created_at"]
    search_fields = ["owner__email"]
    readonly_fields = ["owner", "width", "height", "created_at", "preview"]

    @admin.display(description="Aperçu")
    def preview(self, obj):
        return format_html('<img src="{}" style="max-height:60px;max-width:90px;border-radius:4px">', obj.image.url)


@admin.register(SharedPhoto)
class SharedPhotoAdmin(admin.ModelAdmin):
    list_display = ["preview", "image", "uploaded_by", "created_at"]
    readonly_fields = ["width", "height", "uploaded_by", "created_at", "preview"]

    @admin.display(description="Aperçu")
    def preview(self, obj):
        if not obj.image:
            return "—"
        return format_html('<img src="{}" style="max-height:60px;max-width:90px;border-radius:4px">', obj.image.url)

    def save_model(self, request, obj, form, change):
        if not change:
            obj.uploaded_by = request.user
        super().save_model(request, obj, form, change)
