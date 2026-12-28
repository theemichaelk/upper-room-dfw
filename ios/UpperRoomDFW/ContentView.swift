import SwiftUI

struct ContentView: View {
    @StateObject private var state = AppState()
    @State private var selectedChurch: Church?

    var body: some View {
        TabView(selection: $state.selectedTab) {
            DiscoverView(state: state, selectedChurch: $selectedChurch)
                .tabItem { Label("Discover", systemImage: "house.fill") }
                .tag(0)

            DirectoryView(state: state, selectedChurch: $selectedChurch)
                .tabItem { Label("Directory", systemImage: "building.columns.fill") }
                .tag(1)

            EventsPrayerView(state: state)
                .tabItem { Label("Events", systemImage: "hands.sparkles.fill") }
                .tag(2)

            SavedView(state: state, selectedChurch: $selectedChurch)
                .tabItem { Label("Saved", systemImage: "heart.fill") }
                .tag(3)

            ProfileVoiceView(state: state)
                .tabItem { Label("Profile", systemImage: "mic.fill") }
                .tag(4)
        }
        .tint(UpperRoomTheme.primary)
        .task { await state.refreshAll() }
        .sheet(item: $selectedChurch) { church in
            ChurchDetailSheet(church: church, state: state)
        }
    }
}

struct DiscoverView: View {
    @ObservedObject var state: AppState
    @Binding var selectedChurch: Church?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    VStack(alignment: .leading, spacing: 10) {
                        HStack(spacing: 12) {
                            Image("BrandLogo")
                                .resizable()
                                .scaledToFit()
                                .frame(width: 48, height: 48)
                                .background(Color.white)
                                .clipShape(RoundedRectangle(cornerRadius: 10))
                            VStack(alignment: .leading) {
                                Text("The Upper Room DFW").font(.headline).foregroundColor(.white)
                                Text("EST. 2017 · FREE FOR FAMILIES").font(.caption2).foregroundColor(UpperRoomTheme.skyLight)
                            }
                        }
                        Text("Find Your Spiritual Home in DFW")
                            .font(.title2.bold())
                            .foregroundColor(.white)
                        Text("Explore verified churches, worship nights, bilingual congregations, and live prayer across Dallas-Fort Worth.")
                            .font(.subheadline)
                            .foregroundColor(UpperRoomTheme.skyLight)
                    }
                    .padding(18)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(UpperRoomTheme.heroGradient)
                    .clipShape(RoundedRectangle(cornerRadius: 20))

                    Text("Featured Churches & Ministries").font(.headline).foregroundColor(UpperRoomTheme.skyDeep)
                    ForEach(state.churches.prefix(5)) { church in
                        ChurchRowCard(church: church, isSaved: state.favoriteIds.contains(church.id)) {
                            selectedChurch = church
                        } onToggleSave: {
                            state.toggleFavorite(church.id)
                        }
                    }

                    Text("DFW Faith Insights").font(.headline).foregroundColor(UpperRoomTheme.skyDeep)
                    ForEach(state.resources) { res in
                        VStack(alignment: .leading, spacing: 6) {
                            Text(res.category.uppercased()).font(.caption2.bold()).foregroundColor(UpperRoomTheme.goldAccent)
                            Text(res.title).font(.headline).foregroundColor(UpperRoomTheme.skyDeep)
                            Text("\(res.speaker) · \(res.duration) · \(res.scripture)").font(.caption).foregroundColor(.secondary)
                            Text(res.summary).font(.subheadline)
                        }
                        .padding(14)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color.white)
                        .clipShape(RoundedRectangle(cornerRadius: 14))
                    }
                }
                .padding()
            }
            .background(UpperRoomTheme.surfaceBg)
            .navigationTitle("Upper Room DFW")
        }
    }
}

struct DirectoryView: View {
    @ObservedObject var state: AppState
    @Binding var selectedChurch: Church?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(AppState.areas, id: \.self) { area in
                                Button(area) { state.selectedArea = area }
                                    .padding(.horizontal, 12).padding(.vertical, 7)
                                    .background(state.selectedArea == area ? UpperRoomTheme.primary : Color.white)
                                    .foregroundColor(state.selectedArea == area ? .white : .primary)
                                    .clipShape(Capsule())
                            }
                        }
                    }
                    Text("Showing \(state.filteredChurches.count) verified DFW listings").font(.caption).foregroundColor(.secondary)
                    ForEach(state.filteredChurches) { church in
                        ChurchRowCard(church: church, isSaved: state.favoriteIds.contains(church.id)) {
                            selectedChurch = church
                        } onToggleSave: {
                            state.toggleFavorite(church.id)
                        }
                    }
                }
                .padding()
            }
            .background(UpperRoomTheme.surfaceBg)
            .searchable(text: $state.searchQuery, prompt: "Search church, city, or denomination")
            .navigationTitle("DFW Directory")
        }
    }
}

struct ChurchRowCard: View {
    let church: Church
    let isSaved: Bool
    let onTap: () -> Void
    let onToggleSave: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(church.name).font(.headline).foregroundColor(UpperRoomTheme.skyDeep)
                    Text("\(church.area) · \(church.denomination) · ★ \(String(format: "%.1f", church.rating))")
                        .font(.caption).foregroundColor(.secondary)
                }
                Spacer()
                Button(action: onToggleSave) {
                    Image(systemName: isSaved ? "heart.fill" : "heart")
                        .foregroundColor(isSaved ? .red : .secondary)
                }
            }
            Text(church.description).font(.subheadline).lineLimit(2)
            Text(church.times).font(.caption.bold()).foregroundColor(UpperRoomTheme.primary)
        }
        .padding(14)
        .background(Color.white)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .onTapGesture(perform: onTap)
    }
}

