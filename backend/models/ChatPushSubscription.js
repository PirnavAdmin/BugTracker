const mongoose = require("mongoose");

const { Schema, model, models } = mongoose;

const chatPushSubscriptionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    workspaceId: { type: String, required: true, index: true },
    endpoint: { type: String, required: true, unique: true },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
    expirationTime: { type: Number, default: null },
  },
  { timestamps: true, versionKey: false }
);

chatPushSubscriptionSchema.index({ userId: 1, workspaceId: 1 });

module.exports = models.ChatPushSubscription || model("ChatPushSubscription", chatPushSubscriptionSchema);
