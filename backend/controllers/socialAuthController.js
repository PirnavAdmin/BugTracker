const crypto = require("crypto");
const User = require("../models/User");
const SocialAuthTicket = require("../models/SocialAuthTicket");
const asyncHandler = require("../utils/asyncHandler");
const { createWorkspaceId } = require("../utils/workspace");
const { getEmailValidationError } = require("../utils/emailValidation");
const { buildAuthPayload } = require("./authController");

const STATE_TTL_MS = 10 * 60 * 1000;
const TICKET_TTL_MS = 60 * 1000;
const COOKIE_PREFIX = "curecode_oauth_";
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

const providerConfiguration = {
  google: {
    clientId: () => process.env.GOOGLE_OAUTH_CLIENT_ID,
    clientSecret: () => process.env.GOOGLE_OAUTH_CLIENT_SECRET,
    authorizationEndpoint: () => "https://accounts.google.com/o/oauth2/v2/auth",
    tokenEndpoint: () => "https://oauth2.googleapis.com/token",
    scopes: ["openid", "email", "profile"],
  },
  github: {
    clientId: () => process.env.GITHUB_OAUTH_CLIENT_ID,
    clientSecret: () => process.env.GITHUB_OAUTH_CLIENT_SECRET,
    authorizationEndpoint: () => "https://github.com/login/oauth/authorize",
    tokenEndpoint: () => "https://github.com/login/oauth/access_token",
    scopes: ["read:user", "user:email"],
  },
  microsoft: {
    clientId: () => process.env.MICROSOFT_OAUTH_CLIENT_ID,
    clientSecret: () => process.env.MICROSOFT_OAUTH_CLIENT_SECRET,
    authorizationEndpoint: () =>
      `https://login.microsoftonline.com/${getMicrosoftTenant()}/oauth2/v2.0/authorize`,
    tokenEndpoint: () =>
      `https://login.microsoftonline.com/${getMicrosoftTenant()}/oauth2/v2.0/token`,
    scopes: ["openid", "email", "profile", "User.Read"],
  },
};

const getMicrosoftTenant = () => {
  const tenant = String(process.env.MICROSOFT_OAUTH_TENANT_ID || "common").trim();
  return /^[A-Za-z0-9.-]+$/.test(tenant) ? tenant : "common";
};

const getMode = (mode) => (mode === "signup" ? "signup" : "login");
const getCookieName = (provider) => `${COOKIE_PREFIX}${provider}`;
const getCookiePath = (provider) => `/api/auth/oauth/${provider}`;
const hashValue = (value) => crypto.createHash("sha256").update(value).digest("hex");
const toBase64Url = (value) => Buffer.from(value).toString("base64url");
const createRedirectUri = (provider) => {
  const configuredBase =
    process.env.OAUTH_CALLBACK_BASE_URL || process.env.APP_URL || "http://localhost:3000";
  const baseUrl = new URL(configuredBase);

  if (baseUrl.pathname !== "/" || baseUrl.search || baseUrl.hash) {
    throw new Error("OAuth callback base URL must be an origin without a path");
  }

  return `${baseUrl.origin}/api/auth/oauth/${provider}/callback`;
};

const getFrontendUrl = (pathname = "/auth/callback") => {
  const configuredBase = process.env.APP_URL || "http://localhost:3000";
  const baseUrl = new URL(configuredBase);
  return new URL(pathname, baseUrl).toString();
};

const buildFrontendCallback = ({ error, mode, ticket } = {}) => {
  const callbackUrl = new URL(getFrontendUrl());
  if (error) callbackUrl.searchParams.set("error", error);
  if (mode) callbackUrl.searchParams.set("mode", getMode(mode));
  if (ticket) callbackUrl.hash = `ticket=${encodeURIComponent(ticket)}`;
  return callbackUrl.toString();
};

const parseCookie = (header = "", name) => {
  const cookie = String(header)
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));

  if (!cookie) return null;

  try {
    return JSON.parse(decodeURIComponent(cookie.slice(name.length + 1)));
  } catch {
    return null;
  }
};

