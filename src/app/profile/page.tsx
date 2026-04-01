"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import Link from "next/link";

interface Profile {
  username: string;
  total_debates: number;
  wins: number;
  losses: number;
  debates_judged: number;
  correct_picks: number;
}

interface RoomRecord {
  id: string;
  topic: string;
  type: string;
  status: string;
  winner_id: string | null;
  finalized: boolean;
  debater_a_id: string | null;
  debater_b_id: string | null;
  created_at: string;
}

export default function ProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [debates, setDebates] = useState<RoomRecord[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push("/auth");
        return;
      }

      const { data: profileData } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();

      setUserId(user.id);
      if (profileData) setProfile(profileData);

      const { data: debateData } = await supabase
        .from("rooms")
        .select("*")
        .or(`debater_a_id.eq.${user.id},debater_b_id.eq.${user.id}`)
        .order("created_at", { ascending: false })
        .limit(20);

      if (debateData) setDebates(debateData);
      setLoading(false);
    }
    load();
  }, [router]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-gray-400">Loading...</p>
      </div>
    );
  }

  if (!profile) return null;

  return (
    <div className="flex flex-col items-center min-h-screen px-4 py-12">
      <Link href="/" className="text-gray-500 hover:text-gray-300 text-sm mb-8 transition">
        &larr; Back to home
      </Link>

      <h1 className="text-3xl font-bold mb-4">{profile.username}</h1>

      {/* Debater stats */}
      <div className="flex gap-6 text-gray-400 mb-3">
        <span>{profile.total_debates} debates</span>
        <span className="text-green-400">{profile.wins}W</span>
        <span className="text-red-400">{profile.losses}L</span>
      </div>

      {/* Judge stats */}
      {profile.debates_judged > 0 && (
        <div className="flex gap-6 text-gray-400 mb-8">
          <span>{profile.debates_judged} judged</span>
          <span className="text-yellow-400">
            {profile.correct_picks}/{profile.debates_judged} correct
            {" "}({Math.round((profile.correct_picks / profile.debates_judged) * 100)}%)
          </span>
        </div>
      )}
      {profile.debates_judged === 0 && <div className="mb-8" />}

      <div className="w-full max-w-md">
        <h2 className="text-lg font-semibold mb-4">Recent Debates</h2>
        {debates.length === 0 ? (
          <p className="text-gray-500">No debates yet</p>
        ) : (
          <div className="flex flex-col gap-2">
            {debates.map((d) => (
              <Link
                key={d.id}
                href={`/room/${d.id}`}
                className="bg-gray-900 border border-gray-800 rounded-lg px-4 py-3 hover:border-gray-600 transition"
              >
                <div className="flex justify-between items-center">
                  <span className="font-medium">{d.topic}</span>
                  <div className="flex items-center gap-2">
                    {d.status === "finished" && d.finalized && (
                      <span className={`text-xs px-2 py-1 rounded font-bold ${
                        d.winner_id === userId
                          ? "bg-green-600 text-white"
                          : d.winner_id === null
                          ? "bg-gray-600 text-gray-200"
                          : "bg-red-600 text-white"
                      }`}>
                        {d.winner_id === userId
                          ? "W"
                          : d.winner_id === null
                          ? "Tie"
                          : "L"}
                      </span>
                    )}
                    <span className={`text-xs px-2 py-1 rounded ${
                      d.status === "finished"
                        ? "bg-gray-700"
                        : d.status === "live"
                        ? "bg-green-600"
                        : "bg-yellow-600"
                    }`}>
                      {d.status}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
