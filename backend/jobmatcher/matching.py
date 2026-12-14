import re
from collections.abc import Iterable

from django.conf import settings
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity


MATCH_WEIGHTS = settings.RESUME_MATCH_WEIGHTS

_WORD_RE = re.compile(r"[a-z0-9+#.]+")
_EXPERIENCE_RE = re.compile(
    r"\b(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)"
    r"(?:\s+of)?\s+(?:relevant\s+)?experience\b",
    re.IGNORECASE,
)
_EXPERIENCE_LEVELS = {
    "intern": (0, 1),
    "entry": (0, 2),
    "junior": (0, 3),
    "mid": (2, 6),
    "intermediate": (2, 6),
    "senior": (5, 10),
    "lead": (7, 15),
    "principal": (8, 20),
    "director": (10, 30),
}
_STOP_WORDS = {
    "and", "are", "for", "from", "with", "the", "this", "that", "you",
    "your", "will", "our", "have", "has", "job", "role", "work",
}


def clean_text(text):
    return " ".join(_WORD_RE.findall(str(text or "").lower()))


def _contains_skill(text, skill):
    normalized_skill = clean_text(skill)
    if not normalized_skill:
        return False
    pattern = r"(?<![a-z0-9+#.])" + re.escape(normalized_skill) + r"(?![a-z0-9+#.])"
    return re.search(pattern, clean_text(text)) is not None


def _unique_skills(skills: Iterable | None):
    if not skills:
        return []
    return sorted({
        str(skill).strip()
        for skill in skills
        if str(skill).strip()
    }, key=str.casefold)


def _cosine_similarity(resume_text, job_text):
    resume = clean_text(resume_text)
    job = clean_text(job_text)
    if not resume or not job:
        return None
    try:
        vectors = TfidfVectorizer(stop_words="english", ngram_range=(1, 2)).fit_transform(
            [resume, job]
        )
    except ValueError:
        return None
    return float(cosine_similarity(vectors[0:1], vectors[1:2])[0][0])


def _role_relevance(resume_text, role):
    terms = [
        term for term in clean_text(role).split()
        if term not in _STOP_WORDS and len(term) > 1
    ]
    if not terms:
        return None
    matched = sum(_contains_skill(resume_text, term) for term in set(terms))
    return matched / len(set(terms))


def _experience_years(text):
    matches = _EXPERIENCE_RE.findall(text or "")
    if not matches:
        return None
    return max(float(value) for value in matches)


def _experience_relevance(resume_text, experience_level):
    candidate_years = _experience_years(resume_text)
    if candidate_years is None or not experience_level:
        return None
    level = str(experience_level).casefold()
    for label, (minimum, maximum) in _EXPERIENCE_LEVELS.items():
        if label in level:
            if candidate_years < minimum:
                return max(0.0, candidate_years / minimum) if minimum else 1.0
            if candidate_years > maximum:
                return max(0.0, maximum / candidate_years)
            return 1.0
    number_range = re.search(r"(\d+)\s*(?:-|to)\s*(\d+)\s*years?", level)
    if number_range:
        minimum, maximum = map(float, number_range.groups())
        if candidate_years < minimum:
            return candidate_years / minimum if minimum else 1.0
        if candidate_years > maximum:
            return maximum / candidate_years
        return 1.0
    return None


def match_resume_to_job(resume_text, job):
    required_skills = _unique_skills(job.get("required_skills") or [])
    preferred_skills = _unique_skills(job.get("preferred_skills") or [])
    matched_required = [
        skill for skill in required_skills if _contains_skill(resume_text, skill)
    ]
    missing_required = [
        skill for skill in required_skills if skill not in matched_required
    ]
    matched_preferred = [
        skill for skill in preferred_skills if _contains_skill(resume_text, skill)
    ]
    missing_preferred = [
        skill for skill in preferred_skills if skill not in matched_preferred
    ]

    required_score = (
        len(matched_required) / len(required_skills) if required_skills else None
    )
    preferred_score = (
        len(matched_preferred) / len(preferred_skills) if preferred_skills else None
    )
    job_description = job.get("description") or job.get("job_description") or ""
    role = job.get("title") or job.get("job_role") or ""
    similarity = _cosine_similarity(resume_text, job_description)
    role_relevance = _role_relevance(resume_text, role)
    experience_relevance = _experience_relevance(
        resume_text, job.get("experience_level")
    )

    resume_terms = set(clean_text(resume_text).split())
    job_terms = set(clean_text(f"{role} {job_description}").split()) - _STOP_WORDS
    resume_relevance = (
        len(resume_terms & job_terms) / len(job_terms) if job_terms else None
    )

    components = {
        "required_skills": required_score,
        "preferred_skills": preferred_score,
        "description_similarity": similarity,
        "resume_relevance": resume_relevance,
        "role_relevance": role_relevance,
        "experience_relevance": experience_relevance,
    }
    available = {
        name: (value, MATCH_WEIGHTS[name])
        for name, value in components.items()
        if value is not None and MATCH_WEIGHTS[name] > 0
    }
    total_weight = sum(weight for _, weight in available.values())
    score = (
        round(100 * sum(value * weight for value, weight in available.values()) / total_weight, 2)
        if total_weight
        else None
    )

    strengths = []
    improvements = []
    recommendations = []
    if matched_required:
        strengths.append(f"Your resume demonstrates {len(matched_required)} required skill(s).")
    if similarity is not None and similarity >= 0.25:
        strengths.append("Your resume includes language relevant to this job description.")
    if role_relevance is not None and role_relevance >= 0.5:
        strengths.append("Your experience and skills reference this job's role.")
    if missing_required:
        improvements.append("Add evidence for required skills you genuinely have, where relevant.")
        recommendations.append(
            "If you have these skills, make them explicit in your skills or project experience: "
            + ", ".join(missing_required)
            + "."
        )
    if missing_preferred:
        improvements.append("Some preferred skills are not evident in the resume.")
    if not strengths:
        improvements.append("The resume provides limited evidence related to this job.")
        recommendations.append(
            "Tailor your summary and experience bullets to the job's actual responsibilities "
            "without adding skills or experience you do not have."
        )

    score_calculation = {
        "method": "Weighted average of available resume-to-job evidence components.",
        "components": {
            name: {
                "score": round(value * 100, 2),
                "weight": round(weight / total_weight, 4),
            }
            for name, (value, weight) in available.items()
        },
        "excluded_components": [
            name for name, value in components.items() if value is None
        ],
        "disclaimer": "This score describes document-to-job relevance, not hiring probability or job performance.",
    }

    return {
        "match_score": score,
        "matched_skills": matched_required,
        "missing_skills": missing_required,
        "required_skills": required_skills,
        "preferred_skills": preferred_skills,
        "matched_preferred_skills": matched_preferred,
        "missing_preferred_skills": missing_preferred,
        "resume_relevance": round(resume_relevance * 100, 2) if resume_relevance is not None else None,
        "job_description_similarity": round(similarity * 100, 2) if similarity is not None else None,
        "role_relevance": round(role_relevance * 100, 2) if role_relevance is not None else None,
        "experience_relevance": round(experience_relevance * 100, 2) if experience_relevance is not None else None,
        "strengths": strengths,
        "areas_for_improvement": improvements,
        "recommendations": recommendations,
        "score_calculation": score_calculation,
        "score_method": "weighted_resume_job_relevance",
    }
