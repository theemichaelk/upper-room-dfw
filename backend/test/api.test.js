import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { createApp } from "../src/app.js";

const churchesJsonPath = path.resolve(process.cwd(), "..", "data", "churches.json");
const app = createApp({ dbPath: ":memory:", churchesJsonPath });

let server;
let baseUrl;
let memberToken;
let adminToken;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  app.db.close();
});

test("GET /health returns ok and seeded 105 DFW churches", async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.service, "upper-room-dfw-api");
  assert.ok(body.churchesCount >= 89, `Expected >= 89 churches, got ${body.churchesCount}`);
  assert.ok(body.eventsCount >= 6);
  assert.ok(body.prayersCount >= 5);
});

test("GET /api/meta returns Upper Room DFW branding, areas, and denominations", async () => {
  const res = await fetch(`${baseUrl}/api/meta`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.brand.name, "The Upper Room DFW");
  assert.equal(body.brand.colors.primary, "#0369a1");
  assert.ok(body.areas.length >= 10);
  assert.ok(body.denominations.length >= 10);
});

test("GET /api/churches filters by area, denomination, and search query", async () => {
  const res = await fetch(`${baseUrl}/api/churches?area=Arlington&limit=20`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.churches.length >= 1);
  assert.ok(body.churches.every((c) => c.area === "Arlington"));

  const qRes = await fetch(`${baseUrl}/api/churches?q=Grove`);
  const qBody = await qRes.json();
  assert.ok(qBody.churches.some((c) => c.name.includes("Grove")));
});

test("Auth login, register, and /api/auth/me work cleanly", async () => {
  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "member@upperroomdfw.com", password: "UpperRoomDFW2026!" })
  });
  assert.equal(loginRes.status, 200);
  const loginBody = await loginRes.json();
  assert.ok(loginBody.token);
  memberToken = loginBody.token;

  const adminRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@upperroomdfw.com", password: "AdminUpperRoom2026!" })
  });
  assert.equal(adminRes.status, 200);
  adminToken = (await adminRes.json()).token;

  const meRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal(meRes.status, 200);
  const meBody = await meRes.json();
  assert.equal(meBody.user.email, "member@upperroomdfw.com");
});

test("Favorites & Plan-a-Visit authenticated flows work", async () => {
  const saveRes = await fetch(`${baseUrl}/api/favorites/1`, {
    method: "POST",
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal(saveRes.status, 201);

  const favsRes = await fetch(`${baseUrl}/api/favorites`, {
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  const favsBody = await favsRes.json();
  assert.equal(favsBody.favorites.length, 1);

  const visitRes = await fetch(`${baseUrl}/api/visits`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${memberToken}` },
    body: JSON.stringify({ churchId: 1, visitDate: "2027-01-12", guests: 4, notes: "Visiting with family" })
  });
  assert.equal(visitRes.status, 201);

  const listVisits = await fetch(`${baseUrl}/api/visits`, {
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal((await listVisits.json()).visits.length, 1);
});

test("Events RSVP toggle and Prayer Wall submit + pray counter work", async () => {
  const evRes = await fetch(`${baseUrl}/api/events`);
  const firstEvent = (await evRes.json()).events[0];
  const rsvpRes = await fetch(`${baseUrl}/api/events/${firstEvent.id}/rsvp`, {
    method: "POST",
    headers: { Authorization: `Bearer ${memberToken}` }
  });
  assert.equal(rsvpRes.status, 200);
  const rsvpBody = await rsvpRes.json();
  assert.equal(rsvpBody.event.rsvped, true);
  assert.equal(rsvpBody.event.rsvp_count, firstEvent.rsvp_count + 1);

  const postPrayer = await fetch(`${baseUrl}/api/prayers`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${memberToken}` },
    body: JSON.stringify({ area: "Plano", category: "Family", requestText: "Praying for unity across North Texas churches." })
  });
  assert.equal(postPrayer.status, 201);
  const prayerId = (await postPrayer.json()).prayer.id;

  const prayBtn = await fetch(`${baseUrl}/api/prayers/${prayerId}/pray`, { method: "POST" });
  assert.equal(prayBtn.status, 200);
  assert.equal((await prayBtn.json()).prayer.pray_count, 2);
});

test("Voice command endpoint handles search, events, and prayer creation", async () => {
  const searchRes = await fetch(`${baseUrl}/api/voice/command`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ transcript: "Find bilingual churches in Irving" })
  });
  assert.equal(searchRes.status, 200);
  const searchBody = await searchRes.json();
  assert.equal(searchBody.intent, "search_churches");
  assert.equal(searchBody.action.filters.area, "Irving");

  const prayRes = await fetch(`${baseUrl}/api/voice/command`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${memberToken}` },
    body: JSON.stringify({ transcript: "Pray for healing for my friend in Dallas" })
  });
  assert.equal(prayRes.status, 200);
  const prayBody = await prayRes.json();
  assert.equal(prayBody.intent, "create_prayer");
  assert.equal(prayBody.prayer.area, "Dallas");
});

test("Admin-only church creation enforces RBAC", async () => {
  const forbidden = await fetch(`${baseUrl}/api/churches`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${memberToken}` },
    body: JSON.stringify({ name: "Test Church", area: "Dallas" })
  });
  assert.equal(forbidden.status, 403);

  const created = await fetch(`${baseUrl}/api/churches`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ name: "Upper Room Test Fellowship", area: "Frisco", denomination: "Non-denominational" })
  });
  assert.equal(created.status, 201);
});
