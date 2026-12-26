// Przejście przez panel w prawdziwej przeglądarce (Chromium, Playwright).
// Wymaga działającego serwera z danymi demo (scripts/…/demo) i zegara w godzinach otwarcia:
//   UI_BASE=http://localhost:3200 UI_EMAIL=… UI_PASS=… node --test tests/ui/panel.test.cjs
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const BASE = process.env.UI_BASE ?? "http://localhost:3200";
const EMAIL = process.env.UI_EMAIL ?? "gokart4you@rezervly.pl";
const RECEPTION = process.env.UI_RECEPTION ?? "recepcja.gokart4you@rezervly.pl";
const PASS = process.env.UI_PASS;
let browser, cookie, recCookie, api, now, day, S, errors = [];

async function login(email) {
  const r = await fetch(BASE + "/api/auth/logowanie", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.2.${Math.random() * 250 | 0}.${Math.random() * 250 | 0}` }, body: JSON.stringify({ email, haslo: PASS }) });
  assert.equal(r.status, 200, "logowanie");
  now = new Date(r.headers.get("date"));
  return { name: "dr_sesja", value: r.headers.get("set-cookie").match(/dr_sesja=([^;]+)/)[1], url: BASE };
}
const apiFor = (c) => async (m, u, d) => { const r = await fetch(BASE + u, { method: m, headers: { cookie: `dr_sesja=${c.value}`, "content-type": "application/json" }, body: d && JSON.stringify(d) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
async function open(url, { w = 1366, h = 768, c = cookie, ctx = {} } = {}) {
  const x = await browser.newContext({ viewport: { width: w, height: h }, locale: "pl-PL", timezoneId: "Europe/Warsaw", hasTouch: w < 1000, isMobile: w < 700, ...ctx });
  if (c) await x.addCookies([c]);
  x.setDefaultTimeout(8000);
  const p = await x.newPage();
  p.on("pageerror", (e) => errors.push(`${url}: ${e.message}`));
  await p.clock.install({ time: now });
  await p.goto(BASE + url, { waitUntil: "load" });
  return p;
}
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
/** Zakłada rezerwację w wolnym terminie i zwraca jej szczegóły. */
async function make(name, n = 1, o = {}) {
  const { slots } = await api("GET", `/api/panel/sloty?usluga=${S.id}&data=${o.day ?? day}`);
  const s = [...slots].reverse().find((x) => x.free.length >= n && x.start > now.toISOString());
  assert.ok(s, "wolny termin");
  const r = await api("POST", "/api/panel/rezerwacje", { serviceId: S.id, start: s.start, resourceIds: s.free.slice(0, n), name, phone: "500600700", ...o.data });
  assert.equal(r.status, 200, r.error);
  return api("GET", `/api/panel/rezerwacje/${r.code}`);
}
const panel = (p) => p.locator(".sp");
const ready = (p, name) => p.locator(".sp-name", { hasText: name }).waitFor();

before(async () => {
  assert.ok(PASS, "Ustaw UI_PASS");
  browser = await chromium.launch();
  cookie = await login(EMAIL); recCookie = await login(RECEPTION);
  api = apiFor(cookie);
  day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(now);
  const p = await open("/panel/kalendarz?nowa=1");
  const o = await p.locator(".sp select option").evaluateAll((l) => l.map((x) => ({ id: x.value, name: x.textContent })));
  S = o.find((x) => /20/.test(x.name)) ?? o[0];
  await p.context().close();
});
after(async () => { await browser?.close(); });

test("bez logowania panel jest zamknięty, a po zalogowaniu link otwiera kalendarz ze szczegółami", async () => {
  const b = await make("Link Głęboki");
  const p = await open(`/panel/rezerwacje/${b.id}`, { c: null });
  assert.match(p.url(), /\/logowanie\?dalej=/);
  await p.locator('input[type="email"]').fill(EMAIL); await p.locator('input[type="password"]').fill(PASS); await p.keyboard.press("Enter");
  await ready(p, "Link Głęboki");
  assert.match(p.url(), /\/panel\/kalendarz\?/);
  assert.ok(await p.locator(".dc-ev.is-on").isVisible());
  const evil = await open("/logowanie?dalej=//zly.example/panel", { c: null });
  await evil.locator('input[type="email"]').fill(EMAIL); await evil.locator('input[type="password"]').fill(PASS); await evil.keyboard.press("Enter");
  await evil.waitForURL(/\/panel/); assert.equal(new URL(evil.url()).origin, BASE);
  await p.context().close(); await evil.context().close();
});

test("ścieżka szefa: Dzisiaj → Kalendarz → szczegóły → zmiana → zamknięcie bez utraty widoku (X, Escape, Wstecz)", async () => {
  const b = await make("Ścieżka Szefa");
  const p = await open("/panel");
  await p.locator(".pn-side").getByRole("link", { name: "Kalendarz" }).click();
  const grid = p.locator(".dc-grid"); await grid.waitFor();
  const res = b.resourceId;
  const ev = p.locator(`.dc-col [data-open="${b.id}"]`);
  await ev.scrollIntoViewIfNeeded();
  const at = () => grid.evaluate((e) => [e.scrollTop, e.scrollLeft]);
  const path = p.url();
  for (const how of ["X", "Escape", "Wstecz"]) {
    const was = await at();
    await ev.click(); await ready(p, "Ścieżka Szefa");
    assert.ok(await grid.isVisible(), "kalendarz widoczny obok");
    const box = await panel(p).boundingBox(); assert.ok(box.width >= 380 && box.width <= 440, `szerokość ${box.width}`);
    if (how === "X") {
      await p.locator("#sp-note").fill("Zmiana z testu"); await p.getByRole("button", { name: "Zapisz notatkę" }).click();
      await p.getByText("Notatka zapisana.").waitFor();
      await p.getByRole("button", { name: "Zamknij" }).click();
    } else if (how === "Escape") await p.keyboard.press("Escape"); else await p.goBack();
    await panel(p).waitFor({ state: "detached" });
    assert.deepEqual(await at(), was, `przewinięcie po ${how}`);
    assert.equal(p.url(), path, `adres po ${how}`);
    assert.equal(await p.evaluate(() => document.activeElement?.dataset.open), b.id, `fokus po ${how}`);
  }
  assert.equal((await api("GET", `/api/panel/rezerwacje/${b.id}`)).note, "Zmiana z testu");
  // filtr stanowiska zostaje
  await p.locator(".dc-filter select").selectOption(res);
  await ev.click(); await ready(p, "Ścieżka Szefa"); await p.keyboard.press("Escape");
  assert.equal(await p.locator(".dc-filter select").inputValue(), res); assert.equal(await p.locator(".dc-col").count(), 1);
  // samo odświeżanie co minutę nie zamyka szczegółów ani nie cofa adresu
  await ev.click(); await ready(p, "Ścieżka Szefa"); const url = p.url();
  await Promise.all([p.waitForResponse((r) => r.url().includes("_rsc")), p.clock.runFor(61_000)]); await p.waitForTimeout(400);
  assert.equal(p.url(), url); assert.equal(await panel(p).count(), 1);
  await p.context().close();
});

test("kolejna wizyta zmienia ten sam panel, niezapisane zmiany są chronione", async () => {
  const a = await make("Pierwsza Osoba"), b = await make("Druga Osoba");
  const p = await open(`/panel/kalendarz?rezerwacja=${a.id}`, { w: 1440, h: 900 });
  await ready(p, "Pierwsza Osoba");
  await p.locator("#sp-note").fill("nie zgub mnie");
  await p.locator(`.dc-col [data-open="${b.id}"]`).click();
  const ask = p.getByRole("alertdialog"); await ask.waitFor();
  await ask.getByRole("button", { name: "Wróć do edycji" }).click();
  assert.equal(await p.locator("#sp-note").inputValue(), "nie zgub mnie");
  await p.keyboard.press("Escape"); await ask.waitFor(); await ask.getByRole("button", { name: "Wróć do edycji" }).click();
  await p.locator(`.dc-col [data-open="${b.id}"]`).click(); await ask.getByRole("button", { name: "Porzuć zmiany" }).click();
  await ready(p, "Druga Osoba"); assert.equal(await panel(p).count(), 1);
  await p.context().close();
});

test("puste pole kalendarza: gotowy dzień, godzina i stanowisko; podwójne kliknięcie zapisuje raz; błąd nie kasuje danych", async () => {
  const { slots } = await api("GET", `/api/panel/sloty?usluga=${S.id}&data=${day}`);
  const s = slots.find((x) => x.start > now.toISOString() && /:(00|30)$/.test(x.time) && x.free.length);
  const p = await open("/panel/kalendarz");
  const cell = p.locator(`[data-open="${s.free[0]}@${s.time}"]`);
  await cell.focus(); await p.keyboard.press("Enter");
  await ready(p, "Nowa rezerwacja");
  await p.locator(".sp select").first().selectOption(S.id);
  await p.locator('.sp-times [aria-pressed="true"]', { hasText: s.time }).waitFor();
  assert.equal(await p.locator('.sp-pick.flow [aria-pressed="true"]').count(), 1);
  const nm = "Podwójny Klik " + Date.now().toString(36);
  await p.getByLabel("Imię i nazwisko").fill(nm); await p.getByLabel("Telefon", { exact: true }).fill("500600701");
  await p.route("**/api/panel/rezerwacje", (r) => r.fulfill({ status: 500, contentType: "application/json", body: '{"error":"Awaria testowa"}' }));
  await p.getByRole("button", { name: "Zapisz rezerwację" }).click();
  await p.getByText("Awaria testowa").waitFor();
  assert.equal(await p.getByLabel("Imię i nazwisko").inputValue(), nm);
  await p.unroute("**/api/panel/rezerwacje");
  let posts = 0; p.on("request", (r) => { if (r.method() === "POST" && r.url().endsWith("/api/panel/rezerwacje")) posts++; });
  await p.getByRole("button", { name: "Zapisz rezerwację" }).evaluate((b) => { b.click(); b.click(); b.click(); });
  await ready(p, nm); assert.equal(posts, 1);
  await p.locator(".dc-ev", { hasText: nm.slice(0, 9) }).first().waitFor();
  await p.context().close();
});

test("grupa: przyjście, zapłata z potwierdzeniem i odwołanie z podsumowaniem", async () => {
  const b = await make("Grupa Testowa", 2);
  const p = await open(`/panel/kalendarz?rezerwacja=${b.id}`);
  await ready(p, "Grupa Testowa");
  await p.getByRole("button", { name: "Przyjmij zapłatę" }).click();
  const save = p.locator(".sp-foot .btn").last(); assert.ok(await save.isDisabled(), "bez sposobu zapłaty nie da się zapisać");
  await p.locator(".sp-pick button").first().click();
  assert.match(await p.locator(".sp-effect").innerText(), /za stanowiska/);
  await save.click(); await p.getByText(/Zapisano wpłatę/).waitFor();
  let d = await api("GET", `/api/panel/rezerwacje/${b.id}`); assert.ok(d.group.length === 2 && d.group.every((x) => x.paid && x.onsite));
  await p.getByRole("button", { name: /Potwierdź przyjście grupy \(2\)/ }).click(); await p.getByText("Przyjście zapisane.").waitFor();
  await p.getByRole("button", { name: "Cofnij przyjście" }).click(); await p.getByText(/Cofnięte/).waitFor();
  await p.getByRole("button", { name: "Odwołaj" }).click();
  assert.match(await p.locator(".sp-list").innerText(), /powstanie sprawa do wydania pieniędzy/);
  await p.getByRole("button", { name: /Odwołaj stanowiska \(2\)/ }).click(); await p.getByText(/Rezerwacja odwołana/).waitFor();
  d = await api("GET", `/api/panel/rezerwacje/${b.id}`); assert.ok(d.group.every((x) => x.status === "CANCELLED")); assert.ok(d.cases.length > 0, "sprawa zwrotu widoczna w szczegółach");
  await p.context().close();
});

test("zmiana terminu pojedynczej wizyty", async () => {
  const b = await make("Zmiana Terminu");
  const p = await open(`/panel/kalendarz?rezerwacja=${b.id}`);
  await ready(p, "Zmiana Terminu"); await p.getByRole("button", { name: "Zmień termin" }).click();
  await p.locator(".sp-times button").first().waitFor();
  const t = p.locator('.sp-times button[aria-pressed="false"]').last(); const time = await t.innerText();
  await t.click(); await p.getByRole("button", { name: "Przenieś i powiadom klienta" }).click(); await p.getByText(/Termin zmieniony/).waitFor();
  assert.equal((await api("GET", `/api/panel/rezerwacje/${b.id}`)).time, time);
  await p.context().close();
});

test("wyszukiwarka: nazwisko i kod, obsługa z klawiatury", async () => {
  const b = await make("Wyszukany Gość");
  const p = await open("/panel/klienci");
  for (const q of ["wyszukany", b.code]) {
    const i = p.locator(".pn-search input"); await i.fill(q); await p.locator(".pn-hits button").first().waitFor();
    await i.press("ArrowDown"); await i.press("Enter"); await ready(p, "Wyszukany Gość"); await p.keyboard.press("Escape"); await panel(p).waitFor({ state: "detached" });
  }
  await p.context().close();
});

test("menu: zwijanie zapamiętane, podpis po fokusie, na telefonie wysuwane i zamykane", async () => {
  const p = await open("/panel");
  const w = async () => Math.round((await p.locator(".pn-side").boundingBox()).width);
  assert.equal(await w(), 232); await p.getByRole("button", { name: "Zwiń menu" }).click(); assert.equal(await w(), 64);
  await p.reload(); assert.equal(await w(), 64);
  await p.keyboard.press("Tab"); await p.locator(".pn-side .pn-item").nth(1).focus(); await p.keyboard.press("Shift+Tab"); await p.keyboard.press("Tab");
  assert.equal(await p.locator(".pn-tip").innerText(), "Kalendarz");
  await p.context().close();
  const m = await open("/panel", { w: 390, h: 844 });
  await m.getByRole("button", { name: "Otwórz menu" }).tap(); const dlg = m.locator(".pn-menu"); assert.ok(await dlg.isVisible());
  await m.keyboard.press("Escape"); assert.ok(!(await dlg.isVisible()));
  assert.equal(await m.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Otwórz menu");
  await m.getByRole("button", { name: "Otwórz menu" }).tap(); await dlg.getByRole("link", { name: "Kalendarz" }).tap(); await m.waitForURL(/kalendarz/); assert.ok(!(await dlg.isVisible()));
  await m.context().close();
});

test("telefon: lista godzin, szczegóły na cały ekran, główna akcja widoczna, tło nieaktywne", async () => {
  const b = await make("Telefon Gość");
  const p = await open("/panel/kalendarz", { w: 390, h: 844 });
  assert.ok(await p.locator(".dc-list").isVisible()); assert.ok(!(await p.locator(".dc-grid").isVisible()));
  const row = p.locator(`.dc-list [data-open="${b.id}"]`).first(); await row.scrollIntoViewIfNeeded(); const y = await p.evaluate(() => scrollY);
  await row.tap(); await ready(p, "Telefon Gość");
  const box = await panel(p).boundingBox(); assert.deepEqual([box.x, box.width, box.height], [0, 390, 844]);
  const btn = await p.locator(".sp-foot .btn").last().boundingBox(); assert.ok(btn.y + btn.height <= 844);
  assert.ok(await p.evaluate(() => document.getElementById("pn-work").inert));
  await p.goBack(); await panel(p).waitFor({ state: "detached" });
  assert.equal(await p.evaluate(() => scrollY), y); assert.ok(!(await p.evaluate(() => document.getElementById("pn-work").inert)));
  await p.getByRole("button", { name: "Siatka" }).tap(); await p.locator(".dc-grid").waitFor();
  assert.ok((await p.locator(".dc-grid").evaluate((e) => e.scrollTop)) > 0, "siatka zaczyna od bieżącej godziny");
  await p.context().close();
});

test("szerokości: brak przewijania strony w bok i pola dotyku co najmniej 44 px", async () => {
  const b = await make("Szerokości");
  const urls = ["/panel", "/panel/kalendarz", "/panel/kalendarz?widok=siatka", `/panel/kalendarz?rezerwacja=${b.id}`, "/panel/kalendarz?nowa=1", "/panel/rezerwacje", "/panel/klienci", "/panel/sprzedaz", "/panel/bony", "/panel/kody", "/panel/finanse", "/panel/rozliczenia", "/panel/faktury", "/panel/raporty", "/panel/sprawy", "/panel/ustawienia", "/panel/blokady", "/panel/zespol", "/panel/podlacz", "/panel/historia", "/panel/pomoc", "/panel/wydruk"];
  const bad = [];
  await Promise.all([[360, 740], [390, 844], [430, 932], [768, 1024], [1024, 768], [1366, 768], [1440, 900]].map(async ([w, h]) => {
    const p = await open("/panel", { w, h });
    for (const u of urls) {
      await p.goto(BASE + u, { waitUntil: "load" });
      if (u.includes("rezerwacja=")) await ready(p, "Szerokości");
      const s = await wide(p); if (s > 0) bad.push(`${w} ${u}: +${s}px`);
      if (w > 800 || !/kalendarz|panel$/.test(u)) continue;
      const small = await p.evaluate(() => [...document.querySelectorAll(".pn button, .pn a, .pn select, .pn input:not([type=checkbox])")].filter((e) => e.offsetParent && !e.closest(".pn-skip, .sp-contact, p, .dc-grid") && e.checkVisibility()).map((e) => [e, e.getBoundingClientRect()]).filter(([, r]) => r.width > 1 && (r.height < 43.5 || r.width < 43.5)).map(([e, r]) => `${e.className || e.tagName} „${(e.innerText || e.ariaLabel || "").slice(0, 20)}” ${Math.round(r.width)}×${Math.round(r.height)}`));
      if (small.length) bad.push(`${w} ${u}: ${[...new Set(small)].join("; ")}`);
    }
    await p.context().close();
  }));
  assert.deepEqual(bad, []);
});

test("tytuł widoku nie jest ucięty obok szczegółów, a pusty wieczór prowadzi do jutra", async () => {
  const next = new Date(Date.parse(day + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);
  const b = await make("Tytuł Widoku", 1, { day: next });
  for (const w of [1200, 1280, 1366, 1440]) {
    const p = await open(`/panel/kalendarz?dzien=${next}&rezerwacja=${b.id}`, { w }); await ready(p, "Tytuł Widoku");
    const r = await p.evaluate(() => { const h = document.querySelector(".pn-title h1"), t = document.querySelector(".pn-top"); return { title: h.scrollWidth - h.clientWidth, bar: t.scrollWidth - t.clientWidth, search: document.querySelector(".pn-search").offsetWidth }; });
    assert.ok(r.title <= 0 && r.bar <= 0 && r.search >= 90, `${w}: ${JSON.stringify(r)}`);
    if (w === 1366 && process.env.UI_SHOTS) await p.screenshot({ path: process.env.UI_SHOTS + "/1366-tytul.png" });
    await p.context().close();
  }
  const keep = now; now = new Date(day + "T22:30:00Z"); const p = await open("/panel"); now = keep;
  await p.getByRole("link", { name: "Zobacz jutro" }).click(); await p.waitForURL(new RegExp(`dzien=${next}`));
  await p.context().close();
});

test("klawiatura w siatce, ograniczony ruch i brak uwięzienia fokusu na szerokim ekranie", async () => {
  const b = await make("Klawiatura");
  const p = await open("/panel/kalendarz", { ctx: { reducedMotion: "reduce" } });
  await p.locator('.dc-cell[tabindex="0"]').focus(); await p.keyboard.press("ArrowDown"); await p.keyboard.press("ArrowRight");
  assert.match(await p.evaluate(() => document.activeElement.dataset.cell ?? ""), /^\d+:\d+$/);
  await p.locator(`.dc-col [data-open="${b.id}"]`).focus(); await p.keyboard.press("Enter"); await ready(p, "Klawiatura");
  assert.ok(await panel(p).evaluate((e) => e === document.activeElement));
  const seen = new Set(); for (let i = 0; i < 40; i++) { await p.keyboard.press("Shift+Tab"); seen.add(await p.evaluate(() => (document.activeElement.closest(".sp") ? "panel" : "strona"))); if (seen.has("strona")) break; }
  assert.ok(seen.has("strona"), "z panelu można wyjść klawiaturą");
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector(".pn-menu")).animationName), "none");
  await p.context().close();
});

test("role: recepcja nie widzi finansów ani ustawień firmy, zwrot zostaje dla szefa", async () => {
  const b = await make("Rola Recepcji");
  await api("PATCH", `/api/panel/rezerwacje/${b.id}`, { action: "pay", method: "CASH" });
  const p = await open(`/panel/kalendarz?rezerwacja=${b.id}`, { c: recCookie });
  await ready(p, "Rola Recepcji");
  const menu = await p.locator(".pn-side .pn-item").allInnerTexts();
  assert.ok(!menu.some((x) => /Finanse|Ustawienia/.test(x)), menu.join()); assert.ok(menu.some((x) => /Blokady/.test(x)));
  await p.getByRole("button", { name: "Odwołaj" }).click(); assert.match(await p.locator(".sp-list").innerText(), /tylko szef/);
  assert.equal(await p.locator(".sp-toggle").count(), 0);
  await p.context().close();
});

test("bez błędów JavaScript podczas całego przejścia", () => assert.deepEqual([...new Set(errors)], []));
