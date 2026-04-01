"use client";

import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { User } from "@supabase/supabase-js";
import Link from "next/link";

interface LiveRoom {
  id: string;
  topic: string;
  type: string;
  status: string;
  debater_a_id: string | null;
  debater_b_id: string | null;
  created_at: string;
}

interface DebaterNames {
  [roomId: string]: { a: string; b: string };
}

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [liveRooms, setLiveRooms] = useState<LiveRoom[]>([]);
  const [debaterNames, setDebaterNames] = useState<DebaterNames>({});

  const fetchLiveRooms = useCallback(async () => {
    const { data } = await supabase
      .from("rooms")
      .select("*")
      .eq("status", "live")
      .order("created_at", { ascending: false })
      .limit(10);

    if (data) {
      setLiveRooms(data);

      const profileIds = new Set<string>();
      data.forEach((r) => {
        if (r.debater_a_id) profileIds.add(r.debater_a_id);
        if (r.debater_b_id) profileIds.add(r.debater_b_id);
      });

      if (profileIds.size > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, username")
          .in("id", Array.from(profileIds));

        if (profiles) {
          const nameMap: Record<string, string> = {};
          profiles.forEach((p) => { nameMap[p.id] = p.username; });

          const names: DebaterNames = {};
          data.forEach((r) => {
            names[r.id] = {
              a: r.debater_a_id ? nameMap[r.debater_a_id] || "Unknown" : "Unknown",
              b: r.debater_b_id ? nameMap[r.debater_b_id] || "Waiting..." : "Waiting...",
            };
          });
          setDebaterNames(names);
        }
      }
    }
  }, []);

  useEffect(() => {
    Promise.all([
      supabase.auth.getUser().then(({ data }) => setUser(data.user)),
      fetchLiveRooms(),
    ]).then(() => setLoading(false));
  }, [fetchLiveRooms]);

  useEffect(() => {
    const channel = supabase
      .channel("live-rooms")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "rooms" },
        () => { fetchLiveRooms(); }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [fetchLiveRooms]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-gray-400">Loading...</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center min-h-screen px-4 py-12">
      <h1 className="text-5xl font-bold mb-2">DebateArena</h1>
      <p className="text-gray-400 mb-10 text-lg">
        Live voice debates. Real-time voting. One winner.
      </p>

      {user ? (
        <div className="flex flex-col items-center gap-4 mb-12">
          <p className="text-gray-300">
            Signed in as <span className="font-semibold">{user.email}</span>
          </p>
          <div className="flex gap-4">
            <Link
              href="/create"
              className="bg-white text-black font-semibold px-6 py-3 rounded-lg hover:bg-gray-200 transition"
            >
              Create Debate
            </Link>
            <Link
              href="/profile"
              className="border border-gray-600 px-6 py-3 rounded-lg hover:border-gray-400 transition"
            >
              My Profile
            </Link>
          </div>
          <button
            onClick={() => supabase.auth.signOut().then(() => setUser(null))}
            className="text-gray-500 hover:text-gray-300 text-sm mt-4 transition"
          >
            Sign Out
          </button>
        </div>
      ) : (
        <div className="flex gap-4 mb-12">
          <Link
            href="/auth"
            className="bg-white text-black font-semibold px-6 py-3 rounded-lg hover:bg-gray-200 transition"
          >
            Sign In
          </Link>
          <Link
            href="/auth?mode=signup"
            className="border border-gray-600 px-6 py-3 rounded-lg hover:border-gray-400 transition"
          >
            Sign Up
          </Link>
        </div>
      )}

      {/* Live Debates Section */}
      <div className="w-full max-w-2xl">
        <div className="flex items-center gap-2 mb-4">
          <span className="text-green-400 text-lg">&#9679;</span>
          <h2 className="text-xl font-bold">Live Now</h2>
          {liveRooms.length > 0 && (
            <span className="text-gray-500 text-sm">({liveRooms.length})</span>
          )}
        </div>

        {liveRooms.length === 0 ? (
          <div className="bg-gray-900 border border-gray-800 rounded-lg px-6 py-8 text-center">
            <p className="text-gray-500">No live debates right now</p>
            <p className="text-gray-600 text-sm mt-1">Create one and invite your friends!</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {liveRooms.map((r) => (
              <Link
                key={r.id}
                href={`/room/${r.id}`}
                className="bg-gray-900 border border-gray-800 rounded-lg px-5 py-4 hover:border-green-600 transition group"
              >
                <div className="flex justify-between items-start mb-2">
                  <h3 className="font-semibold text-lg group-hover:text-white transition">
                    {r.topic}
                  </h3>
                  <span className="text-xs px-2 py-1 rounded bg-green-600 text-white font-medium shrink-0 ml-3">
                    LIVE
                  </span>
                </div>
                <div className="flex items-center gap-3 text-sm text-gray-400">
                  <span className="text-blue-400">{debaterNames[r.id]?.a ?? "..."}</span>
                  <span className="text-gray-600">vs</span>
                  <span className="text-red-400">{debaterNames[r.id]?.b ?? "..."}</span>
                  <span className="ml-auto text-xs text-gray-600">
                    {r.type === "ranked" ? "Ranked" : "Friendly"}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
