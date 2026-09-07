export const number = new Intl.NumberFormat('zh-CN', {
  maximumFractionDigits: 0,
});
export const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
