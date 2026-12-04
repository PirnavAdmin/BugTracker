import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import React from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import * as icons from "lucide-react";
import { transformSync } from "@swc/core";

// Render the actual header without a browser, network, media devices or real data.
const source = transformSync(fs.readFileSync(new URL("../src/components/chat/ChatHeader.jsx", import.meta.url), "utf8"), {
  jsc: { parser: { syntax: "ecmascript", jsx: true }, transform: { react: { runtime: "automatic" } }, target: "es2022" },
  module: { type: "commonjs" },
}).code;
const element = (tag) => ({ children, ...props }) => React.createElement(tag, props, children);
const Button = ({ children, variant, size, ...props }) => React.createElement("button", props, children);
const empty = () => null;
const store = { clearingByConversation: {}, messagesByConversation: {}, renameConversation: async () => {} };
const module = { exports: {} };
vm.runInNewContext(source, { module, exports: module.exports, require(name) {
  if (name === "react") return React;
  if (name === "react/jsx-runtime") return jsxRuntime;
  if (name === "lucide-react") return icons;
  if (name.endsWith("/button")) return { Button };
  if (name.endsWith("/badge")) return { Badge: element("span") };
  if (name.endsWith("/input")) return { Input: element("input") };
  if (name.endsWith("/dialog")) return { Dialog: ({ children }) => children, DialogTrigger: ({ children }) => children,
    DialogContent: empty, DialogHeader: empty, DialogTitle: empty, DialogDescription: empty, DialogFooter: empty };
  if (name.endsWith("/CallProvider")) return { useCall: () => ({ callPresence: {}, presentingUsers: {}, channelCalls: {} }) };
  if (name.endsWith("/chatStore")) return { useChatStore: (select) => select(store) };
  if (name.endsWith("/utils")) return { cn: (...classes) => classes.filter(Boolean).join(" ") };
  if (name.endsWith("/api")) return {};
  return { __esModule: true, default: empty, PresentationIndicator: empty };
} });
const Header = module.exports.default;
const render = (conversation) => renderToStaticMarkup(React.createElement(Header, {
  conversation: { _id: "synthetic", name: "CMS-Inter", participants: [], ...conversation },
  currentUserId: "me", onlineUsers: [],
}));

test("pencil renders next to authorized custom/project/team titles", () => {
  for (const channelType of ["custom", "project", "team"]) {
    const html = render({ type: "group", channelType, canRename: true });
    assert.match(html, /CMS-Inter<\/h1><button[^>]*title="Edit name"[^>]*aria-label="Edit name"/);
    assert.match(html, /lucide-pencil/);
  }
});

test("no pencil for direct chats, denied or absent API capabilities", () => {
  for (const conversation of [{ type: "direct", canRename: true },
    { type: "group", channelType: "project", canRename: false },
    { type: "group", channelType: "team" }]) {
    assert.doesNotMatch(render(conversation), /aria-label="Edit name"/);
  }
});

test("member role does not hide the pencil when the backend grants canRename", () => {
  for (const role of ["Developer", "Tester", "Team Lead", "Q/A Lead", "Manager", "Admin"]) {
    for (const channelType of ["custom", "project", "team"]) {
      const html = render({ type: "group", channelType, canRename: true,
        participants: [{ _id: "me", name: "Member", role }] });
      assert.match(html, /aria-label="Edit name"/, `${channelType}: ${role}`);
    }
  }
});
