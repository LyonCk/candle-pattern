const closeOf = bar => Array.isArray(bar) ? bar[3] : bar;

export function legacyInitialRange(bars) {
  const change = Math.abs(closeOf(bars[1] ?? bars[0]) - closeOf(bars[0]));
  return Math.min(Number.MAX_SAFE_INTEGER, Math.max(2, change));
}

// A scalar bar supplies a closing price. A tuple fixes its full OHLC geometry.
export function generateCustom(spec) {
  let seed = spec.seed;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const bars = spec.structure.bars;
  let previous = closeOf(bars[0]);
  let volatility = spec.structure.initial_range_ticks ?? 2;
  return bars.map(bar => {
    let candle = bar;
    if (!Array.isArray(bar)) {
      const open = previous + Math.round((random() - 0.5) * volatility * 0.36);
      const spread = Math.max(2, volatility, Math.abs(open - bar));
      const upper = Math.round(spread * random() ** 2 * 0.8);
      const lower = Math.round(spread * random() ** 2 * 0.8);
      candle = [open, Math.max(open, bar) + upper, Math.min(open, bar) - lower, bar];
    }
    previous = candle[3];
    volatility = 0.75 * volatility + 0.25 * Math.max(2, candle[1] - candle[2]);
    return candle;
  });
}

const metrics = {
  open: bar => bar[0], high: bar => bar[1], low: bar => bar[2], close: bar => bar[3],
  body: bar => Math.abs(bar[3] - bar[0]),
  upper: bar => bar[1] - Math.max(bar[0], bar[3]),
  lower: bar => Math.min(bar[0], bar[3]) - bar[2],
  range: bar => bar[1] - bar[2],
};

function resolvePosition(key, anchors, count) {
  const index = /^\d+$/.test(key) ? Number(key) : anchors[key];
  if (!Number.isSafeInteger(index) || index < 1 || index > count) {
    throw new Error('Unknown candle position: ' + key);
  }
  return index;
}

function lineTicks({ index, ticks, rise, run }, at) {
  return ticks + ((at - index) * rise) / run;
}

function resolveLines(definitions, candles, anchors) {
  const resolved = new Map();
  const pending = new Set();
  const readPoint = ({ anchor, price }) => {
    const index = resolvePosition(anchor, anchors, candles.length);
    return { index, ticks: metrics[price](candles[index - 1]) };
  };

  function resolve(name) {
    if (resolved.has(name)) return resolved.get(name);
    if (pending.has(name)) throw new Error('Cyclic line reference: ' + name);
    if (!Object.hasOwn(definitions, name)) throw new Error('Unknown line: ' + name);
    pending.add(name);
    const definition = definitions[name];
    const point = readPoint(definition.from ?? definition.through);
    let rise = 0;
    let run = 1;
    let knownAt = point.index;
    if (definition.type === 'trend') {
      const end = readPoint(definition.to);
      if (point.index === end.index) throw new Error('Trend line needs two distinct candle positions: ' + name);
      rise = end.ticks - point.ticks;
      run = end.index - point.index;
      knownAt = Math.max(knownAt, end.index);
    } else if (definition.type === 'parallel') {
      const parent = resolve(definition.parallel_to);
      ({ rise, run } = parent);
      knownAt = Math.max(knownAt, parent.knownAt);
    }
    const [startIndex, endIndex] = definition.span.map(key => resolvePosition(key, anchors, candles.length));
    if (startIndex >= endIndex) throw new Error('Line span needs two increasing candle positions: ' + name);
    const line = { ...point, rise, run, knownAt, startIndex, endIndex };
    resolved.set(name, line);
    pending.delete(name);
    return line;
  }

  for (const name of Object.keys(definitions)) resolve(name);
  return resolved;
}

// Parse each operand once so the same comparison can be evaluated at every bar.
function compileMeasure(expression, position, metric) {
  const tokens = expression.trim().split(/\s+/);
  const terms = [];
  let sign = 1;
  for (let i = 0; i < tokens.length; i += 2) {
    const term = tokens[i];
    const factor = sign;
    if (/^-?\d+(?:\.\d+)?$/.test(term)) {
      const constant = Number(term) * factor;
      terms.push(() => constant);
    } else {
      const match = /^(?:(-?\d+(?:\.\d+)?)\*)?(?:(min|max)\.)?((?:line\.)?\w+)\[(\w+|@)(?::(\w+|@))?\]$/.exec(term);
      if (!match) throw new Error('Invalid measurement: ' + term);
      const [, scale, aggregate, field, first, last] = match;
      if (Boolean(last) !== Boolean(aggregate)) {
        throw new Error('Invalid metric or range: ' + term);
      }
      const startPosition = position(first);
      const endPosition = last ? position(last) : startPosition;
      const read = metric(field);
      const weight = factor * Number(scale ?? 1);
      terms.push(at => {
        const start = startPosition(at);
        const end = endPosition(at);
        if (end < start) throw new Error('Reversed range: ' + term);
        let value = read(start);
        for (let j = start + 1; j <= end; j++) {
          const next = read(j);
          value = aggregate === 'max' ? Math.max(value, next) : Math.min(value, next);
        }
        return value * weight;
      });
    }
    if (i + 1 < tokens.length) {
      const operator = tokens[i + 1];
      if (!['+', '-'].includes(operator) || i + 2 === tokens.length) throw new Error('Invalid sum: ' + expression);
      sign = operator === '+' ? 1 : -1;
    }
  }
  return at => {
    const total = terms.reduce((sum, term) => sum + term(at), 0);
    if (!Number.isFinite(total)) throw new Error('Invalid measurement: ' + expression);
    return total;
  };
}

