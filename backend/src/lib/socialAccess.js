export function isAdmin(user) {
  return user.role === "ADMIN";
}

export function isCreator(task, user) {
  return Boolean(task.creatorId && task.creatorId === user.id);
}

export function isPublisher(task, user) {
  return Boolean(task.publisherId && task.publisherId === user.id);
}

export function canSeeSocial(task, user) {
  return isAdmin(user) || isCreator(task, user) || isPublisher(task, user);
}

export function canDoCreation(task, user) {
  return isAdmin(user) || isCreator(task, user);
}

export function canDoPublishing(task, user) {
  return isAdmin(user) || isPublisher(task, user);
}

export function submissionLocked(task) {
  return !["IDEA_CREATED", "CONTENT_CREATION"].includes(task.status);
}
