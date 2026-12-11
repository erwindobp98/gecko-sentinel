const $ = (selector) => document.querySelector(selector);
const state = { source: "trending", query: "", pools: [], mode: "fixture", watchlist: JSON.parse(localStorage.getItem("sentinel-watchlist") || "[]"), wallet: null };
const fmtUsd = (v) => {
  if (v == null) return "n/a";
  if (Math.abs(v) >= 10000) return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 }).format(v);
  if (Math.abs(v) < 0.01 && v !== 0) return `$${v.toPrecision(3)}`;
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 4 }).format(v);
};
const fmtPct = (v) => v == null ? "n/a" : `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;
const riskClass = (risk) => risk >= 65 ? "risk-high" : risk >= 45 ? "risk-mid" : "risk-low";
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function api(path, options) {
  const response = await fetch(path, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`);
  return body;
}

function renderPools() {
  const grid = $("#poolGrid");
  $("#kpiPools").textContent = state.pools.length;
  const risks = state.pools.map((p) => p.score.risk).sort((a, b) => a - b);
  $("#kpiRisk").textContent = risks.length ? risks[Math.floor(risks.length / 2)] : "—";
  $("#kpiFlags").textContent = state.pools.filter((p) => p.score.risk >= 65).length;
  $("#kpiWatch").textContent = state.watchlist.length;
  if (!state.pools.length) { grid.innerHTML = `<p class="empty">No pools matched. Try another search.</p>`; return; }
  grid.innerHTML = state.pools.map((pool) => `
    <article class="pool-card" data-mint="${escapeHtml(pool.baseToken.address)}" tabindex="0">
      <div class="pool-top"><div><div class="symbol">${escapeHtml(pool.baseToken.symbol || "?")}</div><div class="dex">${escapeHtml(pool.baseToken.name || pool.name)} · ${escapeHtml(pool.dex || "DEX")}</div></div>
      <div class="score-ring" style="--score:${100 - pool.score.risk}"><span>${pool.score.risk}</span></div></div>
      <dl><div><dt>Price</dt><dd>${fmtUsd(pool.priceUsd)}</dd></div><div><dt>1h</dt><dd>${fmtPct(pool.priceChange?.h1)}</dd></div>
      <div><dt>Liquidity</dt><dd>${fmtUsd(pool.reserveUsd)}</dd></div><div><dt>24h volume</dt><dd>${fmtUsd(pool.volumeUsd?.h24)}</dd></div>
      <div><dt>Opportunity</dt><dd>${pool.score.opportunity}/100</dd></div><div><dt>Confidence</dt><dd>${pool.score.confidence}%</dd></div></dl>
      <div class="verdict ${riskClass(pool.score.risk)}">${escapeHtml(pool.score.verdict)}</div>
      <div class="card-actions"><span>Inspect</span><span data-watch="${escapeHtml(pool.baseToken.address)}">${state.watchlist.includes(pool.baseToken.address) ? "★ Watching" : "☆ Watch"}</span></div>
    </article>`).join("");
  grid.querySelectorAll(".pool-card").forEach((card) => {
    card.addEventListener("click", (event) => {
      const watch = event.target.closest("[data-watch]");
      if (watch) { toggleWatch(watch.dataset.watch); return; }
      inspect(card.dataset.mint);
    });
  });
}

function toggleWatch(mint) {
  state.watchlist = state.watchlist.includes(mint) ? state.watchlist.filter((m) => m !== mint) : [...state.watchlist, mint];
  localStorage.setItem("sentinel-watchlist", JSON.stringify(state.watchlist));
  renderPools();
}

async function loadRadar() {
  $("#poolGrid").innerHTML = `<p class="empty">Scanning Solana pools…</p>`;
  try {
    const params = new URLSearchParams({ source: state.source, q: state.query });
    const data = await api(`/api/radar?${params}`);
    state.pools = data.pools;
    state.mode = data.mode;
    const badge = $("#modeBadge");
    badge.textContent = data.mode === "live" ? "● LIVE · CoinGecko API" : "● DEMO FIXTURE · not live";
    badge.classList.toggle("live", data.mode === "live");
    $("#modeNote").textContent = data.mode === "live" ? `Live data fetched ${new Date(data.fetchedAt).toLocaleTimeString()}.` : "Offline fixture mode for development and demo rehearsal. Add COINGECKO_API_KEY on the server for live data.";
    const warning = $("#warning");
    warning.textContent = data.warning || "";
    warning.classList.toggle("hidden", !data.warning);
    renderPools();
    if (state.pools[0]) inspect(state.pools[0].baseToken.address, false);
  } catch (error) {
    $("#poolGrid").innerHTML = `<p class="empty">Radar failed: ${escapeHtml(error.message)}. Check the server API key and try again.</p>`;
  }
}

