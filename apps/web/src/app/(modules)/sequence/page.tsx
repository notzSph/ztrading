import { redirect } from "next/navigation";

import { getAuthUser } from "@/lib/utils/auth.utils";
import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import SequenceClient from "./sequence";

export default async function SequencePage() {
  if (!(await getAuthUser())) redirect("/login");
  return <GenericLayout ContentComponent={() => <SequenceClient />} />;
}
