-- Realtime INSERT notifications for mission events. Delivery respects the existing
-- mission_events_read_member RLS policy, so a founder only hears their own missions.
-- Clients treat a notification as a hint and fetch ordered events from the API.
alter publication supabase_realtime add table public.mission_events;
