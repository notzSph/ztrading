import Link from "next/link";

import { AnalysisHeader } from "@/lib/ui/analysisWorkflow/analysisWorkflow";

import styles from "./models.module.scss";
import { ZspinachCardVisual, type ZspinachCardVisualKind } from "./zspinachCardVisual";

const MARKET_STUDIES = [
  {
    title: "Sequence",
    description: "Study the 31h 30m recurrence through cycle opens, projected price bands, hit rates, and time-to-hit evidence.",
    href: "/sequence",
    icon: "graph" as ZspinachCardVisualKind,
    tags: ["Cycle study", "Price bands", "Hit timing"],
    accentClass: styles.accentCyan,
  },
  {
    title: "Sessions",
    description: "Compare performance, direction, magnitude, and hand-offs across defined trading-session windows.",
    href: "/sessions",
    icon: "pulse" as ZspinachCardVisualKind,
    tags: ["Session windows", "Direction", "Hand-offs"],
    accentClass: styles.accentViolet,
  },
  {
    title: "PO3",
    description: "Measure directional-bar timing, completed excursions, and outcome distributions without inferring unavailable flow semantics.",
    href: "/directional-bars",
    icon: "bars" as ZspinachCardVisualKind,
    tags: ["Directional bars", "Timing", "Descriptive"],
    accentClass: styles.accentAmber,
  },
  {
    title: "Regime Explorer",
    description: "Describe deterministic volatility and structure states, then compare occupancy, persistence, transitions, and forward returns.",
    href: "/regimes",
    icon: "grid" as ZspinachCardVisualKind,
    tags: ["Deterministic", "Volatility", "Transitions"],
    accentClass: styles.accentTeal,
  },
  {
    title: "Seasonal Tendencies",
    description: "Compare normalized calendar-year return paths across historical lookbacks and higher-timeframe samples.",
    href: "/seasonality",
    icon: "graph" as ZspinachCardVisualKind,
    tags: ["Calendar paths", "Historical", "Higher timeframe"],
    accentClass: styles.accentViolet,
  },
  {
    title: "COT Positioning",
    description: "Review commercial positioning, weekly changes, and historical extremes in reported market participation.",
    href: "/cot",
    icon: "bars" as ZspinachCardVisualKind,
    tags: ["Weekly", "Positioning", "Extremes"],
    accentClass: styles.accentAmber,
  },
  {
    title: "Correlation",
    description: "Inspect cross-market relationships to identify co-movement and duplicated portfolio exposure.",
    href: "/correlations",
    icon: "matrix" as ZspinachCardVisualKind,
    tags: ["Cross-market", "Co-movement", "Exposure"],
    accentClass: styles.accentCyan,
  },
  {
    title: "Key-Level Order Flow",
    description: "Compare confirmation, rejection, and divergence outcomes around completed prior highs and lows.",
    href: "/key-level-flow",
    icon: "scan" as ZspinachCardVisualKind,
    tags: ["Prior extremes", "Confirmation", "Divergence"],
    accentClass: styles.accentTeal,
  },
  {
    title: "Liquidity Sweep / Reclaim",
    description: "Measure first sweeps of completed daily or weekly extremes and the forward outcomes that follow.",
    href: "/sweep-reclaim",
    icon: "pulse" as ZspinachCardVisualKind,
    tags: ["Event study", "First sweep", "Forward outcomes"],
    accentClass: styles.accentAmber,
  },
];

const MACHINE_LEARNING = [
  {
    title: "Hidden Markov Model",
    description: "Fit anonymous latent states from causal completed-bar features, then inspect stability, occupancy, and assignments.",
    href: "/models/hmm",
    icon: "matrix" as ZspinachCardVisualKind,
    tags: ["Experimental", "Latent states", "Diagnostics"],
    accentClass: styles.accentTeal,
  },
  {
    title: "AR Family",
    description: "Run AR, MA, ARMA, ARIMA, or SARIMA forecasts with supported targets, intervals, walk-forward evaluation, and residual diagnostics.",
    href: "/models/ar-family?family=arima",
    icon: "graph" as ZspinachCardVisualKind,
    tags: ["Experimental", "Forecasting", "Walk-forward"],
    accentClass: styles.accentViolet,
  },
  {
    title: "Prediction",
    description: "Compare calibrated logistic regression and histogram gradient boosting probabilities on the same purged completed-bar target.",
    href: "/models/prediction",
    icon: "bars" as ZspinachCardVisualKind,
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
            <span className={`${styles.iconWrap} flex-center-all`} aria-hidden="true"><ZspinachCardVisual kind={icon} /></span>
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
