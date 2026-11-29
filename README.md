# HAP HD Fresh Asset Portal

A static, Supabase-backed operations portal for HD cooler assets: deposits and
balances, CFA stock, sales requests, FIFO allocation, dispatch, Excel master
imports, role management and audit history.

Rebuilt from the `HAP_HD_Fresh_New_Deployment_Ready_Full_Code` package after a
full code review. It keeps the same Supabase contract (tables, views, RPC names)
so it can be pointed at the same project, but the front end is now modular,
tested, and able to run in a clearly-labelled demo mode without any database.

![Dashboard](docs/img/dashboard.png)

<p align="center">
  <img src="docs/img/approvals.png" width="49%" alt="Approvals with FIFO eligibility" />
  <img src="docs/img/phone.png" width="24%" alt="Phone layout" />
</p>

## What it does

| Area | Screens |
| --- | --- |
| Balances | Dashboard, HD search, complete details, capacity summary, asset tags, negative HD alerts |
| Sales | CFA stock with request calculator, my requests |
| Approvals | Pending requests with live FIFO eligibility, approve/reject, allocation history |
| Dispatch | Pending dispatch with ageing buckets, dispatch reference recording |
| Admin | Excel master uploads, user & role management, stock snapshot comparison, financial risk, approval performance, management reports, audit log |

Balances use the documented formula:

```
Available Balance = Total Deposit − Security Deposit − Existing Asset Value − Allocated Stock Value
```

FIFO approval always takes the oldest `receipt_date` from the **latest completed**
CFA stock snapshot, refuses to allocate the same tag twice, and is enforced in
Postgres so two admins cannot race each other.

## Demo mode (no Supabase needed)

If `config.js` has no project URL, or you open the site with `?demo=1`, the app
runs on sample data in memory. Nothing is sent anywhere, and the header says so.
Use the demo buttons on the login screen to explore as **Main Admin**,
**Additional Admin** or **Sales**.

This is also the quickest way to prove a GitHub Pages deployment works before the
database is connected.

## Architecture

```
index.html            single page shell (login + app)
app.js                ES-module entry: auth, hash router, shell
styles.css            responsive light/dark theme
config.js             Supabase URL + publishable/anon key (safe to publish)
js/
  supabase-backend.mjs  Postgres/RPC/Edge-Function data access
  demo-backend.mjs      same contract, in-memory sample data
  demo-data.mjs         demo records
  util.mjs              formatting, dates, money, CSV
  import.mjs            Excel header/row validation and chunking
  fifo.mjs              FIFO eligibility rules (shared by UI + demo)
  ui.mjs                panels, KPIs, searchable/sortable/exportable tables
  pages/                reports, operations and admin screens
supabase/
  01_schema.sql         tables, views, RLS, grants
  02_import_approval_dispatch.sql  staged imports, FIFO approval, dispatch
  03_admin_bootstrap.sql           promote your first Main Admin
  04_self_check.sql               deployment verification query
  functions/manage-users/         Edge Function (service role stays server-side)
tests/                  unit, contract and consistency tests
deployment-check.html   browser-side file/config check after deploy
```

No bundler and no build step: GitHub Pages serves the files as-is.

## Setup

### 1. Database

Create a Supabase project, then in **SQL Editor** run, in order:

1. `supabase/01_schema.sql`
2. `supabase/02_import_approval_dispatch.sql`
3. `supabase/03_admin_bootstrap.sql` after replacing `YOUR_EMAIL@example.com`
   with the email of a user you created under **Authentication → Users**.

Finally run `supabase/04_self_check.sql`; every row should say **OK**.

> These scripts are written for a new/test project. On an existing production
> database, take a backup and review the diff first. They are idempotent where
> possible, but `01` replaces RLS policies and revokes direct write grants.

### 2. Edge Function (only needed for User & Role Management)

```bash
supabase login
supabase link --project-ref <your-project-ref>
supabase functions deploy manage-users
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are injected
by Supabase automatically. The service-role key never appears in browser code.

### 3. Configuration

Edit `config.js`:

```js
window.HAP_CONFIG = {
  url: 'https://YOUR_PROJECT.supabase.co',
  anonKey: 'YOUR_PUBLISHABLE_OR_ANON_KEY',
  chunkSize: 500,            // rows per import request (1-500)
  maxRows: 250000,           // client-side import limit
  demo: false,               // true = always run demo data
  requireFreshLogin: false,  // true = sign out on every refresh
  logoUrl: ''                // optional: assets/your-logo.png
};
```

The anon key is public by design; row level security is what protects data.
Never put the `service_role` key in any file here.

### 4. Run locally

```bash
npm test          # 39 unit + contract tests, no dependencies
python -m http.server 8080
```

Open <http://localhost:8080>. ES modules need a server; opening `index.html`
from disk will not work.

### 5. Deploy to GitHub Pages

1. Extract `HAP_Portal_v2.1_ROOT_UPLOAD.zip` **into the repository root** so
   `index.html`, `app.js`, `js/`, `assets/` sit at the top level.
2. Delete any other Pages workflows in `.github/workflows/` (for example
   `static.yml` or `jekyll-gh-pages-1.yml`) so only `deploy-pages.yml` deploys.
3. Repo **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. The included workflow runs the tests, then publishes the site on every push
   to `main`.
5. Open `https://<user>.github.io/<repo>/deployment-check.html` to confirm the
   files, database endpoint, email-confirmation mode and `profiles` table.

