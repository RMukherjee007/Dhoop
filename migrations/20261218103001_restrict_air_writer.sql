-- Also revoke access if the earlier migration was already applied.
revoke all on function public.refresh_campus_air(text,jsonb) from public,anon,authenticated;
