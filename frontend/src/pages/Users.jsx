import { useEffect, useState } from "react";
import api from "../api";
import StatusBadge from "../components/StatusBadge";
import Modal from "../components/Modal";

export default function Users() {
  const [users, setUsers] = useState([]);
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    username: "",
    password: "",
    fullName: "",
    email: "",
    role: "EMPLOYEE",
    jobTitle: "",
    phone: "",
  });

  async function load() {
    const { data } = await api.get("/users");
    setUsers(data.users);
  }
  useEffect(() => { load(); }, []);

  async function create(e) {
    e.preventDefault();
    setError("");
    try {
      await api.post("/users", form);
      setOpen(false);
      setForm({ username: "", password: "", fullName: "", email: "", role: "EMPLOYEE", jobTitle: "", phone: "" });
      await load();
    } catch (err) {
      setError(err.response?.data?.message || "Could not create user.");
    }
  }

  async function saveEdit(e) {
    e.preventDefault();
    setError("");
    if (edit.role === "EMPLOYEE" && !String(edit.phone || "").trim()) {
      setError("WhatsApp number is required for employee accounts.");
      return;
    }
    try {
      await api.patch(`/users/${edit.id}`, {
        fullName: edit.fullName,
        email: edit.email,
        role: edit.role,
        jobTitle: edit.jobTitle,
        phone: edit.phone,
        status: edit.status,
      });
      setEdit(null);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || "Could not update user.");
    }
  }

  async function removeUser(u) {
    if (u.id && !window.confirm(`Deactivate ${u.fullName}? They will no longer be able to sign in.`)) return;
    setError("");
    try {
      await api.delete(`/users/${u.id}`);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || "Could not delete user.");
    }
  }

  async function resetPassword(id) {
    const password = window.prompt("New password (min 8 characters)");
    if (!password) return;
    await api.post(`/users/${id}/reset-password`, { password });
    alert("Password reset.");
  }

  return (
    <div className="space-y-6">
      <div className="page-actions">
        <div>
          <h2 className="page-title">Users</h2>
          <p className="text-slate-500">Create employee accounts and manage access.</p>
        </div>
        <button className="btn-primary" onClick={() => setOpen(true)}>New user</button>
      </div>
      {error && !open && !edit && <p className="text-sm text-rose-600">{error}</p>}
      <div className="space-y-3 md:hidden">
        {users.map((u) => (
          <div key={u.id} className="card p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold">{u.fullName}</p>
                <p className="text-xs text-slate-500">@{u.username} · {u.role}</p>
                <p className="text-xs text-slate-500">{u.phone || "No WhatsApp number"}</p>
              </div>
              <StatusBadge status={u.status} />
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <button className="btn-secondary" onClick={() => setEdit(u)}>Edit</button>
              <button className="btn-secondary" onClick={() => resetPassword(u.id)}>Reset</button>
              <button className="btn-danger" onClick={() => removeUser(u)}>Delete</button>
            </div>
          </div>
        ))}
      </div>
      <div className="card overflow-hidden hidden md:block">
        <table className="data">
          <thead>
            <tr>
              <th>Name</th><th>Username</th><th>Phone</th><th>Role</th><th>Status</th><th></th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>
                  <p className="font-medium">{u.fullName}</p>
                  <p className="text-xs text-slate-500">{u.jobTitle}</p>
                </td>
                <td>{u.username}</td>
                <td>{u.phone || "—"}</td>
                <td>{u.role}</td>
                <td><StatusBadge status={u.status} /></td>
                <td className="space-x-3 whitespace-nowrap">
                  <button className="text-sm font-semibold text-blue-600" onClick={() => setEdit(u)}>Edit</button>
                  <button className="text-sm font-semibold text-slate-600" onClick={() => resetPassword(u.id)}>Reset password</button>
                  <button className="text-sm font-semibold text-rose-600" onClick={() => removeUser(u)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open && (
        <Modal title="Create user" onClose={() => setOpen(false)}>
          <form className="space-y-3" onSubmit={create}>
            <input className="input" placeholder="Full name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required />
            <input className="input" placeholder="Username (letters, numbers, . _ -)" pattern="[a-zA-Z0-9._-]{3,40}" title="3-40 characters: letters, numbers, dots, underscores, hyphens. No spaces." value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required />
            <input className="input" type="password" placeholder="Password (min 8 characters)" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
            <input className="input" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <input className="input" placeholder="Job title" value={form.jobTitle} onChange={(e) => setForm({ ...form, jobTitle: e.target.value })} />
            <div>
              <label className="label">WhatsApp number {form.role !== "ADMIN" ? "(required)" : ""}</label>
              <input className="input" placeholder="+94 77 123 4567" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required={form.role !== "ADMIN"} />
              <p className="mt-1 text-xs text-slate-500">Must include country code. Sri Lankan mobiles: +94 7X XXX XXXX. This number is used to send task messages.</p>
            </div>
            <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="EMPLOYEE">Employee</option>
              <option value="ADMIN">Admin</option>
            </select>
            {error && <p className="text-sm text-rose-600">{error}</p>}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className="btn-secondary w-full sm:w-auto" onClick={() => setOpen(false)}>Cancel</button>
              <button className="btn-primary w-full sm:w-auto">Create account</button>
            </div>
          </form>
        </Modal>
      )}
      {edit && (
        <Modal title="Edit user" onClose={() => setEdit(null)}>
          <form className="space-y-3" onSubmit={saveEdit}>
            <input className="input" value={edit.fullName} onChange={(e) => setEdit({ ...edit, fullName: e.target.value })} />
            <input className="input" value={edit.email || ""} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />
            <input className="input" value={edit.jobTitle || ""} onChange={(e) => setEdit({ ...edit, jobTitle: e.target.value })} />
            <div>
              <label className="label">WhatsApp number {edit.role !== "ADMIN" ? "(required)" : ""}</label>
              <input className="input" placeholder="+94 77 123 4567" value={edit.phone || ""} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} required={edit.role !== "ADMIN"} />
            </div>
            <select className="input" value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })}>
              <option value="EMPLOYEE">Employee</option>
              <option value="ADMIN">Admin</option>
            </select>
            <select className="input" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
            {error && <p className="text-sm text-rose-600">{error}</p>}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className="btn-secondary w-full sm:w-auto" onClick={() => setEdit(null)}>Cancel</button>
              <button className="btn-primary w-full sm:w-auto">Save</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
