import test from "node:test";
import assert from "node:assert/strict";

import {
  formatNotificationBadgeCount,
  markCachedNotificationAsRead,
  markCachedNotificationsAsRead,
  resolveUnreadCountAfterMarkAllRead,
  resolveUnreadCountAfterSingleRead,
} from "../src/lib/notifications.js";

test("formatNotificationBadgeCount caps counts above 99 as 99+", () => {
  assert.equal(formatNotificationBadgeCount(145), "99+");
  assert.equal(formatNotificationBadgeCount(100), "99+");
  assert.equal(formatNotificationBadgeCount(99), "99");
  assert.equal(formatNotificationBadgeCount(0), "0");
});

test("markAll read clears unread badge count from 99+ and marks cached items as read", () => {
  const notifications = [
    { id: "n1", text: "First", isRead: false },
    { _id: "n2", text: "Second", isRead: false },
  ];

  const updatedList = markCachedNotificationsAsRead(notifications);
  const nextCount = resolveUnreadCountAfterMarkAllRead({
    message: "All notifications marked as read",
    unreadCount: 0,
  });

  assert.deepEqual(
    updatedList.map((item) => item.isRead),
    [true, true]
  );
  assert.equal(nextCount, 0);
  assert.equal(formatNotificationBadgeCount(nextCount), "0");
});

test("single notification read updates item and drops badge from 99+ when count drops to 99", () => {
  const notifications = [
    { id: "n1", text: "First", isRead: false },
    { id: "n2", text: "Second", isRead: false },
  ];

  const updatedList = markCachedNotificationAsRead(notifications, "n1");
  const nextCount = resolveUnreadCountAfterSingleRead(100, { unreadCount: 99 });
  const fallbackCount = resolveUnreadCountAfterSingleRead(100, {});

  assert.equal(updatedList[0].isRead, true);
  assert.equal(updatedList[1].isRead, false);
  assert.equal(nextCount, 99);
  assert.equal(formatNotificationBadgeCount(nextCount), "99");
  assert.equal(fallbackCount, 99);
});
