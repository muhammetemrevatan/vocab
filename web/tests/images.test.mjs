import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { PrivateImageCache } from "../src/image-cache.ts";
import { loadWordImages } from "../src/image-loader.ts";
import { imageUrl, logout, login } from "../src/api.ts";
const originalFetch = globalThis.fetch;
const originalCreate = URL.createObjectURL;
const originalRevoke = URL.revokeObjectURL;
const originalStorage = globalThis.localStorage;
afterEach(() => {
  if (typeof localStorage !== "undefined") logout();
  globalThis.fetch = originalFetch;
  URL.createObjectURL = originalCreate;
  URL.revokeObjectURL = originalRevoke;
  if (originalStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = originalStorage;
});
function urls() {
  const revoked = [];
  let count = 0;
  URL.createObjectURL = () => `blob:test-${++count}`;
  URL.revokeObjectURL = (url) => revoked.push(url);
  return revoked;
}
const word = (id = "one", image = "image.png") => ({ id, image });
const flush = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};
const storage = () => {
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
};

test("simultaneous renders share pending downloads; owner and filename changes do not reuse an image", async () => {
  urls();
  let calls = 0;
  let release;
  const cache = new PrivateImageCache(async () => {
    calls++;
    return new Promise((resolve) => {
      release = resolve;
    });
  });
  const first = cache.get(word(), "owner");
  const duplicate = cache.get(word(), "owner");
  assert.equal(first, duplicate);
  assert.equal(calls, 1);
  release(new Blob(["one"]));
  const url = await first;
  assert.equal(await cache.get(word(), "owner"), url);
  assert.equal(calls, 1);
  const other = cache.get(word(), "another-owner");
  release(new Blob(["other"]));
  assert.notEqual(await other, url);
  const replacement = cache.get(word("one", "new.png"), "owner");
  release(new Blob(["new"]));
  assert.notEqual(await replacement, url);
  cache.clear();
});

test("global queue caps concurrent downloads and skips queued work after account reset", async () => {
  urls();
  let active = 0;
  let maximum = 0;
  let calls = 0;
  const releases = [];
  const cache = new PrivateImageCache(async () => {
    calls++;
    active++;
    maximum = Math.max(maximum, active);
    return new Promise((resolve) =>
      releases.push(() => {
        active--;
        resolve(new Blob(["image"]));
      }),
    );
  });
  const pending = Array.from({ length: 10 }, (_, i) =>
    cache.get(word(String(i)), "owner"),
  );
  assert.equal(calls, 4);
  releases.shift()();
  await flush();
  assert.equal(calls, 5);
  cache.clear();
  while (releases.length) releases.shift()();
  await Promise.all(pending);
  assert.equal(maximum, 4);
  assert.equal(calls, 5);
});

test("logout never caches late downloads and revokes completed image URLs", async () => {
  const revoked = urls();
  let release;
  const cache = new PrivateImageCache(
    async () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const first = cache.get(word(), "owner");
  cache.clear();
  release(new Blob(["private"]));
  assert.equal(await first, "");
  assert.equal(revoked.length, 0);
  const second = cache.get(word(), "new-owner");
  release(new Blob(["current"]));
  const url = await second;
  cache.clear();
  assert.deepEqual(revoked, [url]);
});

test("LRU and byte budgets release older cached images; failed requests can be retried", async () => {
  const revoked = urls();
  let calls = 0;
  const cache = new PrivateImageCache(
    async () => {
      calls++;
      return new Blob(["123"]);
    },
    { maxEntries: 2, maxBytes: 6 },
  );
  const first = await cache.get(word("a"), "owner");
  const second = await cache.get(word("b"), "owner");
  await cache.get(word("a"), "owner");
  await cache.get(word("c"), "owner");
  assert.deepEqual(revoked, [second]);
  assert.equal(await cache.get(word("a"), "owner"), first);
  await cache.get(word("b"), "owner");
  assert.equal(calls, 4);
  cache.clear();
  let fail = true;
  const retry = new PrivateImageCache(async () => {
    if (fail) throw new TypeError("offline");
    return new Blob(["ok"]);
  });
  await assert.rejects(retry.get(word(), "owner"), /offline/);
  fail = false;
  assert.match(await retry.get(word(), "owner"), /^blob:/);
  retry.clear();
});

test("obsolete renders stop after their current batch and never attach URLs or report old errors", async () => {
  const elements = Array.from({ length: 8 }, (_, i) => ({
    dataset: { wordImage: String(i) },
    isConnected: true,
    src: "",
    decoding: "auto",
  }));
  let current = true;
  let calls = 0;
  const releases = [];
  let errors = 0;
  const rendering = loadWordImages(
    elements,
    elements.map((_, i) => word(String(i))),
    async () => {
      calls++;
      return new Promise((resolve) => releases.push(resolve));
    },
    () => current,
    () => errors++,
  );
  assert.equal(calls, 4);
  current = false;
  for (const resolve of releases) resolve("blob:old");
  await rendering;
  assert.equal(calls, 4);
  assert.equal(errors, 0);
  assert.ok(elements.every((e) => e.src === ""));
  await loadWordImages(
    elements,
    elements.map((_, i) => word(String(i))),
    async (w) => `blob:${w.id}`,
    () => true,
    () => errors++,
  );
  assert.ok(
    elements.every(
      (e) => e.src === `blob:${e.dataset.wordImage}` && e.decoding === "async",
    ),
  );
});

test("API image requests carry auth, share the download and abort on logout", async () => {
  storage();
  urls();
  localStorage.setItem(
    "vocab_auth",
    JSON.stringify({ token: "test-user-token", record: { id: "owner" } }),
  );
  let calls = 0;
  let signal;
  globalThis.fetch = async (path, options) => {
    calls++;
    assert.equal(options.headers.Authorization, "test-user-token");
    signal = options.signal;
    return new Promise((resolve, reject) => {
      signal.addEventListener(
        "abort",
        () => reject(new DOMException("aborted", "AbortError")),
        { once: true },
      );
    });
  };
  const first = imageUrl(word());
  const duplicate = imageUrl(word());
  assert.equal(first, duplicate);
  assert.equal(calls, 1);
  const rejected = assert.rejects(first, { name: "AbortError" });
  logout();
  assert.equal(signal.aborted, true);
  await rejected;
});

test("signing into another account invalidates old private image entries", async () => {
  storage();
  const revoked = urls();
  localStorage.setItem(
    "vocab_auth",
    JSON.stringify({ token: "old-token", record: { id: "old-owner" } }),
  );
  globalThis.fetch = async (path) =>
    String(path).includes("auth-with-password")
      ? Response.json({ token: "new-token", record: { id: "new-owner" } })
      : new Response(new Blob(["private"]));
  const old = await imageUrl(word());
  await login("new@example.test", "synthetic-test-password");
  assert.ok(revoked.includes(old));
  assert.notEqual(await imageUrl(word()), old);
});
