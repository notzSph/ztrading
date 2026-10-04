import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";
import { redirect } from "next/navigation";

import ModelLab from "../../model-lab/modelLab";
import { extractInitialModelScope, requestedModelFamily, type ModelSearchParams } from "../../model-lab/modelRoutes";
import { isForecastFamily } from "../../model-lab/modelLabContract";

export default async function ArFamilyModelPage({ searchParams }: { searchParams: Promise<ModelSearchParams> }) {
  if (!(await getAuthUser())) redirect("/login");

  const params = await searchParams;
  const requested = requestedModelFamily(params);
  const initialFamily = requested && isForecastFamily(requested) ? requested : "arima";
  const initialScope = extractInitialModelScope(params);

  return <GenericLayout ContentComponent={() => <ModelLab key={`ar-family:${initialFamily}`} scope="ar-family" initialFamily={initialFamily} initialScope={initialScope} />} />;
}
