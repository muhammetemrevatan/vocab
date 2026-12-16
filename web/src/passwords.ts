import * as api from "./api.ts";
import { html, translate, registerTranslations } from "./i18n.ts";
import { escape } from "./ui.ts";

registerTranslations({
  Ayarlar: "Settings",
  "Android için indir": "Download for Android",
  "İmzalı APK · Android 8 ve üzeri": "Signed APK · Android 8 or later",
  "İndiriliyor…": "Downloading…",
  "Paket indirilemedi. Tekrar dene.": "Download failed. Try again.",
  "Kullanıcı adı": "Username",
  "Şifre değiştir": "Change password",
  "Mevcut şifre": "Current password",
  "Yeni şifre": "New password",
  "Yeni şifreyi tekrar yaz": "Confirm new password",
  "Yeni şifre en az 12 karakter ve en fazla 72 UTF-8 baytı olmalıdır.":
    "Choose a new password with at least 12 characters and at most 72 UTF-8 bytes.",
  "Mevcut şifreni kontrol et.": "Check your current password.",
  "Mevcut şifren eşleşmedi.": "Your current password does not match.",
  "Yeni şifre mevcut şifrenden farklı olmalıdır.":
    "Your new password must differ from your current password.",
  "Yeni şifreler eşleşmiyor.": "The new passwords do not match.",
  "Şifren değiştirildi. Yeni şifrenle giriş yap.":
    "Your password was changed. Sign in with your new password.",
  "Şifreni değiştirdiğinde tüm cihazlardaki oturumların kapanır.":
    "Changing your password signs you out on all devices.",
  "Şifre değiştirilemedi. Daha sonra yeniden dene.":
    "The password could not be changed. Try again later.",
  "Şifremi unuttum": "Forgot password?",
  "Şifre yenileme isteği": "Password recovery request",
  "Şifre yenileme istekleri": "Password recovery requests",
  "Yaklaşık kaç farklı kelime çalıştın?":
    "About how many different words did you study?",
  "En son hangi gün kelime çalıştın?": "When did you last practise words?",
  "Hatırlamıyorsan boş bırakabilirsin.": "Leave blank if you do not remember.",
  "Bilgilerini yönetici inceleyecek. Buraya şifre yazma.":
    "An admin will review your details. Do not enter a password here.",
  "Talebi gönder": "Send request",
  "Bilgiler gönderildi. Talebin takibi için yöneticinle iletişime geç.":
    "Details submitted. Contact your admin to follow up on your request.",
  "Geçersiz şifre yenileme isteği.": "Invalid password recovery request.",
  "Kullanıcı adını ve çalışma bilgilerini kontrol et.":
    "Check your username and study details.",
  "Şifre yenileme isteği gönderilemedi. Daha sonra yeniden dene.":
    "The recovery request could not be submitted. Try again later.",
  "Kullanıcı adı değiştirilemez.": "The username cannot be changed.",
  "Rol ve avatar seçimini kontrol et.": "Check the role and avatar selection.",
  "Çalışma bilgileri yalnızca inceleme içindir. Şifre yenilemeden önce hesap sahibini önceden güvendiğin bir kanaldan doğrula.":
    "Study details are for review only. Confirm ownership through an established trusted channel before resetting a password.",
  "Bildirilen kelime sayısı / sistemdeki sayı":
    "Reported study count / recorded count",
  "Bildirilen son çalışma tarihi / sistemdeki tarih":
    "Reported last study date / recorded date",
  "Talebi kapat": "Close request",
  "Şifre yenileme talebi kapatıldı.": "Password recovery request closed.",
  "Hesap ayarlarından mevcut şifreni kullanarak şifreni değiştirebilirsin. Şifre değiştiğinde tüm oturumların kapanır. Kullanıcı adı sabittir. Giriş ekranındaki Şifremi unuttum formu kullanıcı adını ve hatırladığın çalışma bilgilerini yöneticiye iletir. Yönetici, hesap sahibini ayrıca doğrular.":
    "In Settings, use your current password to change it. Changing it signs you out of all sessions. Usernames are fixed. The Forgot password form sends your username and any study details you remember to an admin. The admin verifies ownership separately.",
});

export function passwordSettings(username: string) {
  return html`<header class="page-intro"><h1 class="page-heading">Ayarlar</h1></header>
    <form id="passwordSettingsForm" class="content-card profile-card form-grid">
      <div class="field fixed-username">
        <label for="settingsUsername">Kullanıcı adı</label>
        <div class="fixed-username-value">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
            <rect x="5" y="10" width="14" height="11" rx="2.5"/>
            <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>
          </svg>
          <input id="settingsUsername" value="${escape(username)}" autocomplete="username" readonly disabled aria-describedby="usernameHint">
        </div>
        <span id="usernameHint" class="field-hint">Kullanıcı adı değiştirilemez.</span>
      </div>
      <label class="field">Mevcut şifre<input name="currentPassword" type="password" autocomplete="current-password" required></label>
      <label class="field">Yeni şifre<input name="newPassword" type="password" autocomplete="new-password" required></label>
      <label class="field">Yeni şifreyi tekrar yaz<input name="confirmPassword" type="password" autocomplete="new-password" required></label>
      <p class="field-hint">Yeni şifre en az 12 karakter ve en fazla 72 UTF-8 baytı olmalıdır.</p>
      <p class="field-hint">Şifreni değiştirdiğinde tüm cihazlardaki oturumların kapanır.</p>
      <p class="login-alert" data-form-error role="alert" hidden></p>
      <div><button class="primary-button">Şifre değiştir</button></div>
    </form>
    <section class="content-card profile-card android-download">
      <div><strong>Vocab Android</strong>
        <p class="field-hint">İmzalı APK · Android 8 ve üzeri</p>
        <span role="status" id="androidStatus"></span>
      </div>
      <button class="secondary" type="button" id="downloadAndroid">Android için indir</button>
    </section>`;
}

