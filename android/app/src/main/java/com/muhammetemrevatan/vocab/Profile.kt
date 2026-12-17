package com.muhammetemrevatan.vocab

import org.json.JSONObject

enum class Avatar(val image: Int, val turkish: String, val english: String) {
    Fox(R.drawable.avatar_fox,"Tilki","Fox"),
    Cat(R.drawable.avatar_cat,"Kedi","Cat"),
    Panda(R.drawable.avatar_panda,"Panda","Panda"),
    Rabbit(R.drawable.avatar_rabbit,"Tavşan","Rabbit"),
    Bear(R.drawable.avatar_bear,"Ayı","Bear"),
    Frog(R.drawable.avatar_frog,"Kurbağa","Frog"),
    Owl(R.drawable.avatar_owl,"Baykuş","Owl"),
    Penguin(R.drawable.avatar_penguin,"Penguen","Penguin"),
    Lion(R.drawable.avatar_lion,"Aslan","Lion"),
    Koala(R.drawable.avatar_koala,"Koala","Koala");

    val id get() = name.lowercase()
    fun body() = JSONObject().put("avatarId",id)
}

class Profile(data: JSONObject) {
    val id = data.getString("id")
    val username = data.getString("username")
    val email = if (data.optString("role") == "admin") data.optString("email") else ""
    val avatar = Avatar.entries.find { it.id == data.optString("avatarId") } ?: Avatar.Fox
}

enum class PasswordIssue { Current, Length, Same, Mismatch }

fun passwordIssue(current: String, next: String, repeat: String): PasswordIssue? = when {
    current.isEmpty() || current.toByteArray().size > 72 -> PasswordIssue.Current
    next.codePointCount(0, next.length) < 12 || next.toByteArray().size > 72 -> PasswordIssue.Length
    current == next -> PasswordIssue.Same
    next != repeat -> PasswordIssue.Mismatch
    else -> null
}

fun passwordBody(current: String, next: String) =
    JSONObject().put("currentPassword",current).put("newPassword",next)
