import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  getLanguage,
  setLanguage,
  translate,
  html,
  registerTranslations,
} from "../src/i18n.ts";
import { profileMenu } from "../src/accounts.ts";
import { tabs, guide, wordForm, header } from "../src/views.ts";
afterEach(() => setLanguage("en"));
test("English is the default interface language", () => {
  assert.equal(getLanguage(), "en");
  assert.match(profileMenu(null, false), /My words/);
  assert.match(tabs("practice"), /Phrase practice/);
});
test("language switching restores Turkish labels", () => {
  setLanguage("tr");
  assert.match(profileMenu(null, false), /Kelimelerim/);
  assert.match(wordForm(null), /Kelime ekle/);
});
test("static templates translate without changing interpolated study content", () => {
  const content = "Türkçe karşılığı / Günlük çalışma / İpucu";
  assert.equal(
    html`<p>İpucu göster</p><div>${content}</div>`,
    `<p>Show hint</p><div>${content}</div>`,
  );
  const word = {
    id: "1",
    en: "hint",
    tr: content,
    sentence: "İpucu göster",
    image: "",
  };
  assert.match(
    wordForm(word),
    /value="Türkçe karşılığı \/ Günlük çalışma \/ İpucu"/,
  );
  assert.match(wordForm(word), />İpucu göster<\/textarea>/);
});
test("long formatted guide paragraphs translate completely", () => {
  const text = guide();
  assert.match(text, /first daily retention attempt/);
  assert.match(text, /255 distinct phrases/);
  assert.match(text, /Hard word practice/);
  assert.doesNotMatch(
    text,
    /Günlük kelime|kalıcılık|İstatistik ekranı|Kaydetmek/,
  );
});
test("registered source translations preserve symbols and match before short terms", () => {
  registerTranslations({ Kalıplar: "Phrases", "Kalıp (yeni)": "Phrase (new)" });
  assert.equal(translate("<p>Kalıp (yeni)</p>"), "<p>Phrase (new)</p>");
});
test("phrase statistics use independent phrase labels", async () => {
  const { statsOverview, statsTable } = await import("../src/views.ts");
  const data = {
    words: [],
    dailyStats: [],
    study: { rate: 0, introduced: 0, newLimit: 1 },
  };
  assert.match(statsOverview(data, "phrases"), /Today's new phrase limit/);
  assert.match(statsTable([], null, "phrases"), /phrases first studied/);
  setLanguage("tr");
  assert.match(statsOverview(data, "phrases"), /Bugünkü yeni kalıp sınırı/);
});
