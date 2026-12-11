const clamp = (value, min = 0, max = 100) => Math.min(max, Math.max(min, value));
const num = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};
const logScale = (value, low, high) => {
  if (!value || value <= 0) return 0;
  return clamp(((Math.log10(value) - Math.log10(low)) / (Math.log10(high) - Math.log10(low))) * 100);
};

export function scorePool(pool, tokenInfo = null, now = Date.now()) {
  const factors = [];
  const add = (key, label, risk, weight, evidence) => {
    factors.push({ key, label, risk: Math.round(clamp(risk)), weight, evidence });
  };

  const liquidity = num(pool.reserveUsd);
  const volume24h = num(pool.volumeUsd?.h24);
  const fdv = num(pool.fdvUsd);
  const change1h = num(pool.priceChange?.h1);
  const change24h = num(pool.priceChange?.h24);
  const buys = num(pool.transactions?.h24?.buys) ?? 0;
  const sells = num(pool.transactions?.h24?.sells) ?? 0;
  const created = pool.poolCreatedAt ? Date.parse(pool.poolCreatedAt) : NaN;
  const ageHours = Number.isFinite(created) ? Math.max(0, (now - created) / 3_600_000) : null;

  add(
    "liquidity",
    "Liquidity depth",
    liquidity == null ? 72 : 100 - logScale(liquidity, 1_000, 1_000_000),
    22,
    liquidity == null ? "Reserve data unavailable" : `$${Math.round(liquidity).toLocaleString("en-US")} reserve`,
  );

  const turnover = liquidity && volume24h != null ? volume24h / liquidity : null;
  add(
    "turnover",
    "Volume / liquidity",
    turnover == null ? 62 : turnover < 0.05 ? 72 : turnover > 8 ? 82 : turnover > 3 ? 58 : 28,
    14,
    turnover == null ? "24h volume unavailable" : `${turnover.toFixed(2)}× reserve traded in 24h`,
  );

  add(
    "age",
    "Pool age",
    ageHours == null ? 64 : ageHours < 1 ? 92 : ageHours < 6 ? 76 : ageHours < 24 ? 58 : ageHours < 168 ? 38 : 22,
    14,
    ageHours == null ? "Creation time unavailable" : ageHours < 48 ? `${ageHours.toFixed(1)} hours old` : `${(ageHours / 24).toFixed(1)} days old`,
  );

  const volatility = Math.max(Math.abs(change1h ?? 0), Math.abs(change24h ?? 0) / 3);
  add(
    "volatility",
    "Price volatility",
    clamp(18 + volatility * 1.15),
    14,
    `1h ${change1h == null ? "n/a" : `${change1h.toFixed(1)}%`}; 24h ${change24h == null ? "n/a" : `${change24h.toFixed(1)}%`}`,
  );

  const txTotal = buys + sells;
  const sellShare = txTotal ? sells / txTotal : null;
  add(
    "flow",
    "Buy/sell flow",
    sellShare == null ? 60 : clamp(24 + Math.abs(sellShare - 0.5) * 110 + (txTotal < 25 ? 22 : 0)),
    10,
    txTotal ? `${buys} buys / ${sells} sells in 24h` : "Transaction counts unavailable",
  );

  const fdvMultiple = liquidity && fdv ? fdv / liquidity : null;
  add(
    "valuation",
    "FDV vs liquidity",
    fdvMultiple == null ? 58 : fdvMultiple > 100 ? 88 : fdvMultiple > 35 ? 68 : fdvMultiple > 12 ? 46 : 26,
    10,
    fdvMultiple == null ? "FDV unavailable" : `${fdvMultiple.toFixed(1)}× reserve`,
  );

  if (tokenInfo) {
    const top10 = num(tokenInfo.holders?.distributionPercentage?.top_10);
    add(
      "holders",
      "Holder concentration",
      top10 == null ? 58 : clamp(8 + top10 * 1.25),
      10,
      top10 == null ? "Holder distribution unavailable" : `Top 10 hold ${top10.toFixed(1)}%`,
    );
    const gt = num(tokenInfo.gtScore);
    add("gt-score", "CoinGecko GT Score", gt == null ? 58 : 100 - gt, 8, gt == null ? "GT Score unavailable" : `GT Score ${gt.toFixed(1)}/100`);
    const authorityRisk =
      (tokenInfo.mintAuthority === "yes" ? 42 : 0) +
      (tokenInfo.freezeAuthority === "yes" ? 34 : 0) +
      (tokenInfo.isHoneypot === true ? 70 : tokenInfo.isHoneypot === "unknown" ? 10 : 0);
    add(
      "authority",
      "Authorities & honeypot",
      clamp(12 + authorityRisk),
      12,
      `Mint ${tokenInfo.mintAuthority ?? "unknown"}; freeze ${tokenInfo.freezeAuthority ?? "unknown"}; honeypot ${String(tokenInfo.isHoneypot ?? "unknown")}`,
    );
    const dev = num(tokenInfo.developerHoldingPercentage);
    if (dev != null) add("developer", "Developer holding", clamp(10 + dev * 4), 6, `Developer holds ${dev.toFixed(2)}%`);
  }

  const totalWeight = factors.reduce((sum, factor) => sum + factor.weight, 0);
  const risk = Math.round(factors.reduce((sum, factor) => sum + factor.risk * factor.weight, 0) / totalWeight);
  const momentum = clamp(50 + (change1h ?? 0) * 1.4 + (change24h ?? 0) * 0.22 + (sellShare == null ? 0 : (0.5 - sellShare) * 42));
  const liquidityQuality = liquidity == null ? 35 : logScale(liquidity, 1_000, 1_000_000);
  const opportunity = Math.round(clamp(momentum * 0.48 + liquidityQuality * 0.27 + (100 - risk) * 0.25));
  const known = [liquidity, volume24h, fdv, change1h, ageHours, txTotal || null, tokenInfo?.gtScore].filter((v) => v != null).length;
  const confidence = Math.round(clamp(28 + known * 10 + (tokenInfo ? 12 : 0)));

  return {
    risk,
    opportunity,
    confidence,
    verdict: risk >= 72 ? "Avoid / extreme caution" : risk >= 55 ? "High risk" : risk >= 38 ? "Watch carefully" : "Relatively healthier",
    factors: factors.sort((a, b) => b.risk * b.weight - a.risk * a.weight),
  };
}

export function summarizeScore(pool, score) {
  const worst = score.factors.slice(0, 3).map((f) => `${f.label.toLowerCase()} (${f.evidence})`).join("; ");
  return `${pool.baseToken?.symbol ?? pool.name} scores ${score.risk}/100 risk and ${score.opportunity}/100 opportunity. Main concerns: ${worst}.`;
}
