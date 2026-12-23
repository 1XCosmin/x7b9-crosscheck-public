// Serve a built agent site on this computer with a keyless demo router answering on its
// route. The reference serve script serves static files only, so without this a visitor
// with no key gets no answer locally.
// Usage: node serve.mjs <site folder> <port> [host] [script module] [export name]
//   node kit/keyless-demo-router/serve.mjs sites/crosscheck 8090 127.0.0.1
// With no script module, the site's own _worker.js answers, if it has one.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { KeylessRouter } from "./router.js";

const [, , folder, port = "8090", host = "127.0.0.1", module, name = "default"] = process.argv;
if (!folder) {
  console.error("Usage: node serve.mjs <site folder> <port> [host] [script module] [export name]");
  process.exit(2);
}
const root = path.resolve(folder);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".hocon": "text/plain", ".txt": "text/plain" };
const ASSETS = {
  async fetch(request) {
    let file = decodeURIComponent(new URL(request.url).pathname);
    if (file.endsWith("/")) {
      file += "index.html";
    }
    const target = path.join(root, file);
    if (!target.startsWith(root + path.sep)) {
      return new Response("Not found", { status: 404 });
    }
    try {
      return new Response(fs.readFileSync(target), { headers: { "Content-Type": TYPES[path.extname(target)] || "application/octet-stream", "Access-Control-Allow-Origin": "*" } });
    } catch {
      return new Response("Not found", { status: 404 });
    }
  },
};
let worker = null;
if (module) {
  worker = new KeylessRouter((await import(pathToFileURL(path.resolve(module)).href))[name]).worker();
} else if (fs.existsSync(path.join(root, "_worker.js"))) {
  worker = (await import(pathToFileURL(path.join(root, "_worker.js")).href)).default;
}
http.createServer(async (incoming, outgoing) => {
  const chunks = [];
  for await (const chunk of incoming) {
    chunks.push(chunk);
  }
  const request = new Request(`http://${incoming.headers.host}${incoming.url}`, {
    method: incoming.method,
    headers: incoming.headers,
    body: ["GET", "HEAD"].includes(incoming.method) ? undefined : Buffer.concat(chunks),
  });
  const response = worker ? await worker.fetch(request, { ASSETS }) : await ASSETS.fetch(request);
  outgoing.statusCode = response.status;
  response.headers.forEach((value, key) => outgoing.setHeader(key, value));
  outgoing.end(Buffer.from(await response.arrayBuffer()));
}).listen(Number(port), host, () => console.log(`Serving ${root} at http://${host}:${port}/`));
