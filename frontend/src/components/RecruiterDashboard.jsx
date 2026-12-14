import { useCallback, useEffect, useState } from "react";
import { api } from "../services/api";

const emptyForm = {
  title: "",
  description: "",
  location: "",
  job_category: "",
  employment_type: "",
  experience_level: "",
  required_skills: "",
  preferred_skills: "",
  min_salary: "",
  max_salary: "",
  is_active: true,
};

function toForm(job) {
  return {
    ...job,
    required_skills: (job.required_skills || []).join(", "),
    preferred_skills: (job.preferred_skills || []).join(", "),
    min_salary: job.min_salary ?? "",
    max_salary: job.max_salary ?? "",
  };
}

function toPayload(form) {
  return {
    ...form,
    required_skills: form.required_skills.split(",").map((skill) => skill.trim()).filter(Boolean),
    preferred_skills: form.preferred_skills.split(",").map((skill) => skill.trim()).filter(Boolean),
    min_salary: form.min_salary === "" ? null : Number(form.min_salary),
    max_salary: form.max_salary === "" ? null : Number(form.max_salary),
  };
}

export default function RecruiterDashboard({ onBack }) {
  const [jobs, setJobs] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadJobs = useCallback(async () => {
    try {
      const data = await api.getRecruiterJobs();
      setJobs(data.results || []);
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api.getRecruiterJobs().then((data) => {
      if (active) setJobs(data.results || []);
    }).catch((requestError) => {
      if (active) setError(requestError.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  function updateField(event) {
    const { name, value, type, checked } = event.target;
    setForm((previous) => ({
      ...previous,
      [name]: type === "checkbox" ? checked : value,
    }));
  }

  function editJob(job) {
    setEditingId(job.job_id);
    setForm(toForm(job));
    setMessage("");
    document.getElementById("recruiter-job-form")?.scrollIntoView({ behavior: "smooth" });
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const payload = toPayload(form);
      if (editingId) {
        await api.updateRecruiterJob(editingId, payload);
        setMessage("Job posting updated.");
      } else {
        await api.createRecruiterJob(payload);
        setMessage("Job posting published.");
      }
      setForm(emptyForm);
      setEditingId("");
      await loadJobs();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function deactivate(job) {
    if (!window.confirm(`Deactivate “${job.title}”? It will no longer appear in public job listings.`)) {
      return;
    }
    setError("");
    setMessage("");
    try {
      await api.deactivateRecruiterJob(job.job_id);
      setMessage("Job posting deactivated.");
      await loadJobs();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return (
    <div className="account-page">
      <button className="text-button" type="button" onClick={onBack}>Back to dashboard</button>
      <section className="account-card profile-card">
        <span className="eyebrow">RECRUITER WORKSPACE</span>
        <h2>Manage job postings</h2>
        <p className="account-intro">Create, edit, publish, and deactivate your own opportunities.</p>
        {error && <div className="alert error" role="alert">{error}</div>}
        {message && <div className="alert success" role="status">{message}</div>}

        <form id="recruiter-job-form" className="account-form profile-form" onSubmit={submit}>
          <label>
            Job title
            <input name="title" value={form.title} maxLength={200} required onChange={updateField} />
          </label>
          <label>
            Description
            <textarea name="description" rows="6" required value={form.description} onChange={updateField} />
          </label>
          <div className="form-grid">
            <label>
              Location
              <input name="location" value={form.location} onChange={updateField} />
            </label>
            <label>
              Job category
              <input name="job_category" value={form.job_category} onChange={updateField} />
            </label>
            <label>
              Employment type
              <input name="employment_type" value={form.employment_type} onChange={updateField} />
            </label>
            <label>
              Experience level
              <input name="experience_level" value={form.experience_level} onChange={updateField} />
            </label>
          </div>
          <label>
            Required skills (comma-separated)
            <input name="required_skills" value={form.required_skills} onChange={updateField} />
          </label>
          <label>
            Preferred skills (comma-separated)
            <input name="preferred_skills" value={form.preferred_skills} onChange={updateField} />
          </label>
          <div className="form-grid">
            <label>
              Minimum salary
              <input name="min_salary" type="number" min="0" value={form.min_salary} onChange={updateField} />
            </label>
            <label>
              Maximum salary
              <input name="max_salary" type="number" min="0" value={form.max_salary} onChange={updateField} />
            </label>
          </div>
          <label className="checkbox-field">
            <input name="is_active" type="checkbox" checked={form.is_active} onChange={updateField} />
            Publish this job
          </label>
          <div className="form-actions">
            <button className="primary-button" type="submit" disabled={saving}>
              {saving ? "Saving..." : editingId ? "Save changes" : "Publish job"}
            </button>
            {editingId && (
              <button
                className="outline-button"
                type="button"
                onClick={() => { setEditingId(""); setForm(emptyForm); }}
              >
                Cancel edit
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="account-card profile-card">
        <span className="eyebrow">YOUR LISTINGS</span>
        <h2>Published and inactive jobs</h2>
        {loading ? <p className="info-message">Loading your job postings...</p> : (
          jobs.length ? (
            <div className="managed-job-list">
              {jobs.map((job) => (
                <article className="managed-job" key={job.job_id}>
                  <div>
                    <span className={`status-pill ${job.is_active ? "published" : "inactive"}`}>
                      {job.is_active ? "Published" : "Inactive"}
                    </span>
                    <h3>{job.title}</h3>
                    <p>{job.location || "Location not specified"} · {job.job_category || "General"}</p>
                  </div>
                  <div className="form-actions">
                    <button className="outline-button" type="button" onClick={() => editJob(job)}>Edit</button>
                    {job.is_active && (
                      <button className="danger-button" type="button" onClick={() => deactivate(job)}>
                        Deactivate
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : <p className="empty-history">You have not created any job postings yet.</p>
        )}
      </section>
    </div>
  );
}
