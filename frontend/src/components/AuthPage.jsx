import { useRef, useState } from "react";
import { api } from "../services/api";

export default function AuthPage({ onAuthenticated, onCancel }) {
  const [mode, setMode] = useState("login");
  const [role, setRole] = useState("candidate");
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);

  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setError("");
    setBusy(true);
    try {
      const user = mode === "login"
        ? await api.login({ email, password })
        : await api.register(role, {
            full_name: fullName,
            email,
            password,
            ...(role === "recruiter" ? { company_name: companyName } : {}),
          });
      onAuthenticated(user);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="account-card">
      <button className="text-button account-back" type="button" onClick={onCancel}>
        Back to CareerMatch
      </button>
      <span className="eyebrow">CAREERMATCH ACCOUNT</span>
      <h2>{mode === "login" ? "Welcome back" : "Create your account"}</h2>
      <p className="account-intro">
        Sign in to manage your profile and keep your applications private.
      </p>

      <div className="account-tabs" role="tablist" aria-label="Account action">
        <button
          className={mode === "login" ? "active" : ""}
          type="button"
          disabled={busy}
          onClick={() => setMode("login")}
        >
          Sign in
        </button>
        <button
          className={mode === "register" ? "active" : ""}
          type="button"
          disabled={busy}
          onClick={() => setMode("register")}
        >
          Register
        </button>
      </div>

      {mode === "register" && (
        <div className="account-tabs role-tabs" aria-label="Account type">
          <button
            className={role === "candidate" ? "active" : ""}
            type="button"
            disabled={busy}
            onClick={() => setRole("candidate")}
          >
            Candidate
          </button>
          <button
            className={role === "recruiter" ? "active" : ""}
            type="button"
            disabled={busy}
            onClick={() => setRole("recruiter")}
          >
            Recruiter
          </button>
        </div>
      )}

      <form className="account-form" onSubmit={submit}>
        {mode === "register" && (
          <label>
            Full name
            <input
              autoComplete="name"
              maxLength={150}
              required
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
            />
          </label>
        )}
        {mode === "register" && role === "recruiter" && (
          <label>
            Company name
            <input
              autoComplete="organization"
              maxLength={200}
              required
              value={companyName}
              onChange={(event) => setCompanyName(event.target.value)}
            />
          </label>
        )}
        <label>
          Email
          <input
            autoComplete="email"
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label>
          Password
          <input
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {error && <div className="alert error" role="alert">{error}</div>}
        <button className="primary-button" type="submit" disabled={busy}>
          {busy ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}
        </button>
      </form>
    </section>
  );
}
