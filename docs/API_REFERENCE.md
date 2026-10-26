# Vocab — API sözleşmesi

Bu belge `server/routes.go`, `server/phrases.go`, `server/sentences.go` ve `web/src/api.ts` içindeki mevcut sözleşmeyi özetler. Alanların ayrıntılı tip kaynağı Go JSON etiketleri ile `web/src/types.ts` dosyasıdır. Örneklerdeki kimlikler ve tokenlar yer tutucudur; üretim hesabıyla deneme yapmayın.

[Devir rehberi](DEVELOPER_GUIDE.md) · [Öğrenme kuralları](LEARNING_RULES.md) · [Veri modeli](DATA_MODEL.md)

## 1. Ortak kurallar ve kimlik

- Aşağıdaki uygulama yollarının tamamı **`/api/wordbox`** öneki altındadır ve PocketBase `users` hesabıyla giriş gerektirir.
- İstemci `Authorization: <USER_TOKEN>` başlığı gönderir. Uygulamanın mevcut istemcisi tokenı doğrudan kullanır.
- JSON gönderirken `Content-Type: application/json` kullanılır. Multipart gönderirken boundary başlığını tarayıcı oluşturmalıdır.
- `decodeBody()` bilinmeyen JSON alanlarını ve aynı gövdedeki ikinci JSON değerini reddeder. Bir endpoint'in alanlarını diğerine kopyalamayın.
- Özel uygulama grubu `Cache-Control: no-store` döndürür. Özel görseller de kimlik doğrulaması üzerinden alınır.
- Tarihler `YYYY-MM-DD`, gün sınırı `Europe/Istanbul` şeklindedir. Tarihi istemciden göndererek günlük plan değiştirilmez.
- `wordId`, çalışılan alanın kayıt kimliğidir: kelime route'unda `words`, kalıpta `phrases`, cümlede `sentences` kimliği. Cümle hazırlama/kaydetme işlemlerinde ise **kaynak kelime** kimliği kullanılır.
- Go `len(string)` kontrolleri byte sayar; Türkçe karakterler nedeniyle karakter sayısı ile byte sınırı aynı olmayabilir.

PocketBase'in ayrı, yerleşik uç noktaları:

| Yöntem / yol | Amaç |
| --- | --- |
| `POST /api/collections/users/auth-with-password` | `{ "identity": "user@example.test", "password": "<PASSWORD>" }` ile giriş; başarılı yanıtta `token` ve `record` |
| `GET /api/health` | Genel sağlık kontrolü; belirli bir answer işleminin hızlı olduğunu kanıtlamaz |
| `/_/` | Ayrı superuser yönetim paneli; uygulama kullanıcı hesabı değildir |

Public kayıt API'si uygulama tarafından açılmaz. Üç çalışma alanının doğrudan koleksiyon yazma izinleri kapalıdır; özel route'ları atlayıp PocketBase REST CRUD kullanmayın.

## 2. Uç nokta envanteri

Tablodaki yollar `/api/wordbox` öneki olmadan yazılmıştır. Normal başarı HTTP 200; yeni kelime ekleme 201 döndürür.

