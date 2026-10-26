# Öğrenme ve ürün kuralları

[Devir rehberine dön](DEVELOPER_GUIDE.md) · [Veri modeli](DATA_MODEL.md) · [API](API_REFERENCE.md)

Kaynak referansı: `server/review.go`, `server/routes.go`, `server/phrases.go`, `server/sentences.go`, `web/src/views.ts`. Tarih: 26 Ekim 2026, uygulama referansı `a8c11d2`. Eşikler ürün kararıdır; değişiklikte testler ve kullanıcıdaki `guide()` birlikte güncellenmelidir.

## 1. Alıştırma türleri birbirinden ayrıdır

| Mod | Havuz | Zorunlu bitiş koşulu | Kalıcı etkisi |
| --- | --- | --- | --- |
| Normal kelime | Kullanıcının kelimeleri; iki yön veya tek yön filtresi | Kelime ekleme/düzenleme için mixed plan bitmeli | Kelime, günlük sonuç, progress, tekrar ve puan |
| Ek çalışma | En az bir kez çalışılmış kelimeler (`asked > 0`) | UI günlük kelime bitişinden sonra açar | Yok; serbest cevap kontrolü |
| Zor kelime | Çalışılmış ve `difficulty >= 3` | UI ve sunucu günlük kelime bitişini ister | Yok; serbest cevap kontrolü |
| Kalıp | Kullanıcı ilk kez açınca kurulan 255'lik katalog | Kelime planını bitirme şartı yok | Yalnız kalıp kayıtları |
| Cümle | Çalışılmış kelimeye bağlı, çevirisi onaylanmış bir cümle çifti | Kelime/kalıp bitişini beklemez; kullanıcı isterse girer | Yalnız cümle kayıtları |

Kelimeler, kalıplar ve cümleler aynı temel tekrar fonksiyonlarını kullanabilir; aynı koleksiyonları, günlük sayacı veya progress satırını kullanmazlar. Ek/zor çalışma `applyAnswer()` ile kalıcı kayıt yapmaz.

## 2. Gün ve yeni öğe sınırı

- Gün sınırı backend'de **Europe/Istanbul**, `YYYY-MM-DD` biçimindedir. Frontend de aynı saat diliminden çalışma gününü türetir.
- Günlük yeni öğe sınırı sabit **5**'tir. Öğrenme puanına bağlı eski 0/1/3/5 hesabı kaldırılmıştır.
- Her alanın kotası ayrıdır: 5 kelime, 5 kalıp, 5 cümle. Alanlara girmek zorunlu değildir; kullanılmayan kota devretmez.
- Bir kelimenin iki yönünü görmek iki yeni kelime değildir. `studyFor()` bugünkü `FirstStudyDate` değerlerini sayar.
- Yeni soru ilk gösterildiğinde `FirstStudyDate` kaydedilerek slot rezerve edilir. Sayfa yenilemek aynı öğeye ikinci slot harcatmamalı, ayrılmış ama cevaplanmamış öğeyi de erişilemez bırakmamalıdır.
- Önce tekrarlar, sonra yeni öğeler gelir. Çalışılmamış uygun öğe yoksa kota 5 olsa da yeni soru gelmez. Kalan havuz 2 ise ancak 2 yeni öğe açılır.
- Yarın özeti, o anki kayda göre tahmindir. Tekrar sayısı yön sayısı değil, en az bir yönü gelen benzersiz öğe sayısıdır; yeni tahmin en fazla 5 ve kalan uygun havuz kadardır.

## 3. Çeviri yönleri ve ilk deneme

Normal kelime ve kalıplarda `en2tr` / `tr2en` izleri ayrıdır. Her iz kendi soru/doğru/yanlış/ipuçlu sayısını, aşamasını, tekrar tarihini ve ilk denemelerini saklar. Eski masaüstü toplamları yönü bilinmiyorsa yeni yön istatistiği olarak icat edilmez.

`First` ilgili yön için o gün daha önce cevap bulunmamasını ifade eder. `Learning`, yönün henüz yerleşmemiş olmasını veya ilk öğrenme gününde bulunmasını ifade eder. İlk öğrenme gününün cevapları kalıcılık ölçümü değildir.

Aynı gün sonraki cevaplar genel doğru/yanlış ve günlük iş yükünü değiştirir; o yönün ilk deneme kaydını yeniden yazmaz. Kullanıcının cevabı gördükten sonra doğru bilmesi ilk yanlışın silinmesi anlamına gelmez.

## 4. Yeni kelimede ilk yanlışın iki yöne kaydı

