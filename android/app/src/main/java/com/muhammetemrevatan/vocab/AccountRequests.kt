package com.muhammetemrevatan.vocab

import org.json.JSONObject
import java.time.LocalDate

internal enum class AccountScreen { Login, Register, Recover, Registered, RecoverySent }

internal class RegistrationOptions(data: JSONObject) {
    val minimum = data.getInt("minimumPasswordLength").coerceAtLeast(12)
    val starterCount = data.getInt("starterCount")
    val avatars: List<Avatar>

    init {
        val ids = data.getJSONArray("avatars")
        avatars = (0 until ids.length()).mapNotNull { i ->
            Avatar.entries.find { it.id == ids.optString(i) }
        }.distinct()
        require(avatars.isNotEmpty() && starterCount >= 0 && minimum <= 72)
    }
}

internal fun validAccountName(name: String) =
    Regex("[A-Za-z][A-Za-z0-9_]{2,31}").matches(name.trim())

internal fun validNewPassword(value: String, minimum: Int) =
    value.codePointCount(0,value.length) >= minimum && value.toByteArray().size <= 72

internal fun validStudyCount(value: String) = value.isEmpty() ||
    (value.all { it in '0'..'9' } && value.toIntOrNull() in 0..10_000_000)

// Only the public API is used here. Neither form creates an authenticated session.
internal class AccountRequests(private val send: (String, JSONObject?) -> JSONObject) {
    fun options() = RegistrationOptions(send("accounts/options",null))

    fun register(options: RegistrationOptions, username: String, password: String,
                 avatar: Avatar, starter: Boolean) {
        require(validAccountName(username) && validNewPassword(password,options.minimum))
        require(avatar in options.avatars && (!starter || options.starterCount > 0))
        submit("accounts/register",avatar.body().put("username",username.trim())
            .put("password",password).put("starterWords",starter))
    }

    fun recover(username: String, count: String, date: LocalDate?) {
        require(validAccountName(username) && validStudyCount(count))
        val body = JSONObject().put("username",username.trim())
        if (count.isNotEmpty()) body.put("studiedCount",count.toInt())
        if (date != null) body.put("lastStudyDay",date.toString())
        submit("accounts/password-recovery",body)
    }

    private fun submit(path: String, body: JSONObject) {
        if (send(path,body).optString("message").isBlank()) throw HttpFailure(502)
    }
}
