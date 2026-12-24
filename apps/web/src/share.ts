const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });

export function formatShare(part: number, total: number): string {
  const share = total === 0 ? 0 : part / total;
  if (share > 0 && share < 0.001) {
    return `<${percent.format(0.001)}`;
  }
  if (share > 0.999 && share < 1) {
    return `>${percent.format(0.999)}`;
  }
  return percent.format(share);
}
