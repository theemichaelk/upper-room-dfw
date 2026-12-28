import Foundation

@MainActor
final class AppState: ObservableObject {
    static let areas = ["All", "Dallas", "Fort Worth", "Arlington", "Plano", "Frisco", "Irving", "Mesquite", "Richardson", "Garland", "McKinney"]
    static let categories = ["All", "Church", "Ministry", "Outreach", "Youth", "Event"]

    @Published var selectedTab: Int = 0
    @Published var churches: [Church] = [
        Church(id: 1, slug: "the-grove-community-church", name: "The Grove Community Church", area: "Arlington", category: "Church", address: "1425 S Collins St, Arlington, TX 76010", times: "Sundays 9:00am & 11:00am", description: "Vibrant multi-generational church with powerful worship and youth ministries.", denomination: "Non-denominational", tags: ["Contemporary", "Youth", "Family"], featured: true, rating: 4.9),
        Church(id: 2, slug: "the-sanctuary-worship-center", name: "The Sanctuary Worship Center", area: "Dallas", category: "Church", address: "3100 S Lancaster Rd, Dallas, TX 75216", times: "Sundays 8:30am & 10:45am", description: "Historic South Dallas congregation focused on worship, prayer, and outreach.", denomination: "Pentecostal", tags: ["Prayer", "Outreach", "Historic"], featured: true, rating: 4.8)
    ]
    @Published var events: [ChurchEvent] = [
        ChurchEvent(id: 1, title: "DFW United Worship & Prayer Night", churchName: "The Grove Community Church", area: "Arlington", category: "Worship Night", eventDate: "2027-01-10", eventTime: "7:00 PM - 9:30 PM", address: "1425 S Collins St, Arlington, TX", description: "Multi-generational worship and intercession across DFW.", rsvpCount: 142, rsvped: false)
    ]
    @Published var prayers: [PrayerRequest] = [
        PrayerRequest(id: 1, authorName: "Maria R.", area: "Arlington", category: "Family", requestText: "Praying for peace and strength as our family settles into Arlington.", prayCount: 34)
    ]
    @Published var resources: [FaithResource] = [
        FaithResource(id: 1, title: "Finding Your Spiritual Home in Dallas-Fort Worth", speaker: "Upper Room DFW Editorial", category: "Visitor Guide", duration: "6 min read", summary: "A practical checklist for North Texas families exploring churches.", scripture: "Hebrews 10:24-25")
    ]
    @Published var favoriteIds: Set<Int> = []
    @Published var visits: [VisitItem] = []

    @Published var searchQuery = ""
    @Published var selectedArea = "All"
    @Published var selectedCategory = "All"
    @Published var token: String?
    @Published var user: UserProfile?
    @Published var voiceReply: String = ""

    var filteredChurches: [Church] {
        let q = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return churches.filter { c in
            let matchArea = selectedArea == "All" || c.area.caseInsensitiveCompare(selectedArea) == .orderedSame
            let matchCat = selectedCategory == "All" || c.category.caseInsensitiveCompare(selectedCategory) == .orderedSame
            let matchQ = q.isEmpty || c.name.lowercased().contains(q) || c.area.lowercased().contains(q) || c.denomination.lowercased().contains(q) || c.tags.contains(where: { $0.lowercased().contains(q) })
            return matchArea && matchCat && matchQ
        }
    }

    func refreshAll() async {
        do {
            let fetched = try await APIClient.shared.fetchChurches()
            if !fetched.isEmpty { churches = fetched }
            events = try await APIClient.shared.fetchEvents(token: token)
            prayers = try await APIClient.shared.fetchPrayers()
            resources = try await APIClient.shared.fetchResources()
        } catch {
            // Keep offline fallback data
        }
    }

    func login(email: String, password: String) async {
        do {
            let res = try await APIClient.shared.login(email: email, password: password)
            token = res.token
            user = res.user
            let favs = try await APIClient.shared.fetchFavorites(token: res.token)
            favoriteIds = Set(favs.map(\.id))
            visits = try await APIClient.shared.fetchVisits(token: res.token)
        } catch {}
    }

    func toggleFavorite(_ churchId: Int) {
        if favoriteIds.contains(churchId) { favoriteIds.remove(churchId) }
        else { favoriteIds.insert(churchId) }
    }

    func runVoiceCommand(_ transcript: String) async {
        guard !transcript.trimmingCharacters(in: .whitespaces).isEmpty else { return }
        do {
            let res = try await APIClient.shared.sendVoiceCommand(transcript: transcript, token: token)
            voiceReply = res.spokenResponse
            if let area = res.action?.filters?.area, !area.isEmpty { selectedArea = area }
            switch res.action?.tab {
            case "directory": selectedTab = 1
            case "events_prayer": selectedTab = 2
            case "saved": selectedTab = 3
            default: break
            }
        } catch {
            voiceReply = "Searching verified Upper Room DFW listings for: \(transcript)"
            searchQuery = transcript
            selectedTab = 1
        }
    }
}
