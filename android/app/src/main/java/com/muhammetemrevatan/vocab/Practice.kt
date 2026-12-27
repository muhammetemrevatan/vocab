package com.muhammetemrevatan.vocab

import android.app.Application
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.compose.runtime.*
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject
import org.json.JSONArray

class Practice(app: Application) : AndroidViewModel(app) {
    private val vault = SessionStore(app)
    private val prefs = app.getSharedPreferences("preferences",0)
    var noiseMode by mutableStateOf(NoiseMode.entries.firstOrNull {
        it.name == prefs.getString("noiseMode", null)
    } ?: NoiseMode.Standard)
        private set
    internal var micControl by mutableStateOf(MicControl.stored(prefs.getString("micControl", null)))
        private set

    internal fun chooseMicControl(control: MicControl) {
        micControl = control
        prefs.edit().putString("micControl", control.name).apply()
    }

    var answerSounds by mutableStateOf(prefs.getBoolean("answerSounds",true))
        private set
    internal val answerFeedback = AnswerFeedback()

    fun toggleAnswerSounds(enabled: Boolean) {
        answerSounds = enabled
        prefs.edit().putBoolean("answerSounds",enabled).apply()
    }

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
    internal var detailWordId by mutableStateOf<String?>(null)
        private set
    var course by mutableStateOf(Course.Words)
        private set
    var phrases by mutableStateOf<Dashboard?>(null)
        private set

    internal var sentences by mutableStateOf(SentencePractice(this))
        private set
    internal var grammar by mutableStateOf(GrammarPractice(this))
        private set
    internal val inExercise get() = sentences.active || grammar.active
    private val writing get() = if (grammar.active) grammar.session?.draft
        else sentences.question?.takeIf { it.result == null }?.draft
    internal fun courseTask(block: suspend (Api) -> Unit) = runTask { block(api) }
    internal fun playResult(correct: Boolean) = answerFeedback.answered(correct,answerSounds && !background)

    fun selectCourse(selected: Course) = runTask {
        if (card != null || done || inExercise) return@runTask
        course = selected
        mode = if (selected == Course.Phrases) Mode.Phrase else Mode.Daily
        loadCourse()
    }

    private suspend fun loadCourse() {
        val client = api
        val data = when (course) {
            Course.Grammar -> {
                grammar.load(client)
                return
            }
            Course.Sentences -> {
                sentences.load(client)
                return
            }
            Course.Words -> dashboard
            Course.Phrases -> io { client.phrases() }.also { if (api === client) phrases = it }
        } ?: return
        if (api !== client) return
        daily = data.daily
        sequence = data.sequence
        val current = card
        if (current != null && data.active(current) && support == null && data.assisted(current)) hint = true
        if (current != null && mode in listOf(Mode.Daily,Mode.Phrase) && result == null && pending == null && !data.active(current)) {
            stale = true
            stopAudio()
        }
    }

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
    var editor by mutableStateOf<WordEditor?>(null)
        private set
    private var editorPicture: Job? = null
    private var sharedImageJob: Job? = null
    internal var sharedImage by mutableStateOf<WordImagePreview?>(null)
        private set
    internal var sharedImageIssue by mutableStateOf(false)
        private set
    var mistakeEdit by mutableStateOf(false)
        private set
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
    internal val listeningLabel get() = if (card?.language == "tr") t("Türkçe dinliyorum", "Listening in Turkish")
        else t("İngilizce dinliyorum", "Listening in English")
    val audioStatus get() = when (micPhase) {
        MicPhase.Idle -> ""
        MicPhase.Preparing -> t("Mikrofon hazırlanıyor…","Preparing microphone…")
        MicPhase.Listening -> listeningLabel + " · " +
            if (heldMic == null) t("Durdur", "Stop") else t("Bitirince bırak", "Release when done")
        MicPhase.AwaitingRelease -> t("Yazıya çevirmek için bırak", "Release to transcribe")
        MicPhase.Transcribing -> t("Yazıya çevriliyor…","Transcribing…")
    }
    private var recording: Job? = null
    private var mic: Mic? = null
    private var heldMic: MicHold? = null
    private var queue = emptyList<Word>()
    internal val freeRemaining get() = roundRemaining(queue.size, card != null, result != null)
    private var sequence = 0
    private var background = false
    private var verifyOnResume = false
    var initialized by mutableStateOf(false)

