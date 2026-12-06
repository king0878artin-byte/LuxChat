# LuxChat Appwrite API Function

Secure server-side API for LuxChat private conversations and messages.

- Runtime: Node.js 22
- Entrypoint: `src/main.js`
- Build command: `npm install`
- Required function scopes: `tables.read`, `rows.read`, `rows.write`
- Execute permission: authenticated users only
- Uses Appwrite's per-execution API key and validates the caller through their Appwrite user JWT.
- Never put a permanent API key in the browser or repository.

Actions: profile.ensure, profile.search, profile.update, chats.list, chat.open, chat.direct, message.send, message.edit, message.delete.
