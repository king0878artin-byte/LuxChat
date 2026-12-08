# LuxChat — Appwrite TablesDB setup

This branch uses **Appwrite TablesDB**, which is available in the current project plan. It no longer requires DocumentsDB. The production `main` branch remains unchanged.

## 1. Create the database

In Appwrite Console → Databases → Create database:
- Choose **TablesDB**
- Name: `luxchat`
- Database ID: `luxchat`

## 2. Create these four tables

For every table:
- Use the exact Table ID below.
- Enable **Row security** in Table → Settings.
- Grant table-level **Create → Users**.
- Do NOT grant table-level Read, Update, or Delete to Users/Any on private tables. Table-level Read exposes every row in that table, not just rows the user owns.
- The app assigns row permissions when it creates rows.

### Table: profiles
Table ID: `profiles`

| Column key | Type | Required | Notes |
|---|---|---:|---|
| userId | varchar | Yes | Size 36 |
| username | varchar | Yes | Size 30 |
| displayName | varchar | Yes | Size 50 |
| bio | text | No | |
| avatarFileId | varchar | No | Size 36 |
| createdAt | datetime | Yes | |

Indexes:
- Unique index on `username`
- Key index on `userId`
- Fulltext index on `displayName` (optional; used for display-name search)

Table permissions:
- Read: Any (profiles are public and must contain only public profile information)
- Create: Users
- Update/Delete: none at table level
- Row security: ON

### Table: conversations
Table ID: `conversations`

| Column key | Type | Required | Notes |
|---|---|---:|---|
| type | varchar | Yes | Size 16; direct/group/channel |
| title | varchar | No | Size 60 |
| description | text | No | |
| visibility | varchar | Yes | Size 12; public/private |
| ownerId | varchar | Yes | Size 36 |
| inviteCode | varchar | Yes | Size 36 |
| directKey | varchar | Yes | Size 80 |
| participantIds | text | Yes | JSON array encoded as text |
| createdAt | datetime | Yes | |

Indexes:
- Unique index on `inviteCode`
- Unique index on `directKey`
- Key index on `visibility`
- Fulltext index on `title`
- Key index on `ownerId`

Table permissions:
- Create: Users
- Read/Update/Delete: none at table level
- Row security: ON

### Table: members
Table ID: `members`

| Column key | Type | Required | Notes |
|---|---|---:|---|
| conversationId | varchar | Yes | Size 36 |
| userId | varchar | Yes | Size 36 |
| role | varchar | Yes | Size 12; owner/member |
| joinedAt | datetime | Yes | |

Indexes:
- Unique compound index on `conversationId` + `userId`
- Key index on `userId`
- Key index on `conversationId`

Table permissions:
- Create: Users
- Read/Update/Delete: none at table level
- Row security: ON

### Table: messages
Table ID: `messages`

| Column key | Type | Required | Notes |
|---|---|---:|---|
| conversationId | varchar | Yes | Size 36 |
| senderId | varchar | Yes | Size 36 |
| body | text | No | |
| attachmentFileId | varchar | No | Size 36 |
| attachmentName | varchar | No | Size 255 |
| replyTo | varchar | No | Size 36 |
| editedAt | datetime | No | Leave empty until edited |
| createdAt | datetime | Yes | |

Indexes:
- Compound key index on `conversationId` + `createdAt`

Table permissions:
- Create: Users
- Read/Update/Delete: none at table level
- Row security: ON

## 3. Storage bucket

Create a bucket:
- Name: `LuxChat files`
- Bucket ID: `chat-files`
- File security: ON
- Create: Users
- Do not grant public Read/Update/Delete

## 4. Connect the web app

In LuxChat → Backend settings:
- Endpoint: `https://fra.cloud.appwrite.io/v1`
- Project ID: copy the Project ID from Appwrite → Project Overview
- Database ID: `luxchat`
- Profiles table: `profiles`
- Conversations table: `conversations`
- Members table: `members`
- Messages table: `messages`
- Storage bucket: `chat-files`

Never paste an API key, secret, or password into the frontend or GitHub.

## Important — required server-side API before real use

The browser data layer has been migrated to TablesDB. However, Appwrite's List Rows endpoint requires table-level Read permission. Giving that permission to a private table would expose every row in that table, including private conversations and messages. Therefore, **do not enable table-level Read on conversations, members, or messages just to make the current UI load**.

The authenticated Appwrite Function `luxchat-api` is now deployed (Node.js 22; deployment ID `6b158011cd35b80b8796`). It validates the signed-in user's JWT and uses a scoped per-execution API key for private table access. The frontend routes profile setup, username lookup, private-chat creation, chat loading, message loading, sending, editing, and deletion through this Function. Private messages are granted row-level read access only to conversation participants. Public profile lookup is the only public table read in this initial schema.

## Current implementation status

- TablesDB SDK adapter and realtime table-row channel: implemented in this branch.
- Email/password authentication and browser session: implemented.
- Private messaging API: deployed; authenticated user JWT is required. The unauthenticated execution test returned HTTP 401 as expected. Actual two-account send/receive testing is still pending.
- Secure group/channel joins, invite links, role enforcement, and moderation: not complete.
- Voice/video calls, end-to-end encryption, push notifications, message forwarding, read receipts, account recovery UX, and production abuse controls: not complete.
- Appwrite project schema has not been created or tested by this repository.

Do not use real or sensitive conversations until server-side authorization and two-account tests are complete.


## 5. Subscription plans and file uploads

The application starts every signed-in user on **Free (lifetime)**. The server manages plan state; the browser cannot grant Pro access.

Private TablesDB tables are created in the connected project:
- `subscriptions`: one server-managed plan record per user. A Pro record is considered active only when its status is `active` and its `expiresAt` is in the future.
- `upload_usage`: server-created reservations and completed file uploads, indexed by `userId` and `usageDate`.

The Function exposes `subscription.status`, `upload.authorize`, `upload.complete`, and `upload.cancel`. Uploads are authorized before the browser uploads the file, and the Function creates the message row only after it verifies the uploaded file and reservation.

Daily limits:
- Free: 30 images/files per UTC day.
- Pro: 50 images/files per UTC day.

**Current storage-provider limit:** this Appwrite project rejected bucket limits above 50,000,000 bytes. Therefore the currently configured maximum is 50,000,000 bytes (about 50 MB) per file for both plans. The requested 200 MB Free and 5 GB/“unlimited” Pro limits are not active until the hosting quota is increased. Appwrite's own hard ceiling also means truly unlimited per-file size cannot be promised.

Displayed prices are 70,000 toman monthly and 740,000 toman yearly (with 840,000 shown as the previous price). Purchase buttons remain disabled. No payment is collected and no Pro status is granted from a browser action. A parent/legal guardian must first arrange a compliant merchant account and official Shaparak integration; only a verified server-to-server payment callback should activate a time-limited Pro subscription. Never store card numbers, CVV, PIN, or merchant secrets in the frontend or Git repository.
