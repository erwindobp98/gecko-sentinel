const now = Date.now();
const hoursAgo = (h) => new Date(now - h * 3_600_000).toISOString();
const pool = (id, symbol, name, mint, dex, reserveUsd, volume24h, change1h, change24h, ageH, fdvUsd, buys, sells, priceUsd) => ({
  id: `demo-${id}`,
  address: `DemoPool${id}1111111111111111111111111111111`,
  name: `${symbol} / SOL`,
  dex,
  baseToken: { address: mint, name, symbol },
  quoteToken: { address: "So11111111111111111111111111111111111111112", name: "Wrapped SOL", symbol: "SOL" },
  priceUsd,
  reserveUsd,
  fdvUsd,
  marketCapUsd: fdvUsd * 0.72,
  poolCreatedAt: hoursAgo(ageH),
  volumeUsd: { m5: volume24h / 180, h1: volume24h / 18, h6: volume24h / 3.4, h24: volume24h },
  priceChange: { m5: change1h / 5, h1: change1h, h6: change24h / 2, h24: change24h },
  transactions: { h24: { buys, sells, buyers: Math.round(buys * 0.72), sellers: Math.round(sells * 0.7) } },
});

export const fixturePools = [
  pool("aurora", "AUR", "Aurora Reef", "DemoAuroraMint111111111111111111111111111", "Raydium", 842000, 391000, 4.8, 18.2, 720, 6900000, 1840, 1510, 0.184),
  pool("kelp", "KELP", "Kelp Protocol", "DemoKelpMint11111111111111111111111111111", "Orca", 318000, 522000, 11.4, 42.7, 96, 4100000, 2410, 1980, 0.042),
  pool("nova", "NOVA", "Nova Hatch", "DemoNovaMint11111111111111111111111111111", "PumpSwap", 18400, 216000, 38.5, 164, 3.2, 980000, 3210, 2840, 0.00091),
  pool("basalt", "BAS", "Basalt Yield", "DemoBasaltMint1111111111111111111111111111", "Meteora", 1260000, 284000, -1.2, 3.4, 2160, 9800000, 920, 870, 1.284),
  pool("mirage", "MIR", "Mirage Cat", "DemoMirageMint111111111111111111111111111", "Raydium", 6900, 98000, -22.4, -61.8, 0.7, 720000, 1120, 1690, 0.00027),
  pool("orbit", "ORB", "Orbit Relay", "DemoOrbitMint1111111111111111111111111111", "Orca", 574000, 866000, 7.9, 26.5, 336, 7600000, 1980, 1710, 0.318),
  pool("fern", "FERN", "Fern Finance", "DemoFernMint11111111111111111111111111111", "Meteora", 96500, 41000, 1.7, -4.2, 504, 1450000, 410, 390, 0.061),
  pool("quasar", "QSR", "Quasar AI", "DemoQuasarMint111111111111111111111111111", "PumpSwap", 42800, 301000, 19.8, 88.1, 18, 2300000, 2860, 2310, 0.0038),
];

export const fixtureTokenInfo = Object.fromEntries(
  fixturePools.map((p, i) => [
    p.baseToken.address,
    {
      address: p.baseToken.address,
      name: p.baseToken.name,
      symbol: p.baseToken.symbol,
      description: "Synthetic fixture token used only to demonstrate Gecko Sentinel offline. This is not a real asset or live market data.",
      gtScore: [84, 73, 41, 89, 18, 78, 66, 52][i],
      gtVerified: i % 3 === 0,
      holders: { count: [18420, 6920, 1180, 22100, 310, 10480, 3920, 2740][i], distributionPercentage: { top_10: [18.4, 27.9, 48.2, 15.1, 67.5, 22.6, 31.8, 39.4][i] } },
      mintAuthority: i === 4 ? "yes" : "no",
      freezeAuthority: i === 2 || i === 4 ? "yes" : "no",
      isHoneypot: i === 4 ? "unknown" : false,
      developerHoldingPercentage: [1.2, 3.8, 9.6, 0.4, 18.2, 2.1, 4.4, 7.3][i],
    },
  ]),
);

export function fixtureOhlcv(poolItem) {
  const end = Math.floor(Date.now() / 1000);
  const drift = (poolItem.priceChange.h24 || 0) / 100 / 48;
  return Array.from({ length: 48 }, (_, i) => {
    const wave = Math.sin(i / 4.2) * 0.018 + Math.sin(i / 9) * 0.011;
    const close = poolItem.priceUsd * Math.exp(drift * (i - 47) + wave);
    const open = close * (1 - drift - Math.cos(i / 5) * 0.004);
    return [end - (47 - i) * 300, open, Math.max(open, close) * 1.006, Math.min(open, close) * 0.994, close, poolItem.volumeUsd.h24 / 48 * (0.7 + (i % 7) / 10)];
  });
}
