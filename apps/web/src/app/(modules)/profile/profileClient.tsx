"use client";

import { useEffect, useMemo, useState } from "react";

import ProfileAvatar from "@/lib/ui/profileAvatar/profileAvatar";

import styles from "../settings/settings.module.scss";

type AuthUser = {
  id: number;
  username: string;
  email: string;
  profile_pic?: string | null;
  profile_type: string;
  created_at: string;
};

type PerformanceStats = {
  "Net PnL"?: number | null;
  "Total Trades"?: number | null;
};

type BestAsset = {
  symbol: string;
  netPnl: number;
  trades: number;
};

type ProfileClientProps = {
  user: AuthUser;
};

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

export default function ProfileClient({ user }: ProfileClientProps) {
  const apiBase = useMemo(
    () => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""),
    [],
  );
  const [bestAsset, setBestAsset] = useState<BestAsset | null>(null);
  const [badgeState, setBadgeState] = useState<"loading" | "ready" | "empty" | "error">(
    "loading",
  );

  useEffect(() => {
    let active = true;

    const loadBestAsset = async () => {
      if (!apiBase) {
        setBadgeState("error");
        return;
      }

      try {
        const response = await fetch(`${apiBase}/api/v1/performance`, {
          method: "POST",
          credentials: "include",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ by: "symbol", compact: true, user_id: user.id }),
        });

        if (response.status === 401) {
          window.location.href = "/login";
          return;
        }

        if (!response.ok) {
          throw new Error("Could not load performance badge");
        }

        const payload = (await response.json()) as {
          performance?: Record<string, PerformanceStats>;
        };
        const rankedAssets = Object.entries(payload.performance ?? {})
          .map(([symbol, stats]) => ({
            symbol,
            netPnl: Number(stats["Net PnL"]),
            trades: Number(stats["Total Trades"]),
          }))
          .filter(
            (asset) =>
              asset.symbol.trim().length > 0
              && Number.isFinite(asset.netPnl)
              && Number.isFinite(asset.trades)
              && asset.trades > 0,
          )
          .sort((left, right) => right.netPnl - left.netPnl);

        if (!active) return;

        if (rankedAssets.length === 0) {
          setBestAsset(null);
          setBadgeState("empty");
          return;
        }

        setBestAsset(rankedAssets[0]);
        setBadgeState("ready");
      } catch {
        if (active) {
          setBestAsset(null);
          setBadgeState("error");
        }
      }
    };

    void loadBestAsset();

    return () => {
      active = false;
    };
  }, [apiBase, user.id]);

  return (
    <main className={`${styles.page} f-column w-100`}>
      <header className={`${styles.hero} flex j-between a-end`}>
        <div className={`${styles.profileHero} flex a-center`}>
          <ProfileAvatar name={user.username} profilePic={user.profile_pic} size="large" />
          <div className={`${styles.heroCopy} f-column`}>
            <p className={styles.eyebrow}>Private personal profile</p>
            <h1>{user.username}</h1>
            <p>
              Your authenticated identity, membership record, and performance highlight. This
              profile is not published or accessible through a public share link.
            </p>
          </div>
        </div>
        <span className={styles.statusBadge}>Private</span>
      </header>

      <section className={styles.grid} aria-label="Personal profile details">
        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}>
            <div><p className={styles.panelKicker}>Identity</p><h2>Account details</h2></div>
            <span className={styles.panelIndex}>01</span>
          </div>
          <dl className={styles.list}>
            <div className={`${styles.row} flex j-between a-center`}><dt>Username</dt><dd>{user.username}</dd></div>
            <div className={`${styles.row} flex j-between a-center`}><dt>Email</dt><dd>{user.email}</dd></div>
            <div className={`${styles.row} flex j-between a-center`}><dt>Profile type</dt><dd>{user.profile_type}</dd></div>
          </dl>
          <p className={styles.muted}>
            Identity editing is unavailable because the server currently exposes this record as read-only.
          </p>
        </article>

        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}>
            <div><p className={styles.panelKicker}>Performance badge</p><h2>Best asset</h2></div>
            <span className={styles.panelIndex}>02</span>
          </div>
          {badgeState === "loading" ? (
            <p className={styles.muted} role="status">Calculating from your visible trade history…</p>
          ) : null}
          {badgeState === "ready" && bestAsset ? (
            <div className={`${styles.bestAsset} f-column`}>
              <span className={styles.assetSymbol}>{bestAsset.symbol}</span>
              <strong>{currencyFormatter.format(bestAsset.netPnl)} net P&amp;L</strong>
              <span>{bestAsset.trades.toLocaleString()} trades</span>
            </div>
          ) : null}
          {badgeState === "empty" ? (
            <p className={styles.muted}>No symbol-level trade history is available for this badge yet.</p>
          ) : null}
          {badgeState === "error" ? (
            <p className={styles.muted} role="status">The performance badge is temporarily unavailable.</p>
          ) : null}
          <p className={styles.criterion}>
            Criterion: highest cumulative net P&amp;L by canonical symbol across all of your trade
            history visible in the current authenticated workspace scope. This is not an award or forecast.
          </p>
        </article>

        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}>
            <div><p className={styles.panelKicker}>Account record</p><h2>Membership</h2></div>
            <span className={styles.panelIndex}>03</span>
          </div>
          <dl className={styles.list}>
            <div className={`${styles.row} flex j-between a-center`}><dt>User ID</dt><dd>{user.id}</dd></div>
            <div className={`${styles.row} flex j-between a-center`}><dt>Member since</dt><dd>{new Date(user.created_at).toLocaleDateString()}</dd></div>
          </dl>
          <p className={styles.muted}>Organization roles and account assignment live in Workspace access.</p>
        </article>
      </section>
    </main>
  );
}
