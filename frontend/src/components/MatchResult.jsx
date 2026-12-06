export default function MatchResult({ result }) {
  if (!result) {
    return (
      <section className="result-card empty-result">
        <div className="empty-illustration">◎</div>
        <h2>Your match insights will appear here</h2>
        <p>
          Upload your resume, select a job and start your analysis
          to see your matching score and missing skills.
        </p>

        <div className="empty-steps">
          <span>01 Upload resume</span>
          <span>02 Choose job</span>
          <span>03 View results</span>
        </div>
      </section>
    );
  }

  const score = Math.max(
    0,
    Math.min(100, Number(result.match_score) || 0)
  );

  const missingTerms = result.missing_terms || [];

  return (
    <section className="result-card">
      <div className="result-heading">
        <div>
          <span className="eyebrow">ANALYSIS REPORT</span>
          <h2>Your match results</h2>
        </div>
        <span className="completed-tag">✓ Completed</span>
      </div>

      <div className="score-section">
        <div
          className="score-circle"
          style={{ "--score": `${score}%` }}
        >
          <div className="score-inner">
            <strong>{score.toFixed(1)}%</strong>
            <span>Match score</span>
          </div>
        </div>

        <div className="score-description">
          <h3>{result.job_role || "Selected job"}</h3>
          <p>{result.company_name || "Company"}</p>
          <span className="score-caption">
            Resume and job description similarity
          </span>
        </div>
      </div>

      <div className="skills-section">
        <h3>Skills to improve</h3>
        <p>Important terms not identified in your resume:</p>

        <div className="skill-tags">
          {missingTerms.length > 0 ? (
            missingTerms.map((term, index) => (
              <span className="missing-skill" key={`${term}-${index}`}>
                {term}
              </span>
            ))
          ) : (
            <span className="success-skill">
              No missing terms were returned.
            </span>
          )}
        </div>
      </div>

      <div className="result-note">
        <span>ⓘ</span>
        <p>
          This score is based on text similarity between your resume
          and the selected job description. It is a baseline matching
          measure, not a validated hiring prediction.
        </p>
      </div>
    </section>
  );
}