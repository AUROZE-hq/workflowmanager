import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { asyncHandler, fail, ok } from "../lib/response.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { notify, notifyAdmins } from "../services/notifications.js";
import { logActivity } from "../services/activity.js";
import { serializeBigInt } from "../lib/time.js";
import { buildActivity, latestLogins, startWorkSession, stopWorkSession } from "../lib/socialWork.js";
import {
  collectAttachments,
  collectDriveLinks,
  hasContentAsset,
  isHttpUrl,
  validateDriveLinks,
} from "../lib/socialAssets.js";
import { canDoCreation, canDoPublishing, canSeeSocial, isAdmin, isCreator, isPublisher, submissionLocked } from "../lib/socialAccess.js";

const router = Router();
router.use(requireAuth);

const platforms = ["INSTAGRAM", "FACEBOOK", "TIKTOK", "LINKEDIN"];

const include = {
  creator: { select: { id: true, fullName: true } },
  publisher: { select: { id: true, fullName: true } },
  createdBy: { select: { id: true, fullName: true } },
  verifiedBy: { select: { id: true, fullName: true } },
  stages: { include: { user: { select: { fullName: true } } }, orderBy: { createdAt: "asc" } },
  workSessions: { include: { user: { select: { id: true, fullName: true } } }, orderBy: { startTime: "asc" } },
};

const transitions = {
  IDEA_CREATED: ["CONTENT_CREATION"],
  CONTENT_CREATION: ["READY_TO_PUBLISH"],
  READY_TO_PUBLISH: ["PUBLISHED"],
  PUBLISHED: ["ADMIN_VERIFIED"],
};

async function loadTask(id) {
  return prisma.socialMediaTask.findUnique({ where: { id }, include });
}

async function withActivity(task) {
  const logins = await latestLogins(prisma, [task.creatorId, task.publisherId]);
  const driveLinks = collectDriveLinks(task);
  const attachments = collectAttachments(task);
  return serializeBigInt({
    ...task,
    driveLinks,
    attachments,
    handover: {
      driveLinks,
      attachments,
      creatorMessage: task.creatorMessage,
      contentDescription: task.contentDescription,
      submittedAt: task.creatorSubmittedAt,
      submittedById: task.submittedById,
    },
    submissionLocked: submissionLocked(task),
    activity: buildActivity(task, logins),
  });
}

async function addStage(tx, { taskId, userId, stage, message, extra }) {
  await tx.socialMediaStage.create({
    data: { taskId, userId, stage, message: message || null, extra: extra || undefined },
  });
}

async function notifyPublisherReady(task, actorName) {
  if (task.publisherId) {
    await notify({
      userId: task.publisherId,
      title: "Content ready to publish",
      body: `"${task.title}" is ready. Open the Google Drive link and publish.`,
      type: "SOCIAL_READY",
      uniqueKey: `social-ready:${task.id}:${Date.now()}`,
      entityType: "SocialMediaTask",
      entityId: task.id,
      priority: "MEDIUM",
    });
  }
  await notifyAdmins({
    title: "Content submitted",
    body: `${actorName} submitted "${task.title}" for publishing.`,
    type: "SOCIAL_SUBMITTED",
    uniqueKey: `social-submitted:${task.id}`,
    entityType: "SocialMediaTask",
    entityId: task.id,
    priority: "MEDIUM",
  });
}

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const where = {};
    if (req.user.role !== "ADMIN") {
      where.OR = [{ creatorId: req.user.id }, { publisherId: req.user.id }];
    }
    if (req.query.status) where.status = req.query.status;
    const tasks = await prisma.socialMediaTask.findMany({
      where,
      include,
      orderBy: [{ scheduledAt: "asc" }, { createdAt: "desc" }],
    });
    const logins = await latestLogins(prisma, tasks.flatMap((t) => [t.creatorId, t.publisherId]));
    return ok(res, {
      tasks: await Promise.all(tasks.map(async (t) => {
        const driveLinks = collectDriveLinks(t);
        const attachments = collectAttachments(t);
        return serializeBigInt({
          ...t,
          driveLinks,
          attachments,
          handover: {
            driveLinks,
            attachments,
            creatorMessage: t.creatorMessage,
            contentDescription: t.contentDescription,
            submittedAt: t.creatorSubmittedAt,
            submittedById: t.submittedById,
          },
          submissionLocked: submissionLocked(t),
          activity: buildActivity(t, logins),
        });
      })),
    });
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const task = await loadTask(req.params.id);
    if (!task) return fail(res, "Social media task not found.", 404);
    if (!canSeeSocial(task, req.user)) return fail(res, "Access denied.", 403);
    return ok(res, { task: await withActivity(task) });
  })
);

