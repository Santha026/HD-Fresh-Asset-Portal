-- For the existing rebuilt schema. Does not delete records.
-- Main Admin is the only role permitted to grant Additional Admin.
-- Existing admin role values are tolerated for older records.
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('main_admin','additional_admin','admin','sales'));
-- Keep direct client writes to profiles disabled. The Edge Function uses a server-only service role.
-- Do not add a public INSERT/UPDATE policy for profiles.

-- Preserve authorization for legacy admin role records.
CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(public.my_role() IN ('main_admin','additional_admin','admin'),false)
$$;
