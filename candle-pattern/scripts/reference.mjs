const color = /^#[0-9a-f]{6}$/i;
const pathData = /^M[MLCQZmlcqz0-9., +\-]+$/;

export function renderReference({ width, height, paths }) {
  if (![width, height].every(size => Number.isSafeInteger(size) && size > 0)) {
    throw new Error('Reference dimensions must be positive integers / 参考图尺寸必须为正整数');
  }
  if (!Array.isArray(paths) || !paths.length) {
    throw new Error('Reference requires vector paths / 参考图缺少矢量路径');
  }
  const shapes = paths.map(({ d, fill, offset = [0, 0] }) => {
    if (typeof d !== 'string' || !pathData.test(d) || typeof fill !== 'string' || !color.test(fill)
        || !Array.isArray(offset) || offset.length !== 2 || !offset.every(Number.isFinite)) {
      throw new Error('Invalid reference path, color or coordinates / 参考图路径、颜色或坐标无效');
    }
    return `  <path fill="${fill}" transform="translate(${offset.join(' ')})" d="${d}"/>`;
  });
  const padding = Math.ceil(Math.min(width, height) * 0.06);
  const canvasWidth = width + 2 * padding;
  const canvasHeight = height + 2 * padding;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasWidth}" height="${canvasHeight}" viewBox="${-padding} ${-padding} ${canvasWidth} ${canvasHeight}">`,
    `  <rect x="${-padding}" y="${-padding}" width="${canvasWidth}" height="${canvasHeight}" fill="#ffffff"/>`,
    ...shapes, '</svg>', '',
  ].join('\n');
}
