"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";

import ProfileAvatar from "@/lib/ui/profileAvatar/profileAvatar";

import styles from "../settings/settings.module.scss";

type AuthUser = {
  id: number;
  username: string;
  email: string;
  profile_pic?: string | null;
  profile_type: string;
  created_at: string;
  public_profile_enabled?: boolean;
  public_profile_show_best_asset?: boolean;
  public_profile_token?: string | null;
};

type PerformanceStats = {
  "Net PnL"?: number | null;
  "Total Trades"?: number | null;
};

type BestAsset = { symbol: string; netPnl: number; trades: number };
type PublicProfile = {
  enabled: boolean;
  show_best_asset: boolean;
  share_url?: string | null;
  slug?: string | null;
};

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

async function errorMessage(response: Response, fallback: string) {
  const payload = await response.json().catch(() => null) as { detail?: string; message?: string } | null;
  return payload?.detail ?? payload?.message ?? fallback;
}

export default function ProfileClient({ user }: { user: AuthUser }) {
  const apiBase = useMemo(
    () => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""),
    [],
  );
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [profile, setProfile] = useState(user);
  const [username, setUsername] = useState(user.username);
  const [email, setEmail] = useState(user.email);
  const [bestAsset, setBestAsset] = useState<BestAsset | null>(null);
  const [badgeState, setBadgeState] = useState<"loading" | "ready" | "empty" | "error">("loading");
  const [publicProfile, setPublicProfile] = useState<PublicProfile>({
    enabled: user.public_profile_enabled ?? false,
    show_best_asset: user.public_profile_show_best_asset ?? false,
    slug: user.public_profile_token,
  });
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const handleResponse = async (response: Response, fallback: string) => {
    if (response.status === 401) {
      window.location.href = "/login";
      throw new Error("Your session has expired.");
    }
    if (!response.ok) throw new Error(await errorMessage(response, fallback));
  };

  useEffect(() => {
    let active = true;
    const loadBestAsset = async () => {
      if (!apiBase) { setBadgeState("error"); return; }
      try {
        const response = await fetch(`${apiBase}/api/v1/performance`, {
          method: "POST",
          credentials: "include",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ by: "symbol", compact: true, user_id: user.id }),
        });
        await handleResponse(response, "Could not load performance badge");
        const payload = (await response.json()) as { performance?: Record<string, PerformanceStats> };
        const ranked = Object.entries(payload.performance ?? {}).map(([symbol, stats]) => ({
          symbol, netPnl: Number(stats["Net PnL"]), trades: Number(stats["Total Trades"]),
        })).filter((asset) => asset.symbol.trim() && Number.isFinite(asset.netPnl) && Number.isFinite(asset.trades) && asset.trades > 0)
          .sort((left, right) => right.netPnl - left.netPnl);
        if (!active) return;
        setBestAsset(ranked[0] ?? null);
        setBadgeState(ranked.length ? "ready" : "empty");
      } catch {
        if (active) setBadgeState("error");
      }
    };
    void loadBestAsset();
    return () => { active = false; };
  }, [apiBase, user.id]);

  const saveIdentity = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending("identity"); setError(""); setNotice("");
    try {
      const response = await fetch(`${apiBase}/api/v1/auth/me`, {
        method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), email: email.trim() }),
      });
      await handleResponse(response, "Could not update account details.");
      const updated = await response.json().catch(() => ({})) as Partial<AuthUser>;
      setProfile((current) => ({ ...current, ...updated, username: updated.username ?? username.trim(), email: updated.email ?? email.trim() }));
      setNotice("Account details updated.");
    } catch (reason) { setError((reason as Error).message); }
    finally { setPending(null); }
  };

  const uploadAvatar = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const file = fileInputRef.current?.files?.[0];
    if (!file) { setError("Choose an image first."); return; }
    setPending("avatar"); setError(""); setNotice("");
    try {
      const body = new FormData(); body.append("file", file);
      const response = await fetch(`${apiBase}/api/v1/auth/me/avatar`, { method: "POST", credentials: "include", body });
      await handleResponse(response, "Could not upload the avatar.");
      const updated = await response.json().catch(() => ({})) as { profile_pic?: string | null; filename?: string };
      setProfile((current) => ({ ...current, profile_pic: updated.profile_pic ?? updated.filename ?? current.profile_pic }));
      if (fileInputRef.current) fileInputRef.current.value = "";
      setNotice("Avatar updated.");
    } catch (reason) { setError((reason as Error).message); }
    finally { setPending(null); }
  };

  const deleteAvatar = async () => {
    setPending("avatar"); setError(""); setNotice("");
    try {
      const response = await fetch(`${apiBase}/api/v1/auth/me/avatar`, { method: "DELETE", credentials: "include" });
      await handleResponse(response, "Could not remove the avatar.");
      setProfile((current) => ({ ...current, profile_pic: null }));
      setNotice("Avatar removed.");
    } catch (reason) { setError((reason as Error).message); }
    finally { setPending(null); }
  };

  const savePublicProfile = async (next: PublicProfile) => {
    setPending("sharing"); setError(""); setNotice("");
    try {
      const response = await fetch(`${apiBase}/api/v1/auth/me/public-profile`, {
        method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: next.enabled, show_best_asset: next.show_best_asset }),
      });
      await handleResponse(response, "Could not update sharing settings.");
      const updated = await response.json() as PublicProfile;
      setPublicProfile(updated);
      setNotice(updated.enabled ? "Public profile sharing updated." : "Public profile disabled.");
    } catch (reason) { setError((reason as Error).message); }
    finally { setPending(null); }
  };

  const shareHref = publicProfile.share_url
    ? publicProfile.share_url
    : publicProfile.slug ? `/profiles/${encodeURIComponent(publicProfile.slug)}` : null;

  return (
    <main className={`${styles.page} f-column w-100`}>
      <header className={`${styles.hero} flex j-between a-end`}>
        <div className={`${styles.profileHero} flex a-center`}>
          <ProfileAvatar name={profile.username} profilePic={profile.profile_pic} size="large" />
          <div className={`${styles.heroCopy} f-column`}><p className={styles.eyebrow}>Personal profile</p><h1>{profile.username}</h1><p>Manage your identity, avatar, and optional public performance profile.</p></div>
        </div>
        <span className={styles.statusBadge}>{publicProfile.enabled ? "Shared" : "Private"}</span>
      </header>

      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      {notice ? <p className={styles.success} role="status">{notice}</p> : null}

      <section className={styles.grid} aria-label="Personal profile details">
        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}><div><p className={styles.panelKicker}>Identity</p><h2>Account details</h2></div><span className={styles.panelIndex}>01</span></div>
          <form className={styles.form} onSubmit={saveIdentity} aria-busy={pending === "identity"}>
            <label htmlFor="profile-username">Username</label><input id="profile-username" value={username} onChange={(event) => setUsername(event.target.value)} required />
            <label htmlFor="profile-email">Email</label><input id="profile-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
            <button type="submit" disabled={pending !== null}>{pending === "identity" ? "Saving…" : "Save details"}</button>
          </form>
        </article>

        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}><div><p className={styles.panelKicker}>Avatar</p><h2>Profile image</h2></div><span className={styles.panelIndex}>02</span></div>
          <form className={styles.form} onSubmit={uploadAvatar} aria-busy={pending === "avatar"}>
            <input ref={fileInputRef} type="file" accept="image/png" aria-label="Choose PNG profile image" />
            <div className={`${styles.settingActions} flex f-wrap`}><button type="submit" disabled={pending !== null}>Upload image</button><button type="button" className={styles.secondaryButton} onClick={deleteAvatar} disabled={pending !== null || !profile.profile_pic}>Remove</button></div>
          </form>
          <p className={styles.muted}>Choose a PNG image up to 5 MB and 4 megapixels. The server validates and strips metadata.</p>
        </article>

        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}><div><p className={styles.panelKicker}>Performance badge</p><h2>Best asset</h2></div><span className={styles.panelIndex}>03</span></div>
          {badgeState === "loading" ? <p className={styles.muted}>Calculating…</p> : null}
          {badgeState === "ready" && bestAsset ? <div className={`${styles.bestAsset} f-column`}><span className={styles.assetSymbol}>{bestAsset.symbol}</span><strong>{currencyFormatter.format(bestAsset.netPnl)} net P&amp;L</strong><span>{bestAsset.trades.toLocaleString()} trades</span></div> : null}
          {badgeState === "empty" ? <p className={styles.muted}>No symbol-level trade history is available yet.</p> : null}
          {badgeState === "error" ? <p className={styles.muted}>The performance badge is temporarily unavailable.</p> : null}
        </article>

        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}><div><p className={styles.panelKicker}>Sharing</p><h2>Public profile</h2></div><span className={styles.panelIndex}>04</span></div>
          <label className={`${styles.toggleRow} flex j-between a-center`}><span><strong>Enable public profile</strong><small>Anyone with the link can view it.</small></span><input type="checkbox" checked={publicProfile.enabled} disabled={pending !== null} onChange={(event) => void savePublicProfile({ ...publicProfile, enabled: event.target.checked })} /></label>
          <label className={`${styles.toggleRow} flex j-between a-center`}><span><strong>Show best asset</strong><small>Include the performance highlight.</small></span><input type="checkbox" checked={publicProfile.show_best_asset} disabled={pending !== null || !publicProfile.enabled} onChange={(event) => void savePublicProfile({ ...publicProfile, show_best_asset: event.target.checked })} /></label>
          {publicProfile.enabled && shareHref ? <div className={`${styles.settingActions} flex f-wrap`}><Link href={shareHref} target="_blank" rel="noreferrer">Open public profile →</Link><button type="button" className={styles.secondaryButton} onClick={() => void navigator.clipboard.writeText(new URL(shareHref, window.location.origin).toString())}>Copy link</button></div> : null}
        </article>

        <article className={`${styles.panel} f-column`}>
          <div className={`${styles.panelHeader} flex j-between a-start`}><div><p className={styles.panelKicker}>Account record</p><h2>Membership</h2></div><span className={styles.panelIndex}>05</span></div>
          <dl className={styles.list}><div className={`${styles.row} flex j-between a-center`}><dt>User ID</dt><dd>{profile.id}</dd></div><div className={`${styles.row} flex j-between a-center`}><dt>Member since</dt><dd>{new Date(profile.created_at).toLocaleDateString()}</dd></div><div className={`${styles.row} flex j-between a-center`}><dt>Profile type</dt><dd>{profile.profile_type}</dd></div></dl>
        </article>
      </section>
    </main>
  );
}
