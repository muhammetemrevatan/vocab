import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  profileMenu,
  avatarPicker,
  AccountPanel,
  Registration,
} from "../src/accounts.ts";
import * as api from "../src/api.ts";
import { tabs } from "../src/views.ts";
import { setLanguage } from "../src/i18n.ts";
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
  for (const tab of ["add", "words", "stats", "guide"])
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
