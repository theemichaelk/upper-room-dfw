import Foundation

final class APIClient {
    static let shared = APIClient()

    let baseURL: URL = {
        let raw = (Bundle.main.object(forInfoDictionaryKey: "API_BASE_URL") as? String)
            ?? "https://api.upperroomdfw.com"
        return URL(string: raw) ?? URL(string: "https://api.upperroomdfw.com")!
    }()

    private func request<T: Decodable>(
        _ path: String,
        method: String = "GET",
        body: [String: Any]? = nil,
        token: String? = nil
    ) async throws -> T {
        var req = URLRequest(url: baseURL.appendingPathComponent(path))
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if let token { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body { req.httpBody = try JSONSerialization.data(withJSONObject: body) }

        let (data, response) = try await URLSession.shared.data(for: req)
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            throw URLError(.badServerResponse)
        }
        return try JSONDecoder().decode(T.self, from: data)
    }

    func fetchChurches() async throws -> [Church] {
        let res: ChurchesResponse = try await request("api/churches?limit=105")
        return res.churches
    }

    func fetchEvents(token: String?) async throws -> [ChurchEvent] {
        let res: EventsResponse = try await request("api/events", token: token)
        return res.events
    }

    func toggleRsvp(eventId: Int, token: String) async throws -> ChurchEvent {
        let res: EventRsvpResponse = try await request("api/events/\(eventId)/rsvp", method: "POST", token: token)
        return res.event
    }

    func fetchPrayers() async throws -> [PrayerRequest] {
        let res: PrayersResponse = try await request("api/prayers")
        return res.prayers
    }

    func createPrayer(area: String, category: String, text: String, anonymous: Bool, token: String?) async throws -> PrayerRequest {
        let res: PrayerResponse = try await request(
            "api/prayers",
            method: "POST",
            body: ["area": area, "category": category, "requestText": text, "isAnonymous": anonymous],
            token: token
        )
        return res.prayer
    }

    func prayFor(id: Int) async throws -> PrayerRequest {
        let res: PrayerResponse = try await request("api/prayers/\(id)/pray", method: "POST")
        return res.prayer
    }

    func fetchResources() async throws -> [FaithResource] {
        let res: ResourcesResponse = try await request("api/resources")
        return res.resources
    }

    func login(email: String, password: String) async throws -> AuthResponse {
        try await request("api/auth/login", method: "POST", body: ["email": email, "password": password])
    }

    func fetchFavorites(token: String) async throws -> [Church] {
        let res: FavoritesResponse = try await request("api/favorites", token: token)
        return res.favorites
    }

    func fetchVisits(token: String) async throws -> [VisitItem] {
        let res: VisitsResponse = try await request("api/visits", token: token)
        return res.visits
    }

    func sendVoiceCommand(transcript: String, token: String?) async throws -> VoiceResponse {
        try await request("api/voice/command", method: "POST", body: ["transcript": transcript], token: token)
    }
}
