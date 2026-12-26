// Macierz ról i izolacja firm (pkt 1.2 instrukcji).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { addRole, client, db, futureSlot, newBusiness, serverLog } from "./helpers.mjs";

let A, B, roles;
before(async () => {
  A = await newBusiness("A");
  B = await newBusiness("B");
  roles = { OWNER: { c: A.owner } };
  for (const r of ["RECEPTION", "STAFF", "ACCOUNTING"]) roles[r] = await addRole(A, r);
});
after(() => db.$disconnect());

// strona → kto ma dostęp (reszta ma przekierowanie)
const PAGES = {
  "/panel": ["OWNER", "RECEPTION", "STAFF"],
  "/panel/rezerwacje": ["OWNER", "RECEPTION"],
  "/panel/kalendarz": ["OWNER", "RECEPTION"],
  "/panel/klienci": ["OWNER", "RECEPTION"],
  "/panel/bony": ["OWNER", "RECEPTION"],
  "/panel/sprzedaz": ["OWNER", "RECEPTION"],
  "/panel/blokady": ["OWNER", "RECEPTION"],
  "/panel/finanse": ["OWNER", "ACCOUNTING"],
  "/panel/rozliczenia": ["OWNER", "ACCOUNTING"],
  "/panel/faktury": ["OWNER", "ACCOUNTING"],
  "/panel/raporty": ["OWNER", "ACCOUNTING"],
  "/panel/historia": ["OWNER"],
  "/panel/kody": ["OWNER"],
  "/panel/ustawienia": ["OWNER"],
  "/panel/zespol": ["OWNER"],
  "/panel/pomoc": ["OWNER", "RECEPTION", "STAFF", "ACCOUNTING"],
  "/panel/wydruk": ["OWNER", "RECEPTION"],
};

test("macierz ról: strony panelu", async () => {
  const bad = [];
  for (const [path, allowed] of Object.entries(PAGES)) {
    for (const [role, { c }] of Object.entries(roles)) {
      const r = await c.get(path);
      const okNow = r.status === 200;
      if (okNow !== allowed.includes(role)) bad.push(`${role} ${path} → ${r.status}`);
    }
  }
  assert.deepEqual(bad, []);
});

test("macierz ról: API zapisu", async () => {
  const cases = [
    ["POST", "/api/panel/sprzedaz", { product: "Woda", qty: 1, amount: 500, method: "CASH" }, ["OWNER", "RECEPTION"]],
    ["POST", "/api/panel/rozliczenia", {}, ["OWNER", "ACCOUNTING"]],
    ["PUT", "/api/panel/firma", { welcome: "Hej" }, ["OWNER"]],
    ["POST", "/api/panel/kody", { code: "T" + Date.now().toString(36).toUpperCase(), percent: 5 }, ["OWNER"]],
    ["GET", "/api/panel/raport?miesiac=2026-12", undefined, ["OWNER", "ACCOUNTING"]],
    ["GET", "/api/panel/szukaj?q=Kowalska", undefined, ["OWNER", "RECEPTION"]],
    ["GET", "/api/panel/sloty?usluga=x&data=2027-01-04", undefined, ["OWNER", "RECEPTION"]],
    ["GET", "/api/panel/rezerwacje/NIEMA1", undefined, ["OWNER", "RECEPTION"]],
  ];
  const bad = [];
  for (const [m, path, data, allowed] of cases) {
    for (const [role, { c }] of Object.entries(roles)) {
      const r = m === "GET" ? await c.get(path) : m === "PUT" ? await c.put(path, data) : await c.post(path, data);
      // dostęp = nie 401/403 (np. rozliczenie świeżej firmy zwraca 400 „nie ma czego rozliczać”, ale rola ma prawo)
      const okNow = ![401, 403].includes(r.status) && r.status < 500;
      if (okNow !== allowed.includes(role)) bad.push(`${role} ${m} ${path} → ${r.status}`);
    }
  }
  assert.deepEqual(bad, []);
});

