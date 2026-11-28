-- Private bucket for ECHO narration MP3s. No storage.objects policies are added,
-- so only the service role can read or write; the API streams audio to members
-- after its own tenant check.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mission-audio', 'mission-audio', false, 10485760, array['audio/mpeg'])
on conflict (id) do nothing;
