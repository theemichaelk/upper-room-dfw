import Foundation

struct Church: Codable, Identifiable, Hashable {
    let id: Int
    var slug: String = ""
    let name: String
    let area: String
    var category: String = "Church"
    var address: String = ""
    var phone: String = ""
    var email: String = ""
    var website: String = ""
    var times: String = "Sundays 9:00am & 11:00am"
    var description: String = ""
    var fullDescription: String = ""
    var denomination: String = "Non-denominational"
    var size: String = "Medium"
    var tags: [String] = []
    var featured: Bool = false
    var rating: Double = 4.8
}

struct ChurchesResponse: Codable {
    let total: Int
    let churches: [Church]
}

struct ChurchEvent: Codable, Identifiable {
    let id: Int
    let title: String
    let churchName: String
    let area: String
    let category: String
    let eventDate: String
    let eventTime: String
    let address: String
    let description: String
    var rsvpCount: Int
    var rsvped: Bool?

    enum CodingKeys: String, CodingKey {
        case id, title, area, category, address, description, rsvped
        case churchName = "church_name"
        case eventDate = "event_date"
        case eventTime = "event_time"
        case rsvpCount = "rsvp_count"
    }
}

struct EventsResponse: Codable { let events: [ChurchEvent] }
struct EventRsvpResponse: Codable { let event: ChurchEvent }

struct PrayerRequest: Codable, Identifiable {
    let id: Int
    let authorName: String
    let area: String
    let category: String
    let requestText: String
    var prayCount: Int

    enum CodingKeys: String, CodingKey {
        case id, area, category
        case authorName = "author_name"
        case requestText = "request_text"
        case prayCount = "pray_count"
    }
}

struct PrayersResponse: Codable { let prayers: [PrayerRequest] }
struct PrayerResponse: Codable { let prayer: PrayerRequest }

struct FaithResource: Codable, Identifiable {
    let id: Int
    let title: String
    let speaker: String
    let category: String
    let duration: String
    let summary: String
    let scripture: String
}

struct ResourcesResponse: Codable { let resources: [FaithResource] }

struct UserProfile: Codable, Identifiable {
    let id: Int
    let name: String
    let email: String
    let role: String
    let homeArea: String?

    enum CodingKeys: String, CodingKey {
        case id, name, email, role
        case homeArea = "home_area"
    }
}

struct AuthResponse: Codable {
    let token: String
    let user: UserProfile
}

struct FavoritesResponse: Codable { let favorites: [Church] }

struct VisitItem: Codable, Identifiable {
    let id: Int
    let churchName: String
    let churchArea: String
    let visitDate: String
    let guests: Int
    let notes: String

    enum CodingKeys: String, CodingKey {
        case id, guests, notes
        case churchName = "church_name"
        case churchArea = "church_area"
        case visitDate = "visit_date"
    }
}

struct VisitsResponse: Codable { let visits: [VisitItem] }

struct VoiceFilters: Codable {
    let area: String?
    let denomination: String?
    let category: String?
    let tag: String?
}

struct VoiceAction: Codable {
    let type: String
    let tab: String?
    let filters: VoiceFilters?
}

struct VoiceResponse: Codable {
    let intent: String
    let spokenResponse: String
    let action: VoiceAction?
}
