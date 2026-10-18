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

export function matchingWords(words: Word[], search: string): Word[] {
  const query = search.toLocaleLowerCase("tr");
  return words.filter((word) =>
    `${word.en} ${word.tr}`.toLocaleLowerCase("tr").includes(query),
  );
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
