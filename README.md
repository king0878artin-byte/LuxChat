# LuxChat

LuxChat is a responsive, installable web messenger frontend hosted on GitHub Pages. This branch migrates the browser app from Supabase to Appwrite Cloud.

## Appwrite migration branch

The current migration branch includes:
- Email/password account registration and sign-in using Appwrite Account
- Persistent browser sessions and logout
- Profile creation and public username/display-name records
- Direct conversation creation by username
- Realtime message updates using Appwrite Realtime
- Text message send, edit and delete
- Private file upload and download links
- Initial group/channel creation and public community discovery UI
- Responsive PWA frontend

## Required setup

Follow [APPWRITE_SETUP.md](./APPWRITE_SETUP.md) to create the Appwrite database, collections, indexes, document-security settings and storage bucket. Then open the app's Backend configuration and enter:
- Endpoint: `https://fra.cloud.appwrite.io/v1`
- Project ID: the exact ID shown in Appwrite Project Overview
- Database ID: `luxchat`
- Collection IDs: `profiles`, `conversations`, `members`, `messages`
- Bucket ID: `chat-files`

Never enter an Appwrite API key or secret into browser code. Do not commit credentials to GitHub.

## Important status — not production-ready

This is **not yet a complete or production-ready messenger**. The Appwrite project and schema have not been provisioned or tested from this repository. The current browser-only community flow does not yet securely update membership permissions across all group members; private invite acceptance and public group joining require an Appwrite server Function. Message/file permissions for group conversations, moderation/roles, and two-account integration tests are still outstanding. Do not use real or sensitive conversations until these are implemented and tested.

Not included yet: end-to-end encryption, voice/video calls, push notifications, message forwarding, read receipts, account recovery UX, advanced moderation/reporting, abuse prevention, and large-scale reliability tests.

## Deployment and safety

The migration branch runs JavaScript syntax checks in GitHub Actions but does not deploy to the live Pages site. The production `main` branch remains unchanged until the migration is fully configured and reviewed. After successful verification, merge the migration branch deliberately.

Expected Pages URL after a later production merge: https://king0878artin-byte.github.io/LuxChat/
