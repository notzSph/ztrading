import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";

import SettingsClient from "./settingsClient";

type AuthUser = {
  username: string;
  email: string;
  profile_type: string;
  active_scope?: "personal" | "organization" | "combined";
  organization?: { name: string } | null;
  memberships?: Array<{ organization_id: number }>;
  preference_theme?: "light" | "night";
};

export default async function SettingsPage() {
  const user = (await getAuthUser()) as AuthUser;
  return <GenericLayout ContentComponent={() => <SettingsClient user={user} />} />;
}
