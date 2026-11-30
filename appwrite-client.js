import { Client, Account, TablesDB, Storage, ID, Query, Permission, Role } from "https://esm.sh/appwrite@17.0.0";

export const DEFAULT_ENDPOINT = "https://fra.cloud.appwrite.io/v1";

export function createLuxChatClient(config) {
  if (!config?.endpoint || !config?.projectId || !config?.databaseId) {
    throw new Error("Complete the Appwrite endpoint, project ID and database ID first.");
  }
  const client = new Client()
    .setEndpoint(config.endpoint.replace(/\\/$/, ""))
    .setProject(config.projectId);
  const tables = new TablesDB(client);
  const databases = {
    getDocument: (databaseId, tableId, rowId) =>
      tables.getRow({ databaseId, tableId, rowId }),
    createDocument: (databaseId, tableId, rowId, data, permissions) =>
      tables.createRow({ databaseId, tableId, rowId, data, permissions }),
    listDocuments: async (databaseId, tableId, queries = []) => {
      const result = await tables.listRows({ databaseId, tableId, queries });
      return { ...result, documents: result.rows || [] };
    },
    updateDocument: (databaseId, tableId, rowId, data) =>
      tables.updateRow({ databaseId, tableId, rowId, data }),
    deleteDocument: (databaseId, tableId, rowId) =>
      tables.deleteRow({ databaseId, tableId, rowId })
  };
  return {
    client, account: new Account(client), tables, databases,
    storage: new Storage(client), ID, Query, Permission, Role,
    databaseId: config.databaseId
  };
}
