import type { Word } from "./types.ts";

type ImageTarget = {
  dataset: { wordImage?: string };
  isConnected: boolean;
  src: string;
  decoding: string;
};

export async function loadWordImages<T extends ImageTarget>(
  elements: readonly T[],
  words: readonly Word[],
  load: (word: Word) => Promise<string>,
  isCurrent: () => boolean,
  onError: (error: unknown, element: T) => void,
): Promise<void> {
  const byId = new Map(words.map((word) => [word.id, word]));
  let next = 0;
  async function worker() {
    while (isCurrent()) {
      const element = elements[next++];
      if (!element) return;
      if (!element.isConnected) continue;
      const word = byId.get(element.dataset.wordImage ?? "");
      if (!word) continue;
      try {
        const url = await load(word);
        if (url && isCurrent() && element.isConnected) {
          element.decoding = "async";
          element.src = url;
        }
      } catch (error) {
        if (isCurrent() && element.isConnected) onError(error, element);
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(4, elements.length) }, worker),
  );
}