Bu istisna yalnız **normal kelime** answer yolunda kullanılan `applyWordAnswer()` içindedir:

1. Cevap öncesi `word.Asked == 0` ise kelime henüz hiç cevaplanmamıştır.
2. İlk gerçek cevap `applyAnswer()` ile değerlendirilir.
3. Yanlışsa diğer yöne de bir yanlış `applyAnswer()` kaydı uygulanır.
4. Her iki yön aynı gün yeniden sorulmak üzere hazırlanır ve yarına planlanır. İkisinin kısa tekrar hedefi, iki kayıt sonrası sequence + 3 olarak eşitlenir.
5. Yanıt `pairedWrong: true` içerir; arayüz kullanıcıya iki yöne kaydedildiğini açıklar.

Örnek: `miss → özlemek` sorusunu ilk seferde yanlış bilmek, hem EN→TR hem TR→EN için birer yanlış üretir. Kelime toplamı `asked=2`, `incorrect=2`; günün yanlış sayısı 2, sequence artışı 2; yeni kelime sayısı **1** olur. Diğer yönde sonradan doğru bilmek yeni bir günlük doğru kaydıdır, fakat ilk yanlış kaydını değiştirmez veya aynı gün tekrar aşamasını ilerletmez.

İlk cevap doğruysa bu otomatik ikinci yanlış yoktur; destekli ama doğru ilk cevap da çift yanlış değildir. Eski kelimeler, aynı gün sonraki yanlışlar, kalıplar, cümleler ve ek/zor çalışma bu istisnayı kullanmaz. İpucu bulunmadığı için otomatik yanlış gönderilen ilk yeni kelime de bu kurala dahildir. Aynı `requestId` tekrar gönderilince makbuz döner ve iki yanlış yeniden oluşturulmaz.

Bu iki kayıt birer yön değerlendirmesidir; iki ayrı elle gönderilmiş cevap varmış gibi varsayarak analiz yapılmamalıdır.

## 5. Soru sırası

`selectQuestion()` havuzdan aday üretir:

1. Bekleme sayacı dolmuş aynı gün tekrarları.
2. Tarihi gelmiş yön tekrarları.
3. Başka hazır veya zamanı gelmiş soru yoksa bekleme sayacı henüz dolmamış aynı gün tekrarları. Kullanıcıyı boşta bırakmamak için erken gelebilir.
4. Hiç tekrar adayı kalmamışsa günlük kota içinde yeni öğeler.

Tekrar adayları önce eski tekrar tarihine, sonra zorluğa göre sıralanır. Öncelik bileşeni `(1 - accuracy) * 10 + min(5, wrongStreak)` biçimindedir. Eşitlikte öğe ID'si ve yön deterministik bağlayıcıdır. Mümkünse aynı kelime art arda sorulmaz; tek kelime kalmışsa kaçınılmaz olabilir.

Yeni öğeler, önceden slot ayrılmış olanlar önde olacak şekilde, `AddedAt` sırasıyla seçilir. Mixed filtresi iki yönü içerir; tek yön filtresi o yöndeki soruları seçer. Bir yönde ekranda tamamlandı görünmesi, diğer yöndeki günlük işin bittiği anlamına gelmeyebilir.

## 6. Tekrar tarihleri

| Durum | Aşama / tarih etkisi |
| --- | --- |
| İlk öğrenme gününde doğru | Aşama 0; ilgili yön yarına |
| Sonraki gün ilgili yönün ilk denemesinde desteksiz doğru | Aşama bir artar; 1, 2, 3, 7, 14, 30 gün dizisinden aralık |
| Yanlış | İlgili yönün seri ve aşaması 0; aynı gün kısa tekrar ve yarın |
| İpucu/context ile doğru | İlgili yönün seri ve aşaması 0; aynı gün kısa tekrar ve yarın |
| Aynı gün daha sonra desteksiz doğru | Kısa tekrar temizlenir; ilk deneme ve aşama ilerletilmez |

Aralık dizisinin tek başına kullanılması yeterli değildir. İlgili yönün `trackAccuracy()` değeri 0,6 altındaysa aralık en fazla 1; 0,8 altındaysa en fazla 3 gündür. Bu koruma günlük 5 yeni öğe kotasını değiştirmez.

`RepeatAtSeq` saat/dakika değil, o alandaki cevap sequence'idir. Varsayılan hedef cevap sonrası sequence + 3'tür. Dün kalan kısa tekrar bayrağı bugüne zorla taşınmaz; tarih kontrolü önemlidir. Başka soru kalmaması halinde kısa tekrar erken seçilebilir.

