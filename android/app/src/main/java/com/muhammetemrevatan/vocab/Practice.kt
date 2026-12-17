package com.muhammetemrevatan.vocab

import android.app.Application
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.compose.runtime.*
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.*

class Practice(app: Application) : AndroidViewModel(app) {
    private val vault = SessionStore(app)
    private val prefs = app.getSharedPreferences("preferences",0)
    var noiseMode by mutableStateOf(NoiseMode.entries.firstOrNull {
        it.name == prefs.getString("noiseMode", null)
    } ?: NoiseMode.Standard)
        private set
    var retryNotice by mutableStateOf(false)
        private set
    var noiseFallback by mutableStateOf(false)
        private set

    fun chooseNoiseMode(mode: NoiseMode) {
        noiseMode = mode
        noiseFallback = false
        prefs.edit().putString("noiseMode", mode.name).apply()
    }

    private var api = Api()
    var tr by mutableStateOf(prefs.getBoolean("tr",true))
    var dark by mutableStateOf(prefs.getBoolean("dark",true))
    var signedIn by mutableStateOf(false)
    var loading by mutableStateOf(false)
    var dashboard by mutableStateOf<Dashboard?>(null)
    var error by mutableStateOf("")
    var tab by mutableIntStateOf(0)
    var mode by mutableStateOf(Mode.Daily)
    var direction by mutableStateOf(Direction.Mixed)
    var voice by mutableStateOf(Voice.Off)
    var card by mutableStateOf<CardData?>(null)
    var answer by mutableStateOf("")
    var result by mutableStateOf<Boolean?>(null)
    var feedback by mutableStateOf("")
    var daily by mutableStateOf<DailyProgress?>(null)
    var notices by mutableStateOf<DailyFeedback?>(null)
    var mnemonic by mutableStateOf("")
    var memoryDraft by mutableStateOf<String?>(null)
    var savingMemory by mutableStateOf(false)
    var memoryError by mutableStateOf("")
    private var memoryJob: Job? = null
    var review by mutableStateOf<ReviewReason?>(null)
    var hint by mutableStateOf(false)
    var picture by mutableStateOf<Bitmap?>(null)
    var exampleDraft by mutableStateOf<ExampleDraft?>(null)
    var exampleError by mutableStateOf("")
    var support by mutableStateOf<SentenceSupport?>(null)
    var preparingSentence by mutableStateOf(false)
    var sentenceError by mutableStateOf("")
    private var pictureJob: Job? = null
    var stale by mutableStateOf(false)
    var done by mutableStateOf(false)
    var summaryReady by mutableStateOf(false)
    var count by mutableIntStateOf(0)
    var score by mutableIntStateOf(0)
    var pending by mutableStateOf<Attempt?>(null)
    var advance by mutableStateOf(false)
    var audioTrigger by mutableIntStateOf(0)
    var micPhase by mutableStateOf(MicPhase.Idle)
        private set
    val speechBusy get() = micPhase != MicPhase.Idle
    val audioStatus get() = when (micPhase) {
        MicPhase.Idle -> ""
        MicPhase.Preparing -> t("Mikrofon hazırlanıyor…","Preparing microphone…")
        MicPhase.Listening -> t("Dinliyorum · Durdur","Listening · Stop")
        MicPhase.Transcribing -> t("Yazıya çevriliyor…","Transcribing…")
    }
    private var recording: Job? = null
    private var mic: Mic? = null
    private var queue = emptyList<Word>()
    private var sequence = 0
    private var background = false
    private var verifyOnResume = false
    var initialized by mutableStateOf(false)

    fun t(turkish: String, english: String) = if (tr) turkish else english
    fun language() { tr = !tr; prefs.edit().putBoolean("tr",tr).apply() }
    fun theme() { dark = !dark; prefs.edit().putBoolean("dark",dark).apply() }

    init {
        runTask {
            val token = io { vault.read() }
            if (token != null) {
                api = Api(token)
                signedIn = true
                load()
            }
        }
    }

    private suspend fun <T> io(block: () -> T): T = withContext(Dispatchers.IO) { block() }
    private fun runTask(block: suspend () -> Unit) {
        if (loading) return
        loading = true
        error = ""
        viewModelScope.launch {
            try { block() }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { failure(e) }
            finally {
                initialized = true
                loading = false
                if (verifyOnResume && !background && signedIn) resume()
            }
        }
    }

