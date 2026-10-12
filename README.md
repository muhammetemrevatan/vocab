# Vocab

İngilizce kelimeleri aralıklı tekrarlarla çalışmak için kullanıcı hesabına bağlı web uygulaması. Kelimeler, görseller, iki çeviri yönünün ilerlemesi ve günlük istatistikler sunucudaki PocketBase veritabanında tutulur.

## Teknolojiler

- Ön yüz: TypeScript, HTML/CSS ve Vite.
- Sunucu: Go 1.25 ve PocketBase 0.39.
- Dağıtım: Docker Compose, Dokploy ve Cloudflare DNS.
- İsteğe bağlı cümle desteği: sunucudan Gemini API.

## Proje yapısı

```text
web/                 TypeScript arayüzü
server/              API ve tekrar hesaplamaları
server/migrations/   Koleksiyonlar ve erişim kuralları
compose.yaml         Kalıcı veritabanı birimiyle dağıtım
Dockerfile           Ön yüz ve sunucu derlemesi
docs/deployment.md   Kurulum ve sunucu işletimi
```

## Yerelde çalıştırma

Go 1.25 ve Node.js 22.12 veya daha yeni bir 22 sürümü gerekir.

```sh
cd web
npm ci
npm run build
cd ../server
go build -o vocab .
```

Üretilen `web/dist` içeriğini sunucunun çalışma dizinindeki `pb_public` klasörüne kopyalayın. Sunucuyu aynı dizinden başlatın:

```sh
./vocab serve --http=127.0.0.1:8080
```

Alternatif olarak Docker ile uygulamayı oluşturup başlatın:

```sh
docker compose up --build -d
```

Compose servisi dışarıya port açmaz; Dokploy ters vekili 8080 portuna yönlendirilir. Yerel tarayıcı kullanımı için ayrı bir geliştirme override dosyasında `127.0.0.1:8080:8080` port eşlemesi ekleyebilirsiniz.

## Hesaplar ve veriler

Hesaplar PocketBase yöneticisi tarafından açılır; herkese açık kayıt akışı yoktur. Her kullanıcı kendi kelimelerine, görsellerine ve çalışma verilerine erişir. Kullanıcı arayüzünde yedek içe/dışa aktarma bulunmaz. Otomatik kayıt sunucuda yapılır.

`pb_data` dizini kalıcı depolamadır. Gerçek kullanıcı verileri, API anahtarları, masaüstü yedekleri ve üçüncü taraf kelime listeleri kaynak depoya eklenmez.

## Kurulum

Dokploy, alan adı, ilk yönetici hesabı ve sunucu verilerinin korunması için [dağıtım belgesini](docs/deployment.md) izleyin. Gemini anahtarı yalnız sunucu ortam değişkeninde tutulur.

## Masaüstünden ilk taşıma

Boş hesaptaki Kelimelerim sekmesinde masaüstü JSON dosyası seçilebilir. Kelimeler, iki yönün tekrar geçmişi, günlük istatistikler, örnek cümleler ve görseller tek işlemde taşınır. Eski kimlikler günlük kayıtların bağlantıları korunarak yeni sunucu kimliklerine eşlenir. Veriler yalnızca giriş yapan kullanıcıya yazılır. Dolu hesaplara aktarım reddedilir; aynı dosya yeniden gönderilirse önceki taşıma sonucu döner ve kayıtlar çoğalmaz. Bu adım sürekli bir yedek yönetimi akışı değildir. Dosya sınırı 32 MB, görsel sınırı 5 MB'dir.
