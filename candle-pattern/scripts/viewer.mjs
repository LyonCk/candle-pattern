import { readFileSync } from 'node:fs';

const template = new URL('../assets/viewer.html', import.meta.url);

export function viewer(svg, spec, state, overrides, view) {
  const data = JSON.stringify({ spec, state, overrides, initial: view }).replaceAll('<', '\\u003c');
  return readFileSync(template, 'utf8')
    .replace('<!--CHART-->', () => svg)
    .replace('/*CHART_DATA*/', () => data);
}

export function readViewer(html) {
  const data = html.match(/<script id="chart-data" type="application\/json">([^<]*)<\/script>/);
  if (!data) throw new Error('HTML is missing editable chart data / 此 HTML 缺少可继续编辑的图表数据');
  return JSON.parse(data[1]);
}
