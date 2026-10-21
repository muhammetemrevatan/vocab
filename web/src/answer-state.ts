import type { AnswerResult, AppState } from "./types.ts";

export function applyAnswerUpdate(
  state: AppState,
  result: AnswerResult,
): boolean {
  if (!result.update || !result.daily) return false;
  const index = state.words.findIndex((word) => word.id === result.word.id);
  if (index < 0) return false;
  state.words[index] = { ...state.words[index]!, ...result.word };
  const day = state.dailyStats.findIndex(
    (entry) => entry.date === result.daily!.date,
  );
  if (day < 0) {
    state.dailyStats.push(result.daily);
    state.dailyStats.sort((a, b) => b.date.localeCompare(a.date));
  } else state.dailyStats[day] = result.daily;
  Object.assign(state, result.update);
  return true;
}
