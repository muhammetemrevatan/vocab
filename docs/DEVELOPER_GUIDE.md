# Vocab — Geliştirici devir rehberi

Bu doküman, projeyi ilk kez açan bir geliştiricinin ürünü çalıştırması, iş kurallarını anlaması ve güvenli biçimde geliştirmeye devam etmesi içindir. Yalnızca tasarım önerilerini değil, kaynak kodda bugün uygulanan davranışları anlatır.

- Kaynak inceleme tarihi: **26 Ekim 2026**.
- İncelenen uygulama sürümü: **`a8c11d2`**. Bu referans üretimin o sürümde olduğunu garanti etmez; deploy ayrıca doğrulanmalıdır.
- Depo: `muhammetemrevatan/vocab`, varsayılan dal: `main`.
- Üretim adresi: `https://vocab.muhammetemrevatan.com`.
- Ürün sahibiyle iletişim Türkçe; kod, sembol ve değişken adları İngilizcedir. README İngilizcedir.

## Okuma sırası

1. Bu rehber: amaç, kurulum, mimari, dosyalar ve geliştirme akışı.
2. [Öğrenme ve ürün kuralları](LEARNING_RULES.md): soru sırası, puanlar, kotalar ve istisnalar.
3. [Veritabanı ve durum modeli](DATA_MODEL.md): koleksiyonlar, JSON durumları, ilişkiler ve bütünlük.
4. [API sözleşmesi](API_REFERENCE.md): uç noktalar, istek/yanıt örnekleri ve hatalar.
5. [Dağıtım ve işletim](deployment.md): Dokploy, Cloudflare, kullanıcı açma ve kalıcı veri.

## 1. Ürün ve kapsam

Vocab, kullanıcının kendi İngilizce kelimelerini ve örnek cümlelerini çalıştığı, hesap zorunlu bir web uygulamasıdır. Öğrenme verisi sunucudaki PocketBase veritabanına kaydedilir. Aynı kullanıcı farklı cihazlardan giriş yapabilir; hesaplar birbirinden ayrılır.

Ana ekranlar:

| Ekran | İşlev | Temel kaynak |
| --- | --- | --- |
| Giriş | Yönetici tarafından açılmış kullanıcıyla e-posta/parola girişi; alan bazında hata | `web/src/main.ts`, `web/src/api.ts` |
| Practice | Günlük kelime planı, iki çeviri yönü, ipucu, ek ve zor kelime çalışması | `web/src/views.ts`, `server/review.go`, `server/routes.go` |
| Phrase practice | 255 kalıplık başlangıç kataloğu, kelimelerden bağımsız plan | `server/phrases.go`, `server/phrase_catalog.go`, `web/src/phrase-views.ts` |
| Sentence practice | Çalışılmış kelimelerin cümlelerini Türkçeden İngilizceye çevirme | `server/sentences.go`, `web/src/sentences.ts` |
| Add word | Anlam, İngilizce cümle, Türkçe cümle çevirisi, görsel ve AI önerisi | `web/src/views.ts`, `server/routes.go` |
| My words | Arama, düzenleme, silme, Öğrenildi yıldızı, ilk masaüstü aktarımı | `web/src/views.ts`, `server/desktop_import.go` |
| Statistics | Words / Phrases / Sentences seçimi; günlük ve yön bazında sonuçlar | `web/src/views.ts`, `web/src/pagination.ts` |
| How it works | Kullanıcıya gösterilen güncel kurallar | `web/src/views.ts` içindeki `guide()` |

Arayüz İngilizce varsayılan ve Türkçe seçilebilir; açık/koyu tema ve mobil görünüm vardır. My words ile günlük istatistikler sayfa başına en fazla 20 kayıt gösterir. Masaüstündeki `.app` alanına 1024 piksel ve üzerinde `zoom: 0.8` uygulanır; giriş ekranı ve mobil ekran bu ölçeği kullanmaz.

Bu depo web uygulamasıdır. Daha önceki masaüstü uygulamasının `kelime-kutusu3.html`, `app/review.js`, `scripts/prepare-app.js` ve kısayol paketleme akışı bu deponun derleme zinciri değildir. Masaüstü geçmişi yalnızca veri aktarımında referanstır. Geçici tasarım projesi de üretim kaynağı değildir.

Kapsam dışındaki beklentiler: herkese açık kayıt ekranı, genel kullanıcı yedek içe/dışa aktarma ekranı, AI ile resim üretme/arama, çevrimdışı cevap kuyruğu ve cihazlar arasında anlık canlı eşitleme mevcut değildir.

