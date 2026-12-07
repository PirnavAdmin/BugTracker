const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("Chat Activity feed", async (t) => {
  const ids = {
    user: "507f1f77bcf86cd799439011",
    actor: "507f1f77bcf86cd799439012",
    conversation: "507f1f77bcf86cd799439013",
    ownedMessage: "507f1f77bcf86cd799439014",
    mentionMessage: "507f1f77bcf86cd799439015",
    replyMessage: "507f1f77bcf86cd799439016",
    call: "507f1f77bcf86cd799439017",
    meeting: "507f1f77bcf86cd799439018",
    meetingNotification: "507f1f77bcf86cd799439019",
    groupNotification: "507f1f77bcf86cd799439020",
    groupCall: "507f1f77bcf86cd799439021",
  };
  const createdAt = new Date("2026-04-04T12:00:00.000Z");
  const conversation = {
    _id: ids.conversation,
    name: "Activity Group",
    type: "group",
    participants: [ids.user, ids.actor],
  };
  const actor = {
    _id: ids.actor,
    name: "Alex Teammate",
    avatarUrl: "/avatars/alex.png",
  };
  const ownedMessage = {
    _id: ids.ownedMessage,
    conversationId: ids.conversation,
    senderId: { _id: ids.user, name: "Current User" },
    message: "Please review this change",
    metadata: {
      reactions: [{
        emoji: "👍",
        userId: ids.actor,
        userName: actor.name,
        createdAt,
      }],
    },
    createdAt,
  };
  const mentionMessage = {
    _id: ids.mentionMessage,
    conversationId: ids.conversation,
    senderId: actor,
    message: "Hey, take a look at this",
    metadata: { mentions: [ids.user] },
    createdAt,
  };
  const replyMessage = {
    _id: ids.replyMessage,
    conversationId: ids.conversation,
    senderId: actor,
    message: "I reviewed the change",
    metadata: { replyTo: { id: ids.ownedMessage } },
    createdAt,
  };
  const notifications = [
    {
      _id: ids.meetingNotification,
      type: "meeting",
      onModel: "ChatMeeting",
      relatedId: ids.meeting,
      actorId: ids.actor,
      conversationId: ids.conversation,
      title: "Activity Group",
      text: "Alex Teammate scheduled a meeting.",
      activityAction: "scheduled a meeting",
      createdAt,
    },
    {
      _id: ids.groupNotification,
      type: "group",
      actorId: ids.actor,
      conversationId: ids.conversation,
      title: "Activity Group",
      text: "Alex Teammate updated the group.",
      activityAction: "updated group members",
      createdAt: new Date(createdAt.getTime() - 60_000),
    },
  ];

  const query = (value) => ({
    select() { return this; },
    populate() { return this; },
    sort() { return this; },
    limit() { return this; },
    lean: async () => value,
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
  });
  const Message = {
    find: (filter) => {
      if (filter.senderId === ids.user) return query([ownedMessage]);
      if (JSON.stringify(filter).includes("replyTo")) return query([replyMessage]);
      return query([ownedMessage, mentionMessage]);
    },
  };
  const User = {
    find: () => query([actor]),
  };
  const dependencies = {
    "../models/ChatMeeting": {
      find: () => query([{
        _id: ids.meeting,
        title: "Weekly sync",
        scheduledBy: actor,
        conversationId: conversation,
      }]),
    },
    "../models/Conversation.model": {
      find: () => query([conversation]),
    },
    "../models/CallLog.model": {
      find: () => query([{
        _id: ids.call,
        conversationId: ids.conversation,
        callerId: actor,
        callType: "video",
        endTime: createdAt,
      }]),
    },
    "../models/CallParticipant.model": {
      find: () => query([{
        callId: {
          _id: ids.groupCall,
          conversationId: ids.conversation,
          callerId: actor,
          callType: "audio",
        },
        leftAt: createdAt,
      }]),
    },
    "../models/Message.model": Message,
    "../models/Notification": {
      find: () => query(notifications),
    },
    "../models/QuickChatHandled.model": {},
    "../models/Project": {},
    "../models/ProjectTeam": {},
    "../models/Team": {},
    "../models/TeamMember": {},
    "../models/User": User,
    "../services/notificationService": {
      createNotification: async () => null,
      notifyGroupChatUpdate: async () => [],
    },
    "../utils/asyncHandler": (handler) => (req, res, next) =>
      Promise.resolve(handler(req, res, next)).catch(next),
  };
  const module = { exports: {} };
  const controllerPath = path.resolve(__dirname, "../controllers/chat.controller.js");
  const controllerCode = fs.readFileSync(controllerPath, "utf8");

  vm.runInNewContext(controllerCode, {
    module,
    exports: module.exports,
    __dirname: path.dirname(controllerPath),
    __filename: controllerPath,
    require: (name) => {
      if (name in dependencies) return dependencies[name];
      return require(name);
    },
    console,
    process,
    Buffer,
    setTimeout,
    clearTimeout,
  });

  const { getChatActivity } = module.exports;
  const req = {
    user: {
      _id: ids.user,
      role: "Developer",
      workspaceId: "activity-test",
      chatActivityReadAt: new Date(createdAt.getTime() - 120_000),
    },
  };
  let response;
  const res = {
    status() { return this; },
    json(data) { response = data; },
  };

  await t.test("aggregates user activity and marks unread items", async () => {
    await getChatActivity(req, res);
    const activities = response.activities;
    const activityTypes = Array.from(activities, (activity) => activity.type);
    for (const type of ["group", "meeting", "mention", "reaction", "reply"]) {
      assert.ok(activityTypes.includes(type));
    }
    assert.equal(activityTypes.filter((type) => type === "call").length, 2);
    assert.ok(activities.every((activity) => !activity.isRead));
    assert.ok(activities.every((activity) => activity.conversationName === "Activity Group"));
    assert.ok(activities.every((activity) => activity.actorName === actor.name));
    assert.ok(activities.every((activity) => activity.actorAvatar === actor.avatarUrl));
    assert.equal(
      activities.find((activity) => activity.type === "reaction").emoji,
      "👍"
    );
    assert.equal(
      activities.find((activity) => activity.type === "call").messagePreview,
      "Video call"
    );
    assert.equal(
      activities.find((activity) => activity.activityAction === "started a group call you missed")
        .messagePreview,
      "Audio group call"
    );
    assert.equal(
      activities.find((activity) => activity.type === "meeting").messagePreview,
      "Weekly sync"
    );
  });

  await t.test("respects the activity read timestamp", async () => {
    req.user.chatActivityReadAt = new Date(createdAt.getTime() + 1);
    await getChatActivity(req, res);
    assert.ok(response.activities.every((activity) => activity.isRead));
  });
});
