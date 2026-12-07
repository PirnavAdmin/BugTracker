const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { createRequire } = require("node:module");

const controllerRequire = createRequire(require.resolve("../controllers/chat.controller"));

const ids = {
  conversation: "aaaaaaaaaaaaaaaaaaaaaaaa",
  alice: "bbbbbbbbbbbbbbbbbbbbbbbb",
  bob: "cccccccccccccccccccccccc",
  outsider: "dddddddddddddddddddddddd",
  msg1: "eeeeeeeeeeeeeeeeeeeeeeee",
  msg2: "ffffffffffffffffffffffff",
};

const getByPath = (obj, pathKey) =>
  String(pathKey)
    .split(".")
    .reduce((acc, part) => (acc == null ? undefined : acc[part]), obj);

const same = (a, b) => String(a) === String(b);

const matches = (row, filter = {}) =>
  Object.entries(filter).every(([key, value]) => {
    if (key === "$or") return value.some((part) => matches(row, part));
    const actual = getByPath(row, key);
    if (value?.$in) return value.$in.some((item) => same(actual, item));
    if (value && Object.prototype.hasOwnProperty.call(value, "$ne")) {
      return !same(actual, value.$ne);
    }
    if (value?.$gt || value?.$lt) {
      return (
        (!value.$gt || new Date(actual) > new Date(value.$gt)) &&
        (!value.$lt || new Date(actual) < new Date(value.$lt))
      );
    }
    return Array.isArray(actual)
      ? actual.some((item) => same(item, value))
      : same(actual, value);
  });

const clonePlain = (value) =>
  value === null || value === undefined
    ? value
    : JSON.parse(
        JSON.stringify(value, (_key, item) =>
          typeof item === "function" ? undefined : item
        )
      );

const makeQuery = (rows, single = false) => {
  let selected = rows;
  return {
    select() {
      return this;
    },
    populate() {
      return this;
    },
    sort(sortSpec = {}) {
      const [sortKey, sortDir] = Object.entries(sortSpec)[0] || ["createdAt", -1];
      selected = [...selected].sort((left, right) => {
        const a = new Date(getByPath(left, sortKey) || left.createdAt || 0).getTime();
        const b = new Date(getByPath(right, sortKey) || right.createdAt || 0).getTime();
        return sortDir === 1 ? a - b : b - a;
      });
      return this;
    },
    limit(n) {
      selected = selected.slice(0, n);
      return this;
    },
    lean: async () => (single ? clonePlain(selected[0] || null) : clonePlain(selected)),
    then(resolve, reject) {
      return this.lean().then(resolve, reject);
    },
  };
};

const createFixture = () => {
  const conversation = {
    _id: ids.conversation,
    workspaceId: "tenant-one",
    type: "group",
    channelType: "project",
    participants: [ids.alice, ids.bob],
    historyClearedAt: {},
  };

  const messages = [
    {
      _id: ids.msg1,
      conversationId: ids.conversation,
      senderId: ids.alice,
      message: "Older pinned message",
      metadata: { type: "message" },
      deleted: false,
      createdAt: new Date("2026-12-01T10:00:00.000Z"),
    },
    {
      _id: ids.msg2,
      conversationId: ids.conversation,
      senderId: ids.bob,
      message: "Latest message",
      metadata: { type: "message" },
      deleted: false,
      createdAt: new Date("2026-12-02T10:00:00.000Z"),
    },
  ];

  messages.forEach((msg) => {
    msg.markModified = () => {};
    msg.save = async () => msg;
  });

  const emitted = [];

  const Conversation = {
    findOne: (filter) =>
      makeQuery(matches(conversation, filter) ? [conversation] : [], true),
  };

  const Message = {
    findById: (id) => {
      const found = messages.filter((row) => same(row._id, id));
      return {
        populate() {
          return this;
        },
        lean: async () => clonePlain(found[0] || null),
        then(resolve, reject) {
          return Promise.resolve(found[0] || null).then(resolve, reject);
        },
      };
    },
    find: (filter) => makeQuery(messages.filter((row) => matches(row, filter))),
  };

  const load = () => {
    const module = { exports: {} };
    vm.runInNewContext(
      fs.readFileSync(require.resolve("../controllers/chat.controller"), "utf8"),
      {
        module,
        console,
        Date,
        Map,
        Set,
        process,
        __dirname: require("node:path").dirname(
          require.resolve("../controllers/chat.controller")
        ),
        require(name) {
          if (name === "fs") return { mkdirSync() {} };
          if (
            name === "path" ||
            name === "multer" ||
            name === "mongoose" ||
            name.startsWith("../utils/")
          ) {
            return controllerRequire(name);
          }
          if (name === "../models/Conversation.model") return Conversation;
          if (name === "../models/Message.model") return Message;
          if (name === "../socket") {
            return { emitToUser: (...args) => emitted.push(args) };
          }
          return {};
        },
      }
    );
    return module.exports;
  };

  const invoke = async (action, { userId = ids.alice, params = {}, body = {}, query = {} } = {}) => {
    const req = {
      user: userId
        ? { _id: userId, name: "Alice", role: "Developer", workspaceId: "tenant-one" }
        : null,
      params,
      body,
      query,
    };
    const result = { status: 200 };
    const res = {
      status(code) {
        result.status = code;
        return this;
      },
      json(data) {
        result.data = data;
      },
    };
    await load()[action](req, res, (error) => {
      result.error = error;
    });
    return result;
  };

  return { conversation, messages, emitted, invoke };
};

test("toggleMessagePin persists pin state, emits message:pinned, and returns pinnedMessages in getMessages", async () => {
  const f = createFixture();

  const pinRes = await f.invoke("toggleMessagePin", {
    params: { messageId: ids.msg1 },
    body: { isPinned: true },
  });

  assert.equal(pinRes.status, 200);
  assert.equal(pinRes.error, undefined);
  assert.equal(pinRes.data.isPinned, true);
  assert.equal(pinRes.data.message.metadata.isPinned, true);
  assert.equal(f.emitted.length, 2);
  assert.equal(f.emitted[0][1], "message:pinned");
  assert.equal(f.emitted[0][2].isPinned, true);

  const listRes = await f.invoke("getMessages", {
    params: { conversationId: ids.conversation },
  });

  assert.equal(listRes.status, 200);
  assert.equal(listRes.data.pinnedMessages.length, 1);
  assert.equal(String(listRes.data.pinnedMessages[0]._id), ids.msg1);

  const unpinRes = await f.invoke("toggleMessagePin", {
    params: { messageId: ids.msg1 },
    body: { isPinned: false },
  });

  assert.equal(unpinRes.status, 200);
  assert.equal(unpinRes.data.isPinned, false);
  assert.equal(unpinRes.data.message.metadata.isPinned, false);

  const afterUnpin = await f.invoke("getMessages", {
    params: { conversationId: ids.conversation },
  });
  assert.equal(afterUnpin.data.pinnedMessages.length, 0);
});

test("toggleMessagePin rejects outsiders and deleted messages", async () => {
  const f = createFixture();

  const outsiderRes = await f.invoke("toggleMessagePin", {
    userId: ids.outsider,
    params: { messageId: ids.msg1 },
    body: { isPinned: true },
  });
  assert.equal(outsiderRes.status, 403);
  assert.match(outsiderRes.error.message, /Access denied/i);

  f.messages[0].deleted = true;
  const deletedRes = await f.invoke("toggleMessagePin", {
    params: { messageId: ids.msg1 },
    body: { isPinned: true },
  });
  assert.equal(deletedRes.status, 404);
});
