package com.muhammetemrevatan.vocab

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.*
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.shape.*
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.*
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.*
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.*
import androidx.compose.ui.text.input.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.*
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.*

private val Ink = Color(0xff172039)
private val Indigo = Color(0xff495cde)
private val Round = RoundedCornerShape(22.dp)
internal val Small = RoundedCornerShape(14.dp)
private val colors @Composable get() = MaterialTheme.colorScheme

class MainActivity : ComponentActivity() {
    private val vm by viewModels<Practice>()
    private val updates by viewModels<Updates>()
    private lateinit var player: Pronunciation
    private var reminderRequested by mutableStateOf(false)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        player = Pronunciation(this)
        if (savedInstanceState == null) handleIncomingIntent(intent)
        setContent {
            val darkBars = vm.dark || appLanding(vm.initialized, vm.signedIn, vm.dashboard != null, vm.loading) == AppLanding.Loading
            LaunchedEffect(darkBars) {
                val transparent = android.graphics.Color.TRANSPARENT
                val style = if (darkBars) SystemBarStyle.dark(transparent)
                    else SystemBarStyle.light(transparent, 0xff111625.toInt())
                enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
            }
            val scheme = if (vm.dark) darkColorScheme(
                primary = Color(0xffaebaff), onPrimary = Color(0xff172277),
                background = Color(0xff0d1018), surface = Color(0xff191e2b),
                surfaceVariant = Color(0xff252c3e), primaryContainer = Color(0xff293363),
                onPrimaryContainer = Color(0xffdce1ff), outlineVariant = Color(0xff333c51)
            ) else lightColorScheme(primary = Indigo, onPrimary = Color.White,
                background = Color(0xfff3f5fc), surface = Color.White, onSurface = Ink,
                onBackground = Ink, surfaceVariant = Color(0xffe9edf7),
                primaryContainer = Color(0xffe2e6ff), onPrimaryContainer = Color(0xff243caa))
            MaterialTheme(colorScheme = scheme) {
                App(vm, player, updates, reminderRequested) { reminderRequested = false }
            }
        }
    }
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIncomingIntent(intent)
    }

    private fun handleIncomingIntent(input: Intent) {
        if (input.action == DailyReminder.openToday) reminderRequested = true
        if (input.action != Intent.ACTION_SEND) return
        val uri = runCatching { sharedImageUri(this, input) }.getOrNull()
        vm.receiveImageShare(uri)
    }

    override fun onPause() { vm.stopAudio(); player.stop(); super.onPause() }
    override fun onStop() { vm.pause(); super.onStop() }
    override fun onStart() {
        super.onStart()
        DailyReminder.restore(this)
        vm.resume()
    }
    override fun onDestroy() { player.close(); super.onDestroy() }
}

@Composable internal fun Title(text: String, size: Int = 30) {
    Text(text, fontSize = size.sp, lineHeight = (size+6).sp, fontFamily = FontFamily.Serif, fontWeight = FontWeight.Bold)
}
@Composable internal fun Note(text: String) {
    Text(text, fontSize = 14.sp, color = colors.onSurfaceVariant, lineHeight = 21.sp)
}
@Composable internal fun Eyebrow(text: String) {
    Text(text.uppercase(), color = colors.primary, fontSize = 12.sp, letterSpacing = 1.4.sp, fontWeight = FontWeight.Bold)
}
@Composable internal fun Panel(content: @Composable ColumnScope.() -> Unit) {
    Surface(shape = Round, modifier = Modifier.fillMaxWidth(), color = colors.surface) {
        Column(Modifier.padding(19.dp),verticalArrangement = Arrangement.spacedBy(12.dp),content=content)
    }
}
@Composable internal fun Primary(text: String, enabled: Boolean = true, click: () -> Unit) {
    Button(onClick=click, enabled=enabled, shape=Small, modifier=Modifier.fillMaxWidth().heightIn(min=54.dp),
        colors=ButtonDefaults.buttonColors(containerColor=Indigo,contentColor=Color.White)) {
        Text(text,fontWeight=FontWeight.Bold,fontSize=16.sp)
    }
}
@Composable internal fun Page(content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal=if (LocalConfiguration.current.screenWidthDp < 380 || LocalDensity.current.fontScale > 1.15f) 12.dp else 20.dp).padding(top=10.dp,bottom=24.dp),
        verticalArrangement=Arrangement.spacedBy(16.dp), content=content)
}