## 2. Teknoloji ve çalışma topolojisi

| Katman | Mevcut seçim |
| --- | --- |
| Web | TypeScript, HTML şablonları, CSS, Vite; React/Vue kullanılmıyor |
| Sunucu | Go 1.25.0, PocketBase **v0.39.7**, `dbx`, `golang.org/x/text` |
| Veri | PocketBase'in yönettiği SQLite, JSON durum alanları ve korumalı dosyalar |
| Kimlik | PocketBase `users` auth koleksiyonu; ayrı superuser hesabı |
| AI | Önce Gemini, başarısızsa yapılandırılmış ücretsiz OpenRouter modeli |
| Dağıtım | Çok aşamalı Dockerfile, Compose, Dokploy / Traefik, Cloudflare |
| Test | Go `testing` / `httptest`; Node test runner ile `.mjs` web testleri |

Bağımlılıkların gerçek sürüm kaynağı `server/go.mod`, `server/go.sum`, `web/package.json` ve `web/package-lock.json` dosyalarıdır. `package.json` aralıkları ile lock dosyasındaki çözülmüş sürümleri karıştırmayın.

```mermaid
flowchart LR
    Browser[Tarayıcı: statik web ve kullanıcı tokenı] --> CF[Cloudflare: DNS / HTTPS proxy]
    CF --> Proxy[Dokploy / Traefik: TLS ve yönlendirme]
    Proxy --> App[Go / PocketBase :8080]
    App --> Static[pb_public: derlenmiş web]
    App --> Volume[pb_data: SQLite ve dosyalar]
    App --> Gemini[Gemini: isteğe bağlı]
    App --> Router[OpenRouter: ücretsiz modeller]
```

Web ile API üretimde aynı origin üzerinden sunulur. CORS/proxy gerektiren ayrı frontend sunucusu mevcut dağıtımın parçası değildir. AI anahtarları tarayıcıya gönderilmez. Model çağrıları yalnızca sunucudan yapılır.

## 3. İlk yerel kurulum

Gerekenler: Git, Go 1.25, Node.js 22.12 veya daha yeni bir Node 22 sürümü, npm. Docker yolu kullanılacaksa Docker/Compose gerekir. Gerçek hesap, üretim `pb_data` klasörü veya kişisel JSON dosyaları yerel test verisi olarak kullanılmamalıdır.

### Windows / PowerShell

Aşağıdaki komutlarda `<repo>` yerel Vocab checkout yoludur. `pb_public`, derlenmiş statik dosyalar için yerel hedef; `pb_data` yerel veritabanıdır.

```powershell
Set-Location '<repo>\web'
npm ci
npm run build
Set-Location '..\server'
go mod download
go build -o vocab.exe .
New-Item -ItemType Directory -Force pb_public | Out-Null
Copy-Item -Path '..\web\dist\*' -Destination '.\pb_public' -Recurse -Force
.\vocab.exe serve --http=127.0.0.1:8080
```

### Linux / macOS

Depo kökünden:

```sh
cd web
npm ci
npm run build
cd ../server
go mod download
go build -o vocab .
mkdir -p pb_public
cp -R ../web/dist/. pb_public/
./vocab serve --http=127.0.0.1:8080
```

`server/` çalışma dizini önemlidir: `main.go` statik dosyaları `./pb_public` yolundan, PocketBase kendi verisini varsayılan yerel veri dizininden açar. Uygulama `http://127.0.0.1:8080`, PocketBase yönetimi `http://127.0.0.1:8080/_/` adresindedir. Önce yerel superuser kurulumu tamamlanır, ardından yönetim panelinden `users` kaydı oluşturulur. Superuser ile günlük çalışma hesabı aynı şey değildir. Hesap/parola/API anahtarını kaynak dosyasına, loga veya dokümana yazmayın.

`npm run dev`, Vite'ı `127.0.0.1` üzerinde açar; depoda hazır bir Vite API proxy yapılandırması yoktur. Yalnız Vite çalıştırmak, göreli `/api/...` isteklerini Go sunucusuna otomatik taşımaz. En basit tam çalışan yol build + `pb_public` + Go sunucusudur. Ayrı frontend geliştirme sunucusu eklenecekse proxy ve CSP bilinçli yapılandırılmalıdır.

### Yerel Docker

Üretim Compose dosyası host portu yayımlamaz; Dokploy iç ağdan `8080` portuna yönlendirir. Yerel kullanım için ayrı `compose.local.yaml` örneği:

