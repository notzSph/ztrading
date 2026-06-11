const API_URL_ENV = "NEXT_PUBLIC_API_URL";

export function getApiBaseUrl() {
  const apiBaseUrl = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, "");

  if (!apiBaseUrl) {
    throw new Error(`${API_URL_ENV} is not set`);
  }

  return apiBaseUrl;
}

export function apiUrl(path: string) {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${getApiBaseUrl()}${normalizedPath}`;
}
