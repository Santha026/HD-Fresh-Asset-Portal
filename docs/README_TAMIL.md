# HAP HD Fresh Asset Portal — புதிய முழு Source Project

## முக்கியமான பாதுகாப்பு அறிவிப்பு
இது **புதிய test Supabase project**-க்கு எழுதப்பட்ட rebuild. உங்கள் தற்போதைய production database-ல் `01_new_project_schema.sql` அல்லது `02_import_and_fifo.sql` நேரடியாக இயக்க வேண்டாம். Existing schema வேறுபடலாம். பழைய data/production authentication மாற்றப்படவில்லை. Production migration-க்கு முதலில் backup மற்றும் schema comparison அவசியம்.

## Setup
1. Supabase-ல் ஒரு **புதிய test project** உருவாக்கவும்.
2. SQL Editor-ல் `supabase/01_new_project_schema.sql`, பின்னர் `supabase/02_import_and_fifo.sql` இயக்கவும்.
3. Authentication > Users-ல் test admin account உருவாக்கவும்.
4. `supabase/03_admin_bootstrap_example.sql`-ல் `YOUR_EMAIL@example.com` மாற்றி SQL இயக்கவும்.
5. `web/config.example.js`-ஐ `web/config.js` என copy செய்து Supabase Project URL + **publishable/anon** key மட்டும் இடவும். **service_role key ஒருபோதும் இட வேண்டாம்.**
6. `web/` folder-ல் உள்ள `index.html`, `styles.css`, `app.js`, `config.js` ஆகியவற்றை GitHub Pages/Netlify-க்கு upload செய்யவும். Local testing-க்கு `python -m http.server 8000` மூலம் server தொடங்கலாம்.
7. Login செய்து Admin Master Uploads-ல் HD, Asset, CFA Stock, Mail Mapping Excel files-ஐ upload செய்யவும். Upload schema உங்கள் தற்போதைய sample files headers-ஐப் பொருத்தியது.
8. Sales user-ஐ Authentication > Users-ல் உருவாக்கி `profiles`-ல் `user_id`, `email`, `role='sales'`, `active=true` இடவும். Sales HD access `mail_mapping`-ல் உள்ள requester/SDM/RSM/ZSM email match அடிப்படையில் வழங்கப்படுகிறது.

## முக்கிய Features
- Supabase Login மற்றும் `profiles.user_id` மூலம் Profile check; `main_admin`, `additional_admin`, `admin`, `sales` roles.
- Responsive navigation; ஒரு menu-க்கு ஒரு section; dark theme.
- HD Balance: Total Deposit − Security Deposit − Existing Asset Value − Allocated Stock Value.
- Dashboard, HD Search, Complete Details, Capacity Summary, Asset Tag Details, Negative HD Balance Alerts.
- Sales: CFA Stock, Request Calculator, My Requests.
- Admin: Four Excel Master Uploads, Approvals, FIFO Allocation, History, Stock Comparison, Financial Risk, MIS Reports, Audit.
- Excel exports and search; 500-row staged import; maximum 250,000 rows per file at application layer. **Large files still depend on Supabase database quotas, browser memory, and request limits.**

## Known limits / acceptance tests
- This package has passed `node --check` and HTML ID matching checks, **not a live Supabase end-to-end login test**.
- Uploaded Excel files are not bundled, to avoid distributing business data.
- No automatic email sending, user creation UI, dispatch confirmation write, live realtime subscription, or persistent request price valuation. The capacity price summary is based on maximum asset price; the request workflow records capacity and quantity, while the `hd_balances` view subtracts allocated asset value upon approval.
- Pilot SQL defines RLS policies for mail-mapped HD access; review these policies for your organization's access requirements before production.
- In the test project, confirm: admin login, sales login, wrong password, missing/inactive profile, menu permissions, all four imports, search/export, request submission, FIFO approval, insufficient-stock rejection, and negative balances.

## Troubleshooting
- `Profile missing`: ensure `profiles.user_id` equals `auth.users.id` for the same user.
- `Profile inactive`: set `active=true` for the authorized user only.
- `Permission denied`: review RLS policy and email-to-HD mapping.
- `No completed stock upload`: upload stock master before FIFO approval.
- `Cannot find ...`: ensure `index.html`, `app.js`, and `styles.css` are from the **same** ZIP; do not mix with previous versions.


## Login security + Forgot Password (updated)
- `#app` stays hidden until Supabase authentication and the active `profiles` role check succeed.
- `Forgot password?` sends a recovery email to the registered address.
- In Supabase Dashboard > Authentication > URL Configuration, set Site URL to the deployed portal URL, and add the EXACT portal URL (including trailing slash/path if applicable) under Redirect URLs.
- The email recovery link must open the same deployed site. Enter a new password of at least 12 characters, then sign in normally.
- Do not put service_role keys in browser code.
- Existing authenticated sessions may be restored after a page refresh; this is normal. Use Sign out to require a new login.
- If using GitHub Pages under a repository subpath, include that path in Supabase Redirect URLs.
