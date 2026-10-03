export type PlanAdherenceValue = "followed" | "deviated" | "not_applicable";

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
  return {
    journal_note: input.note,
    setup_tags: parseJournalTags(input.setupTags),
    mistake_tags: parseJournalTags(input.mistakeTags),
    plan_adherence: input.planAdherence || null,
  };
}

export function buildTradeReviewRequest(reviewed: boolean) {
  return { reviewed };
}
