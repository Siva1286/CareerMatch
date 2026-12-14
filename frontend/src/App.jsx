import { useEffect, useMemo, useState } from "react";
import AuthPage from "./components/AuthPage";
import Icon from "./components/Icon";
import ProfilePage from "./components/ProfilePage";
import RecruiterDashboard from "./components/RecruiterDashboard";
import { api, clearStoredAuth, getStoredUser } from "./services/api";
import "./index.css";

const navigation = [
  { id: "dashboard", label: "Dashboard", icon: "dashboard" },
  { id: "jobs", label: "Explore Jobs", icon: "jobs" },
  { id: "resume", label: "Resume Analysis", icon: "resume" },
  { id: "matching", label: "AI Resume Matching", icon: "target" },
  { id: "recommendations", label: "Job Recommendations", icon: "sparkle" },
  { id: "applications", label: "My Applications", icon: "applications" },
  { id: "skills", label: "Skills Analytics", icon: "chart" },
  { id: "profile", label: "Profile", icon: "user" },
  { id: "notifications", label: "Notifications", icon: "bell" },
];

const pageTitles = {
  dashboard: "Dashboard",
  jobs: "Explore Jobs",
  resume: "Resume Analysis",
  matching: "AI Resume Matching",
  recommendations: "Job Recommendations",
  applications: "My Applications",
  skills: "Skills Analytics",
  profile: "Profile",
  notifications: "Notifications",
  auth: "Your CareerMatch account",
  recruiter: "Recruiter workspace",
};

function applicationStatus(status = "") {
  const normalized = status.toLowerCase();
  if (normalized === "applied" || normalized === "submitted") return "Submitted";
  if (normalized === "pending") return "Pending";
  if (normalized === "shortlisted") return "Shortlisted";
  if (normalized === "interview" || normalized === "interviewing") return "Interview";
  if (normalized === "offered" || normalized === "offer") return "Offered";
  if (normalized === "rejected") return "Rejected";
  return status || "Submitted";
}

function matchesFor(job, matches) {
  return matches.find((match) => String(match.job_id) === String(job.job_id));
}

function actualMatchScores(matches) {
  return matches
    .map((match) => match.result?.match_score)
    .filter((score) => score !== null && score !== undefined && score !== "")
    .map(Number)
    .filter((score) => Number.isFinite(score) && score >= 0 && score <= 100);
}

function getTrend(applications) {
  const byMonth = new Map();
  const datedApplications = applications
    .map((application) => ({ application, date: new Date(application.applied_at) }))
    .filter(({ date }) => !Number.isNaN(date.getTime()));

  datedApplications.forEach(({ application, date }) => {
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    if (!byMonth.has(key)) {
      byMonth.set(key, { key, date, total: 0, statuses: {} });
    }
    const month = byMonth.get(key);
    const status = applicationStatus(application.status).toLowerCase();
    month.total += 1;
    month.statuses[status] = (month.statuses[status] || 0) + 1;
  });

  const months = [...byMonth.values()]
    .sort((left, right) => left.date - right.date)
    .slice(-6);
  return months.length >= 2 ? months : [];
}

