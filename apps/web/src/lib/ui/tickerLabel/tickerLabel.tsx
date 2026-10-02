import Image from "next/image";

import { resolveInstrumentIdentity } from "@/lib/utils/instrument-symbol.utils";
import styles from "./tickerLabel.module.scss";

const DISPLAY_ALIASES: Record<string, string> = {
  "BZ=F": "BRN", ZB: "US", "ZB=F": "US", BTCUSD: "BTC", "BTCUSD=X": "BTC",
  AU: "AXY", AUDUSD: "AXY", "AUDUSD=X": "AXY",
  "6A": "AXY",
  EU: "EXY", EG: "EXY", EJ: "EXY", EURUSD: "EXY", "EURUSD=X": "EXY", EURJPY: "EXY", EURGBP: "EXY", "EURGBP=X": "EXY",
  "6E": "EXY",
  GU: "BXY", GJ: "BXY", GBPUSD: "BXY", "GBPUSD=X": "BXY", GBPJPY: "BXY",
  "6B": "BXY",
  CAD: "CXY", UCAD: "CXY", USDCAD: "CXY", "CAD=X": "CXY",
  "6C": "CXY",
  CHF: "SXY", UCHF: "SXY", USDCHF: "SXY", "CHF=X": "SXY",
  "6S": "SXY",
  UJ: "JXY", USDJPY: "JXY", "JPY=X": "JXY",
  "6J": "JXY",
  NZD: "ZXY", NU: "ZXY", NZDUSD: "ZXY", "NZDUSD=X": "ZXY",
  WTI: "CL", USOIL: "CL", USOILSPOT: "CL", CRUDEOIL: "CL", "CRUDE OIL": "CL",
  BRENT: "BRN", UKOIL: "BRN", BRENTCRUDE: "BRN",
  XAUUSD: "GC", GOLD: "GC", XAGUSD: "SI", SILVER: "SI", XCUUSD: "HG", COPPER: "HG",
  NATGAS: "NG", NATURALGAS: "NG", "NATURAL GAS": "NG", RBOB: "RB", GASOLINE: "RB",
  CORN: "ZC", SOYBEAN: "ZS", SOYBEANS: "ZS", SOYOIL: "ZL", "SOY OIL": "ZL",
};

const TICKER_ICONS: Record<string, string> = {
  EXY: "exy", BXY: "bxy", AXY: "axy", CXY: "cxy", SXY: "sxy", JXY: "jxy", ZXY: "zxy",
  ES: "es", NQ: "nq", YM: "ym", RTY: "rty", FDAX: "fdax", FESX: "fesx", FIB: "fib", BTC: "btc",
  GC: "gc", SI: "si", HG: "hg", CL: "cl", BRN: "cl", NG: "ng", RB: "rb",
  US: "us", ZN: "us", ZC: "zc", ZW: "zw", ZS: "zs", ZM: "zm", ZL: "zl", CC: "cc", CT: "ct", KC: "kc", HE: "he", LE: "le",
};

export function canonicalTicker(ticker: string | null | undefined) {
  const normalized = (ticker ?? "Unknown").trim().toUpperCase();
  const logoSymbol = resolveInstrumentIdentity(normalized).logoSymbol;
  return DISPLAY_ALIASES[logoSymbol] ?? logoSymbol.replace(/=F$|=X$/i, "");
}

export function displayTicker(ticker: string | null | undefined) {
  const raw = (ticker ?? "Unknown").trim().toUpperCase();
  const providerDisplayAliases: Record<string, string> = {
    "BZ=F": "BRN",
    AU: "AUDUSD", "6A": "AUDUSD",
    EU: "EURUSD", "6E": "EURUSD",
    EG: "EURGBP", EJ: "EURJPY",
    GU: "GBPUSD", "6B": "GBPUSD", GJ: "GBPJPY",
    CAD: "USDCAD", "6C": "USDCAD",
    CHF: "USDCHF", "6S": "USDCHF",
    UJ: "USDJPY", "6J": "USDJPY",
    NZD: "NZDUSD",
  };
  return providerDisplayAliases[raw] ?? raw.replace(/=F$|=X$/i, "");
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
      <span>{label ?? displayTicker(ticker)}</span>
    </span>
  );
}
