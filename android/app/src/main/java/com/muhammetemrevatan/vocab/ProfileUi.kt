package com.muhammetemrevatan.vocab

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.*
import androidx.compose.ui.unit.dp

@Composable internal fun ProfileIcon(vm: Practice, size: Int, description: String? = null) {
    val icon = Modifier.size(size.dp).clip(CircleShape)
    val account = vm.profile
    if (account == null) Icon(Icons.Default.Person,description,icon)
    else Image(painterResource(account.avatar.image),description,icon)
}

@Composable internal fun ProfileShortcut(vm: Practice, open: () -> Unit) = with(vm) {
    Surface(shape=Small, onClick=open, enabled=!loading, modifier=Modifier.fillMaxWidth()) {
        Row(Modifier.padding(16.dp),horizontalArrangement=Arrangement.spacedBy(14.dp),
            verticalAlignment=Alignment.CenterVertically) {
            ProfileIcon(vm,48)
            Column(Modifier.weight(1f)) {
                Text(t("Profilim","My profile"),fontWeight=FontWeight.Bold)
                profile?.let { Note(it.username) }
            }
            Icon(Icons.Default.KeyboardArrowRight,null)
        }
    }
}

@Composable internal fun ProfilePage(vm: Practice) = with(vm) {
    Page {
        Title(t("Profilim","My profile"))
        if (fetchingProfile) LinearProgressIndicator(Modifier.fillMaxWidth())
        if (profileFailure) {
            Panel {
                Note(t("Profil yenilenemedi.","Could not refresh your profile."))
                OutlinedButton(onClick={ refreshProfile() },enabled=!loading) { Text(t("Yeniden dene","Try again")) }
            }
        }
        val account = profile ?: return@Page
        Panel {
            Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(16.dp)) {
                ProfileIcon(vm,62)
                Column(Modifier.weight(1f)) {
                    Note(t("Kullanıcı adı","Username"))
                    Text(account.username,fontWeight=FontWeight.Bold)
                    if (account.email.isNotBlank()) Note(account.email)
                }
            }
            Note(t("Kullanıcı adı değiştirilemez.","Your username cannot be changed."))
        }
        AvatarPicker(vm,account)
        PasswordPanel(vm,account.id)
    }
}

@Composable private fun AvatarPicker(vm: Practice, account: Profile) = with(vm) {
    var choice by remember(account.id,account.avatar) { mutableStateOf(account.avatar) }
    val ready = !loading && !fetchingProfile && !profileFailure
    Panel {
        AvatarChoices(vm,Avatar.entries,choice,ready) {
            choice = it
            profileNotice = ""
            error = ""
        }
        if (choice != account.avatar) {
            Primary(t("Avatarı kaydet","Save avatar"),ready) { saveAvatar(choice) }
        } else if (profileNotice.isNotEmpty()) Text(profileNotice,color=MaterialTheme.colorScheme.primary)
    }
}

@Composable internal fun AvatarChoices(vm: Practice, available: List<Avatar>, choice: Avatar,
                                       ready: Boolean, onChoice: (Avatar) -> Unit) = with(vm) {
        val colors = MaterialTheme.colorScheme
        Text(t("Avatarını seç","Choose your avatar"),fontWeight=FontWeight.Bold)
        Column(Modifier.selectableGroup(),verticalArrangement=Arrangement.spacedBy(6.dp)) {
            available.chunked(5).forEach { avatars ->
                Row(Modifier.fillMaxWidth()) {
                    for (avatar in avatars) {
                        val selected = choice == avatar
                        Box(Modifier.weight(1f).heightIn(min=48.dp).clip(Small)
                            .selectable(selected,enabled=ready,role=Role.RadioButton) {
                                onChoice(avatar)
                            }.padding(3.dp),contentAlignment=Alignment.Center) {
                            val frame = if (selected) Modifier.border(2.dp,colors.primary,CircleShape) else Modifier
                            Image(painterResource(avatar.image),t(avatar.turkish,avatar.english),
                                frame.sizeIn(maxWidth=60.dp).aspectRatio(1f).padding(4.dp).clip(CircleShape))
                            if (selected) Icon(Icons.Default.Check,null,Modifier.align(Alignment.BottomEnd)
                                .size(18.dp).background(colors.primary,CircleShape).padding(2.dp),tint=colors.onPrimary)
                        }
                    }
                }
            }
        }
        Note(t(choice.turkish,choice.english))
}

@Composable private fun PasswordPanel(vm: Practice, accountId: String) = with(vm) {
    var changing by remember(accountId) { mutableStateOf(false) }
    val title = t("Şifre değiştir","Change password")
    if (!changing) {
        OutlinedButton(onClick={ changing=true; error="" }, enabled=!loading && !fetchingProfile,
            modifier=Modifier.fillMaxWidth().heightIn(min=50.dp),shape=Small) {
            Icon(Icons.Default.Lock,null,Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text(title)
        }
        return@with
    }
    // Keep credentials only while this form is open.
    var current by remember { mutableStateOf("") }
    var next by remember { mutableStateOf("") }
    var repeat by remember { mutableStateOf("") }
    val issue = passwordIssue(current,next,repeat)
    Panel {
        Text(title,fontWeight=FontWeight.Bold)
        Note(t("Şifren değiştiğinde tüm cihazlarda oturumun kapanır.",
            "Changing your password signs you out on all devices."))
        PasswordField(t("Mevcut şifre","Current password"),current,!loading) { current=it; error="" }
        PasswordField(t("Yeni şifre","New password"),next,!loading) { next=it }
        Note(t("En az 12 karakter ve en fazla 72 UTF-8 baytı.","At least 12 characters and at most 72 UTF-8 bytes."))
        PasswordField(t("Yeni şifreyi doğrula","Confirm new password"),repeat,!loading,ImeAction.Done) { repeat=it }
        val message = when {
            issue == PasswordIssue.Current && current.isNotEmpty() -> t("Mevcut şifren çok uzun.","Current password is too long.")
            issue == PasswordIssue.Length && next.isNotEmpty() -> t("Yeni şifrenin uzunluğunu kontrol et.","Check the new password length.")
            issue == PasswordIssue.Same -> t("Farklı bir şifre seç.","Choose a different password.")
            issue == PasswordIssue.Mismatch && repeat.isNotEmpty() -> t("Şifreler eşleşmiyor.","Passwords do not match.")
            else -> null
        }
        if (message != null) Text(message,color=MaterialTheme.colorScheme.error)
        Primary(title,issue == null && !loading && !fetchingProfile) { changePassword(current,next,repeat) }
        TextButton(onClick={ changing=false; error="" },enabled=!loading,modifier=Modifier.fillMaxWidth()) {
            Text(t("Vazgeç","Cancel"))
        }
    }
}

@Composable internal fun PasswordField(label: String, value: String, enabled: Boolean,
                                      action: ImeAction = ImeAction.Next, update: (String) -> Unit) {
    OutlinedTextField(value=value,onValueChange=update,enabled=enabled,label={ Text(label) },
        modifier=Modifier.fillMaxWidth(),singleLine=true,shape=Small,
        keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Password,imeAction=action),
        visualTransformation=PasswordVisualTransformation())
}
