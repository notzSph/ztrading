"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";

import { ThemeMode, useTheme } from "@/lib/hooks/useTheme";

import styles from "./settings.module.scss";

type AuthUser = {
  username: string;
  email: string;
  profile_type: string;
  active_scope?: "personal" | "organization" | "combined";
  organization?: { name: string } | null;
  memberships?: Array<{ organization_id: number }>;
  preference_theme?: ThemeMode;
};

type AccountRead = { id: number; name: string; organization_id?: number | null };

async function responseError(response: Response, fallback: string) {
  const data = await response.json().catch(() => null) as { detail?: string; message?: string } | null;
  return data?.detail ?? data?.message ?? fallback;
}

export default function SettingsClient({ user }: { user: AuthUser }) {
  const { theme, setTheme } = useTheme();
  const apiBase = useMemo(() => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""), []);
  const [accounts, setAccounts] = useState<AccountRead[]>([]);
  const [accountsState, setAccountsState] = useState<"loading" | "ready" | "error">("loading");
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const preferredTheme = user.preference_theme;
    if (preferredTheme) setTheme(preferredTheme);
    let active = true;
    const loadAccounts = async () => {
      if (!apiBase) { setAccountsState("error"); return; }
      try {
        const response = await fetch(`${apiBase}/api/v1/accounts`, { credentials: "include", cache: "no-store" });
        if (response.status === 401) { window.location.href = "/login"; return; }
        if (!response.ok) throw new Error();
        const payload = await response.json() as AccountRead[];
        if (active) { setAccounts(payload); setAccountsState("ready"); }
      } catch { if (active) setAccountsState("error"); }
    };
    void loadAccounts();
    return () => { active = false; };
    // Initialize once from the server-rendered user record.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBase]);

  const saveTheme = async (nextTheme: ThemeMode) => {
    const previous = theme;
    setTheme(nextTheme);
    setPending("theme"); setError(""); setNotice("");
    try {
      const response = await fetch(`${apiBase}/api/v1/auth/me/preferences`, {
        method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: nextTheme }),
      });
      if (response.status === 401) { window.location.href = "/login"; return; }
      if (!response.ok) throw new Error(await responseError(response, "Could not save your theme."));
      setNotice("Theme preference saved.");
    } catch (reason) {
      setTheme(previous);
      setError((reason as Error).message);
    } finally { setPending(null); }
  };

  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const currentPassword = data.get("currentPassword")?.toString() ?? "";
    const newPassword = data.get("newPassword")?.toString() ?? "";
    const confirmation = data.get("confirmPassword")?.toString() ?? "";
    setError(""); setNotice("");
    if (newPassword !== confirmation) { setError("New passwords do not match."); return; }
    setPending("password");
    try {
      const response = await fetch(`${apiBase}/api/v1/auth/change-password`, {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      });
      if (response.status === 401) { window.location.href = "/login"; return; }
      if (!response.ok) throw new Error(await responseError(response, "Could not change your password."));
      form.reset();
      setNotice("Password changed successfully.");
    } catch (reason) { setError((reason as Error).message); }
    finally { setPending(null); }
  };

  const scopeLabel = user.active_scope === "combined" ? "Combined" : user.active_scope === "organization" ? user.organization?.name ?? "Business" : "Personal";
  const organizationAccounts = accounts.filter((account) => account.organization_id != null).length;

  return (
    <main className={`${styles.page} f-column w-100`}>
      <header className={`${styles.hero} flex j-between a-end`}><div className={`${styles.heroCopy} f-column`}><p className={styles.eyebrow}>Account settings</p><h1>Preferences and security</h1><p>Keep your account preferences synchronized and your sign-in credentials secure.</p></div><span className={styles.statusBadge}>{scopeLabel}</span></header>
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      {notice ? <p className={styles.success} role="status">{notice}</p> : null}

      <section className={styles.grid} aria-label="Account settings">
        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}><div><p className={styles.panelKicker}>Appearance</p><h2>Theme</h2></div><span className={styles.panelIndex}>01</span></div>
          <p className={styles.muted}>Your choice is saved to your account and applied on this device.</p>
          <div className={`${styles.settingActions} flex f-wrap`} role="group" aria-label="Interface theme">
            {(["light", "night"] as ThemeMode[]).map((mode) => <button key={mode} type="button" className={theme === mode ? styles.activeButton : styles.secondaryButton} aria-pressed={theme === mode} disabled={pending !== null} onClick={() => void saveTheme(mode)}>{mode === "light" ? "Light" : "Night"}</button>)}
          </div>
        </article>

        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}><div><p className={styles.panelKicker}>Identity</p><h2>Signed-in account</h2></div><span className={styles.panelIndex}>02</span></div>
          <dl className={styles.list}><div className={`${styles.row} flex j-between a-center`}><dt>Username</dt><dd>{user.username}</dd></div><div className={`${styles.row} flex j-between a-center`}><dt>Email</dt><dd>{user.email}</dd></div><div className={`${styles.row} flex j-between a-center`}><dt>Profile</dt><dd>{user.profile_type}</dd></div></dl>
          <Link className={`${styles.row} flex j-between a-center`} href="/profile"><span>Manage profile and sharing</span><strong>Open →</strong></Link>
        </article>

        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}><div><p className={styles.panelKicker}>Workspace</p><h2>Accounts and access</h2></div><span className={styles.panelIndex}>03</span></div>
          <dl className={styles.list}><div className={`${styles.row} flex j-between a-center`}><dt>Current scope</dt><dd>{scopeLabel}</dd></div><div className={`${styles.row} flex j-between a-center`}><dt>Business memberships</dt><dd>{user.memberships?.length ?? 0}</dd></div><div className={`${styles.row} flex j-between a-center`}><dt>Visible accounts</dt><dd>{accountsState === "ready" ? accounts.length : accountsState === "loading" ? "Loading…" : "Unavailable"}</dd></div>{accountsState === "ready" && organizationAccounts > 0 ? <div className={`${styles.row} flex j-between a-center`}><dt>Organization accounts</dt><dd>{organizationAccounts}</dd></div> : null}</dl>
          <Link className={`${styles.row} flex j-between a-center`} href="/businesses"><span>Open organization management</span><strong>Open →</strong></Link>
        </article>

        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}><div><p className={styles.panelKicker}>Security</p><h2>Change password</h2></div><span className={styles.panelIndex}>04</span></div>
          <form className={styles.form} onSubmit={changePassword} aria-busy={pending === "password"}>
            <label htmlFor="current-password">Current password</label><input id="current-password" name="currentPassword" type="password" autoComplete="current-password" required />
            <label htmlFor="new-password">New password</label><input id="new-password" name="newPassword" type="password" autoComplete="new-password" minLength={10} required />
            <label htmlFor="confirm-password">Confirm new password</label><input id="confirm-password" name="confirmPassword" type="password" autoComplete="new-password" minLength={10} required />
            <button type="submit" disabled={pending !== null}>{pending === "password" ? "Changing…" : "Change password"}</button>
          </form>
          <Link className={`${styles.row} flex j-between a-center`} href="/logout"><span>End this session</span><strong>Sign out →</strong></Link>
        </article>
      </section>
    </main>
  );
}
