const test = require("node:test");
const assert = require("node:assert/strict");
const Notification = require("../models/Notification");
const socket = require("../socket");
const { notifyGroupMeetingStarted } = require("../services/notificationService");

test("group meeting start notifications show the group and starter without a meeting link", async () => {
  const originalCreate = Notification.create;
  const originalEmitToUser = socket.emitToUser;
  const created = [];
  const emitted = [];
  Notification.create = async (attributes) => {
    const notification = { _id: `notification-${created.length}`, ...attributes };
    created.push(notification);
    return notification;
  };
  socket.emitToUser = (recipientId, event, notification) => {
    emitted.push({ recipientId, event, notification });
    return true;
  };

  try {
    const notifications = await notifyGroupMeetingStarted({
      conversation: {
        name: "Bug Tracking System",
        participants: [{ _id: "host" }, { _id: "member-1" }, { _id: "member-2" }],
      },
      actor: { _id: "host", name: "Adarsh" },
      meetingId: "meeting-1",
    });

    assert.equal(notifications.length, 2);
    assert.deepEqual(created.map(({ recipientId }) => recipientId).sort(), [
      "member-1",
      "member-2",
    ]);
    assert.equal(created[0].title, "Bug Tracking System");
    assert.equal(created[0].text, "Adarsh started a meeting.");
    assert.equal(created[0].type, "meeting");
    assert.equal(created[0].relatedId, "meeting-1");
    assert.equal(created[0].link, "");
    assert.deepEqual(emitted.map(({ event }) => event), [
      "notification_received",
      "notification_received",
    ]);
  } finally {
    Notification.create = originalCreate;
    socket.emitToUser = originalEmitToUser;
  }
});
