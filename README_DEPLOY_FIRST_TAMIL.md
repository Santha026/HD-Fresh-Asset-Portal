# HAP HD Fresh Asset Portal — GitHub Pages deployment

## Why it worked locally but not after deployment

The screenshot shows only `HD-Fresh-Asset-Portal / HD Wise Asset Balance Reports`, not the app login. This indicates GitHub Pages was serving a different or older entry page, but the screenshot alone cannot establish the exact root cause. Likely causes: incorrect Pages branch/folder, stale deployment, or old `index.html` left at repository root. A Supabase password problem cannot explain that screenshot, because the login UI itself did not load.

## Exact deployment steps

1. Download and extract this ZIP. Do not upload the ZIP itself.
2. In GitHub repository `HD-Fresh-Asset-Portal`, back up your existing code.
3. Upload all **root-level** files and directories from the extracted package into the **main branch root** (not under `web/`, `public/` or another folder). Replace old `index.html`.
4. Check that the repository root contains `index.html`, `app.js`, `styles.css`, `config.js`, `.nojekyll`, `assets/` and `.github/workflows/deploy-pages.yml`.
5. In GitHub Settings → Pages → Build and deployment, select **GitHub Actions** as Source. The included workflow publishes the root app on every push to `main`.
6. Open GitHub → Actions → `Deploy HAP Portal to GitHub Pages`. Wait for a green successful deployment. If red, open the failure logs.
7. Open `https://santha026.github.io/HD-Fresh-Asset-Portal/deployment-check.html`. Check each required file reports Available.
8. Open `https://santha026.github.io/HD-Fresh-Asset-Portal/` in a new incognito window. You should see the login screen.
9. If the old report page remains, check the Pages source and the published commit. GitHub Pages may take a short time to update. Hard refresh using Ctrl+Shift+R.

## Supabase

The supplied config.js uses the previous Supabase project URL and public anon key. Confirm that the project still exists and these values are correct. NEVER place a service-role key in frontend code.

This is a **static frontend**. To use Excel master imports, approvals and role management, the matching database schema/RPC functions and the `manage-users` Edge Function must exist in Supabase. The `supabase/` folder contains setup scripts for a **new test project**; do NOT run full schema scripts on an existing production database.

Supabase → Authentication → URL Configuration: set Site URL and allowed Redirect URL to `https://santha026.github.io/HD-Fresh-Asset-Portal/`.

The official Hatsun Agro logo image was not supplied. If available, place the approved original PNG at `assets/hap-original-logo.png`. A text fallback appears otherwise. No fabricated logo is shipped.

## Verification limitations

The included GitHub workflow checks JavaScript syntax and file presence. This package was not deployed to your GitHub repository and has not been end-to-end tested with your live Supabase account. Production operation depends on correct Supabase schema, permissions and deployed Edge Function.