function IconButton({ label, onClick, children, className = "" }) {
  return (
    <button
      className={`icon-button ${className}`}
      type="button"
      aria-label={label}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function SectionHeading({ eyebrow, title, description, action }) {
  return (
    <div className="section-heading">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  );
}

function StatCard({ label, value, note, icon, tone = "" }) {
  return (
    <article className="stat-card">
      <div className={`stat-icon ${tone}`}><Icon name={icon} size={19} /></div>
      <div className="stat-copy">
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{note}</small>
      </div>
      <span className="stat-accent" aria-hidden="true" />
    </article>
  );
}

function MatchPerformance({ matches }) {
  const scores = actualMatchScores(matches);
  const average = scores.length
    ? scores.reduce((total, score) => total + score, 0) / scores.length
    : null;
  const distribution = [
    { label: "Excellent match", count: scores.filter((score) => score >= 80).length, tone: "excellent" },
    { label: "Good match", count: scores.filter((score) => score >= 60 && score < 80).length, tone: "good" },
    { label: "Needs improvement", count: scores.filter((score) => score < 60).length, tone: "improve" },
  ];
  const total = scores.length || 1;
  const excellent = distribution[0].count;
  const good = distribution[1].count;
  const percent = average === null ? 0 : (excellent + good) / total * 100;

  return (
    <section className="panel performance-panel">
      <SectionHeading
        eyebrow="RESUME INSIGHTS"
        title="Your Match Performance"
        description="A snapshot of your saved resume-to-job match history."
      />
      {average === null ? (
        <EmptyState
          icon="target"
          title="No match history yet"
          description="Upload a resume and compare it with a job to see your match performance."
          action="Analyze My Resume"
        />
      ) : (
        <div className="performance-content">
          <div
            className="donut-chart"
            style={{ "--progress": `${percent}%` }}
            role="img"
            aria-label={`${average.toFixed(1)} percent average match score`}
          >
            <div className="donut-center">
              <strong>{average.toFixed(1)}%</strong>
              <span>Average match</span>
            </div>
          </div>
          <div className="distribution-list">
            {distribution.map((item) => (
              <div className="distribution-row" key={item.label}>
                <span className={`distribution-dot ${item.tone}`} />
                <span>{item.label}</span>
                <strong>{item.count}</strong>
              </div>
            ))}
            <p className="data-footnote">{scores.length} saved match{scores.length === 1 ? "" : "es"}</p>
          </div>
        </div>
      )}
    </section>
  );
}

function ApplicationTrends({ applications }) {
  const months = getTrend(applications);
  const otherStatuses = [...new Set(applications.map((application) => applicationStatus(application.status)))]
    .filter((status) => !["Submitted", "Pending", "Screening", "Shortlisted"].includes(status));
  const colors = ["#4B6356", "#EA5800", "#88A396", "#8B6B43", "#6F7898"];
  const series = [
    { key: "total", label: "Applications", color: "#14532D", value: (month) => month.total },
    { key: "shortlisted", label: "Shortlisted", color: "#15803D", value: (month) => month.statuses.shortlisted || 0 },
    { key: "pending", label: "Pending", color: "#EA5800", value: (month) => ["submitted", "pending", "screening"].reduce((total, status) => total + (month.statuses[status] || 0), 0) },
    ...otherStatuses.map((status, index) => ({
      key: status,
      label: status,
      color: colors[index % colors.length],
      value: (month) => month.statuses[status.toLowerCase()] || 0,
    })),
  ];
  const maxValue = Math.max(1, ...months.flatMap((month) => series.map((item) => item.value(month))));
  const x = (index) => 38 + (index * 584) / Math.max(months.length - 1, 1);
  const y = (value) => 180 - (value / maxValue) * 145;

  return (
    <section className="panel trends-panel">
      <SectionHeading
        eyebrow="APPLICATION ACTIVITY"
        title="Application Trends"
        description="Your applications grouped by the date they were submitted."
      />
      {months.length < 2 ? (
        <EmptyState
          icon="chart"
          title="Not enough history to chart yet"
          description="Your monthly application trends will appear after applications are recorded across multiple months."
        />
      ) : (
        <>
          <div className="chart-legend">
            {series.map((item) => (
              <span key={item.key}><i style={{ background: item.color }} />{item.label}</span>
            ))}
          </div>
          <div className="trend-chart">
            <svg viewBox="0 0 660 220" role="img" aria-label="Monthly application trends">
              {[0, 1, 2, 3].map((line) => {
                const lineY = 35 + line * 48;
                return <line key={line} x1="38" y1={lineY} x2="622" y2={lineY} className="chart-gridline" />;
              })}
              {series.map((item) => (
                <polyline
                  key={item.key}
                  points={months.map((month, index) => `${x(index)},${y(item.value(month))}`).join(" ")}
                  fill="none"
                  stroke={item.color}
                  strokeWidth={item.key === "total" ? "3" : "2"}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
              {months.map((month, index) => (
                <g key={month.key}>
                  {series.map((item) => (
                    <circle
                      key={item.key}
                      cx={x(index)}
                      cy={y(item.value(month))}
                      r={item.key === "total" ? "4" : "3"}
                      fill={item.color}
                    />
                  ))}
                  <text x={x(index)} y="207" textAnchor="middle" className="chart-label">
                    {month.date.toLocaleDateString(undefined, { month: "short" })}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </>
      )}
    </section>
  );
}

function EmptyState({ icon = "sparkle", title, description, action, onAction }) {
  return (
    <div className="empty-state">
      <span className="empty-icon"><Icon name={icon} size={21} /></span>
      <div>
        <strong>{title}</strong>
        <p>{description}</p>
        {action && (
          <button type="button" className="text-button" onClick={onAction}>
            {action}<Icon name="arrow" size={14} />
          </button>
        )}
      </div>
    </div>
  );
}

function JobCard({ job, match, applied, onApply, onMatch, onDetails, expanded = false }) {
  const skills = (job.skills || []).slice(0, 5);
  return (
    <article className="job-card">
      <div className="job-card-header">
        <div className="company-symbol">{(job.title || "J").charAt(0).toUpperCase()}</div>
        {match?.match_score != null && (
          <span className="match-badge"><Icon name="sparkle" size={13} />{match.match_score}% match</span>
        )}
      </div>
      <h3>{job.title}</h3>
      <p className="job-company">{job.company_name || "Company not listed"}</p>
      <div className="job-meta">
        <span><Icon name="pin" size={14} />{job.location || "Location not specified"}</span>
        <span><Icon name="clock" size={14} />{job.employment_type || "Type not specified"}</span>
      </div>
      {!!skills.length && (
        <div className="skill-chips">
          {skills.map((skill) => <span className="skill-chip" key={skill}>{skill}</span>)}
          {(job.skills || []).length > skills.length && <span className="skill-chip">+{job.skills.length - skills.length}</span>}
        </div>
      )}
      {expanded && (
        <div className="job-expanded">
          <p>{job.description || "No job description was provided."}</p>
          {job.experience_level && <span>Experience: {job.experience_level}</span>}
        </div>
      )}
      <div className="job-actions">
        <button type="button" className="button-secondary" onClick={() => onDetails(job)}>
          {expanded ? "Hide details" : "View details"}
        </button>
        {onMatch && <button type="button" className="button-secondary" onClick={() => onMatch(job)}>Match resume</button>}
        {onApply && (
          <button type="button" className="button-primary" disabled={applied} onClick={() => onApply(job.job_id)}>
            {applied ? "Applied" : "Apply now"}
          </button>
        )}
      </div>
    </article>
  );
}

function ApplicationTable({ applications, jobs, matches, onExplore }) {
  if (!applications.length) {
    return (
      <EmptyState
        icon="applications"
        title="No applications yet"
        description="When you apply to a role, your application details and status will show here."
        action="Explore Jobs"
        onAction={onExplore}
      />
    );
  }
  return (
    <div className="table-scroll">
      <table className="applications-table">
        <thead>
          <tr><th>Job title</th><th>Company</th><th>Applied date</th><th>Match score</th><th>Status</th><th>Action</th></tr>
        </thead>
        <tbody>
          {applications.map((application) => {
            const job = jobs.find((item) => String(item.job_id) === String(application.job_id));
            const match = matchesFor({ job_id: application.job_id }, matches);
            const status = applicationStatus(application.status);
            return (
              <tr key={application.application_id}>
                <td><strong>{application.title || job?.title || "Job listing"}</strong></td>
                <td>{job?.company_name || "Company not listed"}</td>
                <td>{application.applied_at ? new Date(application.applied_at).toLocaleDateString() : "—"}</td>
                <td>{match?.result?.match_score == null ? "—" : `${match.result.match_score}%`}</td>
                <td><span className={`status-badge status-${status.toLowerCase().replace(/\s+/g, "-")}`}>{status}</span></td>
                <td><button className="text-button" type="button" onClick={() => job && onExplore(job)}>View job</button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function SkillDemand({ jobs, profile, resumeText }) {
  const candidateSkills = (profile?.skills || []).map((skill) => String(skill).toLowerCase());
  const skillCounts = new Map();
  jobs.forEach((job) => {
    (job.skills || []).forEach((skill) => {
      const key = String(skill).trim();
      if (key) skillCounts.set(key, (skillCounts.get(key) || 0) + 1);
    });
  });
  const skills = [...skillCounts.entries()]
    .map(([name, count]) => ({
      name,
      count,
      covered: candidateSkills.includes(name.toLowerCase()) ||
        (resumeText && resumeText.toLowerCase().includes(name.toLowerCase())),
    }))
    .sort((left, right) => right.count - left.count)
    .slice(0, 8);
  const maxDemand = Math.max(1, ...skills.map((skill) => skill.count));

  return (
    <section className="panel skills-panel">
      <SectionHeading
        eyebrow="JOB MARKET SIGNALS"
        title="Skills in Demand"
        description="Skills mentioned in active job listings."
      />
      {skills.length ? (
        <div className="demand-list">
          {skills.map((skill) => (
            <div className="demand-item" key={skill.name}>
              <div className="demand-label">
                <strong>{skill.name}</strong>
                <span>{skill.count} {skill.count === 1 ? "job" : "jobs"}</span>
              </div>
              <div className="demand-track"><span style={{ width: `${(skill.count / maxDemand) * 100}%` }} /></div>
              <small>{skill.covered ? "Listed in your profile or resume" : "Not listed in your profile or resume"}</small>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState icon="chart" title="No linked job skills yet" description="Skills will appear here when active job listings include skill information." />
      )}
    </section>
  );
}

function App() {
  const [stats, setStats] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [user, setUser] = useState(() => getStoredUser());
  const [profile, setProfile] = useState(null);
  const [applications, setApplications] = useState([]);
  const [matches, setMatches] = useState([]);
  const [savedResumes, setSavedResumes] = useState([]);
  const [resumeFile, setResumeFile] = useState(null);
  const [resumeText, setResumeText] = useState("");
  const [recommendations, setRecommendations] = useState([]);
  const [matchResult, setMatchResult] = useState(null);
  const [selectedJob, setSelectedJob] = useState("");
  const [activeView, setActiveView] = useState("dashboard");
  const [searchText, setSearchText] = useState("");
  const [jobFilters, setJobFilters] = useState({ search: "", location: "", category: "", employment_type: "" });
  const [jobDetailId, setJobDetailId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [loadingResume, setLoadingResume] = useState(false);
  const [matching, setMatching] = useState(false);
  const [loadingAccountData, setLoadingAccountData] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadPlatformData() {
      const account = getStoredUser();
      if (account) {
        try {
          const currentAccount = await api.getCurrentAccount();
          if (active) setUser(currentAccount);
        } catch {
          clearStoredAuth();
          if (active) setUser(null);
        }
      }

      const [statsResult, jobsResult] = await Promise.allSettled([
        api.getDashboardStats(),
        api.getJobs(),
      ]);
      if (!active) return;
      if (statsResult.status === "fulfilled") setStats(statsResult.value);
      if (jobsResult.status === "fulfilled") setJobs(jobsResult.value.results || []);
      else setError(jobsResult.reason.message);
      if (statsResult.status === "rejected") setError(statsResult.reason.message);
      setLoadingJobs(false);
    }
    loadPlatformData();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (user?.role !== "candidate") {
      setApplications([]);
      setMatches([]);
      setSavedResumes([]);
      setProfile(null);
      setRecommendations([]);
      return undefined;
    }
    let active = true;
    setLoadingAccountData(true);
    Promise.all([
      api.getApplications(),
      api.getCandidateMatches(),
      api.getCandidateProfile(),
      api.getCandidateResumes(),
    ]).then(([applicationData, matchData, profileData, resumeData]) => {
      if (!active) return;
      setApplications(applicationData.results || []);
      setMatches(matchData.results || []);
      setProfile(profileData);
      setSavedResumes(resumeData.results || []);
    }).catch((requestError) => {
      if (active) setError(requestError.message);
    }).finally(() => {
      if (active) setLoadingAccountData(false);
    });
    return () => { active = false; };
  }, [user?.id, user?.role]);

  useEffect(() => {
    if (user?.role !== "candidate" || !profile?.skills?.length || resumeText) return undefined;
    let active = true;
    api.getRecommendations("", profile.skills)
      .then((data) => { if (active) setRecommendations(data.results || []); })
      .catch((requestError) => {
        if (active) {
          setRecommendations([]);
          setError(requestError.message);
        }
      });
    return () => { active = false; };
  }, [user?.role, profile?.skills, resumeText]);

  const categories = useMemo(
    () => [...new Set(jobs.map((job) => job.job_category).filter(Boolean))].sort(),
    [jobs]
  );
  const locations = useMemo(
    () => [...new Set(jobs.map((job) => job.location).filter(Boolean))].sort(),
    [jobs]
  );
  const employmentTypes = useMemo(
    () => [...new Set(jobs.map((job) => job.employment_type).filter(Boolean))].sort(),
    [jobs]
  );
  const filteredJobs = useMemo(() => jobs.filter((job) => {
    const search = jobFilters.search.toLowerCase();
    return (!search || [job.title, job.description, ...(job.skills || [])].some((value) => String(value || "").toLowerCase().includes(search))) &&
      (!jobFilters.location || job.location === jobFilters.location) &&
      (!jobFilters.category || job.job_category === jobFilters.category) &&
      (!jobFilters.employment_type || job.employment_type === jobFilters.employment_type);
  }), [jobs, jobFilters]);
  const candidate = user?.role === "candidate";
  const submittedCount = applications.filter((application) =>
    ["submitted", "pending", "screening"].includes(applicationStatus(application.status).toLowerCase())
  ).length;
  const shortlistedCount = applications.filter((application) =>
    applicationStatus(application.status).toLowerCase() === "shortlisted"
  ).length;
  const matchScores = actualMatchScores(matches);
  const averageMatch = matchScores.length
    ? `${(matchScores.reduce((total, score) => total + score, 0) / matchScores.length).toFixed(1)}%`
    : "—";
  const recentRecommendations = recommendations.slice(0, 3);

  function navigate(view) {
    setActiveView(view);
    setSidebarOpen(false);
    setProfileMenuOpen(false);
    setError("");
    setMessage("");
  }

  function openJob(job) {
    setSelectedJob(job.job_id);
    setActiveView("jobs");
    setJobDetailId(String(job.job_id));
    setSidebarOpen(false);
  }

  async function applyToJob(jobId) {
    if (!candidate) {
      setActiveView("auth");
      return;
    }
    setError("");
    setMessage("");
    try {
      const application = await api.applyForJob(jobId);
      setApplications((previous) => [application, ...previous]);
      setMessage("Your application has been submitted.");
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  function validateResume(file) {
    if (!file) return false;
    const extension = file.name.split(".").pop()?.toLowerCase();
    if (!["pdf", "docx"].includes(extension)) {
      setError("Please choose a PDF or DOCX resume.");
      return false;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("Your resume must be 10 MB or smaller.");
      return false;
    }
    return true;
  }

  async function analyzeResume(file) {
    if (!validateResume(file)) return;
    setError("");
    setMessage("");
    setResumeFile(file);
    setLoadingResume(true);
    try {
      const uploadData = await api.uploadResume(file);
      setResumeText(uploadData.extracted_text || "");
      setMessage("Resume processed. Your recommendations use the matching service results.");
      try {
        const recommendationData = await api.getRecommendations(uploadData.extracted_text || "");
        setRecommendations(recommendationData.results || []);
      } catch (recommendationError) {
        setError(recommendationError.message);
        setRecommendations([]);
      }
      if (candidate) {
        const resumeData = await api.getCandidateResumes();
        setSavedResumes(resumeData.results || []);
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoadingResume(false);
    }
  }

  async function selectSavedResume(resumeId) {
    if (!resumeId) return;
    const savedResume = savedResumes.find((item) => String(item.id) === resumeId);
    if (!savedResume) return;
    try {
      const { blob, filename } = await api.downloadCandidateResume(savedResume.id);
      setResumeFile(new File([blob], filename, { type: blob.type }));
      setMessage(`${filename} is ready for matching.`);
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function runMatch() {
    if (!resumeFile || !selectedJob) {
      setError("Select a resume and a job before starting the match.");
      return;
    }
    setError("");
    setMatchResult(null);
    setMatching(true);
    try {
      const result = await api.matchResume(resumeFile, selectedJob);
      setMatchResult(result);
      if (candidate) {
        const matchData = await api.getCandidateMatches();
        setMatches(matchData.results || []);
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setMatching(false);
    }
  }

  async function logout() {
    setError("");
    try {
      await api.logout();
    } catch (logoutError) {
      setError(logoutError.message);
    } finally {
      setUser(null);
      setProfile(null);
      setApplications([]);
      setMatches([]);
      setSavedResumes([]);
      setRecommendations([]);
      setResumeFile(null);
      setResumeText("");
      setMatchResult(null);
      setActiveView("dashboard");
      setProfileMenuOpen(false);
    }
  }

  function renderResumeAnalysis() {
    const detectedSkills = [...new Set(jobs.flatMap((job) => job.skills || []))]
      .filter((skill) => resumeText.toLowerCase().includes(String(skill).toLowerCase()));
    const improvementSkills = [...new Set(recommendations.flatMap((job) => job.missing_skills || []))]
      .filter((skill) => !detectedSkills.some((found) => found.toLowerCase() === String(skill).toLowerCase()))
      .slice(0, 8);

    return (
      <div className="page-stack">
        <section className="panel resume-panel">
          <SectionHeading
            eyebrow="RESUME WORKSPACE"
            title="Analyze your resume"
            description="Upload a PDF or DOCX to extract resume text and compare it with active job requirements."
          />
          <label className="resume-dropzone" htmlFor="resume-upload">
            <span className="upload-round"><Icon name="upload" size={22} /></span>
            <strong>{resumeFile?.name || "Drop your resume here or browse files"}</strong>
            <span>PDF or DOCX · 10 MB maximum</span>
            <input
              id="resume-upload"
              type="file"
              accept=".pdf,.docx"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) setResumeFile(file);
                event.target.value = "";
              }}
            />
          </label>
          {resumeFile && (
            <div className="selected-resume">
              <span className="file-mark"><Icon name="file" size={18} /></span>
              <div><strong>{resumeFile.name}</strong><small>{(resumeFile.size / 1024).toFixed(1)} KB · Ready to analyze</small></div>
              <Icon name="check" size={18} className="check-mark" />
            </div>
          )}
          {loadingResume && (
            <div className="upload-progress">
              <span>Uploading and analyzing your resume</span>
              <div role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuetext="Upload and analysis in progress"><i /></div>
              <small>The resume service is extracting content and preparing job recommendations.</small>
            </div>
          )}
          <button className="button-primary analyze-cta" type="button" disabled={!resumeFile || loadingResume} onClick={() => analyzeResume(resumeFile)}>
            {loadingResume ? "Analyzing..." : "Analyze My Resume"}
          </button>
        </section>

        {resumeText && (
          <div className="resume-results-grid">
            <section className="panel">
              <SectionHeading eyebrow="EXTRACTED INFORMATION" title={resumeFile?.name || "Resume details"} />
              <div className="resume-summary">
                <div><span>Extracted characters</span><strong>{resumeText.length.toLocaleString()}</strong></div>
                <div><span>Format</span><strong>{resumeFile?.name.split(".").pop()?.toUpperCase() || "Resume"}</strong></div>
              </div>
              <h3 className="subheading">Resume text preview</h3>
              <p className="resume-preview">{resumeText.slice(0, 900)}{resumeText.length > 900 ? "…" : ""}</p>
            </section>
            <section className="panel">
              <SectionHeading eyebrow="SKILLS FOUND IN JOB DATA" title="Detected skills" />
              {detectedSkills.length ? (
                <div className="skill-chips">{detectedSkills.map((skill) => <span className="skill-chip skill-chip-success" key={skill}>{skill}</span>)}</div>
              ) : <p className="muted-copy">No terms from active job skill lists were found in the extracted text.</p>}
              <h3 className="subheading suggestions-heading">Suggestions based on job requirements</h3>
              {improvementSkills.length ? (
                <div className="skill-chips">{improvementSkills.map((skill) => <span className="skill-chip skill-chip-suggestion" key={skill}>{skill}</span>)}</div>
              ) : <p className="muted-copy">No missing skill suggestions were returned by the recommendation service.</p>}
            </section>
          </div>
        )}
      </div>
    );
  }

  function renderMatchPage() {
    const selectedJobData = jobs.find((job) => String(job.job_id) === String(selectedJob));
    return (
      <div className="page-stack">
        <section className="panel">
          <SectionHeading
            eyebrow="AI-ASSISTED COMPARISON"
            title="Compare your resume with a role"
            description="Run the backend matching service to review evidence from your resume against a selected job."
          />
          <div className="match-controls">
            <div className="field-group">
              <label htmlFor="match-job">Select a job</label>
              <select id="match-job" value={selectedJob} onChange={(event) => setSelectedJob(event.target.value)}>
                <option value="">Choose from active jobs</option>
                {jobs.map((job) => <option key={job.job_id} value={job.job_id}>{job.title} · {job.location || "Location not listed"}</option>)}
              </select>
            </div>
            <div className="field-group">
              <label htmlFor="saved-resume">Use a saved resume</label>
              <select id="saved-resume" value="" onChange={(event) => selectSavedResume(event.target.value)} disabled={!savedResumes.length}>
                <option value="">{savedResumes.length ? "Select an uploaded resume" : "No saved resumes"}</option>
                {savedResumes.map((resume) => <option key={resume.id} value={resume.id}>{resume.original_filename}</option>)}
              </select>
            </div>
            <label className="match-file-button">
              <Icon name="upload" size={17} />{resumeFile ? "Choose another resume" : "Upload a resume"}
              <input type="file" accept=".pdf,.docx" onChange={(event) => {
                const file = event.target.files?.[0];
                if (file && validateResume(file)) setResumeFile(file);
                event.target.value = "";
              }} />
            </label>
            {resumeFile && <p className="resume-selected-note"><Icon name="file" size={15} />{resumeFile.name}</p>}
            <button type="button" className="button-primary run-match-button" disabled={!resumeFile || !selectedJob || matching} onClick={runMatch}>
              {matching ? "Matching..." : "Run resume match"}<Icon name="arrow" size={16} />
            </button>
          </div>
        </section>

        {matchResult && (
          <section className="panel match-results">
            <SectionHeading eyebrow="MATCH SERVICE RESULTS" title={matchResult.title || selectedJobData?.title || "Resume match"} description="Scores and skill evidence returned by the matching service." />
            <div className="match-score-banner">
              <div className="match-score-ring" style={{ "--progress": `${Math.max(0, Math.min(100, Number(matchResult.match_score) || 0))}%` }}>
                <div><strong>{matchResult.match_score == null ? "—" : `${matchResult.match_score}%`}</strong><span>Overall match</span></div>
              </div>
              <div className="match-components">
                {[
                  ["Description similarity", matchResult.job_description_similarity],
                  ["Role relevance", matchResult.role_relevance],
                  ["Resume relevance", matchResult.resume_relevance],
                ].map(([label, value]) => <div className="component-card" key={label}><span>{label}</span><strong>{value == null ? "Not available" : `${value}%`}</strong></div>)}
              </div>
            </div>
            <div className="match-details-grid">
              <SkillResult title="Matched skills" items={matchResult.matched_skills} tone="success" />
              <SkillResult title="Missing skills" items={matchResult.missing_skills} tone="suggestion" />
              <InsightResult title="Strengths" items={matchResult.strengths} />
              <InsightResult title="Improvement suggestions" items={matchResult.areas_for_improvement || matchResult.recommendations} />
            </div>
            <p className="disclaimer">{matchResult.score_calculation?.disclaimer || "This score reflects resume evidence for the selected listing. It is not a hiring probability or a measure of job performance."}</p>
          </section>
        )}
        {!matchResult && (
          <section className="panel">
            <EmptyState icon="target" title="Your match results will appear here" description="Select a job and resume, then run a match to see the service response." />
          </section>
        )}
      </div>
    );
  }

  function renderJobsPage() {
    return (
      <div className="page-stack">
        <section className="panel job-search-panel">
          <SectionHeading eyebrow="CAREER OPPORTUNITIES" title="Find your next role" description="Search and filter live listings from the CareerMatch job database." />
          <div className="job-filter-row">
            <label className="search-field job-search-field"><Icon name="search" size={17} /><input aria-label="Search job titles" placeholder="Search job titles or skills" value={jobFilters.search} onChange={(event) => setJobFilters((previous) => ({ ...previous, search: event.target.value }))} /></label>
            <select aria-label="Filter by location" value={jobFilters.location} onChange={(event) => setJobFilters((previous) => ({ ...previous, location: event.target.value }))}><option value="">All locations</option>{locations.map((location) => <option key={location}>{location}</option>)}</select>
            <select aria-label="Filter by category" value={jobFilters.category} onChange={(event) => setJobFilters((previous) => ({ ...previous, category: event.target.value }))}><option value="">All categories</option>{categories.map((category) => <option key={category}>{category}</option>)}</select>
            <select aria-label="Filter by job type" value={jobFilters.employment_type} onChange={(event) => setJobFilters((previous) => ({ ...previous, employment_type: event.target.value }))}><option value="">All job types</option>{employmentTypes.map((type) => <option key={type}>{type}</option>)}</select>
          </div>
          <div className="job-result-label">{loadingJobs ? "Loading available jobs…" : `${filteredJobs.length.toLocaleString()} matching job${filteredJobs.length === 1 ? "" : "s"}`}</div>
        </section>
        {loadingJobs ? <div className="panel"><p className="muted-copy">Loading job listings from the CareerMatch API…</p></div> : filteredJobs.length ? (
          <div className="job-grid">
            {filteredJobs.map((job) => (
              <JobCard
                key={job.job_id}
                job={job}
                match={matchesFor(job, recommendations)}
                applied={applications.some((application) => String(application.job_id) === String(job.job_id))}
                onApply={user?.role === "recruiter" ? null : applyToJob}
                onMatch={(item) => { setSelectedJob(item.job_id); navigate("matching"); }}
                onDetails={(item) => setJobDetailId((current) => current === String(item.job_id) ? "" : String(item.job_id))}
                expanded={jobDetailId === String(job.job_id)}
              />
            ))}
          </div>
        ) : <section className="panel"><EmptyState icon="search" title="No jobs match these filters" description="Try a different title, location, category, or job type." action="Clear filters" onAction={() => setJobFilters({ search: "", location: "", category: "", employment_type: "" })} /></section>}
      </div>
    );
  }

  function renderRecommendations() {
    return (
      <div className="page-stack">
        <section className="panel">
          <SectionHeading eyebrow="PERSONALIZED OPPORTUNITIES" title="Recommended Jobs for You" description="Ranked by the active resume-to-job matching service." action={<button className="button-secondary" type="button" onClick={() => navigate("jobs")}>Explore all jobs<Icon name="arrow" size={15} /></button>} />
          {recommendations.length ? (
            <div className="job-grid">
              {recentRecommendations.map((job) => (
                <JobCard
                  key={job.job_id}
                  job={job}
                  match={job}
                  applied={applications.some((application) => String(application.job_id) === String(job.job_id))}
                  onApply={user?.role === "recruiter" ? null : applyToJob}
                  onMatch={(item) => { setSelectedJob(item.job_id); navigate("matching"); }}
                  onDetails={openJob}
                />
              ))}
            </div>
          ) : (
            <EmptyState icon="sparkle" title="Recommendations need resume data" description="Analyze a resume or add skills to your candidate profile to request ranked jobs from the recommendation service." action="Analyze My Resume" onAction={() => navigate("resume")} />
          )}
        </section>
      </div>
    );
  }

  function renderDashboard() {
    const userName = profile ? (profile.display_name || user?.full_name || "") : "";
    const summaryCards = candidate ? [
      { label: "Total applications", value: loadingAccountData ? "…" : applications.length, note: applications.length ? "Across your applied roles" : "Your applications will appear here", icon: "applications", tone: "green" },
      { label: "Pending applications", value: loadingAccountData ? "…" : submittedCount, note: "Submitted, screening, or pending", icon: "clock", tone: "orange" },
      { label: "Shortlisted", value: loadingAccountData ? "…" : shortlistedCount, note: shortlistedCount ? "You're moving forward" : "Shortlists will show here", icon: "check", tone: "mint" },
      { label: "Average match score", value: loadingAccountData ? "…" : averageMatch, note: matchScores.length ? `From ${matchScores.length} saved matches` : "Analyze a resume to get started", icon: "target", tone: "lavender" },
    ] : [
      { label: "Available jobs", value: stats?.total_jobs ?? "—", note: "Active listings on the platform", icon: "jobs", tone: "green" },
      { label: "Candidates", value: stats?.total_candidates ?? "—", note: "Candidate accounts and records", icon: "user", tone: "orange" },
      { label: "Applications", value: stats?.total_applications ?? "—", note: "Platform-wide application records", icon: "applications", tone: "mint" },
      { label: "Job categories", value: categories.length || "—", note: "Categories from active jobs", icon: "chart", tone: "lavender" },
    ];
    const greeting = userName ? `Welcome back, ${userName}!` : "Welcome back!";

    return (
      <div className="page-stack dashboard-stack">
        <section className="welcome-panel">
          <div>
            <span className="eyebrow">{candidate ? "YOUR CAREER OVERVIEW" : "CAREERMATCH CAREER PLATFORM"}</span>
            <h2>{greeting}</h2>
            <p>Here is your career progress and job matching overview.</p>
            <button type="button" className="button-primary" onClick={() => navigate("jobs")}>
              Explore Jobs<Icon name="arrow" size={16} />
            </button>
          </div>
          <div className="welcome-mark" aria-hidden="true"><Icon name="chart" size={36} /></div>
        </section>

        {!candidate && <div className="platform-label"><Icon name="chart" size={15} />Platform simulation statistics</div>}
        <section className="stats-grid" aria-label={candidate ? "Your application statistics" : "Platform simulation statistics"}>
          {summaryCards.map((card) => <StatCard key={card.label} {...card} />)}
        </section>

        <div className="dashboard-insights-grid">
          {candidate ? (
            <MatchPerformance matches={matches} />
          ) : (
            <section className="panel platform-overview">
              <SectionHeading eyebrow="PLATFORM OVERVIEW" title="A connected career platform" description="Explore active listings and analyze a resume against real job requirements." />
              <div className="platform-overview-bottom">
                <div><strong>{jobs.length.toLocaleString()}</strong><span>active jobs loaded</span></div>
                <div><strong>{categories.length || "—"}</strong><span>job categories</span></div>
                <button className="button-secondary" type="button" onClick={() => navigate("jobs")}>Browse openings<Icon name="arrow" size={15} /></button>
              </div>
            </section>
          )}
          <ApplicationTrends applications={candidate ? applications : []} />
        </div>

        <div className="dashboard-lower-grid">
          <section className="panel recent-applications-panel">
            <SectionHeading
              eyebrow="YOUR ACTIVITY"
              title="Recent Applications"
              description="The latest updates from your job applications."
              action={candidate && applications.length ? <button className="text-button" type="button" onClick={() => navigate("applications")}>View all<Icon name="arrow" size={14} /></button> : null}
            />
            {candidate ? (
              <ApplicationTable applications={applications.slice(0, 5)} jobs={jobs} matches={matches} onExplore={(job) => openJob(job)} />
            ) : (
              <EmptyState icon="applications" title="Sign in to track applications" description="Your application list is private and will be shown here after you sign in." action="Sign in / Register" onAction={() => navigate("auth")} />
            )}
          </section>
          <SkillDemand jobs={jobs} profile={profile} resumeText={resumeText} />
        </div>

        <section className="panel recommendations-panel">
          <SectionHeading
            eyebrow="MATCHED TO YOUR SKILLS"
            title="Recommended Jobs for You"
            description="Top opportunities returned by the recommendation service."
            action={recommendations.length ? <button className="text-button" type="button" onClick={() => navigate("recommendations")}>View all<Icon name="arrow" size={14} /></button> : null}
          />
          {recommendations.length ? (
            <div className="job-grid">
              {recentRecommendations.map((job) => (
                <JobCard
                  key={job.job_id}
                  job={job}
                  match={job}
                  applied={applications.some((application) => String(application.job_id) === String(job.job_id))}
                  onApply={user?.role === "recruiter" ? null : applyToJob}
                  onMatch={(item) => { setSelectedJob(item.job_id); navigate("matching"); }}
                  onDetails={openJob}
                />
              ))}
            </div>
          ) : (
            <EmptyState icon="sparkle" title="Your recommendations will appear here" description={candidate ? "Analyze a resume or add skills to your profile to get live, ranked job suggestions." : "Sign in and add candidate skills, or analyze a resume, to see personalized recommendations."} action={candidate ? "Analyze My Resume" : "Sign in / Register"} onAction={() => navigate(candidate ? "resume" : "auth")} />
          )}
        </section>
      </div>
    );
  }

  function renderSkills() {
    const profileSkills = (profile?.skills || []).map((skill) => String(skill).toLowerCase());
    const suggested = [...new Set(recommendations.flatMap((job) => job.missing_skills || []))]
      .filter((skill) => !profileSkills.includes(String(skill).toLowerCase()))
      .slice(0, 10);
    return (
      <div className="page-stack">
        <SkillDemand jobs={jobs} profile={profile} resumeText={resumeText} />
        <section className="panel">
          <SectionHeading eyebrow="GROW YOUR PROFILE" title="Suggested skills to improve" description="Gaps returned by job matching results for your resume or profile skills." />
          {suggested.length ? <div className="skill-chips">{suggested.map((skill) => <span className="skill-chip skill-chip-suggestion" key={skill}>{skill}</span>)}</div> : <EmptyState icon="sparkle" title="No skill gaps to display" description="Upload a resume or add candidate skills to your profile to compare against live job requirements." action={candidate ? "Analyze My Resume" : "Sign in / Register"} onAction={() => navigate(candidate ? "resume" : "auth")} />}
        </section>
      </div>
    );
  }

  function renderNotifications() {
    return (
      <section className="panel">
        <SectionHeading eyebrow="UPDATES" title="Notifications" description="Application and career activity updates." />
        <EmptyState icon="bell" title="You're all caught up" description="There are no notifications available right now." />
      </section>
    );
  }

  const headerTitle = pageTitles[activeView] || "CareerMatch AI";

  return (
    <div className="app-shell">
      {sidebarOpen && <button className="sidebar-backdrop" type="button" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
        <button className="brand" type="button" onClick={() => navigate("dashboard")}>
          <span className="brand-symbol">C</span>
          <span className="brand-copy"><strong>CareerMatch<span> AI</span></strong><small>CAREER PLATFORM</small></span>
        </button>
        <span className="nav-heading">WORKSPACE</span>
        <nav className="side-nav" aria-label="Main navigation">
          {navigation.map((item) => (
            <button key={item.id} type="button" className={`nav-link ${activeView === item.id ? "active" : ""}`} onClick={() => item.id === "profile" && !user ? navigate("auth") : navigate(item.id)}>
              <Icon name={item.icon} size={18} /><span>{item.label}</span>
              {item.id === "applications" && candidate && applications.length > 0 && <small className="nav-count">{applications.length}</small>}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="sidebar-prompt"><span><Icon name="sparkle" size={18} /></span><strong>Move your career forward</strong><p>Explore roles that align with your experience and goals.</p><button type="button" onClick={() => navigate("jobs")}>Explore jobs<Icon name="arrow" size={14} /></button></div>
          {user ? (
            <button className="nav-link sidebar-logout" type="button" onClick={logout}><Icon name="logout" size={18} /><span>Logout</span></button>
          ) : (
            <button className="nav-link sidebar-logout" type="button" onClick={() => navigate("auth")}><Icon name="user" size={18} /><span>Sign in / Register</span></button>
          )}
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="topbar-title">
            <IconButton label="Open navigation" className="mobile-menu" onClick={() => setSidebarOpen(true)}><Icon name="menu" size={21} /></IconButton>
            <div><span className="eyebrow">CAREERMATCH AI</span><h1>{headerTitle}</h1></div>
          </div>
          <div className="topbar-actions">
            <form className="search-field topbar-search" onSubmit={(event) => { event.preventDefault(); setJobFilters((previous) => ({ ...previous, search: searchText })); navigate("jobs"); }}>
              <Icon name="search" size={17} />
              <input aria-label="Search jobs" placeholder="Search jobs, skills..." value={searchText} onChange={(event) => setSearchText(event.target.value)} />
            </form>
            <IconButton label="Notifications" className="notification-button" onClick={() => navigate("notifications")}><Icon name="bell" size={19} /></IconButton>
            <div className="profile-menu-wrap">
              {user ? (
                <button className="account-trigger" type="button" onClick={() => setProfileMenuOpen((open) => !open)} aria-expanded={profileMenuOpen}>
                  <span className="avatar">{(user.full_name || user.email || "U").charAt(0).toUpperCase()}</span>
                  <span className="account-copy"><strong>{user.full_name || user.email}</strong><small>{user.role === "recruiter" ? "Recruiter" : "Candidate"}</small></span>
                  <Icon name="chevron" size={15} />
                </button>
              ) : (
                <div className="guest-actions">
                  <button type="button" className="button-secondary" onClick={() => navigate("auth")}>Sign in</button>
                  <button type="button" className="button-primary" onClick={() => navigate("auth")}>Register</button>
                </div>
              )}
              {profileMenuOpen && user && (
                <div className="profile-dropdown">
                  <button type="button" onClick={() => navigate(user.role === "recruiter" ? "recruiter" : "profile")}><Icon name="user" size={16} />{user.role === "recruiter" ? "Manage account" : "My profile"}</button>
                  {user.role === "recruiter" && <button type="button" onClick={() => navigate("recruiter")}><Icon name="jobs" size={16} />Manage jobs</button>}
                  <button type="button" onClick={logout}><Icon name="logout" size={16} />Logout</button>
                </div>
              )}
            </div>
          </div>
        </header>

        {(error || message) && (
          <div className={`alert ${error ? "alert-error" : "alert-success"}`} role={error ? "alert" : "status"}>
            <span>{error || message}</span>
            <button type="button" aria-label="Dismiss message" onClick={() => { setError(""); setMessage(""); }}><Icon name="close" size={16} /></button>
          </div>
        )}

        {activeView === "dashboard" && renderDashboard()}
        {activeView === "jobs" && renderJobsPage()}
        {activeView === "resume" && renderResumeAnalysis()}
        {activeView === "matching" && renderMatchPage()}
        {activeView === "recommendations" && renderRecommendations()}
        {activeView === "applications" && (
          <section className="panel">
            <SectionHeading eyebrow="APPLICATION TRACKER" title="My Applications" description="A private view of your submitted applications and current status." />
            {candidate ? (
              loadingAccountData ? <p className="muted-copy">Loading your applications…</p> : <ApplicationTable applications={applications} jobs={jobs} matches={matches} onExplore={openJob} />
            ) : (
              <EmptyState icon="applications" title="Sign in to view your applications" description="Application history is private to each candidate account." action="Sign in / Register" onAction={() => navigate("auth")} />
            )}
          </section>
        )}
        {activeView === "skills" && renderSkills()}
        {activeView === "notifications" && renderNotifications()}
        {activeView === "auth" && <AuthPage onAuthenticated={(account) => { setUser(account); setActiveView("dashboard"); }} onCancel={() => navigate("dashboard")} />}
        {activeView === "profile" && user && <ProfilePage user={user} onUpdated={setUser} onBack={() => navigate("dashboard")} />}
        {activeView === "recruiter" && user?.role === "recruiter" && <RecruiterDashboard onBack={() => navigate("dashboard")} />}
        <footer className="page-footer">CareerMatch AI <span>·</span> Making your next move more informed.</footer>
      </main>
    </div>
  );
}

function SkillResult({ title, items = [], tone }) {
  return (
    <section className="result-list-card">
      <h3>{title}<span>{items.length}</span></h3>
      {items.length ? <div className="skill-chips">{items.map((item) => <span className={`skill-chip ${tone === "success" ? "skill-chip-success" : "skill-chip-suggestion"}`} key={item}>{item}</span>)}</div> : <p className="muted-copy">No skills returned.</p>}
    </section>
  );
}

function InsightResult({ title, items = [] }) {
  return (
    <section className="result-list-card">
      <h3>{title}</h3>
      {items?.length ? <ul className="insight-list">{items.map((item) => <li key={item}>{item}</li>)}</ul> : <p className="muted-copy">No items returned.</p>}
    </section>
  );
}

export default App;
