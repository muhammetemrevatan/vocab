import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  profileMenu,
  avatarPicker,
  AccountPanel,
  Registration,
} from "../src/accounts.ts";
import * as api from "../src/api.ts";
import { passwordSettings, passwordRecoveryForm } from "../src/passwords.ts";
import { tabs } from "../src/views.ts";
import { setLanguage } from "../src/i18n.ts";
test("Android download is localized and rejects non-package responses", async () => {
  storage();
  assert.match(passwordSettings("tester"), /Download for Android/);
  setLanguage("tr");
  assert.match(passwordSettings("tester"), /Android için indir/);
  saved.set("vocab_auth", JSON.stringify({ token: "example" }));
  globalThis.fetch = async () => new Response("<html>login</html>");
  await assert.rejects(api.androidPackage(), /Unexpected package/);
  globalThis.fetch = async (url, opts) => {
    assert.equal(url, "/api/wordbox/android/apk");
    assert.equal(opts.headers.Authorization, "example");
    return new Response("sample", { headers: {
      "Content-Disposition": 'attachment; filename="Vocab-0.3.0.apk"',
      "Content-Type": "application/vnd.android.package-archive",
    } });
  };
  assert.equal((await api.androidPackage()).name, "Vocab-0.3.0.apk");
});

const originalFetch = globalThis.fetch,
  originalStorage = globalThis.localStorage;
const saved = new Map();
function storage() {
  globalThis.localStorage = {
    getItem: (key) => saved.get(key) ?? null,
    setItem: (key, value) => saved.set(key, value),
    removeItem: (key) => saved.delete(key),
  };
}
afterEach(() => {
  globalThis.fetch = originalFetch;
  globalThis.localStorage = originalStorage;
  saved.clear();
  setLanguage("en");
});

test("profile menu contains utility navigation while the primary navigation has four practice tabs", () => {
  setLanguage("en");
  const menu = profileMenu({ role: "user", avatar_id: "cat" }, true);
  for (const tab of ["add", "words", "stats", "guide", "settings"])
    assert.match(menu, new RegExp(`data-tab="${tab}"`));
  assert.match(menu, /data-tab="add" disabled/);
  assert.match(menu, /data-action="logout"/);
  assert.match(menu, /\/avatars\/cat.svg/);
  assert.doesNotMatch(menu, /data-tab="admin"/);
  assert.match(profileMenu({ role: "admin" }, false), /data-tab="admin"/);
  assert.equal((tabs("practice").match(/data-tab=/g) ?? []).length, 4);
  assert.doesNotMatch(tabs("practice"), /data-tab="add"|data-tab="guide"/);
  setLanguage("tr");
  assert.match(profileMenu(null, false), /Profil/);
});

test("avatar selection exposes exactly ten bundled characters and never offers photo upload", () => {
  const picker = avatarPicker("owl");
  assert.equal((picker.match(/type="radio"/g) ?? []).length, 10);
  assert.match(picker, /value="owl" checked/);
  assert.doesNotMatch(picker, /type="file"|https:/);
  assert.doesNotMatch(
    profileMenu({ avatar_id: '"><script>bad</script>' }, false),
    /<script>/,
  );
});

test("registration asks only for credentials, an avatar and optional starter definitions", () => {
  const registration = new Registration();
  registration.options = {
    avatars: [],
    starterCount: 2978,
    minimumPasswordLength: 12,
  };
  const markup = registration.view();
  assert.match(markup, /name="username"/);
  assert.doesNotMatch(markup, /type="email"|name="email"/);
  assert.match(markup, /autocomplete="new-password"/);
  assert.match(markup, /minlength="12"/);
  assert.match(markup, /2978/);
  assert.doesNotMatch(
    markup,
    /name="(?:name|surname|phone|birthdate)"|type="file"/,
  );
  registration.success = true;
  assert.match(registration.view(), /admin approval/);
  assert.doesNotMatch(registration.view(), /type="password"/);
});

