// Lokalna integracja: gokart4you (demo/dist) na :4100 z przepisaniem do silnika :3200 jak w demo/vercel.json; strona na :4200.
const http = require("http"), fs = require("fs"), path = require("path");
const ENGINE = { host: "127.0.0.1", port: 3200 };
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2", ".json": "application/json" };
function file(res, p) { fs.readFile(p, (e, b) => { if (e) { res.statusCode = 404; return res.end("404"); } res.setHeader("content-type", types[path.extname(p)] || "application/octet-stream"); res.end(b); }); }
function proxy(req, res) {
  const p = http.request({ ...ENGINE, path: req.url, method: req.method, headers: { ...req.headers, host: "localhost:4100", "x-forwarded-for": req.socket.remoteAddress } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  p.on("error", () => { res.statusCode = 502; res.end("silnik niedostępny"); });
  req.pipe(p);
}
http.createServer((req, res) => {
  const u = req.url.split("?")[0];
  if (/^\/(api|panel|_next|podglad)(\/|$)/.test(u) || u === "/widget.js" || u === "/logowanie") return proxy(req, res);
  const root = path.resolve(__dirname, "../../home/user/rezervly/demo/dist");
  const f = path.join("/home/user/rezervly/demo/dist", u);
  if (u !== "/" && fs.existsSync(f) && fs.statSync(f).isFile()) return file(res, f);
  file(res, "/home/user/rezervly/demo/dist/index.html");
}).listen(4100);
http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split("?")[0]);
  let f = path.join("/home/user/rezervly/strona", u);
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
  if (!fs.existsSync(f)) { res.statusCode = 404; return res.end("404"); }
  if (f.endsWith(".html")) {
    const h = fs.readFileSync(f, "utf8").replace("<head>", '<head><script>window.REZERVLY_API="http://localhost:3200";window.REZERVLY_DEMO="http://localhost:4100"</script>');
    res.setHeader("content-type", types[".html"]); return res.end(h);
  }
  file(res, f);
}).listen(4200);
