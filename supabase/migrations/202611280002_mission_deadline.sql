-- The deadline window is chosen at creation; the absolute deadline is set when the mission starts.
alter table public.missions
  add column deadline_minutes integer not null default 60 check (deadline_minutes between 5 and 240);
