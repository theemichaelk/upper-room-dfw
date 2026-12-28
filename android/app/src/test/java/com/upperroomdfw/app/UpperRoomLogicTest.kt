package com.upperroomdfw.app

import com.upperroomdfw.app.data.ApiClient
import com.upperroomdfw.app.data.DirectoryLogic
import org.junit.Assert.*
import org.junit.Test

class UpperRoomLogicTest {
    @Test
    fun filterChurches_filtersByAreaAndQuery() {
        val list = DirectoryLogic.FALLBACK_CHURCHES
        val arlington = DirectoryLogic.filterChurches(list, "", "Arlington", "All")
        assertEquals(1, arlington.size)
        assertEquals("The Grove Community Church", arlington.first().name)

        val bilingual = DirectoryLogic.filterChurches(list, "Bilingual", "All", "All")
        assertEquals(1, bilingual.size)
        assertEquals("Irving", bilingual.first().area)
    }

    @Test
    fun parseLocalVoiceIntent_detectsCityPrayerAndEvents() {
        val (cityIntent, _) = DirectoryLogic.parseLocalVoiceIntent("Find churches in Plano")
        assertEquals("filter_area:Plano", cityIntent)

        val (prayIntent, _) = DirectoryLogic.parseLocalVoiceIntent("Pray for my family in Arlington")
        assertEquals("create_prayer", prayIntent)

        val (eventIntent, _) = DirectoryLogic.parseLocalVoiceIntent("Show upcoming worship nights")
        assertEquals("search_events", eventIntent)
    }

    @Test
    fun normalizeBaseUrl_ensuresTrailingSlash() {
        assertEquals("https://api.upperroomdfw.com/", ApiClient.normalizeBaseUrl("https://api.upperroomdfw.com"))
        assertEquals("http://10.0.2.2:4100/", ApiClient.normalizeBaseUrl("http://10.0.2.2:4100/"))
    }
}
