import { getAuthUser } from "@/lib/utils/auth.utils";
import { redirect } from "next/navigation";

import { dedicatedModelHref, type ModelSearchParams } from "./modelRoutes";

export default async function ModelLabCompatibilityPage({
  searchParams,
}: {
  searchParams: Promise<ModelSearchParams>;
}) {
  if (!(await getAuthUser())) redirect("/login");
  redirect(dedicatedModelHref(await searchParams, "arima"));
}