    private fun failure(e: Exception) {
        val code = (e as? HttpFailure)?.status
        if (code == 401 && signedIn) {
            logout()
            error = t("Oturum sona erdi. Yeniden giriş yap.","Session expired. Please sign in again.")
            return
        }
        if (pending != null && code in listOf(400,403,404,409)) {
            pending = null
            stale = true
            return
        }
        error = when {
            code == 429 -> t("Biraz bekleyip tekrar dene.","Please wait before retrying.")
            e is NoVoice -> t("Mikrofon konuşma algılamadı. Tekrar dene.","No speech detected by the microphone. Try again.")
            code == 422 -> t("Ses kaydedildi ama anlaşılamadı. Tekrar söyle.","Audio recorded, but the words were unclear. Try again.")
            !signedIn && code in listOf(400,401,403) -> t("Giriş bilgilerini ve hesap onayını kontrol et.","Check your credentials and account approval.")
            e is SecurityException || e is IllegalStateException -> t("Mikrofonu ve izinlerini kontrol et.","Check the microphone and its permission.")
            pending != null -> t("Yanıt doğrulanamadı. Aynı gönderimi tekrar dene.","Could not verify the answer. Retry the same submission.")
            else -> t("Bağlantıyı kontrol edip tekrar dene.","Check your connection and try again.")
        }
    }

    fun login(name: String,password: String) = runTask {
        val token = io { Api().login(name.trim(),password).also { vault.save(it) } }
        api = Api(token)
        signedIn = true
        load()
    }

    fun logout() {
        stopAudio()
        vault.clear()
        api = Api()
        signedIn = false
        dashboard = null
        daily = null
        error = ""
        tab = 0
        queue = emptyList()
        resetCard()
        card = null
        done = false
        verifyOnResume = false
    }

    private suspend fun load() {
        val data = io { api.state() }
        dashboard = data
        summaryReady = done
        daily = data.daily
        sequence = data.sequence
        val current = card
        if (current != null && mode == Mode.Daily && result == null && pending == null && !data.active(current)) {
            stale = true
            stopAudio()
        }
    }
    fun refresh() = runTask { load() }
    fun pause() {
        background = true
        stopAudio()
        verifyOnResume = signedIn
    }
    fun resume() {
        background = false
        if (verifyOnResume && signedIn && !loading) {
            verifyOnResume = false
            refresh()
        }
    }

    fun start(selected: Mode) = runTask {
        val data = dashboard ?: return@runTask
        if (!data.canStart(selected)) return@runTask
        mode = selected
        count = 0
        score = 0
        queue = when (selected) {
            Mode.Daily -> emptyList()
            Mode.Extra -> {
                val ids = io { api.extraIds() }
                data.words.filter { it.id in ids }.shuffled()
            }
            Mode.Hard -> io { api.hard() }.shuffled()
        }
        if (selected != Mode.Daily && queue.isEmpty()) {
            error = t("Bu çalışma için uygun kelime yok.","No words available for this practice.")
            return@runTask
        }
        nextCard()
    }

    private fun resetCard() {
        retryNotice = false
        exampleDraft = null
        exampleError = ""
        answer = ""
        result = null
        hint = false
        picture = null
        pictureJob?.cancel()
        pictureJob = null
        support = null
        sentenceError = ""
        review = null
        feedback = ""
        notices = null
        memoryJob?.cancel()
        memoryJob = null
        savingMemory = false
        memoryError = ""
        mnemonic = ""
        memoryDraft = null
        pending = null
        stale = false
        advance = false
    }

    private suspend fun nextCard() {
        val data = dashboard ?: return
        val next = if (mode == Mode.Daily) {
            val res = io { api.next(direction) }
            daily = DailyProgress.from(res,daily)
            val q = res.optJSONObject("question")
            q?.let {
                val raw = it.getJSONObject("word")
                val saved = data.words.firstOrNull { word -> word.id == raw.getString("id") }
                if (saved?.image == true) raw.put("image","saved")
                CardData(Word(raw),Direction.entries.first { d -> d.key == q.getString("direction") },
                    res.getJSONObject("study").getString("day"),sequence,q.optBoolean("contextEligible"),q.optBoolean("canEditExample"))
            }
        } else {
            queue.firstOrNull()?.let {
                queue = queue.drop(1)
                CardData(it,if (direction == Direction.Mixed) listOf(Direction.Turkish,Direction.English).random() else direction,data.date,sequence)
            }
        }
        resetCard()
        card = next
        mnemonic = next?.word?.mnemonic.orEmpty()
        done = next == null
        summaryReady = false
        if (done) { stopAudio(); load() } else if (!background) audioTrigger++
    }

