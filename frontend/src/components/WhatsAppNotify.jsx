import { useEffect, useState } from "react";
import api from "../api";
import Modal from "./Modal";
import WhatsAppIcon from "./WhatsAppIcon";

export function hasPhone(employee) {
  return Boolean(String(employee?.phone || "").replace(/\D/g, ""));
}

export function WhatsAppButton({ assignment, compact, onNeedPhone }) {
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const ready = hasPhone(assignment?.assignedTo);

  async function openPreview() {
    if (!ready) {
      onNeedPhone?.(assignment);
      setError("Add a WhatsApp number on the Users page first.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const { data } = await api.post("/whatsapp/prepare", { assignmentId: assignment.id });
      setPreview({ ...data, message: data.message });
    } catch (err) {
      setError(err.response?.data?.message || "Could not prepare WhatsApp message.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={compact ? "inline-flex flex-col items-start" : ""}>
      <button
        type="button"
        className={`btn-whatsapp ${compact ? "px-3" : "w-full sm:w-auto"}`}
        disabled={loading}
        onClick={(e) => {
          e.stopPropagation();
          openPreview();
        }}
        title={ready ? "Open WhatsApp" : "Add a WhatsApp number first"}
      >
        <WhatsAppIcon />
        {loading ? "Opening…" : compact ? (ready ? "WhatsApp" : "Add phone") : ready ? "WhatsApp" : "Add phone number"}
      </button>
      {error && !preview && <p className="mt-1 max-w-xs text-xs text-rose-600">{error}</p>}
      {preview && <WhatsAppPreview data={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}

function WhatsAppPreview({ data, onClose }) {
  const [message, setMessage] = useState(data.message);
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function copyMessage() {
    await navigator.clipboard.writeText(message);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function openWhatsApp() {
    setBusy(true);
    try {
      const { data: opened } = await api.post(`/whatsapp/${data.notification.id}/opened`, { message });
      window.open(opened.url, "_blank", "noopener,noreferrer");
      setNote("WhatsApp opened with the message. Tap Send in WhatsApp to deliver it.");
    } catch (err) {
      setNote(err.response?.data?.message || "Could not open WhatsApp.");
    } finally {
      setBusy(false);
    }
  }

  async function sendViaApi() {
    setBusy(true);
    try {
      const { data: sent } = await api.post("/whatsapp/send", { assignmentId: data.notification.assignmentId });
      setNote(sent.message || "Message sent through the WhatsApp API.");
    } catch (err) {
      setNote(err.response?.data?.message || "API send is not connected yet.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="WhatsApp message" onClose={onClose} wide>
      <div className="space-y-3 text-sm">
        <p><span className="font-medium">Employee:</span> {data.employee.fullName}</p>
        <p><span className="font-medium">WhatsApp number:</span> {data.employee.phoneDisplay}</p>
        <p><span className="font-medium">Task:</span> {data.taskTitle}</p>
        <label className="label">Message</label>
        <textarea className="input min-h-64 resize-y font-normal leading-relaxed" value={message} onChange={(e) => setMessage(e.target.value)} rows={12} />
        <p className="text-xs text-slate-500">Open WhatsApp, then tap Send there. You can edit the text first.</p>
        {note && <p className="text-xs text-slate-600">{note}</p>}
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <button type="button" className="btn-secondary w-full sm:w-auto" onClick={copyMessage}>{copied ? "Copied" : "Copy message"}</button>
          <button type="button" className="btn-whatsapp w-full sm:w-auto" disabled={busy} onClick={openWhatsApp}>
            <WhatsAppIcon /> Open WhatsApp
          </button>
          {data.apiConfigured && (
            <button type="button" className="btn-primary w-full sm:w-auto" disabled={busy} onClick={sendViaApi}>
              Send with API
            </button>
          )}
          <button type="button" className="btn-secondary w-full sm:w-auto" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}

export function AssignmentNotifyList({ assignments, onNeedPhone }) {
  return (
    <div className="space-y-3">
      {assignments.map((a) => (
        <div key={a.id} className="flex flex-col gap-2 rounded-xl bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium">{a.assignedTo.fullName}</p>
            <p className="text-xs text-slate-500">{hasPhone(a.assignedTo) ? a.assignedTo.phone : "No WhatsApp number"}</p>
          </div>
          <WhatsAppButton assignment={a} onNeedPhone={onNeedPhone} />
        </div>
      ))}
    </div>
  );
}

export function WhatsAppHistory({ assignmentId }) {
  const [records, setRecords] = useState([]);
  useEffect(() => {
    if (!assignmentId) return;
    api.get("/whatsapp", { params: { assignmentId } }).then(({ data }) => setRecords(data.records || []));
  }, [assignmentId]);
  if (!records.length) return null;
  return (
    <div className="mt-4">
      <h4 className="text-sm font-semibold">WhatsApp history</h4>
      <div className="mt-2 space-y-2">
        {records.map((r) => (
          <p key={r.id} className="text-xs text-slate-500">
            {new Date(r.createdAt).toLocaleString("en-GB", { timeZone: "Asia/Colombo" })} · {r.status} · {r.method.replaceAll("_", " ")} · {r.initiatedBy?.fullName}
          </p>
        ))}
      </div>
    </div>
  );
}
