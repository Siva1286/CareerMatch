
import json
import hashlib
import re
import uuid
from pathlib import Path

from django.contrib.auth import get_user_model, update_session_auth_hash
from django.db import IntegrityError, connection, transaction
from django.db.models import Count
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.tokens import RefreshToken

from docx import Document
from pypdf import PdfReader

from rest_framework import status
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.response import Response
from rest_framework.views import APIView

from .matching import match_resume_to_job
from .models import (
    CandidateJobApplication,
    CandidateProfile,
    CandidateResume,
    JobDescription,
    MatchHistory,
    RecruiterJob,
    RecruiterProfile,
)
from .permissions import IsCandidate, IsRecruiter
from .serializers import (
    CandidateJobApplicationSerializer,
    CandidateProfileSerializer,
    CandidateResumeSerializer,
    LoginSerializer,
    MatchHistorySerializer,
    PasswordChangeSerializer,
    RecruiterJobSerializer,
    RecruiterProfileSerializer,
    RegistrationSerializer,
)

MAX_RESUME_SIZE = 10 * 1024 * 1024


def normalize_skills(value):
    if not value:
        return []

    if isinstance(value, list):
        items = value
    else:
        text = str(value).strip()
        try:
            parsed = json.loads(text)
            items = parsed if isinstance(parsed, list) else re.split(r"[,;\n|]", text)
        except (json.JSONDecodeError, TypeError):
            items = re.split(r"[,;\n|]", text)

    return sorted({
        str(item).strip().lower()
        for item in items
        if str(item).strip()
    })


def extract_resume_text(uploaded_file):
    extension = Path(uploaded_file.name).suffix.lower()

    if extension not in {".pdf", ".docx"}:
        raise ValueError("Only PDF and DOCX resumes are supported.")

    if uploaded_file.size > MAX_RESUME_SIZE:
        raise ValueError("Resume must be smaller than 10 MB.")

    try:
        if extension == ".pdf":
            reader = PdfReader(uploaded_file)

            if reader.is_encrypted:
                raise ValueError("Encrypted PDF files are not supported.")

            text = "\n".join(page.extract_text() or "" for page in reader.pages)
        else:
            document = Document(uploaded_file)
            parts = [paragraph.text for paragraph in document.paragraphs]

            for table in document.tables:
                for row in table.rows:
                    parts.append(" ".join(cell.text for cell in row.cells))

            text = "\n".join(parts)

    except ValueError:
        raise
    except Exception as exc:
        raise ValueError("Unable to read the resume. Please check the file.") from exc

    if not text.strip():
        raise ValueError("No readable text was found in the resume.")

    return text


def fetch_jobs(sql, params=None):
    with connection.cursor() as cursor:
        cursor.execute(sql, params or [])
        columns = [column[0] for column in cursor.description]
        return [dict(zip(columns, row)) for row in cursor.fetchall()]


def managed_table_exists(model):
    return model._meta.db_table in connection.introspection.table_names()


def get_job(job_id):
    table_names = set(connection.introspection.table_names())
    if "simulation_job" in table_names:
        jobs = fetch_jobs(
            """
            SELECT job_id, title, job_category, description,
                   location, employment_type, experience_level,
                   required_skills, required_skills_json,
                   min_salary, max_salary, is_active
            FROM simulation_job
            WHERE job_id = %s
            LIMIT 1
            """,
            [job_id],
        )
        if jobs:
            jobs[0]["_simulation_job"] = True
            return jobs[0]

    if RecruiterJob._meta.db_table not in table_names:
        return None
    try:
        recruiter_job_id = uuid.UUID(str(job_id))
    except ValueError:
        return None
    recruiter_job = RecruiterJob.objects.filter(job_id=recruiter_job_id).first()
    if recruiter_job:
        return recruiter_job_data(recruiter_job)
    return None


def job_skills(job):
    if "skills" in job:
        return job["skills"]
    return attach_job_skills([job])[0]["skills"]


