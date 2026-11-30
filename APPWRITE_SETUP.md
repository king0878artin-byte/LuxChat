# LuxChat Appwrite setup (migration branch)

This branch replaces the Supabase browser client with Appwrite. The production `main` branch is not changed. Before using the app, create the database schema below in Appwrite Console.

## Project connection
- Endpoint: `https://fra.cloud.appwrite.io/v1`
- Project ID: copy from Project Overview (do not use an API key)
- Database ID: `luxchat`

In LuxChat → Backend configuration, enter the endpoint, Project ID, database ID, collection IDs and bucket ID.

## Database collections
Create database ID `luxchat`, then enable **Document Security** for every collection. Use the exact IDs and attributes.

### profiles
ID: `profiles`
- `userId`: string, required, 36
- `username`: string, required, 30
- `displayName`: string, required, 50
- `bio`: string, optional, 160
- `avatarFileId`: string, optional, 64
- `createdAt`: datetime, required
Indexes: unique `userId`; unique `username`; fulltext `username`; fulltext `displayName`.
Permissions: collection-level Create = Users only. Leave collection-level Read, Update and Delete unset. Enable document security. Each profile document is readable publicly and writable only by its owner. Do not add private data to profiles.

### conversations
ID: `conversations`
- `type`: string, required, 16
- `title`: string, optional, 60
- `description`: string, optional, 300
- `visibility`: string, required, 12
- `ownerId`: string, required, 36
- `inviteCode`: string, optional, 40
- `directKey`: string, optional, 80
- `createdAt`: datetime, required
Indexes: unique `inviteCode`; unique `directKey`; `visibility`; fulltext `title`; `ownerId`.
Permissions: collection-level Create = Users only. Leave collection-level Read, Update and Delete unset. Enable document security. The app creates per-document read permissions for direct-chat participants and public read permission for public community metadata.

### members
ID: `members`
- `conversationId`: string, required, 36
- `userId`: string, required, 36
- `role`: string, required, 12
- `joinedAt`: datetime, required
Indexes: unique `conversationId` + `userId`; `userId`; `conversationId`.
Permissions: collection-level Create = Users only. Leave collection-level Read, Update and Delete unset. Enable document security. App currently grants each member access to their own membership document only.

### messages
ID: `messages`
- `conversationId`: string, required, 36
- `senderId`: string, required, 36
- `body`: string, optional, 10000
- `attachmentFileId`: string, optional, 64
- `attachmentName`: string, optional, 255
- `replyTo`: string, optional, 36
- `editedAt`: datetime, optional
- `createdAt`: datetime, required
Indexes: `conversationId` + `createdAt`.
Permissions: collection-level Create = Users only. Leave collection-level Read, Update and Delete unset. Enable document security.

## Storage
Create a private bucket with ID `chat-files`. Enable file security. Do not grant public read. Collection-level file create permissions may be set to Users; each uploaded file receives per-user permissions in this initial client implementation.

## Critical security and feature limitations
This is a functional migration foundation, not a fully production-ready Telegram/Bale replacement yet. The current browser-only implementation does not securely implement group membership administration, member-wide message/file permissions, robust invite acceptance, message delivery/read receipts, push notifications, end-to-end encryption, voice/video calls, or anti-abuse controls. Public profile reads expose profile documents, so do not store sensitive data in them. A server-side Appwrite Function is required before exposing public signup and community joins to untrusted users, because client code cannot safely enforce all membership/role rules by itself.

Do not enter an Appwrite API key into the website. Do not migrate real user data until server-side authorization and two-account tests are complete.
