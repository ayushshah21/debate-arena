"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import {
  LiveKitRoom,
  AudioTrack,
  useParticipants,
  useTracks,
  useRoomContext,
} from "@livekit/components-react";
import { Track } from "livekit-client";
import { supabase } from "@/lib/supabase";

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

interface DebateRoomProps {
  room: Room;
  userId: string;
  isDebater: boolean;
}

interface VoteCounts {
  [debaterId: string]: number;
}

function ReadyUp({
  room,
  userId,
  isDebater,
}: {
  room: Room;
  userId: string;
  isDebater: boolean;
}) {
  const isA = userId === room.debater_a_id;
  const isB = userId === room.debater_b_id;
  const myReady = isA ? room.debater_a_ready : isB ? room.debater_b_ready : false;
  const hasStarted = useRef(false);

  // When both debaters are ready, host auto-starts the debate
  useEffect(() => {
    if (
      room.debater_a_ready &&
      room.debater_b_ready &&
      room.status === "waiting" &&
      userId === room.debater_a_id &&
      !hasStarted.current
    ) {
      hasStarted.current = true;
      supabase
        .from("rooms")
        .update({ status: "live", started_at: new Date().toISOString() })
        .eq("id", room.id)
        .then();
    }
  }, [room.debater_a_ready, room.debater_b_ready, room.status, room.id, userId, room.debater_a_id]);

  function toggleReady() {
    const col = isA ? "debater_a_ready" : "debater_b_ready";
    supabase
      .from("rooms")
      .update({ [col]: !myReady })
      .eq("id", room.id)
      .then();
  }

  return (
    <div className="flex flex-col items-center gap-3 w-full max-w-sm">
      <div className="flex gap-4 w-full">
        <div className={`flex-1 text-center py-3 rounded-lg border ${
          room.debater_a_ready
            ? "border-green-500 bg-green-500/10 text-green-400"
            : "border-gray-700 bg-gray-900 text-gray-500"
        }`}>
          <span className="text-xs block mb-1">Debater A</span>
          <span className="font-semibold">{room.debater_a_ready ? "Ready" : "Not Ready"}</span>
        </div>
        <div className={`flex-1 text-center py-3 rounded-lg border ${
          room.debater_b_ready
            ? "border-green-500 bg-green-500/10 text-green-400"
            : "border-gray-700 bg-gray-900 text-gray-500"
        }`}>
          <span className="text-xs block mb-1">Debater B</span>
          <span className="font-semibold">{room.debater_b_ready ? "Ready" : "Not Ready"}</span>
        </div>
      </div>

      {isDebater && (
        <button
          onClick={toggleReady}
          className={`w-full py-3 rounded-lg font-semibold transition ${
            myReady
              ? "bg-gray-700 text-gray-300 hover:bg-gray-600"
              : "bg-green-600 text-white hover:bg-green-500"
          }`}
        >
          {myReady ? "Cancel Ready" : "Ready Up"}
        </button>
      )}

      {!isDebater && (
        <p className="text-gray-500 text-sm">Waiting for both debaters to ready up...</p>
      )}
    </div>
  );
}

