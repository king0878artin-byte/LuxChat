import { Client, Account, Databases, Storage, ID, Query, Permission, Role } from "https://esm.sh/appwrite@17.0.0";

export const DEFAULT_ENDPOINT = "https://fra.cloud.appwrite.io/v1";
export const DEFAULT_PROJECT_ID = "6b0db586002b14baeef19";

export function createLuxChatClient(config) {
  if (!config?.endpoint || !config?.projectId || !config?.databaseId) {
    throw new Error("Complete the Appwrite endpoint, project ID and database ID first.");
  }
  const client = new Client()
    .setEndpoint(config.endpoint.replace(/\/$/, ""))
    .setProject(config.projectId);
  return {
    client,
    account: new Account(client),
    databases: new Databases(client),
    storage: new Storage(client),
    ID, Query, Permission, Role,
    ids: {
      profiles: config.profilesCollection || "profiles",
      conversations: config.conversationsCollection || "conversations",
      members: config.membersCollection || "members",
      messages: config.messagesCollection || "messages",
      files: config.filesBucket || "chat-files"
    },
    databaseId: config.databaseId
  };
}
