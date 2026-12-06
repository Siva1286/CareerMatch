
from django.urls import path

from .views import (
    JobListView,
    JobDetailView,
    JobCategoriesView,
    JobLocationsView,
    ResumeUploadView,
    ResumeMatchView,
    JobRecommendationsView,
    ApplicationListView,
    ApplyForJobView,
    DashboardStatsView,
)

urlpatterns = [
    path("jobs/", JobListView.as_view(), name="jobs"),
    path("jobs/<str:job_id>/", JobDetailView.as_view(), name="job-detail"),

    path("job-categories/", JobCategoriesView.as_view(), name="job-categories"),
    path("job-locations/", JobLocationsView.as_view(), name="job-locations"),

    path("upload-resume/", ResumeUploadView.as_view(), name="upload-resume"),
    path("match-resume/", ResumeMatchView.as_view(), name="match-resume"),

    path("recommendations/", JobRecommendationsView.as_view(), name="recommendations"),

    path("applications/", ApplicationListView.as_view(), name="applications"),
    path("apply/", ApplyForJobView.as_view(), name="apply-for-job"),

    path("dashboard-stats/", DashboardStatsView.as_view(), name="dashboard-stats"),
]
