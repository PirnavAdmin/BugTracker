const fs = require("fs");
const path = require("path");
const multer = require("multer");
const mongoose = require("mongoose");
const ChatMeeting = require("../models/ChatMeeting");
const CallParticipant = require("../models/CallParticipant.model");
const Conversation = require("../models/Conversation.model");
const CallLog = require("../models/CallLog.model");
const Message = require("../models/Message.model");
const Notification = require("../models/Notification");
const QuickChatHandled = require("../models/QuickChatHandled.model");
const Project = require("../models/Project");
const ProjectTeam = require("../models/ProjectTeam");
const Team = require("../models/Team");
const TeamMember = require("../models/TeamMember");
const User = require("../models/User");
const { buildAppUrl } = require("../config/env");
const { sendChatMeetingInviteEmail } = require("../services/emailService");
const {
  createNotification,
  notifyGroupChatUpdate,
} = require("../services/notificationService");
const asyncHandler = require("../utils/asyncHandler");
const { deleteS3Object, getS3ObjectStream, uploadToS3 } = require("../utils/s3");
const { confirmStorage, releaseStorage, reserveStorage } = require("../services/storageUsageService");
const {
  buildProjectAccessQuery,
  mergeProjectTeamIds,
} = require("../utils/projectRelations");
const { resolveMeetingWindow } = require("../utils/meetingWindow");
const { formatDateTime } = require("../utils/dateTime");
const { normalizeTenantId } = require("../utils/tenant");
const { canRenameConversation } = require("../utils/chatRename");
const { normalizeWorkspaceId } = require("../utils/workspace");
const { ROLE_ADMIN, ROLE_MANAGER, ROLE_TEAM_LEAD } = require("../utils/roles");

const CHAT_ACCESS_ROLES = ["Admin", "Manager", "Team Lead", "Q/A Lead", "Developer", "Tester"];
const MAX_MESSAGE_LENGTH = 4000;
const DEFAULT_MESSAGE_LIMIT = 30;
const MAX_MESSAGE_LIMIT = 80;
const MAX_CHAT_ATTACHMENT_SIZE_MB = 25;
const MAX_CHAT_ATTACHMENT_SIZE = MAX_CHAT_ATTACHMENT_SIZE_MB * 1024 * 1024;
const chatAttachmentsRoot = path.resolve(__dirname, "..", "uploads", "chat-attachments");
const allowedAttachmentExtensions = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".gif",
  ".webp",
  ".pdf",
  ".doc",
  ".docx",
  ".xlsx",
  ".zip",
  ".txt",
]);
const allowedAttachmentMimeTypesByExtension = new Map([
  [".jpg", new Set(["image/jpeg"])],
  [".jpeg", new Set(["image/jpeg"])],
  [".png", new Set(["image/png"])],
  [".gif", new Set(["image/gif"])],
  [".webp", new Set(["image/webp"])],
  [".pdf", new Set(["application/pdf"])],
  [".doc", new Set(["application/msword"])],
  [
    ".docx",
    new Set([
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ]),
  ],
  [
    ".xlsx",
    new Set([
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ]),
  ],
  [".zip", new Set(["application/zip", "application/x-zip-compressed"])],
  [".txt", new Set(["text/plain"])],
]);
const fallbackAttachmentMimeTypes = new Set(["", "application/octet-stream"]);

fs.mkdirSync(chatAttachmentsRoot, {
  recursive: true,
});

const userSelect = "_id name email role designation avatarUrl workspaceId tenantId";
const conversationPopulation = [
  { path: "participants", select: userSelect },
  { path: "createdBy", select: userSelect },
  { path: "projectId", select: "_id name shortCode themeColor workspaceId" },
  { path: "teamId", select: "_id name workspaceId" },
];

const objectIdString = (value) => String(value?._id || value || "");
const pendingDirectStatuses = ["pending", "requested"];
const getConversationVisibilityFilter = (userId, includePendingCreator = false) => ({
  $or: [
    { type: { $ne: "direct" } },
    { type: "direct", directStatus: { $nin: pendingDirectStatuses } },
    ...(includePendingCreator
      ? [{
          type: "direct",
          directStatus: { $in: pendingDirectStatuses },
          createdBy: userId,
        }]
      : []),
  ],
});
const getConversationName = (conversation = {}) =>
  conversation.displayNameOverride ||
  conversation.name ||
  conversation.projectId?.name ||
  conversation.teamId?.name ||
  (conversation.type === "direct" ? "Direct message" : "Group chat");

const ensureChatAccess = (req, res) => {
  if (!req.user) {
    res.status(401);
    throw new Error("Unauthorized");
  }

  if (!CHAT_ACCESS_ROLES.includes(req.user.role)) {
    res.status(403);
    throw new Error("You do not have access to chat");
  }
};

const isValidObjectId = (value) => mongoose.isValidObjectId(value);

const uniqueObjectIds = (values = []) => {
  const byId = new Map();

  values.filter(Boolean).forEach((value) => {
    const id = objectIdString(value);

    if (id && isValidObjectId(id)) {
      byId.set(id, new mongoose.Types.ObjectId(id));
    }
  });

  return Array.from(byId.values());
};

const sanitizeText = (value = "", limit = MAX_MESSAGE_LENGTH) =>
  String(value)
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, limit);

const escapeRegex = (value = "") =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const sanitizeFileName = (value = "attachment") => {
  const parsedName = path.basename(String(value || "attachment"));
  const safeFileName = parsedName
    .replace(/\s+/g, "-")
    .replace(/[^a-zA-Z0-9._-]/g, "")
    .slice(0, 180);

  return safeFileName || "attachment";
};

const isAllowedAttachment = (file = {}) => {
  const extension = path.extname(file.originalname || "").toLowerCase();
  const mimeType = String(file.mimetype || "").toLowerCase();
  const allowedMimeTypes = allowedAttachmentMimeTypesByExtension.get(extension);

  return (
    allowedAttachmentExtensions.has(extension) &&
    (allowedMimeTypes?.has(mimeType) || fallbackAttachmentMimeTypes.has(mimeType))
  );
};

const chatAttachmentStorage = multer.memoryStorage();
const uploadChatAttachmentMiddleware = multer({
  storage: chatAttachmentStorage,
  limits: {
    fileSize: MAX_CHAT_ATTACHMENT_SIZE,
  },
  fileFilter: (_req, file, callback) => {
    if (!isAllowedAttachment(file)) {
      const error = new Error("Unsupported file type");
      error.statusCode = 400;
      callback(error);
      return;
    }

    callback(null, true);
  },
}).single("file");

const sanitizeAttachments = (attachments = [], tenantId = "") => {
  if (!Array.isArray(attachments)) {
    return [];
  }

  return attachments
    .slice(0, 10)
    .map((attachment) => {
      const fileName = sanitizeFileName(
        attachment?.fileName || attachment?.name || "attachment"
      );
      const fileUrl = sanitizeText(attachment?.fileUrl || attachment?.url || "", 1200);
      const fileType = sanitizeText(attachment?.fileType || attachment?.type || "", 120);
      const size = Number.isFinite(Number(attachment?.size))
        ? Math.max(0, Number(attachment.size))
        : 0;

      return {
        tenantId: normalizeTenantId(tenantId),
        name: fileName,
        fileName,
        url: fileUrl,
        fileUrl,
        type: fileType,
        fileType,
        size,
        fileSizeBytes: Number.isFinite(Number(attachment?.fileSizeBytes)) ? Math.max(0, Number(attachment.fileSizeBytes)) : size,
      };
    })
    .filter((attachment) => attachment.fileName || attachment.fileUrl);
};

const sortDirectParticipants = (participantIds = []) =>
  uniqueObjectIds(participantIds).sort((left, right) =>
    String(left).localeCompare(String(right))
  );

const serializeUser = (user) => {
  if (!user) {
    return null;
  }

  return {
    _id: user._id,
    name: user.name || "",
    email: user.email || "",
    role: user.role || "",
    designation: user.designation || "",
    avatarUrl: user.avatarUrl || "",
    workspaceId: normalizeWorkspaceId(user.workspaceId),
  };
};

const sanitizeMeetingSubject = (value = "") => sanitizeText(value, 160);
const buildMeetingUrl = ({ conversationId, meetingId }) =>
  `/chat?conversation=${encodeURIComponent(objectIdString(conversationId))}&meeting=${encodeURIComponent(objectIdString(meetingId))}`;

const buildMeetingAppUrl = ({ conversationId, meetingId }) =>
  buildAppUrl(buildMeetingUrl({ conversationId, meetingId }));
const getMeetingInviteFailureMessage = (error) => {
  const responseText = String(error?.response || error?.message || "").toLowerCase();

  if (error?.code === "EAUTH" || responseText.includes("535")) {
    return "Meeting created, but invite emails could not be sent because SMTP authentication failed. Check the configured email username and password.";
  }

  if (error?.code === "SMTP_CONFIG_REQUIRED" || responseText.includes("smtp") && responseText.includes("configured")) {
    return "Meeting created, but invite emails could not be sent because SMTP is not fully configured.";
  }

  if (["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ETIMEDOUT"].includes(error?.code)) {
    return "Meeting created, but invite emails could not be sent because the SMTP server could not be reached.";
  }

  return "Meeting created, but invite emails could not be sent right now.";
};
const canCreateMeetings = (role = "") => CHAT_ACCESS_ROLES.includes(role);
const canUseMeetingSchedulerSender = (role = "") =>
  [ROLE_ADMIN, ROLE_MANAGER, ROLE_TEAM_LEAD].includes(role);
const canManageMeeting = (meeting, user) =>
  user?.role === ROLE_ADMIN ||
  user?.role === ROLE_MANAGER ||
  objectIdString(meeting?.scheduledBy) === objectIdString(user?._id);

const serializeConversation = (conversation, { unreadCount = 0 } = {}) => {
  const item =
    typeof conversation?.toObject === "function"
      ? conversation.toObject()
      : conversation;

  if (!item) {
    return null;
  }

  return {
    ...item,
    name: item.type === "group" ? item.displayNameOverride || item.name : item.name,
    historyClearedAt: undefined,
    workspaceId: normalizeWorkspaceId(item.workspaceId),
    participants: (item.participants || []).map(serializeUser).filter(Boolean),
    createdBy: serializeUser(item.createdBy) || item.createdBy,
    unreadCount,
  };
};

const populateConversation = (target) => target.populate(conversationPopulation);

const loadConversationForUser = async (conversationId, user, options = {}) => {
  if (!isValidObjectId(conversationId)) {
    return null;
  }

  const query = Conversation.findOne({
    _id: conversationId,
    workspaceId: normalizeWorkspaceId(user.workspaceId),
    participants: user._id,
    ...getConversationVisibilityFilter(user._id, options.includePendingCreator),
  });

  return options.lean
    ? populateConversation(query).lean()
    : populateConversation(query);
};

const clearedAtFor = (conversation, userId) => {
  const state = conversation?.historyClearedAt;
  return state?.get?.(objectIdString(userId)) || state?.[objectIdString(userId)] || null;
};
const visibleHistory = (conversation, userId) => {
  const clearedAt = clearedAtFor(conversation, userId);
  return { conversationId: conversation._id, deleted: false,
    ...(clearedAt ? { createdAt: { $gt: new Date(clearedAt) } } : {}) };
};
const serializeConversationForUser = async (conversation, user, unreadCount = 0) => {
  const userId = user?._id || user;
  const result = serializeConversation(conversation, { unreadCount });
  result.canRename = canRenameConversation(conversation, user);
  result.clearedAt = clearedAtFor(conversation, userId);
  if (result.clearedAt) {
    const latest = await Message.findOne(visibleHistory(conversation, userId))
      .sort({ createdAt: -1 }).lean();
    result.lastMessage = latest ? latest.message || "Attachment" : "";
    result.lastMessageAt = latest?.createdAt || null;
  }
  return result;
};

