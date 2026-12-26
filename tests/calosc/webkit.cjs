// Testy całości w silniku Safari (WebKitGTK MiniBrowser przez WebDriver). To NIE jest fizyczny iPhone.
const http = require("http"), { spawn } = require("child_process"), fs = require("fs");
const OUT = "/tmp/e2e/po-webkit"; fs.mkdirSync(OUT, { recursive: true });
const res = []; const ok = (n, p, i = "") => { res.push({ name: "[webkit] " + n, pass: !!p, info: i }); console.log(`${p ? "OK  " : "BŁĄD"} | [webkit] ${n}${i ? " | " + i : ""}`); };
// pośrednicy: zdejmują Secure z ciasteczek (WebKit nie przyjmuje ich po http://localhost) i X-Frame-Options (ramki szerokości telefonu)
function px(port, target, rewrite) {
  http.createServer((q, a) => {
    if (q.url.startsWith("/__ramka")) { const p = new URL(q.url, "http://x").searchParams; a.setHeader("content-type", "text/html"); return a.end(`<body style="margin:0"><iframe id="f" style="border:0;display:block" width="${p.get("w")}" height="${p.get("h")}" src="${p.get("u").replace(/"/g, "")}"></iframe>`); }
    const r = http.request({ hostname: "127.0.0.1", port: target, path: q.url, method: q.method, headers: { ...q.headers, "accept-encoding": "identity" } }, (x) => {
      const h = { ...x.headers }; delete h["x-frame-options"]; delete h["content-security-policy"];
      if (h["set-cookie"]) h["set-cookie"] = h["set-cookie"].map((c) => c.replace(/; ?secure/i, ""));
      if (rewrite && /text\/html/.test(h["content-type"] || "")) { let b = ""; x.on("data", (c) => (b += c)); x.on("end", () => { b = b.replace(/localhost:4100/g, "localhost:4101"); delete h["content-length"]; a.writeHead(x.statusCode, h); a.end(b); }); return; }
      a.writeHead(x.statusCode, h); x.pipe(a);
    });
    r.on("error", () => a.destroy()); q.pipe(r);
  }).listen(port);
}
px(4101, 4100, false); px(4201, 4200, true);
const drv = spawn("WebKitWebDriver", ["--port=4455"], { stdio: "ignore" });
const wd = async (m, u, d) => { const r = await fetch("http://localhost:4455" + u, { method: m, headers: { "content-type": "application/json" }, body: d && JSON.stringify(d) }); const j = await r.json(); if (j.value && j.value.error) throw new Error(j.value.error + ": " + j.value.message); return j.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  await sleep(1500);
  let sid;
  try {
    sid = (await wd("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: "/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser", args: ["--automation"] } } } })).sessionId;
    const s = (m, u, d) => wd(m, `/session/${sid}${u}`, d);
    const go = async (u, w = 1500) => { await s("POST", "/url", { url: u }); await sleep(w); };
    const js = (f, args = []) => s("POST", "/execute/async", { script: `const done=arguments[arguments.length-1];(async()=>{try{done(await (${f})(...arguments));}catch(e){done("ERR "+e)}})()`, args });
    const shot = async (n) => fs.writeFileSync(`${OUT}/${n}.png`, Buffer.from(await s("GET", "/screenshot"), "base64"));
    await s("POST", "/window/rect", { width: 1366, height: 768 });
    // 7.1 wejście właściciela ze strony
    await go("http://localhost:4201/");
    const href = await js(() => document.querySelector('a[data-demo="owner"]').href);
    await go(href, 3500);
    const url = await s("GET", "/url"); const body = await js(() => document.body.innerText);
    ok("7.1 panel właściciela bez hasła", /4101\/panel/.test(url) && !/type="password"/.test(await js(() => document.body.innerHTML)), url);
    ok("7.1 pasek demo widoczny", /dane przykładowe/.test(body) && /Zresetuj moje demo/.test(body));
    await shot("panel-1366");
    await go("http://localhost:4101/panel/kalendarz", 2500);
    const opened = await js(async () => { const e = document.querySelector(".dc-col [data-open]"); if (!e) return "brak"; e.click(); await new Promise((r) => setTimeout(r, 800)); return !!document.querySelector(".sp, [role=dialog], aside") && !!document.querySelector(".dc-col"); });
    ok("7.1 szczegóły z prawej przy kalendarzu", opened === true, String(opened));
    await shot("kalendarz-szczegoly-1366");
    // 7.2 rezerwacja grupowa i widok właściciela (ta sama sesja: gość i właściciel)
    const g = await js(async () => {
      const st = await fetch("/api/demo/sesja").then((r) => r.json());
      const pub = await fetch(`/api/public/${st.slug}`).then((r) => r.json()); const svc = pub.services[0];
      for (let d = 1; d < 8; d++) { const day = new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
        const sl = await fetch(`/api/public/${st.slug}/sloty?usluga=${svc.id}&data=${day}&ile=2`).then((r) => r.json());
        const x = (sl.slots || []).find((y) => y.free.length >= 2); if (!x) continue;
        const r = await fetch(`/api/public/${st.slug}/rezerwuj`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ serviceId: svc.id, start: x.start, resourceIds: x.free.slice(0, 2), name: "Ewa Safari", phone: "+48 500 600 701", email: "" }) });
        const f = await fetch("/api/panel/szukaj?q=Ewa%20Safari").then((r) => r.json());
        return { s: r.status, n: f.list.length, res: f.list[0] && f.list[0].res.length }; }
      return null; });
    ok("7.2 dwa gokarty, właściciel widzi jedną grupę", g && g.s === 200 && g.n === 1 && g.res === 2, JSON.stringify(g));
    // ciasteczka nie zależą od portu: lokalnie rz_demo z :4101 trafia też na :3200. Czyścimy je, jak w osobnej przeglądarce
    // (na produkcji gokart4you.vercel.app i domain-rezerwacje.vercel.app to różne domeny, więc ciasteczko się nie przenosi)
    await s("DELETE", "/cookie");
    await go("http://localhost:3200/panel", 1500);
    ok("7.2 zwykły panel wymaga logowania", /logowanie/.test(await s("GET", "/url")));
    // 7.3 asystent
    await go("http://localhost:4101/", 2000);
    const chat = await js(async () => { const b = [...document.querySelectorAll("button")].find((x) => /Zapytaj o rezerwację/.test(x.getAttribute("aria-label") || x.textContent)); if (!b) return "brak"; b.click(); await new Promise((r) => setTimeout(r, 600)); return /Pomogę znaleźć termin/.test(document.body.innerText); });
    ok("7.3 asystent otwiera się z powitaniem", chat === true, String(chat));
    await shot("asystent-1366");
    // 7.4 strona programu
    await go("http://localhost:4201/founding-partners/", 2000);
    const fp = await js(() => document.body.innerText);
    ok("7.4 strona programu z licznikiem z silnika", /Pięć firm\.\s+Wspólny start\./.test(fp) && /Wolne: \d z 5/.test(fp));
    await shot("founding-partners-1366");
    // 7.5 szerokości: telefony w ramce (okno nie schodzi poniżej ~450 px), reszta oknem
    for (const w of [360, 390, 430, 768, 1024, 1366, 1440]) {
      const h = w < 800 ? 844 : w === 1366 ? 768 : 900;
      const pages = ["http://localhost:4201/", "http://localhost:4201/founding-partners/", "http://localhost:4101/panel", "http://localhost:4101/panel/kalendarz", "http://localhost:4101/"];
      const out = [];
      for (const u of pages) {
        if (w < 450) {
          const host = u.startsWith("http://localhost:4201") ? "http://localhost:4201" : "http://localhost:4101";
          await s("POST", "/window/rect", { width: 1000, height: 950 });
          await go(`${host}/__ramka?w=${w}&h=${h}&u=${encodeURIComponent(u)}`, 3000);
          out.push(await js(() => { const d = document.getElementById("f").contentDocument.documentElement; return d.scrollWidth - d.clientWidth; }));
          if (u.endsWith("4201/") && (w === 390)) await shot(`strona-${w}`);
          if (u.endsWith("/panel") && w === 390) await shot(`panel-${w}`);
        } else {
          await s("POST", "/window/rect", { width: w, height: h });
          await go(u, 2200);
          out.push(await js(() => document.documentElement.scrollWidth - document.documentElement.clientWidth));
          if (u.endsWith("4201/") && (w === 768 || w === 1440)) await shot(`strona-${w}`);
        }
      }
      ok(`7.5 ${w}px: bez poziomego przewijania`, out.every((x) => typeof x === "number" && x <= 1), out.join(","));
    }
  } catch (e) { ok("przebieg", false, String(e).slice(0, 300)); }
  finally { if (sid) await wd("DELETE", `/session/${sid}`).catch(() => {}); drv.kill();
    fs.writeFileSync("/tmp/e2e/wynik-webkit.json", JSON.stringify(res, null, 1));
    console.log(`\n${res.filter((r) => r.pass).length} z ${res.length} OK`); process.exit(0); }
})();