## 7. Başarı, öğrenme puanı ve zorluk aynı şey değildir

### Genel başarı

Toplam doğru / toplam cevap. Normal çalışmadaki gün içi tekrarlar ve destekli doğrular dahildir. Kelimelerde ilk yanlışın otomatik diğer yön kaydı da payda ve yanlışlara dahildir. Kelime, kalıp ve cümle toplamları birbirine eklenmez. Ek/zor çalışma dahil değildir.

### Son üç takvim gününün öğrenme puanı

`studyFor()` bugün ve önceki iki takvim günündeki, her öğenin her yönünün günlük ilk **kalıcılık** denemesini alır. İlk öğrenme günündeki ve `Learning` işaretli denemeler hariçtir; ileri tarihli/geçersiz kayıtlar ve aynı yön/günün tekrar kopyaları sayılmaz.

- Desteksiz doğru: 1 puan.
- İpucu veya context ile doğru: 0,5 puan.
- Yanlış: 0 puan.

`Rate = kazanılan puan / ölçülen deneme sayısı`. Frontend bunu 100 ile çarpıp yuvarlayarak gösterir. Ölçülebilir deneme yoksa `Rate=0`, `Total=0` olur; bu durumda da yeni limit 5'tir.

Örnek: iki desteksiz doğru + bir destekli doğru + bir yanlış = `2,5 / 4 = %62,5`. Gün içinde aynı soruya beş kez daha doğru cevap vermek bu ilk-deneme puanını değiştirmez; genel başarı değişebilir.

### Ağırlıklı yön doğruluğu

`trackAccuracy()` ilk deneme geçmişindeki öğrenme kayıtlarını atlar, kalanları eski→yeni `1,2,...` ağırlıklarıyla toplar. Destekli doğru yarım ağırlık verir. Sonuç `(score + 1) / (weight + 2)`; geçmiş yoksa 0,5'tir. Bu değer tekrar önceliği ve aralık üst sınırında kullanılır; üstteki üç günlük öğrenme puanı değildir.

### Kelime zorluk skoru

`legacyAccuracy()` son cevap geçmişine yaş ağırlığı verir; destek yarım puandır. Geçmiş varsa `(score + 1) / (weight + 2)`; geçmiş yok ama sayaç varsa `(Correct + 2) / (Asked + 4)`; hiç çalışma yoksa 0,5 kullanılır.

`Difficulty = round(1 + 4 * (1 - legacyAccuracy), 1 ondalık)`.

Zorluk, zor kelime havuzuna girişi (`>= 3`) etkiler. Yön tekrar önceliği kendi accuracy/wrongStreak hesabını kullanır. Aggregate wrongStreak dahili durumdur; kullanıcı istatistik tablosunda bağımsız bir “art arda yanlış” metriği olarak sunulmaz. Geçmiş dizileri 20 kayıtla sınırlıdır.

## 8. Günlük istatistikte alanların anlamı

| Alan / görünüm | Anlam |
| --- | --- |
| Yeni | Bugün ilk kez çalışılan benzersiz öğeler; iki yön iki yeni öğe değildir |
| Öğrenilen | Bugünün yeni öğelerinden en az bir kez desteksiz doğru bilinenler; uzun süreli öğrenme garantisi değil |
| Eski tekrar | Yeni olmayan öğelere verilen cevap sayısı; benzersiz kelime sayısından farklı |
| Farklı kelime / oldIds | Tekrar yapılan benzersiz eski öğeler |
| Doğru / Yanlış | Günlük tüm kalıcı çalışma cevapları ve kelimenin otomatik paired değerlendirmesi |
| İpucu | Hint olarak kaydedilen denemeler |
| Çalışma serisi | Günlük kayıtta en az bir cevap bulunan ardışık günler; bugün çalışılmadıysa dünden başlatılır |
| Günlük hedef | O alandaki `introduced / newLimit`; tekrarların tamamlanma yüzdesi değildir |

“İlk yanlış iki yönde kalsın” ile “günlük Öğrenilen en az bir desteksiz doğruyla artsın” farklı alanlardır. Sonraki doğru Öğrenilen'i işaretleyebilir; yönün ilk yanlışını silmez. “Öğrenildi” yıldızı da bu günlük Öğrenilen alanından farklı bir kullanıcı işaretidir.

## 9. Kelime yönetimi ve ipucu istisnası

Normalde günlük kelime planı **iki yönde** tamamlanana kadar ekleme, düzenleme ve resim yükleme kapalıdır. Boş hesap başlangıç kelimelerini ekleyebilir. Sunucu `requireWordEditing()` ile de kontrol eder.