    private val draftLock = Mutex()
    private var saved by mutableStateOf<JSONObject?>(null)
    val resumeCourse get() = saved?.let(::draftCourse)
    var draftWarning by mutableStateOf(false)
        private set

    private fun snapshot(): JSONObject? {
        val page = JSONObject().put("course",course.name)
        val current = card
        if (current != null && !stale) {
            val content = current.checkpoint(mode,answer,hint,pending,support)
                .put("result",result).put("feedback",feedback).put("after",sequence)
                .put("count",count).put("score",score).put("filter",direction.name)
                .put("queue",JSONArray(queue.map { it.id }))
            return page.put("card",content)
        }
        sentences.question?.let { return page.put("sentence",it.save()) }
        if (grammar.active) grammar.session?.takeUnless { it.complete }?.let {
            return page.put("grammar",grammar.saveDraft(it))
        }
        return null
    }

    internal suspend fun saveBeforeSubmit() {
        if (!signedIn || saved != null) return
        val binding = vault.binding() ?: return
        draftLock.withLock {
            if (!signedIn || saved != null || binding != vault.binding()) return
            val draft = snapshot()
            try {
                io { vault.storeDraft(binding,draft?.toString()) }
                draftWarning = false
            } catch (cancel: CancellationException) { throw cancel }
            catch (_: Exception) { draftWarning = true }
        }
    }

    fun discardSaved() {
        saved = null
        viewModelScope.launch { saveBeforeSubmit() }
    }

    internal fun changedQuestion() {
        error = t("Soru değişti. Güncel çalışmayı tekrar aç.","This question changed. Reopen practice to continue.")
    }

    fun resumeSaved() = runTask {
        val page = saved ?: return@runTask
        course = draftCourse(page)
        mode = if (course == Course.Phrases) Mode.Phrase else Mode.Daily
        if (course == Course.Words) load(fetchProfile=false) else loadCourse()
        if (saved !== page) return@runTask
        val restored = when (course) {
            Course.Grammar -> grammar.restoreDraft(page.getJSONObject("grammar"))
            Course.Sentences -> {
                val item = page.getJSONObject("sentence")
                val q = SentenceQuestion(item.getJSONObject("row"))
                val data = sentences.library?.data
                if (data != null && data.matchesTurn(q.id,q.turn)) {
                    q.restore(item)
                    if (data.revealed(q.id)) q.hint = q.audio
                    sentences.question = q
                    true
                } else false
            }
            else -> restoreCard(page.getJSONObject("card"))
        }
        saved = null
        if (!restored) changedQuestion()
    }

    private fun restoreCard(json: JSONObject): Boolean {
        val data = (if (course == Course.Phrases) phrases else dashboard) ?: return false
        val value = SavedCard(json)
        val current = value.restore(data) ?: return false
        resetCard()
        mode = value.mode
        direction = Direction.valueOf(json.getString("filter"))
        card = current
        answer = value.text
        support = value.support
        hint = value.hint || (support == null && data.assisted(current))
        pending = value.retry(current)
        result = if (json.has("result")) json.getBoolean("result") else null
        feedback = json.optString("feedback")
        count = json.optInt("count")
        score = json.optInt("score")
        mnemonic = current.word.mnemonic
        mistakeEdit = mode == Mode.Daily && result == false && data.mayEditMistake(current.word.id)
        val ids = json.getJSONArray("queue")
        queue = (0 until ids.length()).mapNotNull { data.byId[ids.getString(it)] }
        if (hint || result != null) revealPicture(current)
        return true
    }