const comparisons = {
  '<': (a,b) => a < b, '<=': (a,b) => a <= b, '=': (a,b) => a === b,
  '>=': (a,b) => a >= b, '>': (a,b) => a > b,
};

export function inspectCustom(spec, candles) {
  const { bars, anchors = {}, checks, variant_checks: variants = [], guides = [], lines = {} } = spec.structure;
  if (candles.length !== bars.length) throw new Error('Unexpected candle count');
  for (const [index, candle] of candles.entries()) {
    const [open, high, low, close] = candle;
    if (candle.length !== 4 || !candle.every(Number.isSafeInteger)
        || high < Math.max(open, close) || low > Math.min(open, close)) {
      throw new Error('Invalid OHLC at candle ' + (index + 1));
    }
  }
  for (const [key, index] of Object.entries(anchors)) {
    if (index > candles.length) throw new Error('Anchor outside series: ' + key);
  }
  for (const [start,,end] of guides) {
    if (end < start || end > candles.length) throw new Error('Guide outside series');
  }
  const resolved = resolveLines(lines, candles, anchors);
  const position = key => resolvePosition(key, anchors, candles.length);
  const results = [];
  for (const { label, rule, as_of: asOf = candles.length, for_each: scope } of [...checks, ...variants]) {
    const cutoff = position(asOf);
    const observe = (index, subject) => {
      if (index > cutoff) {
        throw new Error(`${label}: ${subject} references future candle ${index} after as_of candle ${cutoff}`);
      }
      return index;
    };
    const operandPosition = key => {
      if (key === '@') {
        if (!scope) throw new Error(label + ': @ requires a for_each range');
        return at => at;
      }
      const index = observe(position(key), key);
      return () => index;
    };
    const metric = field => {
      if (Object.hasOwn(metrics, field)) return index => metrics[field](candles[index - 1]);
      const line = field.startsWith('line.') && resolved.get(field.slice(5));
      if (!line) throw new Error('Unknown metric or line: ' + field);
      observe(line.knownAt, field);
      return index => lineTicks(line, index);
    };
    const sides = rule.trim().split(/\s+(<=|>=|<|>|=)\s+/);
    if (sides.length !== 3 || !rule.includes('[')) throw new Error('Invalid condition: ' + rule);
    const left = compileMeasure(sides[0], operandPosition, metric);
    const right = compileMeasure(sides[2], operandPosition, metric);
    const first = scope ? position(scope.from ?? scope.after ?? 1) : cutoff;
    const last = scope ? position(scope.through ?? scope.before) : cutoff;
    if (first > last) throw new Error(label + ': reversed for_each range');
    const start = first + (scope?.after === undefined ? 0 : 1);
    const end = Math.max(start - 1, last - (scope?.before === undefined ? 0 : 1));
    observe(end, 'for_each');
    for (let at = start; at <= end; at++) {
      const a = left(at);
      const b = right(at);
      if (!comparisons[sides[1]](a, b)) {
        const where = scope ? ' at candle ' + at : '';
        const error = new Error(`${label}${where}: ${rule} (${a} vs ${b})`);
        if (scope) error.candle = at;
        throw error;
      }
    }
    results.push({ label, as_of: cutoff, ...(scope && { from_index: start, to_index: end }), ok: true });
  }
  return {
    anchors: Object.fromEntries(Object.entries(anchors).map(([key, index]) => [key, index - 1])),
    lines: Object.fromEntries([...resolved].map(([name, line]) => [name, {
      start_index: line.startIndex,
      start_ticks: lineTicks(line, line.startIndex),
      end_index: line.endIndex,
      end_ticks: lineTicks(line, line.endIndex),
    }])),
    checks: results,
  };
}

export function verifyCustom(spec, candles) {
  return inspectCustom(spec, candles).anchors;
}
