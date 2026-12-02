from django.db import models


class JobDescription(models.Model):
    company_name = models.CharField(max_length=200)
    job_role = models.CharField(max_length=200)
    job_description = models.TextField()
    location = models.CharField(max_length=200, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.job_role} at {self.company_name}"