const isSameState = (left = "", right = "") => {
  const leftBuffer = Buffer.from(String(left));
  const rightBuffer = Buffer.from(String(right));
  return (
    leftBuffer.length === rightBuffer.length &&
    leftBuffer.length > 0 &&
    crypto.timingSafeEqual(leftBuffer, rightBuffer)
  );
};

const getOAuthConfig = (provider) => {
  const configuration = providerConfiguration[provider];
  if (!configuration) return null;
  const clientId = configuration.clientId();
  const clientSecret = configuration.clientSecret();
  if (!clientId || !clientSecret) return null;

  return {
    ...configuration,
    clientId,
    clientSecret,
    redirectUri: createRedirectUri(provider),
  };
};

const requestOAuthJson = async (url, options) => {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(10_000),
  });
  const responseBody = await response.json().catch(() => null);

  if (!response.ok || !responseBody) {
    const error = new Error("OAuth provider request failed");
    error.status = response.status;
    throw error;
  }

  return responseBody;
};

const exchangeAuthorizationCode = async ({
  provider,
  configuration,
  code,
  verifier,
}) => {
  const parameters = new URLSearchParams({
    client_id: configuration.clientId,
    client_secret: configuration.clientSecret,
    code,
    redirect_uri: configuration.redirectUri,
    grant_type: "authorization_code",
    code_verifier: verifier,
  });

  const token = await requestOAuthJson(configuration.tokenEndpoint(), {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: parameters,
  });

  if (!token.access_token) {
    throw new Error(`OAuth ${provider} response did not include an access token`);
  }

  return token.access_token;
};

const getProviderIdentity = async ({ provider, configuration, accessToken }) => {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    Accept: "application/json",
  };

  if (provider === "google") {
    const profile = await requestOAuthJson(
      "https://openidconnect.googleapis.com/v1/userinfo",
      { headers }
    );
    if (profile.email_verified !== true) {
      throw new Error("The Google account does not have a verified email");
    }
    return { email: profile.email, name: profile.name };
  }

  if (provider === "github") {
    headers["User-Agent"] = "CureCode";
    headers["X-GitHub-Api-Version"] = "2022-11-28";
    const [profile, emails] = await Promise.all([
      requestOAuthJson("https://api.github.com/user", { headers }),
      requestOAuthJson("https://api.github.com/user/emails", { headers }),
    ]);
    const primaryEmail = emails.find((entry) => entry.primary && entry.verified);
    if (!primaryEmail) {
      throw new Error("The GitHub account does not have a verified primary email");
    }
    return { email: primaryEmail.email, name: profile.name || profile.login };
  }

  const profile = await requestOAuthJson(
    "https://graph.microsoft.com/v1.0/me?$select=displayName,mail,userPrincipalName",
    { headers }
  );
  return {
    email: profile.mail || profile.userPrincipalName,
    name: profile.displayName,
  };
};

const redirectWithError = (res, error, mode = "login") =>
  res.redirect(303, buildFrontendCallback({ error, mode }));

const startSocialAuth = (req, res) => {
  const provider = String(req.params.provider || "").toLowerCase();
  const mode = getMode(req.query.mode);
  let configuration;

  try {
    configuration = getOAuthConfig(provider);
  } catch (error) {
    console.error(`[oauth] Invalid ${provider} callback configuration:`, error.message);
    return redirectWithError(res, "not_configured", mode);
  }

  if (!configuration) return redirectWithError(res, "not_configured", mode);

  const state = crypto.randomBytes(32).toString("base64url");
  const verifier = crypto.randomBytes(48).toString("base64url");
  const transaction = {
    state,
    verifier,
    mode,
    expiresAt: Date.now() + STATE_TTL_MS,
  };
  const authorizationUrl = new URL(configuration.authorizationEndpoint());
  authorizationUrl.searchParams.set("client_id", configuration.clientId);
  authorizationUrl.searchParams.set("redirect_uri", configuration.redirectUri);
  authorizationUrl.searchParams.set("response_type", "code");
  authorizationUrl.searchParams.set("scope", configuration.scopes.join(" "));
  authorizationUrl.searchParams.set("state", state);
  authorizationUrl.searchParams.set(
    "code_challenge",
    toBase64Url(crypto.createHash("sha256").update(verifier).digest())
  );
  authorizationUrl.searchParams.set("code_challenge_method", "S256");
  if (provider === "microsoft") authorizationUrl.searchParams.set("response_mode", "query");

  res.cookie(getCookieName(provider), JSON.stringify(transaction), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: STATE_TTL_MS,
    path: getCookiePath(provider),
  });
  return res.redirect(302, authorizationUrl.toString());
};

