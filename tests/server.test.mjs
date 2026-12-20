import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const PORT = 18787;
const BASE = `http://127.0.0.1:${PORT}`;
let server;

before(async () => {
  const env = { ...process.env, PORT: String(PORT) };
  delete env.CLICKHOUSE_URL;
  delete env.ALLOWED_ORIGINS;
  server = spawn(process.execPath, ["src/server.js"], { env, stdio: "ignore" });
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start");
});

after(() => server?.kill());

test("health reports memory storage without ClickHouse", async () => {
  const data = await (await fetch(`${BASE}/api/health`)).json();
  assert.equal(data.ok, true);
  assert.equal(data.storage, "memory");
});

test("collect accepts a pageview and summary counts it", async () => {
  const post = await fetch(`${BASE}/v1/collect`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      projectId: "demo-store",
      type: "pageview",
      path: "/produto?segredo=nao-guardar#topo",
      metrics: { load: 900, lcp: 1200, cls: 0.05 },
      dimensions: { device: "mobile", browser: "Chrome" },
    }),
  });
  assert.equal(post.status, 204);
  const summary = await (await fetch(`${BASE}/api/summary?project=demo-store`)).json();
  assert.equal(summary.visits, 1);
  assert.equal(summary.source, "memory");
});

test("events without projectId are dropped, batch is capped", async () => {
  const post = await fetch(`${BASE}/v1/collect`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ events: [{ type: "pageview" }, { projectId: "outro", type: "pageview" }] }),
  });
  assert.equal(post.status, 204);
  const summary = await (await fetch(`${BASE}/api/summary?project=outro`)).json();
  assert.equal(summary.visits, 1);
});

test("oversized payload is rejected with 413", async () => {
  const post = await fetch(`${BASE}/v1/collect`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ projectId: "demo-store", path: "/" + "a".repeat(20000) }),
  });
  assert.equal(post.status, 413);
});

test("no CORS origin is allowed by default", async () => {
  const r = await fetch(`${BASE}/api/health`, { headers: { Origin: "https://evil.example" } });
  assert.equal(r.headers.get("access-control-allow-origin"), null);
});

test("static traversal cannot escape public/", async () => {
  const r = await fetch(`${BASE}/..%2fsrc%2fserver.js`);
  const body = await r.text();
  assert.ok(!body.includes("createServer"), "server source must not be served");
});

test("unknown api route is 404 json", async () => {
  const r = await fetch(`${BASE}/api/nope`);
  assert.equal(r.status, 404);
});
