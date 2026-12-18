package com.muhammetemrevatan.vocab

import android.app.DatePickerDialog
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.*
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

@Composable internal fun AccountRequestPage(vm: Practice) = with(vm) {
    val keyboard = LocalSoftwareKeyboardController.current
    fun back() {
        keyboard?.hide()
        openAccountScreen(AccountScreen.Login)
    }
    BackHandler { if (!loading) back() }
    key(accountScreen) {
        Page {
            TextButton(onClick=::back,enabled=!loading) {
                Text(t("← Giriş ekranına dön","← Back to sign in"))
            }
            when (accountScreen) {
                AccountScreen.Register -> RegistrationPage(vm)
                AccountScreen.Recover -> RecoveryPage(vm)
                AccountScreen.Registered, AccountScreen.RecoverySent -> Panel {
                    Title(t("İstek gönderildi","Request sent"),24)
                    if (accountScreen == AccountScreen.Registered) {
                        Text(t("Yönetici onayından sonra giriş yapabilirsin. Mevcut bir hesabın varsa bilgileri değişmedi.",
                            "You can sign in after admin approval. If you already have an account, its details are unchanged."))
                    } else {
                        Text(t("Şifren henüz değişmedi. Talebini takip etmek için yöneticinle iletişime geç.",
                            "Your password is unchanged. Contact your administrator to follow up on the request."))
                    }
                    Primary(t("Giriş ekranına dön","Back to sign in"),!loading,::back)
                }
                AccountScreen.Login -> Unit
            }
        }
    }
}

@Composable private fun UsernameInput(vm: Practice, name: String, update: (String) -> Unit) = with(vm) {
    OutlinedTextField(value=name,onValueChange={ if (it.length<=32) update(it) },enabled=!loading,
        modifier=Modifier.fillMaxWidth(),shape=Small,singleLine=true,
        isError=name.isNotEmpty() && !validAccountName(name),
        label={ Text(t("Kullanıcı adı","Username")) },
        keyboardOptions=KeyboardOptions(capitalization=KeyboardCapitalization.None,autoCorrectEnabled=false,
            keyboardType=KeyboardType.Ascii,imeAction=ImeAction.Next))
    Note(t("3–32 karakter kullan. İngilizce harfle başla, ardından İngilizce harf, rakam veya alt çizgi kullanabilirsin.",
        "Use 3–32 characters. Start with an English letter, then use English letters, numbers or underscores."))
}

@Composable private fun RegistrationPage(vm: Practice) = with(vm) {
    var options by remember { mutableStateOf<RegistrationOptions?>(null) }
    var failed by remember { mutableStateOf(false) }
    var retry by remember { mutableIntStateOf(0) }
    LaunchedEffect(retry) {
        failed = false
        try {
            options = withContext(Dispatchers.IO) { Api.publicAccounts().options() }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            failed = true
        }
    }
    Title(t("Kayıt isteği","Request an account"),26)
    Note(t("E-posta gerekmez. Yönetici onayından sonra giriş yapabilirsin. Kullanıcı adın sonradan değiştirilemez.",
        "No email required. You can sign in after admin approval. Your username cannot be changed later."))
    val config = options
    if (config != null) RegistrationForm(vm,config)
    else if (failed) {
        Note(t("Kayıt seçenekleri yüklenemedi.","Could not load registration options."))
        Primary(t("Yeniden dene","Try again")) { retry++ }
    } else LinearProgressIndicator(Modifier.fillMaxWidth())
}