const renameConversation = asyncHandler(async (req, res) => {
  if (!req.user) {
    res.status(401);
    throw new Error("Unauthorized");
  }
  if (!isValidObjectId(req.params.id)) {
    res.status(400);
    throw new Error("Invalid conversation id");
  }
  const conversation = await loadConversationForUser(req.params.id, req.user, { lean: true });
  if (!conversation) {
    res.status(404);
    throw new Error("Conversation not found or inaccessible");
  }
  if (!canRenameConversation(conversation, req.user)) {
    res.status(403);
    throw new Error("You do not have permission to rename this conversation");
  }
  const rawName = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const name = sanitizeText(rawName, 121);
  if (!name || rawName.length > 120 || name.length > 120) {
    res.status(400);
    throw new Error("Chat name must contain 1 to 120 characters");
  }
  // Do not update the entity name or conversation activity order.
  const updated = await Conversation.findOneAndUpdate({
    _id: conversation._id,
    workspaceId: normalizeWorkspaceId(req.user.workspaceId),
    participants: req.user._id,
  }, { $set: { displayNameOverride: name, nameUpdatedAt: new Date() } },
  { new: true, runValidators: true, timestamps: false });
  if (!updated) {
    res.status(404);
    throw new Error("Conversation not found or inaccessible");
  }
  const payload = { conversationId: objectIdString(updated._id), name: updated.displayNameOverride,
    displayNameOverride: updated.displayNameOverride, nameUpdatedAt: updated.nameUpdatedAt };
  if (conversation.type === "group") {
    await notifyGroupChatUpdate({
      conversation: {
        ...conversation,
        _id: updated._id,
        name: updated.displayNameOverride,
        displayNameOverride: updated.displayNameOverride,
      },
      actor: req.user,
      activityAction: "renamed the group",
      text: `${req.user.name || "A teammate"} renamed the group to "${name}".`,
    });
  }
  for (const participant of conversation.participants) {
    require("../socket").emitToUser(objectIdString(participant), "conversation_renamed", payload);
  }
  res.json(payload);
});

const clearConversationHistory = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);
  if (!isValidObjectId(req.params.id)) {
    res.status(400);
    throw new Error("Invalid conversation id");
  }
  const visibilityKey = `historyClearedAt.${objectIdString(req.user._id)}`;
  const conversation = await Conversation.findOneAndUpdate({
    _id: req.params.id,
    workspaceId: normalizeWorkspaceId(req.user.workspaceId),
    participants: req.user._id,
    ...getConversationVisibilityFilter(req.user._id, false),
  }, [{ $set: {
    // Database time and the latest persisted message cover equal-millisecond sends.
    // Keep the boundary monotonic when concurrent clears complete out of order.
    [visibilityKey]: { $max: ["$$NOW", "$lastMessageAt", `$${visibilityKey}`] },
  } }], { new: true, timestamps: false });
  if (!conversation) {
    res.status(404);
    throw new Error("Conversation not found or inaccessible");
  }
  const payload = { conversationId: objectIdString(conversation._id),
    clearedAt: clearedAtFor(conversation, req.user._id) };
  // Lazy import avoids the socket/controller dependency cycle.
  require("../socket").emitToUser(req.user._id, "conversation_cleared", payload);
  res.status(200).json(payload);
});

const countUnreadByConversation = async (conversationIds = [], userId) => {
  if (!conversationIds.length) {
    return new Map();
  }

  const conversations = await Conversation.find({ _id: { $in: conversationIds }, participants: userId }).lean();
  if (!conversations.length) return new Map();
  const counts = await Message.aggregate([
    {
      $match: {
        $or: conversations.map((conversation) => visibleHistory(conversation, userId)),
        conversationId: {
          $in: conversationIds,
        },
        senderId: {
          $ne: new mongoose.Types.ObjectId(objectIdString(userId)),
        },
        deleted: false,
        seenBy: {
          $not: {
            $elemMatch: {
              userId: new mongoose.Types.ObjectId(objectIdString(userId)),
            },
          },
        },
      },
    },
    {
      $group: {
        _id: "$conversationId",
        count: {
          $sum: 1,
        },
      },
    },
  ]);

  return new Map(counts.map((item) => [String(item._id), item.count]));
};

const getTeamParticipantIds = async (teamId, workspaceId) => {
  const teamIds = Array.isArray(teamId) ? teamId : [teamId];
  const memberships = await TeamMember.find({
    teamId: {
      $in: teamIds,
    },
  })
    .select("userId")
    .lean();

  const memberIds = memberships.map((membership) => membership.userId);

  if (!memberIds.length) {
    return [];
  }

  return User.find({
    _id: {
      $in: memberIds,
    },
    workspaceId: normalizeWorkspaceId(workspaceId),
  }).distinct("_id");
};

const getProjectParticipantIds = async (project, workspaceId) => {
  const projectTeams = await ProjectTeam.find({
    projectId: project._id,
  })
    .select("teamId")
    .lean();
  const teamIds = mergeProjectTeamIds(project, projectTeams);
  const teamMemberIds = teamIds.length
    ? await getTeamParticipantIds(teamIds, workspaceId)
    : [];

  return uniqueObjectIds([
    project.createdBy,
    project.manager,
    project.projectManager,
    project.teamLead,
    project.qaLead,
    ...teamMemberIds,
  ]);
};

const ensureTeamConversation = async ({ team, currentUserId }) => {
  const workspaceId = normalizeWorkspaceId(team.workspaceId);
  const participantIds = uniqueObjectIds([
    currentUserId,
    ...(await getTeamParticipantIds(team._id, workspaceId)),
    team.createdBy,
  ]);

  return Conversation.findOneAndUpdate(
    {
      workspaceId,
      channelType: "team",
      teamId: team._id,
    },
    {
      $setOnInsert: {
        type: "group",
        channelType: "team",
        teamId: team._id,
        workspaceId,
        createdBy: currentUserId,
      },
      $set: {
        participants: participantIds,
        name: team.name,
      },
    },
    {
      new: true,
      upsert: true,
      setDefaultsOnInsert: true,
    }
  );
};

const ensureProjectConversation = async ({ project, currentUserId }) => {
  const workspaceId = normalizeWorkspaceId(project.workspaceId);
  const participantIds = uniqueObjectIds([
    currentUserId,
    ...(await getProjectParticipantIds(project, workspaceId)),
  ]);

  return Conversation.findOneAndUpdate(
    {
      workspaceId,
      channelType: "project",
      projectId: project._id,
    },
    {
      $setOnInsert: {
        type: "group",
        channelType: "project",
        projectId: project._id,
        workspaceId,
        createdBy: currentUserId,
      },
      $set: {
        participants: participantIds,
        name: project.name,
      },
    },
    {
      new: true,
      upsert: true,
      setDefaultsOnInsert: true,
    }
  );
};

const ensureWorkspaceChannelsForUser = async (user) => {
  const workspaceId = normalizeWorkspaceId(user.workspaceId);
  const userId = user._id;
  const teamIds = await TeamMember.find({
    userId,
  }).distinct("teamId");
  const [teams, projects] = await Promise.all([
    Team.find({
      _id: {
        $in: teamIds,
      },
      workspaceId,
    }).lean(),
    Project.find(await buildProjectAccessQuery(user))
      .select(
        "_id name workspaceId createdBy manager projectManager teamLead qaLead attachedTeams teamIds"
      )
      .lean(),
  ]);

  await Promise.all([
    ...teams.map((team) => ensureTeamConversation({ team, currentUserId: userId })),
    ...projects.map((project) =>
      ensureProjectConversation({ project, currentUserId: userId })
    ),
  ]);
};

const hasSharedProjectTeam = async ({ currentUserId, targetUserId, workspaceId }) => {
  const projects = await Project.find({ workspaceId })
    .select("_id createdBy manager projectManager teamLead qaLead attachedTeams teamIds teams")
    .lean();
  if (!projects.length) return false;

  const projectIds = projects.map((project) => project._id);
  const projectTeams = await ProjectTeam.find({
    projectId: { $in: projectIds },
  })
    .select("projectId teamId")
    .lean();
  const projectTeamsByProject = new Map();
  projectTeams.forEach((projectTeam) => {
    const projectId = objectIdString(projectTeam.projectId);
    projectTeamsByProject.set(projectId, [
      ...(projectTeamsByProject.get(projectId) || []),
      projectTeam,
    ]);
  });
  const projectTeamIds = uniqueObjectIds(
    projects.flatMap((project) =>
      mergeProjectTeamIds(
        project,
        projectTeamsByProject.get(objectIdString(project._id)) || []
      )
    )
  );
  const workspaceTeamIds = projectTeamIds.length
    ? await Team.find({ _id: { $in: projectTeamIds }, workspaceId }).distinct("_id")
    : [];
  if (!workspaceTeamIds.length) {
    return projects.some((project) => {
      const projectRoleIds = [
        project.createdBy,
        project.manager,
        project.projectManager,
        project.teamLead,
        project.qaLead,
      ].map(objectIdString);
      return (
        projectRoleIds.includes(objectIdString(currentUserId)) &&
        projectRoleIds.includes(objectIdString(targetUserId))
      );
    });
  }

  const memberships = await TeamMember.find({
    teamId: { $in: workspaceTeamIds },
    userId: { $in: [currentUserId, targetUserId] },
  })
    .select("teamId userId")
    .lean();
  const membersByTeam = new Map();
  memberships.forEach((membership) => {
    const teamId = objectIdString(membership.teamId);
    membersByTeam.set(teamId, [
      ...(membersByTeam.get(teamId) || []),
      objectIdString(membership.userId),
    ]);
  });

  return projects.some((project) => {
    const participants = new Set([
      project.createdBy,
      project.manager,
      project.projectManager,
      project.teamLead,
      project.qaLead,
    ].map(objectIdString).filter(Boolean));
    const projectTeamIds = mergeProjectTeamIds(
      project,
      projectTeamsByProject.get(objectIdString(project._id)) || []
    );
    projectTeamIds.forEach((teamId) => {
      if (workspaceTeamIds.some((workspaceTeamId) => objectIdString(workspaceTeamId) === teamId)) {
        (membersByTeam.get(teamId) || []).forEach((userId) => participants.add(userId));
      }
    });
    return participants.has(objectIdString(currentUserId)) &&
      participants.has(objectIdString(targetUserId));
  });
};

const createDirectConversation = async ({ currentUser, targetUserId }) => {
  const workspaceId = normalizeWorkspaceId(currentUser.workspaceId);
  const targetUser = await User.findOne({
    _id: targetUserId,
    workspaceId,
  })
    .select(userSelect)
    .lean();

  if (!targetUser) {
    const error = new Error("Selected user could not be found in this workspace");
    error.statusCode = 404;
    throw error;
  }

  const participants = sortDirectParticipants([currentUser._id, targetUser._id]);
  let conversation = await Conversation.findOne({
    workspaceId,
    type: "direct",
    participants: {
      $all: participants,
      $size: 2,
    },
  });

  if (!conversation) {
    const hasSharedTeam =
      objectIdString(currentUser._id) === objectIdString(targetUser._id) ||
      await hasSharedProjectTeam({
        currentUserId: currentUser._id,
        targetUserId: targetUser._id,
        workspaceId,
      });
    try {
      conversation = await Conversation.create({
        type: "direct",
        channelType: "direct",
        participants,
        workspaceId,
        createdBy: currentUser._id,
        directStatus: hasSharedTeam ? "active" : "pending",
      });
    } catch (error) {
      if (error.code !== 11000) {
        throw error;
      }

      conversation = await Conversation.findOne({
        workspaceId,
        type: "direct",
        participants: {
          $all: participants,
          $size: 2,
        },
      });
    }
  }

  return populateConversation(Conversation.findById(conversation._id)).lean();
};

