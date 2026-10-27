import { html, translate, registerTranslations } from "./i18n.ts";
import { escape } from "./ui.ts";

registerTranslations({
  "KELİME ALIŞTIRMASI": "WORD PRACTICE",
  "CÜMLE ALIŞTIRMASI": "SENTENCE PRACTICE",
  "GRAMER ALIŞTIRMASI": "GRAMMAR PRACTICE",
  "Günlük kelime çalışman": "Your daily word practice",
  "Ek kelime çalışman": "Your extra word practice",
  "İki çeviri yönünde kelimelerini çalış ve ilerlemeni takip et.":
    "Practise your words in both directions and track your progress.",
});

export function practiceIntro(
  label: string,
  title: string,
  description: string,
  actions = "",
): string {
  return html`<header class="page-intro practice-intro"><div class="practice-intro-copy"><p class="eyebrow">${escape(translate(label))}</p><h1 class="page-heading">${escape(translate(title))}</h1><p class="page-subtitle">${escape(translate(description))}</p></div>${actions ? html`<div class="practice-intro-actions">${actions}</div>` : ""}</header>`;
}
