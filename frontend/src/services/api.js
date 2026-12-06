
const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api";

async function request(endpoint, options = {}) {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, options);

  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const message =
      typeof data === "object"
        ? data.error || data.detail || JSON.stringify(data)
        : data || `Request failed (${response.status})`;

    throw new Error(message);
  }

  return data;
}

export const api = {
  getJobs: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return request(`/jobs/${query ? `?${query}` : ""}`);
  },

  getDashboardStats: () => request("/dashboard-stats/"),

  uploadResume: (file) => {
    const formData = new FormData();
    formData.append("resume", file);

    return request("/upload-resume/", {
      method: "POST",
      body: formData,
    });
  },

  getRecommendations: (resumeText) =>
    request("/recommendations/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resume_text: resumeText }),
    }),

  matchResume: (file, jobId) => {
    const formData = new FormData();
    formData.append("resume", file);
    formData.append("job_id", jobId);

    return request("/match-resume/", {
      method: "POST",
      body: formData,
    });
  },
};
