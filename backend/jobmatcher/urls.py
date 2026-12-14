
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
    CandidateRegistrationView,
    RecruiterRegistrationView,
    LoginView,
    LogoutView,
    TokenRefreshView,
    CurrentAccountView,
    CandidateProfileView,
    RecruiterProfileView,
    PasswordChangeView,
    CandidateMatchHistoryView,
    CandidateResumeListView,
    CandidateResumeDownloadView,
    RecruiterJobListView,
    RecruiterJobDetailView,
)

urlpatterns = [
    path("auth/register/candidate/", CandidateRegistrationView.as_view(), name="candidate-register"),
    path("auth/register/recruiter/", RecruiterRegistrationView.as_view(), name="recruiter-register"),
    path("auth/login/", LoginView.as_view(), name="login"),
    path("auth/logout/", LogoutView.as_view(), name="logout"),
    path("auth/refresh/", TokenRefreshView.as_view(), name="token-refresh"),
    path("auth/me/", CurrentAccountView.as_view(), name="current-account"),
    path("auth/change-password/", PasswordChangeView.as_view(), name="change-password"),
    path("candidate/profile/", CandidateProfileView.as_view(), name="candidate-profile"),
    path("candidate/matches/", CandidateMatchHistoryView.as_view(), name="candidate-matches"),
    path("candidate/resumes/", CandidateResumeListView.as_view(), name="candidate-resumes"),
    path("candidate/resumes/<int:resume_id>/download/", CandidateResumeDownloadView.as_view(), name="candidate-resume-download"),
    path("recruiter/profile/", RecruiterProfileView.as_view(), name="recruiter-profile"),
    path("recruiter/jobs/", RecruiterJobListView.as_view(), name="recruiter-jobs"),
    path("recruiter/jobs/<uuid:job_id>/", RecruiterJobDetailView.as_view(), name="recruiter-job-detail"),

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
