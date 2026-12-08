// Zero-dependency dev server for docs/ with live reload.
//   npm run dev   ->  http://localhost:5173
// CSS edits are hot-swapped without a page refresh; any other change reloads the page.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..", "docs");
const PORT = Number(process.env.PORT) || 5173;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

const CLIENT = `
(() => {
  const es = new EventSource("/__livereload");
  es.addEventListener("css", () => {
    document.querySelectorAll('link[rel="stylesheet"]').forEach((link) => {
      const url = new URL(link.href);
      if (url.origin !== location.origin) return;
      url.searchParams.set("v", Date.now());
      link.href = url.href;
    });
  });
  es.addEventListener("reload", () => location.reload());
})();`;

const clients = new Set();

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === "/__livereload") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    res.write(": connected\n\n");
    clients.add(res);
    req.on("close", () => clients.delete(res));
    return;
  }
  if (url.pathname === "/__livereload.js") {
    res.writeHead(200, { "Content-Type": TYPES[".js"], "Cache-Control": "no-store" });
    return res.end(CLIENT);
  }

  let file = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname)));
  if (!file.startsWith(ROOT)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (!fs.existsSync(file)) {
    res.writeHead(404, { "Content-Type": TYPES[".txt"] });
    return res.end("Not found");
  }

  const ext = path.extname(file).toLowerCase();
  const headers = { "Content-Type": TYPES[ext] || "application/octet-stream", "Cache-Control": "no-store" };
  if (ext === ".html") {
    const html = fs.readFileSync(file, "utf8").replace("</body>", '<script src="/__livereload.js"></script>\n</body>');
    res.writeHead(200, headers);
    return res.end(html);
  }
  res.writeHead(200, headers);
  fs.createReadStream(file).pipe(res);
});

let timer;
let changed = new Set();
fs.watch(ROOT, { recursive: true }, (_event, name) => {
  if (!name) return;
  changed.add(path.extname(name).toLowerCase());
  clearTimeout(timer);
  timer = setTimeout(() => {
    const onlyCss = [...changed].every((e) => e === ".css");
    changed = new Set();
    const msg = `event: ${onlyCss ? "css" : "reload"}\ndata: ${Date.now()}\n\n`;
    for (const c of clients) c.write(msg);
  }, 120);
});

// keep SSE connections alive
setInterval(() => { for (const c of clients) c.write(": ping\n\n"); }, 25000);

server.listen(PORT, () => {
  console.log(`Portfolio dev server running at http://localhost:${PORT}`);
  console.log(`Watching ${ROOT} for changes...`);
});
