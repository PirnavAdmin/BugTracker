const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { createRequire } = require("node:module");
const { canRenameConversation } = require("../utils/chatRename");
const controllerRequire = createRequire(require.resolve("../controllers/chat.controller"));
const ids = { chat: "aaaaaaaaaaaaaaaaaaaaaaaa", me: "bbbbbbbbbbbbbbbbbbbbbbbb", other: "cccccccccccccccccccccccc" };
const user = { _id: ids.me, role: "Admin", workspaceId: "workspace-one", tenantId: "TENANT_001" };

const fixture = (channelType = "project") => {
  const conversation = { _id: ids.chat, type: "group", channelType, workspaceId: user.workspaceId,
    name: "CMS-Inter", createdBy: ids.me, participants: [user, { ...user, _id: ids.other, role: "Developer" }] };
  const events = [];
  const writes = [];
  let fail = false;
  const matches = (filter) => String(filter._id) === ids.chat && filter.workspaceId === conversation.workspaceId &&
    conversation.participants.some((participant) => String(participant._id) === String(filter.participants));
  const Conversation = {
    findOne(filter) { return { populate() { return this; }, lean: async () => matches(filter) ? structuredClone(conversation) : null }; },
    async findOneAndUpdate(filter, update, options) {
      writes.push({ filter, update, options });
      if (fail) throw Error("Database unavailable");
      if (!matches(filter)) return null;
      Object.assign(conversation, update.$set);
      return structuredClone(conversation);
    },
  };
  const load = () => {
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(require.resolve("../controllers/chat.controller"), "utf8") +
      "\nmodule.exports.serializeForTest = serializeConversationForUser;", {
      module, console, process,
      __dirname: require("node:path").dirname(require.resolve("../controllers/chat.controller")),
      require(name) {
        if (name === "fs") return { mkdirSync() {} };
        if (["path", "multer", "mongoose"].includes(name) || name.startsWith("../utils/")) return controllerRequire(name);
        if (name === "../models/Conversation.model") return Conversation;
        if (name === "../socket") return { emitToUser: (...args) => events.push(args) };
        return {};
      },
    });
    return module.exports;
  };
  const invoke = async (overrides = {}) => {
    const req = { user, params: { id: ids.chat }, body: { name: "  Shared chat title  " }, ...overrides };
    const result = { status: 200 };
    await load().renameConversation(req, {
      status(code) { result.status = code; return this; }, json(body) { result.body = body; },
    }, (error) => { result.error = error; });
    return result;
  };
  return { conversation, events, writes, load, invoke, fail: () => { fail = true; } };
};

test("rename capability respects roles, membership, workspace, tenant, direct chats and linked ownership", () => {
  for (const type of ["project", "team", "custom"]) {
    const { conversation } = fixture(type);
    assert.equal(canRenameConversation(conversation, user), true);
    assert.equal(canRenameConversation(conversation, { ...user, role: "Manager" }), true);
    assert.equal(canRenameConversation(conversation, { ...user, role: "Developer" }), type === "custom");
    assert.equal(canRenameConversation(conversation, { ...user, role: "Team Lead" }), type === "custom");
    assert.equal(canRenameConversation(conversation, { ...user, _id: "outsider" }), false);
    assert.equal(canRenameConversation(conversation, { ...user, workspaceId: "another" }), false);
    assert.equal(canRenameConversation(conversation, { ...user, tenantId: "TENANT_002" }), false);
    assert.equal(canRenameConversation(conversation, { ...user, tenantId: "" }), false);
    assert.equal(canRenameConversation({ ...conversation, type: "direct" }, user), false);
  }
});

test("project/team/custom renames persist overrides, preserve source names and notify every participant", async () => {
  for (const type of ["project", "team", "custom"]) {
    const f = fixture(type);
    const result = await f.invoke();
    assert.equal(result.status, 200);
    assert.equal(result.error, undefined);
    assert.equal(f.conversation.name, "CMS-Inter");
    assert.equal(result.body.name, "Shared chat title");
    assert.equal(f.conversation.displayNameOverride, "Shared chat title");
    assert.equal(f.writes[0].options.runValidators, true);
    assert.equal(f.writes[0].options.timestamps, false);
    assert.deepEqual(f.events.map((event) => event[0]), [ids.me, ids.other]);
    assert.ok(f.events.every((event) => event[1] === "conversation_renamed" && event[2].name === result.body.name));
    // A fresh controller load represents a later request; no in-memory name cache.
    const serialized = await f.load().serializeForTest(f.conversation, user);
    assert.equal(serialized.name, result.body.name);
    assert.equal(serialized.canRename, true);
    assert.equal(serialized.participants[0].tenantId, undefined);
    // Channel discovery's entity-name refresh cannot erase the override.
    f.conversation.name = "Renamed entity";
    assert.equal(f.load().serializeConversation(f.conversation).name, result.body.name);
  }
});

test("rename endpoint rejects unauthorized, cross-scope and invalid input without writes or events", async () => {
  const requests = [
    [401, { user: null }],
    [403, { user: { ...user, role: "Developer" } }],
    [403, { user: { ...user, role: "Unknown" } }],
    [403, { user: { ...user, tenantId: "TENANT_002" } }],
    [403, { user: { ...user, tenantId: "" } }],
    [404, { user: { ...user, workspaceId: "another" } }],
    [404, { user: { ...user, _id: ids.other.replaceAll("c", "d") } }],
    [400, { params: { id: "invalid" } }],
    ...["", "   ", "<b></b>", "a".repeat(121), null, {}].map((name) => [400, { body: { name } }]),
  ];
  for (const [status, request] of requests) {
    const f = fixture();
    const result = await f.invoke(request);
    assert.equal(result.status, status, result.error?.message);
    assert.ok(result.error);
    assert.equal(f.writes.length, 0);
    assert.equal(f.events.length, 0);
  }
  const direct = fixture(); direct.conversation.type = "direct";
  assert.equal((await direct.invoke()).status, 403);
});

test("database failures retain the previous name and never emit success", async () => {
  const f = fixture(); f.fail();
  const result = await f.invoke();
  assert.match(result.error.message, /Database unavailable/);
  assert.equal(f.conversation.name, "CMS-Inter");
  assert.equal(f.conversation.displayNameOverride, undefined);
  assert.equal(f.events.length, 0);
});
