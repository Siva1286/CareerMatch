
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import transaction
from rest_framework import serializers

from .models import (
    CandidateJobApplication,
    CandidateProfile,
    CandidateResume,
    JobDescription,
    MatchHistory,
    RecruiterJob,
    RecruiterProfile,
    SimulationCandidate,
    SimulationJob,
    SimulationSkill,
    SimulationApplication,
    SimulationMatchResult,
    SimulationEvent,
)

User = get_user_model()


class RegistrationSerializer(serializers.Serializer):
    full_name = serializers.CharField(max_length=150)
    email = serializers.EmailField(max_length=150)
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_email(self, value):
        email = value.strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return email

    def validate_password(self, value):
        try:
            validate_password(value)
        except ValidationError as exc:
            raise serializers.ValidationError(exc.messages) from exc
        return value

    def validate_full_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Full name is required.")
        return value

    @transaction.atomic
    def create_candidate(self, validated_data):
        full_name = validated_data.pop("full_name").strip()
        email = validated_data["email"]
        user = User.objects.create_user(
            username=email,
            email=email,
            password=validated_data["password"],
            first_name=full_name.split(" ", 1)[0],
            last_name=full_name.split(" ", 1)[1] if " " in full_name else "",
        )
        return CandidateProfile.objects.create(user=user)

    @transaction.atomic
    def create_recruiter(self, validated_data, company_name):
        full_name = validated_data.pop("full_name").strip()
        email = validated_data["email"]
        user = User.objects.create_user(
            username=email,
            email=email,
            password=validated_data["password"],
            first_name=full_name.split(" ", 1)[0],
            last_name=full_name.split(" ", 1)[1] if " " in full_name else "",
        )
        return RecruiterProfile.objects.create(user=user, company_name=company_name)


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=150)
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_email(self, value):
        return value.strip().lower()


class CandidateProfileSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(write_only=True, required=False, max_length=150)
    email = serializers.EmailField(source="user.email", read_only=True)
    display_name = serializers.SerializerMethodField()

    class Meta:
        model = CandidateProfile
        fields = (
            "display_name",
            "full_name",
            "email",
            "phone",
            "location",
            "education",
            "experience",
            "skills",
            "resume_information",
        )

    def get_display_name(self, profile):
        return profile.user.get_full_name() or profile.user.username

    def update(self, instance, validated_data):
        full_name = validated_data.pop("full_name", None)
        if full_name is not None:
            parts = full_name.strip().split(maxsplit=1)
            instance.user.first_name = parts[0] if parts else ""
            instance.user.last_name = parts[1] if len(parts) > 1 else ""
            instance.user.save(update_fields=["first_name", "last_name"])
        return super().update(instance, validated_data)

    def validate(self, attrs):
        for field in ("education", "experience", "skills"):
            values = attrs.get(field, getattr(self.instance, field, []))
            if not isinstance(values, list) or any(
                not isinstance(value, str) or not value.strip()
                for value in values
            ):
                raise serializers.ValidationError(
                    {field: "Provide a list of non-empty text values."}
                )
        return attrs


class RecruiterProfileSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(write_only=True, required=False, max_length=150)
    email = serializers.EmailField(source="user.email", read_only=True)
    display_name = serializers.SerializerMethodField()

    class Meta:
        model = RecruiterProfile
        fields = ("display_name", "full_name", "email", "company_name", "phone")

    def get_display_name(self, profile):
        return profile.user.get_full_name() or profile.user.username

    def update(self, instance, validated_data):
        full_name = validated_data.pop("full_name", None)
        if full_name is not None:
            parts = full_name.strip().split(maxsplit=1)
            instance.user.first_name = parts[0] if parts else ""
            instance.user.last_name = parts[1] if len(parts) > 1 else ""
            instance.user.save(update_fields=["first_name", "last_name"])
        return super().update(instance, validated_data)


class RecruiterJobSerializer(serializers.ModelSerializer):
    class Meta:
        model = RecruiterJob
        exclude = ("recruiter",)
        read_only_fields = (
            "job_id",
            "company_name",
            "created_at",
            "updated_at",
        )

    def validate(self, attrs):
        minimum = attrs.get("min_salary", getattr(self.instance, "min_salary", None))
        maximum = attrs.get("max_salary", getattr(self.instance, "max_salary", None))
        if minimum is not None and maximum is not None and minimum > maximum:
            raise serializers.ValidationError(
                {"max_salary": "Maximum salary must be at least the minimum salary."}
            )
        for field in ("required_skills", "preferred_skills"):
            skills = attrs.get(field, getattr(self.instance, field, []))
            if not isinstance(skills, list) or any(
                not isinstance(skill, str) or not skill.strip() for skill in skills
            ):
                raise serializers.ValidationError(
                    {field: "Provide a list of non-empty skill names."}
                )
        return attrs


class CandidateResumeSerializer(serializers.ModelSerializer):
    class Meta:
        model = CandidateResume
        fields = ("id", "original_filename", "uploaded_at")
        read_only_fields = fields


class MatchHistorySerializer(serializers.ModelSerializer):
    resume_filename = serializers.CharField(source="resume.original_filename")

    class Meta:
        model = MatchHistory
        fields = ("id", "job_id", "result", "resume_filename", "created_at")
        read_only_fields = fields


class CandidateJobApplicationSerializer(serializers.ModelSerializer):
    candidate_id = serializers.CharField(read_only=True)
    title = serializers.SerializerMethodField()

    class Meta:
        model = CandidateJobApplication
        fields = ("application_id", "candidate_id", "job_id", "status", "applied_at", "title")
        read_only_fields = fields

    def get_candidate_id(self, instance):
        return str(instance.candidate_id)

    def get_title(self, instance):
        return self.context.get("job_titles", {}).get(instance.job_id, "")


class PasswordChangeSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True, trim_whitespace=False)
    new_password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_new_password(self, value):
        try:
            validate_password(value, self.context["user"])
        except ValidationError as exc:
            raise serializers.ValidationError(exc.messages) from exc
        return value


class JobDescriptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = JobDescription
        fields = "__all__"


class SimulationCandidateSerializer(serializers.ModelSerializer):
    class Meta:
        model = SimulationCandidate
        fields = "__all__"


class SimulationJobSerializer(serializers.ModelSerializer):
    class Meta:
        model = SimulationJob
        fields = "__all__"


class SimulationSkillSerializer(serializers.ModelSerializer):
    class Meta:
        model = SimulationSkill
        fields = "__all__"


class SimulationApplicationSerializer(serializers.ModelSerializer):
    class Meta:
        model = SimulationApplication
        fields = "__all__"


class SimulationMatchResultSerializer(serializers.ModelSerializer):
    class Meta:
        model = SimulationMatchResult
        fields = "__all__"


class SimulationEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = SimulationEvent
        fields = "__all__"