```yaml
services:
  vocab:
    ports:
      - "127.0.0.1:8080:8080"
```

```sh
docker compose -f compose.yaml -f compose.local.yaml up --build
```

Bu örnek yalnız yerel erişim içindir; üretime rastgele host portu eklemeyin. AI olmadan kelime, kalıp ve hazır cümlelerin deterministik değerlendirmesi çalışır; AI gerektiren düğmeler anlaşılır hata döndürür.

## 4. Kod haritası

| Dosya | Sorumluluk / ne zaman bakılır? |
| --- | --- |
| `server/main.go` | PocketBase başlangıcı, migration kaydı, statik servis ve CSP |
| `server/routes.go` | Ortak auth/no-store middleware; kelime CRUD, günlük next/answer, resim, AI önerisi ve context yolları |
| `server/review.go` | İş kurallarının çekirdeği: durum tipleri, normalizasyon, ilk deneme, tekrar, puan, zorluk, soru seçimi |
| `server/phrases.go` | Kalıp eşleştirme, katalog kurulumu ve bağımsız state/next/answer |
| `server/phrase_catalog.go` | Sürüm kontrollü başlangıç kalıpları ve kabul edilen alternatifler |
| `server/sentences.go` | Cümle çifti, taslak/onay, kaynak senkronu, revision, ses verisi, aktif soru ve isteğe bağlı AI yargısı |
| `server/hard_practice.go` | Günlük plan bitiş kontrolü ve zorluk >= 3 havuzu |
| `server/ai.go` | Sağlayıcı sırası, zaman aşımı, HTTP çağrısı, JSON doğrulama, ücretsiz model kısıtı |
| `server/ai_limit.go` | Kullanıcı başına kayan bir dakikada 6 AI işlemi; süreç içi mutex/map |
| `server/desktop_import.go` | Tek seferlik masaüstü JSON planı, doğrulama, ID eşleme ve atomik aktarım |
| `server/migrations/` | Koleksiyonlar, ilişkiler, benzersiz indeksler ve erişim/rate-limit kurulumu |
| `web/src/main.ts` | Ana durum, render, giriş, gezinme, kelime/kalıp controller ve olay bağlama |
| `web/src/views.ts` | HTML şablonları: practice, formlar, liste, istatistik ve `guide()` |
| `web/src/sentences.ts` | `SentencePractice` controller ve cümle ekranının şablonu |
| `web/src/phrase-views.ts` | Kalıp ekranı ve istatistik türü seçicisi |
| `web/src/api.ts` | Auth saklama, tek HTTP katmanı, timeout ve güvenli ağ tekrarı, resim object-URL belleği |
| `web/src/answer-state.ts` | Sunucunun küçük answer güncellemesini bellekteki state'e birleştirme |
| `web/src/types.ts` | TypeScript DTO'ları; backend tiplerinin istemciye gereken alt kümesi |
| `web/src/i18n.ts` | Dil durumu, çeviri kaydı, `html` / `translate`; kullanıcı içeriğine dokunmama |
| `web/src/api-messages.ts` | Sunucu ve bağlantı hatalarının İngilizce karşılıkları |
| `web/src/ui.ts` | HTML escape, tarih/yüzde biçimi, işaretli cümle ve tarayıcı seslendirme |
| `web/src/pagination.ts` | 20'li istemci sayfalaması, filtreleme, sayfa sınırı ve gezinme |
| `web/src/style.css` | Tema değişkenleri, responsive kurallar, masaüstü ölçeği ve bileşenler |
| `web/src/overrides.css` | Eski yardımcı CSS; ana girişte import edilmiyor. Etkin stil kaynağı sanmayın |
| `web/index.html`, `web/public/` | Vite başlangıcı, favicon ve statik varlıklar |
| `.github/workflows/build.yml` | Frontend/backend CI işleri |
| `Dockerfile`, `compose.yaml`, `.env.example` | Derleme, çalışma ortamı ve değişken örnekleri |

`style.css` içinde birden fazla tarihsel katman ve aynı seçici için sonraki override'lar vardır. Değişiklik öncesi son kazanan kuralı ve medya sorgularını kontrol edin; dosyanın ilk eşleşmesini düzenlemek yeterli olmayabilir.

## 5. Uçtan uca veri akışı

### Giriş ve ilk yükleme

