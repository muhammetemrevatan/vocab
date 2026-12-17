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
    var review by mutableStateOf<ReviewReason?>(null)
    var hint by mutableStateOf(false)
    var picture by mutableStateOf<Bitmap?>(null)
    var stale by mutableStateOf(false)
    var done by mutableStateOf(false)
    var count by mutableIntStateOf(0)
    var score by mutableIntStateOf(0)
    var pending by mutableStateOf<Attempt?>(null)
    var advance by mutableStateOf(false)
    var audioTrigger by mutableIntStateOf(0)
    var audioStatus by mutableStateOf("")
    var speechBusy by mutableStateOf(false)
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
            code == 422 || e is NoVoice -> t("Sesini duyamadım. Tekrar dene.","No speech detected. Try again.")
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
        answer = ""
        result = null
        hint = false
        picture = null
        review = null
        feedback = ""
        pending = null
        stale = false
        advance = false
    }

    private suspend fun nextCard() {
        val data = dashboard ?: return
        val next = if (mode == Mode.Daily) {
            val res = io { api.next(direction) }
            val q = res.optJSONObject("question")
            q?.let {
                val raw = it.getJSONObject("word")
                val saved = data.words.firstOrNull { word -> word.id == raw.getString("id") }
                if (saved?.image == true) raw.put("image","saved")
                CardData(Word(raw),Direction.entries.first { d -> d.key == q.getString("direction") },
                    res.getJSONObject("study").getString("day"),sequence)
            }
        } else {
            queue.firstOrNull()?.let {
                queue = queue.drop(1)
                CardData(it,if (direction == Direction.Mixed) listOf(Direction.Turkish,Direction.English).random() else direction,data.date,sequence)
            }
        }
        resetCard()
        card = next
        done = next == null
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
            picture = io {
                val bytes = api.image(current.word.id)
                val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(bytes,0,bytes.size,opts)
                while (maxOf(opts.outWidth,opts.outHeight) / opts.inSampleSize.coerceAtLeast(1) > 1200)
                    opts.inSampleSize = opts.inSampleSize.coerceAtLeast(1) * 2
                opts.inJustDecodeBounds = false
                BitmapFactory.decodeByteArray(bytes,0,bytes.size,opts)
            }
            if (picture != null) hint = true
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
            checkSpelling = !automatic && review == null && dashboard?.supportsReview == true)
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
                val update = reply.optJSONObject("update")
                sequence = update?.optJSONObject("progress")?.optInt("sequence",sequence+1) ?: sequence+1
            }
            advance = request.automatic && correct && voice == Voice.Auto && !background
        }
    }

    fun stopRecording() {
        recording?.cancel()
        recording = null
        mic?.cancel()
        mic = null
        speechBusy = false
        audioStatus = ""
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
        if (speechBusy) { mic?.finish(); return }
        val current = card ?: return
        if (background || loading || result != null || stale || pending != null) return
        val device = Mic()
        mic = device
        speechBusy = true
        error = ""
        audioStatus = t("Mikrofon hazırlanıyor…","Preparing microphone…")
        recording = viewModelScope.launch {
            var auto = false
            try {
                val samples = io {
                    device.capture {
                        viewModelScope.launch {
                            if (mic === device) audioStatus = t("Dinliyorum…","Listening…")
                        }
                    }
                }
                audioStatus = t("Yazıya çevriliyor…","Transcribing…")
                val text = io { api.transcribe(current,samples) }
                if (text.isBlank()) throw NoVoice()
                if (background || card !== current) return@launch
                answer = text
                review = null
                auto = voice == Voice.Auto
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { failure(e) }
            finally {
                if (mic === device) {
                    mic = null
                    speechBusy = false
                    audioStatus = ""
                }
            }
            if (auto) submit(true)
        }
    }
    override fun onCleared() { stopAudio() }
}
