const { hasAdminAccess } = require("./roles");
const { normalizeTenantId } = require("./tenant");

const id = (value) => String(value?._id || value || "");

// Linked-channel creators are assigned during channel discovery, not ownership.
// Only custom chat creators receive the additional creator permission.
const canRenameConversation = (conversation, user) => {
  const tenantId = normalizeTenantId(user?.tenantId);
  if (!tenantId || !user?.workspaceId || conversation?.type !== "group" ||
      conversation.workspaceId !== user.workspaceId ||
      !["custom", "team", "project"].includes(conversation.channelType)) return false;
  const participants = conversation.participants || [];
  if (!participants.some((participant) => id(participant) === id(user)) ||
      !participants.every((participant) => participant.workspaceId === user.workspaceId &&
        normalizeTenantId(participant.tenantId) === tenantId)) return false;
  return hasAdminAccess(user.role) ||
    (conversation.channelType === "custom" && id(conversation.createdBy) === id(user));
};

module.exports = { canRenameConversation };
