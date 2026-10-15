package main

const phraseCatalogJSON = `[
  {
    "en": "What's up?",
    "tr": "Naber"
  },
  {
    "en": "So so",
    "tr": "İdare eder"
  },
  {
    "en": "How is it going?",
    "tr": "Nasıl gidiyor"
  },
  {
    "en": "Let's go!",
    "tr": "Haydi gidelim"
  },
  {
    "en": "Let's go on!",
    "tr": "Devam edelim"
  },
  {
    "en": "Give me a hand!",
    "tr": "Yardım et /  bir el at"
  },
  {
    "en": "I will see to it!",
    "tr": "İlgileneceğim /  bakacağım"
  },
  {
    "en": "Get out of here!",
    "tr": "Defol buradan"
  },
  {
    "en": "My head is killing me!",
    "tr": "Başım beni öldürüyor"
  },
  {
    "en": "What a beautiful girl!",
    "tr": "Ne güzel bir kız"
  },
  {
    "en": "I am broke!",
    "tr": "Parasızım / çulsuzum",
    "aliases": [
      "I'm broke!"
    ]
  },
  {
    "en": "I am hungry!",
    "tr": "Açım"
  },
  {
    "en": "I am starving!",
    "tr": "Açlıktan ölüyorum"
  },
  {
    "en": "Don't get me wrong!",
    "tr": "Beni yanlış anlama"
  },
  {
    "en": "It sounds good!",
    "tr": "Kulağa hoş geliyor"
  },
  {
    "en": "It is beyond me!",
    "tr": "Bu beni aşar"
  },
  {
    "en": "It is up to you!",
    "tr": "Sana bağlı /  sen bilirsin"
  },
  {
    "en": "You can trust me!",
    "tr": "Bana güvenebilirsin"
  },
  {
    "en": "Let's get to the point!",
    "tr": "Sadede gelelim"
  },
  {
    "en": "Guess what!",
    "tr": "Bil bakalım"
  },
  {
    "en": "I am out of condition!",
    "tr": "Formdan düştüm"
  },
  {
    "en": "My battery is dead.",
    "tr": "Şarjım bitti"
  },
  {
    "en": "My battery is low.",
    "tr": "Şarjım az kaldı"
  },
  {
    "en": "You know what?",
    "tr": "Biliyor musun / Bak ne diyeceğim"
  },
  {
    "en": "It is better than nothing!",
    "tr": "Hiç yoktan iyidir"
  },
  {
    "en": "I'll get the phone!",
    "tr": "Telefona ben bakarım"
  },
  {
    "en": "I'll get the door!",
    "tr": "Kapıya ben bakarım"
  },
  {
    "en": "It's my turn!",
    "tr": "Benim sıram"
  },
  {
    "en": "It doesn't matter!",
    "tr": "Sorun değil"
  },
  {
    "en": "You are welcome.",
    "tr": "Rica ederim"
  },
  {
    "en": "Long time no see!",
    "tr": "Görüşmeyeli uzun zaman oldu"
  },
  {
    "en": "Long time no talk!",
    "tr": "Konuşmayalı uzun zaman oldu"
  },
  {
    "en": "Do you wanna hang out?",
    "tr": "Takılmak ister misin"
  },
  {
    "en": "Let's hang out tonight!",
    "tr": "Bu gece buluşalım"
  },
  {
    "en": "I hope so!",
    "tr": "Öyle umuyorum"
  },
  {
    "en": "I have no idea!",
    "tr": "Hiçbir fikrim yok"
  },
  {
    "en": "Let's meet!",
    "tr": "Buluşalım"
  },
  {
    "en": "You don't look your age!",
    "tr": "Yaşını göstermiyorsun"
  },
  {
    "en": "We are safe and sound!",
    "tr": "Güvendeyiz"
  },
  {
    "en": "Don't piss me off!",
    "tr": "Beni kızdırma"
  },
  {
    "en": "Get well soon!",
    "tr": "Geçmiş olsun"
  },
  {
    "en": "I lost my temper!",
    "tr": "Sinirlerim bozuldu"
  },
  {
    "en": "Make yourself at home!",
    "tr": "Kendini evinde hisset"
  },
  {
    "en": "Hurry up!",
    "tr": "Acele et"
  },
  {
    "en": "Calm down!",
    "tr": "Sakin ol"
  },
  {
    "en": "Help yourself.",
    "tr": "Buyur / Buyurun / Kendin al"
  },
  {
    "en": "In my opinion...",
    "tr": "Benim düşünceme göre / Benim fikrimce",
    "aliases": [
      "In my opinion"
    ]
  },
  {
    "en": "I Don't mind!",
    "tr": "Benim için fark etmez / Umrumda değil"
  },
  {
    "en": "Do you know each other?",
    "tr": "Birbirinizi tanıyor musunuz"
  },
  {
    "en": "Are you on facebook?",
    "tr": "Facebook’un var mı"
  },
  {
    "en": "What brings you here?",
    "tr": "Seni buraya getiren nedir"
  },
  {
    "en": "Don't blame me!",
    "tr": "Beni suçlama"
  },
  {
    "en": "I am in love with her!",
    "tr": "Ona aşığım",
    "aliases": [
      "I am in love with him!"
    ]
  },
  {
    "en": "I am in touch with Sally!",
    "tr": "Sally ile hala görüşüyorum"
  },
  {
    "en": "I have an idea.",
    "tr": "Bir fikrim var"
  },
  {
    "en": "My hands are full right now.",
    "tr": "Şu an ellerim dolu / Şu an çok meşgulüm"
  },
  {
    "en": "My room is a mess.",
    "tr": "Odam çok dağınık"
  },
  {
    "en": "Are you kidding?",
    "tr": "Şaka mı yapıyorsun"
  },
  {
    "en": "As soon as possible",
    "tr": "Mümkün olan en kısa sürede"
  },
  {
    "en": "By the way",
    "tr": "Bu arada"
  },
  {
    "en": "Do me a favor",
    "tr": "Bana bir iyilik yap"
  },
  {
    "en": "She can't take a joke.",
    "tr": "O şaka kaldırmaz"
  },
  {
    "en": "I am his fan.",
    "tr": "Onun hayranıyım",
    "aliases": [
      "I am her fan."
    ]
  },
  {
    "en": "I am lost.",
    "tr": "Kayboldum"
  },
  {
    "en": "Let's keep in touch.",
    "tr": "İletişimde kalalım"
  },
  {
    "en": "Mind your own business.",
    "tr": "Kendi işine bak"
  },
  {
    "en": "Sooner or later",
    "tr": "Er ya da geç"
  },
  {
    "en": "I promise",
    "tr": "Söz veriyorum",
    "aliases": [
      "I promise!"
    ]
  },
  {
    "en": "I am proud of you!",
    "tr": "Seninle gurur duyuyorum"
  },
  {
    "en": "I have a surprise for you.",
    "tr": "Sana bir sürprizim var"
  },
  {
    "en": "Follow me.",
    "tr": "Beni takip et / Takip et beni"
  },
  {
    "en": "No way!",
    "tr": "Olamaz"
  },
  {
    "en": "I agree",
    "tr": "Aynı fikirdeyim / Kabul ediyorum",
    "aliases": [
      "I agree!"
    ]
  },
  {
    "en": "Have fun.",
    "tr": "İyi eğlenceler"
  },
  {
    "en": "Don't bother!",
    "tr": "Zahmet etme"
  },
  {
    "en": "I am speechless.",
    "tr": "Nutkum tutuldu"
  },
  {
    "en": "Happy Eid!",
    "tr": "İyi bayramlar"
  },
  {
    "en": "Keep your head held high!",
    "tr": "Boynunu bükme /  dik tut"
  },
  {
    "en": "Keep your nose clean!",
    "tr": "Pis işlere bulaşma"
  },
  {
    "en": "Time's up!",
    "tr": "Vakit doldu"
  },
  {
    "en": "Forget it!",
    "tr": "Unut bunu"
  },
  {
    "en": "Forgive me!",
    "tr": "Affet beni"
  },
  {
    "en": "Don't move!",
    "tr": "Kımıldama"
  },
  {
    "en": "Don't worry!",
    "tr": "Endişelenme"
  },
  {
    "en": "Don't touch!",
    "tr": "Dokunma"
  },
  {
    "en": "Enjoy your meal!",
    "tr": "Afiyet olsun"
  },
  {
    "en": "Enjoy yourself!",
    "tr": "Keyfine bak"
  },
  {
    "en": "Have a nice time!",
    "tr": "İyi eğlenceler"
  },
  {
    "en": "Bless you!",
    "tr": "Çok yaşa"
  },
  {
    "en": "Bottoms up!",
    "tr": "Şerefe"
  },
  {
    "en": "Cheer up!",
    "tr": "Neşelen"
  },
  {
    "en": "Come on!",
    "tr": "Haydi / Hadi / Hadi ama"
  },
  {
    "en": "Be quiet!",
    "tr": "Sessiz ol"
  },
  {
    "en": "Be calm!",
    "tr": "Sakin ol"
  },
  {
    "en": "Be careful",
    "tr": "Dikkatli ol"
  },
  {
    "en": "Be patient!",
    "tr": "Sabırlı ol"
  },
  {
    "en": "After you!",
    "tr": "Senden sonra"
  },
  {
    "en": "Allow me!",
    "tr": "İzin ver"
  },
  {
    "en": "As for me",
    "tr": "Bence"
  },
  {
    "en": "How terrifying!",
    "tr": "Nasıl ürkütücü / Ne kadar korkutucu"
  },
  {
    "en": "I have no choice!",
    "tr": "Bir seçeneğim yok / Başka seçeneğim yok",
    "aliases": [
      "I have no choice"
    ]
  },
  {
    "en": "What a shame!",
    "tr": "Yazıklar olsun"
  },
  {
    "en": "It is on me!",
    "tr": "Benden olsun"
  },
  {
    "en": "Maybe not!",
    "tr": "Olmayabilir"
  },
  {
    "en": "Don't mention it!",
    "tr": "Lafı bile edilmez / Sözü bile edilmez / Rica ederim"
  },
  {
    "en": "All aboard!",
    "tr": "Herkes binsin"
  },
  {
    "en": "Imagine!",
    "tr": "Hayal et"
  },
  {
    "en": "If anything happens, give me a call!",
    "tr": "Bir şey olursa bir alo de / Bir şey olursa beni ara"
  },
  {
    "en": "If not...",
    "tr": "Eğer olmazsa /  eğer öyle değilse"
  },
  {
    "en": "Take a rest!",
    "tr": "Dinlen"
  },
  {
    "en": "Keep in touch!",
    "tr": "İletişimde kalalım"
  },
  {
    "en": "Keep it in mind!",
    "tr": "Aklında bulunsun"
  },
  {
    "en": "Keep doing it!",
    "tr": "Yapmaya devam et"
  },
  {
    "en": "Keep going!",
    "tr": "İlerlemeye devam et"
  },
  {
    "en": "Sleep well!",
    "tr": "İyi uykular"
  },
  {
    "en": "Come here!",
    "tr": "Buraya gel"
  },
  {
    "en": "Once a day",
    "tr": "Günde bir kez"
  },
  {
    "en": "Twice a day",
    "tr": "Günde iki kez"
  },
  {
    "en": "Three times a day",
    "tr": "Günde üç kez"
  },
  {
    "en": "Let me guess!",
    "tr": "Dur tahmin edeyim / Bırak tahmin edeyim"
  },
  {
    "en": "Just a moment!",
    "tr": "Bir dakika"
  },
  {
    "en": "Not yet!",
    "tr": "Henüz değil"
  },
  {
    "en": "Have a heart!",
    "tr": "İnsaf et / Merhamet et"
  },
  {
    "en": "But, if it doesn't?",
    "tr": "Olmazsa ne olacak"
  },
  {
    "en": "Try again!",
    "tr": "Tekrar dene"
  },
  {
    "en": "Give me a break!",
    "tr": "Rahat bırak / Beni rahat bırak"
  },
  {
    "en": "I Don't know If I can!",
    "tr": "Yapıp yapamayacağımı bilmiyorum"
  },
  {
    "en": "How strange!",
    "tr": "Ne tuhaf"
  },
  {
    "en": "Let it be!",
    "tr": "Bırak olsun"
  },
  {
    "en": "I hope that",
    "tr": "Bunu umuyorum"
  },
  {
    "en": "You think so",
    "tr": "Böyle mi düşünüyorsun"
  },
  {
    "en": "I think so!",
    "tr": "Böyle düşünüyorum"
  },
  {
    "en": "More or less.",
    "tr": "Aşağı yukarı"
  },
  {
    "en": "Never mind!",
    "tr": "Unut gitsin / Salla gitsin"
  },
  {
    "en": "Why not?",
    "tr": "Neden olmasın"
  },
  {
    "en": "If I were you...",
    "tr": "Eğer yerinde olsaydım"
  },
  {
    "en": "Give me your opinion!",
    "tr": "Fikir ver bana / Bana fikrini söyle"
  },
  {
    "en": "Keep your chin up!",
    "tr": "Başını dik tut /  metin ol"
  },
  {
    "en": "Easy does it!",
    "tr": "Acele etme / Yavaş"
  },
  {
    "en": "Give me a chance!",
    "tr": "Bir şans ver bana"
  },
  {
    "en": "Give me a hug!",
    "tr": "Sarıl bana"
  },
  {
    "en": "What is wrong with you?",
    "tr": "Neyin var /  sorunun nedir"
  },
  {
    "en": "I guess...",
    "tr": "Tahminimce"
  },
  {
    "en": "I think",
    "tr": "Bence"
  },
  {
    "en": "I mean",
    "tr": "Demek istediğim /  kastettiğim"
  },
  {
    "en": "In fact",
    "tr": "Aslında olan"
  },
  {
    "en": "Not so great",
    "tr": "O kadar da iyi değil"
  },
  {
    "en": "I can't take it anymore!",
    "tr": "Daha fazla dayanamıyorum"
  },
  {
    "en": "Not a chance!",
    "tr": "Şansın yok"
  },
  {
    "en": "I wish I had...",
    "tr": "Keşke olsaydı / Keşke sahip olsaydım"
  },
  {
    "en": "Make sure!",
    "tr": "Emin ol"
  },
  {
    "en": "I'm back!",
    "tr": "Geri geldim"
  },
  {
    "en": "What happened?",
    "tr": "Ne oldu"
  },
  {
    "en": "Are you there?",
    "tr": "Orda mısın"
  },
  {
    "en": "Come off it!",
    "tr": "Bırak bu işleri /  vazgeç"
  },
  {
    "en": "Got it?",
    "tr": "Anladın mı"
  },
  {
    "en": "I suppose so!",
    "tr": "Sanırım öyle"
  },
  {
    "en": "So be it!",
    "tr": "Peki / öyle olsun"
  },
  {
    "en": "Put on the brakes!",
    "tr": "Frene bas"
  },
  {
    "en": "Get out of my life!",
    "tr": "Hayatımdan defol"
  },
  {
    "en": "You reckon!",
    "tr": "Sen öyle san"
  },
  {
    "en": "You hear that?",
    "tr": "Bunu duydun mu"
  },
  {
    "en": "One more time!",
    "tr": "Bir kez daha"
  },
  {
    "en": "No one knows where I am!",
    "tr": "Kimse nerede olduğumu bilmiyor"
  },
  {
    "en": "No one knows who I am!",
    "tr": "Kim olduğumu kimse bilmiyor"
  },
  {
    "en": "No one knows!",
    "tr": "Kimse bilemez"
  },
  {
    "en": "You are always on my mind!",
    "tr": "Her zaman aklımdasın"
  },
  {
    "en": "You are nuts!",
    "tr": "Delinin tekisin"
  },
  {
    "en": "Never give up!",
    "tr": "Asla vazgeçme"
  },
  {
    "en": "Let me know.",
    "tr": "Haberdar et"
  },
  {
    "en": "Keep it up!",
    "tr": "Devam et"
  },
  {
    "en": "Keep your promise!",
    "tr": "Sözünü tut"
  },
  {
    "en": "Give me five!",
    "tr": "Çak bir beşlik"
  },
  {
    "en": "Never again!",
    "tr": "Bir daha asla"
  },
  {
    "en": "What else?",
    "tr": "Başka"
  },
  {
    "en": "Of course!",
    "tr": "Tabi ki"
  },
  {
    "en": "Who cares?",
    "tr": "Kimin umurunda"
  },
  {
    "en": "Enough is enough!",
    "tr": "Yeter artık yeter"
  },
  {
    "en": "Good luck!",
    "tr": "İyi şanslar"
  },
  {
    "en": "Best wishes!",
    "tr": "En iyi dileklerimle"
  },
  {
    "en": "Are you full",
    "tr": "Doydun mu"
  },
  {
    "en": "For my sake.",
    "tr": "Hatırım için"
  },
  {
    "en": "For what?",
    "tr": "Ne için"
  },
  {
    "en": "I just made it!",
    "tr": "Şimdi yaptım"
  },
  {
    "en": "I know what I said",
    "tr": "Ne dediğimi biliyorum"
  },
  {
    "en": "I'll be back soon.",
    "tr": "Çok yakın zamanda geri döneceğim / Yakında döneceğim"
  },
  {
    "en": "I'm in a hurry!",
    "tr": "Acelem var"
  },
  {
    "en": "I was in a hurry!",
    "tr": "Acelem vardı"
  },
  {
    "en": "It really takes time",
    "tr": "Bu gerçekten zaman alır"
  },
  {
    "en": "It seems all right",
    "tr": "Tamam gibi gözüküyor"
  },
  {
    "en": "Slow down!",
    "tr": "Yavaşla"
  },
  {
    "en": "Stop making such a noise",
    "tr": "Gürültü yapmayı kes"
  },
  {
    "en": "That's all!",
    "tr": "Hepsi bu /  bu kadar"
  },
  {
    "en": "So far so good!",
    "tr": "Şimdilik her şey yolunda"
  },
  {
    "en": "Think it over!",
    "tr": "İyi düşün / Bunu bir düşün",
    "aliases": [
      "Think it over"
    ]
  },
  {
    "en": "You bet!",
    "tr": "Tabi ki"
  },
  {
    "en": "Here we go.",
    "tr": "Gidiyoruz /  başlıyoruz"
  },
  {
    "en": "Check it out",
    "tr": "İzleyelim /  bakalım"
  },
  {
    "en": "Shame on you",
    "tr": "Utanmalısın /  utan"
  },
  {
    "en": "Excuse Me?",
    "tr": "Bakar mısınız"
  },
  {
    "en": "In other words",
    "tr": "Başka bir deyişle"
  },
  {
    "en": "I had no choice!",
    "tr": "Başka seçeneğim yoktu"
  },
  {
    "en": "Keep moving on!",
    "tr": "Devam et"
  },
  {
    "en": "Keep your eyes open",
    "tr": "Gözlerini aç"
  },
  {
    "en": "Keep it simple",
    "tr": "Basit tut"
  },
  {
    "en": "Don't be like that!",
    "tr": "Böyle olma"
  },
  {
    "en": "Take responsibility!",
    "tr": "Sorumluluk al"
  },
  {
    "en": "Make up your mind!",
    "tr": "Karar ver"
  },
  {
    "en": "Come down",
    "tr": "Aşağıya in"
  },
  {
    "en": "I will do my best!",
    "tr": "Elimden gelenin en iyisini yapacağım"
  },
  {
    "en": "Let's be clear!",
    "tr": "Açık olalım"
  },
  {
    "en": "This way",
    "tr": "Bu taraftan"
  },
  {
    "en": "Never say never!",
    "tr": "Asla asla deme"
  },
  {
    "en": "Be safe",
    "tr": "Güvende ol"
  },
  {
    "en": "Stay safe!",
    "tr": "Güvende kal"
  },
  {
    "en": "Look around you!",
    "tr": "Etrafına bak"
  },
  {
    "en": "Do you need something else?",
    "tr": "Başka bir şeye ihtiyacın var mı"
  },
  {
    "en": "Go see!",
    "tr": "Git gör / Git bak"
  },
  {
    "en": "Go away!",
    "tr": "Git başımdan / Defol"
  },
  {
    "en": "Breathe in and out!",
    "tr": "Nefes al ve ver / Nefes al nefes ver"
  },
  {
    "en": "There has been a mistake!",
    "tr": "Bir yanlışlık olmuş"
  },
  {
    "en": "I think not!",
    "tr": "Bence değil /  olmaz"
  },
  {
    "en": "I am nobody's slave!",
    "tr": "Kimsenin kölesi değilim"
  },
  {
    "en": "Go on without me!",
    "tr": "Bensiz devam edin"
  },
  {
    "en": "Stop the cab!",
    "tr": "Taksiyi durdur"
  },
  {
    "en": "Hands up!",
    "tr": "Eller yukarı"
  },
  {
    "en": "I used to look like my mum.",
    "tr": "Anneme benzerdim"
  },
  {
    "en": "Are you free this evening?",
    "tr": "Bu akşam müsait misin"
  },
  {
    "en": "I am telling you the truth!",
    "tr": "Sana gerçeği söylüyorum"
  },
  {
    "en": "I refuse!",
    "tr": "Reddediyorum"
  },
  {
    "en": "What is happening?",
    "tr": "Neler oluyor"
  },
  {
    "en": "Totally my fault!",
    "tr": "Tamamen benim suçum"
  },
  {
    "en": "Enough talk!",
    "tr": "Bu kadar konuşma yeter"
  },
  {
    "en": "You don't know anything!",
    "tr": "Hiçbir şey bilmiyorsun"
  },
  {
    "en": "Listen up!",
    "tr": "Dinleyin"
  },
  {
    "en": "I am serious!",
    "tr": "Ben ciddiyim"
  },
  {
    "en": "It bit me!",
    "tr": "Beni ısırdı"
  },
  {
    "en": "Don't thank me!",
    "tr": "Bana teşekkür etme"
  },
  {
    "en": "I fell off my bike!",
    "tr": "Bisikletimden düştüm"
  },
  {
    "en": "As it should be!",
    "tr": "Olması gerektiği gibi"
  },
  {
    "en": "Like I said",
    "tr": "Dediğim gibi"
  },
  {
    "en": "Not this time",
    "tr": "Bu kez değil"
  },
  {
    "en": "Don't Give up!",
    "tr": "Vazgeçme"
  },
  {
    "en": "Don't get mad at me",
    "tr": "Bana kızma"
  },
  {
    "en": "Stay curious",
    "tr": "Merak etmeye devam edin"
  },
  {
    "en": "I am looking forward to it!",
    "tr": "Dört gözle bekliyorum"
  },
  {
    "en": "What have you seen?",
    "tr": "Ne gördün"
  },
  {
    "en": "Everything happened so fast.",
    "tr": "Her şey çok hızlı oldu"
  },
  {
    "en": "Everything happened so slowly.",
    "tr": "Her şey çok yavaş oldu"
  },
  {
    "en": "Over and over",
    "tr": "Tekrar tekrar"
  },
  {
    "en": "Line up!",
    "tr": "Sıraya gir"
  },
  {
    "en": "My hands are tied!",
    "tr": "Elim kolum bağlı"
  },
  {
    "en": "Break a leg!",
    "tr": "İyi şanslar / Şeytanın bacağını kır"
  },
  {
    "en": "Out of the blue!",
    "tr": "Durup dururken"
  },
  {
    "en": "It was totally out of the blue.",
    "tr": "Tamamen beklenmedikti"
  }
]`