| Yöntem | Yol | İstek / görev | Başarılı yanıt |
| --- | --- | --- | --- |
| GET | `/state` | Kelime alanının tam durumu | `State` |
| POST | `/next` | `{direction}` | `{question, study, wordEditingLocked}` |
| POST | `/answer` | Kelime cevabı; aşağıdaki sözleşme | `AnswerOutcome` |
| POST | `/extra/answer` | Çalışılmış kelime cevabı | `{correct, expected, word}`; kayıt yapmaz |
| GET | `/hard/words` | Günlük kelime çalışması bitmiş olmalı | `{words, threshold: 3}` |
| POST | `/hard/answer` | Zorluk ≥ 3, çalışılmış kelime cevabı | `{correct, expected, word}`; kayıt yapmaz |
| GET | `/phrases/state` | Gerekirse kullanıcı kataloğunu oluşturur | `State` |
| POST | `/phrases/next` | `{direction}` | `{question, study}` |
| POST | `/phrases/answer` | `{requestId, wordId, direction, given, hint}` | `AnswerOutcome` |
| GET | `/sentences/state` | Kaynak cümleleri eşler; yazma yan etkisi olabilir | `{data: State, candidates}` |
| POST | `/sentences/prepare` | `{wordId}` kaynak kelime için AI çeviri taslağı | `{tr}` |
| POST | `/sentences/save` | `{wordId, en, tr}` kaynak kelimenin cümle çiftini onaylar | `{saved: true}` |
| POST | `/sentences/next` | JSON gövdesi gerektirmez | `{question, study, hint, audio}` |
| POST | `/sentences/hint` | `{wordId}` aktif cümle kimliği | `{hint}`; ipucu kullanımı kalıcı kaydedilir |
| POST | `/sentences/answer` | Cümle cevabı; aşağıdaki üç aşamalı sözleşme | `{pending: true}` veya `AnswerOutcome` + isteğe bağlı `feedback` |
| POST | `/words` | `{en, tr, sentence, sentenceTr?}` | Kaydedilmiş `wordView` |
| PATCH | `/words/{id}` | Aynı alanlar; kısmi alan atlama ayrıntısı aşağıda | Kaydedilmiş `wordView` |
| DELETE | `/words/{id}` | Kullanıcının kelimesini siler | `{deleted: true}` |
| POST | `/words/{id}/learned` | `{learned: boolean}` | Güncel `WordState` |
| POST | `/words/{id}/image` | Multipart `image` dosyası | `{image: "<FILE_NAME>"}` |
| GET | `/words/{id}/image` | Kullanıcının görseli | Binary dosya; JSON değildir |
| POST | `/ai/word` | `{word, wordId?}` | `{meanings: string[], sentence, sentenceTr}` |
| POST | `/words/{id}/context` | Gövde gerektirmez; iki örnek cümle desteği | `ContextPack` |
| POST | `/desktop-import` | Multipart `backup` JSON dosyası | Aktarım özeti; [veri modelindeki aktarım bölümü](DATA_MODEL.md#10-masaüstü-aktarımı) |

`direction`, next için `mixed | en2tr | tr2en`, answer için `en2tr | tr2en` olabilir. Cümle alıştırması yalnız `tr2en` kullanır; cümle answer gövdesinde direction alanı yoktur.

## 3. Durum ve soru yanıtları

`State` şu alanları içerir:

```text
{
  words: wordView[],
  dailyStats: DailyStats[],
  study: Study,
  progress: Progress,
  tomorrow: TomorrowSummary,
  wordEditingLocked: boolean
}
```

`wordView`, `WordState` ile isteğe bağlı `image` dosya adının birleşimidir. `image` bir public URL değildir. Veri modeli, `Study`/`Progress`/günlük alanları ve JSON geçmişleri [DATA_MODEL.md](DATA_MODEL.md) içinde açıklanır.

Next örneği:

```json
{"direction":"mixed"}
```

```text
{
  question: {
    word: WordState,
    direction: "en2tr" | "tr2en",
    contextEligible: boolean
  } | null,
  study: Study,
  wordEditingLocked: boolean
}
```

`question: null` ilgili yönde o an sorulacak öğe olmadığını belirtir; hata değildir. Tek yön bitmesi, mixed günlük planın tümünün bitmesiyle aynı değildir. Next salt okuma değildir: aktif soruyu ve ilk kez gösterilen öğenin `firstStudyDate` rezervasyonunu kaydeder. Kelime/kalıp next'ini arka planda kontrolsüz prefetch etmeyin. Cümle next aynı günkü aktif soruyu korur.

Cümle next yanıtı İngilizce referansı `audio` ile verir. `question.word.en`, `sentence` ve `contextPack` referans yazısını göstermemek için temizlenir. `hint`, yalnız önceden yazılı cevap açıldıysa doludur. `audio` güvenlik açısından gizli bir alan değildir; arayüzde dinletmek için gönderilir ve destekli cevap puanı oluşturmaz.

## 4. Günlük kelime ve kalıp cevabı

Kelime isteği:

```json
{
  "requestId":"0a2d4f6b-1234-4000-8000-123456789abc",
  "wordId":"<WORD_ID>",
  "direction":"en2tr",
  "given":"ev",
  "hint":false,
  "context":false,
  "contextIndex":0,
  "missingHint":false
}
```

- `requestId`: 16–80 byte, istemci UUID üretir. Kaydedilmiş cevabın aynı kimlikle tekrarı aynı makbuzu döndürür; tekrar puanlanmaz.
- `given`: kelimede en fazla 800 byte; kalıpta en fazla 2000 ve boş olamaz.
- `hint`: kullanıcının mevcut görsel/cümle ipucunu açması; doğru cevap destekli sayılır.
- `context`/`contextIndex`: gösterilmiş AI bağlam örneğinin desteğini ve indeksini belirtir. Sadece teklif edilmiş olması destek kullanıldığı anlamına gelmez.
- Kalıp answer yalnız envanterdeki beş alanı kabul eder; context/missingHint göndermeyin. Kalıpta aktif kimlik/yön/gün eşleşmesi aranır.

Eksik ipucu nedeniyle düzenleyici açma özel isteği: `missingHint: true`, `given: ""`, `hint: false`, `context: false`. Sunucu aktif soruyu doğrular; kelimenin görseli veya İngilizce örnek cümlesi varsa bu özel yol geçerli değildir. Yanlış cevap ve yalnız o kelimeye düzenleme izni aynı işlemde oluşur. Normal yanlış cevaptan sonra da ilgili kelimenin ipucunu düzenleme izni verilebilir; ikinci bir yanlış isteği göndermeyin.

Sonuç şekli:

```text
{
  correct: boolean,
  expected: string,
  first: boolean,
  learning: boolean,
  result: "correct" | "wrong" | "supported",
  nextReviewDate: "YYYY-MM-DD",
  reviewStage: number,
  word: WordState,
  daily: DailyStats,
  update?: {
    study: Study,
    progress: Progress,
    tomorrow: TomorrowSummary,
    wordEditingLocked: boolean
  },
  pairedWrong?: true
}
```

`pairedWrong`, yeni kelimenin ilk yanlışının iki yöne birden kaydedildiğini gösterir. Güncel `word`, `daily`, `update` zaten iki kaydın sonucunu içerir; istemci kendi başına ikinci yanlış eklememelidir. Bu kural kalıp/cümle/extra cevaplarına uygulanmaz.

Web `applyAnswerUpdate()` ile bu küçük yanıtı bellekte birleştirir. Gerekli alanlar yoksa tam state yenilemeye döner. Her başarılı cevapta büyük state indirmeyi koşulsuz geri eklemeyin.

Extra/hard endpoint'leri aynı kelime cevap alanlarını kabul etse de yalnız doğruluk hesaplar; makbuz/günlük/tekrar verisi yazmaz. Hard endpoint'i günlük bitiş ve skor eşiğini sunucuda doğrular; normal extra endpoint'inde günlük bitiş kontrolü aynı şekilde uygulanmaz. Arayüz extra'yı günlük bitişten sonra sunar.

## 5. Cümle hazırlama ve cevap değerlendirme

### Hazırlık

`GET /sentences/state` içindeki `candidates` satırları `{wordId, word, en, tr, approved}` biçimindedir. `wordId` kaynak kelime kimliğidir; çalışma sorusunun sentence kimliğiyle karıştırmayın. Yalnız çalışılmış (`asked > 0`) ve İngilizce örneği olan kelimeler kaynaktır.

1. AI taslağı için `POST /sentences/prepare` ile kaynak `wordId` gönderilir. Taslak otomatik çalışmaya alınmaz.
2. Kullanıcı çeviriyi gözden geçirir veya elle yazar.
3. `POST /sentences/save` ile `{wordId, en, tr}` gönderilir. `en` güncel kaynak İngilizce cümleyle eşleşmelidir. Sunucu onaylı çifti ve kaynak kelimenin `sentenceTr` alanını kaydeder.
4. İngilizce/Türkçe metin değişirse revizyon değişir; cümle çalışma geçmişi/alternatifleri/aktif sorusu sıfırlanabilir. Kelime ve kalıp cevapları değişmez.

### Cevap

```json
{
  "requestId":"1b3d5f7a-1234-4000-8000-123456789abc",
  "wordId":"<SENTENCE_ID>",
  "given":"I hurt my ankle while playing football.",
  "evaluate":false,
  "finish":false,
  "language":"en"
}
```

1. **İlk kontrol:** `evaluate: false, finish: false`. Normalize referans ya da önceden kabul edilmiş alternatifle eşleşirse sonuç kaydedilir. Eşleşmezse HTTP 200 **`{"pending":true}`** gelir. Pending yanlış cevap değildir; günlük kayıt ve makbuz oluşmaz, referans cevap açılmaz.
2. **İsteğe bağlı AI değerlendirmesi:** `evaluate: true, finish: false`. Anlam/dilbilgisi değerlendirmesi yapılır. `language: "en"` İngilizce feedback, diğer değerler Türkçe feedback ister. Doğal alternatif doğru kabul edilirse ileride AI'sız eşleşme için saklanabilir. Sağlayıcı hatası cevap kaydetmez.
3. **AI olmadan yanlış olarak bitir:** `evaluate: false, finish: true`. Eşleşmeyen cevap yanlış kaydedilir. Bu bayrak gerçekten eşleşen cevabı zorla yanlış yapmaz.

Yazılı referansı açmak için `/sentences/hint` çağrılır; ipucu kullanımı sunucuda tutulur ve yenilemeyle silinmez. Son answer gövdesinde `hint` gönderilmez. Sesli referansın otomatik okunması ayrı davranıştır.

Nihai sonuç ortak `AnswerOutcome` ve varsa `feedback` alanını içerir. AI dış servis çağrısı DB transaction'ı dışında çalışır; ardından kaynak revizyonu ve aktif soru transaction içinde tekrar doğrulanır. Başka cihazın soruyu değiştirmesi veya metni düzenlemesi eski değerlendirmeyi geçersiz kılabilir. Pending aşamasında kullanılan requestId, aynı metnin nihai değerlendirmesinde kullanılabilir; tamamlanmış makbuzdan sonra aynı kimlik yeni cevaba verilmemelidir.

## 6. Kelime, görsel ve AI işlemleri

Ekleme ve düzenleme için İngilizce kelime zorunlu/en fazla 100 byte, Türkçe anlam zorunlu/en fazla 800, İngilizce örnek en fazla 800, tam Türkçe cümle çevirisi en fazla 2000 byte'tır. Aynı kullanıcıda normalize İngilizce kelime benzersizdir.

`PATCH /words/{id}` genel JSON Merge Patch değildir; mevcut form gerekli kelime alanlarını birlikte yollar. Eski istemci `sentenceTr` göndermiyorsa İngilizce örnek değişmediğinde mevcut çeviri korunur; İngilizce cümle değiştiğinde eski çeviri temizlenir. Açık boş `sentenceTr` ile alanı hiç göndermemek aynı şey değildir.

Kelime ekleme/düzenleme/görsel yükleme/AI önerisi günlük çalışma kilidine tabidir. Yalnız o günün aynı sequence'indeki özel ipucu düzenleme izni ilgili kelimeyi açabilir. Mevcut silme ve Öğrenildi route'ları aynı kilit kontrolünü çağırmaz; yeni anti-cheat davranışı tasarlarken bu farkı hesaba katın.

Görsel yükleme multipart alanı `image`, izin verilen JPG/PNG/WebP, en fazla 5 MiB'dir; route toplam gövde sınırı 6 MiB'dir. Görseli `GET /words/{id}/image` ile token kullanarak fetch edip blob URL ile gösterin. Başka bir kullanıcının kimliği ile erişilemez. Blob URL'leri değiştirirken/çıkışta serbest bırakın.

`/ai/word` kelime anlamları ve iki dilde örnek cümle önerir; kendiliğinden kelimeyi veya bir resmi kaydetmez. `wordId` düzenlemede ilgili kayıt iznini taşır. `/words/{id}/context` iki İngilizce bağlam örneği ve örneğe uygun anlamlar döndürür; bunlar tam Türkçe cümle çevirisiyle aynı veri değildir. Mevcut geçerli ContextPack yeniden kullanılır.

AI çağrılarında kullanıcı başına ortak süreç içi limit 6 istek/dakikadır. Gemini ardından yapılandırılmış OpenRouter denenir; her sağlayıcının süresi en fazla 20 saniyedir. API anahtarı, raw upstream gövdesi veya provider Authorization başlığı istemci yanıtına/loglara eklenmemelidir. Ayrıntılar [ana rehberin AI bölümünde](DEVELOPER_GUIDE.md#7-ai-entegrasyonu) bulunur.

## 7. İlk masaüstü aktarımı

`POST /desktop-import`, multipart `backup` alanında en fazla 32 MiB JSON kabul eder; route toplam sınırı 34 MiB'dir. Hesap boş olmalıdır. Aynı dosya SHA-256 özetiyle tekrar gönderilirse önceki sonuç döner; mevcut dolu hesaba farklı veriler ekleme/birleştirme API'si değildir. Kelimeler, iki yönün geçmişi, günlükler ve görseller tek transaction içinde taşınır; eski kimlikler yeni kayıt kimliklerine eşlenir. Başarılı özet `{words: number, days: number, images: number, alreadyImported: boolean}` biçimindedir. Kullanıcının üretim yedeğini test girdisi olarak kullanmayın.

## 8. Hatalar, tekrar ve gözlemlenebilirlik

Uygulama hataları çoğunlukla `{"error":"..."}`, PocketBase middleware hataları `message`/`data` içeren kendi biçimindedir. Web istemcisi her iki biçimi ve JSON olmayan gateway yanıtını ele alır; her hata gövdesinin uygulama JSON'u olduğunu varsaymayın.

| HTTP | Muhtemel anlam |
| --- | --- |
| 400 | Geçersiz/eksik alan, bilinmeyen JSON alanı, aktif soru uyuşmazlığı, bazı AI yapılandırma hataları |
| 401 | Token yok/geçersiz; istemci oturumu temizleyip girişe döner |
| 403 | Günlük çalışma bitmeden kısıtlı yazma veya hard practice isteği |
| 404 | Kayıt yok veya kullanıcıya ait değil |
| 409 | İşlem sürerken kaynak kelime/cümle değişmiş |
| 413 | HTTP gövde sınırı; dosya/alan kontrollerinin bazıları 400 de dönebilir |
| 429 | Kullanıcı AI limiti veya PocketBase rate limit |
| 502 / 503 | AI sağlayıcı/çıktı hatası veya yapılandırma; Cloudflare kaynaklı 502 HTML de olabilir |
| 500 | Beklenmeyen DB/uygulama hatası; sunucu kaydı incelenmeli |

İstemci genel süre sınırı 60 saniye, giriş 30 saniyedir. Normal kelime/kalıp answer ve `evaluate: false` cümle answer **8 saniyelik deneme + yalnız ağ kopmalarında bir retry** kullanır. Aynı gövde/requestId korunur. HTTP 4xx/5xx'ler bu otomatik ağ retry'ına girmez. AI değerlendirmesi, extra/hard ve diğer mutasyonlar aynı retry politikasını paylaşmaz.

Yanıt gelmemesi kaydın yapılmadığını kanıtlamaz. Answer sonucunu bilmeden yeni requestId ile aynı cevabı yeniden göndermek çift sayılmasına neden olabilir. Tamamlanan makbuz sonucu yeniden kullanılır; içerik veya gün değişti diye aynı kimliğe yeni anlam yüklemeyin.

Cümle answer'ın `replyJSON` yanıtları `Server-Timing: app;dur=...` içerir. Bu süre handler işlem süresidir; DNS/TLS/bağlantı/gövde indirme süresi değildir ve her hata yolu veya endpoint için global ölçüm yoktur. Network panelinde requestId, durum, Timing ve asset hash'i ile inceleyin; token ve kullanıcı cümlelerini herkese açık hata kaydına koymayın.
