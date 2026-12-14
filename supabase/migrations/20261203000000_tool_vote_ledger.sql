-- ═══════════════════════════════════════════════════════════════
-- techwithshailu — one vote per visitor per tool (#62)
--
-- vote_tool(uuid, int) only rate-limited vote *changes*: one IP could
-- send +1 twice a day to inflate a tool, or -1 twice to drain a rival.
-- tool_votes records who has voted (an HMAC of the IP, never the raw
-- address), so +1 counts once per voter and -1 only removes that voter's
-- own vote. Repeating either is a no-op that returns the current count.
--
-- Service-role only. Idempotent. The old 2-argument function is dropped,
-- so the API can't fall back to the unguarded path.
-- ═══════════════════════════════════════════════════════════════

create table if not exists tool_votes (
  tool_id    uuid        not null references tools(id) on delete cascade,
  voter      text        not null,
  created_at timestamptz not null default now(),
  primary key (tool_id, voter)
);

alter table tool_votes enable row level security;

drop function if exists public.vote_tool(uuid, int);
drop function if exists public.vote_tool(uuid, int, text);

create function public.vote_tool(p_id uuid, p_delta int, p_voter text)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  changed   int;
  new_votes int;
begin
  if p_delta not in (-1, 1) then
    raise exception 'delta must be 1 or -1' using errcode = '22023';
  end if;
  if p_voter is null or length(p_voter) = 0 or length(p_voter) > 200 then
    raise exception 'voter is required' using errcode = '22023';
  end if;

  perform 1 from tools where id = p_id for update;
  if not found then
    raise exception 'tool not found' using errcode = 'P0002';
  end if;

  if p_delta = 1 then
    insert into tool_votes (tool_id, voter) values (p_id, p_voter)
    on conflict do nothing;
  else
    delete from tool_votes where tool_id = p_id and voter = p_voter;
  end if;
  get diagnostics changed = row_count;

  if changed > 0 then
    update tools set votes = greatest(coalesce(votes, 0) + p_delta, 0)
     where id = p_id
    returning votes into new_votes;
  else
    select coalesce(votes, 0) into new_votes from tools where id = p_id;
  end if;
  return new_votes;
end;
$$;

revoke all     on function public.vote_tool(uuid, int, text) from public, anon, authenticated;
grant  execute on function public.vote_tool(uuid, int, text) to service_role;
