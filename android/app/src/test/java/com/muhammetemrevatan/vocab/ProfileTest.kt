package com.muhammetemrevatan.vocab

import java.io.File
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class ProfileTest {
    private fun account(avatar: String) = JSONObject().put("id","u1").put("username","example")
        .put("role","user").put("email","private@example.test").put("avatarId",avatar)

    @Test fun sharedWebAvatarIdsAndArtwork() {
        val ids = Avatar.entries.map { it.id }
        assertEquals(listOf("fox","cat","panda","rabbit","bear","frog","owl","penguin","lion","koala"),ids)
        val web = File("../../web/public/avatars").listFiles()!!.filter { it.extension == "svg" }
        assertEquals(web.map { it.nameWithoutExtension }.toSet(),ids.toSet())
        for (avatar in Avatar.entries) {
            val body = avatar.body()
            assertEquals(1,body.length())
            assertEquals(avatar.id,body.getString("avatarId"))
            assertEquals(avatar,Profile(account(avatar.id)).avatar)
        }
    }

    @Test fun profileTracksServerChangesAndHidesUserEmail() {
        val source = account("panda")
        val initial = Profile(source)
        assertEquals("u1",initial.id)
        assertEquals("example",initial.username)
        assertEquals("",initial.email)
        assertEquals(Avatar.Panda,initial.avatar)
        val refreshed = Profile(source.put("avatarId","owl"))
        assertEquals(initial.id,refreshed.id)
        assertEquals(Avatar.Owl,refreshed.avatar)
        assertEquals("private@example.test",Profile(source.put("role","admin")).email)
    }

    @Test fun missingOrUnknownAvatarUsesWebDefault() {
        assertEquals(Avatar.Fox,Profile(account("unknown")).avatar)
        assertEquals(Avatar.Fox,Profile(account("").apply { remove("avatarId") }).avatar)
    }

    @Test fun passwordRequiresCurrentDifferentAndMatchingValues() {
        val next = "test new pass"
        assertEquals(PasswordIssue.Current,passwordIssue("",next,next))
        assertEquals(PasswordIssue.Current,passwordIssue("ş".repeat(37),next,next))
        assertEquals(PasswordIssue.Same,passwordIssue(next,next,next))
        assertEquals(PasswordIssue.Mismatch,passwordIssue("old",next,"different"))
        assertNull(passwordIssue("old",next,next))
    }

    @Test fun passwordUsesCodePointMinimumAndUtf8Maximum() {
        fun validate(value: String) = passwordIssue("old",value,value)
        assertEquals(PasswordIssue.Length,validate("😀".repeat(11)))
        assertNull(validate("😀".repeat(12)))
        assertNull(validate("ş".repeat(36)))
        assertEquals(PasswordIssue.Length,validate("ş".repeat(36)+"!"))
    }

    @Test fun submissionIncludesOnlyServerFieldsWithoutTrimming() {
        val body = passwordBody(" old "," 1234567890 ")
        assertEquals(setOf("currentPassword","newPassword"),body.keys().asSequence().toSet())
        assertEquals(" old ",body.getString("currentPassword"))
        assertEquals(" 1234567890 ",body.getString("newPassword"))
    }
}
