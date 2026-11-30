# LuxChat

LuxChat is a responsive, installable web messenger. GitHub Pages serves the frontend; Supabase provides authentication, PostgreSQL, realtime messaging and private file storage.

## Features in this build
- Phone-number/password registration and persistent sign-in
- Private one-to-one conversations by phone number or public username search
- Group and channel creation with descriptions
- Public communities discoverable through search
- Private communities joined through invitation links
- Invite members by phone number during creation
- Owner/admin/member roles, member list, promote and remove actions
- Channel posting restricted to owners and admins
- Realtime text messages and private attachments (up to 25 MB)
- Message edit/delete and reply references in the database
- Profile display name, username and bio
- Private storage bucket with membership-based access policies
- Responsive web layout and PWA shell

## Supabase setup
1. Create a Supabase project.
2. Open SQL Editor and run the complete `supabase/schema.sql` file from this repository.
3. In Authentication > Providers, enable Phone authentication and configure verification/SMS according to your project settings.
4. Copy the Project URL and the public anon/publishable key from Project Settings > API.
5. Open LuxChat and enter those two public values in Backend configuration.

Never place a Supabase service-role/secret key, database password, or SMS provider secret in browser code or GitHub. The public anon/publishable key is intended for browser use; Row Level Security and narrowly scoped RPC functions protect the data.

Existing Supabase projects must run the full updated schema in SQL Editor to add the new columns, tables, functions and policies. Back up important data before applying schema changes to a production project.

## Deployment
In repository Settings > Pages, choose GitHub Actions as the source. Pushes to `main` run JavaScript syntax and manifest checks, then deploy the static frontend.

Expected URL: https://king0878artin-byte.github.io/LuxChat/

## Important limitations
This is an actively developed MVP, not yet a full Telegram/Bale replacement. It does not yet include voice/video calls, end-to-end encryption, push notifications, message forwarding, advanced moderation/reporting, account recovery flows, large-scale abuse prevention, or comprehensive automated database/RLS tests. Do not use it for sensitive conversations until a security review and real Supabase integration tests are completed.

Phone-number sign-up may require SMS provider setup and can incur provider costs. For public profile discovery, LuxChat exposes only display name, username, bio and avatar through its search RPC; phone numbers remain private to the account owner.