router.post(
  "/",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      title: z.string().min(2),
      idea: z.string().min(2),
      platforms: z.array(z.enum(platforms)).min(1),
      creatorId: z.string().min(1),
      publisherId: z.string().min(1),
      scheduledAt: z.string().datetime({ offset: true }).optional(),
      priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
      requireAsset: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return fail(res, "Provide a title, idea, platforms, content creator and publisher.");
    const task = await prisma.$transaction(async (tx) => {
      const created = await tx.socialMediaTask.create({
        data: {
          title: parsed.data.title,
          idea: parsed.data.idea,
          platforms: parsed.data.platforms,
          creatorId: parsed.data.creatorId,
          publisherId: parsed.data.publisherId,
          createdById: req.user.id,
          scheduledAt: parsed.data.scheduledAt ? new Date(parsed.data.scheduledAt) : null,
          priority: parsed.data.priority || "MEDIUM",
          requireAsset: parsed.data.requireAsset !== false,
          status: "IDEA_CREATED",
        },
      });
      await addStage(tx, {
        taskId: created.id,
        userId: req.user.id,
        stage: "IDEA_CREATED",
        message: "Idea created",
        extra: { event: "TASK_CREATED" },
      });
      await addStage(tx, {
        taskId: created.id,
        userId: req.user.id,
        stage: "IDEA_CREATED",
        message: "Creator assigned",
        extra: { event: "CREATOR_ASSIGNED", creatorId: parsed.data.creatorId, publisherId: parsed.data.publisherId },
      });
      return created;
    });
    await notify({
      userId: parsed.data.creatorId,
      title: "New social media idea assigned",
      body: `You are the content creator for "${parsed.data.title}".`,
      type: "SOCIAL_ASSIGNED",
      uniqueKey: `social-idea:${task.id}:${parsed.data.creatorId}`,
      entityType: "SocialMediaTask",
      entityId: task.id,
      priority: "MEDIUM",
    });
    if (parsed.data.publisherId !== parsed.data.creatorId) {
      await notify({
        userId: parsed.data.publisherId,
        title: "You are assigned as publisher",
        body: `"${parsed.data.title}" will be ready for you after content is submitted.`,
        type: "SOCIAL_PUBLISHER_ASSIGNED",
        uniqueKey: `social-publisher:${task.id}:${parsed.data.publisherId}`,
        entityType: "SocialMediaTask",
        entityId: task.id,
        priority: "NORMAL",
      });
    }
    await logActivity({ userId: req.user.id, action: "SOCIAL_CREATED", entityType: "SocialMediaTask", entityId: task.id });
    return ok(res, { task: await withActivity(await loadTask(task.id)) }, 201);
  })
);

