// Founding Partners: tryby strony, zgłoszenia, licznik pięciu miejsc. Nigdy sześciu przyjętych.
import test from "node:test";
import assert from "node:assert/strict";
import { client, db, uniq } from "./helpers.mjs";

const op = client();
let ready = false;
async function operator() {
  if (ready) return op;
  const r = await op.post("/api/auth/rejestracja", { firma: "The Domain", email: "operator@rezervly.test", haslo: "haslo-operatora-123" });
  if (r.status !== 200) assert.equal((await op.post("/api/auth/logowanie", { email: "operator@rezervly.test", haslo: "haslo-operatora-123" })).status, 200);
  ready = true; return op;
}
const setMode = async (d) => { const r = await (await operator()).patch("/api/operator/premiera", d); assert.equal(r.status, 200, r.text); };
const lead = (o = {}) => ({ kind: "FOUNDING", name: "Ola Test", company: `Escape ${uniq()}`, email: `ola-${uniq()}@test.local`, noWebsite: true, idempotencyKey: `k-${uniq()}-${uniq()}`, ...o });
const offer = (o = {}) => ({ company: `Tor ${uniq()}`, contact: "Ola", email: `o-${uniq()}@test.local`, industry: "inne", days: 14, program: "FOUNDING",
  versions: [{ key: "a", name: "Pilotaż", setup: 100000, monthly: 50000, months: 6, features: [] }], ...o });
async function accepted() {
  const o = await (await operator()).post("/api/operator/oferty", offer());
  assert.equal(o.status, 200, o.text);
  const a = await client().post("/api/zamowienia/akceptuj", { token: o.json.token, key: "a", name: "Ola", terms: true });
  return { token: o.json.token, a };
}
const pay = (token, orderId) => client().post("/api/zamowienia/test-oplata", { token, orderId });
async function resetSeats() {
  await db.partnerSeat.deleteMany({});
  await db.launchConfig.update({ where: { id: "main" }, data: { mode: "FOUNDING_PARTNERS", seatsTotal: 5, formOpen: true, holdHours: 72 } });
}

test("stan publiczny: domyślnie Founding Partners, warunki niezatwierdzone są ukryte, sprzedaż zamknięta", async () => {
  await resetSeats();
  const s = await client().get("/api/premiera");
  assert.equal(s.status, 200, s.text);
  assert.equal(s.json.mode, "FOUNDING_PARTNERS");
  assert.equal(s.json.seats.total, 5); assert.equal(s.json.seats.taken, 0);
  assert.equal(s.json.terms ?? null, null);
  assert.equal(s.json.salesOpen, false);
  // podgląd innego trybu tylko dla operatora
  assert.equal((await client().get("/api/premiera?podglad=WAITLIST")).json.mode, "FOUNDING_PARTNERS");
  assert.equal((await (await operator()).get("/api/premiera?podglad=WAITLIST")).json.mode, "WAITLIST");
  assert.equal((await client().patch("/api/operator/premiera", { mode: "PUBLIC_LAUNCH" })).status >= 400, true);
});

test("zgłoszenia: zapis, powtórka = to samo id, tryb listy odrzuca nabór, lista wymaga zgody", async () => {
  await resetSeats();
  const L = lead();
  const r1 = await client().post("/api/leads", L);
  assert.equal(r1.status, 201, r1.text);
  const r2 = await client().post("/api/leads", L);
  assert.equal(r2.status, 200); assert.equal(r2.json.id, r1.json.id);
  assert.equal(await db.lead.count({ where: { idemKey: L.idempotencyKey } }), 1);
  assert.equal(await db.job.count({ where: { kind: "mail", payload: { path: ["replyTo"], equals: L.email } } }), 1, "mail w kolejce, nie wysyłany od razu");
  await setMode({ mode: "WAITLIST" });
  // formularz otwarty przed zmianą trybu: powtórka tego samego zgłoszenia dalej dostaje swój wynik
  assert.equal((await client().post("/api/leads", L)).status, 200);
  const late = await client().post("/api/leads", lead());
  assert.equal(late.status, 409); assert.equal(late.json.mode, "WAITLIST");
  const w0 = await client().post("/api/leads", lead({ kind: "WAITLIST" }));
  assert.equal(w0.status, 422); assert.equal(w0.json.field, "waitlistConsent");
  const w1 = await client().post("/api/leads", lead({ kind: "WAITLIST", waitlistConsent: true }));
  assert.equal(w1.status, 201, w1.text);
  assert.equal((await db.lead.findUnique({ where: { id: w1.json.id } })).status, "WAITLIST");
  const c = await client().post("/api/leads", lead({ kind: "CONTACT", note: "Pytanie" }));
  assert.equal(c.status, 201, "kontakt działa niezależnie od naboru");
  // zgłoszenia nie zajmują miejsc
  assert.equal((await client().get("/api/premiera")).json.seats.taken, 0);
  await setMode({ mode: "FOUNDING_PARTNERS" });
});

test("operator prowadzi zgłoszenie: status, opiekun, notatka i historia", async () => {
  const r = await client().post("/api/leads", lead());
  const u = await (await operator()).patch(`/api/operator/zgloszenia/${r.json.id}`, { status: "QUALIFIED", owner: "kub", notes: "Dzwonić po 16", nextActionAt: new Date(Date.now() + 864e5).toISOString() });
  assert.equal(u.status, 200, u.text);
  const l = await db.lead.findUnique({ where: { id: r.json.id } });
  assert.equal(l.status, "QUALIFIED"); assert.equal(l.owner, "kub");
  assert.ok((await db.leadEvent.count({ where: { leadId: l.id } })) >= 2);
  assert.equal((await client().patch(`/api/operator/zgloszenia/${r.json.id}`, { status: "REJECTED" })).status >= 400, true);
});

