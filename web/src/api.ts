import { PrivateImageCache } from "./image-cache.ts";
import type {
  Account,
  ManagedAccounts,
  ManagedAccount,
  AccountUpdate,
  AccountOptions,
  PendingAccounts,
  PasswordRecoveryPage,
  GrammarState,
  GrammarSession,
  SentenceState,
  SentenceResult,
  AnswerInput,
  AnswerResult,
  AppState,
  ContextPack,
  Question,
  Word,
} from "./types";
import { translate } from "./i18n.ts";
import "./api-messages.ts";
const authKey = "vocab_auth";
type AuthRecord = {
  token: string;
  record: {
    id: string;
    email?: string;
    username?: string;
    role?: "admin" | "user";
    avatar_id?: string;
  };
};
export class AuthExpiredError extends Error {
  constructor(message = "Oturumun sona erdi. Yeniden giriş yap.") {
    super(translate(message));
  }
}
function authData(): AuthRecord | null {
  try {
    return JSON.parse(
      localStorage.getItem(authKey) ?? "null",
    ) as AuthRecord | null;
  } catch {
    return null;
  }
}
export const currentUser = () => authData()?.record ?? null;
export class LoginError extends Error {
  status: number;
  constructor(status: number, pending = false) {
    super(
      translate(
        pending
          ? "Hesabın yönetici onayı bekliyor. Onaylandıktan sonra giriş yapabilirsin."
          : status === 429
            ? "Çok fazla deneme yaptın. Biraz bekleyip yeniden dene."
            : status >= 500
              ? "Giriş hizmetine şu anda ulaşılamıyor. Biraz sonra tekrar dene."
              : "Giriş yapılamadı. Kullanıcı adını veya admin e-postanı ve şifreni kontrol et.",
      ),
    );
    this.status = status;
  }
}
export async function login(identity: string, password: string) {
  const response = await fetch("/api/collections/users/auth-with-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identity, password }),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new LoginError(response.status, body.code === "approval_required");
  }
  const result = (await response.json()) as AuthRecord;
  clearImages();
  localStorage.setItem(authKey, JSON.stringify(result));
}
export function logout() {
  localStorage.removeItem(authKey);
  clearImages();
}
async function response(
  path: string,
  method = "GET",
  body?: unknown,
  timeoutMs = 60000,
  signal?: AbortSignal,
) {
  const token = authData()?.token;
  const rawBody = body instanceof FormData || body instanceof Blob;
  const result = await fetch(`/api/wordbox${path}`, {
    method,
    headers: rawBody
      ? { Authorization: token ?? "", Accept: "application/json" }
      : {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: token ?? "",
        },
    body: rawBody ? body : JSON.stringify(body),
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
      : AbortSignal.timeout(timeoutMs),
  });
  if (result.status === 401) {
    if (authData()?.token !== token)
      throw new Error(translate("Oturumun sona erdi. Yeniden giriş yap."));
    logout();
    throw new AuthExpiredError();
  }
  if (!result.ok) {
    const value = (await result.json().catch(() => ({}))) as {
      error?: string;
      message?: string;
    };
    throw new Error(
      translate(
        value.error || value.message || `İstek başarısız (${result.status})`,
      ),
    );
  }
  return result;
}
type RequestOptions = {
  retryNetwork?: boolean;
  timeoutMs?: number;
  onRetry?: () => void;
  networkError?: string;
};
function isNetworkFailure(error: unknown): boolean {
  return (
    error instanceof Error &&
    ["TypeError", "NetworkError", "TimeoutError", "AbortError"].includes(
      error.name,
    )
  );
}
async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
  options: RequestOptions = {},
): Promise<T> {
  const attempts = options.retryNetwork ? 2 : 1;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return (await (
        await response(path, method, body, options.timeoutMs)
      ).json()) as T;
    } catch (error) {
      if (!isNetworkFailure(error)) throw error;
      if (attempt + 1 < attempts) {
        options.onRetry?.();
        continue;
      }
      throw new Error(
        translate(
          options.networkError ??
            (options.retryNetwork
              ? "Bağlantı kesildi veya yanıt gecikti. Cevabını koruduk; Kontrol et ile yeniden deneyebilirsin. Aynı cevap iki kez kaydedilmez."
              : "Bağlantı kurulamadı veya yanıt gecikti. Biraz sonra yeniden deneyebilirsin."),
        ),
      );
    }
  }
  throw new Error(translate("Bir hata oluştu. Tekrar deneyebilirsin."));
}
export async function transcribe(
  audio: Blob,
  language: "en" | "tr",
  signal: AbortSignal,
  mode: "word" | "sentence" = "word",
): Promise<{ text: string }> {
  const result = await response(
    `/transcribe?language=${language}&mode=${mode}`,
    "POST",
    audio,
    15000,
    signal,
  );
  return result.json();
}
const fastAnswer: RequestOptions = { timeoutMs: 8000, retryNetwork: true };
const wordPath = (id: string) => `/words/${encodeURIComponent(id)}`;
export async function androidPackage() {
  const result = await response("/android/apk");
  const name = result.headers.get("content-disposition")?.match(/filename="(Vocab-\d+\.\d+\.\d+\.apk)"/)?.[1];
  if (!name || result.headers.get("content-type") !== "application/vnd.android.package-archive")
    throw new Error("Unexpected package response");
  return { name, blob: await result.blob() };
}
export const loadState = () => request<AppState>("/state");
export const nextQuestion = (direction: string) =>
  request<{
    question: Question | null;
    study: AppState["study"];
    practice: AppState["practice"];
    wordEditingLocked: boolean;
  }>("/next", "POST", { direction });
