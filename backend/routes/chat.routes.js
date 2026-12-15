const express = require("express");
const {
  renameConversation,
  clearConversationHistory,
  addConversationParticipants,
  createConversation,
  deleteConversation,
  downloadChatAttachment,
  deleteMeeting,
  createMessage,
  getCallLogs,
  getActiveQuickChatMessages,
  getAllMeetings,
  getConversationById,
  getConversations,
  getMessageRequests,
  acceptMessageRequest,
  declineMessageRequest,
  getMeetings,
  getMessages,
  getChatActivity,
  markChatActivityRead,
  handleQuickChatMessage,
  removeConversationParticipant,
  scheduleMeeting,
  searchUsers,
  updateMeeting,
  uploadChatAttachment,
  uploadChatAttachmentMiddleware,
  toggleMessageReaction,
  toggleMessagePin,
  editChatMessage,
  deleteChatMessage,
} = require("../controllers/chat.controller");
const { protect } = require("../middleware/authMiddleware");
const {
  getChatPushPublicKey,
  saveChatPushSubscription,
  removeChatPushSubscription,
} = require("../controllers/chatPushController");

const router = express.Router();

router.get("/push/public-key", protect, getChatPushPublicKey);
router.post("/push/subscription", protect, saveChatPushSubscription);
router.delete("/push/subscription", protect, removeChatPushSubscription);
router.get("/conversations", protect, getConversations);
router.get("/message-requests", protect, getMessageRequests);
router.post("/message-requests/:id/accept", protect, acceptMessageRequest);
router.post("/message-requests/:id/decline", protect, declineMessageRequest);
router.get("/quick-chat/active", protect, getActiveQuickChatMessages);
router.get("/activity", protect, getChatActivity);
router.post("/activity/read", protect, markChatActivityRead);
router.post("/quick-chat/handle", protect, handleQuickChatMessage);
router.post("/conversations", protect, createConversation);
router.patch("/conversations/:id/name", protect, renameConversation);
router.post("/conversations/:id/participants", protect, addConversationParticipants);
router.delete("/conversations/:id/participants/:userId", protect, removeConversationParticipant);
router.post("/conversations/:id/clear-history", protect, clearConversationHistory);
router.delete("/conversations/:id", protect, deleteConversation);
router.get("/conversation/:id", protect, getConversationById);
router.get("/messages/:conversationId", protect, getMessages);
router.get("/messages/:conversationId/attachments/:messageId/:attachmentIndex", protect, downloadChatAttachment);
router.post("/messages", protect, createMessage);
router.post("/messages/:messageId/reactions", protect, toggleMessageReaction);
router.patch("/messages/:messageId/pin", protect, toggleMessagePin);
router.patch("/messages/:messageId", protect, editChatMessage);
router.delete("/messages/:messageId", protect, deleteChatMessage);
router.get("/calls", protect, getCallLogs);
router.get("/meetings", protect, getAllMeetings);
router.get("/conversations/:conversationId/meetings", protect, getMeetings);
router.post("/conversations/:conversationId/meetings", protect, scheduleMeeting);
router.patch("/meetings/:meetingId", protect, updateMeeting);
router.delete("/meetings/:meetingId", protect, deleteMeeting);
router.post("/attachments", protect, uploadChatAttachmentMiddleware, uploadChatAttachment);
router.get("/users/search", protect, searchUsers);

module.exports = router;
