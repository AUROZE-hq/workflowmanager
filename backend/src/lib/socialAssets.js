const DRIVE_HOSTS = new Set(["drive.google.com", "docs.google.com"]);

export function isHttpUrl(value) {
  try {
    const url = new URL(String(value).trim());
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function isGoogleDriveUrl(value) {
  try {
    const url = new URL(String(value).trim());
    return (url.protocol === "https:" || url.protocol === "http:") && DRIVE_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

export function normalizeLinkList(input) {
  const raw = Array.isArray(input) ? input : input ? [input] : [];
  return [...new Set(raw.map((v) => String(v || "").trim()).filter(Boolean))];
}

export function collectDriveLinks(task, extra = {}) {
  return normalizeLinkList([
    extra.driveLink,
    ...(Array.isArray(extra.driveLinks) ? extra.driveLinks : []),
    task?.driveLink,
    ...(Array.isArray(task?.driveLinks) ? task.driveLinks : []),
  ]);
}

export function collectAttachments(task, extra = {}) {
  const raw = extra.attachments !== undefined ? extra.attachments : task?.attachments;
  const list = Array.isArray(raw) ? raw : [];
  return list
    .map((item) => {
      if (!item) return null;
      if (typeof item === "string") return { name: item, url: item };
      const url = String(item.url || "").trim();
      if (!url) return null;
      return { name: String(item.name || url).trim(), url };
    })
    .filter(Boolean);
}

export function hasContentAsset(task, extra = {}) {
  return collectDriveLinks(task, extra).length > 0 || collectAttachments(task, extra).length > 0;
}

export function validateDriveLinks(links) {
  const invalid = links.filter((link) => !isGoogleDriveUrl(link));
  if (invalid.length) {
    return "Google Drive links must be valid drive.google.com or docs.google.com URLs.";
  }
  return null;
}
