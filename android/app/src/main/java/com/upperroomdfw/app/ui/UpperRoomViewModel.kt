package com.upperroomdfw.app.ui

import androidx.compose.runtime.*
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.upperroomdfw.app.data.*
import kotlinx.coroutines.launch

class UpperRoomViewModel : ViewModel() {
    var selectedTab by mutableStateOf(0)
    var churches by mutableStateOf(DirectoryLogic.FALLBACK_CHURCHES)
    var events by mutableStateOf(DirectoryLogic.FALLBACK_EVENTS)
    var prayers by mutableStateOf(DirectoryLogic.FALLBACK_PRAYERS)
    var resources by mutableStateOf(DirectoryLogic.FALLBACK_RESOURCES)
    var favoriteIds by mutableStateOf(setOf<Int>())
    var visits by mutableStateOf(emptyList<VisitItem>())

    var searchQuery by mutableStateOf("")
    var selectedArea by mutableStateOf("All")
    var selectedCategory by mutableStateOf("All")
    var selectedChurch by mutableStateOf<Church?>(null)

    var authToken by mutableStateOf<String?>(null)
    var currentUser by mutableStateOf<UserProfile?>(null)
    var statusMessage by mutableStateOf<String?>(null)
    var voiceReply by mutableStateOf<String?>(null)
    var isOnline by mutableStateOf(false)

    init {
        refreshAll()
    }

    fun filteredChurches(): List<Church> =
        DirectoryLogic.filterChurches(churches, searchQuery, selectedArea, selectedCategory)

    fun refreshAll() {
        viewModelScope.launch {
            try {
                val cRes = ApiClient.api.getChurches(limit = 105)
                if (cRes.churches.isNotEmpty()) churches = cRes.churches
                events = ApiClient.api.getEvents(authToken?.let { "Bearer $it" }).events
                prayers = ApiClient.api.getPrayers().prayers
                resources = ApiClient.api.getResources().resources
                isOnline = true
            } catch (_: Exception) {
                isOnline = false
            }
        }
    }

    fun login(email: String, password: String) {
        viewModelScope.launch {
            try {
                val res = ApiClient.api.login(AuthRequest(email.trim(), password))
                authToken = res.token
                currentUser = res.user
                statusMessage = "Signed in as ${res.user.name}"
                loadUserData()
            } catch (e: Exception) {
                statusMessage = "Sign-in offline or failed: ${e.localizedMessage ?: "Check API connection"}"
            }
        }
    }

    fun logout() {
        authToken = null
        currentUser = null
        favoriteIds = emptySet()
        visits = emptyList()
        statusMessage = "Signed out"
    }

    private suspend fun loadUserData() {
        val tok = authToken ?: return
        try {
            val favs = ApiClient.api.getFavorites("Bearer $tok").favorites
            favoriteIds = favs.map { it.id }.toSet()
            visits = ApiClient.api.getVisits("Bearer $tok").visits
        } catch (_: Exception) {}
    }

    fun toggleFavorite(churchId: Int) {
        val next = if (favoriteIds.contains(churchId)) favoriteIds - churchId else favoriteIds + churchId
        favoriteIds = next
        val tok = authToken ?: return
        viewModelScope.launch {
            try {
                if (next.contains(churchId)) ApiClient.api.addFavorite(churchId, "Bearer $tok")
                else ApiClient.api.removeFavorite(churchId, "Bearer $tok")
            } catch (_: Exception) {}
        }
    }

    fun toggleRsvp(eventId: Int) {
        events = events.map {
            if (it.id == eventId) it.copy(rsvped = !it.rsvped, rsvpCount = if (it.rsvped) maxOf(0, it.rsvpCount - 1) else it.rsvpCount + 1)
            else it
        }
        val tok = authToken ?: return
        viewModelScope.launch {
            try {
                val res = ApiClient.api.toggleRsvp(eventId, "Bearer $tok")
                events = events.map { if (it.id == eventId) res.event else it }
            } catch (_: Exception) {}
        }
    }

    fun submitPrayer(area: String, category: String, text: String, anonymous: Boolean) {
        if (text.trim().length < 5) {
            statusMessage = "Please share a prayer request (5+ chars)"
            return
        }
        viewModelScope.launch {
            try {
                val res = ApiClient.api.createPrayer(
                    CreatePrayerBody(area, category, text.trim(), anonymous),
                    authToken?.let { "Bearer $it" }
                )
                prayers = listOf(res.prayer) + prayers
                statusMessage = "Prayer request posted to DFW Prayer Wall"
            } catch (_: Exception) {
                val local = PrayerRequest(
                    id = (prayers.maxOfOrNull { it.id } ?: 0) + 1,
                    authorName = if (anonymous) "Anonymous" else (currentUser?.name ?: "DFW Believer"),
                    area = area,
                    category = category,
                    requestText = text.trim(),
                    prayCount = 1
                )
                prayers = listOf(local) + prayers
                statusMessage = "Prayer added locally"
            }
        }
    }

    fun prayFor(prayerId: Int) {
        prayers = prayers.map { if (it.id == prayerId) it.copy(prayCount = it.prayCount + 1) else it }
        viewModelScope.launch {
            try { ApiClient.api.prayFor(prayerId) } catch (_: Exception) {}
        }
    }

    fun planVisit(church: Church, date: String, guests: Int, notes: String) {
        val localVisit = VisitItem(
            id = (visits.maxOfOrNull { it.id } ?: 0) + 1,
            churchName = church.name,
            churchArea = church.area,
            visitDate = date,
            guests = guests,
            notes = notes
        )
        visits = listOf(localVisit) + visits
        statusMessage = "Sunday visit planned for ${church.name}!"
        selectedChurch = null
        val tok = authToken ?: return
        viewModelScope.launch {
            try {
                ApiClient.api.createVisit(CreateVisitBody(church.id, date, guests, notes), "Bearer $tok")
            } catch (_: Exception) {}
        }
    }

    fun runVoiceCommand(transcript: String) {
        if (transcript.isBlank()) return
        viewModelScope.launch {
            try {
                val res = ApiClient.api.voiceCommand(VoiceRequest(transcript), authToken?.let { "Bearer $it" })
                voiceReply = res.spokenResponse
                res.action?.filters?.area?.takeIf { it.isNotBlank() }?.let { selectedArea = it }
                when (res.action?.tab) {
                    "directory" -> selectedTab = 1
                    "events_prayer" -> selectedTab = 2
                    "saved" -> selectedTab = 3
                }
            } catch (_: Exception) {
                val (intent, reply) = DirectoryLogic.parseLocalVoiceIntent(transcript)
                voiceReply = reply
                when {
                    intent.startsWith("filter_area:") -> {
                        selectedArea = intent.removePrefix("filter_area:")
                        selectedTab = 1
                    }
                    intent == "search_events" || intent == "create_prayer" -> selectedTab = 2
                    intent == "navigate_saved" -> selectedTab = 3
                    else -> selectedTab = 1
                }
            }
        }
    }
}
