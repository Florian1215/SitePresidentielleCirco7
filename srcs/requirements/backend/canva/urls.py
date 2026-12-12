from django.urls import path

from . import views

urlpatterns = [
    path("canva/designs/", views.DesignsView.as_view(), name="canva-designs"),
    path("canva/designs/<uuid:pk>/", views.DesignView.as_view(), name="canva-design"),
    path("canva/designs/<uuid:pk>/duplicate/", views.DesignDuplicateView.as_view(), name="canva-design-duplicate"),
    path("canva/designs/<uuid:pk>/sharing/", views.DesignSharingView.as_view(), name="canva-design-sharing"),
    path("canva/people/", views.PeopleView.as_view(), name="canva-people"),
    path("canva/uploads/", views.UploadsView.as_view(), name="canva-uploads"),
    path("canva/uploads/<int:pk>/", views.UploadView.as_view(), name="canva-upload"),
    path("canva/photos/", views.SharedPhotosView.as_view(), name="canva-photos"),
    path("canva/photos/<int:pk>/", views.SharedPhotoView.as_view(), name="canva-photo"),
]
