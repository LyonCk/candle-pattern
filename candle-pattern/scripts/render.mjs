import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import { DEFAULT_TICK_SIZE, priceFormatter } from './price.mjs';

const INK = '#152336';
const MUTED = '#526378';
const GRID = '#E5EBF2';
const BLUE = '#2867C6';
const FONT = 'Noto Sans SC';
const require = createRequire(import.meta.url);
const wasm = require.resolve('@resvg/resvg-wasm/index_bg.wasm');
const titleFont = new URL('../assets/noto-sans-sc.ttf', import.meta.url);
const font = new URL('../assets/noto-sans-sc-labels.ttf', import.meta.url);
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
let loaded;

function escape(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function chartSvg(candles, anchors, colors, numbers, spec, guides) {
  const countDigits = Math.max(0, ...[...numbers.values()].map((value) => String(value).length));
  const height = 810;
  const svg = [];
  const line = (x1, y1, x2, y2, color, weight = 1) => {
    svg.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${weight}"/>`);
  };
  const rect = (x, y, w, h, color) => {
    svg.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}"/>`);
  };
  const text = (x, y, value, size, color = INK, align = 'start') => {
    svg.push(`<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" text-anchor="${align}" fill="${color}">${escape(String(value))}</text>`);
  };
  const left = 72;
  const top = 160;
  const bottom = 700;
  const custom = spec.pattern === 'custom';
  const lineEndpoints = custom ? Object.values(guides).flatMap(line => [line.start_ticks, line.end_ticks]) : [];
  const lowest = Math.min(...candles.map((candle) => candle[2]), ...lineEndpoints);
  const highest = Math.max(...candles.map((candle) => candle[1]), ...lineEndpoints);
  const scaleStep = custom ? Math.max(1, Math.ceil((highest - lowest) / 6)) : highest - lowest > 1700 ? 400 : 300;
  const minimum = Math.floor((lowest - (custom ? scaleStep / 2 : 340)) / scaleStep) * scaleStep;
  const maximum = Math.ceil((highest + (custom ? scaleStep / 2 : 55)) / scaleStep) * scaleStep;
  const y = (price) => top + ((maximum - price) * (bottom - top)) / (maximum - minimum);
  const format = priceFormatter(spec.tick_size);
  const scaleLabels = Array.from({ length: 1 + Math.round((maximum - minimum) / scaleStep) }, (_, index) => {
    const ticks = minimum + index * scaleStep;
    const value = format(ticks);
    return [ticks, !custom && spec.tick_size === DEFAULT_TICK_SIZE ? value.replace(/\.00$/, '') : value];
  });
  const rightInset = Math.max(82, ...scaleLabels.map(([, value]) => 27 + 9 * value.length));
  const width = Math.max(1440, (countDigits * 9 + 9) * candles.length + left + rightInset, 720 + rightInset);
  const right = width - rightInset;
  const step = Math.min(custom ? 80 : Infinity, (right - left) / candles.length);
  const origin = (left + right - candles.length * step) / 2;
  const body = Math.min(custom ? 44 : 12, step * 0.6);
  const x = (index) => origin + (index + 0.5) * step;

  svg.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    '<rect width="100%" height="100%" fill="white"/>',
  );
  const confirmed = anchors.breakout !== undefined;
  const wedge = spec.pattern === 'rising_wedge';
  const title = custom ? spec.structure.title : wedge ? '上升楔形' : confirmed ? '双底结构' : '双底形成中';
  if (wedge) svg.push(readFileSync(new URL('../assets/rising-wedge-title.svg', import.meta.url), 'utf8'));
  else text(left, 66, title, 40);
  {
    svg.push('<g id="price-scale">');
    text(width - 48, 137, '价格', 15, MUTED, 'middle');
    for (const [price, value] of scaleLabels) {
      const level = y(price);
      line(left, level, right, level, GRID);
      text(right + 19, level + 5, value, 15, MUTED);
    }
    svg.push('</g>');
  }
  if (numbers.size) svg.push('<g id="counter-rule">');
  if (numbers.size) line(left, 738, right, 738, GRID);
  if (numbers.size) svg.push('</g>');

  svg.push('<g id="chart-guides">');
  if (spec.pattern === 'double_bottom') {
    const neck = guides.neckline;
    const neckY = y(neck.start_ticks);
    const neckStart = x(neck.start_index - 1);
    const neckEnd = x(neck.end_index - 1);
    for (let dash = neckStart; dash < neckEnd; dash += 13) {
      line(dash, neckY, Math.min(dash + 6, neckEnd), neckY, BLUE);
    }
    text(neckStart + 12, neckY - 10, '颈线', 15, BLUE);
  } else {
    for (const [name, guide] of Object.entries(guides)) {
      const color = wedge ? '#788ba4' : BLUE;
      const weight = wedge ? 1.45 : 1.4;
      svg.push(`<line id="guide-${name}" x1="${x(guide.start_index - 1)}" y1="${y(guide.start_ticks)}" x2="${x(guide.end_index - 1)}" y2="${y(guide.end_ticks)}" stroke="${color}" stroke-width="${weight}" stroke-dasharray="7 6"/>`);
    }
  }

  svg.push('</g>');
  for (const [index, [open, high, low, close]] of candles.entries()) {
    const center = x(index);
    const color = colors[index];
    svg.push(`<g id="candle-${index + 1}">`);
    line(center, y(high), center, y(low), color, 2);
    if (Math.abs(y(close) - y(open)) < 1.25) {
      line(center - body / 2, y(close), center + body / 2, y(close), color, 2);
    } else {
      const highY = y(Math.max(open, close));
      rect(center - body / 2, highY, body, y(Math.min(open, close)) - highY, color);
    }
    svg.push('</g>');
  }
  if (spec.pattern === 'double_bottom') svg.push('<g id="bottom-labels">');
  if (spec.pattern === 'double_bottom') for (const [anchor, label] of [['left_bottom', '左底'], ['right_bottom', '右底']]) {
    const index = anchors[anchor];
    const price = candles[index][2];
    const center = x(index);
    const level = y(price);
    line(center, level + 4, center, level + 22, MUTED);
    text(center, level + 44, label, 16, MUTED, 'middle');
  }
  if (spec.pattern === 'double_bottom') svg.push('</g>');
  for (const [index, number] of numbers) {
    svg.push(`<g id="number-${index + 1}">`);
    text(x(index), 769, number, 14, MUTED, 'middle');
    svg.push('</g>');
  }
  return { source: svg.join('\n') + '\n</svg>', title, width, height };
}

