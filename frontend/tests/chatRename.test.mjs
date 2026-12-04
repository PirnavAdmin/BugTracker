import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { create } from "zustand";
import { latestClear, isVisibleMessage, applyHistoryBoundary } from "../src/lib/chat-history.js";

const renamed = { conversationId: "chat", name: "Shared title", displayNameOverride: "Shared title", nameUpdatedAt: "2026-11-30T12:00:00Z" };
const fixture = (api = {}) => {
  const source = fs.readFileSync(new URL("../src/lib/chatStore.js", import.meta.url), "utf8")
    .replace(/import[\s\S]*?from ["'][^"']+["'];/g, "")
    .replace("export const useChatStore", "const useChatStore") + "\nglobalThis.store = useChatStore;";
  const context = { create, latestClear, isVisibleMessage, applyHistoryBoundary, console,
    renameChatConversation: async () => renamed, getChatSocket: () => null, ...api };
  vm.runInNewContext(source, context);
  const store = context.store;
  store.getState().setCurrentUserId("me");
  store.setState({ conversations: [{ _id: "chat", type: "group", channelType: "project", name: "CMS-Inter",
    canRename: true, unreadCount: 3, isPinned: true, projectId: { name: "CMS-Inter" } }] });
  return store;
};

test("successful rename updates shared header/sidebar state without replacing preferences or project name", async () => {
  let sent;
  const store = fixture({ renameChatConversation: async (...args) => { sent = args; return renamed; } });
  await store.getState().renameConversation("chat", "  Shared title  ");
  assert.deepEqual(sent, ["chat", "Shared title"]);
  const chat = store.getState().conversations[0];
  assert.equal(chat.name, renamed.name);
  assert.equal(chat.unreadCount, 3);
  assert.equal(chat.isPinned, true);
  assert.equal(chat.canRename, true);
  assert.equal(chat.projectId.name, "CMS-Inter");
});

test("failed or malformed responses preserve the old name; delayed responses cannot affect a new login", async () => {
  for (const renameChatConversation of [async () => { throw Error("Denied"); }, async () => ({})]) {
    const store = fixture({ renameChatConversation });
    await assert.rejects(store.getState().renameConversation("chat", "Changed"));
    assert.equal(store.getState().conversations[0].name, "CMS-Inter");
  }
  let resolve;
  const store = fixture({ renameChatConversation: () => new Promise((done) => { resolve = done; }) });
  const pending = store.getState().renameConversation("chat", "Changed");
  store.getState().setCurrentUserId("someone-else");
  resolve(renamed); await pending;
  assert.equal(store.getState().conversations.length, 0);
});

test("participant rename events preserve permissions, ignore direct chats and stale events or reloads", async () => {
  const store = fixture({ fetchChatConversations: async () => [{ _id: "chat", type: "group", name: "CMS-Inter", canRename: false }] });
  store.getState().applyConversationRenamed(renamed);
  store.getState().applyConversationRenamed({ ...renamed, name: "Older", nameUpdatedAt: "2026-11-29T12:00:00Z" });
  assert.equal(store.getState().conversations[0].name, renamed.name);
  await store.getState().loadConversations({ force: true });
  assert.equal(store.getState().conversations[0].name, renamed.name);
  assert.equal(store.getState().conversations[0].canRename, false);
  store.setState({ conversations: [{ _id: "chat", type: "direct", name: "Person" }] });
  store.getState().applyConversationRenamed(renamed);
  assert.equal(store.getState().conversations[0].name, "Person");
});
