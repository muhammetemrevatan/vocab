# Veritabanı ve durum modeli

[Devir rehberine dön](DEVELOPER_GUIDE.md) · [İş kuralları](LEARNING_RULES.md) · [API](API_REFERENCE.md)

Referans: `server/migrations/`, `server/review.go`, `server/routes.go`, `server/phrases.go`, `server/sentences.go`. Bu belge canlı veritabanı dökümü değildir; gerçek kullanıcı, token ve anahtar içermez.

## 1. Depolama yaklaşımı

PocketBase, SQLite ve dosya alanını `pb_data` altında yönetir. Uygulama tek sunucu/tek PocketBase instance varsayar. Docker'da named volume `/app/pb_data` yoluna bağlanır; `/app/pb_public` derlenmiş web'dir ve kullanıcı verisi değildir.

Öğrenme durumu JSON alanında saklanır; sahiplik, kaynak ilişki, günlük tarih ve benzersizlik için sorgulanan kimlikler ayrı kolonlardır. Bu nedenle yalnız JSON'u veya yalnız üst kolonları güncellemek tutarsızlık oluşturabilir.

## 2. Koleksiyonlar

Her özel koleksiyonda `owner`, `created`, `updated` alanları vardır. Aşağıdaki tabloda `_superusers` gibi PocketBase sistem koleksiyonları uygulama iş tablosu sayılmamıştır.

| Koleksiyon | Önemli alanlar | Benzersizlik / ilişki |
| --- | --- | --- |
| `users` | PocketBase auth alanları, e-posta ve parola altyapısı | Hesapları yönetici oluşturur |
| `words` | `en_key`, `en`, `tr`, `legacy_id`, `state`, korumalı `image` | `(owner,en_key)`; boş olmayan `(owner,legacy_id)` |
| `daily_stats` | `day`, `stats` | `(owner,day)` |
| `progress` | `state` | `owner` |
| `answer_receipts` | `request_id`, `result` | `(owner,request_id)` |
| `phrases` | `en_key`, `en`, `tr`, `state` | `(owner,en_key)` |
| `phrase_daily_stats` | `day`, `stats` | `(owner,day)` |
| `phrase_progress` | `state` | `owner` |
| `phrase_answer_receipts` | `request_id`, `result` | `(owner,request_id)` |
| `sentences` | `source_word`, `en`, `tr`, `revision`, `approved`, `aliases`, `state` | `(owner,source_word)`; words ilişkisi, cascade delete |
| `sentence_daily_stats` | `day`, `stats` | `owner,day` |
| `sentence_progress` | `state` | `owner` |
| `sentence_answer_receipts` | `request_id`, `result` | `owner,request_id` |

`words.en_key`, kelimenin İngilizce küçük harf/boşluk normalizasyonudur. Kalıp anahtarı daha geniş `phraseKey()` normalizasyonunu kullanır. Aynı İngilizce kelime farklı kullanıcılarda bulunabilir; aynı kullanıcının kopya kelimesi engellenir.

`sentences.source_word`, fiziksel olarak PocketBase words kaydına bağlıdır. Kaynak silinirse bağlı cümle kaydı da cascade ile silinir; günlük geçmiş metinleri veya makbuzlar tam bir foreign-key olay günlüğü değildir. Mevcut indeks kaynak başına tek cümle çiftine izin verir; çoklu örnek için şema değişikliği gerekir.

## 3. Erişim kuralları

- `users` list/view/update kendisiyle sınırlıdır; create/delete normal istemciye kapalıdır. Superuser ayrı yetkidir.
- `ownerCollection()` list/view için `owner = @request.auth.id` kullanır; doğrudan create/update/delete kapalıdır.
- `sentences` list/view da kapalıdır; cümle okuma/yazma yalnız özel uygulama yollarından yapılır.
- Özel route'lar authenticated `users` hesabı ister. `currentUser()` token sahibinden gelir; JSON içinde `owner` kabul edilmez.
- Yazma fonksiyonları `ownedWord()` veya ilgili koleksiyon sahibi kontrolü ve transaction kullanır.
- Resim alanı korumalıdır; uygulamanın owner doğrulayan resim route'u kullanılır.