const createMessageDocument = async ({
  conversationId,
  sender,
  message,
  attachments = [],
  metadata = null,
  clientMessageId = "",
}) => {
  const sanitizedMessage = sanitizeText(message);
  const sanitizedAttachments = sanitizeAttachments(attachments, sender.tenantId);
  const sanitizedClientMessageId = sanitizeText(clientMessageId, 120);
  const sanitizedMetadata =
    metadata && typeof metadata === "object" && !Array.isArray(metadata)
      ? { ...metadata }
      : null;

  if (!sanitizedMessage && !sanitizedAttachments.length && !sanitizedMetadata) {
    const error = new Error("Message text or attachment is required");
    error.statusCode = 400;
    throw error;
  }

  const conversation = await Conversation.findOne({
    _id: conversationId,
    workspaceId: normalizeWorkspaceId(sender.workspaceId),
    participants: sender._id,
  }).select("_id participants workspaceId historyClearedAt type directStatus createdBy");

  if (!conversation) {
    const error = new Error("Conversation not found or inaccessible");
    error.statusCode = 404;
    throw error;
  }

  if (Array.isArray(sanitizedMetadata?.mentions)) {
    const participantIds = new Set(conversation.participants.map(objectIdString));
    sanitizedMetadata.mentions = [...new Set(sanitizedMetadata.mentions
      .map((mentionedId) => objectIdString(mentionedId?.userId || mentionedId))
      .filter((mentionedId) => mentionedId && mentionedId !== objectIdString(sender._id) && participantIds.has(mentionedId)))];
  }

  if (sanitizedClientMessageId) {
    const existingMessage = await Message.findOne({
      conversationId: conversation._id,
      senderId: sender._id,
      clientMessageId: sanitizedClientMessageId,
    })
      .populate("senderId", userSelect)
      .lean();

    if (existingMessage) {
      return existingMessage;
    }
  }

  const isPendingRequest =
    conversation.type === "direct" &&
    pendingDirectStatuses.includes(conversation.directStatus);
  if (
    isPendingRequest &&
    (conversation.directStatus !== "pending" ||
      objectIdString(conversation.createdBy) !== objectIdString(sender._id))
  ) {
    const error = new Error("This message request is waiting for the recipient to respond");
    error.statusCode = 403;
    throw error;
  }
  if (isPendingRequest && await Message.exists({ conversationId: conversation._id })) {
    const error = new Error("A message request can only contain one message before acceptance");
    error.statusCode = 403;
    throw error;
  }

  // Keep sends after a clear visible even when both requests share a millisecond.
  const boundaries = conversation.historyClearedAt instanceof Map
    ? [...conversation.historyClearedAt.values()] : Object.values(conversation.historyClearedAt || {});
  const createdAt = new Date(Math.max(Date.now(), ...boundaries.map((date) => new Date(date).getTime() + 1)));
  const createdMessage = await Message.create({
    createdAt,
    conversationId: conversation._id,
    senderId: sender._id,
    clientMessageId: sanitizedClientMessageId || undefined,
    message: sanitizedMessage,
    attachments: sanitizedAttachments,
    metadata: sanitizedMetadata,
    seenBy: [
      {
        userId: sender._id,
        seenAt: new Date(),
      },
    ],
  });

  const updateResult = isPendingRequest
    ? await Conversation.updateOne(
        {
          _id: conversation._id,
          directStatus: "pending",
          createdBy: sender._id,
        },
        {
          $set: {
            directStatus: "requested",
            directRequestMessageId: createdMessage._id,
            lastMessage: sanitizedMessage || "Attachment",
            lastMessageAt: createdMessage.createdAt,
          },
        }
      )
    : await Conversation.updateOne(
        { _id: conversation._id },
        {
          lastMessage: sanitizedMessage || "Attachment",
          lastMessageAt: createdMessage.createdAt,
        }
      );

  if (isPendingRequest && !(updateResult.modifiedCount || updateResult.nModified)) {
    await Message.deleteOne({ _id: createdMessage._id });
    const error = new Error("This message request has already been sent");
    error.statusCode = 409;
    throw error;
  }

  const populatedMessage = await Message.findById(createdMessage._id)
    .populate("senderId", userSelect)
    .lean();
  if (isPendingRequest) {
    const recipientId = conversation.participants.find(
      (participantId) =>
        objectIdString(participantId) !== objectIdString(sender._id)
    );
    if (recipientId) {
      require("../socket").emitToUser(recipientId, "message_request_received", {
        conversationId: objectIdString(conversation._id),
      });
    }
    return { ...populatedMessage, isMessageRequest: true };
  }
  return populatedMessage;
};

const createSystemMessageDocument = async ({ conversationId, sender, message }) =>
  createMessageDocument({
    conversationId,
    sender,
    message,
    attachments: [],
  });

const serializeChatMeeting = (meeting) => {
  const serializedMeeting =
    typeof meeting?.toObject === "function" ? meeting.toObject() : meeting;

  if (!serializedMeeting) {
    return null;
  }

  return {
    _id: serializedMeeting._id,
    conversationId: serializedMeeting.conversationId,
    workspaceId: normalizeWorkspaceId(serializedMeeting.workspaceId),
    scheduledBy: serializedMeeting.scheduledBy,
    title: serializedMeeting.title,
    description: serializedMeeting.description || "",
    meetingUrl: serializedMeeting.meetingUrl,
    startTime: serializedMeeting.startTime,
    durationMinutes: serializedMeeting.durationMinutes,
    participants: serializedMeeting.participants || [],
    isPinned: Boolean(serializedMeeting.isPinned),
    createdAt: serializedMeeting.createdAt,
    updatedAt: serializedMeeting.updatedAt,
  };
};

const isActionableQuickChatMessage = (message) => {
  const text = String(message?.message || "").trim().toLowerCase();
  const metadataType = String(message?.metadata?.type || "").trim().toLowerCase();

  if (!text && !(message?.attachments || []).length) {
    return false;
  }

  if (metadataType && metadataType !== "message") {
    return false;
  }

  return ![
    "scheduled a chat meeting",
    "updated a chat meeting",
    "cancelled a chat meeting",
    "joined the call",
    "left the call",
    "call ended",
    "missed call",
    "audio call ended",
    "video call ended",
    "ended the call",
    "started a call",
  ].some((systemText) => text.includes(systemText));
};

const serializeQuickChatItem = ({ conversation, message }) => {
  if (!conversation || !message) {
    return null;
  }

  const sender =
    typeof message.senderId === "object" && message.senderId !== null
      ? message.senderId
      : null;

  return {
    _id: objectIdString(message._id),
    messageId: objectIdString(message._id),
    conversationId: objectIdString(conversation._id || message.conversationId),
    conversation: serializeConversation(conversation),
    sender,
    lastMessage: message.message || ((message.attachments || []).length ? "Attachment" : ""),
    lastMessageAt: message.createdAt,
    createdAt: message.createdAt,
    updatedAt: message.updatedAt,
    attachments: message.attachments || [],
    unreadCount: 1,
  };
};

const getConversationMeetingParticipants = async (conversation, workspaceId) => {
  const participantIds = uniqueObjectIds(conversation?.participants || []);

  if (!participantIds.length) {
    return [];
  }

  const users = await User.find({
    _id: {
      $in: participantIds,
    },
    workspaceId: normalizeWorkspaceId(workspaceId),
  })
    .select("_id name email role workspaceId")
    .lean();
  const participantsByEmail = new Map();

  users.forEach((user) => {
    const email = String(user?.email || "").trim().toLowerCase();

    if (!email || participantsByEmail.has(email)) {
      return;
    }

    participantsByEmail.set(email, {
      userId: user._id,
      name: user.name || email,
      email,
      role: user.role || "",
    });
  });

  return Array.from(participantsByEmail.values()).sort((left, right) =>
    left.name.localeCompare(right.name)
  );
};

const getConversations = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);

  await ensureWorkspaceChannelsForUser(req.user);

  const conversations = await populateConversation(
    Conversation.find({
      workspaceId: normalizeWorkspaceId(req.user.workspaceId),
      participants: req.user._id,
      ...getConversationVisibilityFilter(req.user._id, true),
    }).sort({ lastMessageAt: -1, updatedAt: -1 })
  ).lean();
  const unreadCounts = await countUnreadByConversation(
    conversations.map((conversation) => conversation._id),
    req.user._id
  );

  res.status(200).json({
    conversations: await Promise.all(conversations.map((conversation) =>
      serializeConversationForUser(conversation, req.user,
        unreadCounts.get(String(conversation._id)) || 0))),
  });
});

const getMessageRequests = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);
  const conversations = await populateConversation(
    Conversation.find({
      workspaceId: normalizeWorkspaceId(req.user.workspaceId),
      type: "direct",
      directStatus: "requested",
      participants: req.user._id,
      createdBy: { $ne: req.user._id },
    }).sort({ updatedAt: -1 })
  ).lean();
  const messages = conversations.length
    ? await Message.find({
        _id: {
          $in: conversations
            .map((conversation) => conversation.directRequestMessageId)
            .filter(Boolean),
        },
        deleted: false,
      })
        .populate("senderId", userSelect)
        .lean()
    : [];
  const messagesById = new Map(
    messages.map((message) => [objectIdString(message._id), message])
  );

  res.status(200).json({
    requests: conversations.map((conversation) => {
      const requestMessage =
        messagesById.get(objectIdString(conversation.directRequestMessageId)) ||
        null;
      return {
        conversationId: objectIdString(conversation._id),
        sender: serializeUser(
          conversation.participants.find(
            (participant) =>
              objectIdString(participant._id) ===
              objectIdString(conversation.createdBy?._id || conversation.createdBy)
          )
        ),
        message: requestMessage
          ? {
              _id: requestMessage._id,
              senderId: serializeUser(requestMessage.senderId),
              message: requestMessage.message,
              attachments: (requestMessage.attachments || []).map((attachment) => ({
                fileName: attachment.fileName || attachment.name || "Attachment",
                fileType: attachment.fileType || attachment.type || "",
                size: attachment.size || attachment.fileSizeBytes || 0,
              })),
              createdAt: requestMessage.createdAt,
            }
          : null,
        createdAt: conversation.updatedAt,
      };
    }),
  });
});

const acceptMessageRequest = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);
  const conversation = await Conversation.findOneAndUpdate(
    {
      _id: req.params.id,
      workspaceId: normalizeWorkspaceId(req.user.workspaceId),
      type: "direct",
      directStatus: "requested",
      participants: req.user._id,
      createdBy: { $ne: req.user._id },
    },
    { $set: { directStatus: "active" } },
    { new: true }
  );
  if (!conversation) {
    res.status(404);
    throw new Error("Message request not found or already handled");
  }
  const populatedConversation = await populateConversation(
    Conversation.findById(conversation._id)
  ).lean();
  require("../socket").emitToUser(
    conversation.createdBy,
    "conversation_request_accepted",
    { conversationId: objectIdString(conversation._id) }
  );
  res.status(200).json({
    conversation: await serializeConversationForUser(populatedConversation, req.user),
  });
});

