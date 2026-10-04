import Link from "next/link";

import { AnalysisHeader } from "@/lib/ui/analysisWorkflow/analysisWorkflow";

import styles from "./models.module.scss";

type IconKind = "wave" | "clock" | "bars" | "layers" | "seasonal" | "positioning" | "correlation" | "target" | "sweep" | "nodes" | "forecast" | "probability";

function ServiceIcon({ kind }: { kind: IconKind }) {
  const common = { className: styles.serviceIcon, viewBox: "0 0 32 32", fill: "none", xmlns: "http://www.w3.org/2000/svg" };

  if (kind === "clock") return <svg {...common}><circle cx="16" cy="16" r="10.5" /><path className={styles.clockHand} d="M16 9v7l5 3" /><circle className={styles.iconPulse} cx="16" cy="16" r="1.5" /></svg>;
  if (kind === "bars") return <svg {...common}><path d="M5 26.5h22" /><rect className={styles.barOne} x="7" y="16" width="3" height="8" rx="1" /><rect className={styles.barTwo} x="14.5" y="10" width="3" height="14" rx="1" /><rect className={styles.barThree} x="22" y="6" width="3" height="18" rx="1" /></svg>;
  if (kind === "layers") return <svg {...common}><path className={styles.layerOne} d="m5 11 11-6 11 6-11 6-11-6Z" /><path className={styles.layerTwo} d="m5 16 11 6 11-6" /><path className={styles.layerThree} d="m5 21 11 6 11-6" /></svg>;
  if (kind === "seasonal") return <svg {...common}><path d="M5 25.5h22M6.5 7v18" /><path className={styles.lineDraw} d="m7 21 5-6 4 3 4-9 6 4" /><circle className={styles.iconPulse} cx="20" cy="9" r="1.5" /></svg>;
  if (kind === "positioning") return <svg {...common}><path d="M5 8h22M5 16h22M5 24h22" /><circle className={styles.markerOne} cx="10" cy="8" r="2" /><circle className={styles.markerTwo} cx="22" cy="16" r="2" /><circle className={styles.markerThree} cx="15" cy="24" r="2" /></svg>;
  if (kind === "correlation") return <svg {...common}><path className={styles.connectorFlow} d="M8 9 16 16l8-8M16 16l8 8M16 16 8 8" /><circle className={styles.nodeOne} cx="8" cy="9" r="2.5" /><circle className={styles.nodeTwo} cx="24" cy="8" r="2.5" /><circle className={styles.nodeThree} cx="24" cy="24" r="2.5" /><circle className={styles.nodeFour} cx="8" cy="24" r="2.5" /></svg>;
  if (kind === "target") return <svg {...common}><circle className={styles.targetOuter} cx="16" cy="16" r="10" /><circle className={styles.targetInner} cx="16" cy="16" r="5" /><path className={styles.targetNeedle} d="m16 16 8-8M20 8h4v4" /></svg>;
  if (kind === "sweep") return <svg {...common}><path d="M5 8h22M5 24h22" /><path className={styles.sweepPath} d="M7 16c4-8 7 10 12 0 2-4 4-4 7-2" /><circle className={styles.sweepDot} cx="19" cy="16" r="2" /></svg>;
  if (kind === "nodes") return <svg {...common}><path className={styles.connectorFlow} d="m8 10 8 6 8-8M16 16l7 8M16 16l9 1M16 16 8 24" /><circle className={styles.nodeOne} cx="8" cy="10" r="2.5" /><circle className={styles.nodeTwo} cx="24" cy="8" r="2.5" /><circle className={styles.nodeThree} cx="23" cy="24" r="2.5" /><circle className={styles.nodeFour} cx="8" cy="24" r="2.5" /></svg>;
  if (kind === "forecast") return <svg {...common}><path d="M5 25.5h22M6.5 7v18" /><path className={styles.lineDraw} d="m7 21 4-5 4 2 4-7" /><path className={styles.forecastDraw} d="m19 11 3 2 4-6" /><circle className={styles.iconPulse} cx="19" cy="11" r="1.5" /></svg>;
  if (kind === "probability") return <svg {...common}><rect className={styles.barOne} x="6" y="18" width="3" height="7" rx="1" /><rect className={styles.barTwo} x="12" y="13" width="3" height="12" rx="1" /><rect className={styles.barThree} x="18" y="8" width="3" height="17" rx="1" /><path className={styles.probabilityCurve} d="M5 22c6 0 7-13 13-13 5 0 5 7 9 7" /></svg>;

  return <svg {...common}><path d="M5 25.5h22" /><path className={styles.waveDraw} d="M5 17c3-10 6 10 9 0s6 10 9 0 3-5 4-5" /><circle className={styles.waveDot} cx="23" cy="17" r="1.8" /></svg>;
}

