# Dokploy dağıtımı

[Devir rehberi](DEVELOPER_GUIDE.md) · [API sözleşmesi](API_REFERENCE.md) · [Veri modeli](DATA_MODEL.md)

## 1. Kaynak ve Compose servisi

1. Dokploy üzerinde `vocab` projesini ve production ortamında bir **Compose** servisini oluşturun.
2. Kaynak olarak GitHub sağlayıcısını, `muhammetemrevatan/vocab` deposunu ve `main` dalını seçin. Compose dosya yolu `compose.yaml` olmalıdır.
3. Depo private olduğu için Dokploy GitHub App kurulumunun `muhammetemrevatan/vocab` deposuna erişimi olmalıdır. Depo listede görünmüyorsa App kurulum kapsamına bu depoyu ekleyin. Kimlik doğrulamasız Git URL'si private depoya erişim sağlamaz; tokenı Compose dosyasına veya clone URL'sine yazmayın.
4. Ortam değişkenlerini Dokploy Environment sekmesinde girin:

```dotenv
TZ=Europe/Istanbul
GEMINI_API_KEY=
GEMINI_TEXT_MODEL=gemini-3.1-flash-lite
OPENROUTER_API_KEY=
OPENROUTER_TEXT_MODEL=openrouter/free
```

Gemini ve OpenRouter anahtarlarının ikisi de boşsa mevcut cümleler kullanılabilir; yeni AI önerisi üretilemez. Gemini başarısız olursa OpenRouter otomatik denenir. Yalnız OpenRouter anahtarıyla da çalışır. OpenRouter yalnızca openrouter/free veya :free ile biten ücretsiz modelleri kabul eder. Gemini ücretlendirmesi Google hesabı ayarlarına bağlıdır. Model erişimi Google hesabının kota ve izinlerine bağlıdır. Gerçek anahtarı GitHub'a veya `VITE_` ile başlayan ön yüz değişkenlerine koymayın.

Servis `vocab`, iç port `8080`, veritabanı birimi `vocab_data:/app/pb_data` şeklindedir. Her yeniden dağıtımda aynı birimi koruyun; **Fresh Volumes** kullanıcı verilerini sıfırlayabilir.

## 2. DNS ve HTTPS

Cloudflare üzerinde `vocab` A kaydını VPS adresine yönlendirin. VPS adresini Dokploy Web Server sayfasındaki **Server IP** alanından doğrulayın. Dokploy DNS Provider bağlıysa kayıt Dokploy içinden de açılabilir.

Dokploy Domains sekmesinde:

- Host: `vocab.muhammetemrevatan.com`
- Service: `vocab`
- Container port: `8080`
- Path: `/`
- HTTPS: açık; Let's Encrypt sertifikası

Cloudflare SSL/TLS modu **Full (strict)** olmalıdır. API, oturum açma ve yönetici yollarına Cache Everything kuralı uygulamayın. Sertifika kurulumu tamamlandıktan sonra Cloudflare proxy açılabilir. PocketBase yönetici yolu `/_/` için Cloudflare Access veya VPS erişim kısıtı kullanılması önerilir.

## 3. İlk yönetici ve kullanıcı hesabı

PocketBase yönetici hesabı uygulama kullanıcılarından ayrıdır. İlk yönetici hesabını sunucunun başlangıç kurulum ekranından oluşturun ya da Dokploy Terminal bölümünde `vocab superuser upsert` komutunu kullanın. Parolayı loglara veya kaynak depoya yazmayın.

Yönetici panelinde `users` koleksiyonunda her kişi için hesap açın. Uygulama giriş ekranı bu hesapların e-posta ve parolasını kullanır. Herkesin kelimeleri ve skorları `owner` alanıyla ayrılır. Yönetici hesabıyla günlük çalışma yapılmaz.

## 4. Veritabanının korunması

Uygulama kayıtları `pb_data` altında SQLite veritabanında ve dosya depolamasında tutulur. Named volume kalıcılığı yeniden dağıtımlar için yeterlidir; VPS disk kaybına karşı ayrıca sunucu yedeği gerekir.

PocketBase yönetici panelindeki veritabanı snapshot zamanlamasını yapılandırın ve snapshotları VPS dışında saklayın. Alternatif olarak Dokploy Volume Backups üzerinden bir hedef tanımlayın. Canlı SQLite dosyasını tek başına kopyalamayın; PocketBase snapshotını kullanın veya servisi durdurup bütün `pb_data` birimini birlikte alın. Geri yükleme denemesini ayrı bir ortamda yapın.

Bu işlem sunucu işletimi içindir; uygulamada kullanıcının yedek indirme/yükleme akışı bulunmaz.

## 5. Dağıtım kontrolü

- `/api/health` yanıtı başarılı olmalı; Compose healthcheck bunu izler.
- İki farklı uygulama hesabının verileri birbirine görünmemeli.
- Servisi yeniden dağıttıktan sonra kelime ve istatistikler korunmalı.
- Oturum açılmadan kullanıcı verilerine erişilememeli.
- AI anahtarı tarayıcıya gönderilmemeli.

Aynı SQLite birimine birden fazla PocketBase instance bağlamayın. Bu yapı tek VPS üzerinde tek uygulama instance çalıştırmak içindir.

## Cümle alıştırması

Dağıtımda `003_sentences.go` migrasyonu `sentences`, `sentence_daily_stats`, `sentence_progress` ve `sentence_answer_receipts` koleksiyonlarını oluşturur. Mevcut kelime/kalıp geçmişine dokunmaz. Yeni bir ortam değişkeni gerekmez; çeviri hazırlama ve isteğe bağlı cevap değerlendirme aynı Gemini/OpenRouter bağlantısını kullanır. Eski İngilizce cümleler Cümle hazırlığı ekranından tek tek çevrilip onaylanır; onaysız taslaklar sorulmaz. AI işlemleri otomatik toplu başlatılmaz. Dağıtım sonrası açık sekmeleri yenileyin.