1. `main.ts` tema/dil tercihini yerel depolamadan alır ve ilk görünümü oluşturur.
2. `api.login()` PocketBase `users/auth-with-password` yoluna gider.
3. Token ve kullanıcı kaydı `localStorage` içindeki `vocab_auth` alanına yazılır. Bu şifrelenmiş bir parola kasası veya HttpOnly cookie değildir; XSS koruması önemlidir.
4. `refresh()` kelime state'ini alır; `next()` soruyu sunucudan seçtirir.
5. Dil/tema `vocab-language` / `vocab-theme` anahtarlarında hatırlanır. Kelimelerin asıl kaydı localStorage değildir.
6. API 401 döndürürse token temizlenir, controller durumları sıfırlanır ve giriş ekranına dönülür. Özel bir sessiz token refresh akışı uygulanmıyor.

### Normal cevap

```mermaid
sequenceDiagram
    participant UI as main.ts / SentencePractice
    participant API as Go API
    participant DB as PocketBase / SQLite
    UI->>API: answer + requestId
    API->>DB: owner + requestId makbuzunu ara
    alt Önceden kaydedilmiş
        DB-->>API: Saklanan sonuç
    else Yeni cevap
        API->>DB: Güncel kaydı oku, kuralları uygula
        API->>DB: Öğe + günlük sonuç + progress + makbuzu transaction içinde kaydet
    end
    API-->>UI: Sonuç + değişen öğe + günlük kayıt + küçük özet
    UI->>UI: applyAnswerUpdate ile belleği güncelle ve sonucu göster
```

Normal akışta her cevaptan sonra tüm kelime listesini indiren `GET /state` çağrısı yapılmaz. `applyAnswerUpdate()` öğeyi güncellerken eski resim bilgisini korur, günlük kaydı tarihe göre ekler/değiştirir ve study/progress/tomorrow özetlerini uygular. Eksik eski yanıt biçiminde veya bilinmeyen öğede tam state yenilemesi geri dönüş yoludur. Bu uyumluluk dalını kaldırmadan eski açık sekmeleri ve dağıtım geçişini düşünün.

### Cihazlar, cache ve ağ hataları

- Liste ve özetler açık sekmenin belleğindedir; resimler özel blob/object URL cache'inde tutulur ve çıkışta serbest bırakılır.
- İkinci cihazın yaptığı değişiklikler ilk sekmeye WebSocket/polling ile anında itilmez. Yeni yükleme veya ilgili state isteği gerekir.
- İşlem sunucuda kaydedilmeden doğru/yanlış sonucu uydurulmaz. Offline cevap kuyruğu yoktur.
- Normal kelime/kalıp cevabı ve AI'sız cümle cevabında deneme başına 8 saniye, yalnız ağ kesintisinde **bir** otomatik tekrar vardır. Gövde, `requestId` ve verilen cevap aynıdır.
- `TypeError`, `NetworkError`, `TimeoutError`, `AbortError` bu ağ yolu için tanınır. HTTP doğrulama, auth, limit ve sunucu hatası otomatik tekrar edilmez.
- AI cümle değerlendirmesi otomatik tekrar edilmez; genel API varsayılanı 60 saniye, giriş isteği 30 saniyedir. Ek/zor çalışma answer çağrıları kısa timeout yolunu kullanmaz.
- Yanıt kaybolsa bile ilk istek DB'ye ulaşmış olabilir. Manuel yeniden denemede yeni requestId üretip çift kayıt oluşturmayın. Cevap metni/öğe değişince yeni kimlik üretilir.
- Taslak cevap yalnız açık sekmenin belleğinde korunur; sayfayı kapatmaya/yenilemeye dayanıklı bir autosave özelliği değildir.

## 6. Güvenlik ve veri sınırları

Bütün `/api/wordbox` yolları `users` auth gerektirir ve `Cache-Control: no-store` döndürür. Sunucu tokenın sahibini kendisi belirler; istemcinin `owner` seçmesine izin vermez. Koleksiyon yazmaları standart PocketBase REST API üzerinden kapalıdır; özel route'lar transaction ve owner kontrolü yapar. Cümle koleksiyonunun doğrudan list/view yolu da kapalıdır. Ayrıntılar: [veri modeli](DATA_MODEL.md).

Kullanıcı içeriğini `html` şablonuna eklemeden `escape()` uygulayın. `html` otomatik escape yapmaz; yalnız statik parçaları çevirir. AI çıktısı da güvenilir HTML değildir. CSP statik giriş yanıtında aynı origin kaynaklarını esas alır; görsellerde `blob:` izinlidir. Auth tokenını loglamayın; API anahtarlarını `VITE_` değişkenlerine koymayın.

