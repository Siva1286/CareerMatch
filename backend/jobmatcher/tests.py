from tempfile import TemporaryDirectory

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, TestCase
from django.test.utils import override_settings
from django.contrib.auth import get_user_model
from django.db import ProgrammingError
from rest_framework.test import APIClient

from .exceptions import api_exception_handler
from .matching import match_resume_to_job
from .models import CandidateJobApplication, CandidateProfile, CandidateResume, RecruiterJob


class ResumeMatchingTests(SimpleTestCase):
    def test_match_explains_required_preferred_and_unavailable_components(self):
        result = match_resume_to_job(
            "Python and SQL developer. Built Django APIs with 2 years experience and JavaScript.",
            {
                "title": "Software Engineer",
                "description": "Build Python APIs and database services.",
                "required_skills": ["Python", "Java"],
                "preferred_skills": ["Docker"],
                "experience_level": "mid-level",
            },
        )

        self.assertIn("python", [skill.lower() for skill in result["matched_skills"]])
        self.assertIn("java", [skill.lower() for skill in result["missing_skills"]])
        self.assertEqual(["Docker"], result["missing_preferred_skills"])
        self.assertIsNotNone(result["job_description_similarity"])
        self.assertIn("components", result["score_calculation"])
        self.assertIn("not hiring probability", result["score_calculation"]["disclaimer"])
        self.assertGreaterEqual(result["match_score"], 0)
        self.assertLessEqual(result["match_score"], 100)

    def test_unavailable_experience_is_not_scored_as_zero(self):
        result = match_resume_to_job(
            "Python developer",
            {
                "required_skills": ["Python"],
                "experience_level": "senior",
            },
        )

        self.assertEqual(100, result["match_score"])
        self.assertIsNone(result["experience_relevance"])
        self.assertIn("experience_relevance", result["score_calculation"]["excluded_components"])

    def test_no_evidence_returns_no_score_instead_of_a_zero_score(self):
        result = match_resume_to_job(
            "A resume with no matching job content.",
            {},
        )

        self.assertIsNone(result["match_score"])
        self.assertEqual({}, result["score_calculation"]["components"])


class AccountAndRecruiterApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    def register_candidate(self, email="candidate@example.test"):
        response = self.client.post(
            "/api/auth/register/candidate/",
            {
                "full_name": "Casey Candidate",
                "email": email,
                "password": "StrongPass#239",
            },
            format="json",
        )
        self.assertEqual(201, response.status_code, response.data)
        return response.data

    def register_recruiter(self):
        response = self.client.post(
            "/api/auth/register/recruiter/",
            {
                "full_name": "Riley Recruiter",
                "email": "recruiter@example.test",
                "password": "StrongPass#239",
                "company_name": "Example Studio",
            },
            format="json",
        )
        self.assertEqual(201, response.status_code, response.data)
        return response.data

    def authenticate(self, account):
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {account['access']}")

    def test_registration_login_profile_and_password_change(self):
        weak_password = self.client.post(
            "/api/auth/register/candidate/",
            {
                "full_name": "Casey Candidate",
                "email": "weak@example.test",
                "password": "short",
            },
            format="json",
        )
        self.assertEqual(400, weak_password.status_code)
        account = self.register_candidate()
        self.authenticate(account)

        profile = self.client.get("/api/candidate/profile/")
        self.assertEqual("candidate@example.test", profile.data["email"])
        update = self.client.patch(
            "/api/candidate/profile/",
            {"location": "Bengaluru", "skills": ["Python", "SQL"]},
            format="json",
        )
        self.assertEqual(200, update.status_code)
        self.assertEqual(["Python", "SQL"], update.data["skills"])

        change = self.client.post(
            "/api/auth/change-password/",
            {
                "current_password": "StrongPass#239",
                "new_password": "NewStrongPass#428",
            },
            format="json",
        )
        self.assertEqual(200, change.status_code)

        self.client.credentials()
        login = self.client.post(
            "/api/auth/login/",
            {"email": "CANDIDATE@example.test", "password": "NewStrongPass#428"},
            format="json",
        )
        self.assertEqual(200, login.status_code)

    def test_candidate_registration_creates_hashed_user_profile_and_tokens(self):
        response = self.client.post(
            "/api/auth/register/candidate/",
            {
                "full_name": "Jordan Candidate",
                "email": "Jordan@Example.test",
                "password": "StrongPass#239",
            },
            format="json",
        )

        self.assertEqual(201, response.status_code)
        self.assertEqual(
            {"access", "refresh", "user"},
            set(response.data),
        )
        self.assertEqual("jordan@example.test", response.data["user"]["email"])
        user = get_user_model().objects.get(email="jordan@example.test")
        self.assertTrue(user.check_password("StrongPass#239"))
        self.assertNotEqual("StrongPass#239", user.password)
        self.assertTrue(CandidateProfile.objects.filter(user=user).exists())
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {response.data['access']}"
        )
        self.assertEqual(200, self.client.get("/api/auth/me/").status_code)

    def test_registration_rejects_duplicate_email_with_json_validation_error(self):
        self.register_candidate()

        response = self.client.post(
            "/api/auth/register/candidate/",
            {
                "full_name": "Another Candidate",
                "email": "CANDIDATE@example.test",
                "password": "StrongPass#239",
            },
            format="json",
        )

        self.assertEqual(400, response.status_code)
        self.assertIn("email", response.data)

    def test_login_returns_json_errors_for_invalid_email_and_credentials(self):
        malformed_email = self.client.post(
            "/api/auth/login/",
            {"email": "not-an-email", "password": "StrongPass#239"},
            format="json",
        )
        self.assertEqual(400, malformed_email.status_code)
        self.assertIn("email", malformed_email.data)

        unknown_email = self.client.post(
            "/api/auth/login/",
            {"email": "missing@example.test", "password": "StrongPass#239"},
            format="json",
        )
        self.assertEqual(401, unknown_email.status_code)
        self.assertEqual("Invalid email or password.", unknown_email.data["detail"])

        self.register_candidate()
        wrong_password = self.client.post(
            "/api/auth/login/",
            {"email": "candidate@example.test", "password": "WrongPass#239"},
            format="json",
        )
        self.assertEqual(401, wrong_password.status_code)
        self.assertEqual("Invalid email or password.", wrong_password.data["detail"])

    def test_unhandled_api_errors_return_generic_json(self):
        error = ProgrammingError("relation does not exist")

        with self.assertLogs("jobmatcher.exceptions", level="ERROR"):
            response = api_exception_handler(error, {})

        self.assertEqual(500, response.status_code)
        self.assertEqual(
            {"detail": "The server could not complete this request. Please try again later."},
            response.data,
        )

    def test_recruiter_jobs_are_owned_and_public_when_active(self):
        recruiter = self.register_recruiter()
        self.authenticate(recruiter)
        created = self.client.post(
            "/api/recruiter/jobs/",
            {
                "title": "Backend Engineer",
                "description": "Build Python and PostgreSQL services.",
                "location": "Remote",
                "job_category": "Engineering",
                "employment_type": "Full-time",
                "experience_level": "Mid-level",
                "required_skills": ["Python", "PostgreSQL"],
                "preferred_skills": ["Docker"],
            },
            format="json",
        )
        self.assertEqual(201, created.status_code, created.data)
        job_id = created.data["job_id"]

        candidate = self.register_candidate()
        self.authenticate(candidate)
        public_jobs = self.client.get("/api/jobs/")
        self.assertIn(job_id, [job["job_id"] for job in public_jobs.data["results"]])
        recommendations = self.client.post(
            "/api/recommendations/",
            {"resume_text": "Python and PostgreSQL engineer building backend services."},
            format="json",
        )
        self.assertEqual(200, recommendations.status_code)
        match = next(item for item in recommendations.data["results"] if item["job_id"] == job_id)
        self.assertIsNotNone(match["match_score"])
        self.assertIn("preferred_skills", match)
        self.assertIn("score_calculation", match)
        self.assertEqual(403, self.client.get("/api/recruiter/jobs/").status_code)

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {recruiter['access']}")
        edit = self.client.patch(
            f"/api/recruiter/jobs/{job_id}/",
            {"title": "Senior Backend Engineer"},
            format="json",
        )
        self.assertEqual(200, edit.status_code)
        self.assertEqual("Senior Backend Engineer", edit.data["title"])
        self.assertEqual(204, self.client.delete(f"/api/recruiter/jobs/{job_id}/").status_code)
        self.assertFalse(RecruiterJob.objects.get(job_id=job_id).is_active)

    def test_applications_are_scoped_to_the_authenticated_candidate(self):
        recruiter = self.register_recruiter()
        self.authenticate(recruiter)
        job = self.client.post(
            "/api/recruiter/jobs/",
            {
                "title": "Data Analyst",
                "description": "Use Python and SQL to analyze data.",
                "required_skills": ["Python", "SQL"],
            },
            format="json",
        )
        self.assertEqual(201, job.status_code)

        first_candidate = self.register_candidate()
        self.authenticate(first_candidate)
        applied = self.client.post(
            "/api/apply/",
            {"job_id": job.data["job_id"]},
            format="json",
        )
        self.assertEqual(201, applied.status_code, applied.data)
        self.assertEqual(1, CandidateJobApplication.objects.count())
        self.assertEqual(409, self.client.post(
            "/api/apply/",
            {"job_id": job.data["job_id"]},
            format="json",
        ).status_code)
        self.assertEqual(1, self.client.get("/api/applications/").data["count"])

        second_candidate = self.register_candidate("another@example.test")
        self.authenticate(second_candidate)
        self.assertEqual(0, self.client.get("/api/applications/").data["count"])

    def test_logout_blacklists_the_refresh_token(self):
        account = self.register_candidate()
        self.authenticate(account)
        logout = self.client.post(
            "/api/auth/logout/",
            {"refresh": account["refresh"]},
            format="json",
        )
        self.assertEqual(204, logout.status_code)
        refresh = self.client.post(
            "/api/auth/refresh/",
            {"refresh": account["refresh"]},
            format="json",
        )
        self.assertEqual(401, refresh.status_code)

    def test_candidate_resume_files_are_only_visible_to_the_owner(self):
        account = self.register_candidate()
        profile = CandidateProfile.objects.get(user__email="candidate@example.test")
        with TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                resume = CandidateResume.objects.create(
                    user=profile.user,
                    file=SimpleUploadedFile("resume.docx", b"private resume content"),
                    original_filename="resume.docx",
                    extracted_text="private resume content",
                    content_hash="a" * 64,
                )
                self.authenticate(account)
                self.assertEqual(1, self.client.get("/api/candidate/resumes/").data["count"])
                download = self.client.get(
                    f"/api/candidate/resumes/{resume.pk}/download/"
                )
                self.assertEqual(200, download.status_code)
                self.assertEqual(b"private resume content", b"".join(download.streaming_content))
                download.close()

                other_account = self.register_candidate("another@example.test")
                self.authenticate(other_account)
                self.assertEqual(0, self.client.get("/api/candidate/resumes/").data["count"])
                self.assertEqual(
                    404,
                    self.client.get(
                        f"/api/candidate/resumes/{resume.pk}/download/"
                    ).status_code,
                )
