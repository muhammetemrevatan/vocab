# Android 0.4.2 gürültü azaltma karşılaştırması

**Öneri** — Standart mod varsayılan kalsın. GTCRN temiz konuşmaya benzerliği artırdı. Kelimeyi doğru yazıya çevirme başarısı gürültü türüne göre değişti. Cihazda Ayarlar → Sesli çalışma → Gürültü azaltma bölümünden açılabilir. Seçim hem elle başlatılan hem de otomatik kayıtlara uygulanır. Her kayıtta filtre belleği sıfırlanır. Model açılamazsa kullanıcıya bilgi verilir ve Standart mod kullanılır.

## Ölçüm

20 Türkçe ve 20 İngilizce sentetik sözcük veya ifade için üç gerçek ortam kaydı kullanıldı. Her ses için konuşma ve gürültünün eşit güçte olduğu 0 dB ve konuşmanın 10 dB güçlü olduğu iki karışım hazırlandı. Rastgele başlangıç konumu iki düzeyde de aynı. 240 gürültülü kayıt, 40 temiz kayıt ve yalnızca ortam sesinden oluşan 30 kayıt iki akışa da verildi. Aynı gürültü kaydından kesitler örtüşebildiği için bunlar 310 bağımsız ortamı temsil etmiyor.

Standart sütunu 0.4.1'in mevcut Kotlin algılama, kırpma ve kazanç ayarıyla işlendi. GTCRN aynı zincirin önünde çalıştı. Android donanım filtresi, gerçek telefon mikrofonu ve Cloudflare servisi bu masaüstü testinde yoktu. Üretimde Cloudflare Whisper Large v3 Turbo kullanılıyor. Buradaki yerel Whisper Tiny özellikle tek sözcüklerde zayıf kaldı. Bu oranlar uygulamanın gerçek kullanıcı doğruluğunu göstermez.

| Gürültü | Giriş → filtreli SI-SDR | Kayıt çıktı, Standart → GTCRN | Doğru metin, Standart → GTCRN | Ek konuşma algılamayla doğru metin |
| --- | ---: | ---: | ---: | ---: |
| Araba, 80 | −4,75 → 6,48 dB | 80 → 80 | 28 → 23 | 26 → 20 |
| Motosiklet, 80 | −5,78 → 3,28 dB | 80 → 80 | 20 → 16 | 17 → 15 |
| İnşaat, 80 | −4,69 → 9,92 dB | 78 → 80 | 17 → 20 | 15 → 22 |
| Toplam, 240 | −5,07 → 6,56 dB | 238 → 240 | 65 → 59 | 58 → 57 |
| Temiz, 40 | — | 40 → 40 | 19 → 19 | 19 → 19 |

SI-SDR, sesin bilinen temiz örneğe yakınlığını ölçer. Yüksek değer daha iyi. Tam uzunluktaki karışımlarda, kırpma ve kazançtan önce hesaplandı. Filtrenin ortalama farkı +11,63 dB. Bu ölçüm için NumPy ve ONNX Runtime referansı kullanıldı. Kotlin çıktısı ayrıca örnek düzeyinde referansa karşı test edildi.

Doğru metin için dil önceden belirtildi, harf büyüklüğü, boşluklar ve noktalama göz ardı edildi. Kelimenin tamamının eşleşmesi beklendi. Uygulamanın toleranslı cevap kuralları devreye girmedi. İlk ölçümde 16 karışım GTCRN ile doğruya döndü, 22 karışımda önceden doğru olan sonuç kaybedildi. İkinci ölçümde yerel Whisper'ın ek konuşma algılaması açıldı.

| Gürültülü örnekler | Doğru metin, Standart → GTCRN | Ek konuşma algılamayla doğru metin |
| --- | ---: | ---: |
| Türkçe, 120 | 11 → 13 | 9 → 12 |
| İngilizce, 120 | 54 → 46 | 49 → 45 |
| 0 dB, 120 | 21 → 20 | 19 → 21 |
| +10 dB, 120 | 44 → 39 | 39 → 36 |

**Ortam sesi tek başınayken** cihaz tarafındaki algılayıcı Standart modda 29/30, GTCRN ile 28/30 kaydı iletilebilir buldu. Ayrı bir yerel konuşma algılama kontrolünden sırasıyla 5 ve 19 kayıt geçti. Özellikle motor seslerinde filtre kalıntıları konuşmaya benzeyebilir. Bunlar yanlış kabul edilmiş cevap sayısı değildir. Canlı kullanımda kısa, uzak ve kısık konuşma ile yalnızca araç gürültüsü ayrıca kontrol edilmeli.

## Kaynaklar ve tekrar çalıştırma

- [GTCRN modeli](https://github.com/Xiaobin-Rong/gtcrn/blob/main/stream/onnx_models/gtcrn.onnx), Rong Xiaobin, MIT. SHA-256 `f648b02f2d7ff96ebcb0eec2219688a08ed12fe7e3d50f248605a90eba8cad17`. Android ONNX Runtime 1.22.0. Model ve lisanslar uygulamanın assets klasöründe.
- [Araba](https://commons.wikimedia.org/wiki/File:Alfa_Romeo_8C_Spider.ogg), [motosiklet](https://commons.wikimedia.org/wiki/File:Motorbike_1.ogg) (ezwa), [yol inşaatı ve kırıcı](https://commons.wikimedia.org/wiki/File:Jackhammer-japan-july2013.ogv) (Nesnad). Yalnızca yerel testte ses kanalları kullanıldı. Kayıtlar pakete eklenmedi.
- Python ortamı için numpy 2.5.5, av 19.1.0, faster-whisper 1.2.1, ctranslate2 4.9.3 ve onnxruntime 1.32.0 kullanıldı. Çok dilli faster-whisper-tiny model dosyalarını `app/build/noise-data` test dizinindeki `tiny` klasörüne, üç özgün ortam kaydını aynı test dizininin köküne betikteki adlarıyla koyun.
- Windows'ta Android klasöründen çalıştırın. Türkçe Tolga ve İngilizce Zira sistem sesi gerekir. Mevcut 16 kHz mono PCM16LE örnekleri `app/build/speech-fixtures` altındaysa ilk adımı atlayın. Türkçe dosya adları `tr-` ile başlar.

```powershell
.\noise_fixtures.ps1
$root = (Resolve-Path .\app\build\noise-data).Path
python noise_benchmark.py prepare $root
$env:VOCAB_NOISE_PAIRS = Join-Path $root 'pairs'
.\gradlew.bat :app:testDebugUnitTest --tests "*NoiseBenchmark" --rerun
Remove-Item Env:VOCAB_NOISE_PAIRS
foreach ($task in 'score','vad','gate','signal','report') {
    python noise_benchmark.py $task $root
}
```
