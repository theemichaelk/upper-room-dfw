const API = window.location.origin;
const state = {
  token: localStorage.getItem("urdfw_token") || "",
  user: JSON.parse(localStorage.getItem("urdfw_user") || "null"),
  meta: null,
  favorites: new Set(),
  filters: { q: "", area: "All", category: "All", denomination: "All", tag: "" }
};

function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2600);
}

async function api(path, opts = {}) {
  const headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
  if (state.token) headers.Authorization = "Bearer " + state.token;
  const res = await fetch(API + path, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

function switchTab(tab) {
  document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
  document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
  const panel = document.getElementById("tab-" + tab);
  if (panel) panel.classList.add("active");
  const btn = document.querySelector(`.nav-btn[data-tab="${tab}"]`);
  if (btn) btn.classList.add("active");
  if (tab === "directory") loadDirectory();
  if (tab === "events_prayer") { loadEvents(); loadPrayers(); }
  if (tab === "saved") loadSavedAndVisits();
  if (tab === "profile") renderAuth();
}

function renderChurchCard(c) {
  const isSaved = state.favorites.has(c.id);
  const tags = (c.tags || []).slice(0, 3).map((t) => `<span class="tag">${t}</span>`).join("");
  return `
    <article class="card">
      <div class="card-top">
        <div>
          <div class="card-title" data-open-church="${c.id}">${c.name}</div>
          <div class="meta-line">📍 ${c.area} · ${c.denomination} · ★ ${c.rating || 4.8}</div>
        </div>
        <span class="badge">${c.category}</span>
      </div>
      <div class="desc">${c.description || ""}</div>
      <div class="meta-line">🕒 ${c.times || "Sundays 9:00am & 11:00am"}</div>
      <div class="tags">${tags}</div>
      <div class="card-actions">
        <button class="btn btn-primary" data-open-church="${c.id}" style="flex:1;">Details &amp; Visit</button>
        <button class="btn btn-fav ${isSaved ? "saved" : ""}" data-toggle-fav="${c.id}">${isSaved ? "♥ Saved" : "♡ Save"}</button>
      </div>
    </article>
  `;
}

async function openChurchModal(id) {
  const { church: c } = await api(`/api/churches/${id}`);
  const modal = document.getElementById("churchModal");
  const body = document.getElementById("churchModalBody");
  body.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
      <span class="badge">${c.category} · ${c.area}</span>
      <button class="btn btn-soft" id="closeModalBtn">✕ Close</button>
    </div>
    <h2 class="serif" style="color:var(--sky-deep); margin-bottom:6px;">${c.name}</h2>
    <p class="meta-line" style="margin-bottom:10px;">${c.denomination} · ${c.size || "Community"} · ★ ${c.rating || 4.8} Verified</p>
    <p class="desc" style="margin-bottom:12px;">${c.fullDescription || c.description}</p>
    <div class="card" style="background:#f8fafc; margin-bottom:14px;">
      <div class="meta-line"><strong>Address:</strong> ${c.address || c.area + ", TX"}</div>
      <div class="meta-line"><strong>Service Times:</strong> ${c.times || "Sundays"}</div>
      <div class="meta-line"><strong>Phone:</strong> ${c.phone || "(682) 358-3942"}</div>
      ${c.website ? `<div class="meta-line"><strong>Website:</strong> <a href="${c.website}" target="_blank" rel="noopener">${c.website}</a></div>` : ""}
    </div>
    <h3 class="serif" style="color:var(--sky-deep); margin-bottom:8px;">Plan Your Sunday Visit</h3>
    <div style="display:flex; flex-direction:column; gap:8px;">
      <input type="date" id="visitDate" class="input" value="2027-01-10" />
      <input type="number" id="visitGuests" class="input" min="1" max="20" value="2" placeholder="Number of guests" />
      <input type="text" id="visitNotes" class="input" placeholder="Kids ministry, bilingual service, or questions for pastor..." />
      <button class="btn btn-primary" id="submitVisitBtn">Confirm Visit Plan</button>
    </div>
  `;
  modal.classList.add("open");
  document.getElementById("closeModalBtn").onclick = () => modal.classList.remove("open");
  document.getElementById("submitVisitBtn").onclick = async () => {
    if (!state.token) {
      toast("Sign in on the Profile tab to save your visit plan");
      modal.classList.remove("open");
      switchTab("profile");
      return;
    }
    try {
      await api("/api/visits", {
        method: "POST",
        body: JSON.stringify({
          churchId: c.id,
          visitDate: document.getElementById("visitDate").value,
          guests: Number(document.getElementById("visitGuests").value) || 1,
          notes: document.getElementById("visitNotes").value
        })
      });
      toast("Visit planned for " + c.name + "!");
      modal.classList.remove("open");
    } catch (e) { toast(e.message); }
  };
}

async function toggleFavorite(churchId) {
  if (!state.token) {
    toast("Sign in on Profile tab to save favorites");
    switchTab("profile");
    return;
  }
  const saved = state.favorites.has(churchId);
  try {
    if (saved) {
      await api(`/api/favorites/${churchId}`, { method: "DELETE" });
      state.favorites.delete(churchId);
      toast("Removed from Saved");
    } else {
      await api(`/api/favorites/${churchId}`, { method: "POST" });
      state.favorites.add(churchId);
      toast("Saved to your favorites!");
    }
    loadHome();
    if (document.getElementById("tab-directory").classList.contains("active")) loadDirectory();
    if (document.getElementById("tab-saved").classList.contains("active")) loadSavedAndVisits();
  } catch (e) { toast(e.message); }
}

async function loadMetaAndHome() {
  const [meta, featured, resources] = await Promise.all([
    api("/api/meta"),
    api("/api/churches?featured=1&limit=6"),
    api("/api/resources")
  ]);
  state.meta = meta;
  document.getElementById("statChurches").textContent = meta.stats.churchesCount;
  document.getElementById("statAreas").textContent = meta.stats.areasCount;

  const homeAreas = document.getElementById("homeAreaChips");
  homeAreas.innerHTML = meta.areas.slice(0, 10).map((a) =>
    `<button class="chip" data-pick-area="${a.area}">${a.area} (${a.count})</button>`
  ).join("");

  const dirArea = document.getElementById("dirArea");
  dirArea.innerHTML = `<option value="All">All DFW Cities</option>` + meta.areas.map((a) => `<option value="${a.area}">${a.area} (${a.count})</option>`).join("");
  const dirDenom = document.getElementById("dirDenom");
  dirDenom.innerHTML = `<option value="All">All Denominations</option>` + meta.denominations.map((d) => `<option value="${d.denomination}">${d.denomination}</option>`).join("");

  const cats = ["All", ...meta.categories.map((c) => c.category)];
  document.getElementById("dirCategoryChips").innerHTML = cats.map((c) =>
    `<button class="chip ${c === "All" ? "active" : ""}" data-cat="${c}">${c}</button>`
  ).join("");

  const quickTags = ["Bilingual", "Family", "Youth", "Worship", "Prayer", "Outreach", "Contemporary", "Small Groups"];
  document.getElementById("dirTagChips").innerHTML = quickTags.map((t) =>
    `<button class="chip" data-tag="${t}">#${t}</button>`
  ).join("");

  document.getElementById("featuredChurches").innerHTML = featured.churches.map(renderChurchCard).join("");
  document.getElementById("resourcesGrid").innerHTML = resources.resources.map((r) => `
    <article class="card">
      <div class="card-top">
        <div class="card-title">${r.title}</div>
        <span class="badge badge-gold">${r.category}</span>
      </div>
      <div class="meta-line">${r.speaker} · ${r.duration} · 📖 ${r.scripture}</div>
      <div class="desc">${r.summary}</div>
    </article>
  `).join("");
}

async function loadHome() {
  const featured = await api("/api/churches?featured=1&limit=6");
  document.getElementById("featuredChurches").innerHTML = featured.churches.map(renderChurchCard).join("");
}

async function loadDirectory() {
  const p = new URLSearchParams({ limit: "60" });
  if (state.filters.q) p.set("q", state.filters.q);
  if (state.filters.area !== "All") p.set("area", state.filters.area);
  if (state.filters.category !== "All") p.set("category", state.filters.category);
  if (state.filters.denomination !== "All") p.set("denomination", state.filters.denomination);
  if (state.filters.tag) p.set("tag", state.filters.tag);
  const data = await api("/api/churches?" + p.toString());
  document.getElementById("dirCount").textContent = `Showing ${data.churches.length} of ${data.total} verified DFW listings`;
  document.getElementById("directoryGrid").innerHTML = data.churches.length
    ? data.churches.map(renderChurchCard).join("")
    : `<div class="card"><p class="desc">No listings matched those filters. Try clearing a filter.</p></div>`;
}

async function loadEvents() {
  const { events } = await api("/api/events");
  document.getElementById("eventsGrid").innerHTML = events.map((e) => `
    <article class="card">
      <div class="card-top">
        <div>
          <div class="card-title">${e.title}</div>
          <div class="meta-line">⛪ ${e.church_name} · 📍 ${e.area}</div>
        </div>
        <span class="badge">${e.category}</span>
      </div>
      <div class="meta-line">📅 ${e.event_date} · 🕒 ${e.event_time}</div>
      <div class="desc">${e.description}</div>
      <div class="card-actions" style="align-items:center; justify-content:space-between;">
        <span class="meta-line"><strong>${e.rsvp_count}</strong> attending</span>
        <button class="btn ${e.rsvped ? "btn-soft" : "btn-primary"}" data-rsvp="${e.id}">${e.rsvped ? "✓ Going" : "RSVP Free"}</button>
      </div>
    </article>
  `).join("");
}

async function loadPrayers() {
  const { prayers } = await api("/api/prayers");
  document.getElementById("prayersGrid").innerHTML = prayers.map((p) => `
    <article class="card">
      <div class="card-top">
        <div class="meta-line"><strong>${p.author_name}</strong> · 📍 ${p.area}</div>
        <span class="badge">${p.category}</span>
      </div>
      <div class="desc">${p.request_text}</div>
      <div class="card-actions" style="align-items:center; justify-content:space-between;">
        <span class="meta-line">🙏 <strong>${p.pray_count}</strong> believers prayed</span>
        <button class="btn btn-soft" data-pray="${p.id}">🙏 I Prayed</button>
      </div>
    </article>
  `).join("");
}

async function loadSavedAndVisits() {
  const savedEl = document.getElementById("savedContent");
  const visitsEl = document.getElementById("visitsContent");
  if (!state.token) {
    savedEl.innerHTML = `<div class="card"><p class="desc">Sign in on the Profile tab to sync your saved churches and Sunday visit plans.</p></div>`;
    visitsEl.innerHTML = "";
    return;
  }
  const [favs, visits] = await Promise.all([api("/api/favorites"), api("/api/visits")]);
  state.favorites = new Set(favs.favorites.map((c) => c.id));
  savedEl.innerHTML = favs.favorites.length
    ? favs.favorites.map(renderChurchCard).join("")
    : `<div class="card"><p class="desc">No saved churches yet. Tap ♡ Save on any listing in the Directory.</p></div>`;
  visitsEl.innerHTML = visits.visits.length
    ? visits.visits.map((v) => `
      <article class="card">
        <div class="card-title">${v.church_name}</div>
        <div class="meta-line">📅 ${v.visit_date} · 👥 ${v.guests} guest(s) · 📍 ${v.church_area}</div>
        <div class="meta-line">🕒 ${v.church_times}</div>
        ${v.notes ? `<div class="desc">Notes: ${v.notes}</div>` : ""}
      </article>
    `).join("")
    : `<div class="card"><p class="desc">No Sunday visits planned yet.</p></div>`;
}

function renderAuth() {
  const loggedOut = document.getElementById("authLoggedOut");
  const loggedIn = document.getElementById("authLoggedIn");
  const heading = document.getElementById("authHeading");
  if (state.token && state.user) {
    loggedOut.style.display = "none";
    loggedIn.style.display = "block";
    heading.textContent = "Welcome, " + state.user.name;
    document.getElementById("profileInfo").textContent = `${state.user.email} · Role: ${state.user.role} · Home Area: ${state.user.home_area || "DFW"}`;
  } else {
    loggedOut.style.display = "block";
    loggedIn.style.display = "none";
    heading.textContent = "Sign In to Sync Favorites & Visits";
  }
}

async function runVoiceCommand(transcript) {
  if (!transcript.trim()) return;
  const replyEl = document.getElementById("voiceReply");
  replyEl.style.display = "block";
  replyEl.textContent = "Thinking...";
  try {
    const res = await api("/api/voice/command", {
      method: "POST",
      body: JSON.stringify({ transcript })
    });
    replyEl.textContent = "🎙️ " + res.spokenResponse;
    if ("speechSynthesis" in window) {
      try { window.speechSynthesis.speak(new SpeechSynthesisUtterance(res.spokenResponse)); } catch {}
    }
    if (res.action?.type === "filter_directory") {
      state.filters.area = res.action.filters.area || "All";
      state.filters.denomination = res.action.filters.denomination || "All";
      state.filters.category = res.action.filters.category || "All";
      state.filters.tag = res.action.filters.tag || "";
      document.getElementById("dirArea").value = state.filters.area;
      document.getElementById("dirDenom").value = state.filters.denomination;
      setTimeout(() => switchTab("directory"), 700);
    } else if (res.action?.tab) {
      setTimeout(() => switchTab(res.action.tab), 700);
    }
  } catch (e) {
    replyEl.textContent = "Error: " + e.message;
  }
}

// Event delegation
document.addEventListener("click", async (e) => {
  const navBtn = e.target.closest("[data-tab],[data-nav]");
  if (navBtn) switchTab(navBtn.dataset.tab || navBtn.dataset.nav);

  const areaPick = e.target.closest("[data-pick-area]");
  if (areaPick) {
    state.filters.area = areaPick.dataset.pickArea;
    document.getElementById("dirArea").value = state.filters.area;
    switchTab("directory");
  }

  const catBtn = e.target.closest("[data-cat]");
  if (catBtn) {
    document.querySelectorAll("[data-cat]").forEach((b) => b.classList.remove("active"));
    catBtn.classList.add("active");
    state.filters.category = catBtn.dataset.cat;
    loadDirectory();
  }

  const tagBtn = e.target.closest("[data-tag]");
  if (tagBtn) {
    const t = tagBtn.dataset.tag;
    state.filters.tag = state.filters.tag === t ? "" : t;
    document.querySelectorAll("[data-tag]").forEach((b) => b.classList.toggle("active", b.dataset.tag === state.filters.tag));
    loadDirectory();
  }

  const openChurch = e.target.closest("[data-open-church]");
  if (openChurch) openChurchModal(Number(openChurch.dataset.openChurch));

  const favBtn = e.target.closest("[data-toggle-fav]");
  if (favBtn) toggleFavorite(Number(favBtn.dataset.toggleFav));

  const rsvpBtn = e.target.closest("[data-rsvp]");
  if (rsvpBtn) {
    if (!state.token) { toast("Sign in to RSVP"); switchTab("profile"); return; }
    try {
      await api(`/api/events/${rsvpBtn.dataset.rsvp}/rsvp`, { method: "POST" });
      loadEvents();
      toast("RSVP updated!");
    } catch (err) { toast(err.message); }
  }

  const prayBtn = e.target.closest("[data-pray]");
  if (prayBtn) {
    await api(`/api/prayers/${prayBtn.dataset.pray}/pray`, { method: "POST" });
    loadPrayers();
    toast("Thank you for praying!");
  }

  const seg = e.target.closest(".seg-btn");
  if (seg) {
    document.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
    seg.classList.add("active");
    document.getElementById("sub-events").style.display = seg.dataset.sub === "events" ? "block" : "none";
    document.getElementById("sub-prayer").style.display = seg.dataset.sub === "prayer" ? "block" : "none";
  }

  const sample = e.target.closest(".voice-sample");
  if (sample) {
    document.getElementById("voiceInput").value = sample.textContent;
    runVoiceCommand(sample.textContent);
  }
});

document.getElementById("dirSearch").addEventListener("input", (e) => {
  state.filters.q = e.target.value;
  loadDirectory();
});
document.getElementById("dirArea").addEventListener("change", (e) => {
  state.filters.area = e.target.value;
  loadDirectory();
});
document.getElementById("dirDenom").addEventListener("change", (e) => {
  state.filters.denomination = e.target.value;
  loadDirectory();
});

document.getElementById("submitPrayerBtn").onclick = async () => {
  const txt = document.getElementById("prayerText").value.trim();
  if (txt.length < 5) return toast("Please enter a prayer request");
  try {
    await api("/api/prayers", {
      method: "POST",
      body: JSON.stringify({
        requestText: txt,
        area: document.getElementById("prayerArea").value,
        category: document.getElementById("prayerCat").value,
        isAnonymous: document.getElementById("prayerAnon").checked
      })
    });
    document.getElementById("prayerText").value = "";
    loadPrayers();
    toast("Prayer request posted!");
  } catch (e) { toast(e.message); }
};

async function doLogin(email, password) {
  try {
    const res = await api("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
    state.token = res.token;
    state.user = res.user;
    localStorage.setItem("urdfw_token", res.token);
    localStorage.setItem("urdfw_user", JSON.stringify(res.user));
    const favs = await api("/api/favorites");
    state.favorites = new Set(favs.favorites.map((c) => c.id));
    renderAuth();
    toast("Signed in as " + res.user.name);
  } catch (e) { toast(e.message); }
}

document.getElementById("loginBtn").onclick = () =>
  doLogin(document.getElementById("loginEmail").value, document.getElementById("loginPass").value);
document.getElementById("demoLoginBtn").onclick = () =>
  doLogin("member@upperroomdfw.com", "UpperRoomDFW2026!");
document.getElementById("logoutBtn").onclick = () => {
  state.token = ""; state.user = null; state.favorites.clear();
  localStorage.removeItem("urdfw_token"); localStorage.removeItem("urdfw_user");
  renderAuth(); toast("Signed out");
};

document.getElementById("topVoiceBtn").onclick = () => switchTab("profile");
document.getElementById("voiceSendBtn").onclick = () => runVoiceCommand(document.getElementById("voiceInput").value);
document.getElementById("voiceMicBtn").onclick = () => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return toast("Voice mic not supported in this browser; type your command below.");
  const rec = new SR();
  rec.lang = "en-US";
  rec.onresult = (ev) => {
    const t = ev.results[0][0].transcript;
    document.getElementById("voiceInput").value = t;
    runVoiceCommand(t);
  };
  rec.start();
  toast("Listening...");
};

document.getElementById("churchModal").addEventListener("click", (e) => {
  if (e.target.id === "churchModal") e.target.classList.remove("open");
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/mobile/sw.js").catch(() => {});
}

(async function init() {
  if (state.token) {
    try {
      const favs = await api("/api/favorites");
      state.favorites = new Set(favs.favorites.map((c) => c.id));
    } catch {
      state.token = ""; state.user = null;
    }
  }
  await loadMetaAndHome();
  renderAuth();
})();
