const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const User = require("../models/User");
const SocialAuthTicket = require("../models/SocialAuthTicket");
const {
  exchangeSocialAuthTicket,
  finishSocialAuth,
  startSocialAuth,
} = require("../controllers/socialAuthController");

const makeResponse = () => ({
  headers: {},
  statusCode: 200,
  cookie(name, value, options) {
    this.headers.cookie = { name, value, options };
    return this;
  },
  clearCookie(name, options) {
    this.headers.clearedCookie = { name, options };
    return this;
  },
  redirect(status, location) {
    this.statusCode = status;
    this.location = location;
    return this;
  },
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

test("Google OAuth signup creates a workspace and exchanges a single-use ticket", async () => {
  const originalEnvironment = { ...process.env };
  const originalFetch = global.fetch;
  const originalFindOne = User.findOne;
  const originalFindById = User.findById;
  const originalCreate = User.create;
  const originalTicketCreate = SocialAuthTicket.create;
  const originalFindOneAndDelete = SocialAuthTicket.findOneAndDelete;
  let createdUser;
  let storedTicket;
  let ticketConsumed = false;

  Object.assign(process.env, {
    APP_URL: "https://curecode.example",
    GOOGLE_OAUTH_CLIENT_ID: "google-client",
    GOOGLE_OAUTH_CLIENT_SECRET: "google-secret",
    JWT_SECRET: "social-auth-test-secret",
    NODE_ENV: "test",
  });
  delete process.env.OAUTH_CALLBACK_BASE_URL;
  User.findOne = async () => null;
  User.create = async (payload) => {
    createdUser = {
      _id: "social-auth-user",
      tenantId: "",
      createdAt: new Date(),
      ...payload,
    };
    return createdUser;
  };
  User.findById = async () => createdUser;
  SocialAuthTicket.create = async (ticket) => {
    storedTicket = ticket;
  };
  SocialAuthTicket.findOneAndDelete = async ({ tokenHash, expiresAt }) => {
    if (
      ticketConsumed ||
      tokenHash !== storedTicket?.tokenHash ||
      expiresAt.$gt.getTime() < Date.now()
    ) {
      return null;
    }
    ticketConsumed = true;
    return { userId: storedTicket.userId };
  };
  global.fetch = async (url) => {
    if (String(url).includes("/token")) {
      return { ok: true, json: async () => ({ access_token: "google-access-token" }) };
    }
    return {
      ok: true,
      json: async () => ({
        email: "new.member@example.com",
        email_verified: true,
        name: "New Member",
      }),
    };
  };

  try {
    const startResponse = makeResponse();
    startSocialAuth({ params: { provider: "google" }, query: { mode: "signup" } }, startResponse);
    const authorizationUrl = new URL(startResponse.location);
    const transaction = JSON.parse(startResponse.headers.cookie.value);

    assert.equal(startResponse.statusCode, 302);
    assert.equal(authorizationUrl.searchParams.get("code_challenge_method"), "S256");
    assert.ok(authorizationUrl.searchParams.get("code_challenge"));
    assert.equal(authorizationUrl.searchParams.get("state"), transaction.state);
    assert.equal(startResponse.headers.cookie.options.httpOnly, true);

    const callbackResponse = makeResponse();
    await finishSocialAuth(
      {
        params: { provider: "google" },
        headers: {
          cookie: `${startResponse.headers.cookie.name}=${encodeURIComponent(
            startResponse.headers.cookie.value
          )}`,
        },
        query: { state: transaction.state, code: "authorization-code" },
      },
      callbackResponse
    );

    assert.equal(createdUser.email, "new.member@example.com");
    assert.equal(createdUser.role, "Developer");
    assert.ok(createdUser.workspaceId);
    assert.equal(callbackResponse.statusCode, 303);

    const ticket = new URLSearchParams(
      new URL(callbackResponse.location).hash.slice(1)
    ).get("ticket");
    assert.equal(
      storedTicket.tokenHash,
      crypto.createHash("sha256").update(ticket).digest("hex")
    );
    const exchangeResponse = makeResponse();
    await exchangeSocialAuthTicket({ body: { ticket } }, exchangeResponse, (error) => {
      throw error;
    });

    assert.equal(exchangeResponse.statusCode, 200);
    assert.equal(exchangeResponse.body.user.email, "new.member@example.com");

    const secondExchangeResponse = makeResponse();
    await exchangeSocialAuthTicket(
      { body: { ticket } },
      secondExchangeResponse,
      (error) => {
        secondExchangeResponse.error = error;
      }
    );
    assert.equal(secondExchangeResponse.statusCode, 401);
    assert.match(secondExchangeResponse.error.message, /expired/i);
  } finally {
    process.env = originalEnvironment;
    global.fetch = originalFetch;
    User.findOne = originalFindOne;
    User.findById = originalFindById;
    User.create = originalCreate;
    SocialAuthTicket.create = originalTicketCreate;
    SocialAuthTicket.findOneAndDelete = originalFindOneAndDelete;
  }
});

test("social OAuth callback rejects a mismatched state before contacting the provider", async () => {
  const originalEnvironment = { ...process.env };
  const originalFetch = global.fetch;
  let fetchCalled = false;
  Object.assign(process.env, {
    APP_URL: "https://curecode.example",
    GOOGLE_OAUTH_CLIENT_ID: "google-client",
    GOOGLE_OAUTH_CLIENT_SECRET: "google-secret",
    NODE_ENV: "test",
  });
  delete process.env.OAUTH_CALLBACK_BASE_URL;
  global.fetch = async () => {
    fetchCalled = true;
    throw new Error("OAuth should not continue after a state mismatch");
  };

  try {
    const startResponse = makeResponse();
    startSocialAuth({ params: { provider: "google" }, query: { mode: "login" } }, startResponse);
    const cookie = startResponse.headers.cookie;
    const callbackResponse = makeResponse();

    await finishSocialAuth(
      {
        params: { provider: "google" },
        headers: { cookie: `${cookie.name}=${encodeURIComponent(cookie.value)}` },
        query: { state: "attacker-controlled-state", code: "authorization-code" },
      },
      callbackResponse
    );

    assert.equal(fetchCalled, false);
    assert.match(callbackResponse.location, /error=failed/);
  } finally {
    process.env = originalEnvironment;
    global.fetch = originalFetch;
  }
});
