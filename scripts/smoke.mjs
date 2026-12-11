import { spawn } from "node:child_process";

const port = 4187;
const child = spawn(process.execPath, ["server.mjs"], { env: { ...process.env, PORT: String(port), COINGECKO_API_KEY: "", COINGECKO_CONNECTOR_HELPER: "" }, stdio: ["ignore", "pipe", "pipe"] });
let output = "";
child.stdout.on("data", (d) => output += d);
child.stderr.on("data", (d) => output += d);
try {
  let health;
  for (let i = 0; i < 40; i++) {
    try { health = await fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.json()); break; }
    catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  if (!health?.ok) throw new Error(`Server did not start: ${output}`);
  const radar = await fetch(`http://127.0.0.1:${port}/api/radar?source=trending`).then((r) => r.json());
  if (radar.mode !== "fixture" || radar.pools.length < 5) throw new Error("Fixture radar smoke failed");
  const agent = await fetch(`http://127.0.0.1:${port}/api/agent`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: "Which pool is safest?" }) }).then((r) => r.json());
  if (!agent.toolCalls?.length || !agent.decision) throw new Error("Agent smoke failed");
  const home = await fetch(`http://127.0.0.1:${port}/`).then((r) => r.text());
  if (!home.includes("Gecko") || !home.includes("CoinGecko API")) throw new Error("Home smoke failed");
  console.log(`SMOKE OK mode=${health.mode} pools=${radar.pools.length} decision="${agent.decision}"`);
} finally {
  child.kill("SIGTERM");
}