function drawChart(ohlcv) {
  const canvas = $("#chart");
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!ohlcv?.length) { ctx.fillStyle = "#9db8aa"; ctx.fillText("OHLCV unavailable", 24, 40); return; }
  const closes = ohlcv.map((row) => Number(row[4])).filter(Number.isFinite);
  const min = Math.min(...closes), max = Math.max(...closes), range = max - min || 1;
  ctx.strokeStyle = "rgba(141,255,190,.16)";
  for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(0, canvas.height * i / 4); ctx.lineTo(canvas.width, canvas.height * i / 4); ctx.stroke(); }
  ctx.beginPath();
  closes.forEach((value, i) => {
    const x = 18 + i * (canvas.width - 36) / Math.max(1, closes.length - 1);
    const y = canvas.height - 24 - ((value - min) / range) * (canvas.height - 48);
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.strokeStyle = "#54f29a"; ctx.lineWidth = 3; ctx.stroke();
  ctx.lineTo(canvas.width - 18, canvas.height - 18); ctx.lineTo(18, canvas.height - 18); ctx.closePath();
  ctx.fillStyle = "rgba(84,242,154,.12)"; ctx.fill();
}

async function inspect(mint, scroll = true) {
  $("#detailTitle").textContent = "Inspecting token…";
  try {
    const detail = await api(`/api/token/${encodeURIComponent(mint)}`);
    const pool = detail.pools?.[0];
    const symbol = detail.token?.symbol || detail.info?.symbol || pool?.baseToken?.symbol || "Token";
    $("#detailTitle").textContent = `${symbol} · risk ${pool?.score?.risk ?? "n/a"}/100`;
    $("#detailMeta").textContent = `${detail.info?.description || "CoinGecko token inspection"}${detail.info?.gtScore != null ? ` GT Score ${detail.info.gtScore.toFixed(1)}/100.` : ""}${detail.errors?.length ? ` Partial data: ${detail.errors.join("; ")}` : ""}`;
    drawChart(detail.ohlcv);
    $("#factorList").innerHTML = (pool?.score?.factors || []).map((f) => `
      <div class="factor"><div><strong>${escapeHtml(f.label)}</strong><small>${escapeHtml(f.evidence)}</small></div>
      <div class="bar"><i style="width:${f.risk}%"></i></div><strong class="${riskClass(f.risk)}">${f.risk}</strong></div>`).join("");
    const isFixture = detail.mode === "fixture";
    $("#detailLinks").innerHTML = isFixture
      ? `<span class="muted">Fixture mint — explorer links disabled to avoid implying a real asset.</span>`
      : `<a href="https://solscan.io/token/${encodeURIComponent(mint)}" target="_blank" rel="noreferrer">Solscan mint</a>
         <a href="https://www.geckoterminal.com/solana/tokens/${encodeURIComponent(mint)}" target="_blank" rel="noreferrer">GeckoTerminal</a>
         <button class="ghost" id="detailWatch">${state.watchlist.includes(mint) ? "★ Watching" : "☆ Add to watchlist"}</button>`;
    $("#detailWatch")?.addEventListener("click", () => toggleWatch(mint));
    if (scroll) $("#detailPanel").scrollIntoView({ behavior: "smooth", block: "center" });
  } catch (error) {
    $("#detailTitle").textContent = "Inspection failed";
    $("#detailMeta").textContent = error.message;
    drawChart([]);
    $("#factorList").innerHTML = "";
  }
}

function addMessage(text, kind = "agent-msg", trace = []) {
  const div = document.createElement("div");
  div.className = `msg ${kind}`;
  div.textContent = text;
  if (trace.length) {
    const small = document.createElement("div");
    small.className = "tool-trace";
    small.textContent = trace.map((t) => `↳ ${t.name}(${JSON.stringify(t.args)}) → ${t.result}`).join("\n");
    div.append(small);
  }
  $("#chat").append(div);
  $("#chat").scrollTop = $("#chat").scrollHeight;
}

async function askAgent(question) {
  addMessage(question, "user-msg");
  try {
    const result = await api("/api/agent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question, source: state.source, query: state.query, watchlist: state.watchlist }) });
    addMessage(`${result.answer}\n\nDecision: ${result.decision}`, "agent-msg", result.toolCalls);
    $("#decisionLog").innerHTML = result.decisionLog.map((d) => `<li><strong>${new Date(d.at).toLocaleTimeString()}</strong> · ${escapeHtml(d.decision)} <span class="muted">(${escapeHtml(d.mode)})</span></li>`).join("");
  } catch (error) { addMessage(`Agent error: ${error.message}`); }
}

document.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
  tab.classList.add("active"); state.source = tab.dataset.source; state.query = ""; $("#searchInput").value = ""; loadRadar();
}));
$("#searchForm").addEventListener("submit", (event) => { event.preventDefault(); state.source = "search"; state.query = $("#searchInput").value.trim(); loadRadar(); });
$("#refreshBtn").addEventListener("click", loadRadar);
$("#scanBtn").addEventListener("click", async () => { await loadRadar(); askAgent("Scan the radar and summarize the safest and highest-opportunity pools"); document.querySelector("#agent").scrollIntoView({ behavior: "smooth" }); });
$("#agentForm").addEventListener("submit", (event) => { event.preventDefault(); const q = $("#agentInput").value.trim(); if (q) { $("#agentInput").value = ""; askAgent(q); } });
document.querySelectorAll(".suggestions button").forEach((button) => button.addEventListener("click", () => askAgent(button.textContent)));

