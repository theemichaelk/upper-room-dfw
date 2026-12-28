package com.upperroomdfw.app.data

object DirectoryLogic {
    val DFW_AREAS = listOf(
        "All", "Dallas", "Fort Worth", "Arlington", "Plano", "Frisco",
        "Irving", "Mesquite", "Richardson", "Garland", "McKinney"
    )
    val CATEGORIES = listOf("All", "Church", "Ministry", "Outreach", "Youth", "Event")

    fun filterChurches(
        churches: List<Church>,
        query: String,
        area: String,
        category: String
    ): List<Church> {
        val q = query.trim().lowercase()
        return churches.filter { c ->
            val matchArea = area == "All" || c.area.equals(area, ignoreCase = true)
            val matchCat = category == "All" || c.category.equals(category, ignoreCase = true)
            val matchQ = q.isEmpty() ||
                c.name.lowercase().contains(q) ||
                c.area.lowercase().contains(q) ||
                c.denomination.lowercase().contains(q) ||
                c.description.lowercase().contains(q) ||
                c.tags.any { it.lowercase().contains(q) }
            matchArea && matchCat && matchQ
        }
    }

    fun parseLocalVoiceIntent(transcript: String): Pair<String, String> {
        val lower = transcript.trim().lowercase()
        return when {
            lower.startsWith("pray for") || lower.contains("prayer request") ->
                "create_prayer" to "Opening the DFW Prayer Wall for your prayer request."
            lower.contains("event") || lower.contains("worship night") ->
                "search_events" to "Showing upcoming DFW worship nights and gatherings."
            lower.contains("saved") || lower.contains("favorite") ->
                "navigate_saved" to "Opening your saved churches and Sunday visit plans."
            else -> {
                val city = DFW_AREAS.drop(1).firstOrNull { lower.contains(it.lowercase()) }
                if (city != null) "filter_area:$city" to "Filtering verified DFW churches in $city."
                else "search_churches" to "Searching verified churches across Dallas-Fort Worth."
            }
        }
    }

    val FALLBACK_CHURCHES = listOf(
        Church(
            id = 1,
            slug = "the-grove-community-church",
            name = "The Grove Community Church",
            area = "Arlington",
            category = "Church",
            address = "1425 S Collins St, Arlington, TX 76010",
            phone = "(817) 555-0192",
            website = "https://thegrovearlington.org",
            times = "Sundays 9:00am & 11:00am",
            description = "Vibrant multi-generational church in Arlington with powerful worship and award-winning youth ministries.",
            denomination = "Non-denominational",
            size = "Large",
            tags = listOf("Contemporary", "Multi-ethnic", "Youth", "Family"),
            featured = true,
            rating = 4.9
        ),
        Church(
            id = 2,
            slug = "the-sanctuary-worship-center",
            name = "The Sanctuary Worship Center",
            area = "Dallas",
            category = "Church",
            address = "3100 S Lancaster Rd, Dallas, TX 75216",
            phone = "(214) 555-8721",
            website = "https://sanctuarydfw.org",
            times = "Sundays 8:30am & 10:45am | Wednesdays 7pm",
            description = "Historic South Dallas congregation focused on authentic worship, prayer, and neighborhood outreach.",
            denomination = "Pentecostal",
            size = "Medium",
            tags = listOf("Traditional", "Prayer", "Outreach", "Historic"),
            featured = true,
            rating = 4.8
        ),
        Church(
            id = 3,
            slug = "iglesia-vida-nueva-irving",
            name = "Iglesia Vida Nueva Irving",
            area = "Irving",
            category = "Church",
            address = "1910 N Story Rd, Irving, TX 75061",
            phone = "(972) 555-0144",
            times = "Sundays 10:00am (Bilingual) & 12:30pm (Espanol)",
            description = "Welcoming bilingual English & Spanish faith family serving Irving and Grand Prairie.",
            denomination = "Non-denominational",
            size = "Medium",
            tags = listOf("Bilingual", "Family", "Worship", "Community"),
            featured = true,
            rating = 4.9
        )
    )

    val FALLBACK_EVENTS = listOf(
        ChurchEvent(
            id = 1,
            title = "DFW United Worship & Prayer Night",
            churchName = "The Grove Community Church",
            area = "Arlington",
            category = "Worship Night",
            eventDate = "2027-01-10",
            eventTime = "7:00 PM - 9:30 PM",
            address = "1425 S Collins St, Arlington, TX 76010",
            description = "Multi-generational worship and intercession across DFW congregations.",
            rsvpCount = 142
        ),
        ChurchEvent(
            id = 2,
            title = "South Dallas Community Food & Coat Outreach",
            churchName = "The Sanctuary Worship Center",
            area = "Dallas",
            category = "Outreach",
            eventDate = "2027-01-16",
            eventTime = "9:00 AM - 1:00 PM",
            address = "3100 S Lancaster Rd, Dallas, TX 75216",
            description = "Serve local families with hot meals, coats, and prayer stations.",
            rsvpCount = 89
        )
    )

    val FALLBACK_PRAYERS = listOf(
        PrayerRequest(
            id = 1,
            authorName = "Maria R.",
            area = "Arlington",
            category = "Family",
            requestText = "Praying for peace and strength as our family settles into Arlington and connects with a church home.",
            prayCount = 34
        ),
        PrayerRequest(
            id = 2,
            authorName = "Pastor Carlos M.",
            area = "Frisco",
            category = "Ministry",
            requestText = "Standing in agreement for our spring outreach and new families visiting this Sunday.",
            prayCount = 51
        )
    )

    val FALLBACK_RESOURCES = listOf(
        FaithResource(
            id = 1,
            title = "Finding Your Spiritual Home in Dallas-Fort Worth",
            speaker = "Upper Room DFW Editorial",
            category = "Visitor Guide",
            duration = "6 min read",
            summary = "A practical checklist for North Texas families exploring churches and ministries.",
            scripture = "Hebrews 10:24-25"
        ),
        FaithResource(
            id = 2,
            title = "Walking in Unity: Prayer Across the Metroplex",
            speaker = "Upper Room DFW Pastors Council",
            category = "Devotional",
            duration = "12 min listen",
            summary = "How DFW congregations are partnering together to serve neighborhoods in unity.",
            scripture = "Acts 2:42-47"
        )
    )
}
