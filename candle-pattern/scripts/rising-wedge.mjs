// Price landmarks for the reviewed rising wedge. Indexes start at zero.
const turns = [
  [0,96],[3,97.9],[6,96.4],[10,103],[13,103.6],[16,110.8],[18,110.15],
  [21,104.9],[24,103.5],[26,106.1],[28,104.92],[31,110.9],[33,109.55],
  [36,113.9],[38,112.75],[40,113.65],[43,108.95],[45,109.65],[46,109.25],
  [49,112.68],[52,112.04],[54,115.7],[56,116.41],[58,114.9],[61,114.4],
  [63,116.4],[65,116],[68,118.3],[70,116.74],[71,117.43],[72,113.7],
  [74,112.35],[76,114.65],[78,115.55],[79,113.2],[81,112.65],[83,109.9],[86,111.15],
];

export const upper = i => 112 + .145 * (i - 16);
export const lower = i => 100 + .30 * (i - 16);

export function wedgeCandles(spec) {
  let seed = spec.seed;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  let volatility = 1.2;
  const candles = [];
  for (let segment = 1; segment < turns.length; segment++) {
    const [start, first] = turns[segment - 1];
    const [end, target] = turns[segment];
    let previous = first;
    for (let i = start === 0 ? 0 : start + 1; i <= end; i++) {
      const remaining = end - i + 1;
      const noise = remaining === 1 || i === 0 ? 0 : (random() - .5) * 1.85 * volatility;
      let close = i === 0 ? first : previous + (target - previous) / remaining + noise;
      const open = (candles.at(-1)?.[3] ?? 95.1) + (random() - .5) * volatility * .57;
      const targetRange = volatility * (1.03 + random() * 1.08);
      const wick = Math.max(.24, targetRange - Math.abs(close - open));
      const fraction = .13 + random() * .75;
      let high = Math.max(open, close) + wick * fraction;
      let low = Math.min(open, close) - wick * (1 - fraction);
      if (i === 16 || i === 36) high = Math.max(upper(i), open, close);
      if (i === 24 || i === 43) low = Math.min(lower(i), open, close);
      if (i === 68) high = Math.max(upper(i) + .95, open, close);
      if (i === 28 || i === 76) low -= 1.15;
      if (i === 10 || i === 72) high = Math.max(open, close);
      if (i === 31) low = Math.min(open, close);
      if (i === 52) {
        close = open + .025;
        high = open + 1.15;
        low = open - 1.32;
      }
      // Keep pre-breakdown closes inside the lower boundary after the first touch.
      if (i >= 24 && i < 72) close = Math.max(close, lower(i) + .03);
      high = Math.max(high, close);
      candles.push([open, high, low, close]);
      previous = close;
      volatility = .83 * volatility + .17 * Math.max(.7, Math.min(2.5, high - low));
    }
  }
  const size = spec.stage === 'forming' ? 72 : candles.length;
  return candles.slice(0, size).map(bar => bar.map(price => Math.round(price * 100)));
}

export function verifyWedge(spec, candles) {
  const confirmed = spec.stage === 'confirmed';
  if (candles.length !== (confirmed ? 87 : 72)) throw new Error('Wedge length does not match its stage / 楔形长度与阶段不符');
  for (const [open, high, low, close] of candles) {
    if (![open, high, low, close].every(Number.isSafeInteger)
        || low > Math.min(open, close) || high < Math.max(open, close)) {
      throw new Error('Invalid rising-wedge OHLC / 上升楔形 OHLC 无效');
    }
  }
  const breakdown = candles.findIndex((bar, i) => i >= 24 && bar[3] < Math.round(lower(i) * 100));
  if (breakdown !== (confirmed ? 72 : -1)) throw new Error('Breakdown does not match the requested stage / 楔形跌破位置与阶段不符');
  return confirmed ? {breakout: breakdown} : {};
}