export async function render(candles, anchors, colors, numbers, spec, guides, format) {
  loaded ??= initWasm(readFileSync(wasm));
  await loaded;
  const { source, title, width, height } = chartSvg(candles, anchors, colors, numbers, spec, guides);
  const typeset = new Resvg(source, {
    font: { fontBuffers: [readFileSync(spec.pattern === 'custom' ? titleFont : font)], defaultFontFamily: FONT },
  });
  let outlines;
  try {
    outlines = typeset.toString();
  } finally {
    typeset.free();
  }
  if (!outlines.startsWith('<svg ') || /<text\b/.test(outlines)
      || (outlines.match(/<g id="number-\d+"/g) ?? []).length !== numbers.size) {
    throw new Error('SVG label outlines do not match the specification / SVG 标签轮廓与绘图规格不符');
  }
  if (!spec.show_price_scale) outlines = outlines.replace('<g id="price-scale">', '<g id="price-scale" visibility="hidden">');
  const svg = outlines.replace(/^<svg[^>]*>/, start => `${start}\n  <title>${escape(title)}</title>`);
  if (format !== 'png') return { title, svg };
  // Rasterize the same portable SVG bytes that are delivered.
  const renderer = new Resvg(svg, { font: { fontBuffers: [] } });
  try {
    const image = renderer.render();
    try {
      const png = Buffer.from(image.asPng());
      if (!png.subarray(0, 8).equals(pngSignature) || png.readUInt32BE(16) !== width || png.readUInt32BE(20) !== height) {
        throw new Error('PNG dimensions do not match the canvas / PNG 文件头尺寸与画布不符');
      }
      return { title, png, svg };
    } finally {
      image.free();
    }
  } finally {
    renderer.free();
  }
}