export const answer = (input: AnswerInput) =>
  request<AnswerResult>("/answer", "POST", input, fastAnswer);
export const extraWords = () => request<{ ids: string[] }>("/extra/words");
export function checkWord(input: AnswerInput, mode: "daily" | "extra" | "hard", intent: "typed" | "automatic" | "confirmed") {
  const path = mode === "daily" ? "/answer" : "/" + mode + "/answer";
  const options = intent === "typed" ? { checkSpelling: true }
    : intent === "automatic" && mode === "daily" ? { onlyIfCorrect: true } : {};
  return request<AnswerResult | { needsConfirmation: true } | { spellingWarning: true }>(
    path, "POST", { ...input, ...options }, mode === "daily" ? fastAnswer : {},
  );
}
export const extraAnswer = (input: AnswerInput) =>
  request<AnswerResult>("/extra/answer", "POST", input);
export const hardWords = () =>
  request<{ words: Word[]; threshold: number }>("/hard/words");
export const hardAnswer = (input: AnswerInput) =>
  request<AnswerResult>("/hard/answer", "POST", input);
export const phraseState = () => request<AppState>("/phrases/state");
export const phraseNext = (direction: string) =>
  request<{ question: Question | null; study: AppState["study"] }>(
    "/phrases/next",
    "POST",
    { direction },
  );
export const rememberHint = (q: Question, phrase = false, context = false) =>
  q.turn ? request(phrase ? "/phrases/hint" : "/hint", "POST", {
    wordId: q.word.id, direction: q.direction, turn: q.turn, context,
  }, fastAnswer) : Promise.resolve();
export const phraseAnswer = (input: {
  turn?: string;
  requestId: string;
  wordId: string;
  direction: string;
  given: string;
  hint: boolean;
}) => request<AnswerResult>("/phrases/answer", "POST", input, fastAnswer);
type ExampleText = { sentence: string; sentenceTr: string };
export const cardExample = (id: string, body: {
  sequence: number; original: ExampleText; example: ExampleText; suggest: boolean;
}) => request<ExampleText>(wordPath(id) + "/example", "POST", body);

export function saveWord(input: {
  id?: string;
  en: string;
  tr: string;
  sentence: string;
  sentenceTr?: string;
}) {
  const { id, ...body } = input;
  return request<Word>(
    id ? wordPath(id) : "/words",
    id ? "PATCH" : "POST",
    body,
  );
}
export const removeWord = (id: string) => request(wordPath(id), "DELETE");
export const toggleLearned = (id: string, learned: boolean) =>
  request(`${wordPath(id)}/learned`, "POST", { learned });
export const generateWord = (word: string, wordId?: string) =>
  request<{ meanings: string[]; sentence: string; sentenceTr?: string }>(
    "/ai/word",
    "POST",
    {
      word,
      wordId,
    },
  );
export const generateContext = (id: string) =>
  request<ContextPack>(`${wordPath(id)}/context`, "POST");
export const saveMnemonic = (word: Word, text?: string) =>
  request<{ mnemonic: string }>(`${wordPath(word.id)}/mnemonic`, "POST", {
    en: word.en,
    tr: word.tr,
    text,
  });
export function uploadImage(id: string, file: File) {
  const form = new FormData();
  form.set("image", file);
  return request<{ image: string }>(`${wordPath(id)}/image`, "POST", form);
}
const images = new PrivateImageCache(async (word, signal) =>
  (
    await response(
      `${wordPath(word.id)}/image`,
      "GET",
      undefined,
      60000,
      signal,
    )
  ).blob(),
);
export function imageUrl(word: Word) {
  return images.get(word, currentUser()?.id ?? "");
}
function clearImages() {
  images.clear();
}

export function importDesktop(file: File) {
  const form = new FormData();
  form.set("backup", file);
  return request<{
    words: number;
    days: number;
    images: number;
    alreadyImported: boolean;
  }>("/desktop-import", "POST", form);
}

export const sentenceState = () => request<SentenceState>("/sentences/state");
export const sentenceNext = () =>
  request<{
    question: Question | null;
    study: AppState["study"];
    hint: string;
    audio?: string;
  }>("/sentences/next", "POST");
export const sentenceHint = (wordId: string, turn?: string) =>
  request<{ hint: string }>("/sentences/hint", "POST", { wordId, turn });
export const sentenceSave = (wordId: string, en: string, tr: string) =>
  request("/sentences/save", "POST", { wordId, en, tr });
