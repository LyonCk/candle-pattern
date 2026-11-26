export const DEFAULT_TICK_SIZE = '0.01';

export function normalizeTickSize(value) {
  const match = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(value));
  if (!match || !Number.isFinite(Number(value)) || Number(value) <= 0) {
    throw new Error('tick_size must be a positive decimal / tick_size 必须是正十进制数');
  }
  const [, whole, fraction = '', exponent = '0'] = match;
  const digits = whole + fraction;
  const point = whole.length + Number(exponent);
  const decimal = point <= 0
    ? '0.' + '0'.repeat(-point) + digits
    : digits.slice(0, point).padEnd(point, '0') + '.' + digits.slice(point);
  return decimal.replace(/^0+(?=\d)/, '').replace(/0+$/, '').replace(/\.$/, '');
}

export function priceFormatter(tickSize = DEFAULT_TICK_SIZE) {
  const [whole, fraction = ''] = tickSize.split('.');
  const multiplier = BigInt(whole + fraction);
  return ticks => {
    const value = BigInt(ticks) * multiplier;
    if (!fraction.length) return value.toString();
    const sign = value < 0n ? '-' : '';
    const digits = (value < 0n ? -value : value).toString().padStart(fraction.length + 1, '0');
    return sign + digits.slice(0, -fraction.length) + '.' + digits.slice(-fraction.length);
  };
}
