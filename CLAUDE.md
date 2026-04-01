# DebateArena

Live, voice-powered debate platform where users challenge friends or get matched with strangers, debate in real time, and get judged by a live audience. ELO rankings make it competitive. Think chess.com meets a podcast meets a sports arena — but for arguments.

## Tech Stack

| Layer | Tool |
|---|---|
| Frontend | Next.js |
| Database + Realtime | Supabase |
| Auth | Supabase Auth |
| Voice/Video | LiveKit (LiveKit Cloud for hosting) |
| Deployment | Vercel |
| Styling | Tailwind CSS |

## Architecture

- **LiveKit** owns all audio/video (WebRTC)
- **Supabase** owns all application state (rooms, votes, timer, ELO, realtime subscriptions)
- Audience connects as silent LiveKit participants (no mic permissions)
- Votes update live via Supabase Realtime


## Database Schema (MVP)

### users
`id, username, avatar_url, total_debates, wins, losses, created_at`

### rooms
`id, topic, type (friendly | ranked), status (waiting | live | finished), debater_a_id, debater_b_id, winner_id, round_duration_seconds, created_at`

### votes
`id, room_id, voter_id, voted_for_id, created_at`

ELO fields and debate_results table come post-MVP.

## Core Concepts

- **Two debate modes:** Friendly (no stakes) and Ranked (affects ELO)
- **Room roles:** Debater (speaks), Audience/Judge (listens + votes), Host (controls topic/timer)
- **ELO system:** Start at 1000, K-factor 32 for new users, 16 after 20+ debates
- **Debate loop:** Create room -> set topic -> invite/match -> voice debate in timed rounds -> audience votes live -> winner declared -> ELO updates (ranked only)

## MVP Scope

**In scope:**
- User auth (sign up, log in)
- Create debate room with topic (Friendly or Ranked toggle)
- Shareable room links for inviting debaters/audience
- Two debaters connect via live voice (LiveKit)
- Audience joins as listeners (no mic)
- Live vote buttons for audience with real-time vote counts
- Debate timer visible to all, host can start
- End of debate: final vote count, winner declared
- Basic user profile (username + debate history)

**Out of scope for MVP:**
- ELO/ranking system
- Video
- Mobile app
- Stranger matchmaking
- Topic categories/browse
- Debate clips/highlights
- Leaderboards, notifications
- Sports-specific features (stat overlays)

## Build Phases

1. **Foundation** — Next.js setup, Supabase tables, LiveKit voice rooms, basic auth
2. **Debate Loop** — Topic setting, timer, audience listening, live voting via Supabase Realtime
3. **Profiles + Polish** — User profiles, debate history, win/loss, shareable challenge links, UI polish
4. **First Users** — Real user testing, feedback collection
5. **Post-MVP** — ELO + ranked mode, leaderboards, matchmaking

## Code Conventions

- Use Next.js App Router
- Supabase client via `@supabase/supabase-js`
- LiveKit client via `@livekit/components-react` and `livekit-client`
- Tailwind for all styling — no CSS modules or styled-components
- Keep components small and focused
- Realtime features use Supabase Realtime subscriptions, not polling
