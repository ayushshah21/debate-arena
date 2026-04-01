"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { ensureProfile } from "@/lib/ensure-profile";

export default function CreateRoom() {
  const router = useRouter();
  const [topic, setTopic] = useState("");
  const [type, setType] = useState<"friendly" | "ranked">("friendly");
  const [duration, setDuration] = useState(300);
  const [loading, setLoading] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) {
        router.push("/auth");
      } else {
        setUserId(data.user.id);
      }
    });
  }, [router]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!userId) return;
    setLoading(true);

    await ensureProfile(userId);

    const { data, error } = await supabase
      .from("rooms")
      .insert({
        topic,
        type,
        round_duration_seconds: duration,
        debater_a_id: userId,
      })
      .select()
      .single();

    if (error) {
      console.error("Error creating room:", error);
      setLoading(false);
      return;
    }

    router.push(`/room/${data.id}`);
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-screen px-4">
      <h1 className="text-3xl font-bold mb-8">Create a Debate</h1>

      <form onSubmit={handleCreate} className="w-full max-w-md flex flex-col gap-5">
        <div>
          <label className="block text-sm text-gray-400 mb-1">Topic</label>
          <input
            type="text"
            placeholder="e.g. LeBron is the GOAT"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            required
            className="w-full bg-gray-900 border border-gray-700 rounded-lg px-4 py-3 focus:outline-none focus:border-gray-500"
          />
        </div>

        <div>
          <label className="block text-sm text-gray-400 mb-1">Mode</label>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setType("friendly")}
              className={`flex-1 py-3 rounded-lg border font-medium transition ${
                type === "friendly"
                  ? "bg-white text-black border-white"
                  : "border-gray-700 hover:border-gray-500"
              }`}
            >
              Friendly
            </button>
            <button
              type="button"
              onClick={() => setType("ranked")}
              className={`flex-1 py-3 rounded-lg border font-medium transition ${
                type === "ranked"
                  ? "bg-white text-black border-white"
                  : "border-gray-700 hover:border-gray-500"
              }`}
            >
              Ranked
            </button>
          </div>
        </div>

        <div>
          <label className="block text-sm text-gray-400 mb-1">
            Round Duration: {Math.floor(duration / 60)}:{String(duration % 60).padStart(2, "0")}
          </label>
          <input
            type="range"
            min={60}
            max={600}
            step={30}
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value))}
            className="w-full"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="bg-white text-black font-semibold py-3 rounded-lg hover:bg-gray-200 transition disabled:opacity-50 mt-2"
        >
          {loading ? "Creating..." : "Create Room"}
        </button>
      </form>
    </div>
  );
}
