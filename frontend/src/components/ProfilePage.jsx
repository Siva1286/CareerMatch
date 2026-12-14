import { useEffect, useState } from "react";
import { api } from "../services/api";

function displayList(value) {
  return Array.isArray(value) ? value.join("\n") : "";
}

export default function ProfilePage({ user, onUpdated, onBack }) {
  const [profile, setProfile] = useState(null);
  const [resumes, setResumes] = useState([]);
  const [matches, setMatches] = useState([]);
  const [form, setForm] = useState({});
  const [passwords, setPasswords] = useState({ current_password: "", new_password: "" });
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    const profileRequest = user.role === "candidate"
      ? api.getCandidateProfile()
      : api.getRecruiterProfile();
    const loadRequest = user.role === "candidate"
      ? Promise.all([
          profileRequest,
          api.getCandidateResumes(),
          api.getCandidateMatches(),
        ])
      : profileRequest.then((data) => [data, { results: [] }, { results: [] }]);
    loadRequest.then(([data, resumeData, matchData]) => {
      if (!active) return;
      setProfile(data);
      setResumes(resumeData.results || []);
      setMatches(matchData.results || []);
      setForm({
        full_name: data.display_name || "",
        phone: data.phone || "",
        location: data.location || "",
        education: displayList(data.education),
        experience: displayList(data.experience),
        skills: displayList(data.skills),
        resume_information: data.resume_information || "",
        company_name: data.company_name || "",
      });
    }).catch((requestError) => {
      if (active) setError(requestError.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [user.role]);

  function updateField(event) {
    setForm((previous) => ({ ...previous, [event.target.name]: event.target.value }));
  }

  async function saveProfile(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setSaving(true);
    const payload = user.role === "candidate"
      ? {
          full_name: form.full_name,
          phone: form.phone,
          location: form.location,
          education: form.education.split("\n").map((item) => item.trim()).filter(Boolean),
          experience: form.experience.split("\n").map((item) => item.trim()).filter(Boolean),
          skills: form.skills.split(",").map((item) => item.trim()).filter(Boolean),
          resume_information: form.resume_information,
        }
      : {
          full_name: form.full_name,
          phone: form.phone,
          company_name: form.company_name,
        };
    try {
      const saved = user.role === "candidate"
        ? await api.updateCandidateProfile(payload)
        : await api.updateRecruiterProfile(payload);
      setProfile(saved);
      setMessage("Profile updated.");
      onUpdated({ ...user, full_name: form.full_name, company_name: form.company_name });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    try {
      const result = await api.changePassword(passwords);
      setMessage(result.message);
      setPasswords({ current_password: "", new_password: "" });
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function downloadResume(resume) {
    setError("");
    try {
      const { blob, filename } = await api.downloadCandidateResume(resume.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  if (loading) return <p className="info-message">Loading your profile...</p>;

  return (
    <div className="account-page">
      <button className="text-button" type="button" onClick={onBack}>Back to dashboard</button>
      <section className="account-card profile-card">
        <span className="eyebrow">YOUR ACCOUNT</span>
        <h2>{user.role === "candidate" ? "Candidate profile" : "Recruiter profile"}</h2>
        {profile && <p className="account-intro">{profile.email}</p>}
        {error && <div className="alert error" role="alert">{error}</div>}
        {message && <div className="alert success" role="status">{message}</div>}

        <form className="account-form profile-form" onSubmit={saveProfile}>
          <label>
            Full name
            <input name="full_name" value={form.full_name || ""} onChange={updateField} required />
          </label>
          <label>
            Phone number
            <input name="phone" type="tel" value={form.phone || ""} onChange={updateField} />
          </label>
          {user.role === "candidate" ? (
            <>
              <label>
                Location
                <input name="location" value={form.location || ""} onChange={updateField} />
              </label>
              <label>
                Education (one item per line)
                <textarea name="education" rows="3" value={form.education || ""} onChange={updateField} />
              </label>
              <label>
                Experience (one item per line)
                <textarea name="experience" rows="4" value={form.experience || ""} onChange={updateField} />
              </label>
              <label>
                Skills (comma-separated)
                <textarea name="skills" rows="3" value={form.skills || ""} onChange={updateField} />
              </label>
              <label>
                Resume information
                <textarea name="resume_information" rows="3" value={form.resume_information || ""} onChange={updateField} />
              </label>
            </>
          ) : (
            <label>
              Company name
              <input name="company_name" value={form.company_name || ""} onChange={updateField} required />
            </label>
          )}
          <button className="primary-button" type="submit" disabled={saving}>
            {saving ? "Saving..." : "Save profile"}
          </button>
        </form>
      </section>

      {user.role === "candidate" && (
        <section className="account-card profile-card">
          <span className="eyebrow">PRIVATE FILES</span>
          <h2>Your uploaded resumes</h2>
          {resumes.length ? (
            <div className="managed-job-list">
              {resumes.map((resume) => (
                <article className="managed-job" key={resume.id}>
                  <div>
                    <h3>{resume.original_filename}</h3>
                    <p>Uploaded {new Date(resume.uploaded_at).toLocaleDateString()}</p>
                  </div>
                  <button
                    className="outline-button"
                    type="button"
                    onClick={() => downloadResume(resume)}
                  >
                    Download
                  </button>
                </article>
              ))}
            </div>
          ) : <p className="empty-history">Uploaded resumes will appear here after you sign in and analyze one.</p>}
        </section>
      )}

      {user.role === "candidate" && (
        <section className="account-card profile-card">
          <span className="eyebrow">YOUR ACTIVITY</span>
          <h2>Recent resume matches</h2>
          {matches.length ? (
            <div className="managed-job-list">
              {matches.map((match) => (
                <article className="managed-job" key={match.id}>
                  <div>
                    <h3>{match.result.title || "Job match"}</h3>
                    <p>{match.resume_filename} · {new Date(match.created_at).toLocaleDateString()}</p>
                  </div>
                  <strong>
                    {match.result.match_score == null
                      ? "Not enough data"
                      : `${match.result.match_score}%`}
                  </strong>
                </article>
              ))}
            </div>
          ) : <p className="empty-history">Your completed matches will appear here.</p>}
        </section>
      )}

      <section className="account-card profile-card">
        <span className="eyebrow">SECURITY</span>
        <h2>Change password</h2>
        <form className="account-form" onSubmit={changePassword}>
          <label>
            Current password
            <input
              type="password"
              autoComplete="current-password"
              required
              value={passwords.current_password}
              onChange={(event) => setPasswords((previous) => ({
                ...previous,
                current_password: event.target.value,
              }))}
            />
          </label>
          <label>
            New password
            <input
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              value={passwords.new_password}
              onChange={(event) => setPasswords((previous) => ({
                ...previous,
                new_password: event.target.value,
              }))}
            />
          </label>
          <button className="outline-button" type="submit">Update password</button>
        </form>
      </section>
    </div>
  );
}