test("miejsce zajmuje dopiero wpłata; pięć powtórzeń wpłaty = jedno miejsce", async () => {
  await resetSeats();
  const { token, a } = await accepted();
  assert.equal(a.status, 200, a.text);
  let s = (await client().get("/api/premiera")).json.seats;
  assert.equal(s.taken, 0); assert.equal(s.held, 1);
  const pays = await Promise.all([1, 2, 3, 4, 5].map(() => pay(token, a.json.orderId)));
  assert.ok(pays.every((p) => p.status === 200), pays.map((p) => p.status + p.text).join(" | "));
  s = (await client().get("/api/premiera")).json.seats;
  assert.equal(s.taken, 1); assert.equal(s.held, 0);
  assert.equal(await db.partnerSeat.count({ where: { status: "TAKEN" } }), 1);
});

test("dwie firmy na ostatnie miejsce: jedna dostaje, druga lista; po piątym tryb WAITLIST; nigdy sześciu", async () => {
  await resetSeats();
  for (let i = 0; i < 4; i++) { const { token, a } = await accepted(); assert.equal((await pay(token, a.json.orderId)).status, 200); }
  const o1 = await (await operator()).post("/api/operator/oferty", offer());
  const o2 = await (await operator()).post("/api/operator/oferty", offer());
  const [x, y] = await Promise.all([o1, o2].map((o) => client().post("/api/zamowienia/akceptuj", { token: o.json.token, key: "a", name: "Ola", terms: true })));
  const okOne = [x, y].filter((r) => r.status === 200);
  assert.equal(okOne.length, 1, `${x.status} ${x.text} | ${y.status} ${y.text}`);
  const lost = [x, y].find((r) => r.status !== 200);
  assert.equal(lost.status, 409); assert.match(lost.json.error, /finalizowane|zajęte/);
  const st = (await client().get("/api/premiera")).json;
  assert.equal(st.seats.held, 1); assert.equal(st.lastSeatPending, true);
  const win = x.status === 200 ? o1 : o2;
  assert.equal((await pay(win.json.token, okOne[0].json.orderId)).status, 200);
  const fin = (await client().get("/api/premiera")).json;
  assert.equal(fin.seats.taken, 5); assert.equal(fin.mode, "WAITLIST");
  assert.equal(await db.partnerSeat.count({ where: { status: "TAKEN" } }), 5);
  // szósta próba: oferta programu nie przejdzie nawet po ręcznym powrocie do naboru
  await setMode({ mode: "FOUNDING_PARTNERS" });
  const o6 = await (await operator()).post("/api/operator/oferty", offer());
  const six = await client().post("/api/zamowienia/akceptuj", { token: o6.json.token, key: "a", name: "Ola", terms: true });
  assert.equal(six.status, 409);
  assert.equal(await db.partnerSeat.count({ where: { status: "TAKEN" } }), 5);
  // operator nie zmniejszy limitu poniżej zajętych
  assert.equal((await (await operator()).patch("/api/operator/premiera", { seatsTotal: 3 })).status >= 400, true);
});

test("rezerwacja miejsca wygasa; wpłata po wygaśnięciu bez wolnego miejsca = sprawa do rozliczenia, bez konta", async () => {
  await resetSeats();
  await db.launchConfig.update({ where: { id: "main" }, data: { seatsTotal: 1 } });
  const A = await accepted();
  await db.partnerSeat.updateMany({ where: { orderId: A.a.json.orderId }, data: { heldUntil: new Date(Date.now() - 1000) } });
  const B = await accepted();
  assert.equal(B.a.status, 200, "po wygaśnięciu blokady A miejsce przejmuje B");
  assert.equal((await pay(B.token, B.a.json.orderId)).status, 200);
  const late = await pay(A.token, A.a.json.orderId);
  assert.equal(late.status, 200, late.text);
  const ord = await db.order.findUnique({ where: { id: A.a.json.orderId } });
  assert.equal(ord.stage, "NO_SEAT"); assert.equal(ord.businessId, null); assert.equal(ord.payStatus, "PAID");
  assert.equal(await db.moneyCase.count({ where: { businessId: "b2b", kind: "LATE_PAYMENT", reason: { contains: ord.id } } }), 1);
  assert.equal(await db.partnerSeat.count({ where: { status: "TAKEN" } }), 1);
  // powtórka spóźnionej wpłaty nie dubluje sprawy
  await pay(A.token, A.a.json.orderId);
  assert.equal(await db.moneyCase.count({ where: { businessId: "b2b", kind: "LATE_PAYMENT", reason: { contains: ord.id } } }), 1);
});

test("publiczny start nie otwiera sprzedaży bez zatwierdzonych cen; warunki widać dopiero po zatwierdzeniu", async () => {
  await resetSeats();
  await setMode({ mode: "PUBLIC_LAUNCH" });
  const s = (await client().get("/api/premiera")).json;
  assert.equal(s.mode, "PUBLIC_LAUNCH"); assert.equal(s.salesOpen, false);
  await setMode({ terms: { approved: true, items: ["10% rabatu na wdrożenie"] } });
  assert.deepEqual((await client().get("/api/premiera")).json.terms.items, ["10% rabatu na wdrożenie"]);
  await setMode({ terms: { approved: false, items: ["10% rabatu na wdrożenie"] }, mode: "FOUNDING_PARTNERS" });
  assert.ok((await db.launchChange.count()) >= 3, "każda zmiana w historii");
});
