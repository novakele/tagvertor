/**
 * Prepare a test Caido for the pictures: a new project with Replay sessions and
 * HTTP History rows on shop.test, and Tagvertor uninstalled so the install can be shown.
 * Run server.mjs first. Never use a Caido with client data.
 */
import { createReplaySession, graphql, rawRequest, routeHost, sendThroughProxy, uninstallPlugin, useNewProject } from "caido-pictures";

const PORT = Number(process.env.SHOP_PORT ?? 9080);
await routeHost("shop.test", process.env.SHOP_IP ?? "127.0.0.1");
await useNewProject("README pictures");
await uninstallPlugin("tagvertor");

// A Caido scope so the Setup tab's "Follow a Caido scope" dropdown has something
// to pick (the `scope` picture). Idempotent across re-runs.
try {
  const { scopes } = await graphql(`query { scopes { name } }`);
  if (!(scopes ?? []).some((s) => s.name === "Shop staging")) {
    await graphql(
      `mutation ($input: CreateScopeInput!) {
         createScope(input: $input) { scope { id } error { __typename } }
       }`,
      { input: { name: "Shop staging", allowlist: ["*.shop.test"], denylist: ["cdn.shop.test"] } },
    );
  }
} catch (e) {
  console.log(`scope seed skipped: ${e.message}`);
}

const replay = (name, raw) => createReplaySession(name, raw, { host: "shop.test", port: PORT });
const order = '{"user":"admin","note":"<@base64>hello world</@base64>"}';

await replay("Login", rawRequest(["POST /api/login HTTP/1.1", "Host: shop.test", "Content-Type: application/json"], '{"user":"admin","note":"hello world"}'));
await replay("Signed request", rawRequest([
  "POST /api/order HTTP/1.1", "Host: shop.test", "Content-Type: application/json",
  "Authorization: Bearer <@get_token/>", "X-Request-Id: <@uuid/>",
  "X-Signature: <@hmac_sha256('my-key')><@context_body/></@hmac_sha256>",
], order));
await replay("ASP.NET login", rawRequest([
  "POST /account/login.aspx?ReturnUrl=%2Fadmin HTTP/1.1", "Host: shop.test",
  "Cookie: __cf_bm=Zk3demo.bm-1.0.1.1-demo; ASP.NET_SessionId=<@get_token/>; cf_clearance=demo-clearance-1.2.1.1-xxxxxxxxxxxxxxxxxxxxxxxxxxxx; __RequestVerificationToken=demo-rvt; theme=dark; _ga=GA1.1.1.1",
  "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  "Accept: text/html,application/xhtml+xml", "Accept-Language: en-CA,en;q=0.9", "Accept-Encoding: gzip, deflate, br",
  "Cache-Control: max-age=0", "Origin: https://shop.test", "Referer: https://shop.test/account/login.aspx",
  'Sec-Ch-Ua: "Chromium";v="140"', "Sec-Ch-Ua-Mobile: ?0", 'Sec-Ch-Ua-Platform: "Windows"',
  "Sec-Fetch-Dest: document", "Sec-Fetch-Mode: navigate", "Sec-Fetch-Site: same-origin", "Sec-Fetch-User: ?1",
  "Upgrade-Insecure-Requests: 1", "Content-Type: application/x-www-form-urlencoded",
], aspBody()));

// HTTP History rows: one with tags, one without.
const base = `http://shop.test:${PORT}`;
await sendThroughProxy({
  method: "POST", url: `${base}/api/profile`,
  headers: { Accept: "*/*", "User-Agent": "Mozilla/5.0", "Content-Type": "application/json" },
  body: '{"name":"<@base64>hello world</@base64>","id":"<@uuid/>"}',
});
await sendThroughProxy({ url: `${base}/cart`, headers: { Accept: "*/*", "User-Agent": "Mozilla/5.0" } });
console.log("Ready: project \"README pictures\", 3 Replay sessions, 2 HTTP History rows, Tagvertor uninstalled");

/** A login form with a long made-up __VIEWSTATE, the same at every run. */
function aspBody() {
  let seed = 1;
  const bytes = Buffer.alloc(45000, 0).map(() => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed >> 16;
  });
  const vs = encodeURIComponent(bytes.toString("base64"));
  return `__EVENTTARGET=&__EVENTARGUMENT=&__VIEWSTATE=${vs}&__VIEWSTATEGENERATOR=C2EE9ABB&__EVENTVALIDATION=${vs.slice(0, 900)}&user=<@urlencode><@base64>admin' OR 1=1--</@base64></@urlencode>&pass=x&go=Sign+in`;
}