function Timer({
  room,
  isHost,
}: {
  room: Room;
  isHost: boolean;
}) {
  const [timeLeft, setTimeLeft] = useState(room.round_duration_seconds);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hasFinalized = useRef(false);

  const isLive = room.status === "live";
  const isFinished = room.status === "finished";

  useEffect(() => {
    if (intervalRef.current) clearInterval(intervalRef.current);

    if (isLive && room.started_at) {
      function tick() {
        const elapsed = Math.floor(
          (Date.now() - new Date(room.started_at!).getTime()) / 1000
        );
        const remaining = Math.max(0, room.round_duration_seconds - elapsed);
        setTimeLeft(remaining);

        if (remaining <= 0 && isHost && !hasFinalized.current) {
          hasFinalized.current = true;
          (async () => {
            const { error: updateError } = await supabase
              .from("rooms")
              .update({ status: "finished" })
              .eq("id", room.id);
            if (updateError) {
              console.error("Failed to set room finished:", updateError);
              return;
            }
            const { error: rpcError } = await supabase.rpc("finalize_debate", { p_room_id: room.id });
            if (rpcError) {
              console.error("Failed to finalize debate:", rpcError);
            }
          })();
        }
      }
      tick();
      intervalRef.current = setInterval(tick, 1000);
    } else if (isFinished) {
      setTimeLeft(0);
    } else {
      setTimeLeft(room.round_duration_seconds);
    }

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [room.status, room.started_at, room.round_duration_seconds, room.id, isHost, isLive, isFinished]);

  const mins = Math.floor(timeLeft / 60);
  const secs = timeLeft % 60;

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="text-4xl font-mono font-bold">
        {mins}:{String(secs).padStart(2, "0")}
      </div>
      {isLive && (
        <span className="text-green-400 text-sm font-medium">LIVE</span>
      )}
      {isFinished && (
        <span className="text-red-400 text-sm font-medium">FINISHED</span>
      )}
    </div>
  );
}

