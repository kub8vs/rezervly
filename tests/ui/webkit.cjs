// Ta sama ścieżka w silniku Safari (WebKitGTK przez WebDriver). To nie jest test na fizycznym iPhonie.
//   xvfb-run -s "-screen 0 1600x1200x24" env UI_PASS=… node tests/ui/webkit.cjs [folder na zrzuty]
const http = require("node:http");
const { spawn } = require("node:child_process");
const { writeFileSync, mkdirSync } = require("node:fs");
const assert = require("node:assert/strict");
const TARGET = new URL(process.env.UI_BASE ?? "http://localhost:3200"), BASE = "http://localhost:4456", EMAIL = process.env.UI_EMAIL ?? "gokart4you@rezervly.pl", PASS = process.env.UI_PASS;
const BIN = process.env.WEBKIT_BIN ?? "/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser", OUT = process.argv[2];
// Ciasteczko sesji ma flagę Secure, a WebKit nie przyjmuje takich po http://localhost. Pośrednik zdejmuje ją tylko na czas testu.
const proxy = http.createServer((q, a) => {
  // okno przeglądarki nie schodzi poniżej ok. 450 px, więc szerokości telefonów sprawdzamy w ramce tej wielkości
  if (q.url.startsWith("/__ramka")) { const p = new URL(q.url, BASE).searchParams; a.setHeader("content-type", "text/html"); return a.end(`<body style="margin:0"><iframe style="border:0;display:block" width="${p.get("w")}" height="${p.get("h")}" src="${p.get("u").replace(/"/g, "")}"></iframe>`); }
  const r = http.request({ hostname: TARGET.hostname, port: TARGET.port, path: q.url, method: q.method, headers: q.headers }, (x) => { const h = { ...x.headers }; delete h["x-frame-options"]; delete h["content-security-policy"]; if (h["set-cookie"]) h["set-cookie"] = h["set-cookie"].map((c) => c.replace(/; ?secure/i, "")); a.writeHead(x.statusCode, h); x.pipe(a); });
  r.on("error", () => a.destroy()); q.pipe(r);
}).listen(4456);
const EL = "element-6066-11e4-a52e-4f735466cecf", KEY = { Escape: "\uE00C", Enter: "\uE007" };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const drv = spawn("WebKitWebDriver", ["--port=4455"], { stdio: "ignore" });
  let sid; const rows = [];
  const wd = async (m, u, d) => { const r = await fetch(`http://127.0.0.1:4455${u}`, { method: m, body: m === "POST" ? JSON.stringify(d ?? {}) : undefined }); const j = await r.json(); if (!r.ok) throw new Error(`${u}: ${j.value?.message || j.value?.error}`); return j.value; };
  const s = (m, u, d) => wd(m, `/session/${sid}${u}`, d);
  const js = (script, ...args) => s("POST", "/execute/sync", { script, args });
  const until = async (script, what, ...a) => { for (let i = 0; i < 80; i++) { const v = await js(script, ...a).catch(() => null); if (v) return v; await wait(100); } throw new Error("nie doczekano: " + what); };
  const find = (q) => s("POST", "/element", { using: "css selector", value: q }).then((e) => e[EL]);
  const click = async (q) => s("POST", `/element/${await find(q)}/click`);
  const type = async (q, text) => s("POST", `/element/${await find(q)}/value`, { text });
  const press = (k) => s("POST", "/actions", { actions: [{ type: "key", id: "k", actions: [{ type: "keyDown", value: KEY[k] }, { type: "keyUp", value: KEY[k] }] }] });
  const go = async (u) => { await s("POST", "/url", { url: BASE + u }); await until("return document.readyState==='complete' && !!document.querySelector('.pn, form')", u); await wait(400); };
  const size = async (w, h) => { await s("POST", "/window/rect", { width: w, height: h }); await wait(300); const [iw, ih] = await js("return [innerWidth, innerHeight]"); await s("POST", "/window/rect", { width: w + (w - iw), height: h + (h - ih) }); await wait(400); return js("return innerWidth"); };
  const shot = async (n) => { if (!OUT) return; mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/${n}.png`, Buffer.from(await s("GET", "/screenshot"), "base64")); };
  const step = async (name, f) => { try { await f(); rows.push([true, name]); } catch (e) { rows.push([false, `${name}: ${e.message.split("\n")[0]}`]); } };
  const gone = () => until("return !document.querySelector('.sp')", "zamknięcie szczegółów");
  try {
    for (let i = 0; i < 40; i++) { try { await fetch("http://127.0.0.1:4455/status"); break; } catch { await wait(100); } }
    const cap = await wd("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: BIN, args: ["--automation"] } } } });
    sid = cap.sessionId; console.log(cap.capabilities.browserName, cap.capabilities.browserVersion);
    await size(1366, 768);
    await step("panel bez logowania odsyła do logowania, po zalogowaniu wraca do kalendarza", async () => {
      await go("/panel/kalendarz"); assert.match(await js("return location.href"), /logowanie\?dalej=/);
      await type('input[type="email"]', EMAIL); await type('input[type="password"]', PASS); await click("form .btn");
      await until("return location.pathname==='/panel/kalendarz' && !!document.querySelector('.dc-ev')", "kalendarz");
      await until("return document.querySelector('.dc-grid').scrollTop>0", "przewinięcie do bieżącej godziny");
    });
    const id = await js("const g=document.querySelector('.dc-grid').getBoundingClientRect();const e=[...document.querySelectorAll('.dc-ev')].find(x=>{const r=x.getBoundingClientRect();return r.top>g.top+60&&r.bottom<g.bottom-20&&r.left>g.left+60&&r.right<g.left+500});return e&&e.dataset.open");
    const ev = `.dc-col [data-open="${id}"]`, at = () => js("const e=document.querySelector('.dc-grid');return [e.scrollTop,e.scrollLeft].join()");
    for (const how of ["X", "Escape", "Wstecz"]) await step(`szczegóły z prawej, zamknięcie: ${how}, kalendarz w tym samym miejscu, fokus wraca`, async () => {
      await js("document.querySelector(arguments[0]).scrollIntoView({block:'nearest',inline:'nearest'})", ev); const was = await at(); await click(ev); await until("return !!document.querySelector('.sp-name')", "szczegóły");
      const w = await js("return document.querySelector('.sp').getBoundingClientRect().width"); assert.ok(w >= 380 && w <= 440, `szerokość ${w}`);
      if (how === "X") { await shot("1366-szczegoly"); await click(".sp-x"); } else if (how === "Escape") await press("Escape"); else await s("POST", "/back");
      await gone(); { const now = await at(); assert.ok(now === was, `przewinięcie ${was} → ${now}`); } await until("return document.activeElement.dataset.open===arguments[0]", "fokus", id);
    });
    await step("notatka: zapis i ochrona niezapisanych zmian", async () => {
      await click(ev); await until("return !!document.querySelector('#sp-note')", "notatka"); await type("#sp-note", " webkit"); await press("Escape");
      await until("return !!document.querySelector('.sp-ask')", "pytanie"); await shot("1366-niezapisane"); await click(".sp-ask .btn"); await click(".sp-sec .btn");
      await until("return /Notatka zapisana/.test(document.querySelector('.sp').innerText)", "zapis"); await press("Escape"); await gone();
    });
    await step("puste pole otwiera formularz z godziną i stanowiskiem", async () => {
      await js("document.querySelector('.dc-cell[tabindex=\"0\"]').focus()"); await press("Enter");
      await until("return !!document.querySelector('.sp-pick.flow [aria-pressed=\"true\"]')", "formularz"); assert.match(await js("return location.search"), /g=\d\d%3A\d\d&s=/); await press("Escape"); await gone();
    });
    for (const [w, h] of [[1440, 900], [1366, 768], [1024, 768], [768, 1024], [430, 932], [390, 844], [360, 740]]) await step(`szerokość ${w}: strona nie przewija się w bok`, async () => {
      const phone = w < 500, W = phone ? "document.querySelector('iframe').contentWindow" : "window"; const bad = [];
      const real = await size(phone ? 700 : w, phone ? 960 : h); if (!phone) assert.equal(real, w, `okno ma ${real} px`);
      for (const [n, u] of [["dzis", "/panel"], ["kalendarz", "/panel/kalendarz"], ["siatka", "/panel/kalendarz?widok=siatka"], ["szczegoly", `/panel/kalendarz?rezerwacja=${id}`], ["nowa", "/panel/kalendarz?nowa=1"], ["rezerwacje", "/panel/rezerwacje"], ["ustawienia", "/panel/ustawienia"], ["finanse", "/panel/finanse"]]) {
        await s("POST", "/url", { url: BASE + (phone ? `/__ramka?w=${w}&h=${h}&u=${encodeURIComponent(u)}` : u) });
        const need = n === "szczegoly" ? ".sp-name" : n === "nowa" ? ".sp-times button" : ".pn-main > *";
        await until(`const d=${W}.document; return d.readyState==='complete' && !!d.querySelector('${need}')`, `${w} ${n}`); await wait(200);
        const x = await js(`return [${W}.innerWidth, ${W}.document.documentElement.scrollWidth-${W}.innerWidth]`); if (x[0] !== w) bad.push(`${n}: ${x[0]} px`); if (x[1] > 0) bad.push(`${n} +${x[1]}`);
        if (OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/${w}-${n}.png`, Buffer.from(await s("GET", "/screenshot"), "base64")); }
      }
      assert.deepEqual(bad, [], bad.join(", "));
    });
  } catch (e) { rows.push([false, e.message]); } finally { if (sid) await wd("DELETE", `/session/${sid}`).catch(() => {}); drv.kill(); }
  for (const [ok, t] of rows) console.log(ok ? "✔" : "✖", t);
  console.log(`${rows.filter((x) => x[0]).length}/${rows.length}`); process.exit(rows.every((x) => x[0]) ? 0 : 1);
})();