@Composable private fun App(
    vm: Practice, player: Pronunciation, updates: Updates, reminderRequested: Boolean, consumeReminder: () -> Unit
) = with(vm) {
    val landing = appLanding(initialized, signedIn, dashboard != null, loading)
    if (landing == AppLanding.Loading) {
        WelcomeLoading(vm)
        return@with
    }
    val awaitingResume = resumeCourse != null && dashboard != null
    if (!awaitingResume) editor?.let { WordEditDialog(vm, it) } ?: UpdatePrompt(vm, updates)
    var leaving by remember(signedIn) { mutableStateOf(false) }
    fun requestExit() {
        if (loading) return
        if (done || sentences.complete || grammar.active && grammar.session?.complete == true) home()
        else {
            player.stop()
            stopAudio()
            leaving = true
        }
    }
    if (leaving) AlertDialog(onDismissRequest={leaving=false},
        title={Text(t("Çalışmayı bitir?","Finish practice?"))},
        text={Text(t("Kaydedilen cevapların korunur. Gönderilmemiş taslağın silinir. Ara vermek için uygulamayı arka plana alabilirsin.",
            "Saved answers are kept. An unsent draft will be discarded. To pause instead, put the app in the background."))},
        confirmButton={TextButton(onClick={leaving=false;home()},enabled=!loading) {Text(t("Bitir","Finish"))}},
        dismissButton={Button(onClick={leaving=false}) {Text(t("Devam et","Keep practising"))}})
    // Discard all saved navigation state when this account signs out.
    val pages = if (signedIn) androidx.compose.runtime.saveable.rememberSaveableStateHolder() else null
    val practicing = card != null || done || inExercise
    val labels = listOf(t("Bugün","Today"),t("Kelimeler","Words"),t("İstatistik","Stats"),t("Ayarlar","Settings"))
    val icons = listOf(Icons.Default.Home, Icons.AutoMirrored.Filled.List, Icons.Default.Star, Icons.Default.Settings)
    var guideOpen by remember(signedIn) { mutableStateOf(false) }
    if (guideOpen) dashboard?.let { GuideDialog(vm,it) { guideOpen=false } }
    var showProfile by remember(signedIn) { mutableStateOf(false) }
    LaunchedEffect(reminderRequested, landing, loading) {
        if (reminderRequested && !loading) {
            consumeReminder()
            if (landing == AppLanding.Ready && !practicing && editor == null) {
                showProfile = false
                guideOpen = false
                closeWordDetail()
                tab = 0
                if (course != Course.Words && !awaitingResume) selectCourse(Course.Words)
            }
        }
    }
    val detailId = detailWordId?.takeIf { signedIn && tab == 1 && !practicing && !awaitingResume && !showProfile }
    fun openProfile() {
        error = ""
        profileNotice = ""
        showProfile = true
        if (!fetchingProfile) refreshProfile()
    }
    fun closeProfile() {
        if (!loading) {
            showProfile = false
            error = ""
        }
    }
    BackHandler(enabled=practicing || showProfile || tab != 0) {
        when {
            detailId != null -> closeWordDetail()
            practicing -> requestExit()
            showProfile -> closeProfile()
            else -> tab = 0
        }
    }
    Scaffold(containerColor=colors.background,modifier=Modifier.imePadding(),
        topBar = {
            Column(Modifier.statusBarsPadding()) {
                Row(Modifier.fillMaxWidth().padding(horizontal=20.dp,vertical=8.dp),verticalAlignment=Alignment.CenterVertically) {
                    if (detailId != null) {
                        IconButton(onClick = { closeWordDetail() }) {
                            Icon(Icons.AutoMirrored.Filled.ArrowBack, t("Kelimelere dön", "Back to words"))
                        }
                        Text(t("Kelime detayı", "Word details"), style = MaterialTheme.typography.titleLarge)
                    } else {
                        Image(painterResource(R.drawable.ic_vocab),null,Modifier.size(34.dp))
                        Spacer(Modifier.width(10.dp))
                        Title("Vocab",25)
                    }
                    Spacer(Modifier.weight(1f))
                    when {
                        detailId != null -> Unit
                        practicing -> TextButton(onClick=::requestExit, enabled=!loading) { Text(t("Bitir","Finish")) }
                        !signedIn -> TextButton(onClick={ language() }) { Text(if(tr) "English" else "Türkçe") }
                        showProfile -> TextButton(onClick=::closeProfile, enabled=!loading) { Text(t("Geri","Back")) }
                        else -> {
                            IconButton(onClick={ refresh() }, enabled=!loading) { Icon(Icons.Default.Refresh,t("Yenile","Refresh")) }
                            if (dashboard != null && !awaitingResume) IconButton(onClick=::openProfile, enabled=!loading) {
                                ProfileIcon(vm,36,t("Profilim","My profile"))
                            }
                        }
                    }
                }
                if (loading) LinearProgressIndicator(Modifier.fillMaxWidth().height(3.dp)) else Spacer(Modifier.height(3.dp))
                if (draftWarning && practicing) Note(t("Taslak bu cihazda saklanamadı. Cevabını göndermeden kapatma.",
                    "Could not save this draft on this device. Submit before closing."))
                if (editor == null) SharedImageNotice(vm, canChooseWord =
                    signedIn && dashboard?.locked == false && resumeCourse == null && !practicing && !loading
                ) {
                    showProfile = false
                    closeWordDetail()
                    tab = 1
                }
                if (error.isNotBlank()) Surface(color=colors.errorContainer,shape=Small,modifier=Modifier.fillMaxWidth().padding(14.dp,4.dp)) {
                    Text(error,Modifier.padding(12.dp),color=colors.onErrorContainer,fontSize=14.sp)
                }
            }
        }, bottomBar={
            if (signedIn && !practicing && !showProfile && !awaitingResume && detailId == null && dashboard != null) NavigationBar(containerColor=colors.surface) {
                labels.forEachIndexed { i, label ->
                    NavigationBarItem(selected=tab==i,onClick={ if (!loading) tab=i },icon={ Icon(icons[i],null) },
                        label={ Text(label,maxLines=2,fontSize=12.sp,textAlign=TextAlign.Center) })
                }
            }
        }) { pad ->
        Box(Modifier.padding(pad).consumeWindowInsets(pad).fillMaxSize(), contentAlignment=Alignment.Center) {
            val d = dashboard
            when {
                landing == AppLanding.SignIn && accountScreen != AccountScreen.Login -> AccountRequestPage(vm)
                landing == AppLanding.SignIn -> Login(vm)
                d == null -> StartupRetry(vm)
                awaitingResume -> Home(vm, d)
                grammar.active -> GrammarSessionPage(vm,player)
                sentences.active -> SentenceSession(vm,player)
                done -> Page {
                    val otherDirection = mode == Mode.Daily && summaryReady && d.locked
                    if (mode == Mode.Daily && summaryReady && !otherDirection && d.today.total > 0)
                        DailyVictory(vm,d.today)
                    else Title(if (otherDirection) t("Bu yöndeki çalışma bitti","Direction complete")
                        else t("Çalışma tamamlandı","Practice complete"))
                    Panel {
                        Eyebrow(t("Bu oturum","This session"))
                        Title(t("$score doğru · " + (count-score) + " yanlış","$score correct · " + (count-score) + " incorrect"),23)
                    }
                    if (mode == Mode.Phrase && summaryReady) {
                        phrases?.let { CourseSummary(vm,it) }
                        if (direction != Direction.Mixed) {
                            OutlinedButton(onClick={ direction = Direction.Mixed; start(Mode.Phrase) },enabled=!loading) {
                                Text(t("Karışık devam et","Continue in mixed mode"))
                            }
                        }
                        TextButton(onClick={ home(2) }) { Text(t("Kalıp istatistikleri","Phrase statistics")) }
                    }
                    if (mode == Mode.Daily) {
                        if (summaryReady) {
                            Summary(d)
                            if (otherDirection) {
                                Note(t("Diğer yönde bekleyen sorular var.","You have questions left in the other direction."))
                                Primary(t("Karışık devam et","Continue in mixed mode"), !loading) {
                                    direction = Direction.Mixed
                                    start(Mode.Daily)
                                }
                            } else FreePracticeButtons(vm,d)
                            OutlinedButton(onClick={ home(destination=2) },enabled=!loading,
                                modifier=Modifier.fillMaxWidth(),shape=Small) {
                                Text(t("İstatistikler","Statistics"))
                            }
                        }
                        else if (loading) LinearProgressIndicator(Modifier.fillMaxWidth())
                        else OutlinedButton(onClick={refresh()}) { Text(t("Özeti yenile","Reload summary")) }
                    }
                    Primary(t("Ana sayfa","Back to home"), !loading) { home() }
                }
                card != null -> Session(vm,player,card!!)
                showProfile -> ProfilePage(vm)
                tab==0 || tab==2 -> CoursePage(vm,d,tab==2,requireNotNull(pages))
                detailId != null -> WordDetailPage(vm, d, detailId, player)
                tab==1 -> requireNotNull(pages).SaveableStateProvider("library") { Words(vm,d) }
                else -> Page {
                    Title(labels[3])
                    ProfileShortcut(vm,::openProfile)
                    ReminderSettings(vm)
                    OutlinedButton(onClick={guideOpen=true},modifier=Modifier.fillMaxWidth(),shape=Small) {
                        Text(t("Nasıl çalışır?","How it works"))
                    }
                    Panel {
                        Choice(t("Dil","Language"),if(tr) "Türkçe" else "English",listOf("Türkçe","English")) { if ((it==0)!=tr) language() }
                        Row(verticalAlignment=Alignment.CenterVertically) {
                            Text(t("Koyu tema","Dark theme"),Modifier.weight(1f)); Switch(checked=dark,onCheckedChange={ theme() })
                        }
                    }
                    Panel {
                        Text(t("Sesli çalışma","Voice practice"),fontWeight=FontWeight.Bold)
                        val micControls = listOf(t("Dokunarak başlat/durdur", "Tap to start/stop"),
                            t("Basılı tutarak konuş", "Hold to talk"))
                        Choice(t("Mikrofon kontrolü", "Microphone control"), micControls[micControl.ordinal], micControls) {
                            chooseMicControl(MicControl.entries[it])
                        }
                        Note(t("Basılı tut modunda düğmeyi bırakınca cevabın yazıya çevrilir. Bu ayar elle açılan mikrofon için geçerlidir.",
                            "In Hold to talk, release the button to transcribe your answer. This setting applies to manual recording."))
                        Row(verticalAlignment=Alignment.CenterVertically) {
                            Text(t("Doğru ve yanlış cevap sesleri","Answer sounds"),Modifier.weight(1f))
                            Switch(checked=answerSounds,onCheckedChange={ toggleAnswerSounds(it) })
                        }
                        val modes = listOf(t("Kapalı","Off"), t("Standart","Standard"), t("GTCRN (YZ)","GTCRN (AI)"))
                        Choice(t("Gürültü azaltma","Noise reduction"), modes[noiseMode.ordinal], modes) {
                            chooseNoiseMode(NoiseMode.entries[it])
                        }
                        Note(when (noiseMode) {
                            NoiseMode.Off -> t("Ek gürültü filtresi kapalı.", "No additional noise filter.")
                            NoiseMode.Standard -> t("Destekleniyorsa telefonun gürültü filtresi kullanılır.",
                                "Uses your phone’s noise filter when available.")
                            NoiseMode.Gtcrn -> t("GTCRN, sesi yazıya çevirmeden önce telefonda temizler. Kısa kelimeleri kaçırırsa Standart seçeneğini dene.",
                                "GTCRN reduces noise on your phone before transcription. If it misses short words, try Standard.")
                        })
                        Note(t("İki kısa ses yükseldiğinde konuşmaya başla. Sesler alçaldığında kayıt bitmiştir.",
                            "Speak when the two notes rise. Falling notes mean recording has stopped."))
                        Note(t("Konuşma modu her kartta konuşmanı bekler. Sessizlikte bekleme süresi dolmaz. Kısa kayıtları Cloudflare yazıya çevirir. Doğru cevapta otomatik ilerler, diğer cevaplarda onayını bekler. Uygulamadan ayrıldığında dinleme durur.",
                            "Speaking mode waits for you without a silence timeout on each card. Cloudflare transcribes short clips. Correct answers advance automatically. Other answers wait for confirmation. Listening stops when you leave the app."))
                    }
                    OutlinedButton(onClick={logout()}, enabled=!loading, modifier=Modifier.fillMaxWidth()) { Text(t("Çıkış yap","Log out")) }
                    Panel { UpdateSettings(vm, updates); ReleaseNotes(vm) }
                }
            }
        }
    }
}

