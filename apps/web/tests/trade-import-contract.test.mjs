import assert from "node:assert/strict";
import test from "node:test";

import {
  apiErrorMessage,
  buildTradeImportConfirmRequest,
  buildTradeImportPreviewRequest,
  parseTradeImportPreview,
} from "../src/lib/utils/trade-import.utils.ts";

const previewPayload = {
  preview_id: "6f55e6d5-1d1a-4d7c-890c-e6fcaa606f30",
  confirmation_token: "a".repeat(43),
  expires_at: "2026-10-03T12:50:00Z",
  reconciliation: {
    parsed: 2,
    eligible: 1,
    duplicates_existing: 1,
    duplicates_in_file: 1,
    invalid: 0,
    totals: {
      quantity: "3.0",
      gross_pnl: "6.0",
      fees: "3.0",
      swap: "0.0",
      net_pnl: "3.0",
    },
  },
  provenance: {
    import_id: "6f55e6d5-1d1a-4d7c-890c-e6fcaa606f30",
    source_sha256: "b".repeat(64),
    source_filename: "trades.csv",
    source_timezone: "America/New_York",
    parser_version: "trade-csv-v1",
    created_at: "2026-10-03T12:20:00Z",
    confirmed_at: null,
  },
  sample: [
    {
      id: "ticket-1",
      account: "Tradovate",
      ticker: "MES",
      type: "Long",
      entry_time: "2026-01-29T16:32:00Z",
      exit_time: "2026-01-29T16:33:00Z",
      quantity: "2.0",
      fees: "1.0",
      net_pnl: "9.0",
    },
  ],
};

test("preview request carries explicit interpretation and destination without a confirm token", () => {
  const request = buildTradeImportPreviewRequest({
    csvData: "orderId,symbol\n1,MES",
    sourceTimezone: " America/New_York ",
    sourceFilename: "trades.csv",
    targetAccountId: 42,
  });

  assert.deepEqual(request, {
    csv_data: "orderId,symbol\n1,MES",
    source_timezone: "America/New_York",
    source_filename: "trades.csv",
    std_ticker: true,
    target_account_id: 42,
  });
  assert.equal("confirmation_token" in request, false);
});

test("confirm request contains only the immutable preview identity and one-time token", () => {
  const preview = parseTradeImportPreview(previewPayload);
  assert.deepEqual(buildTradeImportConfirmRequest(preview), {
    preview_id: previewPayload.preview_id,
    confirmation_token: previewPayload.confirmation_token,
  });
});

test("preview parser accepts balanced reconciliation and rejects contract drift", () => {
  const preview = parseTradeImportPreview(previewPayload);
  assert.equal(preview.reconciliation.eligible, 1);
  assert.equal(preview.sample[0].entry_time, "2026-01-29T16:32:00Z");

  assert.throws(
    () =>
      parseTradeImportPreview({
        ...previewPayload,
        reconciliation: { ...previewPayload.reconciliation, eligible: 2 },
      }),
    /counts do not balance/,
  );
  assert.throws(
    () => parseTradeImportPreview({ ...previewPayload, confirmation_token: undefined }),
    /Confirmation token is missing/,
  );
});

test("structured import failures surface the actionable backend message", () => {
  assert.equal(
    apiErrorMessage(
      { detail: { code: "invalid_csv", message: "Row 2 uses an ambiguous DST time" } },
      "Preview failed",
    ),
    "Row 2 uses an ambiguous DST time",
  );
  assert.equal(apiErrorMessage({}, "Preview failed"), "Preview failed");
});