export function passwordRecoveryForm() {
  return html`<h1>Şifre yenileme isteği</h1>
    <p>Bilgilerini yönetici inceleyecek. Buraya şifre yazma.</p>
    <form id="passwordRecoveryForm">
      <label class="field">Kullanıcı adı<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" minlength="3" maxlength="32" pattern="[A-Za-z][A-Za-z0-9_]{2,31}" required></label>
      <label class="field">Yaklaşık kaç farklı kelime çalıştın?<input name="studiedCount" type="number" min="0" max="10000000" step="1"></label>
      <label class="field">En son hangi gün kelime çalıştın?<input name="lastStudyDay" type="date"></label>
      <p class="field-hint">Hatırlamıyorsan boş bırakabilirsin.</p>
      <p class="login-alert" data-form-error role="alert" hidden></p>
      <button class="primary-button">Talebi gönder</button>
    </form>
    <p role="status" id="passwordRecoveryStatus" tabindex="-1"></p>
    <button type="button" class="text-button registration-link" id="backFromRecovery">Giriş ekranına dön</button>`;
}

function bindForm(
  form: HTMLFormElement,
  submit: (data: FormData) => Promise<void>,
  onError?: (error: api.AuthExpiredError) => void,
) {
  const button = form.querySelector("button")!;
  const notice = form.querySelector<HTMLElement>("[data-form-error]")!;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    const data = new FormData(form);
    button.disabled = true;
    form.setAttribute("aria-busy", "true");
    notice.hidden = true;
    try {
      await submit(data);
    } catch (error) {
      if (error instanceof api.AuthExpiredError && onError) {
        onError(error);
      } else {
        notice.textContent =
          error instanceof Error
            ? error.message
            : translate("Bir hata oluştu. Tekrar deneyebilirsin.");
        notice.hidden = false;
      }
    } finally {
      button.disabled = false;
      form.removeAttribute("aria-busy");
    }
  });
}

export function bindPasswordSettings(
  root: HTMLElement,
  onError: (error: api.AuthExpiredError) => void,
) {
  const form = root.querySelector<HTMLFormElement>("#passwordSettingsForm");
  if (!form) return;
  const download = root.querySelector<HTMLButtonElement>("#downloadAndroid");
  const status = root.querySelector<HTMLElement>("#androidStatus");
  if (download && status) download.onclick = async () => {
    download.disabled = true;
    status.textContent = translate("İndiriliyor…");
    try {
      const file = await api.androidPackage();
      if (!download.isConnected) return;
      const link = document.createElement("a");
      link.download = file.name;
      link.href = URL.createObjectURL(file.blob);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      status.textContent = file.name;
    } catch (error) {
      if (error instanceof api.AuthExpiredError) onError(error);
      else status.textContent = translate("Paket indirilemedi. Tekrar dene.");
    } finally {
      download.disabled = false;
    }
  };
  bindForm(
    form,
    async (data) => {
      const current = String(data.get("currentPassword") ?? "");
      const next = String(data.get("newPassword") ?? "");
      if (next !== data.get("confirmPassword"))
        throw new Error(translate("Yeni şifreler eşleşmiyor."));
      if ([...next].length < 12 || new TextEncoder().encode(next).length > 72)
        throw new Error(
          translate(
            "Yeni şifre en az 12 karakter ve en fazla 72 UTF-8 baytı olmalıdır.",
          ),
        );
      form.reset();
      await api.changePassword(current, next);
    },
    onError,
  );
}

export function bindPasswordRecovery(root: HTMLElement, back: () => void) {
  const form = root.querySelector<HTMLFormElement>("#passwordRecoveryForm")!;
  const status = root.querySelector<HTMLElement>("#passwordRecoveryStatus")!;
  bindForm(form, async (data) => {
    const count = String(data.get("studiedCount") ?? "");
    const day = String(data.get("lastStudyDay") ?? "");
    const result = await api.requestPasswordRecovery({
      username: String(data.get("username") ?? "").trim(),
      studiedCount: count === "" ? undefined : Number(count),
      lastStudyDay: day || undefined,
    });
    form.reset();
    form.hidden = true;
    status.textContent = translate(result.message);
    status.focus();
  });
  root.querySelector("#backFromRecovery")?.addEventListener("click", back);
}
