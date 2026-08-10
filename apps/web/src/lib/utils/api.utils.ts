const API_URL_ENV = "NEXT_PUBLIC_API_URL";

export function getApiBaseUrl() {
  // Server-side requests run inside the web container, where localhost is the
  // web container itself. Browser requests use the public/tunnel URL instead.
  const configuredUrl =
    typeof window === "undefined"
      ? process.env.INTERNAL_API_URL ?? process.env.NEXT_PUBLIC_API_URL
      : process.env.NEXT_PUBLIC_API_URL;
  const apiBaseUrl = (configuredUrl ?? "").replace(/\/+$/, "");

  if (!apiBaseUrl) {
    throw new Error(`${API_URL_ENV} is not set`);
  }

  return apiBaseUrl;
}

export function apiUrl(path: string) {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${getApiBaseUrl()}${normalizedPath}`;
}
