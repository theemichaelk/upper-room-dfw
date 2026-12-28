package com.upperroomdfw.app.data

import com.squareup.moshi.Json

data class Church(
    val id: Int,
    val slug: String = "",
    val name: String,
    val area: String,
    val category: String = "Church",
    val address: String = "",
    val phone: String = "",
    val email: String = "",
    val website: String = "",
    val times: String = "",
    val description: String = "",
    val fullDescription: String = "",
    val denomination: String = "Non-denominational",
    val size: String = "Medium",
    val tags: List<String> = emptyList(),
    val featured: Boolean = false,
    val verified: Boolean = true,
    val rating: Double = 4.8
)

data class ChurchesResponse(
    val total: Int = 0,
    val churches: List<Church> = emptyList()
)

data class ChurchEvent(
    val id: Int,
    val title: String,
    @Json(name = "church_name") val churchName: String,
    val area: String,
    val category: String = "Worship Night",
    @Json(name = "event_date") val eventDate: String,
    @Json(name = "event_time") val eventTime: String,
    val address: String = "",
    val description: String = "",
    @Json(name = "rsvp_count") val rsvpCount: Int = 0,
    val rsvped: Boolean = false
)

data class EventsResponse(val events: List<ChurchEvent> = emptyList())
data class EventRsvpResponse(val event: ChurchEvent)

data class PrayerRequest(
    val id: Int,
    @Json(name = "author_name") val authorName: String,
    val area: String,
    val category: String,
    @Json(name = "request_text") val requestText: String,
    @Json(name = "pray_count") val prayCount: Int = 1
)

data class PrayersResponse(val prayers: List<PrayerRequest> = emptyList())
data class PrayerResponse(val prayer: PrayerRequest)

data class FaithResource(
    val id: Int,
    val title: String,
    val speaker: String,
    val category: String,
    val duration: String,
    val summary: String,
    val scripture: String = ""
)

data class ResourcesResponse(val resources: List<FaithResource> = emptyList())

data class UserProfile(
    val id: Int,
    val name: String,
    val email: String,
    val role: String = "member",
    @Json(name = "home_area") val homeArea: String? = "Dallas"
)

data class AuthRequest(val email: String, val password: String)
data class AuthResponse(val token: String, val user: UserProfile)
data class FavoritesResponse(val favorites: List<Church> = emptyList())

data class CreatePrayerBody(
    val area: String,
    val category: String,
    val requestText: String,
    val isAnonymous: Boolean
)

data class CreateVisitBody(
    val churchId: Int,
    val visitDate: String,
    val guests: Int,
    val notes: String
)

data class VisitItem(
    val id: Int,
    @Json(name = "church_name") val churchName: String = "",
    @Json(name = "church_area") val churchArea: String = "",
    @Json(name = "visit_date") val visitDate: String = "",
    val guests: Int = 1,
    val notes: String = ""
)

data class VisitsResponse(val visits: List<VisitItem> = emptyList())

data class VoiceRequest(val transcript: String)
data class VoiceFilters(
    val area: String? = null,
    val denomination: String? = null,
    val category: String? = null,
    val tag: String? = null
)
data class VoiceAction(
    val type: String = "none",
    val tab: String? = null,
    val filters: VoiceFilters? = null
)
data class VoiceResponse(
    val intent: String = "help",
    val spokenResponse: String = "",
    val action: VoiceAction? = null
)
