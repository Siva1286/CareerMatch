
import { useEffect, useState } from "react";
import { api } from "./services/api";
import "./index.css";

function App() {
  const [stats, setStats] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [resumeFile, setResumeFile] = useState(null);
  const [resumeText, setResumeText] = useState("");
  const [recommendations, setRecommendations] = useState([]);
  const [selectedJob, setSelectedJob] = useState("");
  const [matchResult, setMatchResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [matching, setMatching] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    async function loadDashboard() {
      try {
        const [statsData, jobsData] = await Promise.all([
          api.getDashboardStats(),
          api.getJobs(),
        ]);

        setStats(statsData);
        setJobs(jobsData.results || []);
      } catch (err) {
        setError(`Could not connect to the backend: ${err.message}`);
      }
    }

    loadDashboard();
  }, []);

  async function handleResumeUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    setError("");
    setMessage("");
    setMatchResult(null);
    setRecommendations([]);

    const extension = file.name.split(".").pop().toLowerCase();

    if (!["pdf", "docx"].includes(extension)) {
      setError("Please upload a PDF or DOCX resume.");
      event.target.value = "";
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError("Your resume must be smaller than 10 MB.");
      event.target.value = "";
      return;
    }

    setResumeFile(file);
    setLoading(true);

    try {
      const uploadData = await api.uploadResume(file);
      setResumeText(uploadData.extracted_text);

      const recommendationData = await api.getRecommendations(
        uploadData.extracted_text
      );

      setRecommendations(recommendationData.results || []);
      setMessage("Resume analyzed successfully. Your job recommendations are ready.");
    } catch (err) {
      setError(err.message);
      setResumeFile(null);
      setResumeText("");
    } finally {
      setLoading(false);
    }
  }

  async function handleMatch() {
    if (!resumeFile || !selectedJob) {
      setError("Upload a resume and select a job before matching.");
      return;
    }

    setError("");
    setMatchResult(null);
    setMatching(true);

    try {
      const result = await api.matchResume(resumeFile, selectedJob);
      setMatchResult(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setMatching(false);
    }
  }

  const selectedJobData = jobs.find(
    (job) => job.job_id === selectedJob
  );

  const statusItems = Object.entries(
    stats?.applications_by_status || {}
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">C</div>
          <div>
            <h2>CareerMatch</h2>
            <span>AI Career Platform</span>
          </div>
        </div>

        <p className="nav-heading">WORKSPACE</p>

        <a className="nav-link active" href="#dashboard">▦ Dashboard</a>
        <a className="nav-link" href="#resume">▤ Resume Analysis</a>
        <a className="nav-link" href="#recommendations">✧ Job Recommendations</a>
        <a className="nav-link" href="#jobs">⌕ Explore Jobs</a>

        <div className="sidebar-bottom">
          <div className="help-card">
            <span className="help-icon">✦</span>
            <strong>CareerMatch AI</strong>
            <p>Discover opportunities that match your skills.</p>
          </div>
          <span className="version">CareerMatch · v1.0</span>
        </div>
      </aside>

      <main className="main-content" id="dashboard">
        <header className="topbar">
          <div>
            <span className="eyebrow">CAREER WORKSPACE</span>
            <h1>Resume Matching Dashboard</h1>
            <p>Turn your skills into your next career opportunity.</p>
          </div>
          <div className="profile">
            <div className="avatar">U</div>
            <div>
              <strong>Candidate</strong>
              <span>Job Seeker</span>
            </div>
          </div>
        </header>

        {error && <div className="alert error">{error}</div>}
        {message && <div className="alert success">{message}</div>}

        <section className="stats-grid">
          <StatCard
            label="Available Jobs"
            value={stats?.total_jobs ?? "—"}
            icon="▤"
          />
          <StatCard
            label="Candidates"
            value={stats?.total_candidates ?? "—"}
            icon="♙"
          />
          <StatCard
            label="Applications"
            value={stats?.total_applications ?? "—"}
            icon="▣"
          />
          <StatCard
            label="Job Categories"
            value={new Set(jobs.map((job) => job.job_category)).size || "—"}
            icon="✧"
          />
        </section>

        <section className="section" id="resume">
          <div className="section-heading">
            <div>
              <span className="eyebrow">START HERE</span>
              <h2>Analyze your resume</h2>
              <p>Upload your resume to discover matching job opportunities.</p>
            </div>
            <span className="step-pill">01 · Resume upload</span>
          </div>

          <label className="upload-box" htmlFor="resume-file">
            <div className="upload-icon">↑</div>
            <h3>{resumeFile ? resumeFile.name : "Upload your resume"}</h3>
            <p>
              {resumeFile
                ? "Choose another file to replace this resume."
                : "Drag your resume here or click to browse"}
            </p>
            <span className="upload-button">
              {resumeFile ? "Change resume" : "Choose PDF or DOCX"}
            </span>
            <small>Maximum file size: 10 MB</small>
            <input
              id="resume-file"
              type="file"
              accept=".pdf,.docx"
              onChange={handleResumeUpload}
            />
          </label>

          {loading && (
            <div className="loading">
              <span className="spinner" />
              Extracting resume text and finding matching jobs...
            </div>
          )}

          {resumeText && !loading && (
            <div className="resume-success">
              <span className="success-check">✓</span>
              <div>
                <strong>Resume successfully processed</strong>
                <p>{resumeText.length.toLocaleString()} characters extracted</p>
              </div>
            </div>
          )}
        </section>

        {recommendations.length > 0 && (
          <section className="section" id="recommendations">
            <div className="section-heading">
              <div>
                <span className="eyebrow">PERSONALIZED RESULTS</span>
                <h2>Recommended jobs</h2>
                <p>Ranked by overlap between your resume and job skills.</p>
              </div>
              <span className="result-count">
                {recommendations.length} matches
              </span>
            </div>

            <div className="recommendation-grid">
              {recommendations.slice(0, 6).map((job) => (
                <article className="job-card" key={job.job_id}>
                  <div className="job-card-top">
                    <div className="company-icon">
                      {job.title?.charAt(0)?.toUpperCase() || "J"}
                    </div>
                    <span className="match-tag">
                      {job.match_score}% skill overlap
                    </span>
                  </div>
                  <h3>{job.title}</h3>
                  <p className="job-category">{job.job_category}</p>
                  <div className="job-meta">
                    <span>⌖ {job.location || "Location not specified"}</span>
                    <span>◷ {job.experience_level || "Experience flexible"}</span>
                  </div>
                  <div className="skill-preview">
                    {(job.matched_skills || []).slice(0, 4).map((skill) => (
                      <span className="skill-chip" key={skill}>{skill}</span>
                    ))}
                  </div>
                  <button
                    className="outline-button"
                    onClick={() => {
                      setSelectedJob(job.job_id);
                      document.getElementById("match-tool")?.scrollIntoView({
                        behavior: "smooth",
                      });
                    }}
                  >
                    Analyze this job →
                  </button>
                </article>
              ))}
            </div>
          </section>
        )}

        <section className="section" id="match-tool">
          <div className="section-heading">
            <div>
              <span className="eyebrow">SKILL COMPARISON</span>
              <h2>Check your job match</h2>
              <p>Compare your uploaded resume with a specific job.</p>
            </div>
            <span className="step-pill">02 · Match analysis</span>
          </div>

          <div className="match-panel">
            <div className="match-form">
              <label htmlFor="job-select">Select a job opportunity</label>
              <select
                id="job-select"
                value={selectedJob}
                onChange={(event) => setSelectedJob(event.target.value)}
              >
                <option value="">Choose a job</option>
                {jobs.map((job) => (
                  <option key={job.job_id} value={job.job_id}>
                    {job.title} — {job.location}
                  </option>
                ))}
              </select>

              {selectedJobData && (
                <p className="selected-job">
                  {selectedJobData.job_category} ·{" "}
                  {selectedJobData.experience_level}
                </p>
              )}

              <button
                className="primary-button"
                onClick={handleMatch}
                disabled={!resumeFile || !selectedJob || matching}
              >
                {matching ? "Analyzing..." : "Calculate my match"}
              </button>
              {!resumeFile && (
                <small className="hint">Upload your resume first.</small>
              )}
            </div>

            <div className="match-placeholder">
              {matchResult ? (
                <>
                  <div
                    className="score-circle"
                    style={{
                      "--score": `${matchResult.match_score}%`,
                    }}
                  >
                    <div>
                      <strong>{matchResult.match_score}%</strong>
                      <span>Skill overlap</span>
                    </div>
                  </div>
                  <h3>{matchResult.title}</h3>
                  <p>Resume and job skill comparison complete.</p>
                </>
              ) : (
                <>
                  <div className="placeholder-icon">✧</div>
                  <h3>Your match analysis appears here</h3>
                  <p>Upload a resume and select a job to calculate skill overlap.</p>
                </>
              )}
            </div>
          </div>

          {matchResult && (
            <div className="skills-grid">
              <SkillList
                title="Matched skills"
                skills={matchResult.matched_skills}
                type="matched"
              />
              <SkillList
                title="Skills to improve"
                skills={matchResult.missing_skills}
                type="missing"
              />
            </div>
          )}

          <p className="disclaimer">
            Match percentages represent skill overlap in the resume text.
            They are not validated AI hiring predictions.
          </p>
        </section>

        <section className="section" id="jobs">
          <div className="section-heading">
            <div>
              <span className="eyebrow">OPPORTUNITIES</span>
              <h2>Explore available jobs</h2>
              <p>Browse opportunities from your CareerMatch database.</p>
            </div>
            <span className="result-count">{jobs.length} jobs available</span>
          </div>

          <div className="job-list">
            {jobs.slice(0, 8).map((job) => (
              <div className="job-row" key={job.job_id}>
                <div className="company-icon small">
                  {job.title?.charAt(0)?.toUpperCase() || "J"}
                </div>
                <div className="job-row-info">
                  <strong>{job.title}</strong>
                  <span>
                    {job.job_category} · {job.location} · {job.experience_level}
                  </span>
                </div>
                <button
                  className="text-button"
                  onClick={() => {
                    setSelectedJob(job.job_id);
                    document.getElementById("match-tool")?.scrollIntoView({
                      behavior: "smooth",
                    });
                  }}
                >
                  Check match →
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="section">
          <div className="section-heading">
            <div>
              <span className="eyebrow">APPLICATION INSIGHTS</span>
              <h2>Application overview</h2>
              <p>Current application status distribution in the database.</p>
            </div>
          </div>
          <div className="status-grid">
            {statusItems.map(([status, count]) => (
              <div className="status-card" key={status}>
                <span>{status}</span>
                <strong>{count.toLocaleString()}</strong>
              </div>
            ))}
          </div>
        </section>

        <footer className="footer">
          CareerMatch AI · Connecting skills with opportunities.
        </footer>
      </main>
    </div>
  );
}

function StatCard({ label, value, icon }) {
  return (
    <div className="stat-card">
      <div className="stat-icon">{icon}</div>
      <span>{label}</span>
      <strong>{value.toLocaleString?.() ?? value}</strong>
    </div>
  );
}

function SkillList({ title, skills = [], type }) {
  return (
    <div className="skill-list-card">
      <h3>{title} <span>{skills?.length || 0}</span></h3>
      {skills?.length ? (
        <div className="skill-list">
          {skills.map((skill) => (
            <span className={`skill-chip ${type}`} key={skill}>
              {type === "matched" ? "✓" : "+"} {skill}
            </span>
          ))}
        </div>
      ) : (
        <p className="empty-skills">No skills in this group.</p>
      )}
    </div>
  );
}

export default App;
