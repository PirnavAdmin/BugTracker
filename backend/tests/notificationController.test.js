
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const {
  clearNotifications,
  getNotifications,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
} = require('../controllers/issueController');

// Mock Notification model
const Notification = require('../models/Notification');
const originalFind = Notification.find;
const originalCountDocuments = Notification.countDocuments;
const originalFindOneAndUpdate = Notification.findOneAndUpdate;
const originalUpdateMany = Notification.updateMany;
const originalDeleteMany = Notification.deleteMany;

test('getNotifications should return notifications for a user', async (t) => {
  const userId = new mongoose.Types.ObjectId();
  const mockNotifications = [
    { _id: new mongoose.Types.ObjectId(), text: 'Test 1', recipientId: userId, createdAt: new Date() },
    { _id: new mongoose.Types.ObjectId(), text: 'Test 2', recipientId: userId, createdAt: new Date() }
  ];

  // Mock Notification.find
  let selectedFields;
  Notification.find = () => ({
    select: (fields) => {
      selectedFields = fields;
      return {
        sort: () => ({
          limit: () => ({
            lean: () => Promise.resolve(mockNotifications)
          })
        })
      };
    }
  });

  const req = {
    user: { _id: userId }
  };
  let responseData;
  const res = {
    status: function(s) { this.statusCode = s; return this; },
    json: function(j) { responseData = j; return this; }
  };

  await getNotifications(req, res);

  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(responseData.length, 2);
  assert.strictEqual(responseData[0].text, 'Test 1');
  assert.ok(responseData[0].id);
  assert.strictEqual(selectedFields, "title text link isRead createdAt");

  // Restore
  Notification.find = originalFind;
});

test('getUnreadNotificationCount should return count for a user', async (t) => {
  const userId = new mongoose.Types.ObjectId();

  // Mock Notification.countDocuments
  Notification.countDocuments = () => Promise.resolve(5);

  const req = {
    user: { _id: userId }
  };
  let responseData;
  const res = {
    status: function(s) { this.statusCode = s; return this; },
    json: function(j) { responseData = j; return this; }
  };

  await getUnreadNotificationCount(req, res);

  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(responseData.count, 5);

  // Restore
  Notification.countDocuments = originalCountDocuments;
});

test('clearNotifications should delete only the current user notifications', async () => {
  const userId = new mongoose.Types.ObjectId();
  let deleteFilter;
  Notification.deleteMany = (filter) => {
    deleteFilter = filter;
    return Promise.resolve({ deletedCount: 2 });
  };

  const req = { user: { _id: userId } };
  let responseData;
  const res = {
    status: function(s) { this.statusCode = s; return this; },
    json: function(j) { responseData = j; return this; }
  };

  try {
    await clearNotifications(req, res);
    assert.strictEqual(res.statusCode, 200);
    assert.deepStrictEqual(deleteFilter, { recipientId: userId });
    assert.strictEqual(responseData.deletedCount, 2);
  } finally {
    Notification.deleteMany = originalDeleteMany;
  }
});

test('getNotifications should return 401 if user is missing', async (t) => {
  const req = { user: {} };
  let responseData;
  const res = {
    statusCode: 200,
    status: function(s) { this.statusCode = s; return this; },
    json: function(j) { responseData = j; return this; }
  };

  try {
    await getNotifications(req, res);
  } catch (error) {
    // asyncHandler will catch it, but here we call it directly
  }

  assert.strictEqual(res.statusCode, 401);
});

test('markAllNotificationsRead marks unread notifications read and returns zero unreadCount', async () => {
  const userId = new mongoose.Types.ObjectId();
  let updateArgs = null;
  let countFilter = null;

  Notification.updateMany = (filter, update) => {
    updateArgs = { filter, update };
    return Promise.resolve({ modifiedCount: 120 });
  };
  Notification.countDocuments = (filter) => {
    countFilter = filter;
    return Promise.resolve(0);
  };

  const headers = {};
  let responseData;
  const req = { user: { _id: userId } };
  const res = {
    setHeader: (name, value) => { headers[name] = value; },
    status: function (s) { this.statusCode = s; return this; },
    json: function (j) { responseData = j; return this; },
  };

  try {
    await markAllNotificationsRead(req, res);
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(headers['Cache-Control'], 'private, no-store');
    assert.deepStrictEqual(updateArgs, {
      filter: { recipientId: userId, isRead: { $ne: true } },
      update: { isRead: true },
    });
    assert.deepStrictEqual(countFilter, { recipientId: userId, isRead: false });
    assert.strictEqual(responseData.modifiedCount, 120);
    assert.strictEqual(responseData.unreadCount, 0);
  } finally {
    Notification.updateMany = originalUpdateMany;
    Notification.countDocuments = originalCountDocuments;
  }
});

test('markNotificationRead returns updated unreadCount so 99+ updates accurately', async () => {
  const userId = new mongoose.Types.ObjectId();
  const notificationId = new mongoose.Types.ObjectId();

  Notification.findOneAndUpdate = () =>
    Promise.resolve({ _id: notificationId, recipientId: userId, isRead: true });
  Notification.countDocuments = () => Promise.resolve(99);

  const headers = {};
  let responseData;
  const req = { user: { _id: userId }, params: { id: String(notificationId) } };
  const res = {
    setHeader: (name, value) => { headers[name] = value; },
    status: function (s) { this.statusCode = s; return this; },
    json: function (j) { responseData = j; return this; },
  };

  try {
    await markNotificationRead(req, res);
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(headers['Cache-Control'], 'private, no-store');
    assert.strictEqual(responseData.isRead, true);
    assert.strictEqual(responseData.unreadCount, 99);
  } finally {
    Notification.findOneAndUpdate = originalFindOneAndUpdate;
    Notification.countDocuments = originalCountDocuments;
  }
});

test('notification read endpoints bypass tenantCache so unread count cannot stay stale', () => {
  const routesSource = fs.readFileSync(
    path.join(__dirname, '../routes/issueRoutes.js'),
    'utf8'
  );
  assert.doesNotMatch(
    routesSource,
    /router\.get\(\s*["']\/notifications(?:\/unread-count)?["'][^;]*tenantCache\(/
  );
});