test("pending login explains approval and never stores a usable token", async () => {
  storage();
  setLanguage("en");
  globalThis.fetch = async () =>
    Response.json(
      { code: "approval_required", message: "pending" },
      { status: 403 },
    );
  await assert.rejects(
    () => api.login("waiting@example.test", "valid-test-password"),
    /awaiting admin approval/,
  );
  assert.equal(api.currentUser(), null);
});

test("account refresh records server role and avatar only for the matching signed-in identity", async () => {
  storage();
  saved.set(
    "vocab_auth",
    JSON.stringify({
      token: "test-token",
      record: { id: "one", email: "one@example.test", role: "admin" },
    }),
  );
  globalThis.fetch = async () =>
    Response.json({
      id: "one",
      username: "learner_one",
      role: "user",
      avatarId: "panda",
    });
  await api.accountInfo();
  assert.equal(api.currentUser().role, "user");
  assert.equal(api.currentUser().username, "learner_one");
  assert.equal(api.currentUser().email, undefined);
  assert.equal(api.currentUser().avatar_id, "panda");
  globalThis.fetch = async () =>
    Response.json({
      id: "another",
      email: "other@example.test",
      role: "admin",
      avatarId: "cat",
    });
  await api.accountInfo();
  assert.equal(api.currentUser().id, "one");
  assert.equal(api.currentUser().role, "user");
});

test("account reset discards a delayed admin response after logout", async () => {
  let release;
  globalThis.fetch = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  const panel = new AccountPanel(
      () => {},
      () => {},
    ),
    pending = panel.load();
  panel.reset();
  release(
    Response.json({
      items: [{ email: "private@example.test" }],
      total: 1,
      page: 1,
      pageSize: 20,
    }),
  );
  await pending;
  assert.equal(panel.requests, null);
  assert.equal(panel.busy, false);
});

test("applicant username content is escaped and rejection needs a separate confirmation action", () => {
  storage();
  saved.set(
    "vocab_auth",
    JSON.stringify({
      token: "test-token",
      record: { id: "admin", email: "admin@example.test", role: "admin" },
    }),
  );
  const panel = new AccountPanel(
    () => {},
    () => {},
  );
  panel.requests = {
    items: [
      {
        id: "pending",
        username: "<img src=x>",
        role: "user",
        avatarId: "cat",
        created: "today",
        starterWords: true,
      },
    ],
    total: 1,
    page: 1,
    pageSize: 20,
  };
  assert.doesNotMatch(panel.admin(), /<img src=x>/);
  assert.doesNotMatch(panel.admin(), /data-action="account-confirm-reject"/);
  panel.rejecting = "pending";
  assert.match(panel.admin(), /data-action="account-confirm-reject"/);
});

test("public registration sends a username and never sends an email", async () => {
  let payload;
  globalThis.fetch = async (url, options) => {
    payload = JSON.parse(options.body);
    return Response.json({ message: "accepted" }, { status: 202 });
  };
  await api.registerAccount({
    username: "learner_one",
    password: "strong-test-password",
    avatarId: "cat",
    starterWords: false,
  });
  assert.equal(payload.username, "learner_one");
  assert.equal(Object.hasOwn(payload, "email"), false);
});

const managedUser = (overrides = {}) => ({
  id: "member",
  username: "learner_one",
  role: "user",
  avatarId: "cat",
  created: "2026-10-27 10:00:00.000Z",
  updated: "2026-10-27 10:00:00.000Z",
  ...overrides,
});
const memberPage = (items) => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 20,
  adminCount: 1,
});
function adminSession() {
  storage();
  saved.set(
    "vocab_auth",
    JSON.stringify({
      token: "test-token",
      record: { id: "admin", username: "owner", role: "admin" },
    }),
  );
}

