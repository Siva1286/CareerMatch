from django.contrib import admin

from .models import JobDescription


@admin.register(JobDescription)
class JobDescriptionAdmin(admin.ModelAdmin):
    list_display = ("company_name", "job_role", "location", "created_at")
    search_fields = ("company_name", "job_role", "job_description")
    list_filter = ("location", "created_at")