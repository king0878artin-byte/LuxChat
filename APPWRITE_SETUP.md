# LuxChat — Appwrite migration setup

This branch is the Appwrite migration work area. The existing `main` branch remains unchanged.

## Appwrite project
- Project name: `luxchat`
- Region shown in the dashboard: Frankfurt
- Endpoint: `https://fra.cloud.appwrite.io/v1`
- Project ID: copy the exact ID from the Appwrite project overview.

## Create the database
In Appwrite Console → Databases → Create database:
- Database name: `LuxChat`
- Database ID: `luxchat` (if Appwrite permits a custom ID)

Create these collections. Use the exact IDs below if the console allows custom IDs.

### profiles
Attributes:
- `userId` string, required, size 36
- `username` string, required, size 24
- `displayName` string, required, size 50
- `bio` string, size 160
- `avatarFileId` string, size 64
- `createdAt` datetime, required

Indexes:
- unique `userId`
- unique `username`
- fulltext `username`
- fulltext `displayName`

### conversations
Attributes:
- `type` string, required, size 16 (direct, group, channel)
- `title` string, size 60
- `description` string, size 300
- `visibility` string, required, size 12 (private, public)
- `ownerId` string, required, size 36
- `inviteCode` string, size 40
- `createdAt` datetime, required

Indexes:
- unique `inviteCode`
- `visibility` + `type`
- `ownerId`

### members
Attributes:
- `conversationId` string, required, size 36
- `userId` string, required, size 36
- `role` string, required, size 12 (owner, admin, member)
- `joinedAt` datetime, required

Indexes:
- unique `conversationId` + `userId`
- `userId`
- `conversationId`

### messages
Attributes:
- `conversationId` string, required, size 36
- `senderId` string, required, size 36
- `body` string, size 10000
- `attachmentFileId` string, size 64
- `attachmentName` string, size 255
- `replyTo` string, size 36
- `editedAt` datetime
- `createdAt` datetime, required

Indexes:
- `conversationId` + `createdAt`

## Storage
Create a private bucket with ID `chat-files`. Do not enable public read access.

## Security requirements
- Do not enable public write access on any collection or bucket.
- User documents must be protected by document-level permissions.
- Conversation members must only be able to read messages in conversations they belong to.
- Only the sender or a community admin may edit/delete a message.
- Public community discovery may expose only public group/channel metadata, never private messages or membership details.
- Do not put an Appwrite API key in browser code. The web app uses the project's public endpoint and project ID only.

## Important
The console's collection permission settings and document-level permissions must be configured before real user data is used. This migration is not complete until those rules and multi-account tests have been verified.
