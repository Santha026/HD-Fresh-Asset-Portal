# HAP HD Fresh — Role Management / Login setup

## Important

This package extends the previously supplied rebuilt portal. Back up your existing database and web files. Do not run the new-project schema on an existing production database. The SQL `04_role_management_compatibility.sql` only adjusts the profile role check and should be reviewed before applying.

## Deployment

1. Upload the entire `web/` contents to your static website, **including `assets/dairy-coldchain-background.png`**.
2. Retain your working `web/config.js` with the Supabase project URL and **publishable/anon** key. Never put a service-role key in browser files.
3. Ensure the `public.profiles` table has `user_id` (uuid), `email`, `role`, and `active` columns. Existing users must have linked profiles.
4. Create your first Main Admin in Supabase Authentication > Users, then run `03_admin_bootstrap_example.sql` after replacing `YOUR_EMAIL` with the correct address. Only do this in a project you administer.
5. Install Supabase CLI and log in. In the project directory containing `supabase/`, run:

   `supabase functions deploy manage-users --project-ref YOUR_PROJECT_REF`

   Supabase automatically provides `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to deployed Edge Functions. Do not expose the last value to the browser.
6. If your project has a role constraint that rejects `admin`, review/run `04_role_management_compatibility.sql` (the new role UI creates `sales` and `additional_admin` only).
7. Set Authentication > URL Configuration Site URL and Redirect URLs to your deployed website for Forgot Password.
8. Sign in as Main Admin and open **User & Role Management**. Create Sales users or Additional Admin users. Additional Admin may create/manage Sales users only.

## Behavior

- Dashboard stays hidden until the user clicks Sign In, Supabase verifies credentials, and an active profile is found.
- Refresh returns to login by design; sessions are not persisted to browser storage.
- Forgot Password emails are sent by Supabase Auth and are subject to email-provider configuration and rate limits.
- User creation requires the Edge Function, a valid signed-in admin, and an active admin profile. The service-role key remains on the server.
- Deactivation blocks **future profile checks and new login**. For immediate revocation of already active sessions, implement server-side session revocation and ensure all sensitive operations enforce active-profile authorization; never rely on hiding UI menus for security.
- This code has passed a JavaScript syntax check but requires integration testing against your Supabase project before production deployment.
