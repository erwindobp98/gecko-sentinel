import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { CoinGeckoClient } from "./src/coingecko.mjs";
import { fixtureOhlcv, fixturePools, fixtureTokenInfo } from "./src/fixtures.mjs";
import { scorePool } from "./src/scoring.mjs";
import { runAgent } from "./src/agent.mjs";
import { isSolanaAddress, verifyWalletSignature, walletSnapshot } from "./src/solana.mjs";

const root = fileURLToPath(new URL(".", import.meta.url));
if (existsSync(join(root, ".env"))) {
  for (const line of readFileSync(join(root, ".env"), "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
  }
}

const port = Number(process.env.PORT || 4173);
const client = new CoinGeckoClient({
  apiKey: process.env.COINGECKO_API_KEY,
  plan: process.env.COINGECKO_API_PLAN || "analyst",
  // Optional local-only transport: path to a connector helper script that
  // performs authenticated CoinGecko GETs without exposing the API key to
  // this app. Public deployments should use COINGECKO_API_KEY instead.
  connectorHelper: process.env.COINGECKO_CONNECTOR_HELPER || null,
});
const rpcUrl = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
const decisionLog = [];

const json = (res, status, body) => {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  res.end(JSON.stringify(body));
};

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 64_000) throw new Error("Request body too large");
    chunks.push(chunk);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
}

function withScores(pools, infoByMint = {}) {
  return pools.map((pool) => ({ ...pool, score: scorePool(pool, infoByMint[pool.baseToken?.address] ?? null) }));
}

async function radar(source, query) {
  if (!client.configured) {
    let pools = fixturePools;
    if (source === "new") pools = [...pools].sort((a, b) => Date.parse(b.poolCreatedAt) - Date.parse(a.poolCreatedAt));
    if (source === "search" && query) {
      const q = query.toLowerCase();
      pools = pools.filter((p) => `${p.baseToken.symbol} ${p.baseToken.name} ${p.baseToken.address}`.toLowerCase().includes(q));
    }
    return {
      mode: "fixture",
      source,
      fetchedAt: new Date().toISOString(),
      warning: "DEMO FIXTURE — synthetic offline data, not live market data. Set COINGECKO_API_KEY (or COINGECKO_CONNECTOR_HELPER locally) for live CoinGecko data.",
      pools: withScores(pools, fixtureTokenInfo),
    };
  }
  const pools = await client.radar(source, query);
  return { mode: "live", source, fetchedAt: new Date().toISOString(), pools: withScores(pools) };
}

async function tokenDetail(mint) {
  if (!client.configured) {
    const pool = fixturePools.find((p) => p.baseToken.address === mint);
    if (!pool) throw new Error("Fixture token not found. In fixture mode, choose a token from the demo radar.");
    const info = fixtureTokenInfo[mint];
    return {
      mode: "fixture",
      warning: "DEMO FIXTURE — synthetic offline data, not live market data.",
      token: { address: mint, name: pool.baseToken.name, symbol: pool.baseToken.symbol, priceUsd: pool.priceUsd, fdvUsd: pool.fdvUsd, totalReserveUsd: pool.reserveUsd },
      info,
      topHolders: [],
      pools: withScores([pool], fixtureTokenInfo),
      ohlcv: fixtureOhlcv(pool),
      errors: [],
    };
  }
  if (!isSolanaAddress(mint)) throw new Error("Invalid Solana mint address");
  const detail = await client.tokenDetail(mint);
  return { mode: "live", ...detail, pools: withScores(detail.pools, detail.info ? { [mint]: detail.info } : {}) };
}

const mime = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png" };

export const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname === "/api/health") {
      return json(res, 200, { ok: true, mode: client.configured ? "live" : "fixture", transport: client.transport, plan: client.plan, solanaRpcConfigured: Boolean(rpcUrl) });
    }
    if (url.pathname === "/api/radar") {
      const source = ["trending", "new", "search"].includes(url.searchParams.get("source")) ? url.searchParams.get("source") : "trending";
      return json(res, 200, await radar(source, url.searchParams.get("q") || ""));
    }
    if (url.pathname.startsWith("/api/token/")) {
      return json(res, 200, await tokenDetail(decodeURIComponent(url.pathname.slice("/api/token/".length))));
    }
    if (url.pathname === "/api/agent" && req.method === "POST") {
      const body = await readJson(req);
      const data = await radar(body.source || "trending", body.query || "");
      const result = runAgent({ question: body.question, pools: data.pools, watchlist: body.watchlist || [], mode: data.mode });
      decisionLog.unshift({ at: result.generatedAt, question: body.question, decision: result.decision, mode: data.mode });
      return json(res, 200, { ...result, decisionLog: decisionLog.slice(0, 12) });
    }
    if (url.pathname === "/api/wallet" && req.method === "POST") {
      const body = await readJson(req);
      return json(res, 200, await walletSnapshot(rpcUrl, String(body.address || "").trim()));
    }
    if (url.pathname === "/api/watchlist/verify" && req.method === "POST") {
      const body = await readJson(req);
      const valid = verifyWalletSignature(body);
      return json(res, valid ? 200 : 401, { valid, address: body.address });
    }
    if (url.pathname.startsWith("/api/")) return json(res, 404, { error: "Not found" });

    const requested = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    const safe = normalize(requested).replace(/^(\.\.[/\\])+/, "");
    const file = join(root, "public", safe);
    const content = await readFile(file);
    res.writeHead(200, {
      "content-type": mime[extname(file)] || "application/octet-stream",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "content-security-policy": "default-src 'self'; img-src 'self' https: data:; style-src 'self'; script-src 'self'; connect-src 'self'",
    });
    res.end(content);
  } catch (error) {
    json(res, error.message?.includes("ENOENT") ? 404 : 400, { error: error.message || "Request failed" });
  }
});

export default server;
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(port, () => console.log(`Gecko Sentinel http://localhost:${port} (${client.configured ? "LIVE CoinGecko" : "DEMO FIXTURE"})`));
}
