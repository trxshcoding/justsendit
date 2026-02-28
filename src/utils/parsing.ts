const formatter = new Intl.ListFormat("en", { style: "long", type: "conjunction" });
export function toHumanReadableTime(n: number) {
  let result = [];
  const multipiers = {
    year: 365 * 60 * 60,
    day: 24 * 60 * 60,
    hour: 60 * 60,
    minute: 60,
    second: 1,
  };
  for (const [unit, value] of Object.entries(multipiers)) {
    if (n >= value) {
      const count = Math.floor(n / value);
      const pluralizedUnit = count === 1 ? unit : unit + "s";
      result.push(`${count} ${pluralizedUnit}`);
      n -= count * value;
    }
  }
  return formatter.format(result);
}
