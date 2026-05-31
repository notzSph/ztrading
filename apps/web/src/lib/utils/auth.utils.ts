import { cookies } from "next/headers";
import { redirect } from "next/navigation";

const SESSION_COOKIE_NAME = "session_token";
const ME_PATH = "/api/v1/auth/me";

export async function getAuthUser() {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, "");
  if (!raw) redirect("/login");
  if (!apiBase) {
    throw new Error("NEXT_PUBLIC_API_URL is not set");
  }

  const res = await fetch(`${apiBase}${ME_PATH}`, {
    headers: {
      Cookie: `${SESSION_COOKIE_NAME}=${raw}`,
    },
    cache: "no-store",
  });

  if (res.status === 401) redirect("/login");
  if (!res.ok) throw new Error(`Auth check failed: ${res.status}`);

  return res.json();
}
