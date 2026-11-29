import * as api from "./api.ts";
import "./passwords.ts";
import type {
  AccountOptions,
  PendingAccounts,
  PasswordRecoveryPage,
  ManagedAccounts,
  ManagedAccount,
  AccountUpdate,
} from "./types.ts";
import { html, translate, registerTranslations } from "./i18n.ts";
import { escape } from "./ui.ts";

registerTranslations({
  "Listeyi yenile": "Refresh list",
  Kullanıcılar: "Users",
  Adminler: "Admins",
  Kullanıcı: "User",
  Yönetici: "Admin",
  Rol: "Role",
  "Kullanıcı ara": "Search users",
  Ara: "Search",
  "Hesabı düzenle": "Edit account",
  "Değişiklikleri incele": "Review changes",
  "Değişiklikleri onayla": "Confirm changes",
  "Hesap değişiklikleri": "Account changes",
  "Yönetici rolü kayıt isteklerini ve kullanıcı hesaplarını yönetme yetkisi verir.":
    "The admin role permits managing account requests and user accounts.",
  "Admin rolü kaldırılırsa kayıtlı e-posta silinir; hesap kullanıcı adıyla giriş yapar.":
    "Removing the admin role deletes the stored email; the account signs in with its username.",
  "Son yönetici yetkisinin kaldırılması sunucuda engellenir.":
    "The server prevents removal of the last admin.",
  "Henüz eşleşen kullanıcı yok.": "No matching users.",
  "Kullanıcılar yükleniyor…": "Loading users…",
  "Son yöneticinin admin yetkisi kaldırılamaz. Önce başka bir kullanıcıyı admin yap.":
    "The last admin cannot be demoted. Make another user an admin first.",
  "Hesap bu sırada değişti. Listeyi yenileyip tekrar düzenle.":
    "The account changed in the meantime. Reload the list before editing again.",
  "Onaylı hesap bulunamadı.": "Approved account not found.",
  "Geçersiz hesap düzenleme isteği.": "Invalid account update request.",
  "Hesap güncellenemedi. Hiçbir değişiklik kaydedilmedi.":
    "The account could not be updated. No changes were saved.",
  "Geçerli bir hesap rolü seç.": "Choose a valid account role.",
  "Arama en fazla 32 karakter olabilir.":
    "Search can contain at most 32 characters.",
  "Hesabın güncellendi. Kullanıcı adınla yeniden giriş yap.":
    "Your account was updated. Sign in again with your username.",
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
  return html`<details class="profile-menu"><summary aria-label="${translate("Profil")}"><img src="/avatars/${avatar}.svg" width="36" height="36" alt=""><span>Profil</span><span aria-hidden="true">⌄</span></summary><div class="profile-menu-items">${item("add", "Kelime Ekle")}${item("words", "Kelimelerim")}${item("stats", "İstatistik")}${item("guide", "Nasıl çalışır?")}<hr>${item("settings", "Ayarlar")}${item("profile", "Avatarını seç")}${user?.role === "admin" ? item("admin", "Yönetim paneli") : ""}<button type="button" data-action="logout">Çıkış</button></div></details>`;
}
export class AccountPanel {
  requests: PendingAccounts | null = null;
  members: ManagedAccounts | null = null;
  recovery: PasswordRecoveryPage | null = null;
  mode: "requests" | "users" | "admins" | "recovery" = "requests";
  search = "";
  editor: ManagedAccount | null = null;
  draft: AccountUpdate | null = null;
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
    this.recovery = null;
    this.members = null;
    this.mode = "requests";
    this.search = "";
    this.editor = null;
    this.draft = null;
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
      if (this.mode === "requests") {
        const data = await api.pendingAccounts(page);
        if (generation === this.generation) this.requests = data;
      } else if (this.mode === "recovery") {
        const data = await api.passwordRecoveryRequests(page);
        if (generation === this.generation) this.recovery = data;
      } else {
        const data = await api.managedAccounts(
          page,
          this.mode === "admins" ? "admin" : "all",
          this.search,
        );
        if (generation === this.generation) this.members = data;
      }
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
    if (
      name === "account-show-requests" ||
      name === "account-show-users" ||
      name === "account-show-admins" ||
      name === "account-show-recovery"
    ) {
      const modes = {
        "account-show-requests": "requests",
        "account-show-users": "users",
        "account-show-admins": "admins",
        "account-show-recovery": "recovery",
      } as const;
      this.mode = modes[name];
      this.members = null;
      this.editor = null;
      this.draft = null;
      this.search = "";
      this.notice = "";
      return this.load();
    }
    if (name === "account-edit") {
      this.editor = this.members?.items.find((user) => user.id === id) ?? null;
      this.draft = null;
      this.render();
      return;
    }
    if (name === "account-editor-cancel") {
      this.editor = null;
      this.draft = null;
      this.render();
      return;
    }
    if (name === "account-save-confirm") return this.save();
    const page = this.currentPage();
    if (name === "account-previous") return this.load(page - 1);
    if (name === "account-next") return this.load(page + 1);
    if (name === "account-reload") return this.load(page);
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
      (name !== "account-approve" && name !== "account-confirm-reject" &&
        name !== "account-close-recovery") ||
      !id
    )
      return;
    const generation = this.generation;
    this.busy = true;
    this.error = "";
    this.render();
    try {
      if (name === "account-close-recovery") {
        await api.closePasswordRecoveryRequest(id);
        if (generation !== this.generation) return;
        this.notice = translate("Şifre yenileme talebi kapatıldı.");
        const recovery = await api.passwordRecoveryRequests(page);
        if (generation === this.generation) this.recovery = recovery;
        return;
      }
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
  private control(action: string, label: string, id = "") {
    return html`<button type="button" class="neutral-button" data-action="${action}" data-account-id="${escape(id)}" ${this.busy ? "disabled" : ""}>${translate(label)}</button>`;
  }
  private currentPage() {
    if (this.mode === "requests") return this.requests?.page ?? 1;
    if (this.mode === "recovery") return this.recovery?.page ?? 1;
    return this.members?.page ?? 1;
  }
  private recoveryView() {
    const data = this.recovery;
    const button = this.control.bind(this);
    const items = data?.items.map((item) =>
      html`<article class="account-request recovery-request">
        <div><strong>${escape(item.username)}</strong><p class="field-hint">${escape(item.created)}</p></div>
        <div class="recovery-details">
          <p class="field-hint">Bildirilen kelime sayısı / sistemdeki sayı</p>
          <p>${item.studiedCount ?? "—"} / ${item.recordedCount}</p>
          <p class="field-hint">Bildirilen son çalışma tarihi / sistemdeki tarih</p>
          <p>${escape(item.lastStudyDay || "—")} / ${escape(item.recordedLastStudyDay || "—")}</p>
        </div>
        ${button("account-close-recovery", "Talebi kapat", item.id)}
      </article>`,
    ).join("");
    return html`<section class="content-card" aria-busy="${this.busy}">
      <p>Çalışma bilgileri yalnızca inceleme içindir. Şifre yenilemeden önce hesap sahibini önceden güvendiğin bir kanaldan doğrula.</p>
      ${!data ? html`<p>İstekler yükleniyor…</p>` : items || html`<p>Henüz bekleyen istek yok.</p>`}
      <div class="pagination">
        ${data && data.page > 1 ? button("account-previous", "Önceki") : ""}
        ${data && data.page * data.pageSize < data.total ? button("account-next", "Sonraki") : ""}
      </div>
    </section>`;
  }
  private requestsView() {
    const button = this.control.bind(this);
    return html`<section class="content-card" aria-busy="${this.busy}">${!this.requests ? html`<p>İstekler yükleniyor…</p>${button("account-reload", "Yeniden dene")}` : !this.requests.items.length ? html`<p>Henüz bekleyen istek yok.</p>` : this.requests.items.map((user) => html`<article class="account-request"><img src="/avatars/${avatars.includes(user.avatarId) ? user.avatarId : "fox"}.svg" width="48" height="48" alt=""><div><strong>${escape(user.username)}</strong><p class="field-hint">${escape(user.created)} · ${translate(user.starterWords ? "Paket isteniyor" : "Paket istenmiyor")}</p></div><div class="answer-actions">${button("account-approve", "Onayla", user.id)}${button("account-reject", "Reddet ve sil", user.id)}</div>${this.rejecting === user.id ? html`<div class="account-reject-confirm" role="alert"><p>Reddettiğinde hesap ve ilişkili kayıtlar kalıcı olarak silinir.</p>${button("account-confirm-reject", "İsteği reddet ve sil", user.id)}${button("account-cancel", "Vazgeç")}</div>` : ""}</article>`).join("")}<div class="pagination">${this.requests && this.requests.page > 1 ? button("account-previous", "Önceki") : ""}${this.requests && this.requests.page * this.requests.pageSize < this.requests.total ? button("account-next", "Sonraki") : ""}</div></section>`;
  }
  private membersView() {
    const members = this.members;
    return html`<section class="content-card" aria-busy="${this.busy}"><form id="adminUserSearch" class="admin-search"><label class="field">Kullanıcı ara<input name="search" type="search" maxlength="32" value="${escape(this.search)}"></label><button class="neutral-button" ${this.busy ? "disabled" : ""}>Ara</button></form><p class="field-hint">Son yönetici yetkisinin kaldırılması sunucuda engellenir.</p>${!members ? html`<p>Kullanıcılar yükleniyor…</p>${this.control("account-reload", "Yeniden dene")}` : !members.items.length ? html`<p>Henüz eşleşen kullanıcı yok.</p>` : members.items.map((user) => html`<article class="account-request"><img src="/avatars/${avatars.includes(user.avatarId) ? user.avatarId : "fox"}.svg" width="48" height="48" alt=""><div><strong>${escape(user.username)}</strong><p class="field-hint">${translate(user.role === "admin" ? "Yönetici" : "Kullanıcı")}</p></div>${this.control("account-edit", "Hesabı düzenle", user.id)}</article>`).join("")}<div class="pagination">${members && members.page > 1 ? this.control("account-previous", "Önceki") : ""}${members && members.page * members.pageSize < members.total ? this.control("account-next", "Sonraki") : ""}</div></section>`;
  }
  private editorView() {
    const user = this.editor;
    if (!user) return "";
    const changed = this.draft;
    return html`<dialog id="accountEditor" class="account-editor" aria-labelledby="accountEditorTitle"><h2 id="accountEditorTitle">${translate(changed ? "Hesap değişiklikleri" : "Hesabı düzenle")}</h2>${this.error ? html`<p class="notice" role="alert">${escape(this.error)}</p>` : ""}${changed ? html`<p><strong>${escape(user.username)}</strong> · ${translate(changed.role === "admin" ? "Yönetici" : "Kullanıcı")}</p>${changed.role !== user.role ? html`<p class="account-role-warning">${translate(changed.role === "admin" ? "Yönetici rolü kayıt isteklerini ve kullanıcı hesaplarını yönetme yetkisi verir." : "Admin rolü kaldırılırsa kayıtlı e-posta silinir; hesap kullanıcı adıyla giriş yapar.")}</p>` : ""}<div class="answer-actions">${this.control("account-save-confirm", this.busy ? "Kaydediliyor…" : "Değişiklikleri onayla", user.id)}${this.control("account-editor-cancel", "Vazgeç")}</div>` : html`<form id="managedAccountForm"><label class="field">Kullanıcı adı<input value="${escape(user.username)}" readonly></label><label class="field">Rol<select name="role"><option value="user" ${user.role === "user" ? "selected" : ""}>${translate("Kullanıcı")}</option><option value="admin" ${user.role === "admin" ? "selected" : ""}>${translate("Yönetici")}</option></select></label>${avatarPicker(user.avatarId)}<div class="answer-actions"><button class="primary-button">Değişiklikleri incele</button>${this.control("account-editor-cancel", "Vazgeç")}</div></form>`}</dialog>`;
  }
  admin() {
    if (api.currentUser()?.role !== "admin")
      return html`<p role="alert">Bu işlem için yönetici yetkisi gerekiyor.</p>`;
    const nav = [
      ["requests", "Kayıt istekleri"],
      ["recovery", "Şifre yenileme istekleri"],
      ["users", "Kullanıcılar"],
      ["admins", "Adminler"],
    ]
      .map(
        ([mode, label]) =>
          html`<button type="button" class="neutral-button" data-action="account-show-${mode}" ${this.mode === mode ? 'aria-current="page"' : ""} ${this.busy ? "disabled" : ""}>${translate(label!)}</button>`,
      )
      .join("");
    return html`<header class="page-intro"><h1 class="page-heading">Yönetim paneli</h1></header><nav class="admin-navigation" aria-label="${translate("Yönetim paneli")}">${nav}${this.control("account-reload", "Listeyi yenile")}</nav><p role="status">${escape(this.notice)}</p>${this.error && !this.editor ? html`<p class="notice" role="alert">${escape(this.error)}</p>` : ""}${this.mode === "requests" ? this.requestsView() : this.mode === "recovery" ? this.recoveryView() : this.membersView()}${this.editorView()}`;
  }
  private async save() {
    if (this.busy || !this.editor || !this.draft) return;
    const generation = this.generation,
      id = this.editor.id;
    this.busy = true;
    this.error = "";
    this.render();
    try {
      await api.updateManagedAccount(id, this.draft);
      if (generation !== this.generation) return;
      if (generation !== this.generation) return;
      this.editor = null;
      this.draft = null;
      this.notice = translate("Kaydedildi.");
      if (api.currentUser()?.role !== "admin") {
        this.members = null;
        this.requests = null;
        this.recovery = null;
        return;
      }
      const members = await api.managedAccounts(
        this.members?.page,
        this.mode === "admins" ? "admin" : "all",
        this.search,
      );
      if (generation === this.generation) this.members = members;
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
  bind(root: HTMLElement) {
    const dialog = root.querySelector<HTMLDialogElement>("#accountEditor");
    if (dialog) {
      dialog.addEventListener("cancel", (event) => {
        event.preventDefault();
        if (!this.busy) {
          this.editor = null;
          this.draft = null;
          this.render();
        }
      });
      if (!dialog.open) dialog.showModal();
    }
    root
      .querySelector<HTMLFormElement>("#adminUserSearch")
      ?.addEventListener("submit", (event) => {
        event.preventDefault();
        if (this.busy) return;
        this.search = String(
          new FormData(event.currentTarget as HTMLFormElement).get("search") ??
            "",
        ).trim();
        void this.load();
      });
    root
      .querySelector<HTMLFormElement>("#managedAccountForm")
      ?.addEventListener("submit", (event) => {
        event.preventDefault();
        if (this.busy || !this.editor) return;
        const data = new FormData(event.currentTarget as HTMLFormElement),
          role = String(data.get("role")),
          avatarId = String(data.get("avatarId"));
        if (
          (role !== "admin" && role !== "user") ||
          !avatars.includes(avatarId)
        )
          return;
        this.draft = {
          role,
          avatarId,
          expectedUpdated: this.editor.updated,
        };
        this.error = "";
        this.render();
      });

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