In Supabase **Authentication → URL Configuration**, set **Site URL** and add
**Redirect URLs** for the deployed address (needed for password recovery), e.g.
`https://santha026.github.io/HD-Fresh-Asset-Portal/`.

## Excel masters

Each upload is validated in the browser, staged server-side in chunks of up to
500 rows, and swapped in only when finalisation succeeds.

| Master | Required columns |
| --- | --- |
| HD Master | HD Code, HD Name, Location, CFA Code, Total Deposit, Security Deposit, SDM Name, RSM Name, ZSM Name, DD Date, DD Number, DD Value, Block |
| Asset Master | HD Code, Asset Tag Number, Cooler Capacity, Asset Value |
| CFA Stock | Asset Tag Number, Cooler Capacity, Asset Value, Stock Receipt Date, CFA Code, CFA Name, CFA Location, Stock Status, Allocation Status |
| Mail Mapping | HD Code, CFA Code, CFA Name, CFA Location, Requester Email, CFA Email, SDM Name, SDM Email, RSM Name, RSM Email, ZSM Name, ZSM Email |

Accepted formats: Indian money (`1,25,000`, `₹ 1,25,000`), Excel dates,
`dd/mm/yyyy`, `dd-mm-yyyy` and `yyyy-mm-dd`. Duplicate IDs and invalid dates are
listed with row numbers and block the upload. A blank template can be downloaded
from the upload screen.

## Roles

| Role | Access |
| --- | --- |
| `main_admin` | Everything, including creating Additional Admins |
| `additional_admin` / `admin` | Everything except granting admin roles |
| `sales` | Only HDs where their email appears in Mail Mapping; can request coolers |

Sales visibility is enforced by RLS (`can_view_hd`), not just by hiding menus.
Deactivated profiles lose access immediately because every helper checks
`profiles.active`.

## Tests

```
npm test
```

- `tests/util.test.mjs` – escaping, money/date parsing (Excel serials, Indian dates)
- `tests/import.test.mjs` – header validation, dirty data, duplicates, chunk limits
- `tests/fifo.test.mjs` – availability, ordering, shortage maths
- `tests/demo-backend.test.mjs` – role isolation, balances, approve/reject/dispatch,
  import lifecycle, user-management permissions
- `tests/contract.test.mjs` – every RPC/table the UI uses exists in SQL, every menu
  route has a renderer, HTML ids match, no service-role key in browser files

During development the whole UI was also driven in headless Edge through the
DevTools Protocol: every admin page, the approve → allocate → dispatch flow, user
creation, theme switch, phone layout, the sales journey, and a real `.xlsx`
upload (valid and invalid). That browser harness is not part of the deployed
site.

## Known limits

- The SQL scripts were reviewed and contract-tested, but they were not executed
  against your live Supabase project from this environment. Run
  `04_self_check.sql` there before go-live.
- Password recovery needs SMTP configured in Supabase and correct redirect URLs.
- Row level security policies are a sensible default; review them against your
  organisation's access rules before production.
- Import limits: 500 rows per request, 250,000 rows per file, 25 MB per workbook
  in the browser. Large files also depend on Supabase quotas.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| “No portal profile is linked to this login” | Add the user to `profiles` (03 bootstrap) |
| “Your email address is not confirmed yet” | Confirm the user in Supabase → Authentication → Users, or turn **Confirm email** off while testing |
| Login screen says “Connected … email confirmation ON” | New accounts must confirm before first sign-in; this is a Supabase setting, not a code error |
| Connection line says “Supabase unreachable” | Project paused/deleted, or `config.js` URL/key is wrong |
| “Permission denied by row level security” | Check role and the Mail Mapping row for that HD |
| “The database schema is missing a table or view” | Run `01_schema.sql`, then `04_self_check.sql` |
| “A database function is missing” | Run `02_import_approval_dispatch.sql` |
| User management says the Edge Function is not deployed | `supabase functions deploy manage-users` |
| Pages shows an old page | Correct Pages source, hard refresh, check `deployment-check.html` |
| Login works locally but not after deploy | Add the deployed URL to Supabase redirect URLs |

Still stuck? [`docs/FIX_LOGIN.md`](docs/FIX_LOGIN.md) walks through the exact
checks (deployed files, project reachability, email confirmation, profile row).
