import test from "node:test";
import assert from "node:assert/strict";
import { isLikelyTurkishTypo, isLikelyWordTypo } from "../src/spelling.ts";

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

test("Turkish keyboard equivalents and saved alternatives skip the warning", () => {
  for (const [tr, given] of [
    ["gündem", "GUNDEM"],
    ["yatak odası", "yatak odasi"],
    ["çalışma odası", "CALISMA ODASI"],
    ["öğrenci", "ogrenci"],
    ["ışık", "ISIK"],
    ["çay", "cay"],
    ["gözlük", "go\u0308zlu\u0308k"],
    ["gün ışığı / güneş", "GUNES, gun isigi"],
    ["gündem / günden", "gunden"],
  ])
    assert.equal(isLikelyTurkishTypo({ en: "test", tr }, given), false, given);
});

test("Turkish spelling reviews one real edit after keyboard normalization", () => {
  for (const [tr, given, warn] of [
    ["gündem", "gunden", true],
    ["gündem", "gumdem", true],
    ["öğrenci", "ogrnci", true],
    ["çalışmak", "calismakk", true],
    ["düşünce", "dusucne", true],
    ["yatak odası", "YATAK ODASU", true],
    ["gündem / görüşme", "gorusme, gunden", true],
    ["yatak odası", "yemek odasi", false],
    ["çay", "cam", false],
    ["gündem", "", false],
    ["gündem", "gunden, masa", false],
    ["gündem", "gundem!", false],
  ])
    assert.equal(isLikelyTurkishTypo({ en: "test", tr }, given), warn, given);
  const word = {
    en: "meeting",
    tr: "gündem",
    contextPack: {
      word: "meeting",
      examples: [{ meanings: ["günden", "görüşme"] }],
    },
  };
  assert.equal(isLikelyTurkishTypo(word, "gunden"), false);
  assert.equal(isLikelyTurkishTypo(word, "gorusne"), true);
  assert.equal(
    isLikelyTurkishTypo(word, "gunden", { ...word.contextPack, word: "other" }),
    true,
  );
});