`Show hint` kelimenin kayıtlı resmini ve/veya örnek cümlesini açar. İkisi de yoksa:

1. Aktif kelime/yön için `missingHint: true`, boş `given`, `hint: false`, `context: false` gönderilir.
2. Sunucu gerçekten ipucunun olmadığını ve aktif sorunun eşleştiğini doğrular.
3. Yanlış kaydı oluşur; yeni kelimenin ilk cevabıysa paired wrong uygulanır.
4. Yalnız mevcut kelimeye düzenleme izni verilir.

Normal yanlış cevap da aynı kelimenin “Resim veya cümle ekle/düzenle” yolunu açar. Düzenlemeyi açmak, kaydetmek veya vazgeçmek ek yanlış üretmez ve önceki yanlışı geri almaz. İzin `HintEditWordID + HintEditDay + HintEditSequence` ile sınırlıdır; yeni soruya geçişte kaldırılır. Diğer kelime, yeni kelime ekleme veya başka görsel yükleme bu istisnadan yararlanmaz.

Öğrenildi yıldızı açılınca iki yönün tarihi 14 gün sonrasına, kaldırılınca bugüne alınır; kısa tekrarları temizler. Silme ve yıldız route'larının günlük kilidi paylaşmadığı mevcut uygulama ayrıntısı [devir rehberindeki sınırlar](DEVELOPER_GUIDE.md#11-bilinen-sınırlar-ve-teknik-dikkat-noktaları) bölümünde açıklanmıştır.

## 10. Kelime cevabı, context ve ses

Kelime EN→TR'de Türkçe anlamlar virgül, `/`, `;` veya yeni satırla ayrılabilir. Kaydedilmiş bir anlam yeterlidir; kullanıcı birden fazla yazdıysa hepsi kabul listesinde olmalıdır. Aktif ve hedefle eşleşen context pack'in anlamları da kabul listesine eklenebilir.

Kelime TR→EN, İngilizce küçük/büyük harf ve boşluk normalizasyonundan sonra kayıtlı İngilizceyle eşitlik ister. Genel eş anlamlılık, cümle anlam analizi veya noktalama toleransı kelimelere otomatik uygulanmaz. Kalıp/cümle eşleştirmesi daha farklıdır.

Context desteği EN→TR yönünde, en az iki yanlış ve ağırlıklı başarı %70 altındayken teklif edilir; iki yanlışın art arda gelmesi gerekmez. İki context denemesinden sonra cümlesiz deneme gerekir. Kullanıcı teklifi kabul etmeden AI çağrısı yapılmaz. Kaydedilmiş iki örnek hedef kelimeyle uyumluysa yeniden kullanılır. Cümle gerçekten gösterildiğinde destekli sayılır; teklifin görünmesi veya AI hatası tek başına destek değildir.

Web seslendirmesi cihazın `SpeechSynthesis` motorudur; `en-US` ve bulunursa bir İngilizce ses kullanılır. Sonraki okumada önceki ses iptal edilir. Türkçe→İngilizce normal kelime sorusunda İngilizce cevabı önceden sesle açmamak gerekir. Bu, cümle alıştırmasının sonradan istenen otomatik sesinden farklı bir kuraldır.

## 11. Kalıp alıştırması

İlk state/next çağrısında kullanıcı için katalog yoksa 255 kayıt transaction içinde oluşturulur; tekrar açmak kopya katalog oluşturmamalıdır. Sonradan katalog dosyasını değiştirmek mevcut kullanıcı kayıtlarını kendiliğinden güncellemez; yükseltme ayrıca tasarlanır.

Kalıplar da günlük 5 ve iki yön geçmişini kullanır. `phraseKey()` noktalama, kesme işareti ve tanımlı İngilizce kısaltmaları normalize eder; katalogdaki alias'lar kabul edilir. Normal kelimenin ilk yanlışını iki yöne yayma kuralı kalıp yoluna taşınmaz. Kalıp progress/daily/receipt koleksiyonları kelimelerden ayrıdır.

## 12. Cümle alıştırması

### Hazırlık ve veri

Kaynak kelime `asked > 0` olmalı ve `sentence` içermelidir. Mevcut sürümde kaynak kelime başına tek cümle çifti vardır. `sentenceTr` tam cümle çevirisidir; context örneklerindeki `meanings` ile karıştırılmamalıdır.

Kullanıcı “Cümle hazırlığı” ekranında mevcut örneğin çevirisini elle yazar veya AI'dan taslak ister. AI hazırlığı tek seçilen kaynak içindir; tüm kelimeleri arka planda çeviren bir toplu iş yoktur. Taslak onaylanıp kaydedilmeden sorulmaz. Normal kelime AI önerisi de artık İngilizce ve Türkçe cümleyi birlikte üretir; formda kaydetmek kullanıcının onayıdır.