function walletProvider() { return window.phantom?.solana || window.solana || window.solflare; }
$("#connectBtn").addEventListener("click", async () => {
  const provider = walletProvider();
  if (!provider) { $("#walletResult").textContent = "No Phantom/Solflare provider found. Paste a public address below instead."; return; }
  try {
    const response = await provider.connect();
    state.wallet = response.publicKey?.toString() || provider.publicKey?.toString();
    $("#walletInput").value = state.wallet;
    $("#signBtn").disabled = false;
    $("#walletResult").textContent = `Connected: ${state.wallet}`;
    loadWallet(state.wallet);
  } catch (error) { $("#walletResult").textContent = `Wallet connection rejected: ${error.message}`; }
});
$("#signBtn").addEventListener("click", async () => {
  const provider = walletProvider();
  if (!provider?.signMessage || !state.wallet) return;
  const message = `Gecko Sentinel watchlist\nWallet: ${state.wallet}\nMints: ${state.watchlist.join(",") || "empty"}\nIssued: ${new Date().toISOString()}`;
  try {
    const signed = await provider.signMessage(new TextEncoder().encode(message), "utf8");
    const signature = btoa(String.fromCharCode(...signed.signature));
    const result = await api("/api/watchlist/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: state.wallet, message, signature }) });
    $("#walletResult").textContent = result.valid ? "Watchlist signature verified by the server. No transaction was sent." : "Signature verification failed.";
  } catch (error) { $("#walletResult").textContent = `Signing failed: ${error.message}`; }
});
async function loadWallet(address) {
  $("#walletResult").textContent = "Reading Solana RPC…";
  try {
    const data = await api("/api/wallet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address }) });
    $("#walletResult").innerHTML = `<strong>${data.sol.toFixed(6)} SOL</strong> · slot ${data.slot ?? "n/a"} · ${data.tokens.length} non-zero SPL accounts
      <div class="token-list">${data.tokens.slice(0, 12).map((t) => `<div><span>${escapeHtml(t.mint.slice(0, 6))}…${escapeHtml(t.mint.slice(-6))}</span><strong>${escapeHtml(t.amount)}</strong></div>`).join("") || "<div>No SPL balances found.</div>"}</div>
      ${data.errors?.length ? `<p>Partial RPC errors: ${escapeHtml(data.errors.join("; "))}</p>` : ""}`;
  } catch (error) { $("#walletResult").textContent = `Wallet read failed: ${error.message}`; }
}
$("#walletForm").addEventListener("submit", (event) => { event.preventDefault(); loadWallet($("#walletInput").value.trim()); });

loadRadar().then(() => {
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView({ behavior: "instant", block: "start" });
});
