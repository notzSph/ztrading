export function getInitials(value: string | undefined) {
  const parts = (value ?? "User")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);

  return parts.map((part) => part.charAt(0).toUpperCase()).join("") || "U";
}

function hasManagedPng(profilePic: string | null | undefined) {
  return /^[a-f0-9]{32}\.png$/i.test(profilePic?.trim() ?? "");
}

export function getProfileImageUrl(
  apiBase: string,
  profilePic: string | null | undefined,
) {
  const normalizedBase = apiBase.replace(/\/+$/, "");
  if (!normalizedBase || !hasManagedPng(profilePic)) return null;
  return `${normalizedBase}/api/v1/auth/me/avatar`;
}

export function getOrganizationMemberImageUrl(
  apiBase: string,
  userId: number,
  profilePic: string | null | undefined,
) {
  const normalizedBase = apiBase.replace(/\/+$/, "");
  if (!normalizedBase || !hasManagedPng(profilePic)) return null;
  return `${normalizedBase}/api/v1/organizations/me/users/${userId}/avatar`;
}
