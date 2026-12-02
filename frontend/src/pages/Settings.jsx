import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import api from "../api";

export default function Settings() {
  const { user, settings, refresh } = useAuth();
  const [company, setCompany] = useState({ companyName: "", standardDailyHours: 8, reminderMinutes: 30 });
  const [passwords, setPasswords] = useState({ currentPassword: "", newPassword: "" });
  const [message, setMessage] = useState("");
  const [whatsapp, setWhatsapp] = useState(null);

  useEffect(() => {
    api.get("/settings").then(({ data }) => {
      setCompany({
        companyName: data.settings.companyName,
        standardDailyHours: Number(data.settings.standardDailyHours),
        reminderMinutes: data.settings.reminderMinutes,
      });
    });
    if (user?.role === "ADMIN") {
      api.get("/whatsapp/status").then(({ data }) => setWhatsapp(data)).catch(() => {});
    }
  }, [user]);

  async function saveCompany(e) {
    e.preventDefault();
    await api.patch("/settings", company);
    await refresh();
    setMessage("Company settings saved.");
  }

  async function savePassword(e) {
    e.preventDefault();
    await api.post("/auth/change-password", passwords);
    setPasswords({ currentPassword: "", newPassword: "" });
    setMessage("Password updated.");
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h2 className="page-title">Settings</h2>
      {message && <p className="text-sm text-emerald-700">{message}</p>}
      {user.role === "ADMIN" && (
        <form className="card space-y-3 p-5" onSubmit={saveCompany}>
          <h3 className="font-semibold">Company policy</h3>
          <label className="label">Company name</label>
          <input className="input" value={company.companyName} onChange={(e) => setCompany({ ...company, companyName: e.target.value })} />
          <label className="label">Standard daily working hours</label>
          <input className="input" type="number" step="0.5" value={company.standardDailyHours} onChange={(e) => setCompany({ ...company, standardDailyHours: Number(e.target.value) })} />
          <label className="label">Reminder minutes before deadline / publish</label>
          <input className="input" type="number" value={company.reminderMinutes} onChange={(e) => setCompany({ ...company, reminderMinutes: Number(e.target.value) })} />
          <button className="btn-primary">Save policy</button>
        </form>
      )}
      {user.role === "ADMIN" && whatsapp && (
        <div className="card space-y-2 p-5">
          <h3 className="font-semibold">WhatsApp sending</h3>
          <p className={`text-sm ${whatsapp.configured ? "text-emerald-700" : "text-rose-600"}`}>
            {whatsapp.configured
              ? `API connected (${whatsapp.provider === "GREEN_API" ? "Green API" : "WhatsApp Cloud API"}). You can send from the preview or still open WhatsApp.`
              : "Click-to-chat is active: Open WhatsApp, then tap Send. Add API keys later if you want automatic sending."}
          </p>
        </div>
      )}
      <form className="card space-y-3 p-5" onSubmit={savePassword}>
        <h3 className="font-semibold">Change password</h3>
        <input className="input" type="password" placeholder="Current password" value={passwords.currentPassword} onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })} />
        <input className="input" type="password" placeholder="New password" value={passwords.newPassword} onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })} />
        <button className="btn-primary">Update password</button>
      </form>
      {settings && <p className="text-sm text-slate-500">Timezone: {settings.timezone}</p>}
    </div>
  );
}