Bu kurallar uygulama verisine aittir. PocketBase yönetici erişimi, Cloudflare Access, TLS ve VPS erişimi ayrıca yapılandırılır; kodda tanımlı olması işletim ayarlarını kanıtlamaz.

## 4. WordState

Tipin tam kaynağı `server/review.go` dosyasıdır; istemci alt kümesi `web/src/types.ts` içindedir.

| Alan grubu | Alanlar / rol |
| --- | --- |
| İçerik | `ID`, `En`, `Tr`, `Sentence`, `SentenceTr`, `ContextPack` |
| Toplamlar | `Asked`, `Correct`, `Incorrect`, `HintUsed`, `Difficulty`, `WrongStreak`, `Streak` |
| Anlam detayı | `MeaningStats`; anlam bazında kayıtlı eşleşmeler |
| Context | `ContextRun`, `ContextAsked`, `ContextCorrect`, `ContextSentence`, `ContextAttempts` |
| Yönler | `DirectionReview.Version`, `EnToTr`, `TrToEn` |
| Tarihler | `FirstStudyDate`, `LastAskedDate`, `LastPassedDate`, `NextReviewDate`, `ReviewStage` |
| Miras / genel geçmiş | `RepeatIn`, `RepeatDate`, `RecentAnswers`, `AddedAt`, `Learned` |

`loadWord()` JSON'u açtıktan sonra ID'yi gerçek kayıt ID'sinden, `En` ve `Tr` değerlerini üst kolonlardan alır. JSON'daki kopya değerlerin tek başına kanonik olduğunu varsaymayın. `wordAsView()` buna resim dosya adını ekler. Resim blob'u normal state JSON'una gömülmez.

Genel `NextReviewDate`, iki yönün en yakın tarihinin; genel `ReviewStage`, iki yön aşamasının en küçüğünün izdüşümüdür. `syncDirections()` bu izdüşümü günceller. Planlama için gerçek yön durumunu kullanmak gerekir.

`ensureDirections()` eski kayıtlara iki yön yapısını ekleyebilir, ancak bilinmeyen eski doğru/yanlışları iki yönden birine uydurarak dağıtmaz. Bu nedenle toplam word accuracy ile yön sayaçlarının toplamı masaüstünden taşınan hesapta eşit olmayabilir.

## 5. DirectionState ve geçmiş

Her yönde:

- Soru, doğru, yanlış, ipucu ve context sayaçları.
- `Established`, `StartedDate`, `LastAttemptDate`, `LastAskedDate`, `LastPassedDate`.
- `ReviewStage`, `NextReviewDate`, `Streak`, `WrongStreak`.
- `RepeatAtSeq`, `RepeatDate`: aynı gün kısa tekrar hedefi.
- `RecallAsked`, `RecallCorrect`, `RecallSupported`, `RecallWrong`: ölçülen kalıcılık toplamları.
- `FirstAttempts`: `date`, `result` (`correct`, `supported`, `wrong`), `learning`.
- `RecentAnswers`: `date`, `correct`, `hint`, `context`.

İlk deneme ve son cevap dizileri son **20** kaydı tutar. Cumulative sayaçlar bu dizilerin uzunluğuna yeniden eşitlenmemelidir. `StartedDate`/`Learning` yanlış yorumlanırsa öğrenme günündeki cevaplar kalıcılık puanını şişirir.

Cümleler aynı WordState tipini yeniden kullanır. Kullanılmayan EN→TR izinin tekrar tarihi `9999-12-31` yapılır. Cümle stats ekranı yalnız TR→EN satırını gösterir. Cümle desteği `ContextPack` ile bağımsız cümle alıştırması kaydını birbirine karıştırmayın.

## 6. DailyStats ve Progress

`DailyStats`: `Date`, `Correct`, `Incorrect`, `Hints`, `HintedCorrect`, `ContextAnswers`, `ContextCorrect`, `OldReviews`, benzersiz `OldIDs`, `NewWords` dizisi. `NewWords` öğesi ID + o günkü `en/tr` + `learned` işareti tutar; bu tarihsel ekranın metin anlık görüntüsüdür.

`Progress` ortak Go tipi olsa da her alıştırma kendi koleksiyonunda saklar:

