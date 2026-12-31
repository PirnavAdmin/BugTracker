export const getNotificationId = (notification = {}) =>
  String(notification?.id || notification?._id?.toString?.() || notification?._id || "");

export const normalizeNotification = (notification = {}) => ({
  ...notification,
  id: getNotificationId(notification),
  timestamp: notification?.timestamp || notification?.createdAt || new Date().toISOString(),
});

export const formatNotificationBadgeCount = (unreadCount) => {
  const count = Math.max(0, Number(unreadCount) || 0);
  return count > 99 ? "99+" : String(count);
};

export const markCachedNotificationAsRead = (notifications, notificationId) => {
  if (!Array.isArray(notifications) || !notificationId) {
    return notifications;
  }

  let updated = false;
  const targetId = String(notificationId);
  const nextNotifications = notifications.map((item) => {
    if (getNotificationId(item) === targetId && !item?.isRead) {
      updated = true;
      return { ...item, isRead: true };
    }
    return item;
  });

  return updated ? nextNotifications : notifications;
};

export const markCachedNotificationsAsRead = (notifications) => {
  if (!Array.isArray(notifications)) {
    return notifications;
  }

  let updated = false;
  const nextNotifications = notifications.map((item) => {
    if (!item?.isRead) {
      updated = true;
      return { ...item, isRead: true };
    }
    return item;
  });

  return updated ? nextNotifications : notifications;
};

export const resolveUnreadCountAfterSingleRead = (currentCount, response) => {
  if (typeof response?.unreadCount === "number" && Number.isFinite(response.unreadCount)) {
    return Math.max(0, response.unreadCount);
  }

  return Math.max(0, (Number(currentCount) || 0) - 1);
};

export const resolveUnreadCountAfterMarkAllRead = (response) => {
  if (typeof response?.unreadCount === "number" && Number.isFinite(response.unreadCount)) {
    return Math.max(0, response.unreadCount);
  }

  return 0;
};
