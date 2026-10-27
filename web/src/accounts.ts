import * as api from "./api.ts";
import type { AccountOptions, PendingAccounts } from "./types.ts";
import { html, translate, registerTranslations } from "./i18n.ts";
import { escape } from "./ui.ts";

registerTranslations({
  Profil: "Profile",
  "Yönetim paneli": "Admin panel",
  "Avatarını seç": "Choose your avatar",
  "Yalnızca hazır karakterler kullanılabilir. Fotoğraf yüklenmez.":
    "Choose a provided character. Photo uploads are unavailable.",
  "Kayıt isteği oluştur": "Request an account",
  "Giriş ekranına dön": "Back to sign in",
  "Yalnızca kullanıcı adı ve şifre gerekir. E-posta istenmez. Hesabın yönetici onayından sonra açılır.":
    "Only a username and password are needed. No email is collected. Your account opens after admin approval.",
  "Şifre en az 12 karakter olmalıdır.":
    "Use a password with at least 12 characters.",
  "Başlangıç kelime paketi": "Starter word pack",
  "kelimeyi hesabıma ekle": "words to my account",
  "Yalnızca kelimeler ve anlamları kopyalanır; ilerlemen sıfırdan başlar.":
    "Only words and meanings are copied; your progress starts from zero.",
  "Kayıt isteğin alındı. Hesabın varsa mevcut durumu değişmedi. Yönetici onayından sonra giriş yapabilirsin.":
    "Your request has been received. If you already have an account, its status is unchanged. Sign in after admin approval.",
  "Hesabın yönetici onayı bekliyor. Onaylandıktan sonra giriş yapabilirsin.":
    "Your account is awaiting admin approval. You can sign in after approval.",
  "Geçerli bir kullanıcı adı, en az 12 karakterli şifre ve bir avatar seç.":
    "Enter a valid username, a password of at least 12 characters and choose an avatar.",
  "Geçersiz kayıt isteği.": "Invalid registration request.",
  "Başlangıç kelime paketi henüz hazır değil.":
    "The starter word pack is not ready yet.",
  "Kayıt isteği tamamlanamadı. Daha sonra yeniden dene.":
    "Your registration request could not be completed. Try again later.",
  "Kayıt hizmetine ulaşılamıyor. Daha sonra yeniden dene.":
    "Registration is unavailable. Try again later.",
  "Kayıt istekleri": "Account requests",
  "Henüz bekleyen istek yok.": "No pending requests.",
  "İstekler yükleniyor…": "Loading requests…",
  Onayla: "Approve",
  "Reddet ve sil": "Reject and delete",
  "Reddettiğinde hesap ve ilişkili kayıtlar kalıcı olarak silinir.":
    "Rejecting permanently deletes the account and related records.",
  "İsteği reddet ve sil": "Reject and delete request",
  "İşlem tamamlandı.": "Done.",
  "Sunulan avatarlardan birini seç.": "Choose one of the provided avatars.",
  "Bu işlem için yönetici yetkisi gerekiyor.":
    "Administrator permission is required.",
  "İstek işlenemedi. Hiçbir değişiklik kaydedilmedi.":
    "The request could not be processed. No changes were saved.",
  "Kayıt isteği bulunamadı.": "Account request not found.",
  Önceki: "Previous",
  Sonraki: "Next",
  "Paket isteniyor": "Starter pack requested",
  "Paket istenmiyor": "No starter pack",
  "Kaydedildi.": "Saved.",
  "Kaydediliyor…": "Saving…",
  Tilki: "Fox",
  Kedi: "Cat",
  Panda: "Panda",
  Tavşan: "Rabbit",
  Ayı: "Bear",
  Kurbağa: "Frog",
  Baykuş: "Owl",
  Penguen: "Penguin",
  Aslan: "Lion",
  Koala: "Koala",
});
const names: Record<string, string> = {
  fox: "Tilki",
  cat: "Kedi",
  panda: "Panda",
  rabbit: "Tavşan",
  bear: "Ayı",
  frog: "Kurbağa",
  owl: "Baykuş",
  penguin: "Penguen",
  lion: "Aslan",
  koala: "Koala",
};
export const avatars = Object.keys(names);
export function avatarPicker(selected = "fox") {
  return html`<fieldset class="avatar-picker"><legend>Avatarını seç</legend><div class="avatar-options">${avatars.map((id) => html`<label class="avatar-option"><input type="radio" name="avatarId" value="${id}" ${selected === id ? "checked" : ""} required><img src="/avatars/${id}.svg" width="64" height="64" alt=""><span>${translate(names[id]!)}</span></label>`).join("")}</div><p class="field-hint">Yalnızca hazır karakterler kullanılabilir. Fotoğraf yüklenmez.</p></fieldset>`;
}
export function profileMenu(
  user: { role?: string; avatar_id?: string } | null,
  locked: boolean,
) {
  const avatar = avatars.includes(user?.avatar_id ?? "")
    ? user!.avatar_id
    : "fox";
  const item = (tab: string, text: string) =>
    html`<button type="button" data-tab="${tab}" ${tab === "add" && locked ? "disabled" : ""}>${translate(text)}</button>`;
  return html`<details class="profile-menu"><summary aria-label="${translate("Profil")}"><img src="/avatars/${avatar}.svg" width="36" height="36" alt=""><span>Profil</span><span aria-hidden="true">⌄</span></summary><div class="profile-menu-items">${item("add", "Kelime Ekle")}${item("words", "Kelimelerim")}${item("stats", "İstatistik")}${item("guide", "Nasıl çalışır?")}<hr>${item("profile", "Avatarını seç")}${user?.role === "admin" ? item("admin", "Yönetim paneli") : ""}<button type="button" data-action="logout">Çıkış</button></div></details>`;
}
export class AccountPanel {
  requests: PendingAccounts | null = null;
  busy = false;
  error = "";
  notice = "";
  rejecting: string | null = null;
  generation = 0;
  private render: () => void;
  private onError: (error: unknown) => void;
  constructor(render: () => void, onError: (error: unknown) => void) {
    this.render = render;
    this.onError = onError;
  }
  reset() {
    this.generation++;
    this.requests = null;
    this.busy = false;
    this.error = "";
    this.notice = "";
    this.rejecting = null;
  }
  async load(page = 1) {
    if (this.busy) return;
    const generation = this.generation;
    this.busy = true;
    this.error = "";
    this.render();
    try {
      const data = await api.pendingAccounts(page);
      if (generation === this.generation) this.requests = data;
    } catch (error) {
      if (generation === this.generation) {
        this.error = error instanceof Error ? error.message : String(error);
        this.onError(error);
      }
    } finally {
      if (generation === this.generation) {
        this.busy = false;
        this.render();
      }
    }
  }
  async action(name: string, id?: string) {
    if (this.busy) return;
    if (name === "account-previous")
      return this.load((this.requests?.page ?? 1) - 1);
    if (name === "account-next")
      return this.load((this.requests?.page ?? 1) + 1);
    if (name === "account-reload") return this.load(this.requests?.page);
    if (name === "account-reject") {
      this.rejecting = id ?? null;
      this.render();
      return;
    }
    if (name === "account-cancel") {
      this.rejecting = null;
      this.render();
      return;
    }
    if (
      (name !== "account-approve" && name !== "account-confirm-reject") ||
      !id
    )
      return;
    const generation = this.generation;
    this.busy = true;
    this.error = "";
    this.render();
    try {
      await api.decideAccount(
        id,
        name === "account-approve" ? "approve" : "reject",
      );
      if (generation !== this.generation) return;
      this.rejecting = null;
      this.notice = translate("İşlem tamamlandı.");
      const requests = await api.pendingAccounts(this.requests?.page);
      if (generation === this.generation) this.requests = requests;
    } catch (error) {
      if (generation === this.generation) {
        this.error = error instanceof Error ? error.message : String(error);
        this.onError(error);
      }
    } finally {
      if (generation === this.generation) {
        this.busy = false;
        this.render();
      }
    }
  }
  profile() {
    return html`<header class="page-intro"><h1 class="page-heading">Profil</h1></header><form id="avatarForm" class="content-card profile-card"><p>${escape(api.currentUser()?.username ?? "")}</p>${api.currentUser()?.role === "admin" && api.currentUser()?.email ? html`<p>${escape(api.currentUser()?.email)}</p>` : html`<p class="field-hint">Bu hesap için e-posta tutulmaz.</p>`}${avatarPicker(api.currentUser()?.avatar_id)}<p role="status">${escape(this.notice)}</p><button class="primary-button" ${this.busy ? "disabled" : ""}>${translate(this.busy ? "Kaydediliyor…" : "Kaydet")}</button></form>`;
  }
  admin() {
    if (api.currentUser()?.role !== "admin")
      return html`<p role="alert">Bu işlem için yönetici yetkisi gerekiyor.</p>`;
    const button = (action: string, label: string, id = "") =>
      html`<button type="button" class="neutral-button" data-action="${action}" data-account-id="${escape(id)}" ${this.busy ? "disabled" : ""}>${translate(label)}</button>`;
    return html`<header class="page-intro"><h1 class="page-heading">Yönetim paneli</h1><p class="page-subtitle">Kayıt istekleri</p></header><p role="status">${escape(this.notice)}</p>${this.error ? html`<p class="notice" role="alert">${escape(this.error)}</p>` : ""}<section class="content-card" aria-busy="${this.busy}">${!this.requests ? html`<p>İstekler yükleniyor…</p>${button("account-reload", "Yeniden dene")}` : !this.requests.items.length ? html`<p>Henüz bekleyen istek yok.</p>` : this.requests.items.map((user) => html`<article class="account-request"><img src="/avatars/${avatars.includes(user.avatarId) ? user.avatarId : "fox"}.svg" width="48" height="48" alt=""><div><strong>${escape(user.username)}</strong><p class="field-hint">${escape(user.created)} · ${translate(user.starterWords ? "Paket isteniyor" : "Paket istenmiyor")}</p></div><div class="answer-actions">${button("account-approve", "Onayla", user.id)}${button("account-reject", "Reddet ve sil", user.id)}</div>${this.rejecting === user.id ? html`<div class="account-reject-confirm" role="alert"><p>Reddettiğinde hesap ve ilişkili kayıtlar kalıcı olarak silinir.</p>${button("account-confirm-reject", "İsteği reddet ve sil", user.id)}${button("account-cancel", "Vazgeç")}</div>` : ""}</article>`).join("")}<div class="pagination">${this.requests && this.requests.page > 1 ? button("account-previous", "Önceki") : ""}${this.requests && this.requests.page * this.requests.pageSize < this.requests.total ? button("account-next", "Sonraki") : ""}</div></section>`;
  }
  bind(root: HTMLElement) {
    root
      .querySelector<HTMLFormElement>("#avatarForm")
      ?.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (this.busy) return;
        const selected = new FormData(
          event.currentTarget as HTMLFormElement,
        ).get("avatarId");
        if (typeof selected !== "string" || !avatars.includes(selected)) return;
        const generation = this.generation;
        this.busy = true;
        this.notice = "";
        this.render();
        try {
          await api.setAvatar(selected);
          if (generation === this.generation)
            this.notice = translate("Kaydedildi.");
        } catch (error) {
          if (generation === this.generation) this.onError(error);
        } finally {
          if (generation === this.generation) {
            this.busy = false;
            this.render();
          }
        }
      });
  }
}
export class Registration {
  options: AccountOptions | null = null;
  error = "";
  success = false;
  busy = false;
  async enter(render: () => void) {
    try {
      this.options = await api.accountOptions();
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
    }
    render();
  }
  view() {
    return html`<main class="login-shell registration-shell"><section class="login registration"><h1>Vocab</h1><h2>Kayıt isteği oluştur</h2><p>Yalnızca kullanıcı adı ve şifre gerekir. E-posta istenmez. Hesabın yönetici onayından sonra açılır.</p>${this.success ? html`<p role="status" class="registration-success">Kayıt isteğin alındı. Hesabın varsa mevcut durumu değişmedi. Yönetici onayından sonra giriş yapabilirsin.</p>` : html`<form id="registrationForm">${!this.options ? html`<p role="status">Kayıt seçenekleri yükleniyor…</p>` : ""}<fieldset class="registration-fields" ${!this.options ? "disabled" : ""}><label class="field">Kullanıcı adı<input name="username" type="text" autocomplete="username" minlength="3" maxlength="32" pattern="[A-Za-z][A-Za-z0-9_]{2,31}" autocapitalize="none" spellcheck="false" required><span class="field-hint">3–32 karakter; harfle başla. İngilizce harf, rakam ve alt çizgi kullan. Gerçek adını kullanman gerekmez.</span></label><label class="field">Şifre<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="72" required><span class="field-hint">Şifre en az 12 karakter olmalıdır.</span></label>${avatarPicker()}<label class="starter-choice"><input type="checkbox" name="starterWords" ${!this.options?.starterCount ? "disabled" : ""}><span><strong>Başlangıç kelime paketi</strong><br>${this.options?.starterCount ?? "…"} ${translate("kelimeyi hesabıma ekle")}<small>Yalnızca kelimeler ve anlamları kopyalanır; ilerlemen sıfırdan başlar.</small></span></label></fieldset><p role="alert" id="registrationError" ${this.error ? "" : "hidden"}>${escape(this.error)}</p><button class="primary-button" ${this.busy || !this.options ? "disabled" : ""}>Kayıt isteği oluştur</button></form>`}<button type="button" class="text-button" id="backToLogin">Giriş ekranına dön</button></section></main>`;
  }
  bind(root: HTMLElement, back: () => void) {
    root.querySelector("#backToLogin")?.addEventListener("click", () => {
      if (!this.busy) back();
    });
    root
      .querySelector<HTMLFormElement>("#registrationForm")
      ?.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (this.busy) return;
        const form = event.currentTarget as HTMLFormElement;
        const data = new FormData(form),
          button = form.querySelector<HTMLButtonElement>("button")!;
        this.busy = true;
        button.disabled = true;
        button.textContent = translate("İstek gönderiliyor…");
        form.setAttribute("aria-busy", "true");
        try {
          await api.registerAccount({
            username: String(data.get("username") ?? "").trim(),
            password: String(data.get("password") ?? ""),
            avatarId: String(data.get("avatarId") ?? ""),
            starterWords: data.has("starterWords"),
          });
          this.success = true;
          form.reset();
          root.innerHTML = this.view();
          this.bind(root, back);
        } catch (error) {
          this.error = error instanceof Error ? error.message : String(error);
          const notice = root.querySelector<HTMLElement>("#registrationError")!;
          notice.textContent = this.error;
          notice.hidden = false;
        } finally {
          this.busy = false;
          button.disabled = false;
          button.textContent = translate("Kayıt isteği oluştur");
          form.removeAttribute("aria-busy");
        }
      });
  }
}
