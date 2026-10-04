import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";
import { redirect } from "next/navigation";

import { dedicatedModelHref, requestedModelFamily, type ModelSearchParams } from "../model-lab/modelRoutes";
import ModelsClient from "./models";

export default async function ModelsPage({ searchParams }: { searchParams: Promise<ModelSearchParams> }) {
  const user = await getAuthUser();
  if (!user) redirect("/login");

  const params = await searchParams;
  if (requestedModelFamily(params)) redirect(dedicatedModelHref(params, null));

  return <GenericLayout ContentComponent={() => <ModelsClient />} />;
}
