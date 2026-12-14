const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { createRequire } = require("node:module");

test("Teams Chat Enhancements", async (t) => {
  const ids = {
    conversation: "507f1f77bcf86cd799439011",
    user1: "507f1f77bcf86cd799439012",
    user2: "507f1f77bcf86cd799439013",
  };

  const user1 = {
    _id: ids.user1,
    name: "User One",
    email: "user1@teams.local",
    role: "Developer",
    workspaceId: "test-teams-ws",
  };

  const user2 = {
    _id: ids.user2,
    name: "User Two",
    email: "user2@teams.local",
    role: "Developer",
    workspaceId: "test-teams-ws",
  };

  const reactionEvents = [];
  const createdDirectStatuses = [];
  let projectRecords = [];
  let projectTeamRecords = [];
  let teamMemberRecords = [];
  const projectTeamId = "507f1f77bcf86cd799439098";
  const conversation = {
    _id: ids.conversation,
    workspaceId: "test-teams-ws",
    type: "direct",
    participants: [ids.user1, ids.user2],
    historyClearedAt: {},
  };

  let messages = [];

  const Message = {
    create: async (data) => {
      const msg = {
        _id: `507f1f77bcf86cd7994390${14 + messages.length}`,
        metadata: null,
        edited: false,
        deleted: false,
        ...data,
        createdAt: data.createdAt || new Date(),
        markModified() {},
        save: async function () {
          return this;
        },
      };
      messages.push(msg);
      return msg;
    },
    findById: (id) => {
      const found = messages.find((m) => String(m._id) === String(id));
      if (!found) {
        return {
          populate: () => ({ lean: async () => null }),
          then: (resolve) => resolve(null),
        };
      }
      return {
        ...found,
        markModified() {},
        save: async function () {
          return this;
        },
        populate: () => ({
          lean: async () => found,
        }),
        then: (resolve) => resolve(found),
      };
    },
    findOne: () => ({
      populate: () => ({
        lean: async () => null,
      }),
      then: (resolve) => resolve(null),
    }),
    exists: async ({ conversationId }) =>
      messages.some(
        (message) => String(message.conversationId) === String(conversationId)
      ),
    deleteOne: async ({ _id }) => {
      messages = messages.filter((message) => String(message._id) !== String(_id));
      return { deletedCount: 1 };
    },
    deleteMany: async ({ conversationId }) => {
      const previousLength = messages.length;
      messages = messages.filter(
        (message) => String(message.conversationId) !== String(conversationId)
      );
      return { deletedCount: previousLength - messages.length };
    },
  };

  const query = (val) => ({
    select: () => query(val),
    populate: () => query(val),
    lean: async () => val,
    then: (resolve) => resolve(val),
  });

  const Conversation = {
    findOne: (filter) =>
      query(filter?.participants?.$all ? null : conversation),
    findById: () => query(conversation),
    findOneAndDelete: () => query(conversation),
    findOneAndUpdate: async (_filter, update) => {
      Object.assign(conversation, update.$set || update);
      return conversation;
    },
    updateOne: async (_filter, update) => {
      Object.assign(conversation, update.$set || update);
      return { modifiedCount: 1 };
    },
    create: async (data) => {
      Object.assign(conversation, data);
      createdDirectStatuses.push(data.directStatus);
      return conversation;
    },
    deleteOne: async () => ({ deletedCount: 1 }),
  };

  const dependencies = {
    express: require("express"),
    mongoose: require("mongoose"),
    multer: require("multer"),
    "../models/Conversation.model": Conversation,
    "../models/Message.model": Message,
    "../models/ChatMeeting": {},
    "../models/CallLog.model": {},
    "../models/QuickChatHandled.model": {},
    "../models/User": {
      findOne: () => query(user2),
    },
    "../models/Project": {
      find: () => query(projectRecords),
    },
    "../models/ProjectTeam": {
      find: () => query(projectTeamRecords),
    },
    "../models/TeamMember": {
      find: () => query(teamMemberRecords),
    },
    "../models/Team": {
      find: () => ({
        distinct: async () => [projectTeamId],
      }),
    },
    "../socket": {
      emitToUser: (recipientId, eventName, payload) => {
        reactionEvents.push({ recipientId: String(recipientId), eventName, payload });
      },
    },
    "../utils/asyncHandler": (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next),
    "../utils/workspace": { normalizeWorkspaceId: (id) => id || "test-teams-ws" },
    "../services/storage": {
      uploadBuffer: async () => ({}),
      getStream: async () => ({}),
    },
  };

  const module = { exports: {} };
  const controllerPath = require.resolve("../controllers/chat.controller");
  const controllerCode = fs.readFileSync(controllerPath, "utf8");

  const path = require("node:path");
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

  const {
    createMessageDocument,
    createConversation,
    toggleMessageReaction,
    acceptMessageRequest,
    declineMessageRequest,
    editChatMessage,
    deleteChatMessage,
  } = module.exports;

  await t.test("creates message with quoted reply metadata", async () => {
    const parentMsg = await createMessageDocument({
      conversationId: conversation._id,
      sender: user1,
      message: "Hey, can you review the sprint backlog?",
    });

    const replyMsg = await createMessageDocument({
      conversationId: conversation._id,
      sender: user2,
      message: "Sure, looking at it now!",
      metadata: {
        replyTo: {
          id: String(parentMsg._id),
          senderName: user1.name,
          text: parentMsg.message,
        },
      },
    });

    assert.ok(replyMsg);
    assert.equal(replyMsg.message, "Sure, looking at it now!");
    assert.ok(replyMsg.metadata?.replyTo);
    assert.equal(replyMsg.metadata.replyTo.id, String(parentMsg._id));
    assert.equal(replyMsg.metadata.replyTo.senderName, "User One");
  });

  await t.test("toggles reactions on messages", async () => {
    const msg = await createMessageDocument({
      conversationId: conversation._id,
      sender: user1,
      message: "Deploy succeeded! 🚀",
    });

    // User 2 reacts with 👍
    const req1 = {
      params: { messageId: String(msg._id) },
      body: { emoji: "👍" },
      user: user2,
    };
    let jsonResult1 = null;
    const res1 = {
      status() {
        return this;
      },
      json(data) {
        jsonResult1 = data;
      },
    };

    await toggleMessageReaction(req1, res1);
    assert.ok(jsonResult1);
    assert.equal(jsonResult1.reactions.length, 1);
    assert.equal(jsonResult1.reactions[0].emoji, "👍");
    assert.equal(String(jsonResult1.reactions[0].userId), String(user2._id));
    assert.deepEqual(
      reactionEvents.map(({ recipientId, eventName }) => [recipientId, eventName]),
      [
        [ids.user1, "message:reaction_updated"],
        [ids.user2, "message:reaction_updated"],
      ]
    );
    assert.equal(reactionEvents[0].payload.messageId, String(msg._id));

    // User 2 reacts with 👍 again (should remove reaction)
    let jsonResult2 = null;
    const res2 = {
      status() {
        return this;
      },
      json(data) {
        jsonResult2 = data;
      },
    };
    await toggleMessageReaction(req1, res2);
    assert.ok(jsonResult2);
    assert.equal(jsonResult2.reactions.length, 0);
    assert.equal(reactionEvents.length, 4);
  });

  await t.test("edits message and marks it as edited", async () => {
    const msg = await createMessageDocument({
      conversationId: conversation._id,
      sender: user1,
      message: "Typo here...",
    });

    const req = {
      params: { messageId: String(msg._id) },
      body: { message: "Corrected message text!" },
      user: user1,
    };
    let jsonResult = null;
    const res = {
      status() {
        return this;
      },
      json(data) {
        jsonResult = data;
      },
    };

    await editChatMessage(req, res);
    assert.ok(jsonResult);
    assert.equal(jsonResult.message.message, "Corrected message text!");
    assert.equal(jsonResult.message.edited, true);
    assert.ok(jsonResult.message.metadata?.editedAt);
  });

  await t.test("deletes message safely (soft delete)", async () => {
    const msg = await createMessageDocument({
      conversationId: conversation._id,
      sender: user1,
      message: "Secret to be deleted",
    });

    const req = {
      params: { messageId: String(msg._id) },
      user: user1,
    };
    let jsonResult = null;
    const res = {
      status() {
        return this;
      },
      json(data) {
        jsonResult = data;
      },
    };

    await deleteChatMessage(req, res);
    assert.ok(jsonResult);
    assert.equal(jsonResult.success, true);
    assert.equal(msg.deleted, true);
    assert.equal(msg.message, "");
  });

  await t.test("gates an outside-team direct message behind recipient acceptance", async () => {
    messages = [];
    conversation.directStatus = "pending";
    conversation.createdBy = ids.user1;
    const requestMessage = await createMessageDocument({
      conversationId: conversation._id,
      sender: user1,
      message: "Can we discuss this project?",
      clientMessageId: "first-request-message",
    });

    assert.equal(requestMessage.isMessageRequest, true);
    assert.equal(conversation.directStatus, "requested");
    assert.ok(
      reactionEvents.some(
        ({ eventName }) => eventName === "message_request_received"
      )
    );
    await assert.rejects(
      createMessageDocument({
        conversationId: conversation._id,
        sender: user1,
        message: "A second message before acceptance",
      }),
      { statusCode: 403 }
    );
    await assert.rejects(
      createMessageDocument({
        conversationId: conversation._id,
        sender: user2,
        message: "A reply before acceptance",
      }),
      { statusCode: 403 }
    );
  });

  await t.test("accepts a request before activating its direct conversation", async () => {
    conversation.directStatus = "requested";
    let response = null;
    await acceptMessageRequest(
      { params: { id: ids.conversation }, user: user2 },
      {
        status() {
          return this;
        },
        json(data) {
          response = data;
        },
      }
    );

    assert.equal(conversation.directStatus, "active");
    assert.equal(response.conversation.directStatus, "active");
    assert.ok(
      reactionEvents.some(
        ({ eventName }) => eventName === "conversation_request_accepted"
      )
    );
  });

  await t.test("declines a request and removes its pending conversation messages", async () => {
    conversation.directStatus = "requested";
    let response = null;
    await declineMessageRequest(
      { params: { id: ids.conversation }, user: user2 },
      {
        status() {
          return this;
        },
        json(data) {
          response = data;
        },
      }
    );

    assert.equal(response.declined, true);
    assert.equal(messages.length, 0);
    assert.ok(
      reactionEvents.some(
        ({ eventName }) => eventName === "conversation_request_declined"
      )
    );
  });

  await t.test("creates outside-team direct chats as requests but preserves shared project access", async () => {
    const createDirect = async () => {
      let response = null;
      await createConversation(
        {
          user: user1,
          body: { type: "direct", userId: ids.user2 },
        },
        {
          status() {
            return this;
          },
          json(data) {
            response = data;
          },
        }
      );
      return response.conversation;
    };

    projectRecords = [];
    projectTeamRecords = [];
    teamMemberRecords = [];
    const outsiderConversation = await createDirect();
    assert.equal(outsiderConversation.directStatus, "pending");

    projectRecords = [{
      _id: "507f1f77bcf86cd799439097",
      attachedTeams: [projectTeamId],
    }];
    teamMemberRecords = [
      { teamId: projectTeamId, userId: ids.user1 },
      { teamId: projectTeamId, userId: ids.user2 },
    ];
    const sharedTeamConversation = await createDirect();
    assert.equal(sharedTeamConversation.directStatus, "active");

    projectRecords = [{
      _id: "507f1f77bcf86cd799439099",
      createdBy: ids.user1,
      manager: ids.user2,
    }];
    const sharedProjectConversation = await createDirect();
    assert.equal(sharedProjectConversation.directStatus, "active");
    assert.deepEqual(createdDirectStatuses.slice(-3), ["pending", "active", "active"]);
  });
});
