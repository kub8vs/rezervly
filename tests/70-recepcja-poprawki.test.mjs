// Poprawki zgłoszone przy przebudowie panelu (26.12): grupa z odwołanym stanowiskiem, gotówka przyjęta przy oczekującej płatności online.
import test from "node:test";
import assert from "node:assert/strict";
import { client, db, futureSlot, newBusiness } from "./helpers.mjs";

const guest = () => client();
const book = (slug, d) => guest().post(`/api/public/${slug}/rezerwuj`, { name: "Gość Test", phone: "+48 600 100 200", email: "", ...d });

test("odhaczenie przyjścia grupy nie przywraca odwołanego stanowiska", async () => {
  const biz = await newBusiness("Grupa");
  const start = futureSlot();
  const g = await book(biz.slug, { serviceId: biz.svc.id, start, resourceIds: biz.res.slice(0, 3).map((r) => r.id) });
  assert.equal(g.status, 200, g.text);
  const rows = await db.booking.findMany({ where: { businessId: biz.b.id, start: new Date(start) }, orderBy: { id: "asc" } });
  assert.equal(rows.length, 3);
  const [keep, gone] = rows;
  assert.equal((await biz.owner.patch(`/api/panel/rezerwacje/${gone.id}`, { status: "CANCELLED" })).status, 200);
  const r = await biz.owner.patch(`/api/panel/rezerwacje/${keep.id}`, { status: "COMPLETED", group: true });
  assert.equal(r.status, 200, r.text);
  assert.equal((await db.booking.findUnique({ where: { id: gone.id } })).status, "CANCELLED");
  assert.equal((await db.booking.findUnique({ where: { id: keep.id } })).status, "COMPLETED");
  // pojedyncza odwołana: odhaczenie odmówione, jawne przywrócenie działa
  assert.equal((await biz.owner.patch(`/api/panel/rezerwacje/${gone.id}`, { status: "COMPLETED" })).status, 400);
  assert.equal((await biz.owner.patch(`/api/panel/rezerwacje/${gone.id}`, { status: "CONFIRMED" })).status, 200);
});

test("gotówka przy oczekującej płatności online: rezerwacja nie wygasa; spóźniona wpłata online = sprawa do zwrotu", async () => {
  const biz = await newBusiness("Gotówka");
  await db.business.update({ where: { id: biz.b.id }, data: { payMode: "ONLINE", holdMin: 10, resources: { deleteMany: { id: { in: biz.res.slice(1).map((r) => r.id) } } } } });
  await db.service.update({ where: { id: biz.svc.id }, data: { price: 10000 } });
  const a = await book(biz.slug, { serviceId: biz.svc.id, start: futureSlot(), payOnline: true });
  assert.equal(a.status, 200, a.text); assert.equal(a.json.status, "PENDING");
  const bk = await db.booking.findFirst({ where: { code: a.json.code } });
  const p = await biz.owner.patch(`/api/panel/rezerwacje/${bk.id}`, { action: "pay", method: "CASH" });
  assert.equal(p.status, 200, p.text);
  let x = await db.booking.findUnique({ where: { id: bk.id } });
  assert.equal(x.status, "PAID"); assert.equal(x.holdExpiresAt, null);
  // wygaszanie blokad (np. przy wejściu w panel) nie rusza opłaconej
  await biz.owner.get("/api/panel/rezerwacje");
  x = await db.booking.findUnique({ where: { id: bk.id } });
  assert.equal(x.status, "PAID");
  // gość i tak płaci online: wpłata zapisana raz, sprawa do zwrotu, status bez zmian
  for (let i = 0; i < 3; i++) assert.equal((await guest().post("/api/test-pay", { ref: `B:${bk.id}`, pay: true })).status, 200);
  const cases = await db.moneyCase.findMany({ where: { bookingId: bk.id } });
  assert.deepEqual(cases.map((c) => [c.kind, c.status, c.amount]), [["LATE_PAYMENT", "OPEN", 10000]]);
  assert.equal(await db.paymentEvent.count({ where: { bookingId: bk.id, provider: "test" } }), 1);
  assert.equal((await db.booking.findUnique({ where: { id: bk.id } })).paymentProvider, "onsite");
});

test("kolejka ponowień zna wysyłki do gości (email, sms); bez klucza zadanie czeka zamiast znikać", async () => {
  const biz = await newBusiness("Kolejka");
  const j = await db.job.create({ data: { kind: "sms", payload: { to: "600100200", message: "Test", businessId: biz.b.id, bookingId: null } } });
  const e = await db.job.create({ data: { kind: "email", payload: { to: "a@test.local", subject: "T", html: "<p>T</p>", businessId: biz.b.id } } });
  const r = await client().get("/api/cron/zadania");
  assert.equal(r.status, 200, r.text);
  for (const id of [j.id, e.id]) {
    const x = await db.job.findUnique({ where: { id } });
    assert.equal(x.doneAt, null); assert.equal(x.failedAt, null); assert.equal(x.attempts, 1);
    assert.match(x.lastError ?? "", /Brak klucza/);
  }
});