const declineMessageRequest = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);
  const conversation = await Conversation.findOneAndDelete({
    _id: req.params.id,
    workspaceId: normalizeWorkspaceId(req.user.workspaceId),
    type: "direct",
    directStatus: "requested",
    participants: req.user._id,
    createdBy: { $ne: req.user._id },
  }).select("_id createdBy");
  if (!conversation) {
    res.status(404);
    throw new Error("Message request not found or already handled");
  }
  await Message.deleteMany({ conversationId: conversation._id });
  require("../socket").emitToUser(
    conversation.createdBy,
    "conversation_request_declined",
    { conversationId: objectIdString(conversation._id) }
  );
  res.status(200).json({ declined: true });
});

const getActiveQuickChatMessages = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);

  await ensureWorkspaceChannelsForUser(req.user);

  const workspaceId = normalizeWorkspaceId(req.user.workspaceId);
  const conversations = await populateConversation(
    Conversation.find({
      workspaceId,
      participants: req.user._id,
      ...getConversationVisibilityFilter(req.user._id, false),
    }).sort({ lastMessageAt: -1, updatedAt: -1 })
  ).lean();
  const conversationsById = new Map(
    conversations.map((conversation) => [objectIdString(conversation._id), conversation])
  );
  const conversationIds = conversations.map((conversation) => conversation._id);

  if (!conversationIds.length) {
    res.status(200).json({ messages: [], count: 0 });
    return;
  }

  const handledRows = await QuickChatHandled.find({
    workspaceId,
    userId: req.user._id,
    conversationId: {
      $in: conversationIds,
    },
  })
    .select("messageId")
    .lean();
  const handledMessageIds = new Set(
    handledRows.map((row) => objectIdString(row.messageId))
  );
  const candidateMessages = await Message.find({
    $or: conversations.map((conversation) => visibleHistory(conversation, req.user._id)),
    conversationId: {
      $in: conversationIds,
    },
    senderId: {
      $ne: req.user._id,
    },
    deleted: false,
    seenBy: {
      $not: {
        $elemMatch: {
          userId: req.user._id,
        },
      },
    },
  })
    .sort({ createdAt: -1 })
    .limit(120)
    .populate("senderId", userSelect)
    .lean();
  const latestByConversation = new Map();

  candidateMessages.forEach((message) => {
    const conversationId = objectIdString(message.conversationId);

    if (
      latestByConversation.has(conversationId) ||
      handledMessageIds.has(objectIdString(message._id)) ||
      !isActionableQuickChatMessage(message)
    ) {
      return;
    }

    latestByConversation.set(conversationId, message);
  });

  const messages = Array.from(latestByConversation.entries())
    .map(([conversationId, message]) =>
      serializeQuickChatItem({
        conversation: conversationsById.get(conversationId),
        message,
      })
    )
    .filter(Boolean)
    .sort(
      (left, right) =>
        new Date(right.lastMessageAt || 0).getTime() -
        new Date(left.lastMessageAt || 0).getTime()
    )
    .slice(0, 12);

  res.status(200).json({
    messages,
    count: messages.length,
  });
});

const handleQuickChatMessage = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);

  const conversationId = req.body?.conversationId || req.params.conversationId;
  const messageId = req.body?.messageId || req.params.messageId;
  const repliedWithMessageId = req.body?.repliedWithMessageId || null;

  if (!isValidObjectId(conversationId) || !isValidObjectId(messageId)) {
    res.status(400);
    throw new Error("Invalid quick chat message");
  }

  const workspaceId = normalizeWorkspaceId(req.user.workspaceId);
  const conversation = await Conversation.findOne({
    _id: conversationId,
    workspaceId,
    participants: req.user._id,
    ...getConversationVisibilityFilter(req.user._id, false),
  })
    .select("_id workspaceId participants")
    .lean();

  if (!conversation) {
    res.status(404);
    throw new Error("Conversation not found or inaccessible");
  }

  const message = await Message.findOne({
    _id: messageId,
    conversationId: conversation._id,
    deleted: false,
  })
    .select("_id senderId conversationId message metadata attachments")
    .lean();

  if (!message || objectIdString(message.senderId) === objectIdString(req.user._id)) {
    res.status(404);
    throw new Error("Quick chat message not found");
  }

  const handled = await QuickChatHandled.findOneAndUpdate(
    {
      workspaceId,
      messageId: message._id,
      userId: req.user._id,
    },
    {
      $set: {
        workspaceId,
        conversationId: conversation._id,
        messageId: message._id,
        userId: req.user._id,
        repliedWithMessageId: isValidObjectId(repliedWithMessageId)
          ? repliedWithMessageId
          : null,
        handledAt: new Date(),
      },
    },
    {
      new: true,
      upsert: true,
      setDefaultsOnInsert: true,
    }
  ).lean();

  await Message.updateOne(
    {
      _id: message._id,
      "seenBy.userId": {
        $ne: req.user._id,
      },
    },
    {
      $push: {
        seenBy: {
          userId: req.user._id,
          seenAt: new Date(),
        },
      },
    }
  );

  try {
    const { emitToUser } = require("../socket");
    if (typeof emitToUser === "function") {
      emitToUser(req.user._id, "quick_chat:handled", {
        conversationId: objectIdString(conversation._id),
        messageId: objectIdString(message._id),
        handledAt: handled.handledAt,
      });
    }
  } catch (error) {
    console.error("[quick-chat] Unable to emit handled event", error);
  }

  res.status(200).json({
    handled: {
      _id: objectIdString(handled._id),
      conversationId: objectIdString(handled.conversationId),
      messageId: objectIdString(handled.messageId),
      userId: objectIdString(handled.userId),
      repliedWithMessageId: objectIdString(handled.repliedWithMessageId),
      handledAt: handled.handledAt,
    },
  });
});

const createConversation = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);

  const workspaceId = normalizeWorkspaceId(req.user.workspaceId);
  const type = req.body?.type === "direct" ? "direct" : "group";
  const channelType = ["team", "project", "custom"].includes(req.body?.channelType)
    ? req.body.channelType
    : type === "direct"
      ? "direct"
      : "custom";

  if (type === "direct") {
    const targetUserId = req.body?.userId || req.body?.participantId;

    if (!isValidObjectId(targetUserId)) {
      res.status(400);
      throw new Error("A valid user is required for direct chat");
    }

    const conversation = await createDirectConversation({
      currentUser: req.user,
      targetUserId,
    });

    res.status(201).json({
      conversation: await serializeConversationForUser(conversation, req.user),
    });
    return;
  }

  if (channelType === "team") {
    if (!isValidObjectId(req.body?.teamId)) {
      res.status(400);
      throw new Error("A valid team is required");
    }

    const team = await Team.findOne({
      _id: req.body.teamId,
      workspaceId,
    }).lean();

    if (!team) {
      res.status(404);
      throw new Error("Team not found");
    }

    const conversation = await ensureTeamConversation({
      team,
      currentUserId: req.user._id,
    });
    const populated = await populateConversation(
      Conversation.findById(conversation._id)
    ).lean();

    res.status(201).json({
      conversation: await serializeConversationForUser(populated, req.user),
    });
    return;
  }

  if (channelType === "project") {
    if (!isValidObjectId(req.body?.projectId)) {
      res.status(400);
      throw new Error("A valid project is required");
    }

    const project = await Project.findOne({
      _id: req.body.projectId,
      ...(await buildProjectAccessQuery(req.user)),
    }).lean();

    if (!project) {
      res.status(404);
      throw new Error("Project not found or inaccessible");
    }

    const conversation = await ensureProjectConversation({
      project,
      currentUserId: req.user._id,
    });
    const populated = await populateConversation(
      Conversation.findById(conversation._id)
    ).lean();

    res.status(201).json({
      conversation: await serializeConversationForUser(populated, req.user),
    });
    return;
  }

  const participantIds = uniqueObjectIds([
    req.user._id,
    ...(Array.isArray(req.body?.participants) ? req.body.participants : []),
  ]);

  if (participantIds.length < 2) {
    res.status(400);
    throw new Error("Group chat needs at least two participants");
  }

  const participantCount = await User.countDocuments({
    _id: {
      $in: participantIds,
    },
    workspaceId,
  });

  if (participantCount !== participantIds.length) {
    res.status(400);
    throw new Error("All participants must belong to this workspace");
  }

  const conversation = await Conversation.create({
    type: "group",
    channelType: "custom",
    name: sanitizeText(req.body?.name || "Group chat", 120),
    participants: participantIds,
    workspaceId,
    createdBy: req.user._id,
  });
  const populated = await populateConversation(
    Conversation.findById(conversation._id)
  ).lean();
  await notifyGroupChatUpdate({
    conversation: populated,
    actor: req.user,
    activityAction: "created the group",
    text: `${req.user.name || "A teammate"} created the group.`,
  });

  res.status(201).json({
    conversation: await serializeConversationForUser(populated, req.user),
  });
});

const deleteConversation = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);

  if (!isValidObjectId(req.params.id)) {
    res.status(400);
    throw new Error("Invalid conversation id");
  }

  const conversation = await Conversation.findOne({
    _id: req.params.id,
    workspaceId: normalizeWorkspaceId(req.user.workspaceId),
    participants: req.user._id,
    ...getConversationVisibilityFilter(req.user._id, false),
  }).select("_id channelType participants");

  if (!conversation) {
    res.status(404);
    throw new Error("Conversation not found or inaccessible");
  }

  if (["project", "team"].includes(conversation.channelType)) {
    res.status(400);
    throw new Error("Workspace channels are managed from projects and teams");
  }

  conversation.participants = conversation.participants.filter(
    (participantId) => objectIdString(participantId) !== objectIdString(req.user._id)
  );

  if (!conversation.participants.length) {
    await Conversation.deleteOne({ _id: conversation._id });
  } else {
    await conversation.save();
  }

  res.status(200).json({
    message: "Conversation removed",
    conversationId: objectIdString(conversation._id),
  });
});

const addConversationParticipants = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);

  if (!isValidObjectId(req.params.id)) {
    res.status(400);
    throw new Error("Invalid conversation id");
  }

  const conversation = await Conversation.findOne({
    _id: req.params.id,
    workspaceId: normalizeWorkspaceId(req.user.workspaceId),
    participants: req.user._id,
    ...getConversationVisibilityFilter(req.user._id, false),
  });

  if (!conversation) {
    res.status(404);
    throw new Error("Conversation not found or inaccessible");
  }

  if (conversation.type !== "group" || conversation.channelType !== "custom") {
    res.status(400);
    throw new Error("Participants can only be added to custom group chats");
  }

  const requestedParticipantIds = uniqueObjectIds(
    Array.isArray(req.body?.participants) ? req.body.participants : []
  );

  if (!requestedParticipantIds.length) {
    res.status(400);
    throw new Error("Select at least one participant to add");
  }

  const existingParticipantIds = new Set(
    (conversation.participants || []).map((participantId) => objectIdString(participantId))
  );
  const newParticipantIds = requestedParticipantIds.filter(
    (participantId) => !existingParticipantIds.has(objectIdString(participantId))
  );

  if (!newParticipantIds.length) {
    const populatedConversation = await populateConversation(
      Conversation.findById(conversation._id)
    ).lean();

    res.status(200).json({
      conversation: await serializeConversationForUser(populatedConversation, req.user),
    });
    return;
  }

  const workspaceId = normalizeWorkspaceId(req.user.workspaceId);
  const participantCount = await User.countDocuments({
    _id: { $in: newParticipantIds },
    workspaceId,
  });

  if (participantCount !== newParticipantIds.length) {
    res.status(400);
    throw new Error("All selected participants must belong to this workspace");
  }

  conversation.participants = uniqueObjectIds([
    ...(conversation.participants || []),
    ...newParticipantIds,
  ]);
  await conversation.save();

  const populatedConversation = await populateConversation(
    Conversation.findById(conversation._id)
  ).lean();
  await notifyGroupChatUpdate({
    conversation: populatedConversation,
    actor: req.user,
    activityAction: "updated group members",
    text: `${req.user.name || "A teammate"} added members to the group.`,
  });

  res.status(200).json({
    conversation: await serializeConversationForUser(populatedConversation, req.user),
  });
});

