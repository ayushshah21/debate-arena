-- Users table (extends Supabase auth.users)
create table public.profiles (
  id uuid references auth.users on delete cascade primary key,
  username text unique not null,
  avatar_url text,
  total_debates integer default 0,
  wins integer default 0,
  losses integer default 0,
  debates_judged integer default 0,
  correct_picks integer default 0,
  created_at timestamp with time zone default now()
);

-- Enable RLS
alter table public.profiles enable row level security;

create policy "Public profiles are viewable by everyone"
  on public.profiles for select using (true);

create policy "Users can update own profile"
  on public.profiles for update using (auth.uid() = id);

create policy "Users can insert own profile"
  on public.profiles for insert with check (auth.uid() = id);

-- Rooms table
create table public.rooms (
  id uuid default gen_random_uuid() primary key,
  topic text not null,
  type text check (type in ('friendly', 'ranked')) default 'friendly',
  status text check (status in ('waiting', 'live', 'finished')) default 'waiting',
  debater_a_id uuid references public.profiles(id),
  debater_b_id uuid references public.profiles(id),
  winner_id uuid references public.profiles(id),
  round_duration_seconds integer default 300,
  started_at timestamp with time zone,
  finalized boolean default false,
  debater_a_ready boolean default false,
  debater_b_ready boolean default false,
  created_at timestamp with time zone default now()
);

alter table public.rooms enable row level security;

create policy "Rooms are viewable by everyone"
  on public.rooms for select using (true);

create policy "Authenticated users can create rooms"
  on public.rooms for insert with check (auth.uid() is not null);

create policy "Room participants can update room"
  on public.rooms for update using (
    auth.uid() = debater_a_id
    or auth.uid() = debater_b_id
    or (debater_b_id is null and auth.uid() is not null)
  );

-- Votes table
create table public.votes (
  id uuid default gen_random_uuid() primary key,
  room_id uuid references public.rooms(id) on delete cascade not null,
  voter_id uuid references public.profiles(id) not null,
  voted_for_id uuid references public.profiles(id) not null,
  is_correct boolean,
  created_at timestamp with time zone default now(),
  unique(room_id, voter_id)
);

alter table public.votes enable row level security;

create policy "Votes are viewable by everyone"
  on public.votes for select using (true);

create policy "Authenticated users can vote"
  on public.votes for insert with check (auth.uid() is not null);

create policy "Users can update own vote"
  on public.votes for update using (auth.uid() = voter_id);

-- Messages table (live chat)
create table public.messages (
  id uuid default gen_random_uuid() primary key,
  room_id uuid references public.rooms(id) on delete cascade not null,
  user_id uuid references public.profiles(id) not null,
  username text not null,
  content text not null,
  created_at timestamp with time zone default now()
);

alter table public.messages enable row level security;

create policy "Messages are viewable by everyone"
  on public.messages for select using (true);

create policy "Authenticated users can send messages"
  on public.messages for insert with check (auth.uid() is not null);

-- Enable realtime for votes, rooms, and messages
alter publication supabase_realtime add table public.votes;
alter publication supabase_realtime add table public.rooms;
alter publication supabase_realtime add table public.messages;

-- RPC: finalize_debate
-- Counts votes, sets winner_id, updates profile stats. Idempotent via `finalized` flag.
create or replace function public.finalize_debate(p_room_id uuid)
returns void
language plpgsql
security definer
as $$
declare
  v_room record;
  v_votes_a integer;
  v_votes_b integer;
  v_winner uuid;
begin
  -- Lock the room row to prevent concurrent finalization
  select * into v_room
    from public.rooms
    where id = p_room_id
    for update;

  if not found then
    raise exception 'Room not found';
  end if;

  -- Idempotent: skip if already finalized
  if v_room.finalized then
    return;
  end if;

  if v_room.status <> 'finished' then
    raise exception 'Room is not finished';
  end if;

  -- Count votes for each debater
  select count(*) into v_votes_a
    from public.votes
    where room_id = p_room_id and voted_for_id = v_room.debater_a_id;

  select count(*) into v_votes_b
    from public.votes
    where room_id = p_room_id and voted_for_id = v_room.debater_b_id;

  -- Determine winner (null for ties)
  if v_votes_a > v_votes_b then
    v_winner := v_room.debater_a_id;
  elsif v_votes_b > v_votes_a then
    v_winner := v_room.debater_b_id;
  else
    v_winner := null;
  end if;

  -- Mark room as finalized with winner
  update public.rooms
    set winner_id = v_winner, finalized = true
    where id = p_room_id;

  -- Increment total_debates for both debaters
  update public.profiles
    set total_debates = total_debates + 1
    where id in (v_room.debater_a_id, v_room.debater_b_id);

  -- Increment wins/losses (skip for ties)
  if v_winner is not null then
    update public.profiles
      set wins = wins + 1
      where id = v_winner;

    update public.profiles
      set losses = losses + 1
      where id = case
        when v_winner = v_room.debater_a_id then v_room.debater_b_id
        else v_room.debater_a_id
      end;

    -- Mark correct/incorrect picks on votes
    update public.votes
      set is_correct = (voted_for_id = v_winner)
      where room_id = p_room_id;

    -- Increment correct_picks for voters who picked the winner
    update public.profiles
      set correct_picks = correct_picks + 1
      where id in (
        select voter_id from public.votes
        where room_id = p_room_id and voted_for_id = v_winner
      );
  else
    -- Tie: mark all votes as incorrect (no winner to pick)
    update public.votes
      set is_correct = false
      where room_id = p_room_id;
  end if;

  -- Increment debates_judged for all voters in this room
  update public.profiles
    set debates_judged = debates_judged + 1
    where id in (
      select voter_id from public.votes where room_id = p_room_id
    );
end;
$$;
