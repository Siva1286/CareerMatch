import requests
from pathlib import Path


def main():
    url = "http://127.0.0.1:8000/api/upload-resume/"

    # This script is in backend\jobmatcher.
    # The sample resume is in the backend folder.
    resume_path = (
        Path(__file__).resolve().parent.parent / "sample_resume.docx"
    )

    if not resume_path.exists():
        print(f"Resume file not found: {resume_path}")
        print("Make sure sample_resume.docx exists in the backend folder.")
        return

    try:
        with resume_path.open("rb") as resume:
            response = requests.post(
                url,
                files={"resume": (resume_path.name, resume)},
                timeout=30,
            )

        print("Status:", response.status_code)

        try:
            data = response.json()
            # Don't print the full extracted resume text.
            data.pop("extracted_text", None)
            print("Response:", data)
        except ValueError:
            print("Response:", response.text)

    except requests.exceptions.ConnectionError:
        print("Could not connect to Django.")
        print("Start the server in another terminal with: python manage.py runserver")
    except requests.exceptions.RequestException as error:
        print("Request failed:", error)


if __name__ == "__main__":
    main()