@Composable private fun Login(vm: Practice) = with(vm) {
    var name by remember { mutableStateOf("") }
    var pass by remember { mutableStateOf("") }
    val valid = name.isNotBlank() && pass.isNotEmpty() && !loading
    val keyboard = LocalSoftwareKeyboardController.current
    val send = { if (valid) { keyboard?.hide(); login(name,pass) } }
    Column(Modifier.fillMaxWidth().widthIn(max=520.dp).verticalScroll(rememberScrollState()).padding(22.dp),
        verticalArrangement=Arrangement.spacedBy(16.dp)) {
        Image(painterResource(R.drawable.ic_vocab),null,Modifier.size(60.dp))
        Title(t("Kaldığın yerden devam et","Pick up where you left off"),32)
        if (passwordChanged) Text(t("Şifren değişti. Yeni şifrenle giriş yap.",
            "Password changed. Sign in with your new password."),color=colors.primary)
        Note(t("Kelimelerin ve tekrar planın mevcut Vocab hesabında.","Your words and review schedule are in your Vocab account."))
        Panel {
            OutlinedTextField(value=name,onValueChange={name=it},label={ Text(t("Kullanıcı adı","Username")) },
                singleLine=true, modifier=Modifier.fillMaxWidth(),shape=Small,
                keyboardOptions=KeyboardOptions(imeAction=ImeAction.Next,autoCorrectEnabled=false))
            OutlinedTextField(value=pass,onValueChange={pass=it},label={ Text(t("Şifre","Password")) },
                singleLine=true,modifier=Modifier.fillMaxWidth(),shape=Small,visualTransformation=PasswordVisualTransformation(),
                keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Password,imeAction=ImeAction.Done),
                keyboardActions=KeyboardActions(onDone={ send() }))
            Primary(t("Giriş yap","Sign in"),valid) { send() }
            TextButton(onClick={ openAccountScreen(AccountScreen.Recover) },enabled=!loading,
                modifier=Modifier.fillMaxWidth()) { Text(t("Şifremi unuttum","Forgot password?")) }
        }
        OutlinedButton(onClick={ openAccountScreen(AccountScreen.Register) },enabled=!loading,
            modifier=Modifier.fillMaxWidth().heightIn(min=48.dp),shape=Small) {
            Text(t("Kayıt isteği oluştur","Request an account"))
        }
    }
}

