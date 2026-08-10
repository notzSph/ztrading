import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";
import { redirect } from "next/navigation";
import Seasonality from "./seasonality";

export default async function Page() { if (!(await getAuthUser())) redirect("/login"); return <GenericLayout ContentComponent={() => <Seasonality />} />; }
