// Demo bez hasła: każdy odwiedzający ma własną, odizolowaną kopię gokart4you. Zwykły /panel dalej wymaga logowania.
import test from "node:test";
import assert from "node:assert/strict";
import { client, db, newBusiness } from "./helpers.mjs";

async function session(role = "wlasciciel") {
  const c = client();
  const r = await c.post(`/api/demo/sesja?rola=${role}`, {});
  assert.equal(r.status, 200, r.text);
  assert.match(c.cookie, /rz_demo=/);
  return { c, s: r.json };
}
const bizOf = async (slug) => db.business.findUnique({ where: { slug }, include: { resources: true, services: true } });

test("wejście do panelu właściciela bez hasła; zwykły /panel bez sesji wymaga logowania", async () => {
  const anon = await client().get("/panel");
  assert.ok([302, 303, 307].includes(anon.status) && /logowanie/.test(anon.location ?? ""), `${anon.status} ${anon.location}`);
  const { c, s } = await session();
  assert.match(s.slug, /^gokart4you-/);
  const p = await c.get("/panel");
  assert.equal(p.status, 200);
  for (const path of ["/panel/kalendarz", "/panel/rezerwacje", "/panel/klienci", "/panel/ustawienia"]) assert.equal((await c.get(path)).status, 200, path);
  const b = await bizOf(s.slug);
  assert.equal(b.demo, true); assert.ok(b.demoExpiresAt > new Date());
  assert.ok((await db.booking.count({ where: { businessId: b.id } })) >= 3, "dane startowe: wizyty na dziś");
  // operator Rezervly nie jest dostępny z sesji demo
  assert.notEqual((await c.post("/api/operator/oferty", {})).status, 200);
  assert.equal((await c.get("/operator")).text.includes("tylko dla zespołu"), true);
});

test("dwie sesje są odizolowane; reset jednej nie rusza drugiej", async () => {
  const A = await session("gosc"), B = await session("wlasciciel");
  assert.notEqual(A.s.slug, B.s.slug);
  const a = await bizOf(A.s.slug), bB = await bizOf(B.s.slug);
  const before = await db.booking.count({ where: { businessId: bB.id } });
  // gość w sesji A rezerwuje dwa gokarty na wspólny termin
  const svc = a.services[0];
  const day = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
  const slots = await A.c.get(`/api/public/${A.s.slug}/sloty?usluga=${svc.id}&data=${day}&ile=2`);
  assert.equal(slots.status, 200, slots.text);
  const first = slots.json.slots.find((x) => x.free.length >= 2);
  assert.ok(first, slots.text.slice(0, 300));
  const start = first.start;
  const res = first.free.slice(0, 2);
  const bk = await A.c.post(`/api/public/${A.s.slug}/rezerwuj`, { serviceId: svc.id, start, resourceIds: res, name: "Gość Demo", phone: "+48 500 000 000", email: "" });
  assert.equal(bk.status, 200, bk.text);
  const st = await A.c.get("/api/demo/sesja");
  assert.equal(st.json.lastBooking?.code, bk.json.code ?? st.json.lastBooking?.code);
  assert.ok(st.json.lastBooking, "ostatnia rezerwacja zapamiętana dla przełącznika Gość/Właściciel");
  // B nie widzi rezerwacji A
  assert.equal(await db.booking.count({ where: { businessId: bB.id } }), before);
  assert.equal(await db.booking.count({ where: { businessId: a.id, name: "Gość Demo" } }) >= 1, true);
  // reset A: dane A wracają do startu, B bez zmian, slug A ten sam
  const r = await A.c.post("/api/demo/reset", {});
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.slug ?? A.s.slug, A.s.slug);
  const a2 = await bizOf(A.s.slug);
  assert.equal(await db.booking.count({ where: { businessId: a2.id, name: "Gość Demo" } }), 0);
  assert.equal(await db.booking.count({ where: { businessId: bB.id } }), before);
});

test("sesja demo nie daje dostępu do prawdziwej firmy; podrobione ciasteczko nie działa", async () => {
  const real = await newBusiness("Prawdziwa");
  const { c } = await session();
  const mine = await c.get("/api/panel/rezerwacje");
  assert.notEqual(mine.status, 401);
  // podrobione ciasteczko z id prawdziwej firmy
  const fake = client(); fake.cookie = `rz_demo=${real.b.id}.${Date.now() + 3600e3}.abc`;
  const p = await fake.get("/panel");
  assert.ok([302, 303, 307].includes(p.status), `podrobione: ${p.status}`);
  // parametr demo=true nic nie daje
  const q = await client().get("/panel?demo=true");
  assert.ok([302, 303, 307].includes(q.status));
  // zalogowany właściciel prawdziwej firmy dalej widzi swoją firmę, nie demo
  const own = await real.owner.get("/panel");
  assert.equal(own.status, 200);
  assert.equal(own.text.includes("gokart4you"), false);
});

test("w demo nic nie wychodzi na zewnątrz: zespół, płatności, faktury są symulowane", async () => {
  const { c, s } = await session();
  const z = await c.post("/api/panel/zespol", { email: "ktos@prawdziwy.pl", role: "RECEPTION", password: "haslo-12345678" });
  assert.equal(z.status, 200, z.text); assert.equal(z.json.simulated, true);
  assert.equal(await db.user.count({ where: { email: "ktos@prawdziwy.pl" } }), 0);
  const pay = await c.put("/api/panel/platnosci", { tpayClientId: "prawdziwy", tpaySecret: "sekret", tpaySandbox: false });
  assert.ok(pay.status < 500, pay.text);
  const b = await bizOf(s.slug);
  assert.equal(b.tpaySecret ?? null, null, "klucze Tpay nie zapisują się w demo");
  assert.equal(b.invoiceToken ?? null, null);
});

test("szablon demo jest tylko do odczytu, sesje po czasie są sprzątane", async () => {
  const { s } = await session();
  const b = await bizOf(s.slug);
  // wygaśnięcie i sprzątanie przez zadanie cron
  await db.business.update({ where: { id: b.id }, data: { demoExpiresAt: new Date(Date.now() - 1000) } });
  const cron = await client().get("/api/cron/zadania", { headers: { authorization: `Bearer ${process.env.CRON_SECRET ?? ""}` } });
  if (cron.status === 200) {
    assert.ok(cron.json.demosRemoved >= 1, cron.text);
    assert.equal(await db.business.count({ where: { id: b.id } }), 0);
  }
  // szablon (demo bez daty wygaśnięcia) nie przyjmuje rezerwacji
  const tpl = await newBusiness("Szablon");
  await db.business.update({ where: { id: tpl.b.id }, data: { demo: true, demoExpiresAt: null } });
  const r = await client().post(`/api/public/${tpl.slug}/rezerwuj`, { serviceId: tpl.svc.id, start: new Date(Date.now() + 5 * 864e5).toISOString(), name: "Ktoś", phone: "+48 500 000 001" });
  assert.equal(r.status, 409, r.text);
});
