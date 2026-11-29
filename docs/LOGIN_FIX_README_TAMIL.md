# HAP Secure Login — Fresh sign-in required

1. Upload the files from `web/` to your hosting repository. Preserve the directory layout.
2. This version **does not restore a saved session on page refresh**. The login page remains visible until a user submits valid credentials and their `profiles` record is active and authorized.
3. The app uses the user-provided Supabase public URL and anon key in `web/config.js`. Do not put service-role keys in browser code.
4. Forgot password: configure Supabase Authentication > URL Configuration > Redirect URLs with the full URL of your deployed `index.html` page. Confirm SMTP/email delivery settings.
5. IMPORTANT: The included SQL files describe a **new-project schema**. Do not execute them against an existing production database without migration review. Your existing database may have different tables/RLS rules.
6. Test: private/incognito window > open site (must show login) > refresh (must show login) > wrong password (must stay on login) > correct active user (dashboard) > sign out (login).
7. The project has been syntax-checked, but a live Supabase login and end-to-end data tests have NOT been performed.
