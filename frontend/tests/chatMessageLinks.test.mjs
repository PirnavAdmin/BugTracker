import test from "node:test";
import assert from "node:assert/strict";

import { splitMessageLinks } from "../src/lib/chat-message-links.js";

test("meeting URLs shared in chat are separated as clickable links", () => {
  const meetingUrl =
    "https://curecode.pirnav.com/chat?conversation=conversation-id&meeting=meeting-id";

  assert.deepEqual(splitMessageLinks(`Join here: ${meetingUrl}`), [
    { type: "text", text: "Join here: " },
    { type: "link", text: meetingUrl, href: meetingUrl },
  ]);
});

test("URL-ending punctuation remains outside the clickable link", () => {
  const meetingUrl =
    "https://curecode.pirnav.com/chat?conversation=conversation-id&meeting=meeting-id";

  assert.deepEqual(splitMessageLinks(`Join here: ${meetingUrl}.`), [
    { type: "text", text: "Join here: " },
    { type: "link", text: meetingUrl, href: meetingUrl },
    { type: "text", text: "." },
  ]);
});

test("only HTTP and HTTPS URLs are linkified", () => {
  const unsafeUrl = "javascript:alert(1)";

  assert.deepEqual(splitMessageLinks(unsafeUrl), [
    { type: "text", text: unsafeUrl },
  ]);
});
