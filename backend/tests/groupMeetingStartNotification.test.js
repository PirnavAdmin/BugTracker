const test = require("node:test");
const assert = require("node:assert/strict");
const Notification = require("../models/Notification");
const socket = require("../socket");
const {
  createNotification,
  notifyGroupMeetingStarted,
} = require("../services/notificationService");

test("group meeting start notifications reach other participants without notifying the starter", async () => {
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
    assert.equal(created[0].title, "Adarsh");
    assert.equal(created[0].text, "Meeting started");
    assert.equal(created[0].type, "meeting");
    assert.equal(created[0].relatedId, "meeting-1");
    assert.equal(created[0].link, "");
    assert.deepEqual(emitted.map(({ recipientId }) => recipientId).sort(), [
      "member-1",
      "member-2",
    ]);
    assert.deepEqual(emitted.map(({ event }) => event), [
      "notification_received",
      "notification_received",
    ]);
  } finally {
    Notification.create = originalCreate;
    socket.emitToUser = originalEmitToUser;
  }
});

test("createNotification skips self-notifications when recipientId matches actorId", async () => {
  const originalCreate = Notification.create;
  const originalEmitToUser = socket.emitToUser;
  let createCalled = false;
  Notification.create = async () => {
    createCalled = true;
    return {};
  };
  socket.emitToUser = () => true;

  try {
    const result = await createNotification({
      recipientId: "user-1",
      actorId: "user-1",
      text: "Meeting started",
      type: "meeting",
    });

    assert.equal(result, null);
    assert.equal(createCalled, false);
  } finally {
    Notification.create = originalCreate;
    socket.emitToUser = originalEmitToUser;
  }
});