const removeConversationParticipant = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);

  if (!isValidObjectId(req.params.id) || !isValidObjectId(req.params.userId)) {
    res.status(400);
    throw new Error("Invalid conversation or participant id");
  }

  const conversation = await Conversation.findOne({
    _id: req.params.id,
    workspaceId: normalizeWorkspaceId(req.user.workspaceId),
    participants: req.user._id,
    ...getConversationVisibilityFilter(req.user._id, false),
  });

  if (!conversation) {
    res.status(404);
    throw new Error("Conversation not found or inaccessible");
  }

  if (conversation.type !== "group" || conversation.channelType !== "custom") {
    res.status(400);
    throw new Error("Participants can only be removed from custom group chats");
  }

  const targetUserId = objectIdString(req.params.userId);

  if (targetUserId === objectIdString(req.user._id)) {
    res.status(400);
    throw new Error("Use leave chat to remove yourself from this conversation");
  }

  const remainingParticipants = (conversation.participants || []).filter(
    (participantId) => objectIdString(participantId) !== targetUserId
  );

  if (remainingParticipants.length === (conversation.participants || []).length) {
    res.status(404);
    throw new Error("Participant is not part of this conversation");
  }

  if (!remainingParticipants.length) {
    res.status(400);
    throw new Error("A group chat must have at least one participant");
  }

  conversation.participants = remainingParticipants;
  await conversation.save();

  const populatedConversation = await populateConversation(
    Conversation.findById(conversation._id)
  ).lean();
  await notifyGroupChatUpdate({
    conversation: populatedConversation,
    actor: req.user,
    activityAction: "updated group members",
    text: `${req.user.name || "A teammate"} removed a member from the group.`,
  });

  res.status(200).json({
    conversation: await serializeConversationForUser(populatedConversation, req.user),
  });
});

const getConversationById = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);

  const conversation = await loadConversationForUser(req.params.id, req.user, {
    lean: true,
    includePendingCreator: true,
  });

  if (!conversation) {
    res.status(404);
    throw new Error("Conversation not found or inaccessible");
  }

  const unreadCounts = await countUnreadByConversation(
    [conversation._id],
    req.user._id
  );

  res.status(200).json({
    conversation: await serializeConversationForUser(conversation, req.user,
      unreadCounts.get(String(conversation._id)) || 0),
  });
});

const getMessages = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);

  if (!isValidObjectId(req.params.conversationId)) {
    res.status(400);
    throw new Error("Invalid conversation id");
  }

  const conversation = await Conversation.findOne({
    _id: req.params.conversationId,
    workspaceId: normalizeWorkspaceId(req.user.workspaceId),
    participants: req.user._id,
    ...getConversationVisibilityFilter(req.user._id, true),
  })
    .select("_id historyClearedAt")
    .lean();

  if (!conversation) {
    res.status(404);
    throw new Error("Conversation not found or inaccessible");
  }

  const limit = Math.min(
    Math.max(Number(req.query.limit) || DEFAULT_MESSAGE_LIMIT, 1),
    MAX_MESSAGE_LIMIT
  );
  const before = req.query.before;
  const query = {
    ...visibleHistory(conversation, req.user._id),
  };

  if (before) {
    const beforeDate = new Date(before);

    if (!Number.isNaN(beforeDate.getTime())) {
      query.createdAt = {
        ...query.createdAt,
        $lt: beforeDate,
      };
    }
  }

  const [descendingMessages, pinnedMessages] = await Promise.all([
    Message.find(query)
      .populate("senderId", userSelect)
      .sort({ createdAt: -1 })
      .limit(limit + 1)
      .lean(),
    before
      ? Promise.resolve([])
      : Message.find({
          ...visibleHistory(conversation, req.user._id),
          "metadata.isPinned": true,
        })
          .populate("senderId", userSelect)
          .sort({ "metadata.pinnedAt": -1, createdAt: -1 })
          .lean(),
  ]);
  const hasMore = descendingMessages.length > limit;
  const messages = descendingMessages.slice(0, limit).reverse();

  res.status(200).json({
    messages,
    pinnedMessages,
    clearedAt: clearedAtFor(conversation, req.user._id),
    pagination: {
      hasMore,
      nextCursor: hasMore ? messages[0]?.createdAt || null : null,
    },
  });
});

const getChatActivity = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);
  const userId = objectIdString(req.user._id);
  const conversations = await Conversation.find({
    workspaceId: normalizeWorkspaceId(req.user.workspaceId),
    participants: req.user._id,
    ...getConversationVisibilityFilter(req.user._id, false),
  })
    .select("_id name displayNameOverride type channelType projectId teamId historyClearedAt")
    .populate("projectId", "_id name")
    .populate("teamId", "_id name")
    .lean();

  const visibleConversationFilters = conversations.map((conversation) => {
    const clearedAt = clearedAtFor(conversation, req.user._id);
    return {
      conversationId: conversation._id,
      ...(clearedAt ? { createdAt: { $gt: new Date(clearedAt) } } : {}),
    };
  });
  const [messages, replyMessages, missedCalls, missedGroupParticipants, savedActivities] = await Promise.all([
    conversations.length
      ? Message.find({
          deleted: false,
          $and: [
            { $or: visibleConversationFilters },
            {
              $or: [
                { senderId: req.user._id, "metadata.reactions.0": { $exists: true } },
                { "metadata.mentions": userId },
              ],
            },
          ],
        })
          .populate("senderId", userSelect)
          .sort({ updatedAt: -1, createdAt: -1 })
          .limit(250)
          .lean()
      : [],
    conversations.length
      ? Message.find({
          deleted: false,
          $and: [
            { $or: visibleConversationFilters },
            { senderId: { $ne: req.user._id } },
            { "metadata.replyTo.id": { $exists: true, $ne: "" } },
          ],
        })
          .populate("senderId", userSelect)
          .sort({ createdAt: -1 })
          .limit(250)
          .lean()
      : [],
    CallLog.find({
      workspaceId: normalizeWorkspaceId(req.user.workspaceId),
      receiverId: req.user._id,
      scope: "direct",
      status: "Missed",
    })
      .populate("callerId", userSelect)
      .sort({ endTime: -1, createdAt: -1 })
      .limit(100)
      .lean(),
    CallParticipant.find({
      userId: req.user._id,
      status: "Missed",
    })
      .populate({
        path: "callId",
        match: {
          workspaceId: normalizeWorkspaceId(req.user.workspaceId),
          scope: "group",
        },
        populate: { path: "callerId", select: userSelect },
      })
      .sort({ leftAt: -1, updatedAt: -1 })
      .limit(100)
      .lean(),
    Notification.find({
      recipientId: req.user._id,
      type: { $in: ["meeting", "group"] },
    })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean(),
  ]);

  const conversationById = new Map(
    conversations.map((conversation) => [objectIdString(conversation._id), conversation])
  );
  const activities = [];
  const readAt = req.user.chatActivityReadAt
    ? new Date(req.user.chatActivityReadAt)
    : null;
  const addActivity = (activity) => {
    const createdAt = activity.createdAt ? new Date(activity.createdAt) : null;
    activities.push({
      ...activity,
      isRead: Boolean(
        readAt &&
          createdAt &&
          !Number.isNaN(createdAt.getTime()) &&
          createdAt <= readAt
      ),
    });
  };
  const reactionUserIds = [
    ...new Set(
      messages.flatMap((message) =>
        (message.metadata?.reactions || [])
          .map((reaction) => objectIdString(reaction?.userId))
          .filter((reactionUserId) =>
            reactionUserId &&
            reactionUserId !== userId &&
            isValidObjectId(reactionUserId)
          )
      )
    ),
  ];
  const replyTargetIds = [
    ...new Set(
      replyMessages
        .map((message) => objectIdString(message.metadata?.replyTo?.id))
        .filter((messageId) => messageId && isValidObjectId(messageId))
    ),
  ];
  const [reactionUsers, repliedToMessages] = await Promise.all([
    reactionUserIds.length
      ? User.find({ _id: { $in: reactionUserIds } })
          .select("_id name avatarUrl")
          .lean()
      : [],
    replyTargetIds.length
      ? Message.find({
          _id: { $in: replyTargetIds },
          senderId: req.user._id,
          deleted: false,
        })
          .select("_id conversationId")
          .lean()
      : [],
  ]);
  const reactionUserById = new Map(
    reactionUsers.map((reactionUser) => [objectIdString(reactionUser._id), reactionUser])
  );
  const repliedToMessageById = new Map(
    repliedToMessages.map((message) => [objectIdString(message._id), message])
  );

  messages.forEach((message) => {
    const conversationId = objectIdString(message.conversationId);
    const conversation = conversationById.get(conversationId);
    const senderId = objectIdString(message.senderId);
    const preview = String(message.message || "Attachment").slice(0, 180);
    const conversationName = getConversationName(conversation);

    if (senderId === userId) {
      (message.metadata?.reactions || []).forEach((reaction, index) => {
        const actorId = objectIdString(reaction?.userId);
        if (actorId === userId) return;
        const reactionUser = reactionUserById.get(actorId);
        addActivity({
          id: `${objectIdString(message._id)}-reaction-${index}`,
          type: "reaction",
          actorId,
          actorName: reactionUser?.name || reaction?.userName || "A teammate",
          actorAvatar: reactionUser?.avatarUrl || "",
          activityAction: "reacted to your message",
          emoji: reaction?.emoji || "👍",
          conversationId,
          conversationName,
          messageId: objectIdString(message._id),
          messagePreview: preview,
          createdAt: reaction?.createdAt || message.updatedAt || message.createdAt,
        });
      });
    }

    if (senderId !== userId && (message.metadata?.mentions || []).some(
      (mentionedUserId) => objectIdString(mentionedUserId?.userId || mentionedUserId) === userId
    )) {
      addActivity({
        id: `${objectIdString(message._id)}-mention-${userId}`,
        type: "mention",
        actorId: senderId,
        actorName: message.senderId?.name || "A teammate",
        actorAvatar: message.senderId?.avatarUrl || "",
        activityAction: "mentioned you",
        emoji: "",
        conversationId,
        conversationName,
        messageId: objectIdString(message._id),
        messagePreview: preview,
        createdAt: message.createdAt,
      });
    }
  });

  replyMessages.forEach((message) => {
    const messageId = objectIdString(message._id);
    const conversationId = objectIdString(message.conversationId);
    const parentId = objectIdString(message.metadata?.replyTo?.id);
    const repliedToMessage = repliedToMessageById.get(parentId);

    if (
      !repliedToMessage ||
      objectIdString(repliedToMessage.conversationId) !== conversationId
    ) {
      return;
    }

    addActivity({
      id: `${messageId}-reply-${userId}`,
      type: "reply",
      actorId: objectIdString(message.senderId),
      actorName: message.senderId?.name || "A teammate",
      actorAvatar: message.senderId?.avatarUrl || "",
      activityAction: "replied to your message",
      conversationId,
      conversationName: getConversationName(conversationById.get(conversationId)),
      messageId,
      messagePreview: String(message.message || "Attachment").slice(0, 180),
      createdAt: message.createdAt,
    });
  });

  missedCalls.forEach((call) => {
    const conversationId = objectIdString(call.conversationId);
    addActivity({
      id: `${objectIdString(call._id)}-missed-call`,
      type: "call",
      actorId: objectIdString(call.callerId),
      actorName: call.callerId?.name || "A teammate",
      actorAvatar: call.callerId?.avatarUrl || "",
      activityAction: "called you (missed)",
      conversationId,
      conversationName: getConversationName(conversationById.get(conversationId)),
      callId: objectIdString(call._id),
      messagePreview: `${call.callType === "video" ? "Video" : "Audio"} call`,
      createdAt: call.endTime || call.createdAt,
    });
  });

  missedGroupParticipants.forEach((participant) => {
    const call = participant.callId;
    if (!call || typeof call !== "object") return;
    const conversationId = objectIdString(call.conversationId);
    addActivity({
      id: `${objectIdString(call._id)}-missed-group-call`,
      type: "call",
      actorId: objectIdString(call.callerId),
      actorName: call.callerId?.name || "A teammate",
      actorAvatar: call.callerId?.avatarUrl || "",
      activityAction: "started a group call you missed",
      conversationId,
      conversationName: getConversationName(conversationById.get(conversationId)),
      callId: objectIdString(call._id),
      messagePreview: `${call.callType === "video" ? "Video" : "Audio"} group call`,
      createdAt: participant.leftAt || participant.updatedAt || participant.createdAt,
    });
  });

  const meetingIds = [
    ...new Set(
      savedActivities
        .filter(
          (notification) =>
            notification.type === "meeting" &&
            notification.onModel === "ChatMeeting" &&
            notification.relatedId
        )
        .map((notification) => objectIdString(notification.relatedId))
        .filter((meetingId) => isValidObjectId(meetingId))
    ),
  ];
  const notificationActorIds = [
    ...new Set(
      savedActivities
        .map((notification) => objectIdString(notification.actorId))
        .filter((actorId) => actorId && isValidObjectId(actorId))
    ),
  ];
  const [relatedMeetings, notificationActors] = await Promise.all([
    meetingIds.length
      ? ChatMeeting.find({
          _id: { $in: meetingIds },
          workspaceId: normalizeWorkspaceId(req.user.workspaceId),
        })
          .populate("scheduledBy", userSelect)
          .populate({
            path: "conversationId",
            select: "_id name displayNameOverride projectId teamId type",
            populate: [
              { path: "projectId", select: "_id name" },
              { path: "teamId", select: "_id name" },
            ],
          })
          .lean()
      : [],
    notificationActorIds.length
      ? User.find({ _id: { $in: notificationActorIds } })
          .select(userSelect)
          .lean()
      : [],
  ]);
  const relatedMeetingById = new Map(
    relatedMeetings.map((meeting) => [objectIdString(meeting._id), meeting])
  );
  const notificationActorById = new Map(
    notificationActors.map((actor) => [objectIdString(actor._id), actor])
  );

  savedActivities.forEach((notification) => {
    const meeting = relatedMeetingById.get(objectIdString(notification.relatedId));
    const actor =
      notificationActorById.get(objectIdString(notification.actorId)) ||
      meeting?.scheduledBy;
    const meetingConversation =
      typeof meeting?.conversationId === "object"
        ? meeting.conversationId
        : conversationById.get(objectIdString(notification.conversationId));
    const conversationId =
      objectIdString(notification.conversationId) ||
      objectIdString(meetingConversation);
    const conversation =
      conversationById.get(conversationId) || meetingConversation;
    const isMeeting = notification.type === "meeting";
    const notificationText = String(notification.text || "");
    const activityAction = isMeeting
      ? notification.activityAction ||
        (/started a meeting/i.test(notificationText)
          ? "started a meeting"
          : "scheduled a meeting")
      : notification.activityAction || "updated the group";

    addActivity({
      id: objectIdString(notification._id),
      type: isMeeting ? "meeting" : "group",
      actorId: objectIdString(actor),
      actorName: actor?.name || "A teammate",
      actorAvatar: actor?.avatarUrl || "",
      activityAction,
      conversationId,
      conversationName:
        notification.title || getConversationName(conversation),
      meetingId: isMeeting ? objectIdString(notification.relatedId) : "",
      messagePreview: isMeeting
        ? meeting?.title || notificationText
        : notificationText,
      createdAt: notification.createdAt,
    });
  });

  activities.sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt));
  res.status(200).json({ activities: activities.slice(0, 100) });
});

