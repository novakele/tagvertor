/**
 * A test server that answers with what it received, as JSON: request line, headers
 * (with their original case) and body. Use it to show what a plugin really sent.
 *
 *   HOST=127.0.0.1 PORT=9080 node echo-server.mjs
 */
import http from "node:http";

const host = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? 9080);

http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const headers = {};
    for (let i = 0; i < req.rawHeaders.length; i += 2) headers[req.rawHeaders[i]] = req.rawHeaders[i + 1];
    const out = JSON.stringify({
      received: { request: `${req.method} ${req.url} HTTP/${req.httpVersion}`, headers, body: Buffer.concat(chunks).toString("utf8") },
    }, null, 2);
    res.writeHead(200, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(out) });
    res.end(out);
  });
}).listen(port, host, () => console.log(`Echo server on http://${host}:${port}`));
