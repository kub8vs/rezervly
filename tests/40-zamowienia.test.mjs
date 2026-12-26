// Moduł zamówień i wdrożeń B2B (tryb testowy).
import test from "node:test";
import assert from "node:assert/strict";
import { client, db, serverLog, uniq } from "./helpers.mjs";

const op = client();
let ready = false;
async function operator() {
  if (ready) return op;
  const r = await op.post("/api/auth/rejestracja", { firma: "The Domain", email: "operator@rezervly.test", haslo: "haslo-operatora-123" });
  if (r.status !== 200) assert.equal((await op.post("/api/auth/logowanie", { email: "operator@rezervly.test", haslo: "haslo-operatora-123" })).status, 200);
  ready = true;
  return op;
}
const offer = (o = {}) => ({ company: `Escape ${uniq()}`, contact: "Ola Klient", email: `ola-${uniq()}@test.local`, industry: "inne", days: 14,
  versions: [{ key: "a", name: "Wersja A", setup: 123400, monthly: 45600, months: 6, features: ["Rezerwacje"] }, { key: "b", name: "Wersja B", setup: 0, monthly: 10000, months: 3, features: [] }], ...o });

test("tylko operator tworzy oferty; kwoty pochodzą z oferty", async () => {
  const stranger = client();
  await stranger.post("/api/auth/rejestracja", { firma: "Obcy", email: `obcy-${uniq()}@test.local`, haslo: "haslo-obcego-123" });
  assert.equal((await stranger.post("/api/operator/oferty", offer())).status, 403);
  assert.equal((await stranger.get("/operator")).text.includes("tylko dla zespołu"), true);
  const o = await (await operator()).post("/api/operator/oferty", offer());
  assert.equal(o.status, 200, o.text); assert.match(o.json.url, /^\/oferta\/[A-Za-z0-9_-]{20,}$/);
  assert.equal((await client().get(o.json.url)).status, 200);
});

test("akceptacja 3× naraz = jedno zamówienie; wygasła oferta = 410", async () => {
  const o = await (await operator()).post("/api/operator/oferty", offer());
  const token = o.json.token;
  const all = await Promise.all([1, 2, 3].map(() => client().post("/api/zamowienia/akceptuj", { token, key: "a", name: "Ola Klient", terms: true })));
  assert.ok(all.every((r) => r.status === 200), all.map((r) => r.status + r.text).join(" | "));
  assert.equal(new Set(all.map((r) => r.json.orderId)).size, 1);
  assert.equal(all[0].json.amount, 123400);
  assert.equal(await db.order.count({ where: { offer: { token } } }), 1);
  const old = await (await operator()).post("/api/operator/oferty", offer());
  await db.offer.update({ where: { token: old.json.token }, data: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await client().post("/api/zamowienia/akceptuj", { token: old.json.token, key: "a", name: "Ola", terms: true })).status, 410);
  assert.equal((await client().post("/api/zamowienia/akceptuj", { token: old.json.token, key: "a", name: "Ola", terms: false })).status, 400);
});

test("płatność za wdrożenie powtórzona 4× = jedna firma, jeden właściciel, zaproszenie działa", async () => {
  const f = offer();
  const o = await (await operator()).post("/api/operator/oferty", f);
  const a = await client().post("/api/zamowienia/akceptuj", { token: o.json.token, key: "a", name: "Ola", terms: true });
  const pays = await Promise.all([1, 2, 3, 4].map(() => client().post("/api/zamowienia/test-oplata", { token: o.json.token, orderId: a.json.orderId })));
  assert.ok(pays.every((r) => r.status === 200), pays.map((r) => r.status + r.text).join(" | "));
  const order = await db.order.findUnique({ where: { id: a.json.orderId } });
  assert.equal(order.payStatus, "PAID"); assert.equal(order.stage, "ACCOUNT"); assert.ok(order.businessId);
  assert.equal(await db.business.count({ where: { email: f.email } }), 1);
  assert.equal(await db.user.count({ where: { email: f.email } }), 1);
  assert.equal(await db.paymentEvent.count({ where: { ref: `test-b2b:${order.id}` } }), 1);
  const link = [...serverLog().matchAll(/\[mail:test\] link: (\S+)/g)].map((m) => m[1]).filter((l) => l.includes("/reset/nowe?t=")).pop();
  const t = new URL(link).searchParams.get("t");
  const owner = client();
  const s = await owner.post("/api/auth/reset/nowe", { token: t, haslo: "nowe-haslo-wlasciciela" , password: "nowe-haslo-wlasciciela" });
  assert.equal(s.status, 200, s.text);
  assert.equal((await owner.get("/panel")).status, 200);
  const wrong = await client().post("/api/zamowienia/test-oplata", { token: "zly-token-123", orderId: a.json.orderId });
  assert.equal(wrong.status, 404);
});

test("wersja bez opłaty wdrożeniowej zakłada konto od razu; LIVE dopiero po pełnej liście startowej", async () => {
  const o = await (await operator()).post("/api/operator/oferty", offer());
  const a = await client().post("/api/zamowienia/akceptuj", { token: o.json.token, key: "b", name: "Ola", terms: true });
  assert.equal(a.json.payStatus, "PAID");
  const id = a.json.orderId;
  const opc = await operator();
  const live = await opc.patch(`/api/operator/zamowienia/${id}`, { stage: "LIVE" });
  assert.equal(live.status, 422); assert.match(live.json.error, /Lista startowa/);
  for (const key of ["services", "hours", "resources", "payments", "legal", "widget", "testBooking", "notify", "training"]) assert.equal((await opc.patch(`/api/operator/zamowienia/${id}`, { check: { key, done: true } })).status, 200);
  const ok = await opc.patch(`/api/operator/zamowienia/${id}`, { stage: "LIVE" });
  assert.equal(ok.status, 200, ok.text); assert.equal(ok.json.stage, "LIVE");
  const page = await opc.get("/operator");
  assert.equal(page.status, 200); assert.ok(page.text.includes("widget.js") && page.text.includes("<svg"), "kod przycisku i QR na stronie operatora");
});
