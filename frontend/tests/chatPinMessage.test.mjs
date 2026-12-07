import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { create } from "zustand";
import { latestClear, isVisibleMessage, applyHistoryBoundary } from "../src/lib/chat-history.js";

const msg1 = {
  _id: "msg-1",
  conversationId: "chat",
  message: "Pin me at top",
  createdAt: "2026-12-01T10:00:00.000Z",
  senderId: { _id: "me", name: "Alice" },
  metadata: {},
};

const msg2 = {
  _id: "msg-2",
  conversationId: "chat",
  message: "Second message",
  createdAt: "2026-12-02T10:00:00.000Z",
  senderId: { _id: "other", name: "Bob" },
  metadata: {},
};

const createStore = (overrides = {}) => {
  const source =
    fs
      .readFileSync(new URL("../src/lib/chatStore.js", import.meta.url), "utf8")
      .replace(/import[\s\S]*?from ["'][^"']+["'];/g, "")
      .replace("export const useChatStore", "const useChatStore") +
    "\nglobalThis.store = useChatStore;";

  const context = {
    create,
    latestClear,
    isVisibleMessage,
    applyHistoryBoundary,
    console,
    fetchChatConversations: async () => [],
    fetchChatMessages: async () => ({ messages: [msg1, msg2], pinnedMessages: [], pagination: {} }),
    toggleChatMessagePin: async (messageId, isPinned) => ({
      conversationId: "chat",
      messageId,
      isPinned,
      message: {
        ...msg1,
        _id: messageId,
        metadata: {
          isPinned,
          ...(isPinned ? { pinnedAt: "2026-12-07T10:00:00.000Z" } : {}),
        },
      },
    }),
    getChatSocket: () => null,
    ...overrides,
  };

  vm.runInNewContext(source, context);
  const store = context.store;
  store.getState().setCurrentUserId("me");
  store.setState({
    conversations: [{ _id: "chat", participants: [] }],
    messagesByConversation: { chat: [msg1, msg2] },
  });
  return store;
};

test("toggleMessagePin updates pinnedMessagesByConversation and supports unpinning", async () => {
  const store = createStore();

  const pinnedOk = await store.getState().toggleMessagePin({
    conversationId: "chat",
    messageId: "msg-1",
    isPinned: true,
    currentUser: { _id: "me", name: "Alice" },
  });

  assert.equal(pinnedOk, true);
  assert.equal(store.getState().pinnedMessagesByConversation.chat.length, 1);
  assert.equal(store.getState().pinnedMessagesByConversation.chat[0]._id, "msg-1");
  assert.equal(store.getState().messagesByConversation.chat[0].metadata.isPinned, true);

  const unpinnedOk = await store.getState().toggleMessagePin({
    conversationId: "chat",
    messageId: "msg-1",
    isPinned: false,
    currentUser: { _id: "me", name: "Alice" },
  });

  assert.equal(unpinnedOk, true);
  assert.equal(store.getState().pinnedMessagesByConversation.chat.length, 0);
  assert.equal(store.getState().messagesByConversation.chat[0].metadata.isPinned, false);
});

test("toggleMessagePin rolls back optimistic state if the server rejects", async () => {
  const store = createStore({
    toggleChatMessagePin: async () => {
      throw new Error("Server error");
    },
  });

  const result = await store.getState().toggleMessagePin({
    conversationId: "chat",
    messageId: "msg-1",
    isPinned: true,
    currentUser: { _id: "me", name: "Alice" },
  });

  assert.equal(result, false);
  assert.equal(store.getState().pinnedMessagesByConversation.chat?.length || 0, 0);
  assert.equal(Boolean(store.getState().messagesByConversation.chat[0].metadata?.isPinned), false);
});

test("loadMessages populates pinnedMessagesByConversation and delete/clear clean up pinned items", async () => {
  const pinnedMsg = {
    ...msg1,
    metadata: { isPinned: true, pinnedAt: "2026-12-07T09:00:00.000Z" },
  };
  const store = createStore({
    fetchChatMessages: async () => ({
      messages: [msg2],
      pinnedMessages: [pinnedMsg],
      pagination: { hasMore: true, nextCursor: msg2.createdAt },
    }),
  });

  await store.getState().loadMessages("chat");
  assert.equal(store.getState().pinnedMessagesByConversation.chat.length, 1);
  assert.equal(store.getState().pinnedMessagesByConversation.chat[0]._id, "msg-1");

  store.getState().updateMessageDeleted({ conversationId: "chat", messageId: "msg-1" });
  assert.equal(store.getState().pinnedMessagesByConversation.chat.length, 0);
});