router.patch(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      title: z.string().min(2).optional(),
      idea: z.string().min(2).optional(),
      platforms: z.array(z.enum(platforms)).min(1).optional(),
      creatorId: z.string().nullable().optional(),
      publisherId: z.string().nullable().optional(),
      scheduledAt: z.string().datetime({ offset: true }).nullable().optional(),
      priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
      requireAsset: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return fail(res, "Invalid social media details.");
    const existing = await prisma.socialMediaTask.findUnique({ where: { id: req.params.id } });
    if (!existing) return fail(res, "Social media task not found.", 404);
    const data = { ...parsed.data };
    if (parsed.data.scheduledAt !== undefined) {
      data.scheduledAt = parsed.data.scheduledAt ? new Date(parsed.data.scheduledAt) : null;
    }
    await prisma.socialMediaTask.update({ where: { id: existing.id }, data });
    if (parsed.data.creatorId && parsed.data.creatorId !== existing.creatorId) {
      await notify({
        userId: parsed.data.creatorId,
        title: "You are now the content creator",
        body: `"${existing.title}" was assigned to you.`,
        type: "SOCIAL_ASSIGNED",
        uniqueKey: `social-idea:${existing.id}:${parsed.data.creatorId}:${Date.now()}`,
        entityType: "SocialMediaTask",
        entityId: existing.id,
        priority: "MEDIUM",
      });
    }
    return ok(res, { task: await withActivity(await loadTask(existing.id)) });
  })
);

router.delete(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const existing = await prisma.socialMediaTask.findUnique({ where: { id: req.params.id } });
    if (!existing) return fail(res, "Social media task not found.", 404);
    await prisma.socialMediaTask.delete({ where: { id: existing.id } });
    return ok(res, { message: "Social media task deleted." });
  })
);

router.post(
  "/:id/pause",
  asyncHandler(async (req, res) => {
    const task = await prisma.socialMediaTask.findUnique({ where: { id: req.params.id } });
    if (!task) return fail(res, "Social media task not found.", 404);
    const kind = req.body.kind === "PUBLISHING" ? "PUBLISHING" : "CREATION";
    if (kind === "CREATION" && !canDoCreation(task, req.user)) return fail(res, "Only the assigned content creator can pause this work.", 403);
    if (kind === "PUBLISHING" && !canDoPublishing(task, req.user)) return fail(res, "Only the assigned publisher can pause this work.", 403);
    await prisma.$transaction(async (tx) => {
      await stopWorkSession(tx, { taskId: task.id, userId: req.user.id, kind });
    });
    return ok(res, { task: await withActivity(await loadTask(task.id)) });
  })
);

router.post(
  "/:id/resume",
  asyncHandler(async (req, res) => {
    const task = await prisma.socialMediaTask.findUnique({ where: { id: req.params.id } });
    if (!task) return fail(res, "Social media task not found.", 404);
    const kind = req.body.kind === "PUBLISHING" ? "PUBLISHING" : "CREATION";
    if (kind === "CREATION" && !canDoCreation(task, req.user)) return fail(res, "Only the assigned content creator can resume this work.", 403);
    if (kind === "PUBLISHING" && !canDoPublishing(task, req.user)) return fail(res, "Only the assigned publisher can resume this work.", 403);
    if (kind === "CREATION" && task.status !== "CONTENT_CREATION") return fail(res, "Content creation is not active.");
    if (kind === "PUBLISHING" && task.status !== "READY_TO_PUBLISH") return fail(res, "Publishing is not active.");
    await prisma.$transaction(async (tx) => {
      await startWorkSession(tx, { taskId: task.id, userId: req.user.id, kind });
    });
    return ok(res, { task: await withActivity(await loadTask(task.id)) });
  })
);

router.post(
  "/:id/comment",
  asyncHandler(async (req, res) => {
    const message = String(req.body.message || "").trim();
    if (!message) return fail(res, "Please enter a comment.");
    const task = await prisma.socialMediaTask.findUnique({ where: { id: req.params.id } });
    if (!task) return fail(res, "Social media task not found.", 404);
    if (!canSeeSocial(task, req.user)) return fail(res, "Access denied.", 403);
    await prisma.socialMediaStage.create({
      data: { taskId: task.id, userId: req.user.id, stage: task.status, message, extra: { event: "COMMENT" } },
    });
    return ok(res, { task: await withActivity(await loadTask(task.id)) });
  })
);

