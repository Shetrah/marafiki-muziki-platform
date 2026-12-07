# Marafiki Muziki Platform

React + Vite event booking and ticket management. Supabase provides email/password sign-in, anonymous guest sign-in, Postgres, Storage, Realtime, and Edge Functions. Firebase is no longer used by the running app.

## Configure Supabase

1. Create a Supabase project. Apply the migrations in `supabase/migrations/` in order. The latest migration moves admin access to Supabase Auth profiles and removes Firebase-only database policies and identity fields.
2. In Supabase **Authentication → Sign In / Providers**, enable **Email** and **Anonymous Sign-Ins**. Anonymous sign-in is used for guest bookings.
3. Create an administrator account in **Authentication → Users**. Promote it in the SQL Editor by replacing the email below:

   ```sql
   insert into public.profiles (id, email, full_name, role)
   select id, email, coalesce(raw_user_meta_data->>'full_name', ''), 'admin'
   from auth.users
   where lower(email) = lower('admin@example.com')
   on conflict (id) do update set role = 'admin';
   ```

4. Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Set those same values in Vercel and redeploy.
5. For password reset emails, configure Supabase SMTP and add the deployed `/admin` URL to **Authentication → URL Configuration → Redirect URLs**.

The browser only uses the public anon key. Keep the Supabase service-role key in trusted server environments and never add it to a `VITE_` variable. Row-level security protects admin data and booking reservations are allocated inside a database transaction.

## Local development

```powershell
npm install
npm run dev
```

## Transfer data from the old Firebase project

The application no longer reads Firebase. If the old database still contains bookings or event settings you need, use the isolated one-time importer in `migration/` before retiring the old project. Run its dry-run first, then apply and review the migration report:

```powershell
npm --prefix migration install
$env:FIREBASE_SERVICE_ACCOUNT_PATH = 'C:\secure\firebase-service-account.json'
$env:FIREBASE_STORAGE_BUCKET = '<old-project>.firebasestorage.app'
$env:SUPABASE_URL = 'https://<project-ref>.supabase.co'
$env:SUPABASE_SERVICE_ROLE_KEY = '<server-only service role key>'
node migration/migrate.mjs
node migration/migrate.mjs --apply
```

Keep the service account and service-role key outside the repository. The importer transfers old auth identities, events, bookings, tickets, and reachable storage objects into Supabase and gives migrated administrators the `admin` profile role. It does not carry over Firebase passwords; migrated users need a Supabase password reset. Keep the old project until the report confirms the record counts and poster links.

## Database and access model

- `profiles.role` controls administrator access; the Firebase UID allowlist has been removed.
- `events`, `event_assets`, `bookings`, `tickets`, `payments`, `email_logs`, and artwork tables store app data.
- Guests use Supabase anonymous sessions. Admins sign in through Supabase email/password.
- Event posters are public files in `event-posters` (30 MB limit); generated ticket files are private in `generated-tickets`.
- `create_booking` checks event state and capacity and creates the booking/ticket atomically. `check_in_ticket` verifies and checks in a ticket atomically.

## Event booking payments

- Admins set an event to free entry (`KES 0`) or enter a per-person price in whole Kenyan shillings. Paid reservations remain pending and hold capacity until PayHero confirms the M-Pesa request; a ticket is issued only after confirmation.
- Set a newly rotated PayHero credential as a Supabase Edge Function secret; never add it to Vite variables or commit it:

  ```sh
  npx supabase secrets set PAYHERO_BASIC_AUTH="Basic <new-payhero-basic-auth>"
  npx supabase functions deploy payhero-initiate
  npx supabase functions deploy payhero-check-payment
  npx supabase functions deploy payhero-callback
  ```

- `payhero-callback` checks PayHero's transaction-status endpoint before marking a booking paid. The callback URL is generated from the Supabase project URL.

Routes: `/`, `/events`, `/events/:eventId`, `/ticket/:eventId/:ticketId`, `/admin`, `/admin/dashboard`, and `/admin/events`.