const markChatActivityRead = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);
  const readAt = new Date();
  const result = await User.updateOne(
    {
      _id: req.user._id,
      workspaceId: normalizeWorkspaceId(req.user.workspaceId),
    },
    { $set: { chatActivityReadAt: readAt } }
  );

  if (!result.matchedCount) {
    res.status(404);
    throw new Error("User not found");
  }

  res.status(200).json({ readAt });
});

const downloadChatAttachment = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);

  if (!isValidObjectId(req.params.conversationId) || !isValidObjectId(req.params.messageId)) {
    res.status(400);
    throw new Error("Invalid chat attachment request");
  }

  const attachmentIndex = Number(req.params.attachmentIndex);
  if (!Number.isInteger(attachmentIndex) || attachmentIndex < 0) {
    res.status(400);
    throw new Error("Invalid chat attachment index");
  }

  const conversation = await Conversation.findOne({
    _id: req.params.conversationId,
    workspaceId: normalizeWorkspaceId(req.user.workspaceId),
    participants: req.user._id,
    ...getConversationVisibilityFilter(req.user._id, true),
  })
    .select("_id historyClearedAt")
    .lean();

  if (!conversation) {
    res.status(404);
    throw new Error("Conversation not found or inaccessible");
  }

  const message = await Message.findOne({
    _id: req.params.messageId,
    ...visibleHistory(conversation, req.user._id),
  })
    .select("attachments")
    .lean();
  const attachment = message?.attachments?.[attachmentIndex];
  const storagePath = attachment?.fileUrl || attachment?.url || "";

  if (!attachment || !storagePath) {
    res.status(404);
    throw new Error("Chat attachment not found");
  }

  const fileName = sanitizeFileName(attachment.fileName || attachment.name);
  res.setHeader("Content-Type", attachment.fileType || attachment.type || "application/octet-stream");
  res.setHeader(
    "Content-Disposition",
    `${req.query.download === "1" ? "attachment" : "inline"}; filename="${encodeURIComponent(fileName)}"`
  );
  res.setHeader("Cache-Control", "private, no-store");

  const fileStream = /^https?:\/\//i.test(storagePath)
    ? await getS3ObjectStream(storagePath)
    : (() => {
        const localPath = path.resolve(chatAttachmentsRoot, path.basename(storagePath));
        if (!fs.existsSync(localPath)) {
          const error = new Error("Chat attachment not found on disk");
          error.statusCode = 404;
          throw error;
        }
        return fs.createReadStream(localPath);
      })();

  fileStream.on("error", (error) => {
    console.error("[chat] attachment stream failed", error.message);
    if (!res.headersSent) {
      res.status(500).json({ message: "Unable to read chat attachment" });
    }
  });
  fileStream.pipe(res);
});

const createMessage = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);

  if (!isValidObjectId(req.body?.conversationId)) {
    res.status(400);
    throw new Error("Invalid conversation id");
  }

  const message = await createMessageDocument({
    conversationId: req.body.conversationId,
    sender: req.user,
    message: req.body.message,
    attachments: req.body.attachments,
    metadata: req.body.metadata,
    clientMessageId: req.body.clientMessageId,
  });

  res.status(201).json({
    message,
  });
});

const toggleMessageReaction = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);
  const { messageId } = req.params;
  const { emoji } = req.body;

  if (!isValidObjectId(messageId)) {
    res.status(400);
    throw new Error("Invalid message id");
  }

  if (!emoji || typeof emoji !== "string") {
    res.status(400);
    throw new Error("Emoji is required");
  }

  const message = await Message.findById(messageId);
  if (!message || message.deleted) {
    res.status(404);
    throw new Error("Message not found or deleted");
  }

  const conversation = await Conversation.findOne({
    _id: message.conversationId,
    workspaceId: normalizeWorkspaceId(req.user.workspaceId),
    participants: req.user._id,
    ...getConversationVisibilityFilter(req.user._id, false),
  });

  if (!conversation) {
    res.status(403);
    throw new Error("Access denied");
  }

  const currentMetadata =
    message.metadata && typeof message.metadata === "object" && !Array.isArray(message.metadata)
      ? { ...message.metadata }
      : {};
  const currentReactions = Array.isArray(currentMetadata.reactions)
    ? [...currentMetadata.reactions]
    : [];

  const existingIndex = currentReactions.findIndex(
    (r) => r.emoji === emoji && String(r.userId) === String(req.user._id)
  );

  if (existingIndex >= 0) {
    currentReactions.splice(existingIndex, 1);
  } else {
    currentReactions.push({
      emoji,
      userId: req.user._id,
      userName: req.user.name || "Teammate",
    });
  }

  currentMetadata.reactions = currentReactions;
  message.metadata = currentMetadata;
  message.markModified("metadata");
  await message.save();

  const populatedMessage = await Message.findById(message._id)
    .populate("senderId", userSelect)
    .lean();
  const { emitToUser } = require("../socket");
  const reactionUpdate = {
    conversationId: objectIdString(conversation._id),
    messageId: objectIdString(message._id),
    reactions: currentReactions,
    message: populatedMessage,
  };
  (conversation.participants || []).forEach((participantId) => {
    emitToUser(participantId, "message:reaction_updated", reactionUpdate);
  });

  res.json({
    message: populatedMessage,
    reactions: currentReactions,
  });
});

const editChatMessage = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);
  const { messageId } = req.params;
  const { message: nextText } = req.body;

  if (!isValidObjectId(messageId)) {
    res.status(400);
    throw new Error("Invalid message id");
  }

  const sanitized = sanitizeText(nextText);
  if (!sanitized) {
    res.status(400);
    throw new Error("Message text cannot be empty");
  }

  const message = await Message.findById(messageId);
  if (!message || message.deleted) {
    res.status(404);
    throw new Error("Message not found or deleted");
  }
  const conversation = await Conversation.findOne({
    _id: message.conversationId,
    workspaceId: normalizeWorkspaceId(req.user.workspaceId),
    participants: req.user._id,
    ...getConversationVisibilityFilter(req.user._id, false),
  }).select("_id");
  if (!conversation) {
    res.status(404);
    throw new Error("Message not found or inaccessible");
  }

  if (String(message.senderId) !== String(req.user._id)) {
    res.status(403);
    throw new Error("You can only edit your own messages");
  }

  message.message = sanitized;
  message.edited = true;
  const meta =
    message.metadata && typeof message.metadata === "object" && !Array.isArray(message.metadata)
      ? { ...message.metadata }
      : {};
  meta.editedAt = new Date();
  message.metadata = meta;
  message.markModified("metadata");
  await message.save();

  const populatedMessage = await Message.findById(message._id)
    .populate("senderId", userSelect)
    .lean();

  res.json({
    message: populatedMessage,
  });
});

