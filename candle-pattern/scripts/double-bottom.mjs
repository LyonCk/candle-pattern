import { priceFormatter } from './price.mjs';

export const TEMPLATE_VERSION = 2;
export const NECK = 27;
export const RESUME = 51;
export const RIGHT_MIN = NECK + 8;
export const RIGHT_MAX = RESUME - 6;
const LEFT = 13;
const RIGHT = 40;
const BREAKOUT = 55;
const FORMING_SIZE = RESUME + 1;
const CONFIRMED_SIZE = 63;
const LEFT_LOW = 10000;
const NECK_HIGH = 11100;
const DEPTH = NECK_HIGH - LEFT_LOW;
export const MAX_DELTA = Math.round(DEPTH * 0.28);
const RELATION_DELTAS = { slightly_higher: 110, slightly_lower: -110, near_equal: 0 };

function plannedAnchors(spec) {
  const right = (spec.right_bottom_index ?? RIGHT + 1) - 1;
  if (right < RIGHT_MIN || right > RIGHT_MAX) {
    throw new Error(`Right low is outside the supported candle range / 右底必须在第 ${RIGHT_MIN + 1} 至 ${RIGHT_MAX + 1} 根之间`);
  }
  const anchors = { left_bottom: LEFT, neckline: NECK, right_bottom: right };
  if (spec.stage === 'confirmed') anchors.breakout = BREAKOUT;
  return anchors;
}

function seededInteger(seed, index, sample, low, high) {
  let hash = Math.imul(seed | 0, 0x9e3779b9) ^ Math.imul(Math.floor(seed / 2 ** 32), 0x85ebca6b);
  hash ^= Math.imul(index + 1, 0x27d4eb2d) ^ Math.imul(sample + 1, 0x165667b1);
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return low + ((hash ^ (hash >>> 16)) >>> 0) % (high - low + 1);
}

function plannedDelta(spec) {
  const defaultDeltas = [-31, -22, 21, 29];
  const delta = spec.right_bottom_delta_ticks ?? (
    spec.relations.length
      ? RELATION_DELTAS[spec.relations[0].price]
      : defaultDeltas[seededInteger(spec.seed, 0, 0, 0, defaultDeltas.length - 1)]
  );
  if (Math.abs(delta) > MAX_DELTA) {
    const price = priceFormatter(spec.tick_size);
    throw new Error(`Requested difference between lows exceeds the limit / 双底允许的最大价差为 ${price(MAX_DELTA)}，请求价差为 ${price(delta)}`);
  }
  return delta;
}

function rightDelta(candles, { left_bottom, right_bottom }) {
  return candles[right_bottom][2] - candles[left_bottom][2];
}

export function migrateLegacySpec(spec, candles, savedAnchors) {
  if (spec.right_bottom_delta_ticks !== undefined || spec.relations.length) return spec;
  const [left, right] = [savedAnchors.left_bottom - 1, savedAnchors.right_bottom - 1];
  if (!candles[left] || !candles[right]) throw new Error('Cannot read trough positions from the base revision / 无法读取上一版的双底位置');
  return {
    ...spec, right_bottom_delta_ticks: rightDelta(candles, { left_bottom: left, right_bottom: right }),
  };
}

export function relativeEdit(spec, candles, anchors) {
  if (spec.adjust_right_bottom_steps === undefined) return spec;
  const { adjust_right_bottom_steps: steps, ...edited } = spec;
  const depth = candles[anchors.neckline][1] - candles[anchors.left_bottom][2];
  edited.right_bottom_delta_ticks = rightDelta(candles, anchors) + steps * Math.max(1, Math.round(depth * 0.05));
  edited.relations = [];
  return edited;
}

function closePath(waypoints, seed) {
  const closes = [waypoints[0][1]];
  for (let segment = 1; segment < waypoints.length; segment++) {
    const [start, first] = waypoints[segment - 1];
    const [end, last] = waypoints[segment];
    for (let index = start + 1; index <= end; index++) {
      const fraction = (index - start) / (end - start);
      const noise = index === end ? 0 : seededInteger(seed, index, 1, -68, 68);
      closes.push(Math.round(first + (last - first) * fraction) + noise);
    }
  }
  return closes;
}

export function generate(spec) {
  const right = plannedAnchors(spec).right_bottom;
  const rightLow = LEFT_LOW + plannedDelta(spec);
  const points = [
    [0, 11555], [3, 11250], [5, 11358], [10, 10475],
    [LEFT, LEFT_LOW + 72], [16, 10595], [19, 10422], [23, 10803],
    [NECK, NECK_HIGH - 68],
  ];
  if (spec.appearance === 'natural') {
    points.push(
      [NECK + 3, 10670], [NECK + 5, 10778],
      [right - 1, rightLow + 136], [right, rightLow + 73],
      [right + 2, rightLow + 407], [right + 4, rightLow + 280],
    );
  } else {
    points.push(
      [NECK + 4, 10705], [right - 2, rightLow + 260],
      [right, rightLow + 70], [right + 3, rightLow + 300],
    );
  }
  points.push([RESUME, 10805]);
  if (spec.stage === 'confirmed') {
    points.push([54, NECK_HIGH - 82], [BREAKOUT, NECK_HIGH + 115], [57, 11580], [59, 11410], [62, 11811]);
  }

  const rand = (index, sample, low, high) => seededInteger(spec.seed, index, sample, low, high);
  return closePath(points, spec.seed).map((close, index, closes) => {
    const previous = index ? closes[index - 1] : close + 95;
    let open = previous + rand(index, 2, -39, 39);
    if (index === LEFT || index === right) open = close + rand(index, 3, 36, 83);
    else if (index === NECK) open = close - rand(index, 3, 35, 75);

    const floor = index < NECK ? LEFT_LOW : rightLow;
    let low = Math.max(floor + 1, Math.min(open, close) - rand(index, 4, 24, 99));
    let high = Math.max(open, close) + rand(index, 5, 21, 87);
    if (LEFT < index && index < BREAKOUT) high = Math.min(high, NECK_HIGH - 1);
    if (index === LEFT) low = LEFT_LOW;
    if (index === right) low = rightLow;
    if (index === NECK) high = NECK_HIGH;
    return [open, high, low, close];
  });
}

