from pathlib import Path

from docx import Document
from PyPDF2 import PdfReader

from django.shortcuts import get_object_or_404

from rest_framework import generics, status
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.response import Response
from rest_framework.views import APIView

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from .models import JobDescription
from .serializers import JobDescriptionSerializer


MAX_RESUME_SIZE = 10 * 1024 * 1024  # 10 MB
ALLOWED_RESUME_EXTENSIONS = {".pdf", ".docx"}


def extract_resume_text(resume):
    """Extract readable text from an uploaded PDF or DOCX resume."""
    extension = Path(resume.name).suffix.lower()

    if extension not in ALLOWED_RESUME_EXTENSIONS:
        raise ValueError("Only PDF and DOCX files are supported.")

    if resume.size > MAX_RESUME_SIZE:
        raise ValueError("Resume must not exceed 10 MB.")

    try:
        if extension == ".pdf":
            reader = PdfReader(resume)

            if reader.is_encrypted:
                raise ValueError(
                    "Password-protected PDFs are not supported."
                )

            text = "\n".join(
                page.extract_text() or ""
                for page in reader.pages
            )
        else:
            document = Document(resume)
            text = "\n".join(
                paragraph.text
                for paragraph in document.paragraphs
            )

    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(
            "Could not read the file. Please upload a valid PDF or DOCX."
        ) from exc

    if not text.strip():
        raise ValueError(
            "No readable text found. Please upload a text-based PDF or DOCX."
        )

    return text


class ResumeUploadView(APIView):
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        resume = request.FILES.get("resume")

        if not resume:
            return Response(
                {"error": "Please upload a resume in the 'resume' field."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            resume_text = extract_resume_text(resume)
        except ValueError as error:
            return Response(
                {"error": str(error)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "message": "Resume processed successfully.",
                "filename": resume.name,
                "extracted_text": resume_text,
            },
            status=status.HTTP_200_OK,
        )


class JobDescriptionListCreateView(generics.ListCreateAPIView):
    queryset = JobDescription.objects.all().order_by("-created_at")
    serializer_class = JobDescriptionSerializer


class ResumeMatchView(APIView):
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        resume = request.FILES.get("resume")
        job_id = request.data.get("job_id")

        if not resume:
            return Response(
                {"error": "Please upload a resume in the 'resume' field."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not job_id:
            return Response(
                {"error": "Please provide a job_id."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            job_id = int(job_id)
        except (TypeError, ValueError):
            return Response(
                {"error": "job_id must be a valid integer."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        job = get_object_or_404(JobDescription, id=job_id)

        try:
            resume_text = extract_resume_text(resume)
        except ValueError as error:
            return Response(
                {"error": str(error)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        job_text = job.job_description.strip()

        if not job_text:
            return Response(
                {"error": "The job description is empty."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        vectorizer = TfidfVectorizer(
            stop_words="english",
            ngram_range=(1, 2),
        )

        try:
            vectors = vectorizer.fit_transform([resume_text, job_text])
        except ValueError:
            return Response(
                {
                    "error": (
                        "Not enough readable text to calculate a match score."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        similarity = cosine_similarity(vectors[0:1], vectors[1:2])[0][0]
        match_score = round(float(similarity) * 100, 2)

        feature_names = vectorizer.get_feature_names_out()
        resume_vector = vectors[0].toarray()[0]
        job_vector = vectors[1].toarray()[0]

        missing_terms = []
        for index, term in enumerate(feature_names):
            if job_vector[index] > 0 and resume_vector[index] == 0:
                missing_terms.append((term, job_vector[index]))

        missing_terms.sort(key=lambda item: item[1], reverse=True)
        missing_terms = [term for term, _ in missing_terms[:10]]

        return Response(
            {
                "company_name": job.company_name,
                "job_role": job.job_role,
                "job_id": job.id,
                "match_score": match_score,
                "missing_terms": missing_terms,
                "message": "Resume and job description compared successfully.",
            },
            status=status.HTTP_200_OK,
        )