const deleteChatMessage = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);
  const { messageId } = req.params;

  if (!isValidObjectId(messageId)) {
    res.status(400);
    throw new Error("Invalid message id");
  }

  const message = await Message.findById(messageId);
  if (!message) {
    res.status(404);
    throw new Error("Message not found");
  }
  const conversation = await Conversation.findOne({
    _id: message.conversationId,
    workspaceId: normalizeWorkspaceId(req.user.workspaceId),
    participants: req.user._id,
    ...getConversationVisibilityFilter(req.user._id, false),
  }).select("_id");
  if (!conversation) {
    res.status(404);
    throw new Error("Message not found or inaccessible");
  }

  const isOwner = String(message.senderId) === String(req.user._id);
  const isAdmin = ["Admin", "PlatformAdmin"].includes(req.user.role);

  if (!isOwner && !isAdmin) {
    res.status(403);
    throw new Error("You can only delete your own messages");
  }

  message.deleted = true;
  message.message = "";
  message.attachments = [];
  const meta =
    message.metadata && typeof message.metadata === "object" && !Array.isArray(message.metadata)
      ? { ...message.metadata }
      : {};
  meta.deletedAt = new Date();
  meta.isPinned = false;
  delete meta.pinnedAt;
  delete meta.pinnedBy;
  message.metadata = meta;
  message.markModified("metadata");
  await message.save();

  res.json({
    success: true,
    messageId: String(message._id),
    conversationId: String(message.conversationId),
  });
});

const toggleMessagePinForUser = async ({ messageId, user, isPinned }) => {
  if (!user?._id) {
    throw Object.assign(new Error("Unauthorized"), { statusCode: 401 });
  }

  if (!isValidObjectId(messageId)) {
    throw Object.assign(new Error("Invalid message id"), { statusCode: 400 });
  }

  const message = await Message.findById(messageId);
  if (!message || message.deleted) {
    throw Object.assign(new Error("Message not found or deleted"), { statusCode: 404 });
  }

  const conversation = await Conversation.findOne({
    _id: message.conversationId,
    workspaceId: normalizeWorkspaceId(user.workspaceId),
    participants: user._id,
    ...getConversationVisibilityFilter(user._id, false),
  }).select("_id participants historyClearedAt");

  if (!conversation) {
    throw Object.assign(new Error("Access denied"), { statusCode: 403 });
  }

  const clearedAt = clearedAtFor(conversation, user._id);
  if (clearedAt && new Date(message.createdAt) <= new Date(clearedAt)) {
    throw Object.assign(new Error("Message not found or deleted"), { statusCode: 404 });
  }

  const currentMetadata =
    message.metadata && typeof message.metadata === "object" && !Array.isArray(message.metadata)
      ? { ...message.metadata }
      : {};
  const nextPinned = typeof isPinned === "boolean" ? isPinned : !Boolean(currentMetadata.isPinned);

  currentMetadata.isPinned = nextPinned;
  if (nextPinned) {
    currentMetadata.pinnedAt = new Date();
    currentMetadata.pinnedBy = {
      _id: user._id,
      name: user.name || "Teammate",
    };
  } else {
    delete currentMetadata.pinnedAt;
    delete currentMetadata.pinnedBy;
  }

  message.metadata = currentMetadata;
  message.markModified("metadata");
  await message.save();

  const populatedMessage = await Message.findById(message._id)
    .populate("senderId", userSelect)
    .lean();

  return {
    conversation,
    conversationId: objectIdString(message.conversationId),
    messageId: objectIdString(message._id),
    isPinned: nextPinned,
    message: populatedMessage,
  };
};

const toggleMessagePin = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);
  const { messageId } = req.params;
  const requestedPinned =
    typeof req.body?.isPinned === "boolean" ? req.body.isPinned : undefined;

  let result;
  try {
    result = await toggleMessagePinForUser({
      messageId,
      user: req.user,
      isPinned: requestedPinned,
    });
  } catch (error) {
    res.status(error?.statusCode || 400);
    throw error;
  }

  const eventPayload = {
    conversationId: result.conversationId,
    messageId: result.messageId,
    isPinned: result.isPinned,
    message: result.message,
  };

  for (const participant of result.conversation.participants || []) {
    require("../socket").emitToUser(
      objectIdString(participant),
      "message:pinned",
      eventPayload
    );
  }

  res.status(200).json(eventPayload);
});

const uploadChatAttachment = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);

  if (!req.file) {
    res.status(400);
    throw new Error("Select a file to upload");
  }

  const fileName = sanitizeFileName(req.file.originalname);

  const reservation = await reserveStorage(req.user.tenantId, req.file.size, "chatAttachmentBytes");
  let fileUrl;
  try {
    fileUrl = await uploadToS3(req.file, "chat-attachments");
    await confirmStorage(reservation);
  } catch (error) {
    if (fileUrl) {
      try { await deleteS3Object(fileUrl); } catch (cleanupError) { console.error("[storage] chat attachment cleanup failed", cleanupError); }
    }
    await releaseStorage({ ...reservation, reservation: true });
    throw error;
  }
  res.status(201).json({
    attachment: {
      name: fileName,
      fileName,
      url: fileUrl,
      fileUrl,
      type: req.file.mimetype,
      fileType: req.file.mimetype,
      size: req.file.size,
      fileSizeBytes: req.file.size,
      tenantId: req.user.tenantId,
    },
  });
});

const searchUsers = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);

  const query = sanitizeText(req.query.q || "", 80);
  const safeQuery = escapeRegex(query);

  if (query.length < 2) {
    res.status(200).json({
      users: [],
    });
    return;
  }

  const users = await User.find({
    workspaceId: normalizeWorkspaceId(req.user.workspaceId),
    _id: {
      $ne: req.user._id,
    },
    $or: [
      {
        name: {
          $regex: safeQuery,
          $options: "i",
        },
      },
      {
        email: {
          $regex: safeQuery,
          $options: "i",
        },
      },
      {
        employeeId: {
          $regex: safeQuery,
          $options: "i",
        },
      },
    ],
  })
    .select(userSelect)
    .sort({ name: 1 })
    .limit(12)
    .lean();

  res.status(200).json({
    users: users.map(serializeUser).filter(Boolean),
  });
});

const getCallLogs = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);

  const query = {
    workspaceId: normalizeWorkspaceId(req.user.workspaceId),
    participants: req.user._id,
  };

  if (req.query.conversationId && isValidObjectId(req.query.conversationId)) {
    query.conversationId = req.query.conversationId;
  }

  const calls = await CallLog.find(query)
    .populate("callerId", userSelect)
    .populate("receiverId", userSelect)
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  res.status(200).json({ calls });
});

const getMeetings = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);

  if (!isValidObjectId(req.params.conversationId)) {
    res.status(400);
    throw new Error("Invalid conversation id");
  }

  const conversation = await Conversation.findOne({
    _id: req.params.conversationId,
    workspaceId: normalizeWorkspaceId(req.user.workspaceId),
    participants: req.user._id,
    ...getConversationVisibilityFilter(req.user._id, false),
  })
    .select("_id")
    .lean();

  if (!conversation) {
    res.status(404);
    throw new Error("Conversation not found or inaccessible");
  }

  const meetings = await ChatMeeting.find({
    conversationId: conversation._id,
    workspaceId: normalizeWorkspaceId(req.user.workspaceId),
  })
    .sort({ startTime: 1, createdAt: -1 })
    .lean();

  res.status(200).json({
    meetings: meetings.map(serializeChatMeeting).filter(Boolean),
  });
});

const getAllMeetings = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);

  const workspaceId = normalizeWorkspaceId(req.user.workspaceId);
  const accessibleConversationIds = await Conversation.find({
    workspaceId,
    participants: req.user._id,
    ...getConversationVisibilityFilter(req.user._id, false),
  }).distinct("_id");
  const query = {
    workspaceId,
    conversationId: {
      $in: accessibleConversationIds,
    },
  };
  const search = sanitizeText(req.query.q || "", 120);
  const upcomingOnly = ["true", "1", "yes"].includes(
    String(req.query.upcoming || "").trim().toLowerCase()
  );
  const limit = Math.min(Math.max(Number(req.query.limit) || 0, 0), 50);

  if (search) {
    query.title = {
      $regex: escapeRegex(search),
      $options: "i",
    };
  }

  if (upcomingOnly) {
    const now = new Date();
    query.$or = [
      { startTime: null },
      {
        $expr: {
          $gte: [
            {
              $add: [
                "$startTime",
                { $multiply: [{ $ifNull: ["$durationMinutes", 0] }, 60 * 1000] },
              ],
            },
            now,
          ],
        },
      },
    ];
  }

  let meetingsQuery = ChatMeeting.find(query).sort({ startTime: 1, createdAt: -1 });

  if (limit) {
    meetingsQuery = meetingsQuery.limit(limit);
  }

  const meetings = await meetingsQuery.lean();

  res.status(200).json({
    meetings: meetings.map(serializeChatMeeting).filter(Boolean),
  });
});

