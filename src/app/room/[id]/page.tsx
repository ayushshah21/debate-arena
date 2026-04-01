"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { ensureProfile } from "@/lib/ensure-profile";
import { User } from "@supabase/supabase-js";
import DebateRoom from "@/components/DebateRoom";

interface Room {
  id: string;
  topic: string;
  type: string;
  status: string;
  debater_a_id: string | null;
  debater_b_id: string | null;
  winner_id: string | null;
  finalized: boolean;
  debater_a_ready: boolean;
  debater_b_ready: boolean;
  round_duration_seconds: number;
  started_at: string | null;
}

export default function RoomPage() {
  const params = useParams();
  const roomId = params.id as string;
  const [room, setRoom] = useState<Room | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);

  const fetchRoom = useCallback(async () => {
    const { data } = await supabase
      .from("rooms")
      .select("*")
      .eq("id", roomId)
      .single();
    if (data) setRoom(data);
  }, [roomId]);

  useEffect(() => {
    Promise.all([
      supabase.auth.getUser().then(({ data }) => setUser(data.user)),
      fetchRoom(),
    ]).then(() => setLoading(false));
  }, [fetchRoom]);

  useEffect(() => {
    const channel = supabase
      .channel(`room-${roomId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "rooms", filter: `id=eq.${roomId}` },
        (payload) => {
          setRoom(payload.new as Room);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [roomId]);

  async function joinAsDebater() {
    if (!user || !room) return;
    setJoining(true);
    await ensureProfile(user.id, user.email ?? undefined);
    const { error } = await supabase
      .from("rooms")
      .update({ debater_b_id: user.id })
      .eq("id", roomId);
    if (error) {
      console.error("Error joining room:", error);
    }
    await fetchRoom();
    setJoining(false);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-gray-400">Loading...</p>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-gray-400">Room not found</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4">
        <p className="text-gray-400">Sign in to join this debate</p>
        <a
          href={`/auth?redirect=/room/${roomId}`}
          className="bg-white text-black font-semibold px-6 py-3 rounded-lg hover:bg-gray-200 transition"
        >
          Sign In
        </a>
      </div>
    );
  }

  const isDebaterA = user.id === room.debater_a_id;
  const isDebaterB = user.id === room.debater_b_id;
  const isDebater = isDebaterA || isDebaterB;
  const needsDebaterB = !room.debater_b_id;
  const canJoin = needsDebaterB && !isDebaterA;

  // Waiting for opponent
  if (needsDebaterB && isDebaterA) {
    const shareUrl = typeof window !== "undefined" ? window.location.href : "";
    return (
      <div className="flex flex-col items-center justify-center min-h-screen px-4 gap-6">
        <h2 className="text-2xl font-bold">{room.topic}</h2>
        <p className="text-gray-400">Waiting for opponent to join...</p>
        <div className="flex items-center gap-2 bg-gray-900 border border-gray-700 rounded-lg px-4 py-3 max-w-lg w-full">
          <input
            readOnly
            value={shareUrl}
            className="bg-transparent flex-1 text-sm text-gray-300 outline-none"
          />
          <button
            onClick={() => navigator.clipboard.writeText(shareUrl)}
            className="text-sm text-white bg-gray-700 px-3 py-1 rounded hover:bg-gray-600 transition"
          >
            Copy
          </button>
        </div>
        <p className="text-gray-500 text-sm">Share this link with your opponent</p>
      </div>
    );
  }

  // Join as debater B
  if (canJoin) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen px-4 gap-6">
        <h2 className="text-2xl font-bold">{room.topic}</h2>
        <p className="text-gray-400">You&apos;ve been challenged to a debate!</p>
        <div className="flex gap-4">
          <button
            onClick={joinAsDebater}
            disabled={joining}
            className="bg-white text-black font-semibold px-6 py-3 rounded-lg hover:bg-gray-200 transition disabled:opacity-50"
          >
            {joining ? "Joining..." : "Join as Debater"}
          </button>
        </div>
      </div>
    );
  }

  // Main debate view
  return (
    <DebateRoom
      room={room}
      userId={user.id}
      isDebater={isDebater}
    />
  );
}