@Composable internal fun Choice(title: String, selected: String, items: List<String>, choose: (Int)->Unit) {
    var expanded by remember { mutableStateOf(false) }
    Row(Modifier.fillMaxWidth().clickable { expanded=true }.heightIn(min=46.dp),verticalAlignment=Alignment.CenterVertically) {
        Text(title,Modifier.weight(1f),fontWeight=FontWeight.Medium)
        Box {
            Row(verticalAlignment=Alignment.CenterVertically) {
                Text(selected,color=colors.primary,fontSize=14.sp,fontWeight=FontWeight.SemiBold)
                Icon(Icons.Default.ArrowDropDown,null,tint=colors.primary)
            }
            DropdownMenu(expanded=expanded,onDismissRequest={expanded=false}) {
                items.forEachIndexed { index, label ->
                    DropdownMenuItem(text={Text(label)},onClick={expanded=false;choose(index)})
                }
            }
        }
    }
}

@Composable private fun Session(vm: Practice, player: Pronunciation, current: CardData) = with(vm) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val haptic = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val keyboard = LocalSoftwareKeyboardController.current
    val focus = LocalFocusManager.current
    val speech = dashboard?.speech == true
    val canRespond = result == null && !stale && pending == null && !loading
    var requested by remember { mutableStateOf<Voice?>(null) }
    var holdPermission by remember { mutableStateOf(false) }
    fun allow(choice: Voice?) {
        keyboard?.hide()
        focus.clearFocus()
        player.stop()
        if (choice == null) record() else setSpeaking(choice)
    }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        if (ok && !holdPermission) allow(requested)
        if (!ok) error = t("Mikrofon izni kapalı. Yazarak devam edebilirsin.","Microphone permission denied. You can still type.")
    }
    fun speakMode(choice: Voice?) {
        if (choice == Voice.Off || context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED)
            allow(choice)
        else {
            holdPermission = false
            requested = choice
            permission.launch(Manifest.permission.RECORD_AUDIO)
        }
    }
    fun holdToSpeak(): ((Boolean) -> Unit)? {
        if (speechBusy) return null
        if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            holdPermission = true
            permission.launch(Manifest.permission.RECORD_AUDIO)
            return null
        }
        player.stop()
        return beginMicHold()
    }
    DisposableEffect(Unit) { onDispose { player.stop(); stopAudio() } }
    val example = support
    val sentence = current.visibleSentence(hint,result != null,example)
    LaunchedEffect(audioTrigger,example) {
        if (result != null || stale || pending != null || answer.isNotBlank()) return@LaunchedEffect
        if (example != null) player.say(example.sentence)
        else if (!current.englishAnswer) player.say(current.word.en)
        delay(180)
        if (voice != Voice.Off && answer.isBlank() && card === current && !speechBusy &&
            lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) record()
    }
    LaunchedEffect(current.word.id,current.sequence,result) {
        val correct = result ?: return@LaunchedEffect
        keyboard?.hide()
        focus.clearFocus()
        haptic.performHapticFeedback(if (correct) HapticFeedbackType.TextHandleMove else HapticFeedbackType.LongPress)
        val cue = answerFeedback.take()
        launch {
            if (!lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) return@launch
            if (cue != null && withContext(Dispatchers.IO) { AnswerCue.play(cue) }) {
                delay(ANSWER_CUE_MS.toLong())
            }
            if (current.englishAnswer && lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED) &&
                editor == null && exampleDraft == null) player.say(current.word.en)
        }
        if (advance) {
            delay(1050)
            if (advance && voice == Voice.Auto && card === current && lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) next()
        }
    }
    fun listen(text: String) {
        advance = false
        stopRecording()
        scope.launch { player.say(text) }
    }
    val tint = when(result) {
        true -> Color(if(dark) 0xff14372f else 0xffdbf7e9)
        false -> Color(if(dark) 0xff41242e else 0xffffe4e5)
        else -> colors.surface
    }
    val background by animateColorAsState(tint,label="answer")
    val label = when (mode) {
        Mode.Daily -> t("Günlük","Daily")
        Mode.Phrase -> t("Kalıplar","Phrases")
        Mode.Extra -> t("Ek çalışma","Extra practice")
        Mode.Hard -> t("Zor kelimeler","Hard words")
    }
    val actions = practiceActions(
        speech = speech, phase = micPhase, loading = loading, modalOpen = editor != null || exampleDraft != null,
        stale = stale, graded = result != null, pending = pending != null,
        needsConfirmation = review != null, hasAnswer = answer.isNotBlank()
    )
    val keyPress: () -> Unit = {
        if (actions.primaryEnabled) {
            when (actions.primary) {
                PracticePrimary.Reload, PracticePrimary.Next -> next()
                PracticePrimary.Retry, PracticePrimary.Confirm, PracticePrimary.Check -> submit()
                PracticePrimary.Checking -> Unit
            }
        }
    }
    exampleDraft?.let { draft ->
        val canSuggest = draft.en.isBlank() || draft.tr.isBlank()
        AlertDialog(
            onDismissRequest = { if (!loading) exampleDraft = null },
            title = { Text(t("Örnek cümle","Example sentence")) },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(draft.en, { exampleDraft = draft.copy(en = it) }, enabled = !loading,
                        label = { Text(t("İngilizce cümle","English sentence")) })
                    OutlinedTextField(draft.tr, { exampleDraft = draft.copy(tr = it) }, enabled = !loading,
                        label = { Text(t("Türkçe çeviri","Turkish translation")) })
                    if (canSuggest) TextButton(onClick = { updateExample(true) }, enabled = !loading && !stale) {
                        Text(t("Eksikleri AI ile öner","Suggest missing fields with AI"))
                    }
                    if (loading) LinearProgressIndicator(Modifier.fillMaxWidth())
                    if (exampleError.isNotBlank()) Text(exampleError,color=colors.error)
                }
            },
            confirmButton = {
                TextButton(onClick = { updateExample(false) },enabled = !loading && !stale && draft.en.isNotBlank()) {
                    Text(t("Kaydet","Save"))
                }
            },
            dismissButton = { TextButton(onClick = { exampleDraft = null },enabled = !loading) { Text(t("Vazgeç","Cancel")) } }
        )
    }
    PracticeCardLayout(
        card = current,
        controls = {
            PracticeActionBar(vm, current, actions, onPrimary = keyPress, onMic = {
                if (micPhase == MicPhase.Listening) record() else speakMode(null)
            }, onHold = ::holdToSpeak)
        },
        content = {
            val input = remember { BringIntoViewRequester() }
            var inputFocused by remember { mutableStateOf(false) }
            val keyboardVisible = WindowInsets.ime.getBottom(LocalDensity.current) > 0
            LaunchedEffect(inputFocused, keyboardVisible) {
                if (inputFocused && keyboardVisible) input.bringIntoView()
            }
            val progress = daily
            if (mode == Mode.Daily && progress != null) DailyHeader(progress)
            else if (mode == Mode.Phrase) {
                Eyebrow(label)
                Note(t("$count cevap · $score doğru","$count answers · $score correct"))
            } else Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween) {
                Eyebrow(label)
                Note(t("$freeRemaining kaldı · $count cevap","$freeRemaining left · $count answers"))
            }
            val directions = listOf(t("Karışık","Mixed"),"EN → TR","TR → EN")
            Choice(t("Sonraki kartların yönü","Next cards"),directions[direction.ordinal],directions) {
                if (!loading && !stale && pending == null) direction = Direction.entries[it]
            }
            if (speech) Surface(shape=Small,color=colors.surface) {
                Row(Modifier.fillMaxWidth().padding(horizontal=16.dp,vertical=6.dp),
                    verticalAlignment=Alignment.CenterVertically) {
                    Column(Modifier.weight(1f).padding(end=10.dp)) {
                        Text(t("Konuşma modu","Speaking mode"),fontWeight=FontWeight.Medium)
                        Note(t("Dinle ve doğru cevapta otomatik geç","Listen and advance on correct answers"))
                        Note(t("Sesini Cloudflare yazıya çevirir.","Cloudflare transcribes your audio."))
                    }
                    val label = t("Konuşma modu","Speaking mode")
                    Switch(checked = voice == Voice.Auto,
                        onCheckedChange = { speakMode(if (it) Voice.Auto else Voice.Off) },
                        enabled = voice == Voice.Auto || (!loading && !stale && pending == null),
                        modifier = Modifier.semantics { contentDescription = label })
                }
            }
            Surface(shape=Round,color=background,modifier=Modifier.fillMaxWidth()) {
                Column(Modifier.padding(18.dp),verticalArrangement=Arrangement.spacedBy(14.dp),horizontalAlignment=Alignment.CenterHorizontally) {
                    Eyebrow(if(current.englishAnswer) t("Türkçe → İngilizce","Turkish → English") else t("İngilizce → Türkçe","English → Turkish"))
                    Text(current.prompt,modifier=Modifier.padding(vertical=12.dp),fontSize=if(current.prompt.length>22) 27.sp else 39.sp,
                        lineHeight=if(current.prompt.length>22) 34.sp else 46.sp,textAlign=TextAlign.Center,fontWeight=FontWeight.Bold)
                    if (mode == Mode.Phrase && (hint || result != null)) {
                        if (result == null) Text(current.answer,color=colors.primary)
                        if (current.word.sentence.isNotBlank()) Note(current.word.sentence)
                    } else if (result == null || mode != Mode.Daily) {
                        if (hint) picture?.let { Image(it.asImageBitmap(),t("İpucu","Hint"),Modifier.heightIn(max=160.dp).clip(Small)) }
                        if (mode == Mode.Daily && sentence.isNotBlank())
                            Example(sentence,current.word.en,!current.englishAnswer) { listen(sentence) }
                        else if (hint && current.example.isNotBlank()) Text(current.example,fontSize=16.sp)
                    }
                    OutlinedTextField(value=answer,onValueChange={edit(it)},
                        modifier=Modifier.fillMaxWidth().bringIntoViewRequester(input)
                            .onFocusChanged { inputFocused = it.isFocused },
                        singleLine=true, readOnly=!canRespond,shape=Small,keyboardOptions=KeyboardOptions(
                            autoCorrectEnabled=false,imeAction=ImeAction.Done),
                        keyboardActions=KeyboardActions(onDone={keyPress()}),
                        label={ Text(if(current.englishAnswer) t("İngilizce cevap","English answer") else t("Türkçe cevap","Turkish answer")) })
                    if (stale) Text(t("Soru değişti. Güncel soruyu yükle.","Question changed. Load the current question."))
                    else if (result != null) {
                        Text(if (result == true) t("✓ Doğru!","✓ Correct!") else t("✕ Yanlış","✕ Incorrect"),
                            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                            fontSize=21.sp,fontWeight=FontWeight.Bold)
                        Text(feedback,textAlign=TextAlign.Center)
                        if (example != null) Note(t("Bu cümlede · ","In this sentence · ") + example.meanings)
                        notices?.let { AnswerNotes(it) }
                        if(result==false && mode != Mode.Daily && current.word.mnemonic.isNotBlank()) Note(current.word.mnemonic)
                    } else if (review == ReviewReason.Spelling) {
                        Text(t("Yazım hatası olabilir. Henüz kaydedilmedi. Düzelt veya cevabını onayla.",
                            "Possible typo. Nothing saved yet. Edit or confirm your answer."),color=colors.primary)
                    } else if (review == ReviewReason.Speech) Text(t("Eşleşmedi. Kaydedilmedi. Düzeltebilir veya tekrar söyleyebilirsin.",
                        "No match. Nothing saved. Edit or speak again."),color=colors.primary)
                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceEvenly) {
                        if(!current.englishAnswer || result != null) TextButton(onClick={
                            listen(current.word.en)
                        },enabled=!loading) { Text(t("Dinle","Listen")) }
                        if(canRespond && !hint && (mode == Mode.Phrase || current.word.sentence.isNotBlank() || current.word.image))
                            TextButton(onClick={showHint()}) { Text(t("İpucu göster","Show hint")) }
                    }
                }
            }
            if (mode == Mode.Daily) {
                if (current.supportsContext && example == null && (canRespond || preparingSentence))
                    SentenceOffer {
                        player.stop()
                        keyboard?.hide()
                        focus.clearFocus()
                        requestSentence()
                    }
            }
            if (canEditCard && !stale && pending == null) {
                OutlinedButton(onClick = {
                    player.stop()
                    keyboard?.hide()
                    focus.clearFocus()
                    openWord(current.word)
                }, enabled = !loading && !savingMemory, modifier = Modifier.fillMaxWidth()) {
                    Icon(Icons.Default.Edit,null,Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text(t("Kelimeyi düzenle","Edit word"))
                }
            } else if (mode == Mode.Daily && current.canEditExample && !stale && pending == null) {
                OutlinedButton(onClick = {
                    player.stop()
                    keyboard?.hide()
                    focus.clearFocus()
                    openExample()
                }, enabled = !loading, modifier = Modifier.fillMaxWidth()) {
                    Text(if (current.word.sentence.isBlank()) t("Örnek cümle ekle","Add example sentence")
                        else t("Örnek cümleyi düzenle","Edit example sentence"))
                }
                if (result == null) Note(t("Cevaplamadan önce cümleyi görmek veya kaydetmek ipucu sayılır.",
                    "Viewing or saving an example before answering counts as a hint."))
            }
            if (mode == Mode.Daily) {
                if (result == false) MemoryPanel()
                if (result != null && (sentence.isNotBlank() || picture != null)) Panel {
                    picture?.let {
                        Image(it.asImageBitmap(),current.word.en,
                            Modifier.fillMaxWidth().heightIn(max=180.dp).clip(Small))
                    }
                    if (sentence.isNotBlank()) Example(sentence,current.word.en,true) { listen(sentence) }
                }
            }
        }
    )
}
