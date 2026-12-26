// Rezerwacje i pieniądze: równoległość, grupy, idempotencja, bony, wpłaty po czasie, gotówka, powtórzone zdarzenia, DST.
import test from "node:test";
import assert from "node:assert/strict";
import { client, db, newBusiness, futureSlot, uniq } from "./helpers.mjs";

const guest = () => client();
const book = (slug, data, opts) => guest().post(`/api/public/${slug}/rezerwuj`, { name: "Jan Test", phone: `600${Math.floor(100000 + Math.random() * 899999)}`, ...data }, opts);

async function oneResource(name) {
  const biz = await newBusiness(name);
  await db.resource.updateMany({ where: { businessId: biz.b.id, id: { not: biz.res[0].id } }, data: { active: false } });
  await db.service.update({ where: { id: biz.svc.id }, data: { price: 10000 } });
  return biz;
}

test("20 równoległych rezerwacji tego samego stanowiska: wchodzi dokładnie jedna", async () => {
  const biz = await oneResource("Wyścig");
  const start = futureSlot();
  const t0 = Date.now();
  const all = await Promise.all(Array.from({ length: 20 }, () => book(biz.slug, { serviceId: biz.svc.id, start })));
  const ms = Date.now() - t0;
  const okN = all.filter((r) => r.status === 200).length;
  assert.equal(okN, 1, `udane: ${okN}, statusy: ${all.map((r) => r.status).join(",")}`);
  assert.ok(all.every((r) => r.status === 200 || r.status === 409), "pozostałe dostają czytelny konflikt, nie błąd 500");
  const n = await db.booking.count({ where: { businessId: biz.b.id, start: new Date(start), status: { in: ["CONFIRMED", "PENDING", "PAID"] } } });
  assert.equal(n, 1);
  console.log(`  czas 20 równoległych zapisów: ${ms} ms`);
});

test("grupa: konflikt na ostatnim stanowisku = nic się nie zapisuje", async () => {
  const biz = await newBusiness("Grupa");
  const res = biz.res.filter((r) => r.active !== false).slice(0, 3);
  assert.ok(res.length >= 3, "firma testowa ma co najmniej 3 stanowiska");
  const start = futureSlot();
  const solo = await book(biz.slug, { serviceId: biz.svc.id, start, resourceId: res[2].id });
  assert.equal(solo.status, 200);
  const g = await book(biz.slug, { serviceId: biz.svc.id, start, resourceIds: res.map((r) => r.id) });
  assert.ok(g.status === 409, `grupa powinna dostać konflikt, a dostała ${g.status} ${g.text}`);
  const left = await db.booking.findMany({ where: { businessId: biz.b.id, start: new Date(start), status: { in: ["CONFIRMED", "PENDING", "PAID"] } } });
  assert.deepEqual(left.map((x) => x.resourceId), [res[2].id], "w bazie została tylko pojedyncza rezerwacja");
});

test("idempotencja: ten sam klucz dwa razy (także równolegle) = jedna rezerwacja i ten sam kod", async () => {
  const biz = await oneResource("Klucz");
  const start = futureSlot();
  const key = `k-${uniq()}`;
  const h = { headers: { "idempotency-key": key } };
  const data = { serviceId: biz.svc.id, start, phone: "600111222" };
  const [a, b] = await Promise.all([book(biz.slug, data, h), book(biz.slug, data, h)]);
  const c = await book(biz.slug, data, h);
  assert.equal(a.status, 200); assert.equal(b.status, 200); assert.equal(c.status, 200);
  assert.equal(a.json.code, b.json.code); assert.equal(a.json.code, c.json.code);
  assert.equal(await db.booking.count({ where: { businessId: biz.b.id, start: new Date(start) } }), 1);
  const other = await book(biz.slug, { ...data, start: futureSlot() }, h);
  assert.equal(other.status, 409, "ten sam klucz z innym terminem jest odrzucany");
});

