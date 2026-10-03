# Regime Explorer API contract

The authenticated web client follows the frontend contract at `GET /api/v1/ta/regimes/explorer`, using the existing session cookie and `cache: no-store`.

## Request

| Parameter | Backend bounds | UI behavior |
| --- | --- | --- |
| `symbol` | 1–64 chars; OHLC symbol pattern | Selected from `/api/v1/ohlc/available`. |
| `timeframe` | valid stored timeframe, no longer than 7 days | Selected from the instrument’s available feeds. |
| `start`, `end` | timezone-aware ISO datetimes; ordered; span ≤366 days | Date controls submit explicit UTC day boundaries. |
| `as_of` | timezone-aware ISO datetime | Bars are included only when `bar_open + timeframe <= as_of`. |
| `timestamp_semantics` | required literal `bar_open` | Prevents silent interpretation of stored timestamps as bar closes. |
| `volatility_window` | integer 2–252 | Lagged rolling-volatility window. |
| `calibration_fraction` | 0.2–0.8 | Compact calibration/analysis split selector (20/80 through 80/20). |
| `horizons` | 1–8 comma-separated integers, each 1–252 | The compact UI validates and submits the selected bounded horizons. |

The endpoint also caps a request at 50,000 loaded bars. The UI exposes timezone as a display control; the API contract and stored bar-open timestamps remain UTC.

## Response used by the UI

- `contract`: UTC/as-of/completed-bar semantics.
- `quality`: incomplete, duplicate, nonfinite, invalid-timestamp/OHLC, and short same-UTC-day missing-bar counts plus explicit exclusion/deduplication policies.
- `fit`: calibration method/count/range plus volatility and trend-efficiency thresholds.
- `evaluation`: out-of-calibration start and count.
- `statistics.occupancy`: evaluation-window shares for six volatility × range/trend states.
- `statistics.dwell`: run count and mean/median/p90/maximum bars by state.
- `statistics.transition_probabilities`: backend-normalized next-state probabilities.
- `statistics.conditional_forward_returns`: evaluation-window count, unknown tail count, mean, median, and positive-rate summaries by state and horizon.
- `counts`: loaded, completed, and labelled bars.
- `rows`: timestamp, state, lagged features, and nullable decimal `forward_return_<horizon>` outcomes.

Null tail outcomes are excluded, never treated as zero. API errors are expected in FastAPI form: `{ "detail": "actionable message" }`.

The implementation intentionally exposes only the deterministic calibration-quantile model delivered by the backend and includes no future-model placeholders.
