from django.contrib import admin

from .models import JobDescription


@admin.register(JobDescription)
class JobDescriptionAdmin(admin.ModelAdmin):
    list_display = ("company_name", "job_role", "location", "created_at")
    search_fields = ("company_name", "job_role", "job_description")
    list_filter = ("location", "created_at")
from django.contrib import admin

from .models import (
    CandidateJobApplication,
    CandidateProfile,
    CandidateResume,
    MatchHistory,
    RecruiterJob,
    RecruiterProfile,
)


@admin.register(CandidateProfile)
class CandidateProfileAdmin(admin.ModelAdmin):
    list_display = ("user", "phone", "location", "updated_at")
    search_fields = ("user__email", "user__first_name", "user__last_name")


@admin.register(RecruiterProfile)
class RecruiterProfileAdmin(admin.ModelAdmin):
    list_display = ("company_name", "user", "phone", "updated_at")
    search_fields = ("company_name", "user__email")


@admin.register(RecruiterJob)
class RecruiterJobAdmin(admin.ModelAdmin):
    list_display = ("title", "company_name", "recruiter", "is_active", "created_at")
    list_filter = ("is_active", "job_category", "employment_type")
    search_fields = ("title", "company_name", "description")


@admin.register(CandidateResume)
class CandidateResumeAdmin(admin.ModelAdmin):
    list_display = ("original_filename", "user", "uploaded_at")
    search_fields = ("user__email", "original_filename")
    readonly_fields = ("file", "extracted_text", "content_hash")


@admin.register(MatchHistory)
class MatchHistoryAdmin(admin.ModelAdmin):
    list_display = ("user", "job_id", "created_at")
    search_fields = ("user__email", "job_id")
    readonly_fields = ("result",)


@admin.register(CandidateJobApplication)
class CandidateJobApplicationAdmin(admin.ModelAdmin):
    list_display = ("candidate", "job_id", "status", "applied_at")
    list_filter = ("status",)
    search_fields = ("candidate__email", "job_id")