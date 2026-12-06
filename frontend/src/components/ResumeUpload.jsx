import { useRef, useState } from "react";

export default function ResumeUpload({
  jobs,
  loading,
  onAnalyze,
}) {
  const [file, setFile] = useState(null);
  const [jobId, setJobId] = useState("");
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef(null);

  function chooseFile(selectedFile) {
    if (!selectedFile) return;

    const extension = selectedFile.name.split(".").pop().toLowerCase();

    if (!["pdf", "docx"].includes(extension)) {
      alert("Please upload a PDF or DOCX resume.");
      return;
    }

    if (selectedFile.size > 10 * 1024 * 1024) {
      alert("Maximum file size is 10 MB.");
      return;
    }

    setFile(selectedFile);
  }

  function submitForm(event) {
    event.preventDefault();

    if (!file) {
      alert("Please upload your resume.");
      return;
    }

    if (!jobId) {
      alert("Please select a job.");
      return;
    }

    onAnalyze(file, jobId);
  }

  return (
    <section className="upload-card">
      <div className="section-heading">
        <div>
          <span className="eyebrow">SMART ANALYSIS</span>
          <h2>Find your career match</h2>
          <p>Upload your resume and discover how well you fit a job.</p>
        </div>
        <div className="heading-icon">✦</div>
      </div>

      <form onSubmit={submitForm}>
        <label className="field-label">01. SELECT YOUR JOB</label>

        <select
          className="job-select"
          value={jobId}
          onChange={(event) => setJobId(event.target.value)}
        >
          <option value="">Choose a job opportunity</option>

          {jobs.map((job) => (
            <option key={job.id} value={job.id}>
              {job.job_role || job.title || "Job"} —{" "}
              {job.company_name || "Company"}
            </option>
          ))}
        </select>

        <label className="field-label upload-label">
          02. UPLOAD YOUR RESUME
        </label>

        <div
          className={`drop-zone ${dragging ? "dragging" : ""}`}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            chooseFile(event.dataTransfer.files[0]);
          }}
          onClick={() => fileInput.current?.click()}
        >
          <input
            ref={fileInput}
            type="file"
            accept=".pdf,.docx"
            hidden
            onChange={(event) => chooseFile(event.target.files[0])}
          />

          <div className="upload-icon">↑</div>
          <h3>Drop your resume here</h3>
          <p>or <span>browse files</span> from your device</p>
          <small>PDF or DOCX · Maximum 10 MB</small>
        </div>

        {file && (
          <div className="selected-file">
            <div className="file-icon">PDF</div>
            <div className="file-details">
              <strong>{file.name}</strong>
              <span>{(file.size / 1024).toFixed(1)} KB</span>
            </div>
            <button
              type="button"
              className="remove-file"
              onClick={() => setFile(null)}
            >
              ×
            </button>
          </div>
        )}

        <button
          className="analyze-button"
          type="submit"
          disabled={loading || jobs.length === 0}
        >
          {loading ? "Analyzing resume..." : "✦  Analyze My Resume  →"}
        </button>

        <p className="privacy-note">
          Your resume is processed for matching against the selected job.
        </p>
      </form>
    </section>
  );
}