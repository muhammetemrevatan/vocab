package com.muhammetemrevatan.vocab

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.time.LocalDate

class AccountRequestsTest {
    private fun config(count: Int = 2978) = JSONObject("""{
        "avatars":["owl","future","fox"], "starterCount":$count, "minimumPasswordLength":14
    }""")

    @Test fun registrationUsesOnlyServerOptionsAndAllowedFields() {
        val calls = mutableListOf<String>()
        val password = " sample password "
        val account = AccountRequests { path, body ->
            calls.add(path)
            if (path == "accounts/options") {
                assertNull(body)
                config()
            } else {
                checkNotNull(body)
                assertEquals(4,body.length())
                assertEquals("Ada_1",body.getString("username"))
                assertEquals(password,body.getString("password"))
                assertEquals("owl",body.getString("avatarId"))
                assertTrue(body.getBoolean("starterWords"))
                JSONObject().put("message","ok")
            }
        }
        val options = account.options()
        assertEquals(listOf(Avatar.Owl,Avatar.Fox),options.avatars)
        assertEquals(2978,options.starterCount)
        account.register(options," Ada_1 ",password,Avatar.Owl,true)
        assertEquals(listOf("accounts/options","accounts/register"),calls)
    }

    @Test fun unavailablePackUnknownAvatarAndInvalidCredentialsAreNotSent() {
        val options = RegistrationOptions(config(0))
        val account = AccountRequests { _,_ -> error("Unexpected network request") }
        val pass = "x".repeat(14)
        for (name in listOf("aa","a".repeat(33),"0Ada","name@example.org","şule","ad a")) {
            assertThrows(IllegalArgumentException::class.java) {
                account.register(options,name,pass,Avatar.Fox,false)
            }
        }
        assertThrows(IllegalArgumentException::class.java) {
            account.register(options,"Ada",pass,Avatar.Owl,true)
        }
        assertThrows(IllegalArgumentException::class.java) {
            account.register(options,"Ada",pass,Avatar.Panda,false)
        }
        assertThrows(IllegalArgumentException::class.java) {
            account.register(options,"Ada","x".repeat(13),Avatar.Owl,false)
        }
        assertFalse(validNewPassword("ö".repeat(37),14))
        assertTrue(validNewPassword("ö".repeat(36),14))
        assertFalse(validNewPassword("😀".repeat(7),14))
        assertThrows(IllegalArgumentException::class.java) {
            RegistrationOptions(config().put("avatars",org.json.JSONArray().put("unknown")))
        }
    }

    @Test fun recoveryOmitsUnknownDetailsAndPreservesExplicitZero() {
        val sent = mutableListOf<JSONObject>()
        val account = AccountRequests { path, body ->
            assertEquals("accounts/password-recovery",path)
            sent.add(checkNotNull(body))
            JSONObject().put("message","ok")
        }
        account.recover(" learner ", "",null)
        account.recover("learner","0",LocalDate.of(2024,2,29))
        account.recover("learner","10000000",null)
        assertEquals(1,sent[0].length())
        assertEquals("learner",sent[0].getString("username"))
        assertEquals(3,sent[1].length())
        assertEquals(0,sent[1].getInt("studiedCount"))
        assertEquals("2024-02-29",sent[1].getString("lastStudyDay"))
        assertEquals(10000000,sent[2].getInt("studiedCount"))
        assertFalse(sent[2].has("lastStudyDay"))
        assertTrue(sent.none { it.has("password") })
    }

    @Test fun recoveryRejectsInvalidValuesBeforeSubmission() {
        val account = AccountRequests { _,_ -> error("Unexpected network request") }
        for (count in listOf("-1","1.2","10000001","99999999999999","text")) {
            assertThrows(IllegalArgumentException::class.java) { account.recover("learner",count,null) }
        }
        assertThrows(IllegalArgumentException::class.java) { account.recover("ab","",null) }
    }

    @Test fun invalidResponsesAndRateLimitsDoNotSignalSuccessOrRetry() {
        val malformed = AccountRequests { _,_ -> JSONObject() }
        assertThrows(HttpFailure::class.java) { malformed.recover("learner","",null) }
        var requests = 0
        val limited = AccountRequests { _,_ -> requests++; throw HttpFailure(429) }
        val failure = assertThrows(HttpFailure::class.java) { limited.recover("learner","",null) }
        assertEquals(429,failure.status)
        assertEquals(1,requests)
    }
}
