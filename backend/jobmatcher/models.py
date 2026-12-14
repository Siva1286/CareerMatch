
import uuid

from django.db import models


# Existing model — preserve the current job description feature.
class JobDescription(models.Model):
    company_name = models.CharField(max_length=200)
    job_role = models.CharField(max_length=200)
    job_description = models.TextField()
    location = models.CharField(max_length=200, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.job_role} at {self.company_name}"


# Supabase simulation tables — existing database tables.
# managed = False prevents Django from modifying these tables.


class SimulationCandidate(models.Model):
    candidate_id = models.TextField(primary_key=True)
    source_resume_id = models.TextField(null=True)
    job_category = models.TextField(null=True)
    resume_text = models.TextField(null=True)
    skills = models.TextField(null=True)
    source_dataset = models.TextField(null=True)
    is_synthetic = models.BooleanField(null=True)
    created_at = models.DateTimeField(null=True)

    class Meta:
        managed = False
        db_table = "simulation_candidate"


class SimulationJob(models.Model):
    job_id = models.TextField(primary_key=True)
    title = models.TextField(null=True)
    job_category = models.TextField(null=True)
    description = models.TextField(null=True)
    location = models.TextField(null=True)
    employment_type = models.TextField(null=True)
    experience_level = models.TextField(null=True)
    required_skills = models.TextField(null=True)
    required_skills_json = models.TextField(null=True)
    min_salary = models.BigIntegerField(null=True)
    max_salary = models.BigIntegerField(null=True)
    is_active = models.BooleanField(null=True)
    is_synthetic = models.BooleanField(null=True)

    class Meta:
        managed = False
        db_table = "simulation_job"


class SimulationSkill(models.Model):
    skill_id = models.TextField(primary_key=True)
    skill_name = models.TextField(null=True)
    source_type = models.TextField(null=True)

    class Meta:
        managed = False
        db_table = "simulation_skill"


class SimulationApplication(models.Model):
    application_id = models.TextField(primary_key=True)
    candidate_id = models.TextField(null=True)
    job_id = models.TextField(null=True)
    status = models.TextField(null=True)
    applied_at = models.DateTimeField(null=True)
    is_synthetic = models.BooleanField(null=True)

    class Meta:
        managed = False
        db_table = "simulation_application"


class SimulationMatchResult(models.Model):
    match_id = models.TextField(primary_key=True)
    application_id = models.TextField(null=True)
    candidate_id = models.TextField(null=True)
    job_id = models.TextField(null=True)
    match_score = models.FloatField(null=True)
    matched_skills = models.TextField(null=True)
    missing_skills = models.TextField(null=True)
    score_method = models.TextField(null=True)
    is_synthetic = models.BooleanField(null=True)

    class Meta:
        managed = False
        db_table = "simulation_match_result"


class SimulationEvent(models.Model):
    event_id = models.TextField(primary_key=True)
    event_type = models.TextField(null=True)
    application_id = models.TextField(null=True)
    candidate_id = models.TextField(null=True)
    job_id = models.TextField(null=True)
    event_time = models.DateTimeField(null=True)
    payload = models.TextField(null=True)
    is_synthetic = models.BooleanField(null=True)

    class Meta:
        managed = False
        db_table = "simulation_event"


class CandidateProfile(models.Model):
    user = models.OneToOneField(
        "auth.User",
        on_delete=models.CASCADE,
        related_name="candidate_profile",
    )
    phone = models.CharField(max_length=32, blank=True)
    location = models.CharField(max_length=200, blank=True)
    education = models.JSONField(default=list, blank=True)
    experience = models.JSONField(default=list, blank=True)
    skills = models.JSONField(default=list, blank=True)
    resume_information = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Candidate profile for {self.user_id}"


class RecruiterProfile(models.Model):
    user = models.OneToOneField(
        "auth.User",
        on_delete=models.CASCADE,
        related_name="recruiter_profile",
    )
    company_name = models.CharField(max_length=200)
    phone = models.CharField(max_length=32, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.company_name} recruiter"


class CandidateResume(models.Model):
    user = models.ForeignKey(
        "auth.User",
        on_delete=models.CASCADE,
        related_name="candidate_resumes",
    )
    file = models.FileField(upload_to="private_resumes/")
    original_filename = models.CharField(max_length=255)
    extracted_text = models.TextField()
    content_hash = models.CharField(max_length=64)
    uploaded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-uploaded_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "content_hash"],
                name="unique_candidate_resume_content",
            )
        ]

    def __str__(self):
        return self.original_filename


class RecruiterJob(models.Model):
    job_id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    recruiter = models.ForeignKey(
        RecruiterProfile,
        on_delete=models.CASCADE,
        related_name="jobs",
    )
    title = models.CharField(max_length=200)
    company_name = models.CharField(max_length=200)
    description = models.TextField()
    location = models.CharField(max_length=200, blank=True)
    job_category = models.CharField(max_length=120, blank=True)
    employment_type = models.CharField(max_length=80, blank=True)
    experience_level = models.CharField(max_length=120, blank=True)
    required_skills = models.JSONField(default=list, blank=True)
    preferred_skills = models.JSONField(default=list, blank=True)
    min_salary = models.PositiveBigIntegerField(null=True, blank=True)
    max_salary = models.PositiveBigIntegerField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.title} at {self.company_name}"


class MatchHistory(models.Model):
    user = models.ForeignKey(
        "auth.User",
        on_delete=models.CASCADE,
        related_name="match_history",
    )
    resume = models.ForeignKey(
        CandidateResume,
        on_delete=models.CASCADE,
        related_name="matches",
    )
    job_id = models.CharField(max_length=64)
    result = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class CandidateJobApplication(models.Model):
    application_id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    candidate = models.ForeignKey(
        "auth.User",
        on_delete=models.CASCADE,
        related_name="job_applications",
    )
    job_id = models.CharField(max_length=64)
    status = models.CharField(max_length=40, default="Applied")
    applied_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-applied_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["candidate", "job_id"],
                name="unique_candidate_job_application",
            )
        ]
