import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";
import { redirect } from "next/navigation";

import ModelLab from "./modelLab";
import { type ModelFamily } from "./modelLabContract";

const FAMILIES = new Set<ModelFamily>(["outcome_probability", "ar", "ma", "arma", "arima", "sarima", "hmm"]);

export default async function ModelLabPage({
  searchParams,
}: {
  searchParams: Promise<{ family?: string | string[]; model?: string | string[] }>;
}) {
  if (!(await getAuthUser())) redirect("/login");

  const params = await searchParams;
  const requested = typeof params.family === "string" ? params.family : typeof params.model === "string" ? params.model : "arima";
  const initialFamily: ModelFamily = FAMILIES.has(requested as ModelFamily) ? requested as ModelFamily : "arima";

  return <GenericLayout ContentComponent={() => <ModelLab initialFamily={initialFamily} />} />;
}