test("admin panel separates requests, users and admins, with an editor before role-change confirmation", async () => {
  adminSession();
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw new Error("Unexpected mutation");
  };
  const panel = new AccountPanel(
    () => {},
    () => {},
  );
  panel.mode = "users";
  panel.members = memberPage([managedUser()]);
  let markup = panel.admin();
  for (const section of ["requests", "users", "admins"])
    assert.match(markup, new RegExp(`account-show-${section}`));
  assert.match(markup, /account-edit/);
  assert.match(markup, /learner_one/);
  await panel.action("account-edit", "member");
  markup = panel.admin();
  assert.match(markup, /id="managedAccountForm"/);
  assert.match(markup, /name="role"/);
  assert.doesNotMatch(markup, /name="password"|name="email"/);
  assert.equal(calls, 0);
  panel.draft = {
    role: "admin",
    avatarId: "cat",
    expectedUpdated: panel.editor.updated,
  };
  markup = panel.admin();
  assert.match(markup, /account-save-confirm/);
  assert.match(markup, /permits managing account requests/);
  assert.equal(calls, 0);
});

test("admin user sections request the correct role filter and search without mixing pending accounts", async () => {
  adminSession();
  const paths = [];
  globalThis.fetch = async (path) => {
    paths.push(String(path));
    return Response.json(memberPage([managedUser({ role: "admin" })]));
  };
  const panel = new AccountPanel(
    () => {},
    () => {},
  );
  await panel.action("account-show-admins");
  assert.match(paths[0], /\/admin\/users\?page=1&role=admin/);
  panel.search = "learner_one";
  await panel.load(2);
  assert.match(paths[1], /page=2&role=admin&search=learner_one/);
  await panel.action("account-show-users");
  assert.match(paths[2], /role=all/);
  assert.equal(panel.requests, null);
});

test("last-admin rejection keeps the editor and sends one versioned update without automatic retries", async () => {
  adminSession();
  const inputs = [];
  globalThis.fetch = async (path, options) => {
    inputs.push(JSON.parse(options.body));
    return Response.json(
      {
        error:
          "Son yöneticinin admin yetkisi kaldırılamaz. Önce başka bir kullanıcıyı admin yap.",
      },
      { status: 409 },
    );
  };
  const panel = new AccountPanel(
    () => {},
    () => {},
  );
  panel.mode = "admins";
  panel.editor = managedUser({ id: "admin", role: "admin" });
  panel.draft = {
    username: "owner",
    role: "user",
    avatarId: "fox",
    expectedUpdated: panel.editor.updated,
  };
  await panel.action("account-save-confirm", "admin");
  assert.equal(inputs.length, 1);
  assert.equal(inputs[0].expectedUpdated, panel.editor.updated);
  assert.match(panel.error, /last admin cannot be demoted/);
  assert.equal(api.currentUser().role, "admin");
  assert.equal(panel.busy, false);
  assert.ok(panel.editor);
});

test("successful self-demotion updates the signed-in role and discards private admin lists", async () => {
  adminSession();
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return Response.json(
      managedUser({ id: "admin", username: "owner", role: "user" }),
    );
  };
  const panel = new AccountPanel(
    () => {},
    () => {},
  );
  panel.mode = "admins";
  panel.members = memberPage([managedUser({ role: "admin" })]);
  panel.requests = { items: [managedUser()], total: 1, page: 1, pageSize: 20 };
  panel.editor = managedUser({ id: "admin", role: "admin" });
  panel.draft = {
    username: "owner",
    role: "user",
    avatarId: "cat",
    expectedUpdated: panel.editor.updated,
  };
  await panel.action("account-save-confirm", "admin");
  assert.equal(calls, 1);
  assert.equal(api.currentUser().role, "user");
  assert.equal(api.currentUser().email, undefined);
  assert.equal(panel.members, null);
  assert.equal(panel.requests, null);
  assert.equal(panel.editor, null);
  assert.doesNotMatch(panel.admin(), /learner_one|account-edit/);
});