    fun next() = runTask {
        if (stale) load()
        nextCard()
    }

    fun home() {
        if (loading) return
        stopAudio()
        resetCard()
        card = null
        queue = emptyList()
        done = false
        tab = 0
        refresh()
    }

    fun showHint() = runTask {
        val current = card ?: return@runTask
        stopRecording()
        if (current.word.sentence.isNotBlank()) hint = true
        if (current.word.image) {
            picture = io { loadPicture(api,current.word.id) }
            if (picture != null) hint = true
        }
    }

    private fun loadPicture(client: Api, id: String): Bitmap? {
        val bytes = client.image(id)
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes,0,bytes.size,opts)
        while (maxOf(opts.outWidth,opts.outHeight) / opts.inSampleSize.coerceAtLeast(1) > 1200)
            opts.inSampleSize = opts.inSampleSize.coerceAtLeast(1) * 2
        opts.inJustDecodeBounds = false
        return BitmapFactory.decodeByteArray(bytes,0,bytes.size,opts)
    }

    // Post-answer media must never block the next question or consume a hint.
    private fun revealPicture(current: CardData) {
        if (!current.word.image || picture != null) return
        val client = api
        pictureJob = viewModelScope.launch {
            try {
                val image = io { loadPicture(client,current.word.id) }
                if (card === current) picture = image
            } catch (e: java.io.IOException) {
                // Optional media can be unavailable offline.
            } catch (e: HttpFailure) {
                if (e.status == 401 && card === current) failure(e)
            }
        }
    }

    fun openExample() {
        val current = card ?: return
        if (!current.canEditExample || mode != Mode.Daily || stale || loading || pending != null) return
        advance = false
        stopRecording()
        exampleError = ""
        exampleDraft = ExampleDraft(current.word.sentence, current.word.translation)
        if (result == null && (current.word.sentence.isNotBlank() || current.word.translation.isNotBlank())) hint = true
    }

    fun updateExample(suggest: Boolean) = runTask {
        val current = card ?: return@runTask
        val draft = exampleDraft ?: return@runTask
        if (!current.canEditExample || stale || mode != Mode.Daily) return@runTask
        exampleError = ""
        try {
            val saved = io { api.example(current.word, sequence, draft, suggest) }
            if (card !== current || stale) return@runTask
            if (result == null) hint = true
            if (suggest) exampleDraft = saved
            else {
                card = current.copy(word = saved.applyTo(current.word))
                exampleDraft = null
            }
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) {
            exampleError = when ((e as? HttpFailure)?.status) {
                401 -> { failure(e); return@runTask }
                409 -> t("Kart değişti. Soruyu yenile.", "Card changed. Reload the question.")
                429 -> t("Bir dakika sonra tekrar dene.", "Try again in a minute.")
                400 -> t("Cümle uzunluğunu kontrol et.", "Check sentence length.")
                else -> t("İşlem başarısız. Tekrar dene.", "Could not complete this request. Try again.")
            }
        }
    }

    fun requestSentence() = runTask {
        val current = card ?: return@runTask
        if (mode != Mode.Daily || !current.supportsContext || support != null ||
            result != null || pending != null || stale) return@runTask
        stopRecording()
        preparingSentence = true
        sentenceError = ""
        try {
            val example = io { api.context(current.word) }
            if (card === current) {
                support = example
                review = null
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if ((e as? HttpFailure)?.status == 401) failure(e)
            else sentenceError = t("Cümle alınamadı. Tekrar deneyebilir veya desteksiz devam edebilirsin.",
                "Sentence unavailable. Retry or continue without support.")
        } finally {
            preparingSentence = false
        }
    }

    fun edit(text: String) {
        if (pending != null || result != null || loading || stale) return
        stopRecording()
        answer = text
        review = null
        error = ""
    }

    fun submit(automatic: Boolean = false) {
        val current = card ?: return
        if (loading || stale || result != null || answer.isBlank() || speechBusy) return
        val request = pending ?: Attempt(current,answer.trim(),hint,automatic,
            checkSpelling = !automatic && review == null && dashboard?.supportsReview == true,
            support = support)
        pending = request
        runTask {
            val reply = io { api.grade(mode,request) }
            val reason = request.reviewReason(reply)
            if (reason != null) {
                pending = null
                review = reason
                return@runTask
            }
            val correct = reply.getBoolean("correct")
            feedback = reply.optString("expected").ifBlank { current.answer }
            review = null
            result = correct
            pending = null
            count++
            if (correct) score++
            if (mode == Mode.Daily) {
                notices = DailyFeedback(reply)
                revealPicture(current)
                val update = reply.optJSONObject("update")
                if (update?.optJSONObject("study") != null) daily = DailyProgress.from(update,daily)
                sequence = update?.optJSONObject("progress")?.optInt("sequence",sequence+1) ?: sequence+1
            }
            advance = request.automatic && correct && voice == Voice.Auto && !background
        }
    }

    fun saveMemory(text: String?) {
        val current = card ?: return
        if (mode != Mode.Daily || result != false || loading || savingMemory || text?.isBlank() == true) return
        val client = api
        savingMemory = true
        memoryError = ""
        memoryJob = viewModelScope.launch {
            try {
                val saved = io { client.mnemonic(current.word,text) }
                if (card === current) {
                    mnemonic = saved
                    memoryDraft = null
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (card !== current) return@launch
                memoryError = when ((e as? HttpFailure)?.status) {
                    401 -> { failure(e); return@launch }
                    409 -> t("Kelime değişti. Çalışmayı yenile.","Word changed. Refresh your practice.")
                    429 -> t("Biraz bekleyip tekrar dene.","Please wait before retrying.")
                    else -> if (text == null) t("Öneri alınamadı. Kendin yazabilir veya tekrar deneyebilirsin.",
                        "Suggestion unavailable. Write your own or try again.")
                    else t("Kaydedilemedi. Tekrar dene.","Could not save. Please try again.")
                }
            } finally {
                if (card === current) savingMemory = false
            }
        }
    }

    fun stopRecording() {
        retryNotice = false
        recording?.cancel()
        recording = null
        mic?.cancel()
        mic = null
        micPhase = MicPhase.Idle
    }
    fun stopAudio() {
        stopRecording()
        voice = Voice.Off
        advance = false
    }
    fun setSpeaking(choice: Voice) {
        stopAudio()
        voice = choice
        if (choice != Voice.Off && answer.isBlank() && result == null) audioTrigger++
    }
    fun record() {
        if (speechBusy) {
            if (micPhase == MicPhase.Listening) mic?.finish()
            return
        }
        val current = card ?: return
        if (background || loading || result != null || stale || pending != null || exampleDraft != null) return
        retryNotice = false
        val mode = noiseMode
        val automatic = voice == Voice.Auto
        noiseFallback = false
        error = ""
        recording = viewModelScope.launch {
            var retries = 0
            while (isActive && card === current && !background && !stale) {
                val device = Mic()
                mic = device
                micPhase = MicPhase.Preparing
                try {
                    val clip = io {
                        device.capture(mode, automatic, { name ->
                            getApplication<Application>().assets.open(name).use { it.readBytes() }
                        }) { fallback ->
                            viewModelScope.launch {
                                if (mic === device && micPhase == MicPhase.Preparing) {
                                    noiseFallback = fallback
                                    micPhase = MicPhase.Listening
                                }
                            }
                        }
                    }
                    if (background || mic !== device || card !== current) return@launch
                    micPhase = MicPhase.Transcribing
                    val text = io { api.transcribe(current, clip) }
                    if (text.isBlank()) throw HttpFailure(422)
                    if (background || mic !== device || card !== current) return@launch
                    answer = text
                    review = null
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    if (mic !== device || background || card !== current || stale) return@launch
                    val unclear = e is NoVoice || (e as? HttpFailure)?.status == 422
                    if (automatic && unclear && device.stopped) return@launch
                    if (unclear && retrySpeech(automatic, device.stopped, answer, retries)) {
                        // Fresh capture, never re-upload the same audio or submit an empty answer.
                        retries++
                        micPhase = MicPhase.Preparing
                        delay(300L * retries)
                        continue
                    }
                    if (automatic && unclear) retryNotice = true else failure(e)
                    return@launch
                } finally {
                    if (mic === device) {
                        mic = null
                        micPhase = MicPhase.Idle
                    }
                }
                if (automatic && voice == Voice.Auto) submit(true)
                return@launch
            }
        }
    }
    override fun onCleared() { stopAudio() }
}
