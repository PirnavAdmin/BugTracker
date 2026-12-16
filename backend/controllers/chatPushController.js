const asyncHandler = require("../utils/asyncHandler");
const ChatPushSubscription = require("../models/ChatPushSubscription");
const { normalizeWorkspaceId } = require("../utils/workspace");
const { getVapidPublicKey } = require("../services/chatPushService");

const getChatPushPublicKey = asyncHandler(async (_req, res) => {
  const publicKey = getVapidPublicKey();

  if (!publicKey) {
    res.status(503);
    throw new Error("Push notifications are not configured on this server.");
  }

  res.status(200).json({ publicKey });
});

const saveChatPushSubscription = asyncHandler(async (req, res) => {
  const subscription = req.body?.subscription;
  const endpoint = String(subscription?.endpoint || "").trim();
  const p256dh = String(subscription?.keys?.p256dh || "").trim();
  const auth = String(subscription?.keys?.auth || "").trim();

  if (!endpoint || !p256dh || !auth) {
    res.status(400);
    throw new Error("A valid push subscription is required.");
  }

  let endpointUrl;
  try {
    endpointUrl = new URL(endpoint);
  } catch {
    res.status(400);
    throw new Error("Invalid push endpoint.");
  }

  if (endpointUrl.protocol !== "https:") {
    res.status(400);
    throw new Error("Push endpoints must use HTTPS.");
  }

  const endpointHost = endpointUrl.hostname.toLowerCase();
  const knownPushService =
    endpointHost === "fcm.googleapis.com" ||
    endpointHost.endsWith(".push.services.mozilla.com") ||
    endpointHost.endsWith(".notify.windows.com") ||
    endpointHost.endsWith(".push.apple.com");
  if (!knownPushService) {
    res.status(400);
    throw new Error("Unsupported push service endpoint.");
  }

  await ChatPushSubscription.findOneAndUpdate(
    { endpoint },
    {
      $set: {
        userId: req.user._id,
        workspaceId: normalizeWorkspaceId(req.user.workspaceId),
        endpoint,
        keys: { p256dh, auth },
        expirationTime: Number.isFinite(subscription.expirationTime)
          ? subscription.expirationTime
          : null,
      },
    },
    { upsert: true, new: true, runValidators: true }
  );

  res.status(200).json({ message: "Chat push notifications enabled." });
});

const removeChatPushSubscription = asyncHandler(async (req, res) => {
  const endpoint = String(req.body?.endpoint || "").trim();

  if (endpoint) {
    await ChatPushSubscription.deleteOne({
      userId: req.user._id,
      workspaceId: normalizeWorkspaceId(req.user.workspaceId),
      endpoint,
    });
  }

  res.status(200).json({ message: "Chat push subscription removed." });
});

module.exports = {
  getChatPushPublicKey,
  saveChatPushSubscription,
  removeChatPushSubscription,
};