const MARKET_STUDIES = [
  {
    title: "Sequence",
    description: "Study the 31h 30m recurrence through cycle opens, projected price bands, hit rates, and time-to-hit evidence.",
    href: "/sequence",
    icon: "wave" as IconKind,
    tags: ["Cycle study", "Price bands", "Hit timing"],
    accentClass: styles.accentCyan,
  },
  {
    title: "Sessions",
    description: "Compare performance, direction, magnitude, and hand-offs across defined trading-session windows.",
    href: "/sessions",
    icon: "clock" as IconKind,
    tags: ["Session windows", "Direction", "Hand-offs"],
    accentClass: styles.accentViolet,
  },
  {
    title: "PO3",
    description: "Measure directional-bar timing, completed excursions, and outcome distributions without inferring unavailable flow semantics.",
    href: "/directional-bars",
    icon: "bars" as IconKind,
    tags: ["Directional bars", "Timing", "Descriptive"],
    accentClass: styles.accentAmber,
  },
  {
    title: "Regime Explorer",
    description: "Describe deterministic volatility and structure states, then compare occupancy, persistence, transitions, and forward returns.",
    href: "/regimes",
    icon: "layers" as IconKind,
    tags: ["Deterministic", "Volatility", "Transitions"],
    accentClass: styles.accentTeal,
  },
  {
    title: "Seasonal Tendencies",
    description: "Compare normalized calendar-year return paths across historical lookbacks and higher-timeframe samples.",
    href: "/seasonality",
    icon: "seasonal" as IconKind,
    tags: ["Calendar paths", "Historical", "Higher timeframe"],
    accentClass: styles.accentViolet,
  },
  {
    title: "COT Positioning",
    description: "Review commercial positioning, weekly changes, and historical extremes in reported market participation.",
    href: "/cot",
    icon: "positioning" as IconKind,
    tags: ["Weekly", "Positioning", "Extremes"],
    accentClass: styles.accentAmber,
  },
  {
    title: "Correlation",
    description: "Inspect cross-market relationships to identify co-movement and duplicated portfolio exposure.",
    href: "/correlations",
    icon: "correlation" as IconKind,
    tags: ["Cross-market", "Co-movement", "Exposure"],
    accentClass: styles.accentCyan,
  },
  {
    title: "Key-Level Order Flow",
    description: "Compare confirmation, rejection, and divergence outcomes around completed prior highs and lows.",
    href: "/key-level-flow",
    icon: "target" as IconKind,
    tags: ["Prior extremes", "Confirmation", "Divergence"],
    accentClass: styles.accentTeal,
  },
  {
    title: "Liquidity Sweep / Reclaim",
    description: "Measure first sweeps of completed daily or weekly extremes and the forward outcomes that follow.",
    href: "/sweep-reclaim",
    icon: "sweep" as IconKind,
    tags: ["Event study", "First sweep", "Forward outcomes"],
    accentClass: styles.accentAmber,
  },
];

const MACHINE_LEARNING = [
  {
    title: "Hidden Markov Model",
    description: "Fit anonymous latent states from causal completed-bar features, then inspect stability, occupancy, and assignments.",
    href: "/models/hmm",
    icon: "nodes" as IconKind,
    tags: ["Experimental", "Latent states", "Diagnostics"],
    accentClass: styles.accentTeal,
  },
  {
    title: "AR Family",
    description: "Run AR, MA, ARMA, ARIMA, or SARIMA forecasts with supported targets, intervals, walk-forward evaluation, and residual diagnostics.",
    href: "/models/ar-family?family=arima",
    icon: "forecast" as IconKind,
    tags: ["Experimental", "Forecasting", "Walk-forward"],
    accentClass: styles.accentViolet,
  },
  {
    title: "Prediction",
    description: "Compare calibrated logistic regression and histogram gradient boosting probabilities on the same purged completed-bar target.",
    href: "/models/prediction",
    icon: "probability" as IconKind,
    tags: ["Experimental", "Probability", "Calibration"],
    accentClass: styles.accentCyan,
  },
];

type ModelCard = (typeof MARKET_STUDIES)[number] | (typeof MACHINE_LEARNING)[number];

function ModelGrid({ items, startIndex, ariaLabel, balanced = false }: { items: readonly ModelCard[]; startIndex: number; ariaLabel: string; balanced?: boolean }) {
  return (
    <nav className={`${styles.grid} ${balanced ? styles.balancedGrid : ""}`} aria-label={ariaLabel}>
      {items.map(({ title, description, href, icon, tags, accentClass }, itemIndex) => (
        <Link key={href} href={href} className={`${styles.card} ${accentClass}`}>
          <span className={`${styles.cardTop} f-row a-center j-between`}>
            <span className={styles.index}>/{String(startIndex + itemIndex).padStart(2, "0")}</span>
            <span className={`${styles.iconWrap} flex-center-all`} aria-hidden="true"><ServiceIcon kind={icon} /></span>
          </span>
          <strong className={styles.cardTitle}>{title}</strong>
          <span className={styles.tags} aria-label={`${title} characteristics`}>
            {tags.map((tag) => <span key={tag}>{tag}</span>)}
          </span>
          <span className={styles.description}>{description}</span>
        </Link>
      ))}
    </nav>
  );
}

export default function ModelsClient() {
  return (
    <main className={`${styles.page} f-column`}>
      <AnalysisHeader
        eyebrow="Research workspace"
        title="Models"
        description="Choose a statistical study or experimental model, configure the sample, and review its evidence."
        showModelsLink={false}
      />

      <section className={styles.category} aria-labelledby="market-statistics-heading">
        <header className={styles.categoryHeader}>
          <div>
            <span className={`${styles.categoryEyebrow} uppercase`}>Descriptive research</span>
            <h2 id="market-statistics-heading">Market Statistics &amp; Studies</h2>
          </div>
          <p>Deterministic tools for timing, structure, positioning, relationships, and event outcomes observed in stored market data.</p>
        </header>
        <ModelGrid items={MARKET_STUDIES} startIndex={1} ariaLabel="Market statistics and studies" />
      </section>

      <section className={styles.category} aria-labelledby="machine-learning-heading">
        <header className={styles.categoryHeader}>
          <div>
            <span className={`${styles.categoryEyebrow} uppercase`}>Experimental models</span>
            <h2 id="machine-learning-heading">Machine Learning &amp; Forecasting</h2>
          </div>
          <p>Model families with explicit targets, causal data boundaries, validation evidence, and dedicated configuration routes.</p>
        </header>
        <ModelGrid items={MACHINE_LEARNING} startIndex={10} ariaLabel="Machine learning and forecasting models" balanced />
      </section>
    </main>
  );
}