router.post(
  "/:id/revision",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const message = String(req.body.message || "").trim();
    if (!message) return fail(res, "Please explain what needs to be revised.");
    const target = req.body.target === "PUBLISHER" ? "PUBLISHER" : "CREATOR";
    const task = await prisma.socialMediaTask.findUnique({ where: { id: req.params.id } });
    if (!task) return fail(res, "Social media task not found.", 404);
    const next = target === "PUBLISHER" ? "READY_TO_PUBLISH" : "CONTENT_CREATION";
    await prisma.$transaction(async (tx) => {
      await tx.socialMediaTask.update({
        where: { id: task.id },
        data: { status: next, revisionFor: target, adminNotes: message },
      });
      await addStage(tx, {
        taskId: task.id,
        userId: req.user.id,
        stage: next,
        message: `Revision requested: ${message}`,
        extra: { event: "REVISION_REQUESTED", target },
      });
    });
    const notifyUserId = target === "PUBLISHER" ? task.publisherId : task.creatorId;
    if (notifyUserId) {
      await notify({
        userId: notifyUserId,
        title: "Revision requested on social post",
        body: `${task.title}: ${message}`,
        type: "SOCIAL_REVISION",
        uniqueKey: `social-revision:${task.id}:${Date.now()}`,
        entityType: "SocialMediaTask",
        entityId: task.id,
        priority: "URGENT",
      });
    }
    return ok(res, { task: await withActivity(await loadTask(task.id)) });
  })
);

router.post(
  "/:id/start-work",
  asyncHandler(async (req, res) => {
    const task = await prisma.socialMediaTask.findUnique({ where: { id: req.params.id } });
    if (!task) return fail(res, "Social media task not found.", 404);
    if (!canDoCreation(task, req.user)) return fail(res, "Only the assigned content creator can start this work.", 403);
    if (!["IDEA_CREATED", "CONTENT_CREATION"].includes(task.status)) {
      return fail(res, "Content creation cannot start at this stage.");
    }
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.socialMediaTask.update({
        where: { id: task.id },
        data: {
          status: "CONTENT_CREATION",
          creatorStartedAt: task.creatorStartedAt || now,
          revisionFor: null,
        },
      });
      await startWorkSession(tx, { taskId: task.id, userId: req.user.id, kind: "CREATION" });
      await addStage(tx, {
        taskId: task.id,
        userId: req.user.id,
        stage: "CONTENT_CREATION",
        message: "Content creation started",
        extra: { event: "CREATION_STARTED" },
      });
    });
    await notifyAdmins({
      title: "Content creation started",
      body: `${req.user.fullName} started "${task.title}".`,
      type: "SOCIAL_STARTED",
      uniqueKey: `social-started:${task.id}`,
      entityType: "SocialMediaTask",
      entityId: task.id,
      priority: "NORMAL",
      excludeUserId: req.user.id,
    });
    return ok(res, { task: await withActivity(await loadTask(task.id)) });
  })
);

router.post(
  "/:id/submit-content",
  asyncHandler(async (req, res) => {
    const task = await prisma.socialMediaTask.findUnique({ where: { id: req.params.id } });
    if (!task) return fail(res, "Social media task not found.", 404);
    if (!canDoCreation(task, req.user)) return fail(res, "Only the assigned content creator can submit content.", 403);
    if (task.status !== "CONTENT_CREATION") return fail(res, "Submit content after starting content creation.");
    if (!isAdmin(req.user) && !isCreator(task, req.user)) {
      return fail(res, "Only the assigned content creator can submit content.", 403);
    }

    const extra = {
      driveLink: req.body.driveLink,
      driveLinks: req.body.driveLinks,
      attachments: req.body.attachments,
    };
    const driveLinks = collectDriveLinks(task, extra);
    const attachments = collectAttachments(task, extra);
    const driveError = validateDriveLinks(driveLinks);
    if (driveError) return fail(res, driveError);
    if (attachments.some((file) => !isHttpUrl(file.url))) {
      return fail(res, "Attachment links must be valid http(s) URLs.");
    }
    if (task.requireAsset && !hasContentAsset(task, extra)) {
      return fail(res, "Add a Google Drive link or content file before submitting.");
    }
    const confirmed = req.body.confirmed === true || req.body.confirmed === "true";
    if (!confirmed) return fail(res, "Please confirm that the content is ready to hand over.");

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.socialMediaTask.update({
        where: { id: task.id },
        data: {
          status: "READY_TO_PUBLISH",
          driveLink: driveLinks[0] || null,
          driveLinks,
          attachments,
          contentDescription: String(req.body.contentDescription || task.contentDescription || "").trim() || null,
          creatorMessage: String(req.body.creatorMessage || req.body.message || "").trim() || null,
          creatorSubmittedAt: now,
          submittedById: req.user.id,
          revisionFor: null,
        },
      });
      await stopWorkSession(tx, { taskId: task.id, userId: task.creatorId || req.user.id, kind: "CREATION" });
      await addStage(tx, {
        taskId: task.id,
        userId: req.user.id,
        stage: "READY_TO_PUBLISH",
        message: req.body.creatorMessage || req.body.message || "Content submitted",
        extra: { event: "CREATION_SUBMITTED", driveLinks, attachments },
      });
      if (driveLinks.length) {
        await addStage(tx, {
          taskId: task.id,
          userId: req.user.id,
          stage: "READY_TO_PUBLISH",
          message: "Drive link added",
          extra: { event: "DRIVE_LINK_ADDED", driveLinks },
        });
      }
    });
    await notifyPublisherReady(task, req.user.fullName);
    return ok(res, { task: await withActivity(await loadTask(task.id)) });
  })
);

