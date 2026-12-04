const { normalizeTenantId } = require("./tenant");

const id = (value) => String(value?._id || value || "");

// Shared chat display names are editable by every authenticated member,
// independently of roles or ownership of a linked project/team.
const canRenameConversation = (conversation, user) => {
  const tenantId = normalizeTenantId(user?.tenantId);
  if (!user?._id || !tenantId || !user?.workspaceId || conversation?.type !== "group" ||
      conversation.workspaceId !== user.workspaceId ||
      !["custom", "team", "project"].includes(conversation.channelType)) return false;
  const participants = conversation.participants || [];
  if (!participants.some((participant) => id(participant) === id(user)) ||
      !participants.every((participant) => participant.workspaceId === user.workspaceId &&
        normalizeTenantId(participant.tenantId) === tenantId)) return false;
  return true;
};

module.exports = { canRenameConversation };