Resimler yalnız JPG/PNG/WebP, en fazla 5 MiB ve korumalı alandadır. `GET /words/{id}/image` kullanıcı sahipliğini doğrular, özel içerik türünü ve `nosniff` başlığını gönderir. Google görsel düğmesi dışarıda arama açar; AI görsel indirme/üretme yapmaz. Dosya seçme, sürükle-bırak ve resim panosu desteklenir; kayıt öncesi object-URL önizlemesi vardır.

Günlük çalışma kilidi bir sınav güvenlik sistemi değildir. Kullanıcının kendi kelimeleri okunabilir; cümle state'i hazırlık için referans metinleri içerebilir, yeni cümlede İngilizce ses açıkça gönderilir. Arayüzde gizli olan metnin API'de hiçbir şekilde bulunmadığını varsaymayın.

## 7. AI entegrasyonu

Anahtarlar ve modeller:

| Değişken | Varsayılan / davranış |
| --- | --- |
| `GEMINI_API_KEY` | Boşsa Gemini atlanır |
| `GEMINI_TEXT_MODEL` | `gemini-3.1-flash-lite` |
| `OPENROUTER_API_KEY` | Boşsa OpenRouter atlanır |
| `OPENROUTER_TEXT_MODEL` | `openrouter/free`; yalnız bu değer veya `:free` ile biten model kabul edilir |

İstek sırası Gemini → OpenRouter'dır; yalnız tanımlı anahtarlar denenir. HTTP hatası, ağ hatası, süre aşımı, boş/bozuk JSON veya iş alanı doğrulamasından geçmeyen içerik diğer sağlayıcıya geçirebilir. Her sağlayıcı 20 saniye ile sınırlıdır; çağrılar seri yapılır. Sağlayıcı anahtarı, upstream yanıt gövdesi ve özel hata ayrıntıları kullanıcıya açılmaz; sağlayıcı adı ve HTTP kodu gibi sınırlı teşhis bilgisi dönebilir.

AI kullanım yerleri:

- Kelime önerisi: `meanings`, `sentence`, tam çeviri olan `sentenceTr` üretir.
- İsteğe bağlı context: iki İngilizce örnek ve o örneklerdeki hedef kelimenin anlamlarını üretir. `ContextExample.meanings` cümlenin tam çevirisi değildir.
- Cümle hazırlığı: mevcut İngilizce örneğin Türkçe taslağını üretir; onaylanana kadar sorulmaz.
- Cümle değerlendirme: yalnız kullanıcı isterse alternatif İngilizce çeviriyi değerlendirir. Olumsuzluk, zaman, eksik yan cümle ve belirgin dilbilgisi hataları promptta kontrol edilir. AI doğruluğu garanti değildir.

`allowAIGeneration()` kullanıcı başına kayan dakikada en fazla 6 işlemi sınırlar; süreç yeniden başlayınca bellekteki limit sıfırlanır. Ayrıca migration'da `/api/wordbox/ai/` öneki için PocketBase rate limit kuralı vardır; bu önek tek başına diğer AI yollarını kapsamaz. Context cache'i varsa yeni üretim yapılmaz. OpenRouter'ın dış kota, model erişimi ve hizmet durumu uygulamadaki bu limitten ayrıdır; burada sabit ücretsiz günlük kota garantisi verilmez. Gemini ücretlendirmesi Google projesine bağlıdır.

## 8. Testler ve doğrulama

Depo kökünden modüllere ayrı girilir; kökte Go workspace veya kök npm paketi beklemeyin.

```sh
cd web
npm ci
npm test
npm run build
cd ../server
go build ./...
go test ./...
go vet ./...
```

Web build, strict TypeScript kontrolü + Vite build yapar. `noUncheckedIndexedAccess`, kullanılmayan yerel/parametre kontrolleri açıktır. Node testleri TypeScript'in silinebilir tiplerini doğrudan okur; Node strip-types ile uyumsuz çalışma zamanı TypeScript yapıları eklemeyin. `.ts` uzantılı bazı importlar test runner için bilinçli kullanılır.

