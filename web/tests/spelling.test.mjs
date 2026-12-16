import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { checkWord, extraWords } from "../src/api.ts";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });
for (const mode of ["daily", "extra", "hard"]) {
  test(mode + " uses server spelling review without recording the preview", async () => {
    const sent = [];
    const input = { wordId: "word", given: "gunden", direction: "en2tr", requestId: "retry-id" };
    globalThis.fetch = async (url, init) => {
      assert.equal(url, "/api/wordbox/" + (mode === "daily" ? "" : mode + "/") + "answer");
      const payload = JSON.parse(init.body);
      sent.push(payload);
      return Response.json(payload.checkSpelling ? { spellingWarning: true } : { correct: false });
    };
    assert.equal((await checkWord(input, mode, "typed")).spellingWarning, true);
    assert.equal((await checkWord(input, mode, "confirmed")).correct, false);
    assert.deepEqual(sent, [{ ...input, checkSpelling: true }, input]);
  });
}
test("free practice uses the IDs selected by Go", async () => {
  globalThis.fetch = async (url) => {
    assert.equal(url, "/api/wordbox/extra/words");
    return Response.json({ ids: ["a", "z"] });
  };
  assert.deepEqual((await extraWords()).ids, ["a", "z"]);
});