| Alan | Kullanım |
| --- | --- |
| `Sequence` | Aynı alanın kalıcı cevap sırası; retry aralığı ve izin belirteci |
| `LastWordID`, `LastDirection` | Art arda aynı soruyu azaltan seçim bilgisi |
| `ActiveWordID`, `ActiveDirection`, `ActiveDay` | Aktif soru; kalıp/cümle ve eksik-ipucu doğrulamasında kullanılır |
| `CompletedDay` | Normal kelime planının o gün tamamlandığı bilgisi |
| `HintEditWordID`, `HintEditDay`, `HintEditSequence` | Normal kelimede yalnız mevcut kelimeye ipucu düzenleme izni |
| `DesktopImportHash` | Aynı masaüstü dosyasının tekrar aktarımını tanıyan SHA-256 |

Cümle modunda `HintEditWordID`, yazılı cevabın o aktif cümlede açıldığını da işaretler. Aynı Go alan adının farklı modda farklı niyeti vardır; normal kelime edit izniyle aynı nesneyi paylaşmaz.

## 7. Cümle kaynak senkronu ve revision

Kelimedeki `sentence` İngilizce kaynak, `sentenceTr` tam Türkçe çeviridir. Cümle kaydı bu çifti ve kendi öğrenme durumunu tutar. `sentenceStateRoute()` çalışılmış kaynakları tarar; kullanıcı kelime formunda iki dili kaydetmişse uygun cümle satırını oluşturabilir/güncelleyebilir. Dolayısıyla bu GET'in eşleme kaynaklı yazma etkisi vardır.

`sentencePrepareRoute()` yalnız seçilen mevcut İngilizce örneği çevirtir ve onaysız taslak olarak tutar. `sentenceSaveRoute()` kaynak İngilizcenin değişmediğini kontrol eder, kullanıcı çevirisini onaylar ve kelimenin `SentenceTr` alanıyla birlikte kaydeder. Normal kelime düzenleme kilidi dışında yalnız cümle çevirisini güncelleyen kontrollü bir yoldur; kelimenin normal anlamını serbestçe değiştirme API'si değildir.

Revision formülü `SHA-256(en + NUL + tr)` ve hex metindir. Değişince:

1. Cümle öğrenme durumu yeniden oluşturulur.
2. Alias dizisi temizlenir.
3. Aynı cümleye ait aktif soru ve açılmış ipucu temizlenir.
4. O gün ayrılmış yeni slot tarihi gerekiyorsa korunur.

Soru/cevap sırasında kaynak kelime hâlâ çalışılmış mı, onay duruyor mu, iki dil kaynakla aynı mı kontrol edilir. AI sonucu dış istekte beklerken metin değişirse eski sonuç 409 ile reddedilebilir. Alias'lar yalnız o revision'a aittir; en fazla 50 kabul edilmiş alternatif tutulur.

Kelime PATCH'inde `sentenceTr` pointer alanı özellikle önemlidir: eski istemci bu alanı hiç yollamazsa, İngilizce cümle değişmediyse mevcut çeviri korunur. İngilizce değişmiş ve çeviri verilmemişse eski Türkçe temizlenir. Boş metin açıkça gönderilirse temizleme niyeti kabul edilir. Eksik alan ile boş alanı aynı şey yapmayın.

## 8. Transaction ve makbuzlar

Normal kelime, kalıp ve tamamlanmış cümle cevaplarında öğe durumu, günlük sonuç, progress ve makbuz birlikte yazılır. Aynı `(owner,request_id)` tekrar gelirse kayıtlı sonucu döndürmek, sayacı yeniden uygulamaktan önce yapılır. Benzersiz indeks de yarış durumunda bütünlüğü destekler.

Makbuz JSON'u sonuç, değişen öğe, günlük sonuç ve özet içerebilir; gövdenin boyut limiti vardır. Bu alan tam, sınırsız bir kullanıcı yanıt audit tablosu değildir. Yeni bir açıklama/metin eklenecekse hem DTO uyumu hem max-size dikkate alınmalıdır.

Cümlede `pending:true` sonucu kalıcı cevap/makbuz üretmez. Aynı soru ve cevapla sonradan `evaluate:true` veya `finish:true` yapılabilir. Final sonuç yazılınca o requestId artık sabittir. AI çağrısı transaction'ın dışında; kayıt tekrar doğrulamayla transaction'ın içindedir.

