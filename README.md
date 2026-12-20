# FamilyDesk

<!-- A portfolio-ready, quiet --> Family information sharing web application. Families create isolated workspaces, invite senders, organize shared notes/links/files by topic and date, and review updates at their own pace. 

## Current implementation

- React and TypeScript frontend, built with Vite.
- Supabase PostgreSQL, Auth and private file storage.
- Owner and sender roles, email-bound expiring invitations, row-level security (RLS).
- Private inbox, viewed archive, daily grouping, search, topic filters, keyword classification, short text overviews, and sender receipts.
- Installable PWA with the Web Share Target API for supported Android browsers; files are imported as local drafts until explicitly sent.
- Up to 5 attachments per send, 10 MB per attachment. Each attachment is a separate update. No paid AI API.
- Source only in GitHub; family data is stored in Supabase, not this repository.

## Run locally

Requires Node 20.19+ or Node 22+/24+.
1. Copy `.env.example` to `.env`.
2. Run `npm ci`.
3. Run `npm run dev`.
4. Add the local dev URL to the Supabase Auth redirect allowlist if testing auth locally.
5. Run `npm test` and `npm run build`.

The supplied configuration uses the project's **publishable** API key (intended for browsers). Never commit a Supabase secret/service-role key, OAuth client secret, or database password.

## Database

The SQL in `supabase/migrations/202612200001_familydesk.sql` creates the tenant model, safe RPC wrappers, RLS policies, and private bucket. It has already been applied to the original FamilyDesk Supabase project; do not reapply to an existing initialized database. For a new Supabase project, apply the migration once and replace the public client configuration.

Security checks: invitations are email-bound and single-use; sender reads only their own messages; owner views their own family inbox; members/attachments are constrained to a workspace. Database tests simulated three separate authenticated actors and rolled back test records.

## GitHub Pages (free portfolio/hobby deployment)

The prebuilt static files are in `docs/`. No paid Actions, servers, domain or store account are required.

1. Open the FamilyDesk repository's **Settings → Pages**.
2. Choose **Deploy from a branch**, select **main** and **/docs**, and save.
3. Wait until GitHub publishes the site. The expected address is `https://hima022.github.io/FamilyDesk/`. Confirm the actual URL in Pages.
4. To publish later changes: `npm ci`, copy `.env.example` to `.env`, `npm run build`, then replace the contents of `docs/` with `dist/` and retain `docs/.nojekyll`. Commit without `.env` or `node_modules`.

GitHub Pages is a portfolio/hobby hosting option, not a commercial SaaS hosting service. The app uses passwordless authentication rather than collecting passwords on the Pages site.

## Required one-time authentication setup (free options)

The database and frontend are ready, but the Supabase project's external OAuth provider and production redirect URL still need configuration. Supabase's default mail provider only delivers to approved organization addresses, so **Google sign-in is the recommended free option for Dad and invited users**. Other email delivery may need a separately configured SMTP provider. Do not turn off required email verification or make the data public.

1. Supabase Dashboard → Authentication → URL Configuration: set Site URL to the actual GitHub Pages address and add the exact same URL to Redirect URLs. Add localhost only for development.
2. In the Google Cloud Console, configure the Google Auth Platform consent screen, using only basic identity scopes (openid, email, profile). Create a **Web application** OAuth client ID. Add the deployed GitHub Pages origin if requested, and the authorized redirect URI shown by Supabase's Google provider: `https://tvvmnahwaitlddbhkvlo.supabase.co/auth/v1/callback`.
3. If the consent screen is in Testing mode, add your and your invited family members' Google accounts as test users. Follow Google's applicable verification/publishing requirements before broader release.
4. Supabase Dashboard → Authentication → Sign In / Providers → Google: enable Google, paste the client ID and secret directly into the dashboard, and save. Never paste the secret into GitHub or chat.
5. In FamilyDesk, click Continue with Google, create your first workspace (e.g. Dad's Desk), then invite Dad's exact verified email. Send him the generated private invitation link. He signs in with the same email and joins as a sender.

**Important:** The application has not been live-authenticated on two phones yet. Verify sign-in, invitations, sender/owner data isolation and share-sheet behavior before moving real information from the previous app. Existing Dad's Desk data is not imported automatically.

## Free service constraints

<!-- The Supabase Free plan and GitHub Free hosting have quotas and can change. No paid plan is configured by the application. If a service reaches its free limit, stop and review alternatives before spending anything. -->
