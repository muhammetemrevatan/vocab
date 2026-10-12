import test from "node:test";
import assert from "node:assert/strict";
import { escape, markedSentence } from "../src/ui.ts";

test("target word is hidden before a Turkish to English answer", () => {
  assert.equal(
    markedSentence("I miss my family.", "miss", true),
    "I ________ my family.",
  );
});
test("multiword expression is highlighted without losing sentence text", () => {
  assert.equal(
    markedSentence("According to the plan, we leave.", "according to", false),
    "<strong>According to</strong> the plan, we leave.",
  );
});
test("partial word matches do not reveal or highlight unrelated words", () => {
  assert.equal(
    markedSentence("A visitor will visit.", "visit", true),
    "A visitor will ________.",
  );
});
test("user sentences cannot inject HTML", () => {
  assert.equal(
    markedSentence("<img src=x> miss", "miss", false),
    "&lt;img src=x&gt; <strong>miss</strong>",
  );
  assert.equal(escape("<script>"), "&lt;script&gt;");
});
test("regular expression characters in target are treated literally", () => {
  assert.equal(
    markedSentence("axb a.b", "a.b", false),
    "axb <strong>a.b</strong>",
  );
});
