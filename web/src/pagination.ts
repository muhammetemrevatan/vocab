import type { Word } from "./types";
import { html, locale, translate, registerTranslations } from "./i18n.ts";

export const pageSize = 20;

registerTranslations({
  Önceki: "Previous",
  Sonraki: "Next",
  Sayfa: "Page",
  Gösterilen: "Showing",
  "Kelime sayfaları": "Word pages",
  "İstatistik sayfaları": "Statistics pages",
  "14. Görünüm ve sayfalama": "14. Display and pagination",
  "Kelimelerim ve günlük istatistik tabloları her sayfada en fazla 20 kayıt gösterir. Önceki, Sonraki veya sayfa numaralarıyla ilerleyebilirsin. Arama yapmak ilk sayfaya döndürür; istatistik özetleri tüm kayıtlarını kapsar. Masaüstünde arayüz yüzde 80 ölçeğinde daha kompakt görünür; mobil görünüm ekran genişliğine uyum sağlar.":
    "My words and daily statistics tables show up to 20 records per page. Use Previous, Next or the page numbers to navigate. Searching returns to page one; statistics summaries include all your records. The desktop interface uses a compact 80 percent scale; the mobile layout adapts to the screen width.",
});

const filterLabels = {
  learned: "Öğrenildi",
  hard: "Zor kelimeler",
  studied: "Çalışılanlar",
  unseen: "Çalışılmayanlar",
  noImage: "Resmi olmayanlar",
  noSentence: "Örnek cümlesi olmayanlar",
};
export type WordFilter = keyof typeof filterLabels;
registerTranslations({
  "Kelime filtreleri": "Word filters",
  "Zor kelimeler": "Hard words",
  "Çalışılanlar": "Studied",
  "Çalışılmayanlar": "Not studied",
  "Resmi olmayanlar": "No image",
  "Örnek cümlesi olmayanlar": "No example sentence",
  "Filtreleri temizle": "Clear filters",
  "Kelimelerim ekranında arama ve filtreler birlikte çalışır. Örneğin Zor kelimeler ile Resmi olmayanlar seçeneklerini açarak görseli eksik zor kelimeleri bulabilirsin. Filtreler tekrar planını etkilemez.":
    "In My words, combine search and filters. For example, select Hard words and No image to find difficult words that need a picture. Filters do not affect your review schedule.",
});

export function toggleWordFilter(active: WordFilter[], key: string): WordFilter[] {
  if (!Object.hasOwn(filterLabels, key)) return active;
  const choice = key as WordFilter;
  if (active.includes(choice)) return active.filter((item) => item !== choice);
  const keep = active.filter((item) => {
    if (choice === "unseen") return item !== "studied" && item !== "hard";
    if (choice === "studied" || choice === "hard") return item !== "unseen";
    return true;
  });
  return [...keep, choice];
}

export function wordFilterBar(active: WordFilter[], threshold?: number) {
  const chips = (Object.keys(filterLabels) as WordFilter[]).map((key) => {
    const selected = active.includes(key);
    return html`<button type="button" data-action="word-filter" data-filter="${key}" aria-pressed="${selected}" ${key === "hard" && threshold == null ? "disabled" : ""}>${selected ? "✓ " : ""}${translate(filterLabels[key])}</button>`;
  });
  return html`<div class="word-filters" role="group" aria-label="Kelime filtreleri">${chips.join("")}${active.length ? html`<button type="button" data-action="clear-filters">Filtreleri temizle</button>` : ""}</div>`;
}

function searchKey(text: string) {
  return text.toLowerCase().replaceAll("ı", "i").replaceAll("\u0307", "");
}

export function matchingWords(
  words: Word[],
  search: string,
  active: WordFilter[] = [],
  threshold?: number,
): Word[] {
  const query = searchKey(search.trim());
  return words.filter((word) => {
    if (!active.every((key) => {
      switch (key) {
        case "learned": return word.learned;
        case "hard": return threshold != null && word.asked > 0 && word.difficulty >= threshold;
        case "studied": return word.asked > 0;
        case "unseen": return !word.asked;
        case "noImage": return !word.image?.trim();
        case "noSentence": return !word.sentence?.trim();
      }
    })) return false;
    return !query || searchKey(word.en).includes(query) || searchKey(word.tr).includes(query);
  });
}

export function paginate<T>(items: readonly T[], requestedPage = 1) {
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(
    pages,
    Math.max(1, Number.isFinite(requestedPage) ? Math.trunc(requestedPage) : 1),
  );
  const offset = (page - 1) * pageSize;
  return {
    items: items.slice(offset, offset + pageSize),
    page,
    pages,
    total: items.length,
    from: items.length ? offset + 1 : 0,
    to: Math.min(offset + pageSize, items.length),
  };
}

export function pageNavigation(
  total: number,
  requestedPage: number,
  target: "words" | "stats",
): string {
  if (!total) return "";
  const pages = Math.ceil(total / pageSize);
  const page = Math.min(
    pages,
    Math.max(1, Number.isFinite(requestedPage) ? Math.trunc(requestedPage) : 1),
  );
  const link = (number: number, label: string, disabled = false) =>
    html`<button type="button" class="page-button" data-action="page-${target}" data-page="${number}" ${disabled ? "disabled" : ""} ${number === page && label === String(number) ? 'aria-current="page"' : ""}>${label}</button>`;
  const choices = new Set([1, pages]);
  for (
    let number = Math.max(1, page - 2);
    number <= Math.min(pages, page + 2);
    number++
  )
    choices.add(number);
  const sorted = [...choices].sort((a, b) => a - b);
  const numbers = sorted
    .map(
      (number, index) =>
        (index > 0 && number - sorted[index - 1]! > 1
          ? '<span class="page-gap" aria-hidden="true">…</span>'
          : "") + link(number, String(number)),
    )
    .join("");
  const from = (page - 1) * pageSize + 1;
  return html`<nav class="pagination" aria-label="${translate(target === "words" ? "Kelime sayfaları" : "İstatistik sayfaları")}"><p class="pagination-count">Gösterilen ${from.toLocaleString(locale())}–${Math.min(page * pageSize, total).toLocaleString(locale())} / ${total.toLocaleString(locale())}</p>${pages > 1 ? html`<div class="page-controls">${link(page - 1, html`Önceki`, page === 1)}${numbers}${link(page + 1, html`Sonraki`, page === pages)}</div>` : ""}</nav>`;
}
