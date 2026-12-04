import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";
import { transformSync } from "@swc/core";
import * as React from "react";
import { QueryClient } from "@tanstack/react-query";
import * as roles from "../src/lib/roles.js";
import * as navigation from "../src/lib/auth-navigation.js";

const require = createRequire(import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const noop = () => {};
const storage = () => {
  const values = new Map();
  return { getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)), removeItem: (key) => values.delete(key) };
};
const load = (source, mocks, globals = {}) => {
  const module = { exports: {} };
  const code = transformSync(source.replaceAll("import.meta.env", "({})"), {
    jsc: { target: "es2022", parser: { syntax: "ecmascript", jsx: true },
      transform: { react: { runtime: "automatic" } } }, module: { type: "commonjs" },
  }).code;
  vm.runInNewContext(code, { module, exports: module.exports, console, URLSearchParams,
    Event, ...globals, require: (id) => mocks[id] ?? require(id) });
  return module.exports;
};
const createHooks = () => {
  const slots = [];
  let index = 0;
  let effects = [];
  const memo = (factory, deps) => {
    const i = index++;
    if (!slots[i] || deps.some((dep, n) => dep !== slots[i].deps[n])) {
      slots[i] = { value: factory(), deps };
    }
    return slots[i].value;
  };
  return {
    begin: () => { index = 0; effects = []; },
    flush: () => effects.forEach((effect) => effect()),
    react: { ...React,
      useState: (initial) => {
        const i = index++;
        if (!(i in slots)) slots[i] = typeof initial === "function" ? initial() : initial;
        return [slots[i], (value) => { slots[i] = typeof value === "function" ? value(slots[i]) : value; }];
      },
      useRef: (initial) => memo(() => ({ current: initial }), []),
      useMemo: memo,
      useCallback: (callback, deps) => memo(() => callback, deps),
      useEffect: (effect, deps) => {
        memo(() => { effects.push(effect); return null; }, deps);
      },
    },
  };
};
const loginFixture = (page, location) => {
  const hooks = createHooks();
  const mutations = [];
  const moves = [];
  const sessions = [];
  const stub = new Proxy({}, { get: () => noop });
  const Component = load(read(`../src/pages/${page}.jsx`), {
    react: hooks.react,
    "@tanstack/react-query": { useMutation: (config) => { mutations.push(config); return { reset: noop }; } },
    "react-router-dom": { useLocation: () => location, useNavigate: () => (...args) => moves.push(args), Link: "a" },
    "lucide-react": stub, "@/assets/pirnav-logo.png": "logo.png",
    "@/components/shared/UserAvatar": "span", "@/components/ui/button": { Button: "button" },
    "@/components/ui/input": { Input: "input" }, "@/hooks/use-auth": { useAuth: () => ({ setAuthSession: (...args) => sessions.push(args) }) },
    "@/lib/roles": roles, "@/lib/api": stub, "@/lib/utils": { cn: (...items) => items.filter(Boolean).join(" ") },
    "@/lib/emailValidation": stub, "@/lib/session": { clearRememberedLogin: noop, readRememberedLogin: () => null, writeRememberedLogin: noop },
    "@/lib/passwordValidation": { getPasswordStrength: () => ({}), getPasswordValidationError: () => "" },
  }).default;
  hooks.begin();
  Component({});
  return { success: mutations[0].onSuccess, moves, sessions };
};

for (const role of roles.WORKSPACE_ROLE_OPTIONS) {
  test(`${role}: both login screens ignore previous modules and replace login history`, () => {
    for (const page of ["LoginPage", "AuthPage"]) {
      for (const previous of ["/projects?tab=teams", "/reports", "/chat", "/tasks"]) {
        const fixture = loginFixture(page, { pathname: page === "AuthPage" ? "/admin" : "/login",
          search: `?redirect=${encodeURIComponent(previous)}&plan=pro`, hash: "", state: { from: previous, returnTo: previous } });
        const data = { token: "new-token", user: { _id: "new-user", role } };
        fixture.success(data, { currentMode: "login", payload: {} });
        assert.equal(fixture.sessions[0][1].freshLogin, true);
        assert.equal(fixture.moves.length, 1);
        assert.equal(fixture.moves[0][0], roles.getDashboardPathByRole(role));
        assert.equal(fixture.moves[0][1].replace, true);
        assert.equal(fixture.moves[0][1].state, null);
      }
    }
  });
}

test("admin-default login also uses the role dashboard and replaces stale redirect state", () => {
  const fixture = loginFixture("AuthPage", { pathname: "/admin", search: "?redirect=/projects", hash: "", state: { returnTo: "/chat" } });
  fixture.success({ token: "admin", user: { _id: "admin", role: roles.ROLE_ADMIN } }, { currentMode: "admin-default", payload: {} });
  assert.equal(fixture.sessions[0][1].freshLogin, true);
  assert.equal(fixture.moves[0][0], roles.getDashboardPathByRole(roles.ROLE_ADMIN));
  assert.equal(fixture.moves[0][1].replace, true);
  assert.equal(fixture.moves[0][1].state, null);
});