router.post(
  "/:id/start-publish",
  asyncHandler(async (req, res) => {
    const task = await prisma.socialMediaTask.findUnique({ where: { id: req.params.id } });
    if (!task) return fail(res, "Social media task not found.", 404);
    if (task.status !== "READY_TO_PUBLISH") return fail(res, "Publishing can start when content is ready.");
    if (!canDoPublishing(task, req.user)) return fail(res, "Only the assigned publisher can start publishing.", 403);
    await prisma.$transaction(async (tx) => {
      await tx.socialMediaTask.update({
        where: { id: task.id },
        data: { publisherStartedAt: task.publisherStartedAt || new Date() },
      });
      await startWorkSession(tx, { taskId: task.id, userId: req.user.id, kind: "PUBLISHING" });
      await addStage(tx, {
        taskId: task.id,
        userId: req.user.id,
        stage: "READY_TO_PUBLISH",
        message: "Publishing started",
        extra: { event: "PUBLISHING_STARTED" },
      });
    });
    return ok(res, { task: await withActivity(await loadTask(task.id)) });
  })
);

router.post(
  "/:id/mark-published",
  asyncHandler(async (req, res) => {
    const task = await prisma.socialMediaTask.findUnique({ where: { id: req.params.id } });
    if (!task) return fail(res, "Social media task not found.", 404);
    if (task.status !== "READY_TO_PUBLISH") return fail(res, "Mark as published only after content is ready.");
    if (!canDoPublishing(task, req.user)) return fail(res, "Only the assigned publisher can mark this as published.", 403);
    if (!isAdmin(req.user) && !isPublisher(task, req.user)) {
      return fail(res, "Only the assigned publisher can mark this as published.", 403);
    }

    const incoming = req.body.publishedUrls && typeof req.body.publishedUrls === "object" ? req.body.publishedUrls : {};
    const publishedUrls = {};
    for (const [key, value] of Object.entries(incoming)) {
      if (!platforms.includes(key)) continue;
      const url = String(value || "").trim();
      if (!url) continue;
      if (!isHttpUrl(url)) return fail(res, `Published URL for ${key} must be a valid link.`);
      publishedUrls[key] = url;
    }
    if (!Object.keys(publishedUrls).length) {
      return fail(res, "Add at least one published post URL.");
    }

    const now = req.body.publishedAt ? new Date(req.body.publishedAt) : new Date();
    await prisma.$transaction(async (tx) => {
      await tx.socialMediaTask.update({
        where: { id: task.id },
        data: {
          status: "PUBLISHED",
          publishedUrls,
          publisherMessage: String(req.body.publisherMessage || req.body.message || "").trim() || null,
          publishedAt: now,
          publishedById: req.user.id,
          publisherStartedAt: task.publisherStartedAt || now,
          revisionFor: null,
        },
      });
      if (!task.publisherStartedAt) {
        await startWorkSession(tx, { taskId: task.id, userId: req.user.id, kind: "PUBLISHING" });
      }
      await stopWorkSession(tx, { taskId: task.id, userId: task.publisherId || req.user.id, kind: "PUBLISHING" });
      await addStage(tx, {
        taskId: task.id,
        userId: req.user.id,
        stage: "PUBLISHED",
        message: req.body.publisherMessage || req.body.message || "Published",
        extra: { event: "CONTENT_PUBLISHED", publishedUrls },
      });
    });
    await notifyAdmins({
      title: "Social media publishing completed",
      body: `${req.user.fullName} published "${task.title}".`,
      type: "SOCIAL_PUBLISHED",
      uniqueKey: `social-published:${task.id}`,
      entityType: "SocialMediaTask",
      entityId: task.id,
      priority: "NORMAL",
      excludeUserId: req.user.id,
    });
    return ok(res, { task: await withActivity(await loadTask(task.id)) });
  })
);