export const sentencePrepare = (wordId: string) =>
  request<{ tr: string }>("/sentences/prepare", "POST", { wordId });
export const sentenceAnswer = (
  input: {
    turn?: string;
    wordId: string;
    requestId: string;
    given: string;
    evaluate: boolean;
    finish: boolean;
    language: string;
  },
  onRetry?: () => void,
) =>
  request<SentenceResult>(
    "/sentences/answer",
    "POST",
    input,
    input.evaluate ? {} : { ...fastAnswer, onRetry },
  );

export const grammarState = () => request<GrammarState>("/grammar/state");
export const grammarStart = (
  input: {
    requestId: string;
    tenses: string[];
    count: number;
    difficulty: "beginner" | "normal";
  },
  onRetry?: () => void,
) =>
  request<GrammarSession>("/grammar/start", "POST", input, {
    timeoutMs: 60000,
    retryNetwork: true,
    onRetry,
    networkError:
      "Bağlantı kesildi veya yanıt gecikti. Tur ayarların korundu; AI ile tur oluştur ile yeniden deneyebilirsin.",
  });
export const grammarAnswer = (input: {
  requestId: string;
  sessionId: string;
  questionId: string;
  given: string;
  language: string;
}) => request<GrammarSession>("/grammar/answer", "POST", input);
export const grammarNext = (sessionId: string, questionId: string) =>
  request<GrammarSession>("/grammar/next", "POST", { sessionId, questionId });

function rememberAccount(user: Account) {
  const auth = authData();
  if (auth?.record.id === user.id) {
    auth.record = {
      id: user.id,
      email: user.email,
      username: user.username,
      role: user.role,
      avatar_id: user.avatarId,
    };
    localStorage.setItem(authKey, JSON.stringify(auth));
  }
}
export const accountInfo = async () => {
  const user = await request<Account>("/account");
  rememberAccount(user);
  return user;
};
export const setAvatar = async (avatarId: string) => {
  const user = await request<Account>("/account/avatar", "PATCH", { avatarId });
  await accountInfo();
  return user;
};
export const pendingAccounts = (page = 1) =>
  request<PendingAccounts>(`/admin/requests?page=${page}`);
export const decideAccount = (id: string, decision: "approve" | "reject") =>
  request<{ ok: boolean }>(
    `/admin/requests/${encodeURIComponent(id)}/${decision}`,
    "POST",
    {},
  );
async function publicAccountRequest<T>(
  path: string,
  body?: unknown,
  unavailable = "Kayıt hizmetine ulaşılamıyor. Daha sonra yeniden dene.",
): Promise<T> {
  let response: Response;
  let value: { error?: string; [key: string]: unknown };
  try {
    response = await fetch(`/api/accounts/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
    value = await response.json();
  } catch {
    throw new Error(translate(unavailable));
  }
  if (!response.ok)
    throw new Error(
      translate(
        value.error ||
          (response.status === 429
            ? "Çok fazla deneme yaptın. Biraz bekleyip yeniden dene."
            : unavailable),
      ),
    );
  return value as T;
}
export const accountOptions = () =>
  publicAccountRequest<AccountOptions>("options");
export const registerAccount = (input: {
  username: string;
  password: string;
  avatarId: string;
  starterWords: boolean;
}) => publicAccountRequest<{ message: string }>("register", input);

export const managedAccounts = (page = 1, role = "all", search = "") =>
  request<ManagedAccounts>(
    `/admin/users?page=${page}&role=${encodeURIComponent(role)}&search=${encodeURIComponent(search)}`,
  );
export const updateManagedAccount = async (
  id: string,
  input: AccountUpdate,
) => {
  const token = authData()?.token;
  const user = await request<ManagedAccount>(
    `/admin/users/${encodeURIComponent(id)}`,
    "PATCH",
    input,
  );
  if (authData()?.token !== token) return user;
  if (currentUser()?.id === user.id && user.sessionInvalidated) {
    logout();
    throw new AuthExpiredError(
      "Hesabın güncellendi. Kullanıcı adınla yeniden giriş yap.",
    );
  }
  rememberAccount(user);
  return user;
};

export async function changePassword(currentPassword: string, newPassword: string) {
  const token = authData()?.token;
  await request<{ ok: boolean }>("/account/password", "POST", {
    currentPassword,
    newPassword,
  });
  if (authData()?.token !== token) return;
  logout();
  throw new AuthExpiredError("Şifren değiştirildi. Yeni şifrenle giriş yap.");
}

export const requestPasswordRecovery = (input: {
  username: string;
  studiedCount?: number;
  lastStudyDay?: string;
}) =>
  publicAccountRequest<{ message: string }>(
    "password-recovery",
    input,
    "Şifre yenileme isteği gönderilemedi. Daha sonra yeniden dene.",
  );

export const passwordRecoveryRequests = (page = 1) =>
  request<PasswordRecoveryPage>(`/admin/password-recovery?page=${page}`);

export const closePasswordRecoveryRequest = (id: string) =>
  request<{ ok: boolean }>(
    `/admin/password-recovery/${encodeURIComponent(id)}/close`,
    "POST",
  );
