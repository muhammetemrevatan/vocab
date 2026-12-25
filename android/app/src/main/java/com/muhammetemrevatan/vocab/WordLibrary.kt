package com.muhammetemrevatan.vocab

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.selection.toggleable
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.*
import java.util.Locale

@Composable internal fun Words(vm: Practice,d: Dashboard) = with(vm) {
    var query by rememberSaveable { mutableStateOf("") }
    var filters by rememberSaveable(stateSaver=listSaver<Set<WordFilter>,String>(
        save={ filters -> filters.map { it.name } },
        restore={ names -> WordFilter.entries.filter { it.name in names }.toSet() }
    )) { mutableStateOf(emptySet()) }
    var filtering by remember { mutableStateOf(false) }
    var confirmation by remember(d.words) { mutableStateOf<Pair<Word,LibraryAction>?>(null) }
    var sort by rememberSaveable { mutableStateOf(WordSort.Alphabetical) }
    var anchor by rememberSaveable(stateSaver = listSaver<LibraryScrollAnchor?, Any>(
        save = { it?.let { value -> listOf(value.wordId.orEmpty(), value.index, value.offset) }.orEmpty() },
        restore = { data -> if (data.size == 3) LibraryScrollAnchor(
            (data[0] as String).ifEmpty { null }, data[1] as Int, data[2] as Int
        ) else null }
    )) { mutableStateOf(null) }
    val ordered = remember(d.words, sort) { d.words.libraryOrder(sort) }
    val list = remember(ordered, d.hardThreshold, query, filters) { d.matchingWords(query, filters, ordered) }
    val state = rememberLazyListState()

    LaunchedEffect(state) {
        val saved = anchor ?: return@LaunchedEffect
        val (index, offset) = saved.restore(list)
        if (state.firstVisibleItemIndex != index || state.firstVisibleItemScrollOffset != offset) {
            state.scrollToItem(index, offset)
        }
        anchor = null
    }
    fun openDetails(id: String) {
        val index = state.firstVisibleItemIndex
        val visibleWord = list.getOrNull(index - 1)
        anchor = LibraryScrollAnchor(visibleWord?.id, index, state.firstVisibleItemScrollOffset)
        showWordDetail(id)
        if (detailWordId != id) anchor = null
    }

    var previousSize by remember { mutableIntStateOf(d.words.size) }
    fun filter(next: Set<WordFilter>) {
        filters = next
        state.requestScrollToItem(0)
    }
    LaunchedEffect(d.words.size) {
        if (d.words.size > previousSize) {
            query = ""
            filters = emptySet()
            state.scrollToItem(0)
        }
        previousSize = d.words.size
    }
    confirmation?.let { (word,action) ->
        LibraryConfirmation(vm,word,action) { confirmation = null }
    }
    if (filtering) {
        AlertDialog(onDismissRequest={ filtering=false },
            title={ Text(t("Kelime filtreleri","Word filters")) },
            text={
                Column(Modifier.verticalScroll(rememberScrollState())) {
                    WordFilter.entries.forEach { item ->
                        val enabled = item != WordFilter.Hard || d.hardThreshold != null
                        Row(Modifier.fillMaxWidth().toggleable(value=item in filters, enabled=enabled,
                            role=Role.Checkbox, onValueChange={ filter(filters.toggleFilter(item)) })
                            .heightIn(min=48.dp),verticalAlignment=Alignment.CenterVertically) {
                            Checkbox(checked=item in filters,onCheckedChange=null,enabled=enabled)
                            Spacer(Modifier.width(12.dp))
                            Text(t(item.tr,item.en))
                        }
                    }
                }
            },
            confirmButton={ TextButton(onClick={ filtering=false }) {
                Text(t("Göster","Show")+" (${list.size})")
            } },
            dismissButton={ TextButton(onClick={ filter(emptySet()) },enabled=filters.isNotEmpty()) {
                Text(t("Filtreleri temizle","Clear filters"))
            } })
    }
    val colors = MaterialTheme.colorScheme
    Column(Modifier.fillMaxSize().padding(horizontal=20.dp),verticalArrangement=Arrangement.spacedBy(10.dp)) {
        Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) { Title(t("Kelimelerim","My words"),26) }
            Button(onClick={ addWord() },enabled=!d.locked && !loading,shape=Small,
                contentPadding=PaddingValues(12.dp,8.dp)) {
                Icon(if (d.locked) Icons.Default.Lock else Icons.Default.Add,null,Modifier.size(18.dp))
                Spacer(Modifier.width(5.dp))
                Text(t("Ekle","Add"))
            }
        }
        OutlinedTextField(value=query,onValueChange={query=it;state.requestScrollToItem(0)},modifier=Modifier.fillMaxWidth(),singleLine=true,shape=Small,
            placeholder={Text(t("Kelime veya anlam ara","Search words or meanings"))},leadingIcon={Icon(Icons.Default.Search,null)},
            trailingIcon=if (query.isEmpty()) null else ({
                IconButton(onClick={ query="";state.requestScrollToItem(0) }) { Icon(Icons.Default.Close,t("Aramayı temizle","Clear search")) }
            }))
        Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
            FilterChip(selected=filters.isNotEmpty(),onClick={ filtering=true },label={
                Text(t("Filtreler","Filters") + if (filters.isEmpty()) "" else " · ${filters.size}")
            }, trailingIcon={ Icon(Icons.Default.ArrowDropDown,null) })
            if (filters.isNotEmpty()) IconButton(onClick={ filter(emptySet()) }) {
                Icon(Icons.Default.Close,t("Filtreleri temizle","Clear filters"))
            }
            Spacer(Modifier.weight(1f))
            Note(list.size.toString()+t(" kelime"," words"))
        }
        Choice(t("Sıralama", "Sort by"), t(sort.tr, sort.en), WordSort.entries.map { t(it.tr, it.en) }) { index ->
            val selected = WordSort.entries[index]
            if (sort != selected) {
                sort = selected
                state.requestScrollToItem(0)
            }
        }
        LazyColumn(state=state,verticalArrangement=Arrangement.spacedBy(9.dp),contentPadding=PaddingValues(bottom=14.dp)) {
            item {
                Column(verticalArrangement=Arrangement.spacedBy(4.dp)) {
                    if (filters.isNotEmpty()) Note(filters.joinToString(" · ") { t(it.tr,it.en) })
                    if (list.isEmpty()) Note(t("Kelime bulunamadı.","No words found."))
                    if (d.locked) Note(t("Ekleme ve düzenleme için günlük çalışmayı iki yönde tamamla.",
                        "Finish today’s practice in both directions to add or edit words."))
                }
            }
            items(list,key={it.id}) { word ->
                Panel {
                    Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(word.en, fontSize=20.sp, fontWeight=FontWeight.Bold,
                                modifier=Modifier.clickable(onClickLabel=t("Kelime detayını aç","Open word details"),
                                    role=Role.Button) { openDetails(word.id) })
                            if (word.learned) Note(t("Öğrenildi","Learned"))
                        }
                        val mark = if (word.learned) t("Öğrenildi işaretini kaldır","Unmark learned")
                            else t("Öğrenildi işaretle","Mark as learned")
                        IconButton(onClick={ confirmation=word to LibraryAction.ToggleLearned },enabled=!loading,
                            modifier=Modifier.semantics { contentDescription = "$mark · ${word.en}" }) {
                            if (word.learned) Icon(Icons.Default.Star,null,tint=if (dark) Color(0xffffcc66) else Color(0xff996100))
                            else Text("☆",fontSize=26.sp)
                        }
                        IconButton(onClick={ confirmation=word to LibraryAction.Delete },enabled=!loading) {
                            Icon(Icons.Default.Delete,t("Sil · ","Delete · ")+word.en,tint=colors.onSurfaceVariant)
                        }
                    }
                    Text(word.tr)
                    Column(verticalArrangement=Arrangement.spacedBy(4.dp)) {
                        val difficulty = String.format(Locale.ROOT,"%.1f",word.difficulty)
                        Note(t("Zorluk $difficulty  ·  İpucu ${word.hints}","Difficulty $difficulty  ·  Hints ${word.hints}"))
                        if (word.asked > 0) Note(t("Doğru ","Correct ")+word.correct+"/"+word.asked+
                            t("  ·  Son soru ","  ·  Last asked ")+word.lastAsked)
                        else Note(t("Henüz çalışılmadı","Not studied yet"))
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement=Arrangement.spacedBy(8.dp),
                        verticalAlignment=Alignment.CenterVertically) {
                        FilledTonalButton(onClick={ openDetails(word.id) },modifier=Modifier.weight(1.6f),
                            shape=Small,contentPadding=PaddingValues(6.dp,10.dp)) {
                            Text(t("Detaylar","Details"),textAlign=TextAlign.Center)
                        }
                        OutlinedButton(onClick={ openWord(word) },enabled=!d.locked && !loading,
                            modifier=Modifier.weight(1f),shape=Small,contentPadding=PaddingValues(6.dp,10.dp),
                            colors=ButtonDefaults.outlinedButtonColors(disabledContentColor=colors.onSurfaceVariant)) {
                            Icon(if (d.locked) Icons.Default.Lock else Icons.Default.Edit,null,Modifier.size(16.dp))
                            Spacer(Modifier.width(5.dp))
                            Text(t("Düzenle","Edit"))
                        }
                    }
                }
            }
        }
    }
}

