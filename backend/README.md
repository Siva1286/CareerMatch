# CareerMatch backend

## Local setup

1. Copy `.env.example` to `.env` and set a random `SECRET_KEY`. Leave `DATABASE_URL` empty to use the local SQLite fallback.
2. Install dependencies with `pip install -r requirements.txt`.
3. Run additive migrations with `python manage.py migrate`.
4. Start the API with `python manage.py runserver`.

The simulation tables (`simulation_*` and `resume_dataset`) remain unmanaged and read-only in Django. The application migrations create only managed account, resume, recruiter-job, application, and token-blacklist tables; they do not recreate or seed the simulation dataset.

Run the backend tests with `python manage.py test jobmatcher --settings=config.test_settings`. This test settings module forces an in-memory SQLite database so test runs cannot create or modify a PostgreSQL test database.

## API and matching

JWT access tokens expire after 20 minutes and refresh tokens after 7 days. Refresh tokens rotate and are blacklisted at logout. Candidate and recruiter endpoints require an authenticated account of the matching role.

Matching weights can be changed through `RESUME_MATCH_WEIGHTS` in `.env`. Components without input data are excluded and the remaining weights are normalized. Scores express resume-to-job relevance only; they are not hiring probabilities or performance predictions.

## Deployment configuration

- Set `DEBUG=False`, a unique secret of at least 32 bytes, `ALLOWED_HOSTS`, and `CORS_ALLOWED_ORIGINS`.
- Set `DATABASE_URL` to the private Supabase PostgreSQL connection string. Never place this value in frontend variables.
- Run `python manage.py migrate` against the deployment database to create the new managed tables. No data migration of simulation records is required.
- Set `MEDIA_ROOT` to a durable, private volume. Uploaded resumes must not be served as public static files. The candidate download endpoint checks ownership.
- Configure the host's HTTPS termination and backups. No cloud account credentials or deployment target are included in this repository.
