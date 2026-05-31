const BROKER_LOGO_MATCHES = [
  {
    broker: "CMC Markets",
    logoSrc: "/brokers/cmc-markets.svg",
    patterns: [/\bcmc\b/, /\bcmc markets\b/],
  },
  {
    broker: "Tradovate",
    logoSrc: "/brokers/tradovate.svg",
    patterns: [/\btradovate\b/],
  },
] as const;

function normalizeAccountName(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export function getBrokerLogoForAccountName(accountName: string) {
  const normalizedAccountName = normalizeAccountName(accountName);

  return (
    BROKER_LOGO_MATCHES.find((match) =>
      (match.patterns as readonly RegExp[]).some((pattern) =>
        pattern.test(normalizedAccountName),
      ),
    ) ?? null
  );
}
