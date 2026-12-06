# Marafiki Muziki Platform

React + Vite event publishing, booking, ticket verification, and admin attendance management. Firebase Auth handles administrator passwords; Supabase provides the database, anonymous guest booking sessions, Realtime, and Storage.

## Configure Supabase

1. Create a Supabase project and a Firebase project with a Web app. Enable **Email/Password** in Firebase Authentication and add the deployed Vercel hostname under Firebase **Authentication → Settings → Authorized domains**.
2. In Supabase **Authentication → Sign In / Providers → Third-Party Auth**, add Firebase and enter the Firebase project ID. Firebase ID tokens must contain the `role: authenticated` custom claim before Supabase RLS, Storage, Realtime, and Edge Functions can use them.
3. Enable **Anonymous Sign-Ins** in Supabase Authentication for public guest bookings.
4. Apply the migrations:

```powershell
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push
```

5. Copy `.env.example` to `.env` and set the two Supabase values plus `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, and `VITE_FIREBASE_APP_ID` from the Firebase Web app settings.
6. Create or keep the administrator account in **Firebase Authentication**. Give its UID the `authenticated` custom claim. The helper uses the service account path already used by the migration utility:

```powershell
$env:FIREBASE_SERVICE_ACCOUNT_PATH = 'C:\secure\firebase-service-account.json'
npm --prefix migration run set-firebase-auth-claim -- <firebase-user-uid>
```

7. Add the Firebase UID to Supabase's administrator allowlist using the SQL Editor (use the Firebase Authentication UID):

```sql
insert into public.firebase_admins(firebase_uid, email)
values ('<firebase-user-uid>', lower('<admin-email>'))
on conflict (firebase_uid) do update set email = excluded.email;
```

8. Add all four `VITE_FIREBASE_*` values and both `VITE_SUPABASE_*` values to Vercel's environment variables, then redeploy. Set `FIREBASE_PROJECT_ID` as a Supabase Edge Function secret if the artwork function is deployed.

9. Install and run the frontend:

```powershell
npm install
npm run dev
```

The schema, RLS policies, booking and check-in functions, Storage buckets, and artwork budget functions are in `supabase/migrations/`. The browser uses Firebase for admin sign-in and a separate Supabase Auth client only for anonymous guest bookings. Booking inventory is allocated in one database transaction, so concurrent requests cannot oversell an event.

## Migrate Firebase data

The Firebase source is read-only during migration. Keep the source project available until the generated report confirms the destination counts and links. Do not migrate while bookings are being written; pause booking writes, migrate, verify, then switch the deployed frontend environment to Supabase.

Install the isolated migration tool:

```powershell
npm --prefix migration install
```

Set these environment values in the migration shell. Keep the service account JSON outside the repository and never put the Supabase service role key in a `VITE_` variable:

```powershell
$env:FIREBASE_SERVICE_ACCOUNT_PATH = 'C:\secure\firebase-service-account.json'
$env:FIREBASE_STORAGE_BUCKET = '<firebase-project>.firebasestorage.app'
$env:SUPABASE_URL = 'https://<project-ref>.supabase.co'
$env:SUPABASE_SERVICE_ROLE_KEY = '<server-side service role key>'
```

First run a read-only inventory:

```powershell
node migration/migrate.mjs
```

Review source totals and warnings. To import, run:

```powershell
node migration/migrate.mjs --apply
```

The importer transfers Firebase Auth accounts with email, admin roles, event documents, nested bookings and tickets, and Firebase Storage objects. It preserves legacy IDs for ticket links and records Firebase-to-Supabase identity mappings. Firebase remains the administrator password provider after migration; random temporary Supabase passwords created for imported users are not used by the admin login. Anonymous Firebase identities cannot be recreated as Supabase Auth identities, so their bookings retain the legacy owner ID and their old ticket identifiers remain lookup compatible. External poster URLs are imported to Supabase Storage when they are reachable HTTPS image links; failures are listed in the report.

The importer is idempotent by legacy IDs and defaults to dry run. It writes a mode-`600` `migration-report.json` after an apply run with source/destination row counts and verification flags. Investigate any mismatch before cutover. Firebase source data and files are never deleted by this script. Legacy Firebase rules are archived in `migration/legacy/` for reference only; the running application does not use them.

## Gemini image generation

Deploy the server-side Supabase Edge Function and set its secrets:

```powershell
npx supabase secrets set GEMINI_API_KEY=<server-only-key>
npx supabase secrets set GEMINI_IMAGE_MODEL=gemini-3-pro-image GEMINI_FALLBACK_IMAGE_MODEL=gemini-3.1-flash-image
npx supabase functions deploy generate-ticket-artwork
```

The `/admin/ai-artwork` page creates one ticket design from an event poster. The function checks the Firebase administrator allowlist, reserves usage transactionally, reads the event's uploaded poster from Supabase Storage, retries a failed primary generation with the configured fallback, and stores private PNG/PDF outputs with expiring signed links. Gemini credentials and the service role key remain server-side. Generation is disabled until an admin enables a budget.

## Database and access model

- `firebase_admins` maps Firebase UIDs to admin access. `profiles`, `events`, `event_assets`, `bookings`, `tickets`, `payments`, `email_logs`, `artwork_budgets`, and `artwork_generations` hold application data.
- RLS exposes published events and limited public ticket fields, restricts management operations to listed Firebase administrators, and keeps Supabase anonymous sessions for guest bookings.
- `create_booking` locks the event row, checks status/capacity, creates booking and ticket records, and updates reservations atomically.
- `check_in_ticket` verifies ticket and event ownership, prevents duplicate check-in, then updates both ticket and attendance state atomically.
- Event posters are public objects in `event-posters`; generated ticket files are private in `generated-tickets`; other imported assets are private in `event-assets`.

The app's routes remain `/`, `/events`, `/events/:eventId`, `/ticket/:eventId/:ticketId`, `/admin`, `/admin/dashboard`, `/admin/events`, and `/admin/ai-artwork`.