| Test dosyası | Koruduğu davranış |
| --- | --- |
| `server/review_test.go` | İlk kalıcılık denemesi, günlük 5, bağımsız yönler, aralıklar, paired wrong |
| `server/routes_test.go` | Auth/owner, transaction, idempotency, eşzamanlı kayıt ve resim |
| `server/word_editing_test.go` | Günlük kilit, boş ipucu, yalnız mevcut kelime istisnası |
| `server/phrases_test.go` | 255 katalog, normalizasyon ve ayrı kalıp geçmişi |
| `server/sentences_test.go` | Kota, onay, aktif soru, revizyon, AI hatası, destekli cevap ve miras istemci |
| `server/ai_test.go` | Sağlayıcı geçişi, süre/ağ hatası, anahtar gizleme ve ücretli model reddi |
| `server/desktop_import_test.go` | Atomik aktarım, yinelenen dosya ve uyumluluk |
| `server/hard_practice_test.go`, `server/http_flow_test.go` | Zor çalışma koşulları, gerçek HTTP girişi ve katı JSON |
| `web/tests/answer-state.test.mjs` | Küçük güncelleme, resim/tarih koruma ve tekrar birleştirme |
| `web/tests/network-retry.test.mjs` | Kayıp yanıt/gövde, aynı requestId, deneme sınırı, AI'yı tekrarlamama |
| `web/tests/sentences.test.mjs` | İsteğe bağlı tab, metin görünürlüğü, ses, çeviri hazırlığı ve ayrı istatistik |
| `web/tests/phrase-views.test.mjs`, `web/tests/pagination.test.mjs` | Kalıp kontrolleri ve 20'li sayfalama |
| `web/tests/i18n.test.mjs`, `web/tests/views.test.mjs`, `web/tests/ui.test.mjs` | Dil, kritik butonlar, escape ve cümle işaretleme |

Go route testleri `t.TempDir()` içinde PocketBase kurar; özel `newRouteFixture()` iki izole kullanıcı üretir. AI testleri HTTP transport'u taklit eder; gerçek kota/para harcamaz. Bu testler gerçek sağlayıcının mevcut model erişimini veya canlı sunucunun çalıştığını kanıtlamaz. İncelenen sürümde 50 üst düzey Go test fonksiyonu ve 45 web testi vardı; sayı değişebilir, sabit sözleşme değildir.

Manuel kabulte masaüstü ve mobil, açık/koyu tema, English/Türkçe, iki kullanıcı izolasyonu, ilk yanlışın iki yöne kaydı, eksik ipucu düzenleme, cümle onayı, ağ kopmasında aynı cevapla tekrar ve sayfa yenilemesi kontrol edilmelidir. Gerçek kullanıcı cevaplarını sırf test amacıyla göndermeyin.

## 9. CI ve dağıtım

`.github/workflows/build.yml`, `main` push ve PR olaylarında iki bağımsız iş çalıştırır. Frontend: npm ci/test/build. Backend: go build/test/vet. Aynı ref için eski çalışma iptal edilir; yetki `contents: read` ile sınırlıdır. Mevcut workflow Docker imajını registry'ye yayımlamaz ve üretime deploy yapmaz.

Dockerfile, Node 22 Alpine ile web'i ve Go 1.25 Alpine ile backend'i derler; son imaj Alpine 3.22, `tzdata` ve sertifikalar içerir, root olmayan `vocab` kullanıcısıyla çalışır. Compose `build: .` kullandığı için Dokploy deploy sırasında yeniden derleyebilir. GitHub CI'dan önceden derlenmiş imaj kullanımı yalnız olası iyileştirmedir; uygulanmış özellik değildir.

Kalıcı veri `vocab_data:/app/pb_data` named volume içindedir. Deploy'da mevcut volume korunmalıdır. Tek SQLite veri dizinini birden çok uygulama instance'ına bağlamayın. PocketBase migration'ları başlangıçta uygulanır; uygulanmış migration dosyalarını yeniden adlandırmayın veya geçmiş şemayı sessizce değiştirmeyin. Şema değişikliği yeni migration ile yapılmalıdır. Eski imajı geri yüklemek yeni DB şemasını otomatik geri almaz; veri uyumluluğu ayrı değerlendirilir.

Bu projedeki çalışma şekli, kodu GitHub'a göndermek ve Dokploy'dan ayrıca deploy etmektir. `git push` başarıyla bitti diye canlı güncellendiğini söylemeyin. Mevcut CI sonucu da canlı deploy kanıtı değildir. Kurulum ayrıntıları [deployment.md](deployment.md) içindedir. Dokümandaki alan adı beklenen yapılandırmadır; Cloudflare Access, sunucu yedeği veya güvenlik duvarının canlıda etkin olduğunu kaynak koddan doğrulayamazsınız.

## 10. Performans ve hata ayıklama

