-- Tighten function exposure flagged by the Supabase security advisor.

-- Signed-out callers never need any of these.
revoke execute on function public.can_access_baby(uuid) from public, anon;
revoke execute on function public.is_household_member(uuid) from public, anon;
revoke execute on function public.claim_invites() from public, anon;
revoke execute on function public.create_household(text, text, date) from public, anon;
revoke execute on function public.set_member_role(uuid, text) from public, anon;

-- Trigger functions aren't meant to be called as RPCs at all.
revoke execute on function public.milk_consumption_changed() from public, anon, authenticated;
revoke execute on function public.touch_updated_at() from public, anon, authenticated;

alter function public.touch_updated_at() set search_path = public;

-- RLS policies call these as the signed-in user, so authenticated keeps EXECUTE.
grant execute on function public.can_access_baby(uuid) to authenticated;
grant execute on function public.is_household_member(uuid) to authenticated;