test("izolacja: firma B nie widzi ani nie zmienia danych firmy A", async () => {
  const r = await A.owner.post("/api/panel/rezerwacje", { serviceId: A.svc.id, start: futureSlot(), name: "Klient A", phone: "600100200" });
  assert.equal(r.status, 200, r.text);
  const bk = await db.booking.findFirst({ where: { businessId: A.b.id }, orderBy: { createdAt: "desc" } });
  const sale = await db.sale.findFirst({ where: { businessId: A.b.id } });
  const v = await A.owner.post("/api/panel/bony", { kind: "AMOUNT", amount: 5000, buyerName: "Kupujący A", method: "CASH" });
  const voucher = await db.voucher.findFirst({ where: { businessId: A.b.id } });
  assert.ok(voucher, v.text);
  const s = await A.owner.post("/api/panel/rozliczenia");
  const settlement = await db.settlement.findFirst({ where: { businessId: A.b.id } });

  const attempts = [
    ["page", await B.owner.get(`/panel/rezerwacje/${bk.id}`)],
    ["page", await B.owner.get(`/panel/rozliczenia/${settlement?.id ?? "x"}`)],
    ["api", await B.owner.get(`/api/panel/rezerwacje/${bk.id}`)],
    ["api", await B.owner.get(`/api/panel/rezerwacje/${bk.code}`)],
    ["api", await B.owner.get(`/api/panel/sloty?usluga=${A.svc.id}&data=2027-01-04`)],
    ["api", await B.owner.patch(`/api/panel/rezerwacje/${bk.id}`, { status: "CANCELLED" })],
    ["api", await B.owner.patch(`/api/panel/rezerwacje/${bk.id}`, { action: "pay", method: "CASH" })],
    ["api", await B.owner.del(`/api/panel/sprzedaz?id=${sale?.id ?? "x"}`)],
    ["api", await B.owner.del(`/api/panel/bony/${voucher.id}`)],
    ["api", await B.owner.post("/api/panel/faktury", { kind: "booking", id: bk.id })],
    ["api", await B.owner.post("/api/panel/rezerwacje", { serviceId: A.svc.id, start: futureSlot(), name: "Obcy", phone: "600100201" })],
    ["api", await B.owner.post("/api/panel/rezerwacje", { serviceId: B.svc.id, resourceIds: [A.res[0].id, A.res[1].id], start: futureSlot(), name: "Obcy", phone: "600100202" })],
  ];
  for (const [kind, r] of attempts) assert.ok(kind === "page" ? r.status !== 200 || !r.text.includes("Klient A") : r.status >= 400, `${kind} ${r.status} ${r.text.slice(0, 120)}`);
  assert.deepEqual(JSON.parse((await B.owner.get("/api/panel/szukaj?q=Klient")).text).list, [], "wyszukiwarka widzi tylko swoją firmę");
  const after = await db.booking.findUnique({ where: { id: bk.id } });
  assert.equal(after.status, bk.status);
  assert.equal(after.paidAt, null);
  assert.equal((await db.voucher.findUnique({ where: { id: voucher.id } })).status, voucher.status);
  // historia i log powiadomień firmy B nie zawierają wpisów A
  const hist = await B.owner.get("/panel/historia?tab=powiadomienia");
  assert.ok(!hist.text.includes("Klient A"));
});

test("sesje: odebranie roli i wyłączenie konta wylogowuje", async () => {
  const rec = roles.RECEPTION;
  assert.equal((await rec.c.get("/panel/rezerwacje")).status, 200);
  const u = await db.user.findUnique({ where: { email: rec.email } });
  const r = await A.owner.patch(`/api/panel/zespol/${u.id}`, { role: "STAFF" });
  assert.equal(r.status, 200, r.text);
  const after = await rec.c.get("/panel/rezerwacje");
  assert.notEqual(after.status, 200);
  assert.match(after.location ?? "", /logowanie/);
  const api = await rec.c.post("/api/panel/sprzedaz", { product: "X", qty: 1, amount: 100, method: "CASH" });
  assert.equal(api.status, 401);
});

test("sesje: stare ciasteczko po zmianie hasła nie działa", async () => {
  const acc = roles.ACCOUNTING;
  const u = await db.user.findUnique({ where: { email: acc.email } });
  const old = acc.c.cookie;
  await A.owner.patch(`/api/panel/zespol/${u.id}`, { password: "nowe-haslo-456" });
  const c = client(); c.cookie = old;
  assert.equal((await c.post("/api/panel/rozliczenia")).status, 401);
});

test("reset hasła: link jednorazowy, stare sesje wylogowane, treść ukryta w historii", async () => {
  const other = client();
  assert.equal((await other.post("/api/auth/logowanie", { email: A.email, haslo: "haslo-szefa-123" })).status, 200);
  const r = await client().post("/api/auth/reset", { email: A.email });
  assert.equal(r.status, 200);
  const none = await client().post("/api/auth/reset", { email: "nie-ma-takiego@test.local" });
  assert.equal(none.status, 200, "ta sama odpowiedź dla nieistniejącego konta");
  await new Promise((s) => setTimeout(s, 300));
  const links = [...serverLog().matchAll(/\[mail:test\] link: (\S+\/reset\/nowe\?t=(\S+))/g)];
  assert.ok(links.length, "link w logu serwera (tylko poza produkcją)");
  const token = links.at(-1)[2];
  const c = client();
  const set = await c.post("/api/auth/reset/nowe", { token, haslo: "zupelnie-nowe-789" });
  assert.equal(set.status, 200, set.text);
  assert.equal((await c.get("/panel/ustawienia")).status, 200, "nowa sesja działa");
  assert.equal((await client().post("/api/auth/reset/nowe", { token, haslo: "jeszcze-inne-000" })).status, 410, "drugi raz ten sam link");
  assert.notEqual((await other.get("/panel/ustawienia")).status, 200, "stara sesja wylogowana");
  assert.equal((await A.owner.get("/panel/ustawienia")).status === 200, false, "pierwotna sesja szefa też");
  A.owner = c;
  const log = await db.notificationLog.findFirst({ where: { businessId: A.b.id, subject: { contains: "hasło" } } });
  assert.ok(log && !log.body.includes("reset/nowe"), "link nie trafia do historii firmy");
});

test("wspólny limit logowania (tabela RateHit)", async () => {
  const c = client();
  let last = 0;
  for (let i = 0; i < 12; i++) last = (await c.post("/api/auth/logowanie", { email: B.email, haslo: "zle-haslo" }, { ip: "203.0.113.9" })).status;
  assert.equal(last, 429);
  const rows = await db.rateHit.count({ where: { key: { startsWith: "login" } } });
  assert.ok(rows > 0);
});
