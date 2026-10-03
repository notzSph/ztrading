import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  buildTradeJournalRequest,
  buildTradeReviewRequest,
  buildTradeCommentRequest,
  parseJournalTags,
  validateJournalScreenshot,
} from "../src/lib/utils/trade-journal.utils.ts";
import { buildJournalStats } from "../src/lib/utils/trade-journal-stats.utils.ts";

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

test("comments and screenshots enforce bounded client contracts", () => {
  assert.deepEqual(buildTradeCommentRequest("  Kept risk fixed.  "), { body: "Kept risk fixed." });
  assert.throws(() => buildTradeCommentRequest(" "), /Add a comment/);
  assert.throws(() => validateJournalScreenshot({ type: "image/svg+xml", size: 20 }), /Only PNG and JPEG/);
  assert.throws(() => validateJournalScreenshot({ type: "image/png", size: 5 * 1024 * 1024 + 1 }), /5 MB/);
  assert.doesNotThrow(() => validateJournalScreenshot({ type: "image/png", size: 1024 }));
  assert.doesNotThrow(() => validateJournalScreenshot({ type: "image/jpeg", size: 1024 }));
});

test("trade journal file picker advertises both JPEG extensions and MIME types", async () => {
  const source = await readFile(new URL("../src/app/(modules)/tradelog/tradelog.tsx", import.meta.url), "utf8");
  assert.match(source, /accept="\.png,\.jpg,\.jpeg,image\/png,image\/jpeg"/);
  assert.match(source, /JPEG uploads are stored as metadata-free PNG/);
});

test("review stats use only supplied authorized-scope trades", () => {
  const selected = { ticker: "NQ", account: "Main", market: "CME", netPnl: 20 };
  const stats = buildJournalStats([
    selected,
    { ticker: "NQ", account: "Eval", market: "CME", netPnl: -10 },
    { ticker: "ES", account: "Main", market: "CME", netPnl: 5 },
  ], selected);
  assert.deepEqual(stats[0], { dimension: "Instrument", label: "NQ", count: 2, netPnl: 10, wins: 1, winRate: 50, averagePnl: 5 });
  assert.equal(stats[1].count, 2);
  assert.equal(stats[1].netPnl, 25);
  assert.equal(stats[2].count, 3);
});