test("inactivity logout preserves the expiry notice without retaining a module redirect", () => {
  const hooks = createHooks();
  const moves = [];
  let logouts = 0;
  const tracker = load(read("../src/components/presence/ActivityTracker.jsx"), {
    react: hooks.react,
    "react-router-dom": { useNavigate: () => (...args) => moves.push(args) },
    "@/hooks/use-auth": { useAuth: () => ({ token: "expired", rememberMe: false, logout: () => logouts++ }) },
    "@/context/PresenceContext": { usePresence: () => ({ markActive: noop, markIdle: noop, markOffline: noop }) },
    "@/lib/session": { clearLastActivity: noop, getInactivityTimeoutMs: () => 100, isSessionInactive: () => true },
  }).default;
  hooks.begin(); tracker(); hooks.flush();
  assert.equal(logouts, 1);
  assert.equal(moves[0][0], "/login?reason=inactivity");
  assert.equal(moves[0][1].replace, true);
  assert.equal(moves[0][1].state, null);
});

const guardFixture = (auth, location = { pathname: "/tasks", search: "" }, permissions = null) => {
  const source = read("../src/App.jsx");
  const guards = source.slice(source.indexOf("const ProtectedRoute ="), source.indexOf("const LegacyDashboardRedirect ="));
  return load(`const {Navigate,useLocation}=require("router"); const {useAuth,useScreenPermissions,ModuleFallback}=require("hooks");
    const {getDashboardPathByRole,getFirstAllowedPathByRole,isScreenAllowed,SCREEN_PERMISSION_ROLES}=require("roles");
    ${guards}\n exports.ProtectedRoute=ProtectedRoute; exports.PublicRoute=PublicRoute;`, {
    router: { Navigate: "navigate", useLocation: () => location }, roles,
    hooks: { useAuth: () => auth, useScreenPermissions: () => ({ data: permissions, isLoading: false }), ModuleFallback: "loading" },
  });
};

test("guards preserve authorized module refresh, reject signed-out Back, and settle at every role dashboard", () => {
  for (const role of roles.WORKSPACE_ROLE_OPTIONS) {
    const auth = { isAuthenticated: true, role, user: { _id: "second-user" } };
    const guards = guardFixture(auth, { pathname: "/login", search: "?redirect=/chat" });
    const landing = guards.PublicRoute({ children: "login" });
    assert.equal(landing.props.to, roles.getDashboardPathByRole(role));
    assert.equal(landing.props.replace, true);
    const dashboard = guardFixture(auth, { pathname: landing.props.to });
    assert.equal(dashboard.ProtectedRoute({ children: "dashboard", roles: [role], screenId: "dashboard" }), "dashboard");
    for (const pathname of ["/tasks", "/stories", "/chat", "/reports"]) {
      assert.equal(guardFixture(auth, { pathname }).ProtectedRoute({ children: "module", screenId: pathname.slice(1) }), "module");
      const signedOut = guardFixture({ isAuthenticated: false }, { pathname }).ProtectedRoute({ children: "private" });
      assert.equal(signedOut.props.to, "/login");
      assert.equal(signedOut.props.replace, true);
      assert.equal(signedOut.props.state, null);
    }
  }
});

test("role and screen denials still enforce existing permission fallbacks", () => {
  const auth = { isAuthenticated: true, role: roles.ROLE_DEVELOPER, user: { _id: "dev" } };
  const guards = guardFixture(auth, { pathname: "/admin/dashboard" });
  assert.equal(guards.ProtectedRoute({ roles: [roles.ROLE_ADMIN], children: "private" }).props.to, "/dev/dashboard");
  const denied = { [roles.ROLE_DEVELOPER]: ["tasks"] };
  assert.equal(guardFixture(auth, { pathname: "/dev/dashboard" }, denied)
    .ProtectedRoute({ screenId: "dashboard", children: "private" }).props.to, "/tasks");
});

test("targeted navigation cleanup preserves remembered login, preferences and platform session", () => {
  globalThis.window = { localStorage: storage(), sessionStorage: storage() };
  for (const target of [window.localStorage, window.sessionStorage]) {
    for (const key of ["jira-report-last-path", "curecode_remembered_login", "curecode-theme", "platform_session", "unrelated"]) target.setItem(key, "retained");
  }
  navigation.clearAccountNavigation();
  for (const target of [window.localStorage, window.sessionStorage]) {
    assert.equal(target.getItem("jira-report-last-path"), null);
    for (const key of ["curecode_remembered_login", "curecode-theme", "platform_session", "unrelated"]) assert.equal(target.getItem(key), "retained");
  }
});

