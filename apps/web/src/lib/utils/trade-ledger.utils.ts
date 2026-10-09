export type DecimalInput = string | number | null | undefined;

type ExactDecimal = { units: bigint; scale: number };
export type LedgerInput = {
  pk: number;
  entryUnix: number;
  exitUnix: number;
  netPnl: DecimalInput;
};

export type RealizedRLedgerInput = LedgerInput & { realizedR: DecimalInput };

function parseExactDecimal(value: DecimalInput, field: string): ExactDecimal {
  const source = typeof value === "number" ? String(value) : String(value ?? "0").trim();
  if (typeof value === "number" && !Number.isFinite(value)) throw new Error(`${field} must be finite`);
  const match = /^([+-]?)(\d+)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(source);
  if (!match) throw new Error(`${field} must be a decimal number`);
  const fraction = match[3] ?? "";
  const exponent = Number(match[4] ?? 0);
  let digits = `${match[2]}${fraction}`.replace(/^0+(?=\d)/, "");
  let scale = fraction.length - exponent;
  if (scale < 0) {
    digits += "0".repeat(-scale);
    scale = 0;
  }
  const sign = match[1] === "-" ? -1n : 1n;
  return { units: sign * BigInt(digits || "0"), scale };
}

function addExact(left: ExactDecimal, right: ExactDecimal): ExactDecimal {
  const scale = Math.max(left.scale, right.scale);
  return {
    units: left.units * 10n ** BigInt(scale - left.scale) + right.units * 10n ** BigInt(scale - right.scale),
    scale,
  };
}

function formatExact(value: ExactDecimal): string {
  const negative = value.units < 0n;
  const digits = (negative ? -value.units : value.units).toString().padStart(value.scale + 1, "0");
  if (!value.scale) return `${negative ? "-" : ""}${digits}`;
  const split = digits.length - value.scale;
  return `${negative ? "-" : ""}${digits.slice(0, split)}.${digits.slice(split)}`;
}

export function decimalToFiniteNumber(value: DecimalInput, field: string): number {
  const normalized = formatExact(parseExactDecimal(value, field));
  const numeric = Number(normalized);
  if (!Number.isFinite(numeric)) throw new Error(`${field} is outside the supported display range`);
  return numeric;
}

/** Compute one full-scope ledger before any display filtering, sorting, or paging. */
export function cumulativeNetPnlByPk(rows: LedgerInput[]): Map<number, { exact: string; numeric: number }> {
  const unique = new Map<number, LedgerInput>();
  for (const row of rows) if (!unique.has(row.pk)) unique.set(row.pk, row);
  const chronological = [...unique.values()].sort((left, right) =>
    left.exitUnix - right.exitUnix || left.entryUnix - right.entryUnix || left.pk - right.pk,
  );
  let running: ExactDecimal = { units: 0n, scale: 0 };
  const result = new Map<number, { exact: string; numeric: number }>();
  for (const row of chronological) {
    running = addExact(running, parseExactDecimal(row.netPnl, `net_pnl for trade ${row.pk}`));
    const exact = formatExact(running);
    result.set(row.pk, { exact, numeric: decimalToFiniteNumber(exact, "cumulative_pnl") });
  }
  return result;
}

export function cumulativeRealizedRByPk(rows: RealizedRLedgerInput[]): Map<number, number> {
  const unique = new Map<number, RealizedRLedgerInput>();
  for (const row of rows) if (!unique.has(row.pk)) unique.set(row.pk, row);
  const chronological = [...unique.values()].sort((left, right) =>
    left.exitUnix - right.exitUnix || left.entryUnix - right.entryUnix || left.pk - right.pk,
  );
  let running = 0;
  const result = new Map<number, number>();
  for (const row of chronological) {
    const realizedR = decimalToFiniteNumber(row.realizedR, `realized_r for trade ${row.pk}`);
    running += Number.isFinite(realizedR) ? realizedR : 0;
    result.set(row.pk, running);
  }
  return result;
}
