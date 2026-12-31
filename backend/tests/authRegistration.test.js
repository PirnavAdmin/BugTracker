const test = require("node:test");
const assert = require("node:assert/strict");
const User = require("../models/User");
const PlatformCompany = require("../models/PlatformCompany");
const platformCompanyService = require("../services/platformCompanyService");
const { register } = require("../controllers/authController");

const callRegister = async (email, overrides = {}) => {
  const res = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  let error;

  await register(
    {
      body: {
        name: "Registration Test",
        email,
        password: "Password123",
        role: "Developer",
        ...overrides,
      },
    },
    res,
    (caughtError) => {
      error = caughtError;
    }
  );

  return { error, res };
};

test("Free registration creates a tenant workspace with its creator as Admin", async () => {
  const originalFindOne = User.findOne;
  const originalCreate = User.create;
  const originalCompanyCreate = platformCompanyService.createCompany;
  const originalCompanyFindByIdAndUpdate = PlatformCompany.findByIdAndUpdate;
  const originalJwtSecret = process.env.JWT_SECRET;
  let companyPayload;
  let userPayload;
  let companyLink;
  User.findOne = async () => null;
  platformCompanyService.createCompany = async (payload) => {
    companyPayload = payload;
    return { _id: "company-free", tenantId: "TENANT_999" };
  };
  User.create = async (payload) => {
    userPayload = payload;
    return {
      ...payload,
      _id: "user-free",
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    };
  };
  PlatformCompany.findByIdAndUpdate = async (companyId, updates) => {
    companyLink = { companyId, ...updates };
    return { _id: companyId, ...updates };
  };
  process.env.JWT_SECRET = "test-jwt-secret";

  try {
    const { error, res } = await callRegister("free@example.com", {
      planId: "free",
      role: "Developer",
    });

    assert.equal(error, undefined);
    assert.equal(res.statusCode, 201);
    assert.equal(companyPayload.planId, "free");
    assert.equal(userPayload.role, "Admin");
    assert.equal(userPayload.tenantId, "TENANT_999");
    assert.ok(userPayload.workspaceId);
    assert.equal(companyLink.adminUserId, "user-free");
    assert.equal(res.body.user.role, "Admin");
  } finally {
    User.findOne = originalFindOne;
    User.create = originalCreate;
    platformCompanyService.createCompany = originalCompanyCreate;
    PlatformCompany.findByIdAndUpdate = originalCompanyFindByIdAndUpdate;
    if (originalJwtSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalJwtSecret;
    }
  }
});

test("registration rejects invalid emails before checking or saving a user", async () => {
  const originalFindOne = User.findOne;
  const originalCreate = User.create;
  let databaseCalls = 0;
  User.findOne = async () => {
    databaseCalls += 1;
    return null;
  };
  User.create = async () => {
    databaseCalls += 1;
  };

  try {
    for (const [email, message] of [
      ["person name@example.com", "Email cannot contain spaces"],
      ["person@@example.com", "Email must contain only one @ symbol"],
      ["invalid-address", "Please enter a valid email address"],
    ]) {
      const { error, res } = await callRegister(email);
      assert.equal(res.statusCode, 400);
      assert.equal(error.message, message);
    }

    assert.equal(databaseCalls, 0);
  } finally {
    User.findOne = originalFindOne;
    User.create = originalCreate;
  }
});

test("registration rejects duplicate email addresses with a clear conflict", async () => {
  const originalFindOne = User.findOne;
  User.findOne = async ({ email }) => ({ email });

  try {
    const { error, res } = await callRegister("existing@example.com");
    assert.equal(res.statusCode, 409);
    assert.equal(error.message, "An account with that email already exists");
  } finally {
    User.findOne = originalFindOne;
  }
});
