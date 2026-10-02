# Repairing trades imported with the wrong source timezone

Future imports now require an explicit source timezone. Existing rows have no import-batch, source-timezone, source-file, or `created_at` provenance, so **never infer the affected set** and never run a global four/five-hour shift. A repair requires one exact `account_id`, the source IANA timezone (for example `America/New_York`), and an explicit JSON allowlist of external trade IDs proven to belong to the known naive-source import.

The bounded tool interprets each selected row's stored UTC clock components as the original naive broker wall time in the supplied source zone, applies historical timezone rules, and converts once to UTC. Ambiguous or nonexistent DST wall times are rejected. Preview is read-only and emits only account/source-zone metadata, row PK/external ID, exact old/new UTC entry and exit instants, current-row guards, count, rollback mapping, and a deterministic SHA-256 checksum.

## Required preparation

1. Back up the exact rows using an authorized mechanism and retain it under normal access controls. Reconcile the backup's account, external IDs, and count to the original broker source. Do not include unrelated rows.
2. Create an allowlist file containing only JSON strings, for example `["<EXTERNAL_TRADE_ID_1>", "<EXTERNAL_TRADE_ID_2>"]`. Import deduplication is keyed by **account ID + external trade ID**.
3. From `apps/api`, with the normal read-only database configuration, generate a plan (this is the safe/default operation):

```sh
python3 scripts/repair_trade_timestamps.py preview --account-id <ACCOUNT_ID> --source-timezone <IANA_SOURCE_TIMEZONE> --external-ids-file <ALLOWLIST_JSON_PATH> --plan-output <SAVED_PLAN_JSON_PATH>
```

Review the saved plan and checksum. The command refuses missing, duplicate, cross-account, extra, or mismatched rows. Preserve the plan with the backup; its `rollback` entries are the exact manual rollback mapping.

## Apply preview — do not run without separate authorization

Direct timestamp-only repair does **not** require delete/reimport. It still requires a backup, exact reconciliation, and separate approval. The only supported write path consumes the immutable saved plan and exact checksum:

```sh
python3 scripts/repair_trade_timestamps.py apply-saved-plan --plan <SAVED_PLAN_JSON_PATH> --confirm-checksum <EXACT_PLAN_SHA256> --i-understand-this-writes-the-database
```

Apply starts one transaction, locks the allowlisted rows with `SELECT FOR UPDATE`, rereads identity and both old timestamps, rejects stale/concurrent or already/partially-applied state, performs guarded updates, verifies the exact row count, and rolls back on any mismatch. There is intentionally no automated rollback mode: use the plan's rollback mapping only through a separately reviewed, equally guarded procedure. After any authorized apply, re-export and exactly reconcile account, external IDs, row count, entry/exit instants, and backup content.

## Separate candle discrepancy

The reported `11:32` broker source time versus an approximately `10:30` price-matching candle is **not resolved by this repair**. It needs raw OHLC/feed timestamp, timezone, interval-boundary, and contract/symbol evidence. Do not shift candles or force the trade marker to match a candle without that evidence.