@Composable private fun RegistrationForm(vm: Practice, options: RegistrationOptions) = with(vm) {
    val keyboard = LocalSoftwareKeyboardController.current
    var name by remember { mutableStateOf("") }
    // Never put passwords into saved instance state or navigation arguments.
    var password by remember { mutableStateOf("") }
    var repeat by remember { mutableStateOf("") }
    var avatar by remember { mutableStateOf(options.avatars.first()) }
    var starter by remember { mutableStateOf(false) }
    val minimum = options.minimum
    val valid = validAccountName(name) && validNewPassword(password,minimum) && password == repeat
    Panel {
        UsernameInput(vm,name) { name=it }
        PasswordField(t("Şifre","Password"),password,!loading) { password=it }
        Note(t("En az $minimum karakter, en fazla 72 UTF-8 baytı.",
            "At least $minimum characters, up to 72 UTF-8 bytes."))
        if (password.toByteArray().size > 72)
            Text(t("Daha kısa bir şifre seç.","Choose a shorter password."),color=MaterialTheme.colorScheme.error)
        PasswordField(t("Şifreyi doğrula","Confirm password"),repeat,!loading,ImeAction.Done) { repeat=it }
        if (repeat.isNotEmpty() && password != repeat)
            Text(t("Şifreler eşleşmiyor.","Passwords do not match."),color=MaterialTheme.colorScheme.error)
    }
    Panel {
        AvatarChoices(vm,options.avatars,avatar,!loading) { avatar=it }
        if (options.starterCount > 0) {
            HorizontalDivider()
            val count = options.starterCount
            Row(Modifier.fillMaxWidth().toggleable(value=starter,enabled=!loading,role=Role.Checkbox,
                onValueChange={ starter=it }).heightIn(min=48.dp),verticalAlignment=Alignment.CenterVertically) {
                Checkbox(checked=starter,onCheckedChange=null,enabled=!loading)
                Spacer(Modifier.width(12.dp))
                Text(t("$count kelimelik başlangıç paketini ekle","Add the $count-word starter pack"),
                    fontWeight=FontWeight.Medium)
            }
            Note(t("Sadece kelime ve anlamları eklenir. İlerlemen sıfırdan başlar.",
                "Only words and meanings are copied. Your progress starts from zero."))
        }
    }
    Primary(t("Kayıt isteği gönder","Request an account"),valid && !loading) {
        keyboard?.hide()
        val user = name
        val pass = password
        val selected = avatar
        val includeWords = starter
        sendAccountRequest(AccountScreen.Register) { it.register(options,user,pass,selected,includeWords) }
    }
}

@Composable private fun RecoveryPage(vm: Practice) = with(vm) {
    val keyboard = LocalSoftwareKeyboardController.current
    val context = LocalContext.current
    var name by remember { mutableStateOf("") }
    var count by remember { mutableStateOf("") }
    var day by remember { mutableStateOf<LocalDate?>(null) }
    var picking by remember { mutableStateOf(false) }
    if (picking) DisposableEffect(context) {
        val initial = day ?: LocalDate.now()
        val picker = DatePickerDialog(context,{ _,year,month,date ->
            day = LocalDate.of(year,month+1,date)
        },initial.year,initial.monthValue-1,initial.dayOfMonth)
        picker.datePicker.maxDate = System.currentTimeMillis()
        picker.setOnDismissListener { picking=false }
        picker.show()
        onDispose { picker.setOnDismissListener(null); picker.dismiss() }
    }
    Title(t("Şifremi unuttum","Forgot password?"),26)
    Note(t("Yönetici bilgilerini inceleyecek. Bu forma şifre yazma.",
        "Your administrator will review your details. Do not enter a password here."))
    Panel {
        UsernameInput(vm,name) { name=it }
        HorizontalDivider()
        Text(t("Çalışma bilgileri","Study details"),fontWeight=FontWeight.Bold)
        Note(t("Hatırlamıyorsan iki alanı da boş bırakabilirsin.",
            "Leave either or both fields blank if you are unsure."))
        Text(t("Yaklaşık kaç farklı kelime çalıştın?","About how many different words have you studied?"))
        OutlinedTextField(value=count,onValueChange={ count=it },enabled=!loading,
            modifier=Modifier.fillMaxWidth(),singleLine=true,shape=Small,
            label={ Text(t("Kelime sayısı","Word count")) },isError=!validStudyCount(count),
            keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Number,imeAction=ImeAction.Done))
        if (!validStudyCount(count))
            Text(t("0 ile 10.000.000 arasında tam sayı gir.","Enter a whole number from 0 to 10,000,000."),
                color=MaterialTheme.colorScheme.error)
        Text(t("En son hangi gün kelime çalıştın?","When did you last practise words?"))
        val locale = if (tr) Locale.forLanguageTag("tr") else Locale.ENGLISH
        Row(verticalAlignment=Alignment.CenterVertically) {
            OutlinedButton(onClick={ keyboard?.hide(); picking=true },enabled=!loading,shape=Small,
                modifier=Modifier.weight(1f)) {
                Text(day?.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(locale))
                    ?: t("Tarih seç","Choose date"))
            }
            if (day != null) TextButton(onClick={ day=null },enabled=!loading) { Text(t("Temizle","Clear")) }
        }
    }
    Primary(t("Talebi gönder","Send request"),validAccountName(name) && validStudyCount(count) && !loading) {
        keyboard?.hide()
        val user = name
        val studied = count
        val lastDay = day
        sendAccountRequest(AccountScreen.Recover) { it.recover(user,studied,lastDay) }
    }
}