| Belirti | Kontrol | Anlamı / yaklaşım |
| --- | --- | --- |
| Her cevapta answer ardından büyük state isteği | Network Initiator dosyasını, canlı HTML'deki asset hash'ini karşılaştır | Eski açık sekme eski bundle'ı çalıştırabilir; tamamlanmış kayıttan sonra Ctrl+Shift+R ile yenileyin |
| Checking uzun, ardından NetworkError / unclean shutdown | Network Timing, HTTP durumunun varlığı, transport hatası | Tek görüntüden VPS yetersizliği çıkarılmaz; aynı requestId ile sınırlı retry gerekir |
| Cümle answer hızlı ama tam ekranda bekleme | Ek API istekleri, JSON işleme, eski istemci | `applyAnswerUpdate` yerine gereksiz tam refresh eklenmediğini kontrol edin |
| AI önerisi hata | Anahtarların container'a geçirildiği, provider HTTP kodu, model ve limit | Compose Environment + redeploy; anahtarı loglamayın, 429'u otomatik ücretli modele taşımayın |
| Cümle görünmüyor | Kaynak `asked > 0`, İngilizce örnek, Türkçe onay, kaynak revizyon eşleşmesi | Taslak, hiç çalışılmamış veya değiştirilmiş kaynak sorulmaz |
| Ekle/düzenle kapalı | `wordEditingLocked`, mixed soru varlığı, CompletedDay ve istisna sequence'i | Yalnız bir yönü bitirmek genel günlük planı bitirmek değildir |
| Cümle sesi yok | Tarayıcı SpeechSynthesis, İngilizce ses, kullanıcı etkileşimi | Ses motoru tarayıcı/cihazdan gelir; AI TTS servisi yoktur; Dinle düğmesiyle deneyin |
| Deploy sonrası 404 | Traefik domain/service/8080, container sağlığı, pb_public | Cloudflare cache'ini suçlamadan origin yönlendirmesi ve imajı kontrol edin |

Cümle answer yanıtında `Server-Timing: app;dur=...` sunucu işlem süresini milisaniye cinsinden verir; bu her endpoint için global instrumentation değildir ve tüm ağ süresini ölçmez. `/api/health` hızlı olması, gerçek answer/DB transaction'ının hızlı olduğunu kanıtlamaz. VPS'den yapılan public curl de son kullanıcının bilgisayarından sunucuya giden yolu ölçmez.

Sunucuda salt okunur ilk ölçümler: `uptime`, `free -h`, `df -h /`, `vmstat 1 5`, `docker stats --no-stream`. Disk kapasitesi, disk gecikmesiyle aynı metrik değildir. Tek anlık düşük yük ölçümü aralıklı bir sorunu dışlamaz. Kaynak ölçümü olmadan VPS yükseltme, DB değiştirme veya sunucuyu yeniden başlatma kararı vermeyin.

## 11. Bilinen sınırlar ve teknik dikkat noktaları

Bunlar tamamlanmış özellikler gibi sunulmamalıdır:

- `allRecords()` en fazla **10.000** kayıt yükler. Sayfa başına 20 gösterim sunucu tarafı pagination değildir; büyük veri ve eski günlükler için API tasarımı yeniden ele alınmalıdır.
- Tam state bazı ekran girişlerinde hâlâ tüm öğeleri yükler; answer sonrası küçük güncelleme bütün sunucu taramalarını ortadan kaldırmaz.
- Günlük kilit ekleme/düzenleme/görsel/AI önerisi için sunucuda uygulanır. `DELETE /words/{id}` ve Öğrenildi yıldızının mevcut route'u aynı kilidi çağırmaz. Normal extra answer endpoint'i de hard endpoint'inin bitiş kontrolünü çağırmaz; UI extra'yı tamamlanma sonrasına yerleştirir. Dokümana bakıp bu kontrollerin hepsinin aynı olduğunu varsaymayın.
- Word answer route'u her cevapta global aktif soru eşleştirmesini zorunlu tutmaz; eksik-ipucu özel isteğinde kontrol eder. Kalıp ve cümle answer yollarında aktif soru kontrolü vardır. Yeni bir sınav/anti-cheat vaadi bu haliyle verilemez.
- `progress.CompletedDay`, o gün tamamlandığını hatırlar. Aynı gün sonradan oluşan değişikliklerle davranışını etkileyebilir; yalnızca DOM düğmelerini açıp kapatan bir alan sanmayın.
- Cümle state GET'i salt okuma değildir: çalışılmış kelimelerde kayıtlı/onaylı çeviriyi cümle koleksiyonuyla eşleyebilir. Bu yazma yan etkisini cache veya salt okuma varsayımlarıyla bozmayın.
- Şimdilik kaynak kelime başına tek cümle çifti vardır. Çoklu cümle özelliği benzersiz indeks ve source/revision ilişkisini değiştirmeyi gerektirir.
- Cümle değerlendirmesinde AI onayladığı alternatif gelecekte deterministik kabul edilir. Yanlış AI kabulünün etkisini göz önünde bulundurun; tam bir dilbilgisi motoru yoktur.
- Cümle hazırlanırken tüm kaynak kelimelerden harita kurulabilir. Kayıt başına ayrı DB sorgusu veya answer sonrası tüm state'i yeniden indirme ekleyerek önceki performans sorununu geri getirmeyin.
- Gün içi `firstAttempts` ve `recentAnswers` dizileri son 20 kayıtla sınırlıdır. Bunlar sınırsız deneme günlüğü değildir. Makbuzlar da cevap metninin tam audit günlüğü olarak tasarlanmamıştır.
- AI limit map'i yalnız süreç belleğindedir; yatay ölçekli ortak limiter, sağlık paneli, sürekli performans izleme veya tam tracing altyapısı yoktur.
- `localStorage` tokenı XSS riskine açıktır. HttpOnly cookie'ye geçiş ayrı bir auth/CSP/CSRF tasarımı gerektirir.
- Üretim DNS, sertifika, sağlayıcı kotası, anahtarlar, yedek zamanlaması ve VPS durumu bu depoda gizli/live veri olarak tutulmaz.

