# Repairing trades imported with the wrong source timezone

This change corrects future CSV imports. It does **not** rewrite existing rows.

1. Identify the account, CSV import, source IANA timezone, and affected external trade IDs. Preview the affected rows with an authorized read-only trade export or database query. Export at least the account ID/name, external ID, instrument, entry/exit timestamps, prices, quantity, and P&L fields.
2. Save the preview/export as the rollback backup and reconcile its row count and external IDs against the original broker CSV. Keep the backup under the project's normal access and retention controls.
3. In a non-production preview, parse the original CSV with the correct source timezone and compare the resulting UTC entry/exit instants with the backup. Timestamps that already contained `Z`, an explicit offset, or Unix seconds/milliseconds should represent the same instants as before.
4. Obtain explicit approval for the affected account and exact external IDs before any write. Use only an authorized deletion mechanism and a transaction or other recoverable procedure. Do not run a broad timestamp update.
5. Delete only the approved corrupted rows, then reimport the original CSV while explicitly selecting its source IANA timezone. Import deduplication is keyed by **account ID + external trade ID**; reimporting before those rows are removed will skip them rather than repair them.
6. Re-export the repaired rows. Verify the account/external-ID set and row count, confirm entry and exit timestamps are the expected UTC instants, and spot-check standard-time and daylight-time dates. Reconcile prices, quantities, and P&L against the backup and source CSV.

Stop and restore/escalate if the affected set, backup, approval scope, or post-import reconciliation does not match.

## Separate candle discrepancy

The reported `11:32` broker source time versus an approximately `10:30` price-matching candle is **not resolved by this import fix**. It needs raw OHLC/feed timestamp, timezone, interval-boundary, and contract/symbol evidence. Do not shift candles or force the trade marker to match a candle without that evidence.