async function voucher(biz, value) {
  const r = () => Array.from({ length: 4 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");
  const code = `RZ-${r()}-${r()}`;
  await db.voucher.create({ data: { businessId: biz.b.id, code, kind: "AMOUNT", value, balance: value, price: value, buyerName: "Test", status: "ACTIVE", source: "PANEL", validUntil: new Date(Date.now() + 365 * 864e5), paidAt: new Date() } });
  return code;
}

test("jeden bon użyty dwa razy naraz: saldo nigdy nie spada poniżej zera", async () => {
  const biz = await newBusiness("Bon");
  await db.service.update({ where: { id: biz.svc.id }, data: { price: 5000 } });
  const code = await voucher(biz, 5000);
  const [a, b] = await Promise.all([book(biz.slug, { serviceId: biz.svc.id, start: futureSlot(), code }), book(biz.slug, { serviceId: biz.svc.id, start: futureSlot(), code })]);
  const v = await db.voucher.findUnique({ where: { code } });
  const used = (await db.voucherUse.aggregate({ where: { voucherId: v.id }, _sum: { amount: true } }))._sum.amount ?? 0;
  assert.ok(v.balance >= 0); assert.equal(used, 5000, `zdjęto ${used}`);
  const covered = [a, b].filter((r) => r.status === 200 && r.json.price === 0).length;
  assert.equal(covered, 1, `bon pokrył ${covered} rezerwacji (statusy ${a.status}/${b.status})`);
});

async function onlineBiz(name) {
  const biz = await oneResource(name);
  await db.business.update({ where: { id: biz.b.id }, data: { payMode: "ONLINE", holdMin: 10 } });
  return biz;
}
const pay = (id) => guest().post("/api/test-pay", { ref: `B:${id}`, pay: true });

test("wpłata po czasie, termin zajęty: wpłata zapisana, sprawa otwarta, następny klient zachowuje termin", async () => {
  const biz = await onlineBiz("Spóźniony");
  const start = futureSlot();
  const a = await book(biz.slug, { serviceId: biz.svc.id, start, payOnline: true });
  assert.equal(a.status, 200); assert.equal(a.json.status, "PENDING");
  const first = await db.booking.findFirst({ where: { code: a.json.code } });
  await db.booking.update({ where: { id: first.id }, data: { holdExpiresAt: new Date(Date.now() - 60e3) } });
  const b = await book(biz.slug, { serviceId: biz.svc.id, start, payOnline: true });
  assert.equal(b.status, 200, `drugi klient: ${b.status} ${b.text}`);
  const p = await pay(first.id);
  assert.equal(p.status, 200);
  const late = await db.booking.findUnique({ where: { id: first.id } });
  const second = await db.booking.findFirst({ where: { code: b.json.code } });
  assert.equal(late.status, "EXPIRED"); assert.ok(late.paidAt, "wpłata zapisana na rezerwacji");
  assert.equal(second.status, "PENDING", "drugi klient nie stracił terminu");
  const cases = await db.moneyCase.findMany({ where: { bookingId: first.id } });
  assert.deepEqual(cases.map((c) => [c.kind, c.status, c.amount]), [["LATE_PAYMENT", "OPEN", 10000]]);
  assert.equal(await db.paymentEvent.count({ where: { bookingId: first.id, kind: "PAID" } }), 1);
});

test("wpłata po czasie z bonem, którego już nie ma: brak potwierdzenia, sprawa VOUCHER_SHORT", async () => {
  const biz = await onlineBiz("BonPóźno");
  const code = await voucher(biz, 5000);
  const a = await book(biz.slug, { serviceId: biz.svc.id, start: futureSlot(), payOnline: true, code });
  assert.equal(a.json.price, 5000);
  const first = await db.booking.findFirst({ where: { code: a.json.code } });
  await db.booking.update({ where: { id: first.id }, data: { holdExpiresAt: new Date(Date.now() - 60e3) } });
  const b = await book(biz.slug, { serviceId: biz.svc.id, start: futureSlot(), payOnline: true, code }); // wygasza pierwszą, bon wraca i od razu idzie na drugą
  assert.equal(b.status, 200); assert.equal(b.json.price, 5000);
  await pay(first.id);
  const late = await db.booking.findUnique({ where: { id: first.id } });
  assert.equal(late.status, "EXPIRED", "nie potwierdzamy rezerwacji z niedopłaconym bonem");
  const v = await db.voucher.findUnique({ where: { code } });
  assert.equal(v.balance, 0, "bon nie został zdjęty drugi raz");
  assert.equal((await db.moneyCase.findFirst({ where: { bookingId: first.id } }))?.kind, "VOUCHER_SHORT");
});

test("powtórzone zdarzenie płatności (równolegle 5×): jedna wpłata w księdze, jeden status", async () => {
  const biz = await onlineBiz("Echo");
  const a = await book(biz.slug, { serviceId: biz.svc.id, start: futureSlot(), payOnline: true });
  const bk = await db.booking.findFirst({ where: { code: a.json.code } });
  const all = await Promise.all(Array.from({ length: 5 }, () => pay(bk.id)));
  assert.ok(all.every((r) => r.status === 200), all.map((r) => r.status).join(","));
  assert.equal((await db.booking.findUnique({ where: { id: bk.id } })).status, "PAID");
  assert.equal(await db.paymentEvent.count({ where: { bookingId: bk.id, kind: "PAID" } }), 1);
  const mails = await db.notificationLog.count({ where: { bookingId: bk.id, channel: "SMS" } });
  assert.ok(mails <= 1, `potwierdzenie SMS wysłane ${mails}×`);
});

test("gotówka po odwołaniu: zwrot liczy się dopiero po potwierdzeniu przez osobę wydającą pieniądze", async () => {
  const biz = await oneResource("Gotówka");
  const a = await book(biz.slug, { serviceId: biz.svc.id, start: futureSlot() });
  const bk = await db.booking.findFirst({ where: { code: a.json.code } });
  const p = await biz.owner.patch(`/api/panel/rezerwacje/${bk.id}`, { action: "pay", method: "CASH" });
  assert.equal(p.status, 200, p.text);
  const c = await guest().post(`/api/public/${biz.slug}/odwolaj`, { code: bk.code, token: bk.token });
  assert.equal(c.status, 200, c.text);
  let after = await db.booking.findUnique({ where: { id: bk.id } });
  assert.equal(after.status, "CANCELLED"); assert.equal(after.refundAmount, 0, "bez potwierdzenia nie ma zwrotu w finansach");
  const kase = await db.moneyCase.findFirst({ where: { bookingId: bk.id, kind: "CASH_REFUND" } });
  assert.ok(kase && kase.status === "OPEN" && kase.amount === 10000);
  const staff = (await import("./helpers.mjs")).addRole;
  const rec = await staff(biz, "STAFF");
  assert.equal((await rec.c.post(`/api/panel/sprawy/${kase.id}`, { done: true, note: "oddane" })).status, 403, "pracownik nie zamyka spraw");
  const r = await biz.owner.post(`/api/panel/sprawy/${kase.id}`, { done: true, amount: 99999999, note: "oddałem gotówkę" });
  assert.equal(r.status, 200, r.text);
  after = await db.booking.findUnique({ where: { id: bk.id } });
  assert.equal(after.refundAmount, 10000, "zwrot nie większy niż zapłacono");
  const done = await db.moneyCase.findUnique({ where: { id: kase.id } });
  assert.equal(done.status, "DONE"); assert.ok(done.resolvedBy && done.resolvedAt && done.resolution);
  const again = await biz.owner.post(`/api/panel/sprawy/${kase.id}`, { done: true, note: "drugi raz" });
  assert.equal(again.status, 200);
  assert.equal((await db.booking.findUnique({ where: { id: bk.id } })).refundAmount, 10000, "drugie zamknięcie nic nie dodaje");
});

test("noc zmiany czasu: brak godzin, których nie ma, i rezerwacja w podwójnej godzinie", async () => {
  const biz = await oneResource("DST");
  await db.service.update({ where: { id: biz.svc.id }, data: { durationMin: 60 } });
  const spring = await guest().get(`/api/public/${biz.slug}/sloty?data=2027-03-28&usluga=${biz.svc.id}`);
  assert.equal(spring.status, 200, spring.text);
  const labels = spring.json.slots.map((s) => new Date(s.start).toLocaleTimeString("pl-PL", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" }));
  assert.ok(!labels.some((l) => l.startsWith("02:")), "28.03.2027 nie ma godziny 02:xx");
  const starts = spring.json.slots.map((s) => Date.parse(s.start));
  assert.equal(new Set(starts).size, starts.length, "żaden termin się nie powtarza");
  const autumn = await guest().get(`/api/public/${biz.slug}/sloty?data=2027-10-31&usluga=${biz.svc.id}`);
  const a2 = autumn.json.slots.map((s) => Date.parse(s.start));
  assert.equal(new Set(a2).size, a2.length);
  for (let i = 1; i < a2.length; i++) assert.ok(a2[i] > a2[i - 1], "terminy rosną w czasie rzeczywistym");
  // 01:00 UTC 31.10.2027 = 02:00 czasu zimowego; 00:00 UTC = 02:00 letniego. Oba się mieszczą osobno.
  const x = await book(biz.slug, { serviceId: biz.svc.id, start: "2027-10-31T00:00:00.000Z" });
  const y = await book(biz.slug, { serviceId: biz.svc.id, start: "2027-10-31T01:00:00.000Z" });
  assert.equal(x.status, 200, x.text); assert.equal(y.status, 200, y.text);
});
