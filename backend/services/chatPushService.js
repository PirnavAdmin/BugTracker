const webPush = require("web-push");
const ChatPushSubscription = require("../models/ChatPushSubscription");
const { normalizeWorkspaceId } = require("../utils/workspace");

let configured = false;

const configureWebPush = () => {
  const publicKey = String(process.env.VAPID_PUBLIC_KEY || "").trim();
  const privateKey = String(process.env.VAPID_PRIVATE_KEY || "").trim();

  if (!publicKey || !privateKey) {
    return false;
  }

  if (!configured) {
    webPush.setVapidDetails(
      process.env.VAPID_SUBJECT || "mailto:support@pluxcode.com",
      publicKey,
      privateKey
    );
    configured = true;
  }

  return true;
};

const getVapidPublicKey = () =>
  configureWebPush() ? String(process.env.VAPID_PUBLIC_KEY).trim() : "";

const sendChatPushNotifications = async ({
  workspaceId,
  recipientIds = [],
  senderId = "",
  senderName = "New message",
  conversationId = "",
  conversationName = "Chat",
  messagePreview = "Sent a message",
  isOnline = () => false,
}) => {
  if (!configureWebPush() || !workspaceId || !recipientIds.length) {
    return;
  }

  const normalizedWorkspaceId = normalizeWorkspaceId(workspaceId);
  const recipients = [...new Set(recipientIds.map(String))].filter(
    (userId) => userId && userId !== String(senderId) && !isOnline(userId)
  );

  if (!recipients.length) {
    return;
  }

  const subscriptions = await ChatPushSubscription.find({
    workspaceId: normalizedWorkspaceId,
    userId: { $in: recipients },
  }).lean();

  await Promise.all(
    subscriptions.map(async (subscription) => {
      try {
        await webPush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: subscription.keys,
            expirationTime: subscription.expirationTime,
          },
          JSON.stringify({
            title: `${senderName} · ${conversationName}`,
            body: String(messagePreview || "Sent a message").slice(0, 180),
            icon: "/icons/icon-192x192.png",
            badge: "/icons/icon-192x192.png",
            tag: `chat-${conversationId}`,
            data: { url: `/chat?conversation=${encodeURIComponent(conversationId)}` },
          }),
          { TTL: 60, urgency: "high" }
        );
      } catch (error) {
        if (error?.statusCode === 404 || error?.statusCode === 410) {
          await ChatPushSubscription.deleteOne({ _id: subscription._id });
          return;
        }

        console.warn("[chat-push] Notification delivery failed:", error?.message || error);
      }
    })
  );
};

module.exports = { getVapidPublicKey, sendChatPushNotifications };