const finishSocialAuth = async (req, res) => {
  const provider = String(req.params.provider || "").toLowerCase();
  const cookieName = getCookieName(provider);
  const mode = getMode(
    parseCookie(req.headers.cookie, cookieName)?.mode
  );
  const transaction = parseCookie(req.headers.cookie, cookieName);
  res.clearCookie(cookieName, { path: getCookiePath(provider) });

  if (
    !transaction ||
    transaction.expiresAt < Date.now() ||
    !isSameState(transaction.state, req.query.state)
  ) {
    return redirectWithError(res, "failed", mode);
  }

  const intent = getMode(transaction.mode);
  if (req.query.error) {
    return redirectWithError(
      res,
      req.query.error === "access_denied" ? "cancelled" : "failed",
      intent
    );
  }
  if (typeof req.query.code !== "string" || !BASE64URL_PATTERN.test(transaction.verifier)) {
    return redirectWithError(res, "failed", intent);
  }

  try {
    const configuration = getOAuthConfig(provider);
    if (!configuration) return redirectWithError(res, "not_configured", intent);

    const accessToken = await exchangeAuthorizationCode({
      provider,
      configuration,
      code: req.query.code,
      verifier: transaction.verifier,
    });
    const identity = await getProviderIdentity({
      provider,
      configuration,
      accessToken,
    });
    const email = String(identity.email || "").trim().toLowerCase();
    const emailError = getEmailValidationError(email);

    if (emailError) throw new Error("The social account did not provide a valid email");

    let user = await User.findOne({ email });
    if (intent === "signup" && user) {
      return redirectWithError(res, "account_exists", intent);
    }
    if (intent === "login" && !user) {
      return redirectWithError(res, "account_not_found", intent);
    }

    if (!user) {
      const name =
        String(identity.name || email.split("@")[0])
          .trim()
          .slice(0, 120) || email.split("@")[0];
      try {
        user = await User.create({
          name,
          email,
          password: crypto.randomBytes(48).toString("base64url"),
          role: "Developer",
          workspaceId: createWorkspaceId(),
        });
      } catch (error) {
        if (error?.code === 11000) {
          return redirectWithError(res, "account_exists", intent);
        }
        throw error;
      }
    }

    const ticket = crypto.randomBytes(32).toString("base64url");
    await SocialAuthTicket.create({
      tokenHash: hashValue(ticket),
      userId: user._id,
      expiresAt: new Date(Date.now() + TICKET_TTL_MS),
    });
    return res.redirect(303, buildFrontendCallback({ ticket }));
  } catch (error) {
    console.error(`[oauth] ${provider} sign-in failed:`, error.message);
    return redirectWithError(res, "failed", intent);
  }
};

const exchangeSocialAuthTicket = asyncHandler(async (req, res) => {
  const ticket = typeof req.body.ticket === "string" ? req.body.ticket : "";
  if (!BASE64URL_PATTERN.test(ticket) || ticket.length < 40) {
    res.status(401);
    throw new Error("This sign-in link has expired. Please try again.");
  }

  const storedTicket = await SocialAuthTicket.findOneAndDelete({
    tokenHash: hashValue(ticket),
    expiresAt: { $gt: new Date() },
  });
  if (!storedTicket) {
    res.status(401);
    throw new Error("This sign-in link has expired. Please try again.");
  }

  const user = await User.findById(storedTicket.userId);
  if (!user) {
    res.status(401);
    throw new Error("The account for this sign-in link no longer exists.");
  }

  res.status(200).json(await buildAuthPayload(user));
});

module.exports = {
  exchangeSocialAuthTicket,
  finishSocialAuth,
  startSocialAuth,
};
