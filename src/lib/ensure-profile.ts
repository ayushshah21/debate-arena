import { supabase } from "./supabase";

export async function ensureProfile(userId: string, email?: string) {
  const { data } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", userId)
    .maybeSingle();

  if (!data) {
    const username = email?.split("@")[0] || `user_${userId.slice(0, 8)}`;
    await supabase.from("profiles").insert({
      id: userId,
      username,
    });
  }
}