struct EventsPrayerView: View {
    @ObservedObject var state: AppState
    @State private var segment = 0
    @State private var prayerText = ""

    var body: some View {
        NavigationStack {
            VStack {
                Picker("Section", selection: $segment) {
                    Text("Events").tag(0)
                    Text("Prayer Wall").tag(1)
                }
                .pickerStyle(.segmented)
                .padding(.horizontal)

                ScrollView {
                    VStack(spacing: 12) {
                        if segment == 0 {
                            ForEach(state.events) { ev in
                                VStack(alignment: .leading, spacing: 6) {
                                    Text(ev.category.uppercased()).font(.caption2.bold()).foregroundColor(UpperRoomTheme.primary)
                                    Text(ev.title).font(.headline).foregroundColor(UpperRoomTheme.skyDeep)
                                    Text("\(ev.churchName) · \(ev.area)").font(.caption).foregroundColor(.secondary)
                                    Text("\(ev.eventDate) · \(ev.eventTime)").font(.caption)
                                    Text(ev.description).font(.subheadline)
                                }
                                .padding(14).frame(maxWidth: .infinity, alignment: .leading)
                                .background(Color.white).clipShape(RoundedRectangle(cornerRadius: 14))
                            }
                        } else {
                            VStack(spacing: 8) {
                                TextField("Share a prayer request...", text: $prayerText)
                                    .textFieldStyle(.roundedBorder)
                                Button("Post to Prayer Wall") {
                                    guard prayerText.count >= 5 else { return }
                                    let next = PrayerRequest(id: (state.prayers.map(\.id).max() ?? 0) + 1, authorName: state.user?.name ?? "DFW Believer", area: "DFW", category: "Family", requestText: prayerText, prayCount: 1)
                                    state.prayers.insert(next, at: 0)
                                    prayerText = ""
                                }
                                .buttonStyle(.borderedProminent)
                            }
                            .padding(14).background(Color.white).clipShape(RoundedRectangle(cornerRadius: 14))

                            ForEach(state.prayers) { p in
                                VStack(alignment: .leading, spacing: 6) {
                                    Text("\(p.authorName) · \(p.area) · \(p.category)").font(.caption.bold()).foregroundColor(UpperRoomTheme.primary)
                                    Text(p.requestText).font(.subheadline)
                                    Text("🙏 \(p.prayCount) believers prayed").font(.caption).foregroundColor(.secondary)
                                }
                                .padding(14).frame(maxWidth: .infinity, alignment: .leading)
                                .background(Color.white).clipShape(RoundedRectangle(cornerRadius: 14))
                            }
                        }
                    }
                    .padding()
                }
            }
            .background(UpperRoomTheme.surfaceBg)
            .navigationTitle("Events & Prayer")
        }
    }
}

struct SavedView: View {
    @ObservedObject var state: AppState
    @Binding var selectedChurch: Church?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    let saved = state.churches.filter { state.favoriteIds.contains($0.id) }
                    if saved.isEmpty {
                        Text("Tap the heart icon on any listing in the Directory to save it here.")
                            .foregroundColor(.secondary).padding()
                    } else {
                        ForEach(saved) { church in
                            ChurchRowCard(church: church, isSaved: true) {
                                selectedChurch = church
                            } onToggleSave: {
                                state.toggleFavorite(church.id)
                            }
                        }
                    }
                }
                .padding()
            }
            .background(UpperRoomTheme.surfaceBg)
            .navigationTitle("Saved")
        }
    }
}

struct ProfileVoiceView: View {
    @ObservedObject var state: AppState
    @State private var voiceText = ""
    @State private var email = "member@upperroomdfw.com"
    @State private var password = "UpperRoomDFW2026!"

    var body: some View {
        NavigationStack {
            Form {
                Section("Upper Room Voice Assistant") {
                    TextField("e.g., Find bilingual churches in Irving", text: $voiceText)
                    Button("Run Voice Command") {
                        Task { await state.runVoiceCommand(voiceText) }
                    }
                    if !state.voiceReply.isEmpty {
                        Text(state.voiceReply).font(.subheadline).foregroundColor(UpperRoomTheme.primary)
                    }
                }
                Section("Member Account") {
                    if let user = state.user {
                        Text("Signed in as \(user.name) (\(user.email))")
                        Button("Sign Out", role: .destructive) { state.token = nil; state.user = nil }
                    } else {
                        TextField("Email", text: $email).textInputAutocapitalization(.never)
                        SecureField("Password", text: $password)
                        Button("Sign In") { Task { await state.login(email: email, password: password) } }
                    }
                }
                Section("About") {
                    Text("The Upper Room DFW · Dallas, TX 76040")
                    Text("Phone: (682) 358-3942 · upperroomdfw.com")
                }
            }
            .navigationTitle("Profile & Voice")
        }
    }
}

struct ChurchDetailSheet: View {
    let church: Church
    @ObservedObject var state: AppState
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    Text(church.name).font(.title2.bold()).foregroundColor(UpperRoomTheme.skyDeep)
                    Text("\(church.area) · \(church.denomination) · ★ \(String(format: "%.1f", church.rating))")
                        .font(.subheadline).foregroundColor(.secondary)
                    Text(church.fullDescription.isEmpty ? church.description : church.fullDescription)
                    Divider()
                    Text("Address: \(church.address)")
                    Text("Service Times: \(church.times)")
                    if !church.phone.isEmpty { Text("Phone: \(church.phone)") }
                }
                .padding()
            }
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
    }
}
