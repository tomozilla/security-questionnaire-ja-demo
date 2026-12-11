-- Fix: turn on RLS (no policy yet = nobody can read it through the API)
alter table public.qa_demo_customers enable row level security;
