import test from "node:test";
import assert from "node:assert/strict";
import { isLikelyWordTypo } from "../src/spelling.ts";

const cases = [
  ["anniversary", "annivarsary", true],
  ["practice", "paractice", true],
  ["practice", "practce", true],
  ["practice", "practcie", true],
  ["practice", "practices", true],
  ["practice", "ractice", true],
  ["practice", "practic", true],
  ["practice", "xpractice", true],
  [" PRACTICE ", "practice", false],
  ["anniversary", "anniverseryy", false],
  ["practice", "pratcixe", false],
  ["practice", "anniversary", false],
  ["practice", "", false],
  ["form", "from", false],
  ["cat", "car", false],
  ["all right", "all rihgt", false],
  ["practice", "pr actice", false],
  ["özlemek", "ozlemek", false],
];

test("English spelling review handles one edit without accepting unrelated or short answers", () => {
  for (const [expected, given, warning] of cases)
    assert.equal(
      isLikelyWordTypo(expected, given),
      warning,
      `${expected}: ${given}`,
    );
});