## 12. Değişiklik yapma rehberi

| İstenen değişiklik | İlk bakılacak yerler | Korunacaklar |
| --- | --- | --- |
| Günlük yeni öğe sayısı | `studyFor`, `selectQuestion`, guide, review/route testleri | Kelime ve kalıp ortak çekirdeği; cümle de aynı study hesabını kullanır |
| Tekrar aralığı / başarı hesabı | `applyAnswer`, `trackAccuracy`, `studyFor` | İlk öğrenme gününü ve gün içi tekrarları kalıcılık puanına katmama |
| İlk yanlışın iki yöne yayılması | `applyWordAnswer`, word answer route | Generic `applyAnswer` değişirse kalıp/cümleye istemeden yayılabilir |
| İpucu düzenleme | `requireWordEditing`, progress izin alanları, action `hint` / `edit-current` | Yalnız mevcut kelime, aynı gün/sequence, ikinci yanlış oluşturmama |
| Yeni kelime alanı | `WordState`, validation/CRUD, TypeScript types, form, AI, import | Eksik eski istemci alanı mevcut bilgiyi silmemeli |
| Cümle çevirisi / değerlendirme | `sentences.go`, `SentencePractice`, migration 003 | Taslak onayı, revision ve active kontrolü, AI'yı transaction dışında tutma |
| AI sağlayıcısı | `ai.go`, Compose, env örneği, test transport'u | Zaman sınırı, çıktı doğrulama ve ücretsiz OpenRouter kısıtı |
| Yeni UI metni | İlgili view + i18n/API messages | Kullanıcı metnini çevirmeme/HTML escape; iki dilde test |
| Görsel / responsive | `style.css`, word form picker, ui | Mobilde taşma, 80% masaüstü ölçeği, blob URL temizliği |
| Yeni alıştırma türü | Ayrı koleksiyonlar/receipt/progress, Tab, StatsKind, API ve rehber | Kelime/kalıp/cümle geçmişini birbirine karıştırmama |

Kod standartları: İngilizce adlandırma; HTML/CSS/TypeScript'te okunur yapı, küçük sorumluluklar ve tekrar etmeyen mantık; yeni açıklama/yorum satırları yerine gerekçeyi bu belgelerde tutma. TypeScript DTO'larıyla Go JSON etiketlerini birlikte değiştirin. Mevcut testlerin yalnız beklentilerini gevşetmek yerine değişen kuralın invariant'ını açıkça test edin.

İş kuralı değiştiğinde kullanıcıdaki **How it works / Nasıl çalışır?** açıklamasını aynı değişiklikte güncelleyin. Web kaynağı `web/src/views.ts` içindeki `guide()` bölümüdür; eski masaüstü HTML kaynağını veya üretilmiş `web/dist` dosyalarını düzenlemeyin.

İyi bir teslimat: ilgili testler + build/CI, gerekirse izole tarayıcı kontrolü, güncel rehber/API/veri modeli, açık migration etkisi, commit ve deploy durumunun birbirinden ayrı raporu. Yeni ortam değişkenlerini hem Compose'a hem `.env.example` ve işletim belgesine ekleyin. Gerçek anahtarı hiçbir aşamada commit etmeyin.
