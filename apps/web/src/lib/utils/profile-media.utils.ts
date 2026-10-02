export function getInitials(value: string | undefined) {
  const parts = (value ?? "User")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);

  return parts.map((part) => part.charAt(0).toUpperCase()).join("") || "U";
}

export function getProfileImageUrl(
  apiBase: string,
  profilePic: string | null | undefined,
) {
  const normalizedBase = apiBase.replace(/\/+$/, "");
  const filename = profilePic?.trim() ?? "";

  // The existing upload service generates UUID-style filenames. Restrict rendering
  // to its raster output shape so stored arbitrary URLs and SVG files are ignored.
  if (
    !normalizedBase
    || !/^[a-f0-9]{32}\.(?:png|jpe?g|webp|gif)$/i.test(filename)
  ) {
    return null;
  }

  return `${normalizedBase}/uploads/profile_pics/${encodeURIComponent(filename)}`;
}
