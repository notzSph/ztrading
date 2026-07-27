import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";
import { redirect } from "next/navigation";
import KeyLevelFlowClient from "./keyLevelFlow";
export default async function KeyLevelFlowPage() { if (!(await getAuthUser())) redirect("/login"); return <GenericLayout ContentComponent={() => <KeyLevelFlowClient />} />; }