test("reset ignores a late account-save response and cannot restore the previous user's cached identity", async () => {
  adminSession();
  let release;
  globalThis.fetch = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  const panel = new AccountPanel(
    () => {},
    () => {},
  );
  panel.editor = managedUser({ id: "admin", role: "admin" });
  panel.draft = {
    username: "owner",
    role: "admin",
    avatarId: "owl",
    expectedUpdated: panel.editor.updated,
  };
  const pending = panel.action("account-save-confirm", "admin");
  panel.reset();
  api.logout();
  release(Response.json(managedUser({ id: "admin", role: "admin" })));
  await pending;
  assert.equal(api.currentUser(), null);
  assert.equal(panel.members, null);
  assert.equal(panel.editor, null);
});

test("self-demotion that removes an email signs out the revoked session", async () => {
  adminSession();
  globalThis.fetch = async () =>
    Response.json(
      managedUser({ id: "admin", role: "user", sessionInvalidated: true }),
    );
  await assert.rejects(
    () =>
      api.updateManagedAccount("admin", {
        username: "owner",
        role: "user",
        avatarId: "cat",
        expectedUpdated: "version",
      }),
    api.AuthExpiredError,
  );
  assert.equal(api.currentUser(), null);
});

test("a late demotion response cannot sign out a newer session for the same account", async () => {
  adminSession();
  let release;
  globalThis.fetch = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  const pending = api.updateManagedAccount("admin", {
    username: "owner",
    role: "user",
    avatarId: "cat",
    expectedUpdated: "version",
  });
  api.logout();
  saved.set(
    "vocab_auth",
    JSON.stringify({
      token: "newer-token",
      record: { id: "admin", username: "owner", role: "admin" },
    }),
  );
  release(
    Response.json(
      managedUser({ id: "admin", role: "user", sessionInvalidated: true }),
    ),
  );
  await pending;
  assert.equal(api.currentUser().role, "admin");
  assert.equal(JSON.parse(saved.get("vocab_auth")).token, "newer-token");
});


test("password settings and recovery keep usernames fixed and credentials out of recovery", () => {
  for (const language of ["en", "tr"]) {
    setLanguage(language);
    const settings = passwordSettings("learner_one");
    const label = language === "en" ? "Username" : "Kullanıcı adı";
    assert.ok(settings.includes(`<label for="settingsUsername">${label}</label>`));
    assert.match(settings, /value="learner_one" autocomplete="username" readonly disabled/);
    assert.doesNotMatch(settings, /User adı|name="username"/);
    assert.equal((settings.match(/type="password"/g) ?? []).length, 3);
    const recovery = passwordRecoveryForm();
    assert.ok(recovery.includes(`${label}<input name="username"`));
    assert.doesNotMatch(recovery, /name="username"[^>]*(readonly|disabled)/);
    assert.match(recovery, /name="studiedCount"/);
    assert.match(recovery, /name="lastStudyDay"/);
    assert.doesNotMatch(recovery, /type="password"|name="email"/);
  }
});

test("changing a password signs out the changed session, preserving a newer login", async () => {
  storage();
  const session = (token) =>
    localStorage.setItem("vocab_auth", JSON.stringify({ token, record: { id: "learner" } }));
  session("initial");
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "/api/wordbox/account/password");
    assert.equal(options.method, "POST");
    return Response.json({ ok: true });
  };
  await assert.rejects(api.changePassword("old", "new"), api.AuthExpiredError);
  assert.equal(api.currentUser(), null);

  let finish;
  session("second");
  globalThis.fetch = () => new Promise((resolve) => { finish = resolve; });
  const changing = api.changePassword("old", "new");
  session("third");
  finish(Response.json({ ok: true }));
  await changing;
  assert.equal(JSON.parse(localStorage.getItem("vocab_auth")).token, "third");
});