test("account cache reset cancels old requests and keeps separate platform data", async () => {
  const client = new QueryClient();
  client.setQueryData(["projects"], ["old-account-project"]);
  client.setQueryData(["platform-company"], "platform-value");
  let resolve;
  const pending = client.fetchQuery({ queryKey: ["issues"], queryFn: () => new Promise((yes) => { resolve = yes; }) }).catch(noop);
  navigation.clearAccountQueries(client);
  client.setQueryData(["projects"], ["new-account-project"]);
  resolve(["old-account-issue"]);
  await pending;
  assert.equal(client.getQueryData(["issues"]), undefined);
  assert.deepEqual(client.getQueryData(["projects"]), ["new-account-project"]);
  assert.equal(client.getQueryData(["platform-company"]), "platform-value");
  client.clear();
});

test("a late unauthorized response cannot invalidate a newer account token", () => {
  assert.equal(navigation.shouldClearSessionAfterUnauthorized("Bearer old", { token: "new" }), false);
  assert.equal(navigation.shouldClearSessionAfterUnauthorized(undefined, { token: "new" }), false);
  assert.equal(navigation.shouldClearSessionAfterUnauthorized("Bearer new", { token: "new" }), true);
  assert.equal(navigation.shouldClearSessionAfterUnauthorized("Bearer old", null), true);
});

test("AuthProvider resets each account boundary but preserves same-session refresh and profile updates", () => {
  const hooks = createHooks();
  const events = new Map();
  const moves = [];
  const cleared = [];
  let stored = { token: "restored", user: { _id: "old", role: roles.ROLE_ADMIN } };
  let currentUser;
  const fakeWindow = { localStorage: storage(), sessionStorage: storage(), dispatchEvent: noop,
    addEventListener: (name, fn) => events.set(name, fn), removeEventListener: noop };
  const navigate = (...args) => moves.push(args);
  const client = new QueryClient();
  const provider = load(read("../src/context/AuthContext.jsx"), {
    react: hooks.react, "@tanstack/react-query": { useQueryClient: () => client, useQuery: () => ({ data: currentUser }) },
    "react-router-dom": { useNavigate: () => navigate },
    "@/lib/session": { readStoredSession: () => stored, writeStoredSession: (value) => { stored = value; },
      clearStoredSession: () => { stored = null; }, AUTH_SESSION_CLEARED_EVENT: "session-cleared" },
    "@/lib/api": { fetchCurrentUser: noop }, "@/lib/roles": roles,
    "@/lib/socket": { disconnectChatSocket: () => cleared.push("socket") },
    "@/lib/chatStore": { useChatStore: { getState: () => ({ setCurrentUserId: (id) => cleared.push(id) }) } },
    "@/lib/auth-navigation": { ...navigation, clearAccountNavigation: () => cleared.push("navigation") },
  }, { window: fakeWindow, localStorage: fakeWindow.localStorage }).AuthProvider;
  const render = () => { hooks.begin(); const value = provider({ children: null }).props.value; hooks.flush(); return value; };
  let auth = render();
  assert.equal(moves.length, 0, "restoring an existing session must not navigate away from its module");
  assert.equal(cleared.length, 0);
  client.setQueryData(["projects"], "old-private-content");
  auth.setAuthSession({ ...stored, user: { ...stored.user, name: "Updated profile" } });
  auth = render();
  assert.equal(client.getQueryData(["projects"]), "old-private-content", "profile updates retain the session cache");
  for (const role of roles.WORKSPACE_ROLE_OPTIONS) {
    for (const account of ["first", "second"]) {
      client.setQueryData(["projects"], "previous-private-content");
      auth.logout();
      auth = render();
      assert.equal(auth.isAuthenticated, false);
      assert.equal(stored, null);
      assert.equal(moves.at(-1)[0], "/login");
      assert.equal(moves.at(-1)[1].replace, true);
      assert.equal(client.getQueryData(["projects"]), undefined);
      auth.setAuthSession({ token: `${role}-${account}`, user: { _id: `${role}-${account}`, role } }, { freshLogin: true });
      auth = render();
      assert.equal(auth.role, role);
      assert.equal(auth.dashboardPath, roles.getDashboardPathByRole(role));
      currentUser = { _id: "old", role: roles.ROLE_ADMIN };
      render();
      assert.equal(render().role, role, "a delayed /me response from another account must be ignored");
      currentUser = undefined;
    }
  }
  events.get("session-cleared")();
  auth = render();
  assert.equal(auth.isAuthenticated, false);
  assert.ok(cleared.includes("socket"));
  assert.ok(cleared.includes(""), "chat state is reset on logout");
  client.clear();
});
