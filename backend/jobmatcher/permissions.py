from rest_framework.permissions import BasePermission
from django.db import connection

from .models import CandidateProfile, RecruiterProfile


class IsCandidate(BasePermission):
    message = "A candidate account is required."

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if CandidateProfile._meta.db_table not in connection.introspection.table_names():
            return False
        return CandidateProfile.objects.filter(user=request.user).exists()


class IsRecruiter(BasePermission):
    message = "A recruiter account is required."

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if RecruiterProfile._meta.db_table not in connection.introspection.table_names():
            return False
        return RecruiterProfile.objects.filter(user=request.user).exists()
