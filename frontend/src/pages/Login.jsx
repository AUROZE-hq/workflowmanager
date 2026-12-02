import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      await login(username, password);
      navigate("/");
    } catch (err) {
      setError(err.response?.data?.message || "Could not sign in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-slate-50 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center sm:mb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-blue-600">ROS WORKSPACE</p>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Sign in</h1>
          <p className="mt-2 text-sm text-slate-500">Internal company management for employees, time and tasks.</p>
        </div>
        <form className="card p-5 sm:p-6" onSubmit={submit}>
          <label className="label">Username</label>
          <input className="input mb-4" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
          <label className="label">Password</label>
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          {error && <p className="mt-3 text-sm text-rose-600">{error}</p>}
          <button className="btn-primary mt-5 w-full" disabled={loading}>{loading ? "Signing in…" : "Sign in"}</button>
        </form>
      </div>
    </div>
  );
}
