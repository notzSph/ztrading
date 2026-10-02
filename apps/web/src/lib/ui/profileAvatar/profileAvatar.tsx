"use client";

import { useMemo, useState } from "react";

import { getInitials, getProfileImageUrl } from "@/lib/utils/profile-media.utils";

import styles from "./profileAvatar.module.scss";

type ProfileAvatarProps = {
  name: string;
  profilePic?: string | null;
  imageSrc?: string | null;
  size?: "small" | "medium" | "large";
};

export default function ProfileAvatar({
  name,
  profilePic,
  imageSrc,
  size = "medium",
}: ProfileAvatarProps) {
  const apiBase = useMemo(
    () => (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, ""),
    [],
  );
  const imageUrl = imageSrc ?? getProfileImageUrl(apiBase, profilePic);
  const [brokenImageUrl, setBrokenImageUrl] = useState<string | null>(null);

  return (
    <span className={`${styles.avatar} ${styles[size]}`} aria-hidden="true">
      {imageUrl && imageUrl !== brokenImageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrl}
          alt=""
          className={styles.image}
          onError={() => setBrokenImageUrl(imageUrl)}
        />
      ) : (
        <span className={styles.fallback}>{getInitials(name)}</span>
      )}
    </span>
  );
}
