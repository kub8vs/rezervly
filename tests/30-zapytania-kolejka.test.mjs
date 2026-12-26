// Formularz strony produktu (POST /api/leads) i trwała kolejka zadań.
import test from "node:test";
import assert from "node:assert/strict";
import { BASE, client, db, uniq } from "./helpers.mjs";

const form = (o = {}) => ({ name: "Anna Test", email: `anna-${uniq()}@test.local`, website: "https://przyklad.pl", noWebsite: false, note: "Chcę demo", plan: "Plus", billing: "r", setup: "rezervly", utm: { source: "ig" }, idempotencyKey: `lead-${uniq()}`, ...o });

test("leads: 201 po zapisie, 200 z tym samym id przy powtórce, jedno zadanie mailowe", async () => {
  const c = client();
  const f = form();
  const a = await c.post("/api/leads", f, { headers: { origin: "https://rezervly-strona.vercel.app" } });
  assert.equal(a.status, 201, a.text); assert.ok(a.json.id);
  const [b, b2] = await Promise.all([c.post("/api/leads", f), c.post("/api/leads", f)]);
  assert.equal(b.status, 200); assert.equal(b.json.id, a.json.id); assert.equal(b2.json.id, a.json.id);
  const again = await c.post("/api/leads", { ...f, idempotencyKey: `lead-${uniq()}` });
  assert.equal(again.status, 200, "ten sam mail w ciągu 10 min = ta sama zgłoszenie"); assert.equal(again.json.id, a.json.id);
  assert.equal(await db.lead.count({ where: { email: f.email } }), 1);
  const jobs = await db.job.findMany({ where: { kind: "mail", payload: { path: ["replyTo"], equals: f.email } } });
  assert.equal(jobs.length, 1);
});

test("leads: 422 z nazwą pola, CORS tylko dla strony", async () => {
  const c = client();
  const bad = await c.post("/api/leads", form({ email: "zly" }));
  assert.equal(bad.status, 422); assert.equal(bad.json.field, "email");
  const noSite = await c.post("/api/leads", form({ website: "", noWebsite: false }));
  assert.equal(noSite.status, 422); assert.equal(noSite.json.field, "website");
  const pre = await fetch(BASE + "/api/leads", { method: "OPTIONS", headers: { origin: "https://rezervly-strona.vercel.app" } });
  assert.equal(pre.status, 204); assert.equal(pre.headers.get("access-control-allow-origin"), "https://rezervly-strona.vercel.app");
  const evil = await fetch(BASE + "/api/leads", { method: "OPTIONS", headers: { origin: "https://zla-strona.example" } });
  assert.equal(evil.headers.get("access-control-allow-origin"), null);
});

test("leads: limit 5 zgłoszeń na 10 min z jednego adresu", async () => {
  const c = client();
  const ip = `10.99.${Math.floor(Math.random() * 250)}.1`;
  const out = [];
  for (let i = 0; i < 7; i++) out.push((await c.post("/api/leads", form(), { ip })).status);
  assert.deepEqual(out.slice(0, 5), [201, 201, 201, 201, 201]);
  assert.equal(out[6], 429);
});

test("kolejka: ponowienia z przerwą, bez dubli przy dwóch cronach naraz, po 5 próbach ręczna kolejka", async () => {
  const c = client();
  await db.job.updateMany({ where: { doneAt: null }, data: { doneAt: new Date() } }); // czysto
  const j = await db.job.create({ data: { kind: "mail", payload: { to: "zespol@test.local", subject: "test", html: "<b>x</b>" } } });
  const [r1, r2] = await Promise.all([c.get("/api/cron/zadania"), c.get("/api/cron/zadania")]);
  assert.equal(r1.status, 200); assert.equal(r2.status, 200);
  let x = await db.job.findUnique({ where: { id: j.id } });
  assert.equal(x.attempts, 1, "dwa crony naraz wzięły zadanie tylko raz");
  assert.ok(x.runAt > new Date(), "następna próba później (bez klucza Resend mail nie wychodzi)");
  for (let i = 0; i < 6; i++) { await db.job.update({ where: { id: j.id }, data: { runAt: new Date(Date.now() - 1000) } }); await c.get("/api/cron/zadania"); }
  x = await db.job.findUnique({ where: { id: j.id } });
  assert.equal(x.attempts, 5); assert.ok(x.failedAt, "po 5 próbach do ręcznej kolejki");
  const h = await c.get("/api/cron/zadania");
  assert.equal(h.json.alarm, true); assert.ok(h.json.manual >= 1);
});
