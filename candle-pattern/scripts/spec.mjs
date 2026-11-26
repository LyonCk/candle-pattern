import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import { DEFAULT_TICK_SIZE, normalizeTickSize } from './price.mjs';

const schema = JSON.parse(readFileSync(new URL('../schemas/chart.schema.json', import.meta.url), 'utf8'));
const validate = new Ajv2020({ strictRequired: false }).compile(schema);
const palette = { up: '#C74444', down: '#16845B', flat: '#56657B' };
const defaults = {
  stage: 'confirmed', appearance: 'balanced', seed: 42,
  relations: [], candle_overrides: [], numbering: null,
};

export function normalize(candidate, hasBase) {
  if (!validate(candidate)) {
    const issue = validate.errors.find(({ keyword }) => !['oneOf', 'const'].includes(keyword))
      ?? validate.errors[0];
    throw new Error(`Invalid specification / 规格 ${issue.instancePath || '/'} ${issue.message}`);
  }
  const spec = { ...defaults, ...candidate, palette: { ...palette, ...candidate.palette } };
  spec.tick_size = normalizeTickSize(candidate.tick_size ?? DEFAULT_TICK_SIZE);
  if (spec.pattern === 'custom') {
    spec.structure = { initial_range_ticks: 2, ...candidate.structure };
    const templateKeys = ['appearance', 'stage', 'relations', 'right_bottom_index', 'right_bottom_delta_ticks', 'adjust_right_bottom_steps'];
    for (const key of templateKeys) {
      if (key in candidate) throw new Error('Use structure.bars and checks for custom patterns: ' + key);
      delete spec[key];
    }
  }
  if (spec.pattern === 'rising_wedge') {
    spec.seed = candidate.seed ?? 4502;
    if (spec.relations.length || ['right_bottom_index', 'right_bottom_delta_ticks', 'adjust_right_bottom_steps'].some(key => key in spec)) {
      throw new Error('Rising wedges do not support double-bottom adjustments / 上升楔形不支持双底位置调整');
    }
  }
  if (spec.adjust_right_bottom_steps !== undefined && !hasBase) {
    throw new Error('A relative adjustment needs a base revision / 相对调整需要上一版图的修订目录');
  }
  if (spec.right_bottom_delta_ticks !== undefined) {
    if (spec.adjust_right_bottom_steps !== undefined) {
      throw new Error('Choose either a relative adjustment or a fixed price difference / 相对调整和指定底部价差只能选一种');
    }
    if (spec.relations.length) {
      throw new Error('Clear the approximate relation before specifying a price difference / 指定底部价差时请清除上一版的模糊价差');
    }
  }
  for (const key of ['seed', 'right_bottom_delta_ticks', 'adjust_right_bottom_steps']) {
    if (spec[key] !== undefined && !Number.isSafeInteger(spec[key])) {
      throw new Error(`Value exceeds the safe integer range / 规格 /${key} 超出整数范围`);
    }
  }
  return spec;
}

function pointIndex(target, anchors, size) {
  if (target.anchor !== undefined) {
    const index = anchors[target.anchor];
    if (!Object.hasOwn(anchors, target.anchor)) throw new Error(`Anchor unavailable at this stage / 当前阶段没有 ${target.anchor} 锚点`);
    return index;
  }
  if (target.index > size) throw new Error(`Candle index exceeds chart length / 请求第 ${target.index} 根，当前图共有 ${size} 根`);
  return target.index - 1;
}

function targets(selector, anchors, size) {
  if (selector.from === undefined) return [pointIndex(selector, anchors, size)];
  const start = pointIndex(selector.from, anchors, size);
  let end;
  if (selector.count !== undefined) {
    if (selector.count > size - start) {
      throw new Error(`Candle range exceeds chart length / 请求从第 ${start + 1} 根起数 ${selector.count} 根，实际可用 ${size - start} 根`);
    }
    end = start + selector.count - 1;
  } else {
    end = pointIndex(selector.to, anchors, size);
    if (end < start) throw new Error(`Range ends before its starting candle / 区间终点第 ${end + 1} 根早于起点第 ${start + 1} 根`);
  }
  return Array.from({ length: end - start + 1 }, (_, offset) => start + offset);
}

export function resolveStyles(spec, candles, anchors) {
  const defaults = candles.map(([open, , , close]) => {
    if (close === open) return spec.palette.flat;
    return close > open ? spec.palette.up : spec.palette.down;
  });
  const colors = defaults.slice();
  const overrides = {};
  for (const override of spec.candle_overrides) {
    for (const index of targets(override.target, anchors, candles.length)) {
      colors[index] = override.color ?? defaults[index];
      if (override.color === null) delete overrides[index + 1];
      else overrides[index + 1] = override.color;
    }
  }

  const numbers = new Map();
  const number = spec.numbering;
  if (number === null) return { colors, numbers, overrides };

  let indices;
  if (number.mode === 'all') indices = colors.keys();
  else if (number.mode === 'range') indices = targets(number, anchors, candles.length);
  else indices = number.targets.map((point) => pointIndex(point, anchors, candles.length));
  let value = number.start ?? 1;
  for (const index of indices) {
    if (numbers.has(index)) throw new Error('Duplicate candle in numbering targets / 编号列表中有重复的 K 线');
    if (!Number.isSafeInteger(value)) throw new Error('Counter exceeds the safe integer range / 编号超出整数范围');
    numbers.set(index, value++);
  }
  return { colors, numbers, overrides };
}
