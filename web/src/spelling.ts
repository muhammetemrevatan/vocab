import type { ContextPack, Word } from "./types";

export function isLikelyWordTypo(expected: string, given: string): boolean {
  const target = expected.trim().toLowerCase();
  const answer = given.trim().toLowerCase();
  if (
    target.length < 5 ||
    !/^[a-z]+$/.test(target) ||
    !/^[a-z]+$/.test(answer) ||
    target === answer
  )
    return false;
  return oneEditApart(target, answer);
}

function oneEditApart(target: string, answer: string): boolean {
  if (target === answer || Math.abs(target.length - answer.length) > 1)
    return false;
  if (target.length === answer.length) {
    const differences: number[] = [];
    for (let index = 0; index < target.length; index++) {
      if (target[index] !== answer[index]) differences.push(index);
      if (differences.length > 2) return false;
    }
    if (differences.length === 1) return true;
    const [first, second] = differences;
    return (
      first !== undefined &&
      second === first + 1 &&
      target[first] === answer[second] &&
      target[second] === answer[first]
    );
  }
  const shorter = target.length < answer.length ? target : answer;
  const longer = target.length < answer.length ? answer : target;
  let index = 0;
  while (index < shorter.length && shorter[index] === longer[index]) index++;
  return shorter.slice(index) === longer.slice(index + 1);
}

const keyboardLetters: Record<string, string> = {
  ç: "c",
  ğ: "g",
  ı: "i",
  ö: "o",
  ş: "s",
  ü: "u",
};

function turkishMeanings(value: string): string[] {
  return value
    .split(/[,/;\n]+/)
    .map((part) =>
      part
        .trim()
        .normalize("NFC")
        .toLocaleLowerCase("tr")
        .replace(/[çğıöşü]/g, (letter) => keyboardLetters[letter]!)
        .replace(/\s+/g, " "),
    )
    .filter(Boolean);
}

const englishKey = (value: string) =>
  value.trim().toLowerCase().replace(/\s+/g, " ");

function acceptedMeanings(
  word: Pick<Word, "en" | "tr" | "contextPack">,
  context: ContextPack | undefined = word.contextPack,
) {
  const accepted = new Set(turkishMeanings(word.tr));
  if (context && englishKey(context.word) === englishKey(word.en)) {
    for (const example of context.examples)
      for (const value of example.meanings)
        for (const meaning of turkishMeanings(value)) accepted.add(meaning);
  }
  return accepted;
}

// Never use fuzzy spelling suggestions to approve a transcript.
export function matchesSpokenWord(
  word: Pick<Word, "en" | "tr" | "contextPack">,
  direction: "en2tr" | "tr2en",
  given: string,
  context?: ContextPack,
): boolean {
  if (direction === "tr2en")
    return !!given.trim() && englishKey(given) === englishKey(word.en);
  const accepted = acceptedMeanings(word, context);
  const provided = turkishMeanings(given);
  return provided.length > 0 && provided.every((answer) => accepted.has(answer));
}

export function isLikelyTurkishTypo(
  word: Pick<Word, "en" | "tr" | "contextPack">,
  given: string,
  context: ContextPack | undefined = word.contextPack,
): boolean {
  const accepted = acceptedMeanings(word, context);
  const unknown = [...new Set(turkishMeanings(given))].filter(
    (answer) => !accepted.has(answer),
  );
  if (unknown.length !== 1 || !/^[a-z]+(?: [a-z]+)*$/.test(unknown[0]!))
    return false;
  const answerWords = unknown[0]!.split(" ");
  for (const meaning of accepted) {
    if (
      !/^[a-z]+(?: [a-z]+)*$/.test(meaning) ||
      meaning.replace(/ /g, "").length < 5
    )
      continue;
    const words = meaning.split(" ");
    if (words.length !== answerWords.length) continue;
    const differing = words
      .map((word, index) => (word !== answerWords[index] ? index : -1))
      .filter((index) => index >= 0);
    if (differing.length === 1) {
      const index = differing[0]!;
      if (oneEditApart(words[index]!, answerWords[index]!)) return true;
    }
  }
  return false;
}
