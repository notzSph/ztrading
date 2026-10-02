import GenericLayout from "@/lib/ui/genericLayout/genericLayout";
import { getAuthUser } from "@/lib/utils/auth.utils";

import ProfileClient from "./profileClient";

type AuthUser = {
  id: number;
  username: string;
  email: string;
  profile_pic?: string | null;
  profile_type: string;
  created_at: string;
  public_profile_enabled?: boolean;
  public_profile_show_best_asset?: boolean;
  public_profile_token?: string | null;
};

export default async function ProfilePage() {
  const user = (await getAuthUser()) as AuthUser;
  return <GenericLayout ContentComponent={() => <ProfileClient user={user} />} />;
}