function VotingPanel({
  room,
  userId,
  isDebater,
}: {
  room: Room;
  userId: string;
  isDebater: boolean;
}) {
  const [votes, setVotes] = useState<VoteCounts>({});
  const [myVote, setMyVote] = useState<string | null>(null);
  const [debaterAName, setDebaterAName] = useState("Debater A");
  const [debaterBName, setDebaterBName] = useState("Debater B");

  const fetchVotes = useCallback(async () => {
    const { data } = await supabase
      .from("votes")
      .select("voted_for_id")
      .eq("room_id", room.id);

    if (data) {
      const counts: VoteCounts = {};
      data.forEach((v) => {
        counts[v.voted_for_id] = (counts[v.voted_for_id] || 0) + 1;
      });
      setVotes(counts);
    }

    const { data: myVoteData } = await supabase
      .from("votes")
      .select("voted_for_id")
      .eq("room_id", room.id)
      .eq("voter_id", userId)
      .maybeSingle();

    if (myVoteData) setMyVote(myVoteData.voted_for_id);
  }, [room.id, userId]);

  useEffect(() => {
    fetchVotes();

    async function loadNames() {
      if (room.debater_a_id) {
        const { data } = await supabase
          .from("profiles")
          .select("username")
          .eq("id", room.debater_a_id)
          .single();
        if (data) setDebaterAName(data.username);
      }
      if (room.debater_b_id) {
        const { data } = await supabase
          .from("profiles")
          .select("username")
          .eq("id", room.debater_b_id)
          .single();
        if (data) setDebaterBName(data.username);
      }
    }
    loadNames();
  }, [fetchVotes, room.debater_a_id, room.debater_b_id]);

  useEffect(() => {
    const channel = supabase
      .channel(`votes-${room.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "votes", filter: `room_id=eq.${room.id}` },
        () => {
          fetchVotes();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [room.id, fetchVotes]);

  const isLive = room.status === "live";

  async function vote(debaterId: string) {
    if (isDebater || !isLive) return;

    if (myVote) {
      await supabase
        .from("votes")
        .update({ voted_for_id: debaterId })
        .eq("room_id", room.id)
        .eq("voter_id", userId);
    } else {
      await supabase.from("votes").insert({
        room_id: room.id,
        voter_id: userId,
        voted_for_id: debaterId,
      });
    }
    setMyVote(debaterId);
  }

  const votesA = (room.debater_a_id && votes[room.debater_a_id]) || 0;
  const votesB = (room.debater_b_id && votes[room.debater_b_id]) || 0;
  const totalVotes = votesA + votesB;
  const pctA = totalVotes > 0 ? Math.round((votesA / totalVotes) * 100) : 50;
  const pctB = totalVotes > 0 ? Math.round((votesB / totalVotes) * 100) : 50;

  const isFinished = room.status === "finished";

  // Use DB winner_id as source of truth; fall back to client-side count while RPC completes
  const winnerName = isFinished
    ? room.winner_id === room.debater_a_id
      ? debaterAName
      : room.winner_id === room.debater_b_id
      ? debaterBName
      : room.winner_id === null
      ? votesA > votesB
        ? debaterAName
        : votesB > votesA
        ? debaterBName
        : "Tie"
      : "Tie"
    : null;

  // Results screen when debate is finished
  if (isFinished) {
    const isTie = winnerName === "Tie";
    const winnerIsA = winnerName === debaterAName;

    return (
      <div className="w-full max-w-md">
        {/* Winner banner */}
        <div className={`text-center mb-6 p-8 rounded-xl border-2 ${
          isTie
            ? "bg-gray-900 border-gray-600"
            : winnerIsA
            ? "bg-gradient-to-b from-blue-500/10 to-gray-900 border-blue-500/50"
            : "bg-gradient-to-b from-red-500/10 to-gray-900 border-red-500/50"
        }`}>
          <p className="text-xs uppercase tracking-widest text-gray-400 mb-2">
            {isTie ? "Final Result" : "The Winner Is"}
          </p>
          <p className={`text-4xl font-extrabold mb-1 ${
            isTie ? "text-gray-300" : winnerIsA ? "text-blue-400" : "text-red-400"
          }`}>
            {isTie ? "It's a Tie!" : winnerName}
          </p>
          {!isTie && room.type === "ranked" && (
            <p className="text-yellow-400 text-xs font-medium mt-1">Ranked match</p>
          )}

          {/* Vote breakdown */}
          <div className="mt-6 mb-3">
            <div className="flex rounded-full overflow-hidden h-10 bg-gray-800">
              <div
                className="bg-blue-500 flex items-center justify-center text-sm font-bold transition-all duration-500"
                style={{ width: `${pctA}%` }}
              >
                {totalVotes > 0 && `${pctA}%`}
              </div>
              <div
                className="bg-red-500 flex items-center justify-center text-sm font-bold transition-all duration-500"
                style={{ width: `${pctB}%` }}
              >
                {totalVotes > 0 && `${pctB}%`}
              </div>
            </div>
          </div>

          <div className="flex justify-between text-sm mb-2">
            <span className={`font-semibold ${winnerIsA && !isTie ? "text-blue-400" : "text-gray-400"}`}>
              {debaterAName}: {votesA}
            </span>
            <span className={`font-semibold ${!winnerIsA && !isTie ? "text-red-400" : "text-gray-400"}`}>
              {debaterBName}: {votesB}
            </span>
          </div>

          <p className="text-gray-600 text-xs">
            {totalVotes} total vote{totalVotes !== 1 ? "s" : ""}
          </p>
        </div>

        <div className="flex gap-3">
          <a
            href="/create"
            className="flex-1 text-center py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-lg transition"
          >
            New Debate
          </a>
          <a
            href="/profile"
            className="flex-1 text-center py-3 bg-gray-800 hover:bg-gray-700 text-gray-300 font-semibold rounded-lg transition"
          >
            View Profile
          </a>
        </div>
      </div>
    );
  }

  const canVote = isLive && !isDebater;

  // Waiting state — show debater names but no voting
  if (!isLive && !isFinished) {
    return (
      <div className="w-full max-w-md">
        <div className="flex justify-between gap-4 mb-2">
          <div className="flex-1 py-3 rounded-lg bg-gray-800 text-center text-gray-500 font-semibold opacity-50">
            {debaterAName}
          </div>
          <div className="flex-1 py-3 rounded-lg bg-gray-800 text-center text-gray-500 font-semibold opacity-50">
            {debaterBName}
          </div>
        </div>
        <p className="text-center text-gray-500 text-sm">
          Voting opens when the debate goes live
        </p>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md">
      {/* Vote CTA for audience */}
      {canVote && !myVote && (
        <div className="text-center mb-3 py-2 px-4 bg-yellow-500/10 border border-yellow-500/30 rounded-lg animate-pulse">
          <p className="text-yellow-400 font-semibold text-sm">
            Who&apos;s winning? Cast your vote!
          </p>
        </div>
      )}
      {canVote && myVote && (
        <p className="text-center text-gray-500 text-xs mb-3">
          You voted — tap the other name to switch
        </p>
      )}

      {/* Vote bar */}
      <div className="flex rounded-full overflow-hidden h-8 mb-4 bg-gray-800">
        <div
          className="bg-blue-500 flex items-center justify-center text-xs font-bold transition-all duration-500"
          style={{ width: `${pctA}%` }}
        >
          {totalVotes > 0 && `${pctA}%`}
        </div>
        <div
          className="bg-red-500 flex items-center justify-center text-xs font-bold transition-all duration-500"
          style={{ width: `${pctB}%` }}
        >
          {totalVotes > 0 && `${pctB}%`}
        </div>
      </div>

      <div className="flex justify-between gap-4">
        <button
          onClick={() => room.debater_a_id && vote(room.debater_a_id)}
          disabled={!canVote}
          className={`flex-1 py-3 rounded-lg font-semibold transition ${
            myVote === room.debater_a_id
              ? "bg-blue-500 text-white ring-2 ring-blue-400"
              : canVote
              ? "bg-gray-800 hover:bg-blue-500/20 hover:border-blue-500 text-gray-300 border border-gray-700"
              : "bg-gray-800 text-gray-300"
          } ${!canVote ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
        >
          {debaterAName}
          <span className="block text-sm font-normal">{votesA} votes</span>
        </button>
        <button
          onClick={() => room.debater_b_id && vote(room.debater_b_id)}
          disabled={!canVote}
          className={`flex-1 py-3 rounded-lg font-semibold transition ${
            myVote === room.debater_b_id
              ? "bg-red-500 text-white ring-2 ring-red-400"
              : canVote
              ? "bg-gray-800 hover:bg-red-500/20 hover:border-red-500 text-gray-300 border border-gray-700"
              : "bg-gray-800 text-gray-300"
          } ${!canVote ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
        >
          {debaterBName}
          <span className="block text-sm font-normal">{votesB} votes</span>
        </button>
      </div>

      {isDebater && (
        <p className="text-center text-gray-500 text-xs mt-2">
          Debaters cannot vote
        </p>
      )}
      {totalVotes > 0 && (
        <p className="text-center text-gray-500 text-xs mt-1">
          {totalVotes} total vote{totalVotes !== 1 ? "s" : ""}
        </p>
      )}
    </div>
  );
}

function AudioRenderer() {
  const tracks = useTracks([Track.Source.Microphone]);
  return (
    <>
      {tracks.map((track) => (
        <AudioTrack key={track.participant.sid} trackRef={track} />
      ))}
    </>
  );
}

function AudienceCount() {
  const participants = useParticipants();
  const audienceCount = Math.max(0, participants.length - 2);
  return (
    <div className="flex items-center gap-4 bg-gray-900 border border-gray-800 rounded-lg px-4 py-2">
      <div className="flex items-center gap-1.5">
        <span className="text-green-400 text-lg">&#9679;</span>
        <span className="text-white font-semibold">{participants.length}</span>
        <span className="text-gray-400 text-sm">in room</span>
      </div>
      <div className="w-px h-4 bg-gray-700" />
      <div className="flex items-center gap-1.5">
        <span className="text-gray-400 text-sm">&#128065;</span>
        <span className="text-white font-semibold">{audienceCount}</span>
        <span className="text-gray-400 text-sm">watching</span>
      </div>
    </div>
  );
}

function ConnectionStatus() {
  const room = useRoomContext();
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    function onConnected() { setConnected(true); }
    function onDisconnected() { setConnected(false); }

    room.on("connected", onConnected);
    room.on("disconnected", onDisconnected);

    if (room.state === "connected") setConnected(true);

    return () => {
      room.off("connected", onConnected);
      room.off("disconnected", onDisconnected);
    };
  }, [room]);

  return (
    <span className={`text-xs ${connected ? "text-green-400" : "text-yellow-400"}`}>
      {connected ? "Connected" : "Connecting..."}
    </span>
  );
}

interface ChatMessage {
  id: string;
  username: string;
  content: string;
  created_at: string;
}

function ChatPanel({ roomId, userId }: { roomId: string; userId: string }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [username, setUsername] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    supabase
      .from("profiles")
      .select("username")
      .eq("id", userId)
      .single()
      .then(({ data }) => {
        if (data) setUsername(data.username);
      });
  }, [userId]);

  useEffect(() => {
    supabase
      .from("messages")
      .select("id, username, content, created_at")
      .eq("room_id", roomId)
      .order("created_at", { ascending: true })
      .limit(100)
      .then(({ data }) => {
        if (data) setMessages(data);
      });
  }, [roomId]);

  useEffect(() => {
    const channel = supabase
      .channel(`chat-${roomId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `room_id=eq.${roomId}` },
        (payload) => {
          setMessages((prev) => [...prev, payload.new as ChatMessage]);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [roomId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || !username) return;
    setInput("");
    await supabase.from("messages").insert({
      room_id: roomId,
      user_id: userId,
      username,
      content: text,
    });
  }

  return (
    <div className="w-full max-w-md flex flex-col bg-gray-900 border border-gray-800 rounded-lg overflow-hidden">
      <div className="px-3 py-2 border-b border-gray-800 text-sm font-semibold text-gray-400">
        Live Chat
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1 max-h-48 min-h-[8rem]">
        {messages.length === 0 && (
          <p className="text-gray-600 text-xs text-center py-4">No messages yet</p>
        )}
        {messages.map((m) => (
          <div key={m.id} className="text-sm">
            <span className="font-semibold text-blue-400">{m.username}</span>{" "}
            <span className="text-gray-300">{m.content}</span>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
      <form onSubmit={send} className="flex border-t border-gray-800">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Send a message..."
          maxLength={200}
          className="flex-1 bg-transparent px-3 py-2 text-sm text-white outline-none placeholder-gray-600"
        />
        <button
          type="submit"
          className="px-4 py-2 text-sm font-semibold text-blue-400 hover:text-blue-300 transition"
        >
          Send
        </button>
      </form>
    </div>
  );
}

export default function DebateRoom({ room, userId, isDebater }: DebateRoomProps) {
  const [token, setToken] = useState<string | null>(null);
  const isHost = userId === room.debater_a_id;

  useEffect(() => {
    async function getToken() {
      const res = await fetch("/api/livekit-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomName: room.id,
          participantName: userId,
          isDebater,
        }),
      });
      const data = await res.json();
      setToken(data.token);
    }
    getToken();
  }, [room.id, userId, isDebater]);

  if (!token) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-gray-400">Connecting to room...</p>
      </div>
    );
  }

  return (
    <LiveKitRoom
      serverUrl={process.env.NEXT_PUBLIC_LIVEKIT_URL}
      token={token}
      connect={true}
      audio={isDebater}
    >
      <div className="flex flex-col items-center min-h-screen px-4 py-8 gap-6">
        {/* Header */}
        <div className="text-center">
          <div className="flex items-center justify-center gap-3 mb-2">
            <span className={`text-xs px-2 py-1 rounded ${
              room.type === "ranked" ? "bg-yellow-600" : "bg-gray-700"
            }`}>
              {room.type}
            </span>
            <ConnectionStatus />
          </div>
          <h1 className="text-2xl font-bold">{room.topic}</h1>
          <p className="text-gray-500 text-sm mt-1">
            {isDebater ? "You are debating" : "You are watching"}
          </p>
        </div>

        {/* Audience count */}
        <AudienceCount />

        {/* Ready Up (waiting state only) */}
        {room.status === "waiting" && room.debater_b_id && (
          <ReadyUp room={room} userId={userId} isDebater={isDebater} />
        )}

        {/* Timer */}
        <Timer room={room} isHost={isHost} />

        {/* Audio */}
        <AudioRenderer />

        {/* Voting */}
        <VotingPanel room={room} userId={userId} isDebater={isDebater} />

        {/* Live Chat */}
        <ChatPanel roomId={room.id} userId={userId} />
      </div>
    </LiveKitRoom>
  );
}