    fun t(turkish: String, english: String) = if (tr) turkish else english
    fun language() { tr = !tr; prefs.edit().putBoolean("tr",tr).apply() }
    fun theme() { dark = !dark; prefs.edit().putBoolean("dark",dark).apply() }

    init {
        viewModelScope.launch {
            snapshotFlow { listOf(answer,writing?.text,card,result,hint,review,support,pending,
                grammar.active,grammar.session,sentences.question,sentences.question?.hint,stale) }
                .collectLatest {
                    delay(240)
                    if (card != null || inExercise) saveBeforeSubmit()
                }
        }
        runTask {
            val token = io { vault.read() }
            if (token != null) {
                saved = io { vault.draft()?.let { raw -> runCatching {
                    JSONObject(raw).also { draftCourse(it) }
                }.getOrNull() } }
                api = Api(token)
                signedIn = true
                load()
            }
        }
    }

    internal suspend fun <T> io(block: () -> T): T = withContext(Dispatchers.IO) { block() }
    private fun runTask(block: suspend () -> Unit) {
        if (loading) return
        loading = true
        error = ""
        viewModelScope.launch {
            try { block() }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { failure(e) }
            finally {
                if (signedIn && (inExercise || card != null || done)) viewModelScope.launch { saveBeforeSubmit() }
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
        if ((pending != null && code in listOf(400,403,404,409)) || (code == 409 && card != null)) {
            pending = null
            stale = true
            return
        }
        error = when {
            e is java.io.IOException && pending != null -> t("Bağlantı kesildi. Cevabın burada. Aynı cevabı tekrar gönder.","Connection lost. Your answer is here. Retry the same submission.")
            e is java.io.IOException && inExercise -> t("Bağlantı kesildi. Cevabını kontrol edip tekrar dene.","Connection lost. Check your answer and retry.")
            e is java.net.SocketTimeoutException -> t("Sunucu geç yanıt verdi. Tekrar dene.","The server took too long. Try again.")
            e is java.io.IOException -> t("İnternet bağlantını kontrol edip tekrar dene.","Check your internet connection and retry.")
            code in listOf(502,503,504) && course == Course.Grammar -> t("AI gramer isteğini tamamlayamadı. Tekrar dene.","AI could not complete the grammar request. Try again.")
            code == 409 && course != Course.Words -> t("Çalışma değişti. Ana sayfaya dönüp tekrar aç.","Practice changed. Return home and reopen it.")
            code in listOf(502,503,504) && course == Course.Sentences -> t("Servis yanıt vermedi. Tekrar dene.","Service unavailable. Try again.")
            code == 429 -> t("Biraz bekleyip tekrar dene.","Please wait before retrying.")
            e is NoVoice -> t("Mikrofon konuşma algılamadı. Tekrar dene.","No speech detected by the microphone. Try again.")
            code == 422 -> t("Ses kaydedildi ama anlaşılamadı. Tekrar söyle.","Audio recorded, but the words were unclear. Try again.")
            !signedIn && code in listOf(400,401,403) -> t("Giriş bilgilerini ve hesap onayını kontrol et.","Check your credentials and account approval.")
            speechBusy && (e is SecurityException || e is IllegalStateException) -> t("Mikrofonu ve izinlerini kontrol et.","Check the microphone and its permission.")
            pending != null -> t("Yanıt doğrulanamadı. Aynı gönderimi tekrar dene.","Could not verify the answer. Retry the same submission.")
            else -> t("Bağlantıyı kontrol edip tekrar dene.","Check your connection and try again.")
        }
    }

    var profile by mutableStateOf<Profile?>(null)
        private set
    var fetchingProfile by mutableStateOf(false)
        private set
    var profileFailure by mutableStateOf(false)
        private set
    var profileNotice by mutableStateOf("")
    var passwordChanged by mutableStateOf(false)
        private set
    private var profileJob: Job? = null

    // Fetch the small account record independently of the study dashboard.
    fun refreshProfile() {
        if (!signedIn) return
        profileJob?.cancel()
        val client = api
        fetchingProfile = true
        profileFailure = false
        profileJob = viewModelScope.launch {
            try {
                val latest = io { client.profile() }
                if (api === client) profile = latest
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) {
                if (api === client) {
                    if ((e as? HttpFailure)?.status == 401) failure(e) else profileFailure = true
                }
            } finally {
                if (isActive && api === client) fetchingProfile = false
            }
        }
    }

    fun saveAvatar(choice: Avatar) = runTask {
        val current = profile ?: return@runTask
        if (fetchingProfile || current.avatar == choice) return@runTask
        profileNotice = ""
        val saved = io { api.saveAvatar(choice) }
        if (saved.id != current.id || saved.avatar != choice) {
            error = t("Avatar doğrulanamadı. Profili yenile.","Unable to verify the avatar. Refresh your profile.")
            return@runTask
        }
        profile = saved
        profileFailure = false
        profileNotice = t("Avatar kaydedildi.","Avatar saved.")
    }

    fun changePassword(current: String, next: String, repeat: String) = runTask {
        if (passwordIssue(current, next, repeat) != null) return@runTask
        try {
            io { api.changePassword(current, next) }
            logout()
            passwordChanged = true
        } catch (e: HttpFailure) {
            if (e.status == 400) error = t("Mevcut şifreni kontrol et.","Check your current password.")
            else throw e
        }
    }

    internal var accountScreen by mutableStateOf(AccountScreen.Login)
        private set

    internal fun openAccountScreen(screen: AccountScreen) {
        if (signedIn || loading) return
        error = ""
        passwordChanged = false
        accountScreen = screen
    }

    internal fun sendAccountRequest(screen: AccountScreen, request: (AccountRequests) -> Unit) {
        if (signedIn || screen != accountScreen) return
        val success = when (screen) {
            AccountScreen.Register -> AccountScreen.Registered
            AccountScreen.Recover -> AccountScreen.RecoverySent
            else -> return
        }
        runTask {
            try {
                io { request(Api.publicAccounts()) }
                accountScreen = success
            } catch (e: HttpFailure) {
                error = when (e.status) {
                    400 -> if (screen == AccountScreen.Register)
                        t("Başka bir kullanıcı adı dene ve kayıt bilgilerini kontrol et.",
                          "Try a different username and check your registration details.")
                    else t("Kullanıcı adını ve çalışma bilgilerini kontrol et.",
                           "Check your username and study details.")
                    429 -> t("Çok fazla istek gönderdin. Biraz bekleyip tekrar dene.",
                             "Too many requests. Wait a while and try again.")
                    else -> t("İstek gönderilemedi. Daha sonra tekrar dene.",
                              "Could not send your request. Please try again later.")
                }
            }
        }
    }

    fun login(name: String,password: String) = runTask {
        passwordChanged = false
        val token = io { Api().login(name.trim(),password).also { vault.save(it) } }
        api = Api(token)
        signedIn = true
        load()
    }

    fun logout() {
        stopAudio()
        discardImageShare()
        closeWordDetail()
        profileJob?.cancel()
        profileJob = null
        fetchingProfile = false
        profile = null
        profileNotice = ""
        profileFailure = false
        saved = null
        draftWarning = false
        vault.clear()
        val app = getApplication<Application>()
        DailyReminder.configure(app, DailyReminder.preference(app).copy(enabled = false))
        api = Api()
        signedIn = false
        accountScreen = AccountScreen.Login
        dashboard = null
        course = Course.Words
        mode = Mode.Daily
        phrases = null
        sentences = SentencePractice(this)
        grammar = GrammarPractice(this)
        daily = null
        error = ""
        tab = 0
        queue = emptyList()
        resetCard()
        card = null
        done = false
        verifyOnResume = false
    }

    private suspend fun load(fetchProfile: Boolean = true) {
        val client = api
        if (fetchProfile && card == null && !inExercise && !done) refreshProfile()
        val data = io { client.state() }
        if (client !== api) return
        dashboard = data
        if (!data.locked) DailyReminder.dismiss(getApplication<Application>())
        editor?.let { edit ->
            if (edit.conflictsWith(data)) {
                edit.conflict = true
                edit.error = t("Kelime veya düzenleme izni değişti. Kapatıp yeniden aç.",
                    "The word or editing permission changed. Close and reopen.")
            }
        }
        if (result == false && mode == Mode.Daily) mistakeEdit = data.mayEditMistake(card?.word?.id.orEmpty())
        loadCourse()
        summaryReady = done
    }
    fun refresh() = runTask { load() }
    fun pause() {
        background = true
        if (card != null || inExercise) viewModelScope.launch { saveBeforeSubmit() }
        answerFeedback.take()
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
        if ((selected == Mode.Phrase) != (course == Course.Phrases)) return@runTask
        if (!data.canStart(selected)) return@runTask
        val pool = when (selected) {
            Mode.Daily, Mode.Phrase -> emptyList()
            Mode.Extra -> {
                val ids = io { api.extraIds() }
                data.words.filter { it.id in ids }.shuffled()
            }
            Mode.Hard -> io { api.hard() }.shuffled()
        }
        if (selected != Mode.Daily && selected != Mode.Phrase && pool.isEmpty()) {
            error = t("Bu çalışma için uygun kelime yok.","No words available for this practice.")
            return@runTask
        }
        queue = pool
        mode = selected
        count = 0
        score = 0
        nextCard()
    }

    private fun resetCard() {
        answerFeedback.take()
        closeWord()
        mistakeEdit = false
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
        val data = (if (mode == Mode.Phrase) phrases else dashboard) ?: return
        var assisted = false
        val next = if (mode == Mode.Daily || mode == Mode.Phrase) {
            val res = io { if (mode == Mode.Phrase) api.phraseNext(direction) else api.next(direction) }
            daily = DailyProgress.from(res,daily)
            val q = res.optJSONObject("question")
            q?.let {
                assisted = q.optBoolean("hinted") || q.optBoolean("supported")
                sequence = q.optInt("sequence",sequence)
                val raw = it.getJSONObject("word")
                val saved = data.byId[raw.getString("id")]
                if (saved?.image == true) raw.put("image","saved")
                CardData(Word(raw),Direction.entries.first { d -> d.key == q.getString("direction") },
                    res.getJSONObject("study").getString("day"),sequence,q.optBoolean("contextEligible"),q.optBoolean("canEditExample"),q.optString("turn"))
            }
        } else {
            queue.firstOrNull()?.let {
                queue = queue.drop(1)
                CardData(it,if (direction == Direction.Mixed) listOf(Direction.Turkish,Direction.English).random() else direction,data.date,sequence)
            }
        }
        resetCard()
        card = next
        hint = assisted
        if (assisted && next?.word?.image == true) revealPicture(next)
        mnemonic = next?.word?.mnemonic.orEmpty()
        done = next == null
        summaryReady = false
        if (done) {
            stopAudio()
            reloadPractice()
        } else if (!background) audioTrigger++
    }

    private suspend fun reloadPractice() {
        if (course == Course.Words) load(fetchProfile=false) else {
            loadCourse()
            summaryReady = done
        }
    }

    fun next() = runTask {
        if (stale) reloadPractice()
        nextCard()
    }

    fun home(destination: Int = 0) {
        if (loading) return
        val refreshPlan = error.isNotEmpty() || needsExitRefresh(course, done && summaryReady,
            sentences.complete && sentences.library != null)
        stopAudio()
        resetCard()
        card = null
        queue = emptyList()
        done = false
        sentences.leave()
        grammar.active = false
        discardSaved()
        tab = destination
        closeWordDetail()
        error = ""
        if (refreshPlan) runTask { reloadPractice() }
    }

    fun showHint() = runTask {
        val current = card ?: return@runTask
        stopRecording()
        val image = if (current.word.image) io { loadPicture(api,current.word.id) } else null
        if (mode == Mode.Phrase || current.word.sentence.isNotBlank() || image != null) {
            io { api.markHint(mode,current) }
            picture = image
            hint = true
        }
    }

    private fun loadPicture(client: Api, id: String): Bitmap? {
        return decodePicture(client.image(id), BitmapFactory.Options())
    }

    private fun decodePicture(bytes: ByteArray, opts: BitmapFactory.Options): Bitmap? {
        opts.inJustDecodeBounds = true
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

    val canEditCard get() = canEditAnsweredWord(mode, result, mistakeEdit, dashboard?.locked != false)

    fun addWord() {
        if (loading || editor != null || card != null || done || dashboard?.locked != false) return
        error = ""
        editor = WordEditor()
    }

    fun changeLibraryWord(word: Word, action: LibraryAction) = runTask {
        val data = dashboard ?: return@runTask
        if (editor != null || card != null || done || data.words.none { it === word }) return@runTask
        try {
            if (action == LibraryAction.Delete) {
                io { api.deleteWord(word.id) }
                data.removeWord(word.id)
            } else {
                val saved = io { api.setLearned(word,!word.learned) }
                data.replaceWord(saved)
            }
        } catch (e: HttpFailure) {
            if (e.status != 404) throw e
            data.removeWord(word.id)
            error = t("Kelime artık listende yok.","This word is no longer in your list.")
        }
        // Changing either direction's due date or removing a word can change today's queue and locks.
        try {
            load()
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) {
            if ((e as? HttpFailure)?.status == 401) throw e
            error = t("Liste güncellendi. Günlük planı almak için yenile.",
                "List updated. Refresh to reload today's practice plan.")
        }
    }

    internal fun showWordDetail(id: String) {
        if (!signedIn || tab != 1 || card != null || done || inExercise || editor != null) return
        if (dashboard?.byId?.containsKey(id) == true) {
            error = ""
            detailWordId = id
        }
    }

    internal fun closeWordDetail() {
        detailWordId = null
    }

    internal suspend fun loadDetailPicture(id: String): Bitmap? {
        if (detailWordId != id || dashboard?.byId?.get(id)?.image != true) return null
        val client = api
        fun current() = api === client && detailWordId == id
        return try {
            io { loadPicture(client, id) }.takeIf { current() }
        } catch (e: CancellationException) {
            throw e
        } catch (e: HttpFailure) {
            if (e.status == 401 && current()) failure(e)
            null
        } catch (_: java.io.IOException) {
            null
        }
    }

    fun openWord(word: Word) {
        if (loading || savingMemory || editor != null || pending != null || stale || exampleDraft != null) return
        val mistake = card != null && mode == Mode.Daily
        if (card != null) {
            if (!canEditCard || card?.word?.id != word.id) return
        } else if (dashboard?.locked != false) return
        stopRecording()
        advance = false
        error = ""
        val edit = WordEditor(word, mistake)
        editor = edit
        if (word.image) {
            edit.originalPicture = if (mistake) picture else null
            if (edit.originalPicture == null) {
                val client = api
                editorPicture = viewModelScope.launch {
                    try { edit.originalPicture = io { loadPicture(client, word.id) } }
                    catch (e: CancellationException) { throw e }
                    catch (e: HttpFailure) { if (editor === edit && e.status == 401) failure(e) }
                    catch (_: java.io.IOException) { /* The existing image is preserved on save. */ }
                }
            }
        }
    }

    fun closeWord() {
        editorPicture?.cancel()
        editorPicture = null
        editor = null
    }

    private fun imagePreview(uri: android.net.Uri): WordImagePreview {
        val resolver = getApplication<Application>().contentResolver
        val bytes = requireNotNull(resolver.openInputStream(uri)).use(WordImage::read)
        val options = BitmapFactory.Options()
        val bitmap = requireNotNull(decodePicture(bytes, options))
        return WordImagePreview(WordImage(bytes, options.outMimeType.orEmpty()), bitmap)
    }

    internal fun receiveImageShare(uri: android.net.Uri?) {
        if (uri == null) {
            sharedImageIssue = true
            return
        }
        if (sharedImageJob?.isActive == true) return
        sharedImageIssue = false
        sharedImageJob = viewModelScope.launch {
            try {
                sharedImage = io { imagePreview(uri) }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                sharedImageIssue = true
            }
        }
    }

    internal fun useImageShare(edit: WordEditor) {
        if (editor !== edit || loading || edit.conflict || edit.readingImage || edit.proposal != null) return
        val shared = sharedImage ?: return
        edit.usePicture(shared)
        discardImageShare()
    }

    internal fun discardImageShare() {
        sharedImageJob?.cancel()
        sharedImageJob = null
        sharedImage = null
        sharedImageIssue = false
    }

    fun pickImage(uri: android.net.Uri) {
        val edit = editor ?: return
        if (uri.scheme != "content" || edit.readingImage) return
        edit.readingImage = true
        edit.error = ""
        viewModelScope.launch {
            try {
                val preview = io { imagePreview(uri) }
                if (editor === edit) edit.usePicture(preview)
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) {
                edit.error = t("En fazla 5 MB boyutunda bir JPG, PNG veya WebP seç.",
                    "Choose a JPG, PNG or WebP up to 5 MB.")
            } finally { edit.readingImage = false }
        }
    }

    fun updateWord(suggest: Boolean) = runTask {
        val edit = editor ?: return@runTask
        if (edit.readingImage || stale || edit.conflict) return@runTask
        val draft = edit.draft
        val id = edit.saved?.id
        edit.error = ""
        var uploading = false
        try {
            if (suggest) {
                edit.proposal = io { api.suggestWord(id, draft) }
                return@runTask
            }
            if (!edit.canSave) return@runTask
            if (edit.textChanged) {
                val saved = io { api.saveWord(id, draft) }
                // A failed image upload must retry against this id, never create the word again.
                edit.acceptSavedWord(saved)
                applyWord(saved)
            }
            edit.image?.let { image ->
                uploading = true
                val target = requireNotNull(edit.saved)
                val name = io { api.uploadImage(target.id, image) }
                val saved = Word(org.json.JSONObject(target.raw.toString()).put("image", name))
                applyWord(saved)
                if (card?.word?.id == target.id) picture = edit.preview
            }
            closeWord()
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) {
            val status = (e as? HttpFailure)?.status
            if (status == 401) { failure(e); return@runTask }
            edit.error = when {
                status == 403 || status == 404 || status == 409 -> {
                    edit.conflict = true
                    t("Düzenleme izni veya kelime değişti. Kapatıp yenile.",
                        "The word or editing permission changed. Close and refresh.")
                }
                status == 429 -> t("Biraz bekleyip tekrar dene.","Please wait before retrying.")
                uploading -> t("Metin kayıtlı. Görsel yüklenemedi. Kaydet ile tekrar dene.",
                    "Text saved. Image upload failed. Tap Save to retry.")
                suggest -> t("AI önerisi alınamadı. Elle düzenleyebilirsin.",
                    "AI suggestion unavailable. You can still edit manually.")
                status == 400 -> t("Kelime zaten kayıtlı veya alanlar geçersiz.",
                    "Duplicate word or invalid fields.")
                else -> t("Kaydedilemedi. Bağlantını kontrol edip tekrar dene.",
                    "Could not save. Check your connection and try again.")
            }
        }
    }

    private fun applyWord(saved: Word) {
        dashboard?.replaceWord(saved)
        val current = card ?: return
        if (current.word.id != saved.id) return
        pictureJob?.cancel()
        val updated = current.copy(word = saved)
        card = updated
        if (current.word.en != saved.en || current.word.tr != saved.tr) {
            mnemonic = saved.mnemonic
            memoryDraft = null
            memoryError = ""
        }
        if (support == null || current.word.en != saved.en || current.word.tr != saved.tr) {
            feedback = updated.answer
            support = null
        }
    }

    fun openExample() = runTask {
        val current = card ?: return@runTask
        if (!current.canEditExample || mode != Mode.Daily || stale || pending != null) return@runTask
        advance = false
        stopRecording()
        exampleError = ""
        if (result == null && (current.word.sentence.isNotBlank() || current.word.translation.isNotBlank())) {
            io { api.markHint(mode,current) }
            hint = true
        }
        exampleDraft = ExampleDraft(current.word.sentence, current.word.translation)
    }

    fun updateExample(suggest: Boolean) = runTask {
        val current = card ?: return@runTask
        val draft = exampleDraft ?: return@runTask
        if (!current.canEditExample || stale || mode != Mode.Daily) return@runTask
        exampleError = ""
        try {
            val saved = io { api.example(current.word, sequence, draft, suggest) }
            if (card !== current || stale) return@runTask
            if (result == null) {
                io { api.markHint(mode,current) }
                hint = true
            }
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
            val example = io { api.context(current.word).also { api.markHint(mode,current,true) } }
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
            saveBeforeSubmit()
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
            answerFeedback.answered(correct, answerSounds && !background)
            result = correct
            pending = null
            count++
            if (correct) score++
            if (mode == Mode.Daily || mode == Mode.Phrase) {
                if (mode == Mode.Daily) {
                    notices = DailyFeedback(reply)
                    revealPicture(current)
                }
                val update = reply.optJSONObject("update")
                mistakeEdit = !correct && update?.canEditMistake(current.word.id) == true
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
        heldMic = null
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
            if (micPhase == MicPhase.Listening && heldMic == null) mic?.finish()
        } else {
            startRecording()
        }
    }

    // The returned callback belongs to this press, even if the card is replaced before release.
    internal fun beginMicHold(): ((Boolean) -> Unit)? {
        val hold = MicHold()
        if (voice != Voice.Off || speechBusy || !startRecording(hold)) return null
        return { released ->
            if (heldMic === hold) {
                if (released) {
                    mic?.finish()
                    hold.finish()
                } else {
                    stopRecording()
                }
            }
        }
    }

    private fun startRecording(hold: MicHold? = null): Boolean {
        val current = card
        val draft = writing
        if (current == null && draft == null) return false
        fun sameQuestion() = current === card && draft === writing
        if (background || loading || result != null || stale || pending != null || exampleDraft != null || editor != null) return false
        retryNotice = false
        val mode = noiseMode
        val automatic = hold == null && current != null && voice == Voice.Auto
        noiseFallback = false
        error = ""
        heldMic = hold
        recording = viewModelScope.launch {
            var retries = 0
            while (isActive && sameQuestion() && !background && !stale) {
                val device = Mic()
                mic = device
                micPhase = MicPhase.Preparing
                try {
                    val clip = try {
                        io {
                            device.capture(mode, automatic, { name ->
                                getApplication<Application>().assets.open(name).use { it.readBytes() }
                            }, stopOnSilence = hold == null) { fallback ->
                                viewModelScope.launch {
                                    if (mic === device && !device.stopped && micPhase == MicPhase.Preparing) {
                                        noiseFallback = fallback
                                        micPhase = MicPhase.Listening
                                    }
                                }
                            }
                        }
                    } catch (_: NoVoice) { null }
                    if (background || mic !== device || !sameQuestion()) return@launch
                    if (hold != null && !hold.released) {
                        micPhase = MicPhase.AwaitingRelease
                        hold.awaitRelease()
                        if (background || mic !== device || !sameQuestion()) return@launch
                    }
                    if (clip == null) throw NoVoice()
                    micPhase = MicPhase.Transcribing
                    val text = io { api.transcribe(current, clip) }
                    if (text.isBlank()) throw HttpFailure(422)
                    if (background || mic !== device || !sameQuestion()) return@launch
                    if (draft != null) draft.edit(text) else {
                        answer = text
                        review = null
                    }
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    if (mic !== device || background || !sameQuestion() || stale) return@launch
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
                        heldMic = null
                        micPhase = MicPhase.Idle
                    }
                }
                if (automatic && voice == Voice.Auto) submit(true)
                return@launch
            }
        }
        return true
    }
    override fun onCleared() { stopAudio() }
}