export function edit(spec, baseSpec, baseCandles) {
  if (spec.seed !== baseSpec.seed) return generate(spec);
  const size = spec.stage === 'confirmed' ? CONFIRMED_SIZE : FORMING_SIZE;
  const candles = baseCandles.slice(0, size);
  const rightChanged = spec.appearance !== baseSpec.appearance
    || plannedDelta(spec) !== plannedDelta(baseSpec)
    || plannedAnchors(spec).right_bottom !== plannedAnchors(baseSpec).right_bottom;
  if (!rightChanged && candles.length === size) return candles;
  const edited = generate(spec);
  if (rightChanged) candles.splice(NECK + 1, RESUME - NECK, ...edited.slice(NECK + 1, RESUME + 1));
  candles.push(...edited.slice(candles.length));
  return candles;
}

function extreme(candles, start, end, compare) {
  let index = start;
  for (let next = start + 1; next < end; next++) {
    if (compare(candles[next], candles[index])) index = next;
  }
  return index;
}

export function verify(spec, candles) {
  const expected = plannedAnchors(spec);
  const size = spec.stage === 'confirmed' ? CONFIRMED_SIZE : FORMING_SIZE;
  if (candles.length !== size) {
    throw new Error(`Unexpected candle count for this stage / 当前阶段应有 ${size} 根 K 线，实测 ${candles.length} 根`);
  }
  for (const [index, candle] of candles.entries()) {
    if (candle.length !== 4 || !candle.every(Number.isSafeInteger)) {
      throw new Error(`Each candle needs four integer price ticks / 第 ${index + 1} 根 K 线应有 4 个整数价格刻度`);
    }
    const [open, high, low, close] = candle;
    if (low > Math.min(open, close) || Math.max(open, close) > high) {
      throw new Error(`Invalid candle OHLC / 第 ${index + 1} 根 K 线开高低收不合法`);
    }
  }

  const lowerLow = (a, b) => a[2] < b[2];
  const left = extreme(candles, 3, NECK, lowerLow);
  const right = extreme(candles, NECK + 1, RESUME, lowerLow);
  const neck = extreme(candles, left + 1, right, (a, b) => a[1] > b[1]);
  const lowAt = (index) => candles[index][2];
  const neckPrice = candles[neck][1];
  const depth = neckPrice - Math.max(lowAt(left), lowAt(right));
  if (right - left < 12 || depth < Math.round(DEPTH * 0.68)) {
    throw new Error('Insufficient trough separation or rebound / 两次探底间隔或中间反弹幅度不足');
  }
  for (const bottom of [left, right]) {
    if ([bottom - 2, bottom - 1, bottom + 1, bottom + 2].some((index) => lowAt(index) <= lowAt(bottom))) {
      throw new Error(`Low is not a distinct trough / 第 ${bottom + 1} 根的最低价未形成独立探底`);
    }
  }
  if (candles[0][3] - candles[left][3] < DEPTH) throw new Error('Insufficient decline before the left low / 左底之前的下跌幅度不足');
  if (candles[RESUME][3] <= lowAt(right) + Math.floor(depth / 3)) {
    throw new Error('Insufficient rebound after the right low / 右底之后的反弹幅度不足');
  }
  const delta = lowAt(right) - lowAt(left);
  const target = plannedDelta(spec);
  if (delta !== target) {
    const price = priceFormatter(spec.tick_size);
    throw new Error(`Measured trough difference does not match the request / 左底 ${price(lowAt(left))}，右底 ${price(lowAt(right))}，请求价差 ${price(target)}，实测 ${price(delta)}`);
  }
  const actual = { left_bottom: left, neckline: neck, right_bottom: right };
  const breakout = candles.findIndex((candle, index) => index > right && candle[3] > neckPrice);
  if (breakout !== -1) actual.breakout = breakout;
  const expectedKeys = Object.keys(expected);
  if (Object.keys(actual).length !== expectedKeys.length
      || expectedKeys.some((key) => actual[key] !== expected[key])) {
    throw new Error(`Detected anchors differ from the expected zero-based positions / 实测锚点与候选不符（从 0 起算）。预期 ${JSON.stringify(expected)}，实测 ${JSON.stringify(actual)}`);
  }
  return actual;
}
