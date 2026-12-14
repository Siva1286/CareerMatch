
const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api"
).replace(/\/$/, "");

function saveAuth(data) {
  if (!data?.access || !data?.refresh || !data?.user) {
    throw new Error("The server returned an incomplete sign-in response. Please try again.");
  }
  sessionStorage.setItem("careermatch.access", data.access);
  sessionStorage.setItem("careermatch.refresh", data.refresh);
  sessionStorage.setItem("careermatch.user", JSON.stringify(data.user));
}

function clearAuth() {
  sessionStorage.removeItem("careermatch.access");
  sessionStorage.removeItem("careermatch.refresh");
  sessionStorage.removeItem("careermatch.user");
}

async function decode(response) {
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }
  return response.text();
}

function getErrorMessage(data, response) {
  const contentType = response.headers.get("content-type") || "";
  if (
    contentType.includes("text/html") ||
    (typeof data === "string" && /^\s*<(?:!doctype|html)\b/i.test(data))
  ) {
    return "The server returned an unexpected error. Please try again later.";
  }

  if (typeof data === "string") {
    return data || `Request failed (${response.status})`;
  }

  if (data && typeof data === "object") {
    const messages = [];
    function collect(value) {
      if (typeof value === "string") messages.push(value);
      else if (Array.isArray(value)) value.forEach(collect);
      else if (value && typeof value === "object") Object.values(value).forEach(collect);
    }
    collect(data.error || data.detail || data);
    if (messages.length) return messages.join(" ");
  }
  return `Request failed (${response.status})`;
}

async function request(endpoint, options = {}, retry = true, responseType = "json") {
  const headers = new Headers(options.headers || {});
  const accessToken = sessionStorage.getItem("careermatch.access");
  if (accessToken && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers,
    });
  } catch {
    throw new Error("Could not reach the CareerMatch API. Check the backend connection.");
  }

  if (
    response.status === 401 &&
    retry &&
    endpoint !== "/auth/login/" &&
    endpoint !== "/auth/refresh/" &&
    endpoint !== "/auth/logout/" &&
    !endpoint.startsWith("/auth/register/") &&
    sessionStorage.getItem("careermatch.refresh")
  ) {
    const refreshed = await fetch(`${API_BASE_URL}/auth/refresh/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        refresh: sessionStorage.getItem("careermatch.refresh"),
      }),
    });
    if (refreshed.ok) {
      const tokens = await refreshed.json();
      sessionStorage.setItem("careermatch.access", tokens.access);
      if (tokens.refresh) {
        sessionStorage.setItem("careermatch.refresh", tokens.refresh);
      }
      return request(endpoint, options, false, responseType);
    }
    clearAuth();
  }

  const data = responseType === "blob" && response.ok ? null : await decode(response);

  if (!response.ok) {
    throw new Error(getErrorMessage(data, response));
  }

  if (responseType === "blob") {
    const disposition = response.headers.get("content-disposition") || "";
    const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1] || "resume";
    return { blob: await response.blob(), filename };
  }
  return data;
}

export const api = {
  getJobs: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return request(`/jobs/${query ? `?${query}` : ""}`);
  },

  getDashboardStats: () => request("/dashboard-stats/"),
  getApplications: () => request("/applications/"),
  applyForJob: (jobId) => request("/apply/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ job_id: jobId }),
  }),
  getCurrentAccount: () => request("/auth/me/"),
  getCandidateProfile: () => request("/candidate/profile/"),
  getCandidateMatches: () => request("/candidate/matches/"),
  getCandidateResumes: () => request("/candidate/resumes/"),
  downloadCandidateResume: (id) => request(
    `/candidate/resumes/${id}/download/`,
    {},
    true,
    "blob",
  ),
  updateCandidateProfile: (data) => request("/candidate/profile/", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  }),
  getRecruiterProfile: () => request("/recruiter/profile/"),
  updateRecruiterProfile: (data) => request("/recruiter/profile/", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  }),
  changePassword: (data) => request("/auth/change-password/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  }),
  register: async (role, data) => {
    const result = await request(`/auth/register/${role}/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }, false);
    saveAuth(result);
    return result.user;
  },
  login: async (data) => {
    const result = await request("/auth/login/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }, false);
    saveAuth(result);
    return result.user;
  },
  logout: async () => {
    const refresh = sessionStorage.getItem("careermatch.refresh");
    try {
      if (refresh) {
        await request("/auth/logout/", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh }),
        }, false);
      }
    } finally {
      clearAuth();
    }
  },
  getRecruiterJobs: () => request("/recruiter/jobs/"),
  createRecruiterJob: (data) => request("/recruiter/jobs/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  }),
  updateRecruiterJob: (id, data) => request(`/recruiter/jobs/${id}/`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  }),
  deactivateRecruiterJob: (id) => request(`/recruiter/jobs/${id}/`, {
    method: "DELETE",
  }),

  uploadResume: (file) => {
    const formData = new FormData();
    formData.append("resume", file);

    return request("/upload-resume/", {
      method: "POST",
      body: formData,
    });
  },

  getRecommendations: (resumeText, skills = []) =>
    request("/recommendations/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        typeof resumeText === "object"
          ? resumeText
          : { resume_text: resumeText, skills }
      ),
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

export function getStoredUser() {
  const user = sessionStorage.getItem("careermatch.user");
  return user ? JSON.parse(user) : null;
}

export function clearStoredAuth() {
  clearAuth();
}