def attach_job_skills(jobs):
    job_ids = [
        str(job["job_id"])
        for job in jobs
        if job.get("_simulation_job") and job.get("job_id")
    ]
    linked_skills = {}
    tables = set(connection.introspection.table_names())
    if job_ids and {
        "simulation_job_skill",
        "simulation_skill",
    }.issubset(tables):
        placeholders = ", ".join(["%s"] * len(job_ids))
        with connection.cursor() as cursor:
            cursor.execute(
                f"""
                SELECT job_skill.job_id, skill.skill_name
                FROM simulation_job_skill AS job_skill
                INNER JOIN simulation_skill AS skill
                    ON skill.skill_id = job_skill.skill_id
                WHERE job_skill.job_id IN ({placeholders})
                  AND skill.skill_name IS NOT NULL
                """,
                job_ids,
            )
            for job_id, skill_name in cursor.fetchall():
                linked_skills.setdefault(str(job_id), []).append(skill_name)

    for job in jobs:
        is_simulation_job = job.pop("_simulation_job", False)
        source_skills = (
            job.get("required_skills_json")
            if job.get("required_skills_json")
            else job.get("required_skills")
        )
        job["skills"] = normalize_skills(
            normalize_skills(source_skills)
            + (
                linked_skills.get(str(job.get("job_id")), [])
                if is_simulation_job else []
            )
        )
    return jobs


def recruiter_job_data(job):
    return {
        "job_id": str(job.job_id),
        "title": job.title,
        "company_name": job.company_name,
        "job_category": job.job_category,
        "description": job.description,
        "location": job.location,
        "employment_type": job.employment_type,
        "experience_level": job.experience_level,
        "required_skills": job.required_skills,
        "required_skills_json": json.dumps(job.required_skills),
        "preferred_skills": job.preferred_skills,
        "min_salary": job.min_salary,
        "max_salary": job.max_salary,
        "is_active": job.is_active,
    }


def save_candidate_resume(request, uploaded_file, extracted_text):
    if not request.user.is_authenticated:
        return None
    if not managed_table_exists(CandidateProfile) or not managed_table_exists(CandidateResume):
        return None
    if not CandidateProfile.objects.filter(user=request.user).exists():
        return None

    digest = hashlib.sha256()
    for chunk in uploaded_file.chunks():
        digest.update(chunk)
    uploaded_file.seek(0)
    content_hash = digest.hexdigest()
    resume = CandidateResume.objects.filter(
        user=request.user,
        content_hash=content_hash,
    ).first()
    if resume:
        return resume
    return CandidateResume.objects.create(
        user=request.user,
        file=uploaded_file,
        original_filename=Path(uploaded_file.name).name[:255],
        extracted_text=extracted_text,
        content_hash=content_hash,
    )


def account_payload(user):
    profile = CandidateProfile.objects.filter(user=user).first()
    if profile:
        return {
            "id": user.pk,
            "email": user.email,
            "full_name": user.get_full_name(),
            "role": "candidate",
        }
    recruiter = RecruiterProfile.objects.filter(user=user).first()
    if recruiter:
        return {
            "id": user.pk,
            "email": user.email,
            "full_name": user.get_full_name(),
            "role": "recruiter",
            "company_name": recruiter.company_name,
        }
    return {"id": user.pk, "email": user.email, "role": "unassigned"}


def token_response(user):
    refresh = RefreshToken.for_user(user)
    return {
        "access": str(refresh.access_token),
        "refresh": str(refresh),
        "user": account_payload(user),
    }


