"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { useTheme } from "@/lib/hooks/useTheme";

import styles from "./settings.module.scss";

type AuthUser = {
  username: string;
  email: string;
  profile_type: string;
  active_scope?: "personal" | "organization" | "combined";
  organization?: { name: string } | null;
  memberships?: Array<{ organization_id: number }>;
};

type AccountRead = {
  id: number;
  name: string;
  organization_id?: number | null;
};

export default function SettingsClient({ user }: { user: AuthUser }) {
  const { theme, setTheme } = useTheme();
  const apiBase = useMemo(
    () => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""),
    [],
  );
  const [accounts, setAccounts] = useState<AccountRead[]>([]);
  const [accountsState, setAccountsState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let active = true;
    const loadAccounts = async () => {
      if (!apiBase) {
        setAccountsState("error");
        return;
      }

      try {
        const response = await fetch(`${apiBase}/api/v1/accounts`, {
          credentials: "include",
          cache: "no-store",
        });
        if (response.status === 401) {
          window.location.href = "/login";
          return;
        }
        if (!response.ok) throw new Error("Could not load accounts");
        const payload = (await response.json()) as AccountRead[];
        if (active) {
          setAccounts(payload);
          setAccountsState("ready");
        }
      } catch {
        if (active) setAccountsState("error");
      }
    };

    void loadAccounts();
    return () => {
      active = false;
    };
  }, [apiBase]);

  const scopeLabel =
    user.active_scope === "combined"
      ? "Combined"
      : user.active_scope === "organization"
        ? user.organization?.name ?? "Business"
        : "Personal";
  const organizationAccounts = accounts.filter((account) => account.organization_id != null).length;

  return (
    <main className={`${styles.page} f-column w-100`}>
      <header className={`${styles.hero} flex j-between a-end`}>
        <div className={`${styles.heroCopy} f-column`}>
          <p className={styles.eyebrow}>Account settings</p>
          <h1>Preferences and security</h1>
          <p>
            Control this browser&apos;s appearance, inspect the current server-backed workspace,
            and use the available account security flows.
          </p>
        </div>
        <span className={styles.statusBadge}>{scopeLabel}</span>
      </header>

      <section className={styles.grid} aria-label="Account settings">
        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}>
            <div><p className={styles.panelKicker}>Appearance</p><h2>Theme</h2></div>
            <span className={styles.panelIndex}>01</span>
          </div>
          <p className={styles.muted}>
            Choose the interface theme for this browser. This preference is stored locally and is
            not synchronized to your account on the server.
          </p>
          <div className={`${styles.settingActions} flex f-wrap`} role="group" aria-label="Interface theme">
            <button
              type="button"
              className={theme === "light" ? styles.activeButton : styles.secondaryButton}
              aria-pressed={theme === "light"}
              onClick={() => setTheme("light")}
            >
              Light
            </button>
            <button
              type="button"
              className={theme === "night" ? styles.activeButton : styles.secondaryButton}
              aria-pressed={theme === "night"}
              onClick={() => setTheme("night")}
            >
              Night
            </button>
          </div>
        </article>

        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}>
            <div><p className={styles.panelKicker}>Identity</p><h2>Signed-in account</h2></div>
            <span className={styles.panelIndex}>02</span>
          </div>
          <dl className={styles.list}>
            <div className={`${styles.row} flex j-between a-center`}><dt>Username</dt><dd>{user.username}</dd></div>
            <div className={`${styles.row} flex j-between a-center`}><dt>Email</dt><dd>{user.email}</dd></div>
            <div className={`${styles.row} flex j-between a-center`}><dt>Profile</dt><dd>{user.profile_type}</dd></div>
          </dl>
          <Link className={`${styles.row} flex j-between a-center`} href="/profile">
            <span>Open private profile</span><strong>View →</strong>
          </Link>
        </article>

        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}>
            <div><p className={styles.panelKicker}>Workspace</p><h2>Accounts and access</h2></div>
            <span className={styles.panelIndex}>03</span>
          </div>
          <dl className={styles.list}>
            <div className={`${styles.row} flex j-between a-center`}><dt>Current scope</dt><dd>{scopeLabel}</dd></div>
            <div className={`${styles.row} flex j-between a-center`}><dt>Business memberships</dt><dd>{user.memberships?.length ?? 0}</dd></div>
            <div className={`${styles.row} flex j-between a-center`}>
              <dt>Visible accounts</dt>
              <dd>{accountsState === "ready" ? accounts.length : accountsState === "loading" ? "Loading…" : "Unavailable"}</dd>
            </div>
            {accountsState === "ready" && organizationAccounts > 0 ? (
              <div className={`${styles.row} flex j-between a-center`}><dt>Organization accounts</dt><dd>{organizationAccounts}</dd></div>
            ) : null}
          </dl>
          <Link className={`${styles.row} flex j-between a-center`} href="/accounts">
            <span>Review visible trading accounts</span><strong>Open →</strong>
          </Link>
          <Link className={`${styles.row} flex j-between a-center`} href="/businesses">
            <span>Open organization management</span><strong>Open →</strong>
          </Link>
        </article>

        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}>
            <div><p className={styles.panelKicker}>Security</p><h2>Password and session</h2></div>
            <span className={styles.panelIndex}>04</span>
          </div>
          <p className={styles.muted}>
            The server does not currently offer an authenticated current-password change. Use the
            existing recovery flow to request a reset token, or end this browser session.
          </p>
          <Link className={`${styles.row} flex j-between a-center`} href="/reset-password">
            <span>Start password recovery</span><strong>Continue →</strong>
          </Link>
          <Link className={`${styles.row} flex j-between a-center`} href="/logout">
            <span>End this session</span><strong>Sign out →</strong>
          </Link>
        </article>
      </section>
    </main>
  );
}
