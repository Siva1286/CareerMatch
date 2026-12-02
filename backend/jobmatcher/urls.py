from django.urls import path

from .views import (
    ResumeUploadView,
    JobDescriptionListCreateView,
    ResumeMatchView,
)

urlpatterns = [
    path("upload-resume/", ResumeUploadView.as_view(), name="upload-resume"),
    path("jobs/", JobDescriptionListCreateView.as_view(), name="job-list-create"),
    path("match-resume/", ResumeMatchView.as_view(), name="match-resume"),
]