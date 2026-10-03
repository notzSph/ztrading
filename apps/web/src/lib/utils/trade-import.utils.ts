export type TradeImportTotals = {
  quantity: string;
  gross_pnl: string;
  fees: string;
  swap: string;
  net_pnl: string;
};

export type TradeImportReconciliation = {
  parsed: number;
  eligible: number;
  duplicates_existing: number;
  duplicates_in_file: number;
  invalid: number;
  totals: TradeImportTotals;
};

export type TradeImportPreviewRow = {
  id: string;
  account: string;
  ticker: string;
  type: "Long" | "Short";
  entry_time: string;
  exit_time: string;
  quantity: string;
  fees?: string | null;
  net_pnl?: string | null;
};

export type TradeImportPreview = {
  preview_id: string;
  confirmation_token: string;
  expires_at: string;
  reconciliation: TradeImportReconciliation;
  provenance: {
    import_id: string;
    source_sha256: string;
    source_filename: string | null;
    source_timezone: string;
    parser_version: string;
    created_at: string;
    confirmed_at: string | null;
  };
  sample: TradeImportPreviewRow[];
};

function requireRecord(value: unknown, label: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} is not an object`);
  }
  return value as Record<string, unknown>;
}

function requireString(value: unknown, label: string): string {
  if (typeof value !== "string" || !value) {
    throw new Error(`${label} is missing`);
  }
  return value;
}

function requireCount(value: unknown, label: string): number {
  if (!Number.isInteger(value) || Number(value) < 0) {
    throw new Error(`${label} is not a non-negative integer`);
  }
  return Number(value);
}

export function buildTradeImportPreviewRequest(input: {
  csvData: string;
  sourceTimezone: string;
  sourceFilename: string;
  targetAccountId: number | null;
}) {
  const sourceTimezone = input.sourceTimezone.trim();
  if (!input.csvData) throw new Error("Select a CSV file first.");
  if (!sourceTimezone) throw new Error("Enter the source IANA timezone.");

  return {
    csv_data: input.csvData,
    source_timezone: sourceTimezone,
    source_filename: input.sourceFilename || null,
    std_ticker: true,
    target_account_id: input.targetAccountId,
  };
}

export function buildTradeImportConfirmRequest(preview: TradeImportPreview) {
  return {
    preview_id: preview.preview_id,
    confirmation_token: preview.confirmation_token,
  };
}

export function parseTradeImportPreview(value: unknown): TradeImportPreview {
  const root = requireRecord(value, "Import preview");
  const reconciliation = requireRecord(root.reconciliation, "Import reconciliation");
  const totals = requireRecord(reconciliation.totals, "Import totals");
  const provenance = requireRecord(root.provenance, "Import provenance");
  if (!Array.isArray(root.sample)) throw new Error("Import sample is missing");

  const parsed = requireCount(reconciliation.parsed, "Parsed count");
  const eligible = requireCount(reconciliation.eligible, "Eligible count");
  const duplicatesExisting = requireCount(
    reconciliation.duplicates_existing,
    "Existing duplicate count",
  );
  if (eligible + duplicatesExisting !== parsed) {
    throw new Error("Import reconciliation counts do not balance");
  }

  return {
    preview_id: requireString(root.preview_id, "Preview ID"),
    confirmation_token: requireString(root.confirmation_token, "Confirmation token"),
    expires_at: requireString(root.expires_at, "Preview expiry"),
    reconciliation: {
      parsed,
      eligible,
      duplicates_existing: duplicatesExisting,
      duplicates_in_file: requireCount(
        reconciliation.duplicates_in_file,
        "File duplicate count",
      ),
      invalid: requireCount(reconciliation.invalid, "Invalid count"),
      totals: {
        quantity: requireString(totals.quantity, "Quantity total"),
        gross_pnl: requireString(totals.gross_pnl, "Gross PnL total"),
        fees: requireString(totals.fees, "Fee total"),
        swap: requireString(totals.swap, "Swap total"),
        net_pnl: requireString(totals.net_pnl, "Net PnL total"),
      },
    },
    provenance: {
      import_id: requireString(provenance.import_id, "Import ID"),
      source_sha256: requireString(provenance.source_sha256, "Source hash"),
      source_filename:
        provenance.source_filename === null
          ? null
          : requireString(provenance.source_filename, "Source filename"),
      source_timezone: requireString(provenance.source_timezone, "Source timezone"),
      parser_version: requireString(provenance.parser_version, "Parser version"),
      created_at: requireString(provenance.created_at, "Created timestamp"),
      confirmed_at:
        provenance.confirmed_at === null
          ? null
          : requireString(provenance.confirmed_at, "Confirmed timestamp"),
    },
    sample: root.sample.map((item, index) => {
      const row = requireRecord(item, `Sample row ${index + 1}`);
      const type = requireString(row.type, `Sample row ${index + 1} type`);
      if (type !== "Long" && type !== "Short") {
        throw new Error(`Sample row ${index + 1} type is invalid`);
      }
      return {
        id: requireString(row.id, `Sample row ${index + 1} ID`),
        account: requireString(row.account, `Sample row ${index + 1} account`),
        ticker: requireString(row.ticker, `Sample row ${index + 1} ticker`),
        type,
        entry_time: requireString(row.entry_time, `Sample row ${index + 1} entry time`),
        exit_time: requireString(row.exit_time, `Sample row ${index + 1} exit time`),
        quantity: requireString(row.quantity, `Sample row ${index + 1} quantity`),
        fees: row.fees == null ? null : String(row.fees),
        net_pnl: row.net_pnl == null ? null : String(row.net_pnl),
      };
    }),
  };
}

export function apiErrorMessage(body: unknown, fallback: string): string {
  if (typeof body === "string" && body.trim()) return body;
  if (body && typeof body === "object") {
    const detail = (body as { detail?: unknown }).detail;
    if (typeof detail === "string" && detail) return detail;
    if (detail && typeof detail === "object") {
      const message = (detail as { message?: unknown }).message;
      if (typeof message === "string" && message) return message;
    }
  }
  return fallback;
}
