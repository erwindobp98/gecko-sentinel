import { summarizeScore } from "./scoring.mjs";

const findMentioned = (question, pools) => {
  const q = question.toLowerCase();
  return pools.filter((pool) => {
    const symbol = pool.baseToken?.symbol?.toLowerCase();
    const name = pool.baseToken?.name?.toLowerCase();
    const mint = pool.baseToken?.address?.toLowerCase();
    return (symbol && new RegExp(`\\b${symbol}\\b`).test(q)) || (name && q.includes(name)) || (mint && q.includes(mint));
  });
};

export function runAgent({ question, pools, watchlist = [], mode = "fixture" }) {
  const q = String(question || "").trim();
  const lower = q.toLowerCase();
  const toolCalls = [];
  const call = (name, args, result) => toolCalls.push({ name, args, result });
  if (!q) throw new Error("Question is required");
  if (!pools?.length) {
    call("scan_radar", { network: "solana" }, "0 pools returned");
    return { answer: "Radar returned no pools, so I cannot make a grounded recommendation yet.", toolCalls, decision: "No action — insufficient data", mode };
  }

  const mentioned = findMentioned(q, pools);
  const byRisk = [...pools].sort((a, b) => a.score.risk - b.score.risk);
  const byOpportunity = [...pools].sort((a, b) => b.score.opportunity - a.score.opportunity);
  let answer;
  let decision;

  if (/banding|compare|vs\b|versus/.test(lower) && mentioned.length >= 2) {
    const [a, b] = mentioned.slice(0, 2);
    call("inspect_token", { mint: a.baseToken.address }, `${a.baseToken.symbol} risk ${a.score.risk}`);
    call("inspect_token", { mint: b.baseToken.address }, `${b.baseToken.symbol} risk ${b.score.risk}`);
    const safer = a.score.risk <= b.score.risk ? a : b;
    answer = `${summarizeScore(a, a.score)} ${summarizeScore(b, b.score)} On current evidence, ${safer.baseToken.symbol} is the lower-risk of the two; that is not a buy recommendation.`;
    decision = `Prefer ${safer.baseToken.symbol} for watchlist review; verify holders and authorities before any trade.`;
  } else if (/aman|safest|lowest risk|paling sehat|healthiest/.test(lower)) {
    const best = byRisk[0];
    call("scan_radar", { network: "solana", sort: "risk_asc" }, `${pools.length} pools scored`);
    call("explain_risk", { mint: best.baseToken.address }, best.score.verdict);
    answer = `The relatively healthiest pool in this scan is ${best.baseToken.symbol}. ${summarizeScore(best, best.score)}`;
    decision = `Add ${best.baseToken.symbol} to watchlist and re-scan after liquidity or holder data changes.`;
  } else if (/berisiko|riskiest|danger|bahaya|hindari|avoid/.test(lower)) {
    const worst = byRisk.at(-1);
    call("scan_radar", { network: "solana", sort: "risk_desc" }, `${pools.length} pools scored`);
    call("explain_risk", { mint: worst.baseToken.address }, worst.score.verdict);
    answer = `The riskiest pool in this scan is ${worst.baseToken.symbol}. ${summarizeScore(worst, worst.score)}`;
    decision = `Avoid ${worst.baseToken.symbol} until the flagged factors materially improve.`;
  } else if (/peluang|opportunity|momentum|trending|naik/.test(lower)) {
    const best = byOpportunity[0];
    call("scan_radar", { network: "solana", sort: "opportunity_desc" }, `${pools.length} pools scored`);
    answer = `Highest opportunity score: ${best.baseToken.symbol} at ${best.score.opportunity}/100, but risk is still ${best.score.risk}/100. ${summarizeScore(best, best.score)}`;
    decision = `Watch ${best.baseToken.symbol}; opportunity never overrides the risk gate.`;
  } else if (/watchlist|pantau/.test(lower)) {
    const watched = pools.filter((pool) => watchlist.includes(pool.baseToken.address));
    call("get_watchlist", {}, `${watched.length} watched tokens in current scan`);
    answer = watched.length
      ? watched.map((pool) => `${pool.baseToken.symbol}: risk ${pool.score.risk}, opportunity ${pool.score.opportunity}, ${pool.score.verdict}`).join("\n")
      : "Your watchlist is empty in this scan. Add a token from the radar, then ask me to review it.";
    decision = watched.length ? "Keep monitoring; alert if risk crosses 70 or liquidity falls sharply." : "No watchlist decision yet.";
  } else if (mentioned.length) {
    const pool = mentioned[0];
    call("inspect_token", { mint: pool.baseToken.address }, `${pool.baseToken.symbol} risk ${pool.score.risk}`);
    call("explain_risk", { mint: pool.baseToken.address }, pool.score.factors.slice(0, 3).map((f) => f.key).join(", "));
    answer = summarizeScore(pool, pool.score);
    decision = pool.score.risk >= 70 ? `Avoid ${pool.baseToken.symbol} for now.` : `Watch ${pool.baseToken.symbol}; re-check before acting.`;
  } else {
    call("scan_radar", { network: "solana" }, `${pools.length} pools scored`);
    const safest = byRisk[0];
    const opportunity = byOpportunity[0];
    answer = `I scanned ${pools.length} Solana pools. Lowest risk: ${safest.baseToken.symbol} (${safest.score.risk}/100). Highest opportunity: ${opportunity.baseToken.symbol} (${opportunity.score.opportunity}/100, risk ${opportunity.score.risk}/100). Ask me to compare symbols or explain a token for the full factor breakdown.`;
    decision = "Shortlist only; no trade execution.";
  }

  return { answer, toolCalls, decision, mode, generatedAt: new Date().toISOString() };
}
