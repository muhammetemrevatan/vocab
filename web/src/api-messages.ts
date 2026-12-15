import { registerTranslations } from "./i18n.ts";

registerTranslations({
  "Geçersiz istek.": "Invalid request.",
  "Geçersiz yön.": "Invalid translation direction.",
  "Geçersiz cevap.": "Invalid answer.",
  "Cevap alanları geçersiz.": "Invalid answer fields.",
  "Kelime bulunamadı.": "Word not found.",
  "Cevap kaydedilemedi. Tekrar deneyebilirsin.":
    "Your answer could not be saved. Please try again.",
  "Sıradaki kelime hazırlanamadı. Tekrar deneyebilirsin.":
    "The next word could not be prepared. Please try again.",
  "Kelime eklemek veya düzenlemek için önce günlük alıştırmayı iki yönde tamamla.":
    "Complete daily word practice in both directions before adding or editing words.",
  "Geçersiz kelime.": "Invalid word.",
  "Kelime alanları geçersiz.": "Invalid word fields.",
  "Bu kelime zaten kayıtlı veya geçersiz.":
    "This word already exists or is invalid.",
  "Görsel okunamadı.": "The image could not be read.",
  "Tek bir küçük görsel seç.": "Choose a single image within the size limit.",
  "Görsel kaydedilemedi.": "The image could not be saved.",
  "Görsel bulunamadı.": "Image not found.",
  "Öğrenildi bilgisi kaydedilemedi.": "The learned status could not be saved.",
  "Ek çalışma yalnızca önceden çalışılan kelimeler içindir.":
    "Extra practice is available only for words you have studied.",
  "AI özelliği için sunucuda Gemini API anahtarı ayarlanmamış.":
    "The Gemini API key is not configured on the server.",
  "AI önerisi alınamadı:": "Unable to get an AI suggestion:",
  "AI geçerli anlam ve örnek cümle üretemedi. Tekrar deneyebilirsin.":
    "AI did not return a valid meaning and sentence. Please try again.",
  "İngilizce kelime alanı geçersiz.": "Invalid English word.",
  "Günlük çalışma kontrol edilemedi.":
    "Daily practice status could not be checked.",
  "Zor kelime alıştırması için zorluk skoru en az 2,3 olmalı.":
    "Hard-word practice requires a difficulty score of at least 2.3.",
  "Çalıştığın kelimeler arasında zorluk skoru 2,3 veya üzeri olan yok.":
    "None of the words you’ve studied have a difficulty score of 2.3 or higher.",
  "Kalıp hazırlanamadı. Tekrar dene.":
    "The next phrase could not be prepared. Please try again.",
  "Kalıp cevabı kaydedilemedi. Tekrar dene.":
    "Your phrase answer could not be saved. Please try again.",
  "Kelime değiştirilmiş. Yeni kelime için cümle oluşturmayı tekrar dene.":
    "The word has changed. Generate sentence support again.",
});

registerTranslations({
  "AI özelliği için sunucuda Gemini veya OpenRouter API anahtarı ayarlanmamış.":
    "Configure a Gemini or OpenRouter API key on the server to use AI.",
  "AI yanıtı zaman aşımına uğradı.": "The AI request timed out.",
  "AI servisine bağlanılamadı.": "Could not connect to the AI service.",
  "AI geçersiz yanıt döndürdü.": "AI returned an invalid response.",
  "AI boş yanıt döndürdü.": "AI returned an empty response.",
  "AI yanıtı okunamadı.": "Could not read the AI response.",
  "AI geçerli anlam ve örnek cümle üretemedi.":
    "AI did not return valid meanings and a sentence.",
  "AI iki geçerli cümle oluşturamadı.":
    "AI did not return two valid sentences.",
  "AI isteği iptal edildi.": "The AI request was cancelled.",
  "AI isteği hazırlanamadı.": "Could not prepare the AI request.",
  "AI API anahtarı ayarlanmamış.": "No AI API key is configured.",
});

registerTranslations({
  "Yalnızca ücretsiz OpenRouter modelleri kullanılabilir.":
    "Only free OpenRouter models are allowed.",
});

registerTranslations({
  "Çalışılmış ve örnek cümlesi olan bir kelime seç.":
    "Choose a studied word with an example sentence.",
  "Geçerli bir Türkçe cümle yaz.": "Enter a valid Turkish sentence.",
  "Cümle kaydedilemedi.": "Could not save the sentence.",
  "Cümle bulunamadı.": "Sentence not found.",
  "Cümle hazırlanamadı.": "Could not prepare the sentence.",
  "Aktif cümle değişti. Yeni soruyu aç.":
    "The active sentence changed. Open a new question.",
  "Cümle cevabı kaydedilemedi.": "Could not save the sentence answer.",
});

registerTranslations({
  "Bağlantı kesildi veya yanıt gecikti. Cevabını koruduk; Kontrol et ile yeniden deneyebilirsin. Aynı cevap iki kez kaydedilmez.":
    "The connection was interrupted or the response took too long. Your typed answer is still here; use Check answer to retry. The same answer will not be saved twice.",
  "Bağlantı kesildi. Cevabın güvenli biçimde yeniden gönderiliyor…":
    "Connection interrupted. Safely retrying your answer…",
});

registerTranslations({
  "Bağlantı kurulamadı veya yanıt gecikti. Biraz sonra yeniden deneyebilirsin.":
    "Could not connect or the response took too long. Please try again shortly.",
});

registerTranslations({
  "Bağlantı kesildi veya yanıt gecikti. Tur ayarların korundu; AI ile tur oluştur ile yeniden deneyebilirsin.":
    "The connection was interrupted or the response was delayed. Your round settings are preserved; use Create round with AI to try again.",
});
