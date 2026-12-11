import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { parsePools, parseTokenInfo, CoinGeckoClient } from "../src/coingecko.mjs";
import { scorePool } from "../src/scoring.mjs";
import { runAgent } from "../src/agent.mjs";
import { fixturePools, fixtureTokenInfo } from "../src/fixtures.mjs";
import { base58Decode, isSolanaAddress, parseTokenAccounts, verifyWalletSignature } from "../src/solana.mjs";

const scored = fixturePools.map((pool) => ({ ...pool, score: scorePool(pool, fixtureTokenInfo[pool.baseToken.address]) }));

test("risky fixture scores materially worse than healthy fixture", () => {
  const healthy = scored.find((p) => p.baseToken.symbol === "BAS");
  const risky = scored.find((p) => p.baseToken.symbol === "MIR");
  assert.ok(risky.score.risk > healthy.score.risk + 25);
  assert.ok(risky.score.factors.some((f) => f.key === "authority"));
});

test("CoinGecko pool parser maps included tokens and numeric fields", () => {
  const pools = parsePools({
    data: [{ id: "solana_pool", attributes: { address: "pool", name: "ABC / SOL", base_token_price_usd: "0.5", reserve_in_usd: "1000", volume_usd: { h24: "250" }, price_change_percentage: { h1: "2" }, transactions: {} }, relationships: { base_token: { data: { id: "solana_mint" } }, quote_token: { data: { id: "solana_sol" } }, dex: { data: { id: "raydium" } } } }],
    included: [
      { id: "solana_mint", attributes: { address: "mint", name: "ABC Token", symbol: "ABC" } },
      { id: "solana_sol", attributes: { address: "sol", name: "SOL", symbol: "SOL" } },
      { id: "raydium", attributes: { name: "Raydium" } },
    ],
  });
  assert.equal(pools[0].baseToken.symbol, "ABC");
  assert.equal(pools[0].reserveUsd, 1000);
  assert.equal(pools[0].dex, "Raydium");
});

test("token info parser preserves holder and authority fields", () => {
  const info = parseTokenInfo({ data: { attributes: { address: "mint", gt_score: 72.5, holders: { count: 100, distribution_percentage: { top_10: "31.5" } }, mint_authority: "no", freeze_authority: "yes", is_honeypot: "unknown" } } });
  assert.equal(info.holders.distributionPercentage.top_10, 31.5);
  assert.equal(info.freezeAuthority, "yes");
});

test("Analyst client uses pro base URL and pro header without exposing key in URL", async () => {
  let seen;
  const client = new CoinGeckoClient({ apiKey: "secret-test", plan: "analyst", fetchImpl: async (url, options) => { seen = { url: String(url), options }; return { ok: true, json: async () => ({ data: [] }) }; } });
  await client.radar("trending");
  assert.match(seen.url, /^https:\/\/pro-api\.coingecko\.com\/api\/v3\/onchain\/networks\/solana\/trending_pools/);
  assert.equal(seen.options.headers["x-cg-pro-api-key"], "secret-test");
  assert.doesNotMatch(seen.url, /secret-test/);
});

test("connector helper transport is live without an API key in the app", async () => {
  let seen;
  const client = new CoinGeckoClient({
    connectorHelper: "/opt/connectors/coingecko.py",
    execImpl: async (command, args) => {
      seen = { command, args };
      return JSON.stringify({ status: 200, data: { data: [] } });
    },
  });
  assert.equal(client.configured, true);
  assert.equal(client.transport, "connector-helper");
  await client.radar("trending");
  assert.equal(seen.command, "python3");
  assert.equal(seen.args[0], "/opt/connectors/coingecko.py");
  assert.equal(seen.args[1], "get");
  assert.match(seen.args[2], /^\/api\/v3\/onchain\/networks\/solana\/trending_pools\?/);
  assert.equal(seen.args[3], "--full");
});

test("connector helper HTTP errors surface as client errors", async () => {
  const client = new CoinGeckoClient({
    connectorHelper: "/opt/connectors/coingecko.py",
    execImpl: async () => JSON.stringify({ status: 429, data: { status: { error_message: "rate limited" } } }),
  });
  await assert.rejects(() => client.radar("new"), /rate limited/);
});

test("API key transport wins when both key and helper are set", () => {
  const client = new CoinGeckoClient({ apiKey: "secret-test", connectorHelper: "/opt/connectors/coingecko.py" });
  assert.equal(client.transport, "api-key");
});

test("agent compares mentioned tokens with deterministic tool trace", () => {
  const result = runAgent({ question: "Compare AUR vs MIR", pools: scored, mode: "fixture" });
  assert.match(result.answer, /AUR is the lower-risk/);
  assert.deepEqual(result.toolCalls.map((t) => t.name), ["inspect_token", "inspect_token"]);
});

test("agent answers Indonesian safest question", () => {
  const result = runAgent({ question: "Mana yang paling aman?", pools: scored });
  assert.match(result.answer, /healthiest/);
  assert.equal(result.toolCalls[0].name, "scan_radar");
});

test("Solana address and token account parsing", () => {
  assert.equal(isSolanaAddress("So11111111111111111111111111111111111111112"), true);
  assert.equal(isSolanaAddress("not-an-address"), false);
  const parsed = parseTokenAccounts({ value: [{ pubkey: "acct", account: { data: { parsed: { info: { mint: "mint", owner: "owner", tokenAmount: { uiAmountString: "12.5", decimals: 6 } } } } } }] }, "program");
  assert.equal(parsed[0].amount, "12.5");
});

test("wallet Ed25519 signature verification", () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const jwk = publicKey.export({ format: "jwk" });
  const raw = Buffer.from(jwk.x, "base64url");
  // Encode raw public key as base58 for the verifier.
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let value = BigInt(`0x${raw.toString("hex")}`);
  let address = "";
  while (value > 0n) { address = alphabet[Number(value % 58n)] + address; value /= 58n; }
  address = "1".repeat(raw.findIndex((b) => b !== 0)) + address;
  assert.equal(base58Decode(address).length, 32);
  const message = "Gecko Sentinel watchlist";
  const signature = sign(null, Buffer.from(message), privateKey).toString("base64");
  assert.equal(verifyWalletSignature({ address, message, signature }), true);
  assert.equal(verifyWalletSignature({ address, message: "tampered", signature }), false);
});
