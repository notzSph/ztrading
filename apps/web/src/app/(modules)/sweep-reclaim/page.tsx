import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";
import { redirect } from "next/navigation";

import SweepReclaimClient from "./sweepReclaim";

export default async function SweepReclaimPage() {
  if (!(await getAuthUser())) redirect("/login");
  return <GenericLayout ContentComponent={() => <SweepReclaimClient />} />;
}
