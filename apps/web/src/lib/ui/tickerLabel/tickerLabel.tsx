import Image from "next/image";

import styles from "./tickerLabel.module.scss";

const DISPLAY_ALIASES: Record<string, string> = {
  "BZ=F": "BRN", "ZB=F": "US", NU: "NZD", UCHF: "CHF", UCAD: "CAD",
};

const TICKER_ICONS: Record<string, string> = {
  EU: "eu", EG: "eu", EJ: "jpy", GU: "gbp", GJ: "jpy", CAD: "cad", CHF: "chf", AU: "aud", UJ: "jpy", NZD: "nzd",
  ES: "es", NQ: "nq", YM: "ym", RTY: "rty", FDAX: "fdax", FESX: "fesx", FIB: "fib",
  GC: "gc", SI: "si", HG: "hg", CL: "cl", BRN: "cl", NG: "ng", RB: "rb",
  US: "us", ZN: "us", ZC: "zc", ZW: "zw", ZS: "zs", ZM: "zm", ZL: "zl", CC: "cc", CT: "ct", KC: "kc", HE: "he", LE: "le",
};

export function canonicalTicker(ticker: string | null | undefined) {
  const normalized = (ticker ?? "Unknown").trim().toUpperCase();
  return DISPLAY_ALIASES[normalized] ?? normalized.replace(/=F$|=X$/i, "");
}

export default function TickerLabel({
  ticker,
  label,
  className,
  iconSize = 18,
}: {
  ticker: string | null | undefined;
  label?: string | null;
  className?: string;
  iconSize?: number;
}) {
  const symbol = canonicalTicker(ticker);
  const icon = TICKER_ICONS[symbol];
  return (
    <span className={[styles.root, className].filter(Boolean).join(" ")}>
      {icon ? <Image src={`/tickers/${icon}.svg`} alt="" width={iconSize} height={iconSize} className={styles.icon} /> : null}
      <span>{label ?? symbol}</span>
    </span>
  );
}
