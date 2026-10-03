export type PlanAdherenceValue = "followed" | "deviated" | "not_applicable";
export const MAX_JOURNAL_NOTE_LENGTH = 4000;
export const MAX_JOURNAL_COMMENT_LENGTH = 2000;
export const MAX_JOURNAL_TAGS = 12;
export const MAX_JOURNAL_TAG_LENGTH = 32;
export const MAX_JOURNAL_SCREENSHOT_BYTES = 5 * 1024 * 1024;
export const JOURNAL_SCREENSHOT_MIME_TYPES = ["image/png", "image/jpeg"] as const;

export function parseJournalTags(value: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const rawTag of value.split(",")) {
    const tag = rawTag.trim();
    if (!tag) continue;
    const key = tag.toLocaleLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      tags.push(tag);
    }
  }
  return tags;
}

export function buildTradeJournalRequest(input: {
  note: string;
  setupTags: string;
  mistakeTags: string;
  planAdherence: PlanAdherenceValue | "";
}) {
  const setupTags = parseJournalTags(input.setupTags);
  const mistakeTags = parseJournalTags(input.mistakeTags);
  if (input.note.length > MAX_JOURNAL_NOTE_LENGTH) throw new Error("Notes must be 4,000 characters or fewer.");
  if (setupTags.length > MAX_JOURNAL_TAGS || mistakeTags.length > MAX_JOURNAL_TAGS) throw new Error("Use no more than 12 tags per field.");
  if ([...setupTags, ...mistakeTags].some((tag) => tag.length > MAX_JOURNAL_TAG_LENGTH)) throw new Error("Tags must be 32 characters or fewer.");
  return {
    journal_note: input.note,
    setup_tags: setupTags,
    mistake_tags: mistakeTags,
    plan_adherence: input.planAdherence || null,
  };
}

export function buildTradeReviewRequest(reviewed: boolean) {
  return { reviewed };
}

export function buildTradeCommentRequest(body: string) {
  const normalized = body.trim();
  if (!normalized) throw new Error("Add a comment before saving.");
  if (normalized.length > MAX_JOURNAL_COMMENT_LENGTH) throw new Error("Comments must be 2,000 characters or fewer.");
  return { body: normalized };
}

export function validateJournalScreenshot(file: { type: string; size: number }) {
  if (!JOURNAL_SCREENSHOT_MIME_TYPES.includes(file.type as (typeof JOURNAL_SCREENSHOT_MIME_TYPES)[number])) {
    throw new Error("Only PNG and JPEG screenshots are supported.");
  }
  if (file.size > MAX_JOURNAL_SCREENSHOT_BYTES) throw new Error("Screenshots must be 5 MB or smaller.");
}
