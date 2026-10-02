import { cookies } from "next/headers";
import Link from "next/link";

import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { apiUrl } from "@/lib/utils/api.utils";
import { getAuthUser } from "@/lib/utils/auth.utils";
import { buildAccountHref } from "@/lib/utils/instrument.utils";

import styles from "../settings/settings.module.scss";

const SESSION_COOKIE_NAME = "session_token";

type AccountRead = {
  id: number;
  name: string;
  owner_user_id?: number | null;
  assigned_user_id?: number | null;
  organization_id?: number | null;
  created_at: string;
};

async function getAccounts() {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  const res = await fetch(apiUrl("/api/v1/accounts"), {
    headers: raw ? { Cookie: `${SESSION_COOKIE_NAME}=${raw}` } : undefined,
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Accounts load failed: ${res.status}`);
  }

  return (await res.json()) as AccountRead[];
}

function AccountsContent({ accounts }: { accounts: AccountRead[] }) {
  return (
    <main className={`${styles.page} f-column`}>
      <header className={`${styles.hero} f-row j-between a-center`}>
        <div className={`${styles.heroCopy} f-column`}>
          <p className={styles.eyebrow}>Accounts</p>
          <h1>Trading accounts</h1>
          <p>Review every visible account and open its focused performance drill-down.</p>
        </div>
        <span className={styles.statusBadge}>
          {accounts.length} {accounts.length === 1 ? "account" : "accounts"}
        </span>
      </header>

      <section className={`${styles.panel} f-column`} aria-labelledby="visible-accounts-title">
        <div className={`${styles.panelHeader} f-row j-between a-center`}>
          <div>
            <p className={styles.panelKicker}>Available scope</p>
            <h2 id="visible-accounts-title">Visible accounts</h2>
          </div>
          <span className={styles.panelIndex}>01</span>
        </div>
        {accounts.length ? (
          <nav className={styles.list} aria-label="Trading account details">
            {accounts.map((account) => (
              <Link className={`${styles.row} f-row j-between a-center`} href={buildAccountHref(account.name)} key={account.id}>
                <span>{account.name}</span>
                <strong>View overview →</strong>
              </Link>
            ))}
          </nav>
        ) : (
          <p className={styles.muted}>
            No accounts yet. Import trades from the tradelog to create the first one.
          </p>
        )}
      </section>
    </main>
  );
}

export default async function AccountsPage() {
  await getAuthUser();
  const accounts = await getAccounts();

  return <GenericLayout ContentComponent={() => <AccountsContent accounts={accounts} />} />;
}
