export function escape(value: unknown): string {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ]!,
  );
}
export function percent(correct: number, total: number): string {
  return total ? `${Math.round((correct * 100) / total)}%` : "—";
}
export function date(value?: string): string {
  if (!value) return "—";
  const parts = value.split("-");
  return parts.length === 3 ? `${parts[2]}.${parts[1]}.${parts[0]}` : value;
}
export function speak(text: string) {
  if (
    typeof window === "undefined" ||
    !text.trim() ||
    !("speechSynthesis" in window)
  )
    return;
  window.dispatchEvent(new Event("vocab-playback"));
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-US";
  const english = speechSynthesis
    .getVoices()
    .find((voice) => voice.lang.startsWith("en"));
  if (english) utterance.voice = english;
  speechSynthesis.speak(utterance);
}
export function markedSentence(
  sentence: string,
  word: string,
  hidden: boolean,
): string {
  const pattern = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!pattern) return escape(sentence);
  const matcher = new RegExp(`\\b${pattern}\\b`, "gi");
  let position = 0;
  let result = "";
  for (const match of sentence.matchAll(matcher)) {
    result += escape(sentence.slice(position, match.index));
    result += hidden ? "________" : `<strong>${escape(match[0])}</strong>`;
    position = match.index! + match[0].length;
  }
  return result + escape(sentence.slice(position));
}
