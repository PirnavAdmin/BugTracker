const mongoose = require("mongoose");

const { Schema, model, models } = mongoose;

const socialAuthTicketSchema = new Schema(
  {
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    versionKey: false,
  }
);

socialAuthTicketSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = models.SocialAuthTicket || model("SocialAuthTicket", socialAuthTicketSchema);
