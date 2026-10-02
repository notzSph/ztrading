import { notFound } from "next/navigation";

import { getApiBaseUrl } from "@/lib/utils/api.utils";

import styles from "./publicProfile.module.scss";

type PublicAsset = {
  symbol?: string;
  name?: string;
  net_pnl?: number;
  netPnl?: number;
  trades?: number;
};

type PublicProfile = {
  username: string;
  profile_pic_url?: string | null;
  best_asset?: PublicAsset | string | null;
};

export default async function PublicProfilePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const response = await fetch(`${getApiBaseUrl()}/api/v1/public/profiles/${encodeURIComponent(slug)}`, {
    cache: "no-store",
  });

  if (response.status === 404) notFound();
  if (!response.ok) throw new Error(`Could not load public profile: ${response.status}`);

  const profile = await response.json() as PublicProfile;
  const publicApiBase = (process.env.NEXT_PUBLIC_API_URL ?? getApiBaseUrl()).replace(/\/+$/, "");
  const profileImageUrl = profile.profile_pic_url
    ? new URL(profile.profile_pic_url, `${publicApiBase}/`).toString()
    : null;
  const asset = typeof profile.best_asset === "string" ? { symbol: profile.best_asset } : profile.best_asset;
  const assetName = asset?.symbol ?? asset?.name;
  const netPnl = asset?.net_pnl ?? asset?.netPnl;

  return (
    <main className={styles.page}>
      <article className={styles.card}>
        <p className={styles.eyebrow}>zTrading public profile</p>
        <div className={styles.identity}>
          {profileImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className={styles.avatar} src={profileImageUrl} alt={`${profile.username} profile`} />
          ) : <span className={styles.avatarFallback}>{profile.username.slice(0, 2).toUpperCase()}</span>}
          <div><h1>{profile.username}</h1><p>Trading performance profile</p></div>
        </div>
        {assetName ? (
          <section className={styles.highlight} aria-label="Best asset">
            <span>Best asset</span><strong>{assetName}</strong>
            {typeof netPnl === "number" ? <p>{new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(netPnl)} net P&amp;L</p> : null}
            {typeof asset?.trades === "number" ? <p>{asset.trades.toLocaleString()} trades</p> : null}
          </section>
        ) : <p className={styles.muted}>This trader has chosen not to share a performance highlight.</p>}
        <footer>Shared by the account owner. Historical performance is not a forecast.</footer>
      </article>
    </main>
  );
}