@Composable internal fun LibraryConfirmation(vm: Practice,word: Word,action: LibraryAction,close: () -> Unit) = with(vm) {
    val deleting = action == LibraryAction.Delete
    val label = when {
        deleting -> t("Sil","Delete")
        word.learned -> t("İşareti kaldır","Unmark")
        else -> t("Öğrenildi işaretle","Mark as learned")
    }
    val message = when {
        deleting -> t("Bu kelime listenden silinecek. Günlük çalışma geçmişin korunacak. Bu işlemi geri alamazsın.",
            "This removes the word from your list and keeps your daily practice history. You can’t undo this.")
        word.learned -> t("Öğrenildi işareti kalkacak. İki yönün tekrar tarihi bugüne alınacak.",
            "This removes the learned mark and sets both review dates to today.")
        else -> t("İki yönün sonraki tekrarı 14 gün sonrasına alınacak. Bugünkü bekleyen tekrarlar kaldırılacak.",
            "Both directions will be due in 14 days. Pending repeats for today will be cleared.")
    }
    AlertDialog(onDismissRequest=close,title={ Text(word.en) },text={ Text(message) },
        confirmButton={
            TextButton(onClick={ close(); changeLibraryWord(word,action) },enabled=!loading) {
                Text(label,color=if (deleting) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
            }
        },
        dismissButton={ TextButton(onClick=close) { Text(t("Vazgeç","Cancel")) } })
}