const scheduleMeeting = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);

  if (!isValidObjectId(req.params.conversationId)) {
    res.status(400);
    throw new Error("Invalid conversation id");
  }

  if (!canCreateMeetings(req.user.role)) {
    res.status(403);
    throw new Error("You do not have permission to create meetings");
  }

  const title = sanitizeMeetingSubject(req.body?.title || req.body?.subject || "");
  const description = sanitizeText(req.body?.description || "", 1000);
  const meetingWindow = resolveMeetingWindow({
    startDateTime: req.body?.startDateTime,
    endDateTime: req.body?.endDateTime,
    durationMinutes: req.body?.durationMinutes,
  });

  if (!title) {
    res.status(400);
    throw new Error("Meeting title is required");
  }

  if (req.body?.startDateTime && meetingWindow.error) {
    res.status(400);
    throw new Error(meetingWindow.error);
  }

  const startDate = meetingWindow?.startDate || null;
  const durationMinutes = meetingWindow?.durationMinutes || null;

  const conversation = await Conversation.findOne({
    _id: req.params.conversationId,
    workspaceId: normalizeWorkspaceId(req.user.workspaceId),
    participants: req.user._id,
    ...getConversationVisibilityFilter(req.user._id, false),
  })
    .select("_id participants name projectId teamId workspaceId")
    .lean();

  if (!conversation) {
    res.status(404);
    throw new Error("Conversation not found or inaccessible");
  }

  const workspaceId = normalizeWorkspaceId(req.user.workspaceId);
  const mailWorkspaceId = normalizeWorkspaceId(conversation.workspaceId || workspaceId);
  const participants = await getConversationMeetingParticipants(conversation, workspaceId);

  if (!participants.length) {
    res.status(400);
    throw new Error("This chat has no eligible participants with email addresses");
  }

  const meeting = await ChatMeeting.create({
    conversationId: conversation._id,
    workspaceId,
    scheduledBy: req.user._id,
    title,
    description,
    meetingUrl: buildMeetingUrl({
      conversationId: conversation._id,
      meetingId: new mongoose.Types.ObjectId(),
    }),
    startTime: startDate,
    durationMinutes,
    participants: participants.map((participant) => ({
      userId: participant.userId,
      name: participant.name,
      email: participant.email,
      role: participant.role,
    })),
  });
  meeting.meetingUrl = buildMeetingUrl({
    conversationId: conversation._id,
    meetingId: meeting._id,
  });
  await meeting.save();

  const meetingTitle =
    conversation.name || conversation.projectId?.name || conversation.teamId?.name || "Chat";
  const message = await createMessageDocument({
    conversationId: conversation._id,
    sender: req.user,
    message: `${req.user.name || "A teammate"} scheduled a chat meeting`,
    metadata: {
      type: "meeting",
      meetingId: String(meeting._id || ""),
      title: meeting.title,
      description: meeting.description || "",
      meetingUrl: meeting.meetingUrl,
      startTime: meeting.startTime,
      durationMinutes: meeting.durationMinutes,
      scheduledBy: {
        _id: req.user._id,
        name: req.user.name || "",
        email: req.user.email || "",
      },
      participantCount: participants.length,
      conversationName: meetingTitle,
    },
  });
  const fullConversation = await loadConversationForUser(conversation._id, req.user, {
    lean: true,
  });
  require("../socket").emitConversationMessage({
    conversationId: conversation._id,
    conversation: fullConversation,
    message,
  });

  const notificationText = `Meeting "${meeting.title}" scheduled for ${formatDateTime(
    meeting.startTime
  )} IST.`;
  const meetingLink = buildMeetingUrl({
    conversationId: conversation._id,
    meetingId: meeting._id,
  });

  await Promise.all(
    participants
      .filter((participant) => String(participant.userId) !== String(req.user._id))
      .map((participant) =>
        createNotification({
          recipientId: participant.userId,
          title: meetingTitle,
          actorId: req.user._id,
          conversationId: conversation._id,
          activityAction: "scheduled a meeting",
          text: notificationText,
          type: "meeting",
          relatedId: meeting._id,
          onModel: "ChatMeeting",
          link: meetingLink,
        })
      )
  );

  let inviteWarning = "";

  try {
    const absoluteMeetingUrl = buildMeetingAppUrl({
      conversationId: conversation._id,
      meetingId: meeting._id,
    });

    await sendChatMeetingInviteEmail(
      participants.map((participant) => participant.email),
      {
        title: meeting.title,
        description: meeting.description || "",
        meetingUrl: absoluteMeetingUrl,
        startTime: meeting.startTime,
        durationMinutes: meeting.durationMinutes,
        conversationName: meetingTitle,
        scheduledByName: req.user.name || "",
        participants,
      },
      {
        workspaceId: mailWorkspaceId,
        senderUserId: canUseMeetingSchedulerSender(req.user.role) ? req.user._id : null,
      }
    );
  } catch (inviteError) {
    inviteWarning = getMeetingInviteFailureMessage(inviteError);
    console.error("[chat-meetings] Failed to send meeting invites", {
      conversationId: String(conversation._id),
      meetingId: String(meeting._id),
      code: inviteError?.code || "",
      response: inviteError?.response || "",
      error: inviteError?.message || inviteError,
    });
  }

  res.status(201).json({
    message: "Meeting scheduled successfully",
    meeting: serializeChatMeeting(meeting),
    chatMessage: message,
    warning: inviteWarning || undefined,
  });
});

const updateMeeting = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);

  if (!isValidObjectId(req.params.meetingId)) {
    res.status(400);
    throw new Error("Invalid meeting id");
  }

  const meeting = await ChatMeeting.findOne({
    _id: req.params.meetingId,
    workspaceId: normalizeWorkspaceId(req.user.workspaceId),
  });

  if (!meeting) {
    res.status(404);
    throw new Error("Meeting not found");
  }

  const conversation = await Conversation.findOne({
    _id: meeting.conversationId,
    workspaceId: normalizeWorkspaceId(req.user.workspaceId),
    participants: req.user._id,
    ...getConversationVisibilityFilter(req.user._id, false),
  })
    .select("_id name displayNameOverride type participants projectId teamId")
    .populate("projectId", "_id name")
    .populate("teamId", "_id name")
    .lean();

  if (!conversation) {
    res.status(404);
    throw new Error("Conversation not found or inaccessible");
  }

  if (!canManageMeeting(meeting, req.user)) {
    res.status(403);
    throw new Error("You do not have permission to edit this meeting");
  }

  const title = sanitizeMeetingSubject(req.body?.title || req.body?.subject || meeting.title);
  const description = sanitizeText(
    Object.prototype.hasOwnProperty.call(req.body || {}, "description")
      ? req.body.description
      : meeting.description || "",
    1000
  );
  const meetingWindow = resolveMeetingWindow({
    startDateTime: Object.prototype.hasOwnProperty.call(req.body || {}, "startDateTime")
      ? req.body.startDateTime
      : meeting.startTime,
    durationMinutes: Object.prototype.hasOwnProperty.call(req.body || {}, "durationMinutes")
      ? req.body.durationMinutes
      : meeting.durationMinutes,
  });

  if (!title) {
    res.status(400);
    throw new Error("Meeting title is required");
  }

  if (
    Object.prototype.hasOwnProperty.call(req.body || {}, "startDateTime") &&
    req.body.startDateTime &&
    meetingWindow.error
  ) {
    res.status(400);
    throw new Error(meetingWindow.error);
  }

  meeting.title = title;
  meeting.description = description;
  meeting.meetingUrl = buildMeetingUrl({
    conversationId: meeting.conversationId,
    meetingId: meeting._id,
  });
  meeting.startTime = meetingWindow?.startDate || null;
  meeting.durationMinutes = meetingWindow?.durationMinutes || null;
  await meeting.save();

  const chatMessage = await createMessageDocument({
    conversationId: meeting.conversationId,
    sender: req.user,
    message: `${req.user.name || "A teammate"} updated a chat meeting`,
    metadata: {
      type: "meeting",
      action: "updated",
      meetingId: String(meeting._id || ""),
      title: meeting.title,
      description: meeting.description || "",
      meetingUrl: meeting.meetingUrl,
      startTime: meeting.startTime,
      durationMinutes: meeting.durationMinutes,
      scheduledBy: {
        _id: req.user._id,
        name: req.user.name || "",
        email: req.user.email || "",
      },
      participantCount: (meeting.participants || []).length,
    },
  });
  const fullConversation = await loadConversationForUser(meeting.conversationId, req.user, {
    lean: true,
  });
  require("../socket").emitConversationMessage({
    conversationId: meeting.conversationId,
    conversation: fullConversation,
    message: chatMessage,
  });
  const meetingConversationName = getConversationName(conversation);
  const updateText = `Meeting "${meeting.title}" was updated.`;
  await Promise.all(
    (conversation.participants || [])
      .filter((participantId) => objectIdString(participantId) !== objectIdString(req.user._id))
      .map((participantId) =>
        createNotification({
          recipientId: participantId,
          title: meetingConversationName,
          actorId: req.user._id,
          conversationId: conversation._id,
          activityAction: "updated a meeting",
          text: updateText,
          type: "meeting",
          relatedId: meeting._id,
          onModel: "ChatMeeting",
          link: "",
        })
      )
  );

  res.status(200).json({
    message: "Meeting updated successfully",
    meeting: serializeChatMeeting(meeting),
    chatMessage,
  });
});

const deleteMeeting = asyncHandler(async (req, res) => {
  ensureChatAccess(req, res);

  if (!isValidObjectId(req.params.meetingId)) {
    res.status(400);
    throw new Error("Invalid meeting id");
  }

  const meeting = await ChatMeeting.findOne({
    _id: req.params.meetingId,
    workspaceId: normalizeWorkspaceId(req.user.workspaceId),
  });

  if (!meeting) {
    res.status(404);
    throw new Error("Meeting not found");
  }

  const conversation = await Conversation.findOne({
    _id: meeting.conversationId,
    workspaceId: normalizeWorkspaceId(req.user.workspaceId),
    participants: req.user._id,
    ...getConversationVisibilityFilter(req.user._id, false),
  })
    .select("_id name displayNameOverride type participants projectId teamId")
    .populate("projectId", "_id name")
    .populate("teamId", "_id name")
    .lean();

  if (!conversation) {
    res.status(404);
    throw new Error("Conversation not found or inaccessible");
  }

  if (!canManageMeeting(meeting, req.user)) {
    res.status(403);
    throw new Error("You do not have permission to delete this meeting");
  }

  await ChatMeeting.deleteOne({ _id: meeting._id });

  const chatMessage = await createMessageDocument({
    conversationId: meeting.conversationId,
    sender: req.user,
    message: `${req.user.name || "A teammate"} cancelled a chat meeting`,
    metadata: {
      type: "meeting",
      action: "cancelled",
      meetingId: String(meeting._id || ""),
      title: meeting.title,
      description: meeting.description || "",
      meetingUrl: meeting.meetingUrl,
      startTime: meeting.startTime,
      durationMinutes: meeting.durationMinutes,
      scheduledBy: {
        _id: req.user._id,
        name: req.user.name || "",
        email: req.user.email || "",
      },
      participantCount: (meeting.participants || []).length,
    },
  });
  const fullConversation = await loadConversationForUser(meeting.conversationId, req.user, {
    lean: true,
  });
  require("../socket").emitConversationMessage({
    conversationId: meeting.conversationId,
    conversation: fullConversation,
    message: chatMessage,
  });
  await Promise.all(
    (conversation.participants || [])
      .filter((participantId) => objectIdString(participantId) !== objectIdString(req.user._id))
      .map((participantId) =>
        createNotification({
          recipientId: participantId,
          title: getConversationName(conversation),
          actorId: req.user._id,
          conversationId: conversation._id,
          activityAction: "cancelled a meeting",
          text: `Meeting "${meeting.title}" was cancelled.`,
          type: "meeting",
          relatedId: meeting._id,
          onModel: "ChatMeeting",
          link: "",
        })
      )
  );

  res.status(200).json({
    message: "Meeting deleted successfully",
    meetingId: objectIdString(meeting._id),
    chatMessage,
  });
});

const markConversationSeen = async ({ conversationId, user }) => {
  const conversation = await Conversation.findOne({
    _id: conversationId,
    workspaceId: normalizeWorkspaceId(user.workspaceId),
    participants: user._id,
    ...getConversationVisibilityFilter(user._id, false),
  })
    .select("_id historyClearedAt")
    .lean();

  if (!conversation) {
    return {
      matched: false,
      modifiedCount: 0,
    };
  }

  const result = await Message.updateMany(
    {
      ...visibleHistory(conversation, user._id),
      senderId: {
        $ne: user._id,
      },
      seenBy: {
        $not: {
          $elemMatch: {
            userId: user._id,
          },
        },
      },
    },
    {
      $push: {
        seenBy: {
          userId: user._id,
          seenAt: new Date(),
        },
      },
    }
  );

  return {
    matched: true,
    modifiedCount: result.modifiedCount || 0,
  };
};

module.exports = {
  CHAT_ACCESS_ROLES,
  renameConversation,
  clearConversationHistory,
  addConversationParticipants,
  removeConversationParticipant,
  createConversation,
  deleteConversation,
  downloadChatAttachment,
  createMessage,
  createMessageDocument,
  createSystemMessageDocument,
  getConversationById,
  getConversations,
  getMessageRequests,
  acceptMessageRequest,
  declineMessageRequest,
  getCallLogs,
  getActiveQuickChatMessages,
  getAllMeetings,
  getMeetings,
  getMessages,
  getChatActivity,
  markChatActivityRead,
  handleQuickChatMessage,
  loadConversationForUser,
  markConversationSeen,
  deleteMeeting,
  scheduleMeeting,
  searchUsers,
  serializeConversation,
  updateMeeting,
  uploadChatAttachment,
  uploadChatAttachmentMiddleware,
  toggleMessageReaction,
  toggleMessagePin,
  toggleMessagePinForUser,
  editChatMessage,
  deleteChatMessage,
};
