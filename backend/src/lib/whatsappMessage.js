import { DateTime } from "luxon";
import { ZONE } from "./time.js";

function formatDate(dateKey) {
  if (!dateKey) return "";
  return DateTime.fromISO(dateKey, { zone: ZONE }).toFormat("dd LLLL yyyy");
}

function formatDeadline(value) {
  if (!value) return "";
  return DateTime.fromJSDate(new Date(value), { zone: "utc" }).setZone(ZONE).toFormat("dd LLLL yyyy, hh:mm a");
}

export function buildTaskWhatsAppMessage({
  employeeName,
  title,
  description,
  priority,
  assignedDate,
  deadline,
}) {
  const lines = [
    `Hello ${employeeName},`,
    "",
    "A new task has been assigned to you in ROS Workspace.",
    "",
    `Task: ${title}`,
  ];
  if (description) {
    lines.push("", `Description: ${description}`);
  }
  if (priority) {
    lines.push("", `Priority: ${priority}`);
  }
  if (assignedDate) {
    lines.push("", `Assigned Date: ${formatDate(assignedDate)}`);
  }
  if (deadline) {
    lines.push("", `Deadline: ${formatDeadline(deadline)}`);
  }
  lines.push("", "Please log in to ROS Workspace and check your assigned task.", "", "Thank you,", "ROS Admin.");
  return lines.join("\n");
}
