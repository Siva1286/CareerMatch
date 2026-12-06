
import json
import re
import uuid
from pathlib import Path

from django.db import connection, transaction
from django.utils import timezone

from docx import Document
from pypdf import PdfReader

from rest_framework import status
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.response import Response
from rest_framework.views import APIView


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


def get_job(job_id):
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
    return jobs[0] if jobs else None


def job_skills(job):
    if job.get("required_skills_json"):
        return normalize_skills(job["required_skills_json"])
    return normalize_skills(job.get("required_skills"))


def skill_match(resume_text, skills):
    text = resume_text.lower()
    required = normalize_skills(skills)

    matched = [skill for skill in required if skill in text]
    missing = [skill for skill in required if skill not in matched]

    score = round(len(matched) / len(required) * 100, 2) if required else 0

    return {
        "match_score": score,
        "matched_skills": matched,
        "missing_skills": missing,
        "score_method": "skill_overlap",
    }


class JobListView(APIView):
    def get(self, request):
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

        jobs = fetch_jobs(sql, params)

        for job in jobs:
            job["skills"] = job_skills(job)

        return Response({"count": len(jobs), "results": jobs})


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
            categories = [row[0] for row in cursor.fetchall()]

        return Response({"categories": categories})


class JobLocationsView(APIView):
    def get(self, request):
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
            locations = [row[0] for row in cursor.fetchall()]

        return Response({"locations": locations})


class ResumeUploadView(APIView):
    parser_classes = [MultiPartParser, FormParser]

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

        return Response({
            "filename": uploaded_file.name,
            "extracted_text": text,
            "message": "Resume processed successfully.",
        })


class ResumeMatchView(APIView):
    parser_classes = [MultiPartParser, FormParser]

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

        return Response({
            "job_id": job["job_id"],
            "title": job["title"],
            **skill_match(resume_text, job_skills(job)),
            "message": (
                "Skill overlap calculated. This is not a validated "
                "AI hiring prediction."
            ),
        })


class JobRecommendationsView(APIView):
    def post(self, request):
        resume_text = str(request.data.get("resume_text", "")).lower()
        supplied_skills = normalize_skills(request.data.get("skills", []))

        if not resume_text and not supplied_skills:
            return Response(
                {"error": "Provide resume_text or skills."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        filters = request.data.get("filters", {})
        if not isinstance(filters, dict):
            filters = {}

        jobs = fetch_jobs(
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

        results = []

        for job in jobs:
            if filters.get("location") and filters["location"].lower() not in (
                job.get("location") or ""
            ).lower():
                continue

            if filters.get("category") and filters["category"].lower() not in (
                job.get("job_category") or ""
            ).lower():
                continue

            if filters.get("experience") and filters["experience"].lower() not in (
                job.get("experience_level") or ""
            ).lower():
                continue

            try:
                if filters.get("min_salary") is not None:
                    if job["max_salary"] is None or job["max_salary"] < int(filters["min_salary"]):
                        continue

                if filters.get("max_salary") is not None:
                    if job["min_salary"] is None or job["min_salary"] > int(filters["max_salary"]):
                        continue
            except (TypeError, ValueError):
                return Response(
                    {"error": "Salary filters must be valid numbers."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            required = job_skills(job)
            matched = [
                skill for skill in required
                if skill in resume_text or skill in supplied_skills
            ]
            missing = [skill for skill in required if skill not in matched]

            job["match_score"] = (
                round(len(matched) / len(required) * 100, 2)
                if required else 0
            )
            job["matched_skills"] = matched
            job["missing_skills"] = missing
            job["score_method"] = "skill_overlap"
            results.append(job)

        results.sort(key=lambda item: item["match_score"], reverse=True)

        return Response({
            "count": len(results),
            "results": results[:50],
            "message": "Ranked by skill overlap, not a validated hiring prediction.",
        })


class ApplicationListView(APIView):
    def get(self, request):
        candidate_id = request.query_params.get("candidate_id")

        if not candidate_id:
            return Response(
                {"error": "candidate_id is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        applications = fetch_jobs(
            """
            SELECT a.application_id, a.candidate_id, a.job_id,
                   a.status, a.applied_at, j.title
            FROM simulation_application a
            LEFT JOIN simulation_job j ON j.job_id = a.job_id
            WHERE a.candidate_id = %s
            ORDER BY a.applied_at DESC
            """,
            [candidate_id],
        )

        return Response({
            "count": len(applications),
            "results": applications,
        })


class ApplyForJobView(APIView):
    def post(self, request):
        candidate_id = request.data.get("candidate_id")
        job_id = request.data.get("job_id")

        if not candidate_id or not job_id:
            return Response(
                {"error": "candidate_id and job_id are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        job = get_job(job_id)
        if not job or not job["is_active"]:
            return Response(
                {"error": "Active job not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        with transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute(
                    "SELECT 1 FROM simulation_candidate WHERE candidate_id = %s",
                    [candidate_id],
                )
                if not cursor.fetchone():
                    return Response(
                        {"error": "Candidate not found."},
                        status=status.HTTP_404_NOT_FOUND,
                    )

                cursor.execute(
                    """
                    SELECT 1 FROM simulation_application
                    WHERE candidate_id = %s AND job_id = %s
                    LIMIT 1
                    """,
                    [candidate_id, job_id],
                )
                if cursor.fetchone():
                    return Response(
                        {"error": "Already applied for this job."},
                        status=status.HTTP_409_CONFLICT,
                    )

                application_id = str(uuid.uuid4())
                cursor.execute(
                    """
                    INSERT INTO simulation_application
                    (application_id, candidate_id, job_id, status, applied_at, is_synthetic)
                    VALUES (%s, %s, %s, %s, %s, FALSE)
                    """,
                    [
                        application_id,
                        candidate_id,
                        job_id,
                        "Applied",
                        timezone.now(),
                    ],
                )

        return Response(
            {
                "application_id": application_id,
                "candidate_id": candidate_id,
                "job_id": job_id,
                "status": "Applied",
            },
            status=status.HTTP_201_CREATED,
        )


class DashboardStatsView(APIView):
    def get(self, request):
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT COUNT(*) FROM simulation_job WHERE is_active = TRUE"
            )
            total_jobs = cursor.fetchone()[0]

            cursor.execute("SELECT COUNT(*) FROM simulation_candidate")
            total_candidates = cursor.fetchone()[0]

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

        return Response({
            "total_jobs": total_jobs,
            "total_candidates": total_candidates,
            "total_applications": total_applications,
            "applications_by_status": statuses,
        })
