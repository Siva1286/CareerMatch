import { useEffect, useState } from "react";
import ResumeUpload from "../components/ResumeUpload";
import MatchResult from "../components/MatchResult";
import { getJobs, matchResume } from "../services/api";

export default function Dashboard({ activePage }) {
  const [jobs, setJobs] = useState([]);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [loadingMatch, setLoadingMatch] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);

  useEffect(() => {
    async function loadJobs() {
      try {
        const data = await getJobs();
        setJobs(data);
        setError("");
      } catch (err) {
        setError(err.message);
      } finally {
        setLoadingJobs(false);
      }
    }

    loadJobs();
  }, []);

  async function handleAnalyze(file, jobId) {
    setLoadingMatch(true);
    setError("");
    setResult(null);

    try {
      const data = await matchResume(file, jobId);

      setResult(data);

      setHistory((previous) => [
        {
          id: Date.now(),
          filename: file.name,
          role: data.job_role,
          score: Number(data.match_score) || 0,
        },
        ...previous,
      ]);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingMatch(false);
    }
  }

  const totalJobs = jobs.length;

  if (activePage === "Jobs") {
    return (
      <div className="dashboard-content">
        <div className="welcome-banner">
          <div>
            <span className="eyebrow">CAREER OPPORTUNITIES</span>
            <h2>Explore available jobs</h2>
            <p>Find an opportunity that matches your skills.</p>
          </div>
          <div className="banner-art">✧</div>
        </div>

        {loadingJobs ? (
          <p className="info-message">Loading jobs...</p>
        ) : (
          <div className="jobs-grid">
            {jobs.map((job) => (
              <article className="job-card" key={job.id}>
                <div className="company-symbol">
                  {(job.company_name || "C").charAt(0)}
                </div>
                <h3>{job.job_role || job.title}</h3>
                <p>{job.company_name || "Company"}</p>
                <span>{job.location || "Location not specified"}</span>
                <p className="job-description">
                  {job.job_description || "Explore this job opportunity."}
                </p>
                <button
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent("career-navigate", {
                        detail: "Resume Matcher",
                      })
                    )
                  }
                >
                  Match my resume →
                </button>
              </article>
            ))}
          </div>
        )}

        {!loadingJobs && jobs.length === 0 && (
          <p className="info-message">No jobs are currently available.</p>
        )}

        {error && <p className="error-message">{error}</p>}
      </div>
    );
  }

  return (
    <div className="dashboard-content">
      <section className="welcome-banner">
        <div>
          <span className="eyebrow">YOUR CAREER, YOUR NEXT MOVE</span>
          <h2>
            Discover your <span>career potential.</span>
          </h2>
          <p>
            Turn your resume into your next opportunity with
            intelligent resume matching.
          </p>
        </div>

        <div className="banner-art">
          <div className="art-circle">✦</div>
          <div className="art-small-circle">✓</div>
        </div>
      </section>

      <section className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon blue">▤</div>
          <div>
            <span>Available jobs</span>
            <strong>{loadingJobs ? "..." : totalJobs}</strong>
            <small>From your job database</small>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon cyan">◎</div>
          <div>
            <span>Resumes analyzed</span>
            <strong>{history.length}</strong>
            <small>This session</small>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon purple">✧</div>
          <div>
            <span>Latest match</span>
            <strong>
              {history.length
                ? `${history[0].score.toFixed(1)}%`
                : "--"}
            </strong>
            <small>Most recent analysis</small>
          </div>
        </div>
      </section>

      {error && <div className="error-message">{error}</div>}

      {loadingJobs && (
        <p className="info-message">Connecting to your job database...</p>
      )}

      <section className="analysis-grid">
        <ResumeUpload
          jobs={jobs}
          loading={loadingMatch}
          onAnalyze={handleAnalyze}
        />

        <MatchResult result={result} />
      </section>

      <section className="history-card">
        <div className="history-heading">
          <div>
            <span className="eyebrow">ACTIVITY</span>
            <h2>Recent resume analysis</h2>
          </div>
          <span className="history-count">{history.length} records</span>
        </div>

        {history.length === 0 ? (
          <p className="empty-history">
            Your completed resume analyses will appear here.
          </p>
        ) : (
          history.map((item) => (
            <div className="history-row" key={item.id}>
              <div className="history-file-icon">PDF</div>
              <div className="history-file-info">
                <strong>{item.filename}</strong>
                <span>{item.role || "Job analysis"}</span>
              </div>
              <strong className="history-score">
                {item.score.toFixed(1)}%
              </strong>
            </div>
          ))
        )}
      </section>
    </div>
  );
}