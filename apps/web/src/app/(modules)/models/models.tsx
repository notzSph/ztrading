import { AnalysisHeader } from "@/lib/ui/analysisWorkflow/analysisWorkflow";
import { GenericCard, type GenericCardVisualKind } from "@/lib/ui/genericCard/genericCard";

import styles from "./models.module.scss";

const MARKET_STUDIES = [
  {
    title: "Sequence",
    description: "Study the 31h 30m recurrence through cycle opens, projected price bands, hit rates, and time-to-hit evidence.",
    href: "/sequence",
    icon: "graph" as GenericCardVisualKind,
    tags: ["Cycle study", "Price bands", "Hit timing"],
    color: "var(--signal-cyan)",
  },
  {
    title: "Sessions",
    description: "Compare performance, direction, magnitude, and hand-offs across defined trading-session windows.",
    href: "/sessions",
    icon: "pulse" as GenericCardVisualKind,
    tags: ["Session windows", "Direction", "Hand-offs"],
    color: "var(--signal-violet)",
  },
  {
    title: "PO3",
    description: "Measure directional-bar timing, completed excursions, and outcome distributions without inferring unavailable flow semantics.",
    href: "/directional-bars",
    icon: "bars" as GenericCardVisualKind,
    tags: ["Directional bars", "Timing", "Descriptive"],
    color: "var(--signal-amber)",
  },
  {
    title: "Regime Explorer",
    description: "Describe deterministic volatility and structure states, then compare occupancy, persistence, transitions, and forward returns.",
    href: "/regimes",
    icon: "grid" as GenericCardVisualKind,
    tags: ["Deterministic", "Volatility", "Transitions"],
    color: "var(--signal-emerald)",
  },
  {
    title: "Seasonal Tendencies",
    description: "Compare normalized calendar-year return paths across historical lookbacks and higher-timeframe samples.",
    href: "/seasonality",
    icon: "graph" as GenericCardVisualKind,
    tags: ["Calendar paths", "Historical", "Higher timeframe"],
    color: "var(--signal-violet)",
  },
  {
    title: "COT Positioning",
    description: "Review commercial positioning, weekly changes, and historical extremes in reported market participation.",
    href: "/cot",
    icon: "bars" as GenericCardVisualKind,
    tags: ["Weekly", "Positioning", "Extremes"],
    color: "var(--signal-amber)",
  },
  {
    title: "Correlation",
    description: "Inspect cross-market relationships to identify co-movement and duplicated portfolio exposure.",
    href: "/correlations",
    icon: "matrix" as GenericCardVisualKind,
    tags: ["Cross-market", "Co-movement", "Exposure"],
    color: "var(--signal-cyan)",
  },
  {
    title: "Key-Level Order Flow",
    description: "Compare confirmation, rejection, and divergence outcomes around completed prior highs and lows.",
    href: "/key-level-flow",
    icon: "scan" as GenericCardVisualKind,
    tags: ["Prior extremes", "Confirmation", "Divergence"],
    color: "var(--signal-emerald)",
  },
  {
    title: "Liquidity Sweep / Reclaim",
    description: "Measure first sweeps of completed daily or weekly extremes and the forward outcomes that follow.",
    href: "/sweep-reclaim",
    icon: "pulse" as GenericCardVisualKind,
    tags: ["Event study", "First sweep", "Forward outcomes"],
    color: "var(--signal-amber)",
  },
];

const MACHINE_LEARNING = [
  {
    title: "Hidden Markov Model",
    description: "Fit anonymous latent states from causal completed-bar features, then inspect stability, occupancy, and assignments.",
    href: "/models/hmm",
    icon: "matrix" as GenericCardVisualKind,
    tags: ["Experimental", "Latent states", "Diagnostics"],
    color: "var(--signal-emerald)",
  },
  {
    title: "AR Family",
    description: "Run AR, MA, ARMA, ARIMA, or SARIMA forecasts with supported targets, intervals, walk-forward evaluation, and residual diagnostics.",
    href: "/models/ar-family?family=arima",
    icon: "graph" as GenericCardVisualKind,
    tags: ["Experimental", "Forecasting", "Walk-forward"],
    color: "var(--signal-violet)",
  },
  {
    title: "Prediction",
    description: "Compare calibrated logistic regression and histogram gradient boosting probabilities on the same purged completed-bar target.",
    href: "/models/prediction",
    icon: "bars" as GenericCardVisualKind,
    tags: ["Experimental", "Probability", "Calibration"],
    color: "var(--signal-cyan)",
  },
];

type ModelCard = (typeof MARKET_STUDIES)[number] | (typeof MACHINE_LEARNING)[number];

function ModelGrid({ items, startIndex, ariaLabel }: { items: readonly ModelCard[]; startIndex: number; ariaLabel: string }) {
  return (
    <nav className={`${styles.wrapper} grid g-3`} aria-label={ariaLabel}>
      {items.map(({ title, description, href, icon, tags, color }, itemIndex) => (
        <GenericCard
          key={href}
          href={href}
          index={`/${String(startIndex + itemIndex).padStart(2, "0")}`}
          title={title}
          body={description}
          chips={tags}
          visual={icon}
          color={color}
          animationDelay={(itemIndex % 5) * 0.3}
        />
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
        <ModelGrid items={MACHINE_LEARNING} startIndex={10} ariaLabel="Machine learning and forecasting models" />
      </section>
    </main>
  );
}
