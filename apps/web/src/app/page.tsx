import { getAuthUser } from "@/lib/utils/auth.utils";
import { redirect } from "next/navigation";

export default async function Home() {
  await getAuthUser();
  redirect("/dashboard");
}