### Soru ve ses

Yalnız TR→EN yönü kullanılır. Türkçe metin sorudur. Yeni soru açıldığında İngilizcesi otomatik seslendirilir; Dinle düğmesi yeniden oynatır. Bu ses sorunun parçasıdır ve tek başına destek cezası oluşturmaz. Yazılı İngilizce metin normal soru görünümünde kapalıdır. “Cevabı göster” ile metni açmak sunucudaki progress'e işlenir; istemci sonradan `hint: false` diyerek bunu geri alamaz.

### Değerlendirme

1. Kayıtlı İngilizce referans ve önceden AI tarafından kabul edilmiş alias'lar normalize edilerek karşılaştırılır.
2. Harf farkı, noktalama, boşluk ve tanımlı, açık kısaltmalar kabul edilir; olumsuzluk/zaman/sözcük farkları yalnız benzerlik yüzdesiyle doğru sayılmaz.
3. Eşleşmeyen cevap `{pending:true}` döndürür. Günlük sonuç, sıra ve yanlış sayısı henüz değişmez.
4. Kullanıcı “AI ile değerlendir” seçerse anlamsal/dilbilgisel değerlendirme istenir. AI kararı ancak geçerli JSON ise ve aktif cümle hâlâ aynıysa kaydedilir.
5. AI hata/kota/bağlantı sorunu sonucu otomatik yanlış yapılmaz. Kullanıcı tekrar deneyebilir, cevabı değiştirebilir veya “Yanlış olarak kaydet” seçebilir.
6. Kabul edilen yeni alternatifler en fazla 50 alias'a kadar ilgili cümlede saklanır; sonraki aynı cevap AI beklemez.
7. Sonuçtan sonra kayıtlı İngilizce örnek, varsa değerlendirme açıklaması ve ses düğmesi gösterilir.

Cümle cevapları kendi günlük 5 sınırını ve tekrar geçmişini kullanır. Genel review tipini yeniden kullanmak için kullanılmayan EN→TR yönüne `9999-12-31` tarihi verilir; onu gerçek bir ikinci alıştırma yönü sanmayın.

### Metin değişikliği

Revision `SHA-256(English + NUL + Turkish)` olarak hesaplanır. İngilizce veya Türkçe metin değişirse cümlenin inceleme durumu sıfırlanır, eski alias'lar silinir ve ilgili aktif soru/ipuçları geçersizleşir. Aynı gün ayrılmış yeni slotun `FirstStudyDate` değeri korunabilir; metin düzenleyerek yeni kotayı tekrar tekrar açmak amaçlanmaz. Tarihsel günlük sonuçlar kelime/kalıp geçmişine taşınmaz veya geriye dönük yeniden puanlanmaz.

AI uzun sürerken başka cihaz metni değiştirebilir veya cevap verebilir. Bu nedenle AI çağrısı DB transaction'ının dışında yapılır; sonuç yazılırken aktif soru, sahip ve revision yeniden doğrulanır. Eski cümleye gecikmiş sonucu son duruma yazmayın.

## 13. Değişiklikte korunacak invariant'lar

- Her kayıt doğru kullanıcıya ve doğru alıştırma koleksiyonuna aittir.
- Tek requestId aynı kullanıcı/alan için birden fazla kalıcı sonuç oluşturmaz.
- Günlük yeni öğe slotu yön sayısıyla veya tekrar sayısıyla çoğalmaz.
- İlk öğrenme gününü ve gün içi düzeltmeleri kalıcılık ilk denemesi diye saymayın.
- Normal ilk yanlış çift yönlüdür; sonraki yanlışlar diğer yönü tekrar etkilemez.
- Ek ve zor çalışma hiçbir kalıcı skor/tarih/receipt yazmaz.
- AI hatası, pending cevap ve görünmeyen context destek puanı doğurmaz.
- Cümle metin değişikliği eski alias/aktif soruyu korumaz.
- İpucu düzenleme istisnası başka kelimeye veya yeni güne taşınmaz.
- Yalnız UI'da bir düğmeyi gizlemek sunucu yetki kontrolünün yerine geçmez.

İlgili testleri [ana rehberdeki test haritasından](DEVELOPER_GUIDE.md#8-testler-ve-doğrulama) seçin; her iş kuralı değişikliğinde bu belgeyi ve kullanıcıdaki `guide()` metnini birlikte güncelleyin.
