// Zwrot online, gdy Tpay go odrzuci: rezerwacja odwołana, ale pieniądze NIE oznaczone jako oddane, sprawa otwarta, ostrzeżenie.
// Atrapa Tpay na porcie 3399 (serwer testowy ma TPAY_API_BASE=http://localhost:3399; na produkcji ta zmienna jest ignorowana).
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { db, futureSlot, newBusiness } from "./helpers.mjs";

let refundOk = false;
const calls = [];
const fake = http.createServer((req, res) => {
  let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
    calls.push(`${req.method} ${req.url}`);
    res.setHeader("content-type", "application/json");
    if (req.url === "/oauth/auth") return res.end(JSON.stringify({ access_token: "atrapa", expires_in: 3600 }));
    if (/\/refunds$/.test(req.url)) { res.statusCode = refundOk ? 200 : 400; return res.end(JSON.stringify(refundOk ? { result: "success" } : { result: "failed", errors: [{ errorMessage: "Insufficient balance" }] })); }
    res.end(JSON.stringify({ result: "success", transactions: [] }));
  });
});
before(() => new Promise((r) => fake.listen(3399, r)));
after(() => new Promise((r) => fake.close(r)));

async function paidOnline() {
  const biz = await newBusiness("Zwrot");
  const set = await biz.owner.put("/api/panel/platnosci", { payMode: "BOTH", holdMin: 10, tpayClientId: "atrapa-id", tpaySecret: "atrapa-sekret", tpaySecurity: "kod", tpaySandbox: true, vatRate: 23, vouchersOn: true, voucherMonths: 12 });
  assert.equal(set.status, 200, set.text);
  await db.service.update({ where: { id: biz.svc.id }, data: { price: 10000 } });
  const r = await biz.owner.post("/api/panel/rezerwacje", { serviceId: biz.svc.id, start: futureSlot(), name: "Ewa Zwrot", phone: "600500400" });
  assert.equal(r.status, 200, r.text);
  const bk = await db.booking.findFirst({ where: { businessId: biz.b.id, name: "Ewa Zwrot" } });
  // udajemy rezerwację opłaconą przez Tpay (bez prawdziwej transakcji)
  await db.booking.update({ where: { id: bk.id }, data: { status: "PAID", paymentProvider: "tpay", paymentRef: "TR-ATRAPA-1", paidAt: new Date(), price: 10000 } });
  return { biz, bk };
}

test("Tpay odrzuca zwrot: odwołana, zwrot 0, sprawa REFUND_FAILED, ostrzeżenie w panelu, historia", async () => {
  refundOk = false;
  const { biz, bk } = await paidOnline();
  const r = await biz.owner.patch(`/api/panel/rezerwacje/${bk.id}`, { status: "CANCELLED", refund: 10000 });
  assert.equal(r.status, 200, r.text);
  assert.match(r.json.warning ?? "", /NIE przeszedł/);
  assert.ok(calls.some((c) => c.includes("/transactions/TR-ATRAPA-1/refunds")), "system naprawdę próbował zwrotu w Tpay");
  const after1 = await db.booking.findUnique({ where: { id: bk.id } });
  assert.equal(after1.status, "CANCELLED");
  assert.equal(after1.refundAmount, 0, "zwrot nie jest liczony jako zrobiony");
  assert.equal(await db.paymentEvent.count({ where: { bookingId: bk.id, kind: "REFUND" } }), 0);
  const c = await db.moneyCase.findFirst({ where: { bookingId: bk.id } });
  assert.equal(c?.kind, "REFUND_FAILED"); assert.equal(c.amount, 10000); assert.equal(c.status, "OPEN");
  const log = await db.auditLog.findFirst({ where: { bookingId: bk.id, action: "Odwołanie" } });
  assert.match(log.details, /NIEUDANY/);
  // szef zrobił zwrot ręcznie w panelu Tpay i zamyka sprawę: dopiero teraz zwrot w finansach
  const done = await biz.owner.post(`/api/panel/sprawy/${c.id}`, { done: true, note: "zwrot ręczny w panelu Tpay" });
  assert.equal(done.status, 200, done.text);
  assert.equal((await db.booking.findUnique({ where: { id: bk.id } })).refundAmount, 10000);
});

test("klient odwołuje sam, Tpay odrzuca zwrot: dostaje jasny komunikat, sprawa otwarta", async () => {
  refundOk = false;
  const { biz, bk } = await paidOnline();
  const { client } = await import("./helpers.mjs");
  const r = await client().post(`/api/public/${biz.slug}/odwolaj`, { code: bk.code, token: bk.token });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.refundPending, true); assert.match(r.json.message, /ręcznie/);
  assert.equal((await db.moneyCase.findFirst({ where: { bookingId: bk.id } }))?.kind, "REFUND_FAILED");
});

test("Tpay przyjmuje zwrot: zwrot zapisany raz, bez sprawy", async () => {
  refundOk = true;
  const { biz, bk } = await paidOnline();
  const r = await biz.owner.patch(`/api/panel/rezerwacje/${bk.id}`, { status: "CANCELLED", refund: 10000 });
  assert.equal(r.status, 200); assert.equal(r.json?.warning, undefined);
  assert.equal((await db.booking.findUnique({ where: { id: bk.id } })).refundAmount, 10000);
  assert.equal(await db.paymentEvent.count({ where: { bookingId: bk.id, kind: "REFUND" } }), 1);
  assert.equal(await db.moneyCase.count({ where: { bookingId: bk.id } }), 0);
});
