export function mapNotifyPriority(taskPriority) {
  if (taskPriority === "URGENT" || taskPriority === "HIGH") return "URGENT";
  if (taskPriority === "MEDIUM") return "MEDIUM";
  return "NORMAL";
}

export function taskAssignedCopy({ priority, title, description }) {
  const level = mapNotifyPriority(priority);
  const summary = description ? `\n${String(description).slice(0, 160)}` : "";
  if (level === "URGENT") {
    return {
      title: "Emergency Task Assigned",
      body: `Admin has assigned you an urgent task.\n\nTask: ${title}.${summary}\n\nPlease check your ROS Workspace dashboard immediately.`,
      priority: level,
    };
  }
  if (level === "MEDIUM") {
    return {
      title: "New Task Assigned",
      body: `You have received a new task.\n\nTask: ${title}.${summary}\n\nPlease check the task details.`,
      priority: level,
    };
  }
  return {
    title: "New Task Assigned",
    body: `A new task has been assigned to you.\n\nTask: ${title}.${summary}\n\nPlease check your dashboard.`,
    priority: level,
  };
}
