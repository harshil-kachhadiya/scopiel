-- Failed access-code attempts, kept in the database so the limit survives function restarts.
-- Only the edge functions (service role) touch it: RLS is on and there are no policies.
CREATE TABLE IF NOT EXISTS public.bypass_attempts (
  email   text PRIMARY KEY,
  n       integer     NOT NULL DEFAULT 0,
  until   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.bypass_attempts ENABLE ROW LEVEL SECURITY;    -- no policies
