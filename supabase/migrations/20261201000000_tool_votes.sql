-- ═══════════════════════════════════════════════════════════════
-- techwithshailu — real upvotes for AI tools
--
-- The /ai-tools upvote button only changed a number in the page; nothing
-- was saved. vote_tool() adds +1 / -1 to tools.votes atomically (never
-- below 0) and returns the new count. Only the service role may call it:
-- POST /api/tools/:id/vote rate-limits callers per IP before calling it.
--
-- Idempotent.
-- ═══════════════════════════════════════════════════════════════

drop function if exists public.vote_tool(uuid, int);

create function public.vote_tool(p_id uuid, p_delta int)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  new_votes int;
begin
  if p_delta not in (-1, 1) then
    raise exception 'delta must be 1 or -1' using errcode = '22023';
  end if;

  update tools
     set votes = greatest(coalesce(votes, 0) + p_delta, 0)
   where id = p_id
  returning votes into new_votes;

  if not found then
    raise exception 'tool not found' using errcode = 'P0002';
  end if;
  return new_votes;
end;
$$;

revoke all     on function public.vote_tool(uuid, int) from public, anon, authenticated;
grant  execute on function public.vote_tool(uuid, int) to service_role;
