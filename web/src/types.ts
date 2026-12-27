export type Direction = "en2tr" | "tr2en";
export type DirectionState = {
  asked: number;
  correct: number;
  incorrect: number;
  hintUsed: number;
  wrongStreak: number;
  recallAsked: number;
  recallCorrect: number;
  recallSupported: number;
  lastAskedDate?: string;
  repeatDate?: string;
  repeatAtSeq?: number;
  smartStep?: number;
  pairedAtRepeat?: number;
  nextReviewDate?: string;
  reviewStage?: number;
};
export type ContextPack = {
  version: number;
  word: string;
  examples: { sentence: string; meanings: string[] }[];
};
export type Word = {
  knownOnFirstAnswer?: boolean;
  id: string;
  en: string;
  tr: string;
  sentence?: string;
  sentenceTr?: string;
  image?: string;
  asked: number;
  correct: number;
  incorrect: number;
  hintUsed: number;
  difficulty: number;
  wrongStreak: number;
  learned: boolean;
  lastAskedDate?: string;
  nextReviewDate?: string;
  contextPack?: ContextPack;
  mnemonic?: string;
  reviewStage?: number;
  directionReview?: { en2tr: DirectionState; tr2en: DirectionState };
};
export type Daily = {
  date: string;
  correct: number;
  incorrect: number;
  hints: number;
  hintedCorrect: number;
  contextAnswers: number;
  contextCorrect: number;
  oldReviews: number;
  oldIds: string[];
  newWords: { id: string; en: string; tr: string; learned: boolean }[];
};
export type Study = {
  day: string;
  newLimit: number;
  introduced: number;
};
export type Question = {
  turn?: string;
  sequence?: number;
  hinted?: boolean;
  supported?: boolean;
  canEditExample?: boolean;
  word: Word;
  direction: Direction;
  contextEligible: boolean;
};
export type AppState = {
  rules?: { reviewIntervals: number[]; hardThreshold: number };
  learningStreak?: number;
  frozenStreakDays?: string[];
  practice?: { remaining: number; reviewCount: number; canStartExtra: boolean; canStartHard: boolean };
  speechEnabled?: boolean;
  wordEditingLocked: boolean;
  words: Word[];
  dailyStats: Daily[];
  study: Study;
  progress: {
    sequence: number;
    pairedMisses?: number;
    hintEditWordId?: string;
    hintEditSequence?: number;
  };
  tomorrow: {
    day: string;
    reviewCount: number;
    newLimit: number;
  };
};
export type AnswerInput = {
  turn?: string;
  missingHint?: boolean;
  requestId: string;
  wordId: string;
  direction: Direction;
  given: string;
  hint: boolean;
  context: boolean;
  contextIndex: number;
};
export type AnswerResult = {
  smartGap?: number;
  pairedWrong?: boolean;
  correct: boolean;
  expected: string;
  word: Word;
  daily?: Daily;
  update?: Pick<
    AppState,
    "study" | "progress" | "tomorrow" | "wordEditingLocked" | "practice" | "learningStreak" | "frozenStreakDays"
  >;
};
export type Tab =
  | "profile"
  | "settings"
  | "admin"
  | "practice"
  | "phrases"
  | "sentences"
  | "grammar"
  | "add"
  | "words"
  | "stats"
  | "guide";

export type StatisticsKind = "words" | "phrases" | "sentences";
export type SentenceCandidate = {
  wordId: string;
  word: string;
  en: string;
  tr: string;
  approved: boolean;
};
export type SentenceState = { data: AppState; candidates: SentenceCandidate[] };
export type SentenceResult = Partial<AnswerResult> & {
  pending?: boolean;
  feedback?: string;
};

export type GrammarTense = {
  id: string;
  name: string;
  formula: string;
  ruleEn: string;
  ruleTr: string;
};
export type GrammarFeedback = {
  correct: boolean;
  given: string;
  expected: string;
  tense: string;
  formula: string;
  rule: string;
  explanation: string;
};
export type GrammarDifficulty = "beginner" | "normal";
export type GrammarSession = {
  difficulty: GrammarDifficulty;
  id: string;
  total: number;
  position: number;
  answered: number;
  correct: number;
  incorrect: number;
  completed: boolean;
  question: { id: string; tr: string } | null;
  result?: GrammarFeedback;
};
export type GrammarState = {
  tenses: GrammarTense[];
  eligibleWords: number;
  maxCount: number;
  session: GrammarSession | null;
};

export type Account = {
  id: string;
  username: string;
  email?: string;
  role: "admin" | "user";
  avatarId: string;
};
export type AccountOptions = {
  avatars: string[];
  starterCount: number;
  minimumPasswordLength: number;
};
export type PendingAccounts = {
  items: (Account & { created: string; starterWords: boolean })[];
  total: number;
  page: number;
  pageSize: number;
};

export type ManagedAccount = Account & {
  created: string;
  updated: string;
  sessionInvalidated?: boolean;
};
export type ManagedAccounts = {
  items: ManagedAccount[];
  total: number;
  page: number;
  pageSize: number;
  adminCount: number;
};
export type AccountUpdate = {
  role: "admin" | "user";
  avatarId: string;
  expectedUpdated: string;
};

export type PasswordRecoveryRequest = {
  id: string;
  username: string;
  created: string;
  studiedCount: number | null;
  lastStudyDay: string;
  recordedCount: number;
  recordedLastStudyDay: string;
};

export type PasswordRecoveryPage = {
  items: PasswordRecoveryRequest[];
  total: number;
  page: number;
  pageSize: number;
};