class CandidateRegistrationView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            profile = serializer.create_candidate(dict(serializer.validated_data))
        except IntegrityError:
            email = serializer.validated_data["email"]
            if get_user_model().objects.filter(email__iexact=email).exists():
                return Response(
                    {"email": ["An account with this email already exists."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            raise
        return Response(token_response(profile.user), status=status.HTTP_201_CREATED)


class RecruiterRegistrationView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        company_name = request.data.get("company_name", "")
        if not isinstance(company_name, str):
            company_name = ""
        company_name = company_name.strip()
        if not company_name or len(company_name) > 200:
            return Response(
                {"company_name": ["Enter a company name of 1 to 200 characters."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        profile = serializer.create_recruiter(
            dict(serializer.validated_data),
            company_name,
        )
        return Response(token_response(profile.user), status=status.HTTP_201_CREATED)


class LoginView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"]
        password = serializer.validated_data["password"]
        user_model = get_user_model()
        user = user_model.objects.filter(email__iexact=email, is_active=True).first()
        if not user or not user.check_password(password):
            return Response(
                {"detail": "Invalid email or password."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        return Response(token_response(user))


class TokenRefreshView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = TokenRefreshSerializer(data=request.data)
        try:
            serializer.is_valid(raise_exception=True)
        except TokenError:
            return Response(
                {"detail": "Refresh token is invalid or expired."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        return Response(serializer.validated_data)


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        refresh_token = request.data.get("refresh")
        if not refresh_token:
            return Response(
                {"detail": "A refresh token is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            token = RefreshToken(refresh_token)
            if str(token.get("user_id")) != str(request.user.pk):
                return Response(
                    {"detail": "Refresh token does not belong to this account."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            token.blacklist()
        except TokenError:
            return Response(
                {"detail": "Refresh token is invalid or expired."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)


class CurrentAccountView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(account_payload(request.user))


class CandidateProfileView(APIView):
    permission_classes = [IsCandidate]

    def get(self, request):
        return Response(CandidateProfileSerializer(request.user.candidate_profile).data)

    def patch(self, request):
        serializer = CandidateProfileSerializer(
            request.user.candidate_profile,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class RecruiterProfileView(APIView):
    permission_classes = [IsRecruiter]

    def get(self, request):
        return Response(RecruiterProfileSerializer(request.user.recruiter_profile).data)

    def patch(self, request):
        serializer = RecruiterProfileSerializer(
            request.user.recruiter_profile,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class PasswordChangeView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = PasswordChangeSerializer(
            data=request.data,
            context={"user": request.user},
        )
        serializer.is_valid(raise_exception=True)
        current_password = serializer.validated_data["current_password"]
        if not request.user.check_password(current_password):
            return Response(
                {"current_password": ["Current password is incorrect."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        request.user.set_password(serializer.validated_data["new_password"])
        request.user.save(update_fields=["password"])
        update_session_auth_hash(request, request.user)
        return Response({"message": "Password changed successfully."})


class CandidateMatchHistoryView(APIView):
    permission_classes = [IsCandidate]

    def get(self, request):
        history = MatchHistory.objects.filter(user=request.user).select_related("resume")[:100]
        return Response({
            "count": len(history),
            "results": MatchHistorySerializer(history, many=True).data,
        })


class CandidateResumeListView(APIView):
    permission_classes = [IsCandidate]

    def get(self, request):
        resumes = CandidateResume.objects.filter(user=request.user)
        return Response({
            "count": resumes.count(),
            "results": CandidateResumeSerializer(resumes, many=True).data,
        })


class CandidateResumeDownloadView(APIView):
    permission_classes = [IsCandidate]

    def get(self, request, resume_id):
        resume = get_object_or_404(
            CandidateResume,
            pk=resume_id,
            user=request.user,
        )
        if not resume.file.storage.exists(resume.file.name):
            return Response(
                {"detail": "The stored resume file is unavailable."},
                status=status.HTTP_404_NOT_FOUND,
            )
        return FileResponse(
            resume.file.open("rb"),
            as_attachment=True,
            filename=resume.original_filename,
            content_type="application/octet-stream",
        )


class RecruiterJobListView(APIView):
    permission_classes = [IsRecruiter]

    def get(self, request):
        jobs = RecruiterJob.objects.filter(
            recruiter=request.user.recruiter_profile
        ).order_by("-created_at")
        return Response({
            "count": jobs.count(),
            "results": RecruiterJobSerializer(jobs, many=True).data,
        })

    def post(self, request):
        serializer = RecruiterJobSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        job = serializer.save(
            recruiter=request.user.recruiter_profile,
            company_name=request.user.recruiter_profile.company_name,
        )
        return Response(
            RecruiterJobSerializer(job).data,
            status=status.HTTP_201_CREATED,
        )


class RecruiterJobDetailView(APIView):
    permission_classes = [IsRecruiter]

    def get_object(self, request, job_id):
        return get_object_or_404(
            RecruiterJob,
            job_id=job_id,
            recruiter=request.user.recruiter_profile,
        )

    def patch(self, request, job_id):
        job = self.get_object(request, job_id)
        serializer = RecruiterJobSerializer(job, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    def delete(self, request, job_id):
        job = self.get_object(request, job_id)
        job.is_active = False
        job.save(update_fields=["is_active", "updated_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class JobListView(APIView):
    def get(self, request):
        table_names = set(connection.introspection.table_names())
        sql = """
            SELECT job_id, title, job_category, description,
                   location, employment_type, experience_level,
                   required_skills, required_skills_json,
                   min_salary, max_salary, is_active
            FROM simulation_job
            WHERE is_active = TRUE
        """
        params = []

        search = request.query_params.get("search", "").strip()
        location = request.query_params.get("location", "").strip()
        category = request.query_params.get("category", "").strip()
        experience = request.query_params.get("experience", "").strip()
        employment_type = request.query_params.get("employment_type", "").strip()

        if search:
            sql += """
                AND (title ILIKE %s OR description ILIKE %s
                     OR required_skills ILIKE %s)
            """
            term = f"%{search}%"
            params.extend([term, term, term])

        if location:
            sql += " AND location ILIKE %s"
            params.append(f"%{location}%")

        if category:
            sql += " AND job_category ILIKE %s"
            params.append(f"%{category}%")

        if experience:
            sql += " AND experience_level ILIKE %s"
            params.append(f"%{experience}%")

        if employment_type:
            sql += " AND employment_type ILIKE %s"
            params.append(f"%{employment_type}%")

        for parameter, column, operator in [
            ("min_salary", "max_salary", ">="),
            ("max_salary", "min_salary", "<="),
        ]:
            value = request.query_params.get(parameter)
            if value:
                try:
                    number = int(value)
                except ValueError:
                    return Response(
                        {"error": f"{parameter} must be a number."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                sql += f" AND {column} {operator} %s"
                params.append(number)

        sql += " ORDER BY job_id LIMIT 1000"

        has_simulation_jobs = "simulation_job" in table_names
        jobs = fetch_jobs(sql, params) if has_simulation_jobs else []
        for job in jobs:
            job["_simulation_job"] = True

        if "jobmatcher_jobdescription" in table_names and not has_simulation_jobs:
            for item in JobDescription.objects.all().values(
                "id", "company_name", "job_role", "job_description", "location"
            ):
                jobs.append({
                    "job_id": str(item["id"]),
                    "title": item["job_role"],
                    "company_name": item["company_name"],
                    "job_category": "",
                    "description": item["job_description"],
                    "location": item["location"],
                    "employment_type": "",
                    "experience_level": "",
                    "required_skills": "",
                    "required_skills_json": "",
                    "preferred_skills": [],
                    "min_salary": None,
                    "max_salary": None,
                    "is_active": True,
                })

        recruiter_jobs = []
        min_salary = request.query_params.get("min_salary")
        max_salary = request.query_params.get("max_salary")
        owned_jobs = (
            RecruiterJob.objects.filter(is_active=True)
            if managed_table_exists(RecruiterJob)
            else []
        )
        for recruiter_job in owned_jobs:
            job = recruiter_job_data(recruiter_job)
            if search and not any(
                search.casefold() in str(job.get(field) or "").casefold()
                for field in ("title", "description", "required_skills")
            ):
                continue
            if location and location.casefold() not in job["location"].casefold():
                continue
            if category and category.casefold() not in job["job_category"].casefold():
                continue
            if experience and experience.casefold() not in job["experience_level"].casefold():
                continue
            if employment_type and employment_type.casefold() not in job["employment_type"].casefold():
                continue
            if min_salary and (
                job["max_salary"] is None or job["max_salary"] < int(min_salary)
            ):
                continue
            if max_salary and (
                job["min_salary"] is None or job["min_salary"] > int(max_salary)
            ):
                continue
            recruiter_jobs.append(job)
        jobs.extend(recruiter_jobs)

        attach_job_skills(jobs)

        return Response({"count": len(jobs), "results": jobs[:1000]})


class JobDetailView(APIView):
    def get(self, request, job_id):
        job = get_job(job_id)

        if not job:
            return Response(
                {"error": "Job not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        job["skills"] = job_skills(job)
        return Response(job)


class JobCategoriesView(APIView):
    def get(self, request):
        categories = set()
        if managed_table_exists(RecruiterJob):
            categories.update(
                RecruiterJob.objects.filter(is_active=True)
                .exclude(job_category="")
                .values_list("job_category", flat=True)
            )
        if "simulation_job" in connection.introspection.table_names():
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT DISTINCT job_category
                    FROM simulation_job
                    WHERE is_active = TRUE
                      AND job_category IS NOT NULL
                      AND job_category <> ''
                    ORDER BY job_category
                    """
                )
                categories.update(row[0] for row in cursor.fetchall())

        return Response({"categories": sorted(categories, key=str.casefold)})


class JobLocationsView(APIView):
    def get(self, request):
        locations = set()
        if managed_table_exists(RecruiterJob):
            locations.update(
                RecruiterJob.objects.filter(is_active=True)
                .exclude(location="")
                .values_list("location", flat=True)
            )
        if "simulation_job" in connection.introspection.table_names():
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT DISTINCT location
                    FROM simulation_job
                    WHERE is_active = TRUE
                      AND location IS NOT NULL
                      AND location <> ''
                    ORDER BY location
                    """
                )
                locations.update(row[0] for row in cursor.fetchall())

        return Response({"locations": sorted(locations, key=str.casefold)})


class ResumeUploadView(APIView):
    parser_classes = [MultiPartParser, FormParser]

    def get_permissions(self):
        if self.request.user.is_authenticated:
            return [IsCandidate()]
        return [AllowAny()]

    def post(self, request):
        uploaded_file = request.FILES.get("resume")

        if not uploaded_file:
            return Response(
                {"error": "Please upload a resume."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            text = extract_resume_text(uploaded_file)
        except ValueError as exc:
            return Response(
                {"error": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        resume = save_candidate_resume(request, uploaded_file, text)
        response = {
            "filename": uploaded_file.name,
            "extracted_text": text,
            "message": "Resume processed successfully.",
        }
        if resume:
            response["resume_id"] = resume.pk
        return Response(response)


class ResumeMatchView(APIView):
    parser_classes = [MultiPartParser, FormParser]

    def get_permissions(self):
        if self.request.user.is_authenticated:
            return [IsCandidate()]
        return [AllowAny()]

    def post(self, request):
        uploaded_file = request.FILES.get("resume")
        job_id = request.data.get("job_id")

        if not uploaded_file or not job_id:
            return Response(
                {"error": "Both resume and job_id are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            resume_text = extract_resume_text(uploaded_file)
        except ValueError as exc:
            return Response(
                {"error": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        job = get_job(job_id)

        if not job or not job["is_active"]:
            return Response(
                {"error": "Active job not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        result = {
            "job_id": job["job_id"],
            "title": job["title"],
            **match_resume_to_job(resume_text, {
                **job,
                "required_skills": job_skills(job),
                "preferred_skills": normalize_skills(job.get("preferred_skills", [])),
            }),
            "message": "This score reflects resume-to-job evidence, not hiring probability or job performance.",
        }
        if request.user.is_authenticated:
            resume = save_candidate_resume(request, uploaded_file, resume_text)
            if resume:
                MatchHistory.objects.create(
                    user=request.user,
                    resume=resume,
                    job_id=str(job["job_id"]),
                    result=result,
                )
        return Response(result)


class JobRecommendationsView(APIView):
    def post(self, request):
        resume_text = str(request.data.get("resume_text", ""))
        supplied_skills = normalize_skills(request.data.get("skills", []))

        if not resume_text and not supplied_skills:
            return Response(
                {"error": "Provide resume_text or skills."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        filters = request.data.get("filters") or {}
        if not isinstance(filters, dict):
            return Response(
                {"error": "filters must be an object."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            min_salary = int(filters["min_salary"]) if filters.get("min_salary") is not None else None
            max_salary = int(filters["max_salary"]) if filters.get("max_salary") is not None else None
        except (TypeError, ValueError):
            return Response(
                {"error": "Salary filters must be valid numbers."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        table_names = set(connection.introspection.table_names())
        jobs = []
        if "simulation_job" in table_names:
            simulation_jobs = fetch_jobs(
                """
                SELECT job_id, title, job_category, description,
                       location, employment_type, experience_level,
                       required_skills, required_skills_json,
                       min_salary, max_salary
                FROM simulation_job
                WHERE is_active = TRUE
                LIMIT 1000
                """
            )
            for job in simulation_jobs:
                job["_simulation_job"] = True
            jobs.extend(simulation_jobs)
        if "jobmatcher_jobdescription" in table_names and "simulation_job" not in table_names:
            jobs.extend({
                "job_id": str(item["id"]),
                "title": item["job_role"],
                "company_name": item["company_name"],
                "job_category": "",
                "description": item["job_description"],
                "location": item["location"],
                "employment_type": "",
                "experience_level": "",
                "required_skills": "",
                "required_skills_json": "",
                "preferred_skills": [],
                "min_salary": None,
                "max_salary": None,
                "is_active": True,
            } for item in JobDescription.objects.all().values(
                "id", "company_name", "job_role", "job_description", "location"
            ))
        if managed_table_exists(RecruiterJob):
            jobs.extend(
                recruiter_job_data(job)
                for job in RecruiterJob.objects.filter(is_active=True)
            )

        attach_job_skills(jobs)
        results = []

        for job in jobs:
            if filters.get("location") and str(filters["location"]).lower() not in (
                job.get("location") or ""
            ).lower():
                continue

            if filters.get("category") and str(filters["category"]).lower() not in (
                job.get("job_category") or ""
            ).lower():
                continue

            if filters.get("experience") and str(filters["experience"]).lower() not in (
                job.get("experience_level") or ""
            ).lower():
                continue

            if min_salary is not None and (
                job.get("max_salary") is None or job["max_salary"] < min_salary
            ):
                continue
            if max_salary is not None and (
                job.get("min_salary") is None or job["min_salary"] > max_salary
            ):
                continue

            match = match_resume_to_job(
                f"{resume_text} {' '.join(supplied_skills)}",
                {
                    **job,
                    "required_skills": job_skills(job),
                    "preferred_skills": normalize_skills(job.get("preferred_skills", [])),
                },
            )
            results.append({**job, **match})

        results.sort(
            key=lambda item: (
                item["match_score"] is not None,
                item["match_score"] if item["match_score"] is not None else -1,
            ),
            reverse=True,
        )

        return Response({
            "count": len(results),
            "results": results[:50],
            "message": "Ranked by weighted resume-to-job relevance, not hiring probability or job performance.",
        })


class ApplicationListView(APIView):
    permission_classes = [IsCandidate]

    def get(self, request):
        applications = CandidateJobApplication.objects.filter(
            candidate=request.user
        )
        titles = {}
        for job_id in applications.values_list("job_id", flat=True):
            job = get_job(job_id)
            titles[job_id] = job["title"] if job else ""
        return Response({
            "count": applications.count(),
            "results": CandidateJobApplicationSerializer(
                applications,
                many=True,
                context={"job_titles": titles},
            ).data,
        })


class ApplyForJobView(APIView):
    permission_classes = [IsCandidate]

    def post(self, request):
        job_id = request.data.get("job_id")
        if not job_id:
            return Response(
                {"error": "job_id is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        job = get_job(job_id)
        if not job or not job["is_active"]:
            return Response(
                {"error": "Active job not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        try:
            with transaction.atomic():
                application = CandidateJobApplication.objects.create(
                    candidate=request.user,
                    job_id=str(job_id),
                )
        except IntegrityError:
            return Response(
                {"error": "Already applied for this job."},
                status=status.HTTP_409_CONFLICT,
            )
        return Response(
            CandidateJobApplicationSerializer(
                application,
                context={"job_titles": {str(job_id): job["title"]}},
            ).data,
            status=status.HTTP_201_CREATED,
        )


class DashboardStatsView(APIView):
    def get(self, request):
        tables = set(connection.introspection.table_names())
        total_jobs = 0
        if "simulation_job" in tables:
            with connection.cursor() as cursor:
                cursor.execute(
                    "SELECT COUNT(*) FROM simulation_job WHERE is_active = TRUE"
                )
                total_jobs = cursor.fetchone()[0]
        if "jobmatcher_jobdescription" in tables:
            total_jobs += JobDescription.objects.count()
        if managed_table_exists(RecruiterJob):
            total_jobs += RecruiterJob.objects.filter(is_active=True).count()

        total_candidates = 0
        if "simulation_candidate" in tables:
            with connection.cursor() as cursor:
                cursor.execute("SELECT COUNT(*) FROM simulation_candidate")
                total_candidates = cursor.fetchone()[0]
        if managed_table_exists(CandidateProfile):
            total_candidates += CandidateProfile.objects.count()

        statuses = {}
        total_applications = 0
        if "simulation_application" in tables:
            with connection.cursor() as cursor:
                cursor.execute("SELECT COUNT(*) FROM simulation_application")
                total_applications = cursor.fetchone()[0]
                cursor.execute(
                    """
                    SELECT status, COUNT(*)
                    FROM simulation_application
                    GROUP BY status
                    ORDER BY status
                    """
                )
                statuses = dict(cursor.fetchall())
        managed_statuses = {}
        if managed_table_exists(CandidateJobApplication):
            managed_statuses = {
                item["status"]: item["count"]
                for item in CandidateJobApplication.objects.values("status").annotate(
                    count=Count("status")
                )
            }
        total_applications += sum(managed_statuses.values())
        for application_status, count in managed_statuses.items():
            statuses[application_status] = statuses.get(application_status, 0) + count

        return Response({
            "total_jobs": total_jobs,
            "total_candidates": total_candidates,
            "total_applications": total_applications,
            "applications_by_status": statuses,
        })