Özel bir cache kullanarak DB'ye yazılmamış sonucu makbuz varmış gibi göstermeyin. Kayıp HTTP yanıtı, başarısız DB kaydı demek değildir.

## 9. Ölçü ve boyut sınırları

| Veri | Mevcut sınır / not |
| --- | --- |
| Normal kelime İngilizcesi | 100; karşılık 800; İngilizce örnek 800; tam Türkçe çeviri 2000 |
| Normal word answer `given` | 800 |
| Kalıp/cümle answer `given` | 2000; boş olamaz |
| Makbuz `requestId` | 16–80 karakter; istemci UUID üretir |
| Öğrenme state JSON | Genellikle `1 << 18` baytlık alan |
| Günlük stats JSON | `1 << 20` bayt |
| Progress JSON | `1 << 16` bayt |
| Cümle alias JSON | `1 << 16` bayt, uygulamada en fazla 50 alias |
| Resim | 5 MiB; JPG, PNG, WebP |
| Masaüstü dosyası | 32 MiB; en fazla 10.000 kelime ve 3660 günlük satır |
| Genel koleksiyon yükleme | `allRecords()` çağrısında en fazla 10.000 kayıt |

Go `len(string)` kontrolleri UTF-8 bayt uzunluğudur; bu tablodaki metin limitlerini Unicode karakter sayısıyla tamamen aynı varsaymayın. PocketBase alan max kontrolleri de ayrıca devrededir.

## 10. Masaüstü aktarımı

Kaynak format `words`, `dailyStats`, `images`, `study.day`, `study.introducedIds` alanlarını destekler. Aktarım:

1. Bounded JSON, kayıt sayısı, tarih/ID/sayaçlar, kopya İngilizce anahtarlar ve resimler doğrulanır.
2. Ham dosyanın SHA-256 özeti çıkarılır.
3. Aynı hash daha önce taşınmışsa önceki başarı yeniden bildirilir; kopya veri üretilmez.
4. Kelime/günlük çalışma verisi zaten varsa farklı aktarım reddedilir.
5. Yeni PocketBase ID'leri oluşturulup günlük `newWords` / `oldIds` ilişkileri eşlenir.
6. Kelime/günlük/resim/progress yazımları transaction içinde tamamlanır; hata rollback olur.
7. Import progress'i `DesktopImportHash` ve başlangıç sequence'iyle kaydedilir.

Bu, genel bir senkronizasyon veya günlük yedek geri yükleme mekanizması değildir; kalıp/cümle havuzlarını birleştiren import olarak da tasarlanmamıştır. Gerçek yedek dosyası depoya veya otomatik test fixture'ına konmamalıdır.

## 11. Migration dosyaları ve değişiklik stratejisi

| Dosya | Sorumluluk |
| --- | --- |
| `001_initial.go` | users, kelime/daily/progress/receipt ve owner kuralları |
| `002_phrases.go` | Ayrı kalıp koleksiyonları |
| `002_security.go` | PocketBase rate-limit ayarının etkinleştirilmesi |
| `003_sentences.go` | Cümle kaynağı ilişkisi ve ayrı cümle koleksiyonları |

Mevcut migration kayıtlarında geri alma fonksiyonu `nil` değerindedir; otomatik down migration olduğunu varsaymayın. Mevcut dosyalar Go paket başlangıcında register edilir ve PocketBase migration altyapısına bağlanır. İki dosyanın `002_` ile başlaması mevcut isimlendirmedir; uygulanmış dosyaları düzenlemek/yeniden adlandırmak yerine yeni migration yazın. Üretim veritabanına migrasyonun uygulanmış olduğunu yerel dosyanın varlığından çıkarmayın.

Şema değişikliğinde eski JSON kayıtlarının eksik alanlarla açılmasını, frontend DTO'sunu, kompakt answer update'ini, masaüstü import'unu ve eski açık sekmelerin istek biçimini birlikte değerlendirin. Örnek testler: `sentences_test.go` eski kelime PATCH uyumluluğu; `desktop_import_test.go` ID eşleme; `routes_test.go` aynı requestId ve eşzamanlı cevaplar.
