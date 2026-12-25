package com.muhammetemrevatan.vocab

import org.junit.Assert.*
import org.junit.Test
import java.net.URI
import java.net.URLDecoder

class ImageShareTest {
    @Test fun googleSearchUsesOnlyAWordQuery() {
        val word = "café & tea #2?x=1"
        val search = URI(requireNotNull(wordImageSearchUrl("  $word ")))
        assertEquals("https", search.scheme)
        assertEquals("www.google.com", search.host)
        assertEquals("/search", search.path)
        assertNull(search.fragment)
        val parameters = search.rawQuery.split("&")
        assertEquals(2, parameters.size)
        assertEquals("tbm=isch", parameters[0])
        assertEquals(word, URLDecoder.decode(parameters[1].removePrefix("q="), "UTF-8"))
        assertNull(wordImageSearchUrl("   "))
        assertNull(wordImageSearchUrl("ş".repeat(51)))
    }

    @Test fun acceptsOneImageAndRejectsLinksAndUnsupportedTypes() {
        for (mime in listOf("image/*", "image/jpeg", "image/jpg", "image/png", "image/webp")) {
            assertTrue(acceptsImageShare(mime, 1))
            assertTrue(acceptsImageShare(mime, 0))
            assertFalse(acceptsImageShare(mime, 2))
        }
        for (mime in listOf(null, "text/plain", "application/octet-stream", "image/gif", "image/svg+xml")) {
            assertFalse(acceptsImageShare(mime, 1))
        }
    }
}
