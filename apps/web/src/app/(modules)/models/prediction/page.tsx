import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";
import { redirect } from "next/navigation";

import ModelLab from "../../model-lab/modelLab";
import { extractInitialModelScope, type ModelSearchParams } from "../../model-lab/modelRoutes";

export default async function PredictionModelPage({ searchParams }: { searchParams: Promise<ModelSearchParams> }) {
  if (!(await getAuthUser())) redirect("/login");

  const initialScope = extractInitialModelScope(await searchParams);
  return <GenericLayout ContentComponent={() => <ModelLab key="prediction" scope="prediction" initialFamily="outcome_probability" initialScope={initialScope} />} />;
}
