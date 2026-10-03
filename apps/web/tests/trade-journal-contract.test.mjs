import assert from "node:assert/strict";
import test from "node:test";

import {
  buildTradeJournalRequest,
  buildTradeReviewRequest,
  parseJournalTags,
} from "../src/lib/utils/trade-journal.utils.ts";

test("journal tags are trimmed, de-duplicated case-insensitively, and ordered", () => {
  assert.deepEqual(
    parseJournalTags(" Breakout, pullback, breakout, , Opening range "),
    ["Breakout", "pullback", "Opening range"],
  );
});

test("journal request changes only typed review fields", () => {
  const request = buildTradeJournalRequest({
    note: "Waited for confirmation.",
    setupTags: "breakout, pullback",
    mistakeTags: "late entry",
    planAdherence: "deviated",
  });

  assert.deepEqual(request, {
    journal_note: "Waited for confirmation.",
    setup_tags: ["breakout", "pullback"],
    mistake_tags: ["late entry"],
    plan_adherence: "deviated",
  });
  assert.equal("net_pnl" in request, false);
  assert.equal("account_id" in request, false);
});

test("review request is isolated from editable journal content", () => {
  assert.deepEqual(buildTradeReviewRequest(true), { reviewed: true });
});
