# LuxChat

LuxChat is a responsive, installable web messenger frontend hosted on GitHub Pages. This migration branch uses Appwrite Cloud with **TablesDB** and email/password authentication.

## Current branch

Branch: `appwrite-migration`

The production `main` branch is intentionally unchanged. This branch is not deployed to the live Pages site.

## Included foundation

- Email/password registration and sign-in
- Persistent browser session and logout
- Public profile records with usernames
- TablesDB row CRUD adapter and Realtime table-row subscription
- Initial direct-chat, group/channel, message and attachment UI
- Responsive PWA frontend

## Setup

Follow [APPWRITE_SETUP.md](./APPWRITE_SETUP.md) exactly to create the TablesDB database, four tables, columns, indexes, row security, and Storage bucket.

Appwrite endpoint: `https://fra.cloud.appwrite.io/v1`

Database ID: `luxchat`

Table IDs: `profiles`, `conversations`, `members`, `messages`

Bucket ID: `chat-files`

Use the Project ID shown in Appwrite Project Overview. Never put an API key or secret in browser code.

## Security / readiness

**This is not yet a production-ready messenger.** Appwrite List Rows requires table-level Read permission. Granting it to private tables would expose every row, so the current UI's protected list/search flows need a server-side Appwrite Function before multi-user use. Secure membership, invite acceptance, server-validated message creation, group/channel roles, and two-account integration tests are still pending.

Not included yet: end-to-end encryption, voice/video calls, push notifications, forwarding, read receipts, account recovery UX, advanced moderation/reporting, anti-abuse controls, and large-scale reliability tests.

Do not use real or sensitive conversations until the server-side authorization layer is complete and tested.