router.post(
  "/:id/advance",
  asyncHandler(async (req, res) => {
    const task = await prisma.socialMediaTask.findUnique({ where: { id: req.params.id } });
    if (!task) return fail(res, "Social media task not found.", 404);
    const next = req.body.status;
    const allowed = transitions[task.status] || [];
    if (!allowed.includes(next)) return fail(res, "That workflow step is not allowed.");

    if (next === "CONTENT_CREATION") {
      if (!canDoCreation(task, req.user)) return fail(res, "Only the assigned content creator can start this work.", 403);
      return handleStartViaAdvance(req, res, task);
    }
    if (next === "READY_TO_PUBLISH") {
      if (!canDoCreation(task, req.user)) return fail(res, "Only the assigned content creator can submit content.", 403);
      if (isPublisher(task, req.user) && !isCreator(task, req.user) && !isAdmin(req.user)) {
        return fail(res, "The publisher cannot submit content on the creator's behalf.", 403);
      }
      req.body.confirmed = true;
      return handleSubmitViaAdvance(req, res, task);
    }
    if (next === "PUBLISHED") {
      if (!canDoPublishing(task, req.user)) return fail(res, "Only the assigned publisher can mark this as published.", 403);
      if (isCreator(task, req.user) && !isPublisher(task, req.user) && !isAdmin(req.user)) {
        return fail(res, "The content creator cannot complete the publishing stage.", 403);
      }
      return handlePublishViaAdvance(req, res, task);
    }
    if (next === "ADMIN_VERIFIED" && !isAdmin(req.user)) {
      return fail(res, "Only admin can verify publishing.", 403);
    }

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.socialMediaTask.update({
        where: { id: task.id },
        data: { status: "ADMIN_VERIFIED", verifiedAt: now, verifiedById: req.user.id, adminNotes: req.body.adminNotes || req.body.message || task.adminNotes },
      });
      await addStage(tx, {
        taskId: task.id,
        userId: req.user.id,
        stage: "ADMIN_VERIFIED",
        message: req.body.message || "Admin verified",
        extra: { event: "ADMIN_VERIFIED" },
      });
    });
    for (const userId of [task.creatorId, task.publisherId].filter(Boolean)) {
      await notify({
        userId,
        title: "Social post verified",
        body: `"${task.title}" was approved by admin.`,
        type: "SOCIAL_VERIFIED",
        uniqueKey: `social-verified:${task.id}:${userId}`,
        entityType: "SocialMediaTask",
        entityId: task.id,
        priority: "NORMAL",
      });
    }
    return ok(res, { task: await withActivity(await loadTask(task.id)) });
  })
);

async function handleStartViaAdvance(req, res, task) {
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.socialMediaTask.update({
      where: { id: task.id },
      data: { status: "CONTENT_CREATION", creatorStartedAt: task.creatorStartedAt || now, revisionFor: null },
    });
    await startWorkSession(tx, { taskId: task.id, userId: req.user.id, kind: "CREATION" });
    await addStage(tx, {
      taskId: task.id,
      userId: req.user.id,
      stage: "CONTENT_CREATION",
      message: "Content creation started",
      extra: { event: "CREATION_STARTED" },
    });
  });
  return ok(res, { task: await withActivity(await loadTask(task.id)) });
}

