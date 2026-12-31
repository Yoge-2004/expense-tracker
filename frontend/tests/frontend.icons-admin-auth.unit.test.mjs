/**
 * @module tests/frontend.icons-admin-auth.unit
 * @description Unit tests for SVG icon/category metadata resolution, AdminService governance
 * gateway contracts, and AuthService login/OAuth/passkey/recovery flows.
 * Run with: node --test frontend/tests/frontend.icons-admin-auth.unit.test.mjs
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_JS = path.resolve(__dirname, "../js");

const dataUrlCache = new Map();
async function toDataUrl(absPath) {
  const norm = path.resolve(absPath);
  if (dataUrlCache.has(norm)) return dataUrlCache.get(norm);
  let src = fs.readFileSync(norm, "utf8");
  const dir = path.dirname(norm);
  for (const m of [...src.matchAll(/(from\s+["'])(\.\.?\/[^"']+)(["'])/g)]) {
    const depUrl = await toDataUrl(path.resolve(dir, m[2]));
    src = src.replace(m[0], `${m[1]}${depUrl}${m[3]}`);
  }
  const url = `data:text/javascript;base64,${Buffer.from(src, "utf8").toString("base64")}`;
  dataUrlCache.set(norm, url);
  return url;
}

async function loadBrowserEsm(relPath) {
  return import(await toDataUrl(path.resolve(FE_JS, relPath)));
}

const { UI_ICONS, getCategoryMeta } = await loadBrowserEsm("core/icons.js");
const { AdminService } = await loadBrowserEsm("services/admin-service.js");
const { AuthService } = await loadBrowserEsm("services/auth-service.js");

function makeHttpSpy(responder = async () => ({ ok: true })) {
  const calls = [];
  const rec = (method) => (url, body, headers) => {
    calls.push({ method, url, body, headers });
    return responder(method, url, body, headers);
  };
  return {
    calls,
    get: rec("GET"),
    post: rec("POST"),
    put: rec("PUT"),
    patch: rec("PATCH"),
    del: rec("DEL"),
    download: rec("DOWNLOAD"),
    downloadPost: rec("DOWNLOAD_POST"),
  };
}

function makeSessionSpy() {
  const saved = [];
  let cleared = 0;
  return {
    saved,
    get cleared() { return cleared; },
    save(res, opts) { saved.push({ res, opts }); },
    clear() { cleared += 1; },
  };
}

test("icons: exports UI SVG set and resolves exact, income, expense, and fallback category meta", () => {
  assert.ok(Object.keys(UI_ICONS).length >= 10);
  assert.ok(UI_ICONS.overview.includes("<svg"));

  assert.equal(getCategoryMeta("food").color, "#d47551");
  assert.equal(getCategoryMeta("OTHER", "Monthly payroll", true).color, "#5fa36c");
  assert.equal(getCategoryMeta("OTHER", "Consulting gig", true).color, "#3d9e9a");
  assert.equal(getCategoryMeta("OTHER", "Stock dividend", true).color, "#c9a66b");
  assert.equal(getCategoryMeta("OTHER", "Misc payout", true).color, "#5fa36c");

  assert.equal(getCategoryMeta("MISC", "Morning coffee").color, "#d47551");
  assert.equal(getCategoryMeta("MISC", "Fresh mart").color, "#7fa86d");
  assert.equal(getCategoryMeta("MISC", "Flight ticket").color, "#4e7fb8");
  assert.equal(getCategoryMeta("MISC", "House lease").color, "#b58e58");
  assert.equal(getCategoryMeta("MISC", "Spotify plan").color, "#7e78b8");
  assert.equal(getCategoryMeta("MISC", "City gym").color, "#4da38b");
  assert.equal(getCategoryMeta("MISC", "Online course").color, "#5c80bc");
  assert.equal(getCategoryMeta("", "").color, "#8c9aa0");
});

test("AdminService: routes governance, moderation, ML feedback, resilience, and sync calls", async () => {
  const http = makeHttpSpy();
  const svc = new AdminService(http);

  await svc.summary();
  await svc.mePermissions();
  await svc.trends();
  await svc.purgeCache();
  await svc.users();
  await svc.userDetails(7);
  await svc.createUser({ email: "a@b.com" });
  await svc.setUserStatus(7, true);
  await svc.setUserStatus(7, false);
  await svc.setRole(7, "admin", "1234");
  await svc.setRole(7, "");
  await svc.resetPinLockout(7);
  await svc.revokeSessions(7);
  await svc.deleteUser(7, "9999");
  await svc.deleteUser(7);
  await svc.expenses();
  await svc.incomes();
  await svc.exportJson("1234");
  await svc.triggerSnapshot();
  await svc.dbSnapshot("1234");
  await svc.auditLogs();
  await svc.exportAuditLogs();
  await svc.mlStats();
  await svc.pendingFeedback();
  await svc.mlRetrain("1234");
  await svc.reviewFeedback(3, "accepted");
  await svc.reviewFeedback(3, "nope");
  await svc.reviewFeedback(3, true);
  await svc.reviewFeedback(3, false);
  await svc.testPrediction("Uber ride");
  await svc.retrainLogs();
  await svc.systemLogs();
  await svc.telemetry();
  await svc.resilienceStatus();
  await svc.dbState();
  await svc.hfBackup("1234");
  await svc.broadcast("Hi", "Body", "1234", "ADMINS", "/admin");
  await svc.broadcast("Hi", "Body");
  await svc.syncHfStatus();
  await svc.syncPushHf();
  await svc.syncPullHf();

  assert.equal(http.calls.length, 41);
  const statusOff = http.calls.find((c) => c.url === "/api/admin/users/7/status" && c.body.enabled === false);
  assert.equal(statusOff.body.accountLocked, true);
  const roleCall = http.calls.find((c) => c.url === "/api/admin/users/7/role" && c.body.role === "ROLE_ADMIN");
  assert.equal(roleCall.body.stepUpPin, "1234");
  const delCall = http.calls.find((c) => c.method === "DEL" && c.headers["X-Step-Up-Pin"] === "9999");
  assert.ok(delCall);
  const decisions = http.calls.filter((c) => c.url === "/api/admin/ml/feedback/3/review").map((c) => c.body.decision);
  assert.deepEqual(decisions, ["approved", "dismissed", "approved", "dismissed"]);
});

test("AuthService: covers login, Google OAuth, register auto-login, recovery, and logout", async () => {
  const http = makeHttpSpy(async (method, url) => {
    if (url === "/api/auth/register") return { email: "new@user.com" };
    if (url === "/api/auth/logout") throw new Error("network down");
    return { token: "jwt-1", userId: 42 };
  });
  const session = makeSessionSpy();
  const svc = new AuthService(http, session);

  await svc.getConfig();
  await svc.getSession();
  await svc.checkUsername("a b");
  assert.equal(http.calls.at(-1).url, "/api/users/check-username?username=a%20b");

  await svc.login("u@e.com", "pw", true);
  await svc.googleOAuth("gid", false);
  await svc.register({ email: "new@user.com", password: "pw" }, true);
  await svc.sendSignupOtp("u@e.com");
  await svc.forgotPassword("u@e.com");
  await svc.resetPassword({ email: "u@e.com", otp: "11", securityPin: "22", newPassword: "np" });
  await svc.passkeyRecoveryStart();
  await svc.passkeyRecoveryFinish("tx", { id: "c" }, "np");
  await svc.logout();

  assert.equal(session.saved.length, 3);
  assert.equal(session.cleared, 1);
  assert.equal(svc._bytesToB64u(svc._b64uToBytes("AQI")), "AQI");
});

test("AuthService opts into HttpOnly sessions only for same-origin browser APIs", async () => {
  const previousWindow = globalThis.window;
  const previousStorage = globalThis.localStorage;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { location: { href: "http://localhost:8080/index.html", origin: "http://localhost:8080", hostname: "localhost", port: "8080", protocol: "http:" } },
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => null, setItem() {}, removeItem() {} },
  });
  try {
    const http = makeHttpSpy(async () => ({ userId: 7, name: "Browser User" }));
    const session = makeSessionSpy();
    await new AuthService(http, session).login("u@example.test", "pw");
    assert.deepEqual(http.calls[0].headers, { "X-Browser-Session": "1" });
    assert.equal(session.saved[0].res.userId, 7);
    assert.equal(session.saved[0].res.token, undefined);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, "window", { configurable: true, value: previousWindow });
    else delete globalThis.window;
    if (previousStorage) Object.defineProperty(globalThis, "localStorage", { configurable: true, value: previousStorage });
    else delete globalThis.localStorage;
  }
});

test("AuthService does not replace stored auth when cookie exchange returns no profile identity", async () => {
  const previousWindow = globalThis.window;
  const previousLocalStorage = globalThis.localStorage;
  const previousSessionStorage = globalThis.sessionStorage;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { location: { href: "http://localhost:5500/index.html", origin: "http://localhost:5500", hostname: "localhost", port: "5500", protocol: "http:" } },
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => null },
  });
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: { getItem: (key) => key === "userId" ? "7" : null },
  });
  try {
    const http = makeHttpSpy(async (_method, url) => (
      url === "/api/auth/login" ? { token: "legacy-jwt", userId: 7 } : {}
    ));
    const session = makeSessionSpy();
    const auth = new AuthService(http, session);
    await auth.login("u@example.test", "pw", false);
    assert.equal(session.saved.length, 1);
    assert.equal(session.saved[0].res.token, "legacy-jwt");
    assert.equal(session.saved[0].opts.rememberMe, false);
    assert.equal(await auth.migrateLegacySession(), false);
    assert.equal(session.saved.length, 1);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, "window", { configurable: true, value: previousWindow });
    else delete globalThis.window;
    if (previousLocalStorage) Object.defineProperty(globalThis, "localStorage", { configurable: true, value: previousLocalStorage });
    else delete globalThis.localStorage;
    if (previousSessionStorage) Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: previousSessionStorage });
    else delete globalThis.sessionStorage;
  }
});

test("AuthService: passkeyLogin handles unsupported browser, errors, cancellation, and success", async () => {
  const prevWin = globalThis.window;
  const prevNav = globalThis.navigator;
  const http = makeHttpSpy(async (_m, url) => {
    if (url === "/api/webauthn/login/options") {
      return { transactionId: "tx-1", publicKey: { challenge: "AQI", allowCredentials: [] } };
    }
    return { token: "pk-jwt", userId: 9 };
  });
  const session = makeSessionSpy();
  const svc = new AuthService(http, session);

  try {
    globalThis.window = {};
    await assert.rejects(() => svc.passkeyLogin(), /not supported/);

    globalThis.window = { PublicKeyCredential: class {} };
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { credentials: { get: async () => { throw Object.assign(new Error("x"), { name: "NotAllowedError" }); } } },
    });
    await assert.rejects(() => svc.passkeyLogin("u@e.com"), /matched this account/);
    await assert.rejects(() => svc.passkeyLogin(""), /Try entering your email/);

    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { credentials: { get: async () => { throw Object.assign(new Error("x"), { name: "SecurityError" }); } } },
    });
    await assert.rejects(() => svc.passkeyLogin(), /insecure origin/);

    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { credentials: { get: async () => null } },
    });
    await assert.rejects(() => svc.passkeyLogin(), /cancelled/);

    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        credentials: {
          get: async () => ({
            id: "cred-1",
            rawId: new Uint8Array([1, 2]).buffer,
            type: "public-key",
            response: {
              authenticatorData: new Uint8Array([3]).buffer,
              clientDataJSON: new Uint8Array([4]).buffer,
              signature: new Uint8Array([5]).buffer,
            },
          }),
        },
      },
    });
    const res = await svc.passkeyLogin("u@e.com", true);
    assert.equal(res.token, "pk-jwt");
    assert.equal(session.saved.length, 1);
  } finally {
    globalThis.window = prevWin;
    if (prevNav !== undefined) {
      Object.defineProperty(globalThis, "navigator", { configurable: true, value: prevNav });
    }
  }
});