async function handleSubmitViaAdvance(req, res, task) {
  const extra = { driveLink: req.body.driveLink, driveLinks: req.body.driveLinks, attachments: req.body.attachments };
  const driveLinks = collectDriveLinks(task, extra);
  const attachments = collectAttachments(task, extra);
  const driveError = validateDriveLinks(driveLinks);
  if (driveError) return fail(res, driveError);
  if (task.requireAsset && !hasContentAsset(task, extra)) {
    return fail(res, "Add a Google Drive link or content file before submitting.");
  }
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.socialMediaTask.update({
      where: { id: task.id },
      data: {
        status: "READY_TO_PUBLISH",
        driveLink: driveLinks[0] || task.driveLink,
        driveLinks: driveLinks.length ? driveLinks : task.driveLinks,
        attachments: attachments.length ? attachments : task.attachments,
        contentDescription: String(req.body.contentDescription || task.contentDescription || "").trim() || null,
        creatorMessage: String(req.body.creatorMessage || req.body.message || "").trim() || task.creatorMessage,
        creatorSubmittedAt: now,
        submittedById: req.user.id,
        revisionFor: null,
      },
    });
    await stopWorkSession(tx, { taskId: task.id, userId: task.creatorId || req.user.id, kind: "CREATION" });
    await addStage(tx, {
      taskId: task.id,
      userId: req.user.id,
      stage: "READY_TO_PUBLISH",
      message: req.body.creatorMessage || req.body.message || "Content submitted",
      extra: { event: "CREATION_SUBMITTED", driveLinks },
    });
  });
  await notifyPublisherReady(task, req.user.fullName);
  return ok(res, { task: await withActivity(await loadTask(task.id)) });
}

async function handlePublishViaAdvance(req, res, task) {
  const incoming = req.body.publishedUrls && typeof req.body.publishedUrls === "object" ? req.body.publishedUrls : {};
  const publishedUrls = {};
  for (const [key, value] of Object.entries(incoming)) {
    if (!platforms.includes(key)) continue;
    const url = String(value || "").trim();
    if (url && isHttpUrl(url)) publishedUrls[key] = url;
  }
  if (!Object.keys(publishedUrls).length) return fail(res, "Add at least one published post URL.");
  const now = req.body.publishedAt ? new Date(req.body.publishedAt) : new Date();
  await prisma.$transaction(async (tx) => {
    await tx.socialMediaTask.update({
      where: { id: task.id },
      data: {
        status: "PUBLISHED",
        publishedUrls,
        publisherMessage: String(req.body.publisherMessage || req.body.message || "").trim() || null,
        publishedAt: now,
        publishedById: req.user.id,
        publisherStartedAt: task.publisherStartedAt || now,
        revisionFor: null,
      },
    });
    if (!task.publisherStartedAt) {
      await startWorkSession(tx, { taskId: task.id, userId: req.user.id, kind: "PUBLISHING" });
    }
    await stopWorkSession(tx, { taskId: task.id, userId: task.publisherId || req.user.id, kind: "PUBLISHING" });
    await addStage(tx, {
      taskId: task.id,
      userId: req.user.id,
      stage: "PUBLISHED",
      message: req.body.publisherMessage || "Published",
      extra: { event: "CONTENT_PUBLISHED", publishedUrls },
    });
  });
  await notifyAdmins({
    title: "Social media publishing completed",
    body: `${req.user.fullName} published "${task.title}".`,
    type: "SOCIAL_PUBLISHED",
    uniqueKey: `social-published:${task.id}`,
    entityType: "SocialMediaTask",
    entityId: task.id,
    priority: "NORMAL",
    excludeUserId: req.user.id,
  });
  return ok(res, { task: await withActivity(await loadTask(task.id)) });
}

export default router;
