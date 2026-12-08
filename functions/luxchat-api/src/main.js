import { Client, Account, TablesDB, Storage, Query, ID, Permission, Role } from "node-appwrite";

const DB = "6b0db98e002e8c5d96f4";
const PROFILES = "6b0db9be003b1e0caba8";
const CONVERSATIONS = "conversations";
const MEMBERS = "members";
const MESSAGES = "messages";
const SUBSCRIPTIONS = "subscriptions";
const UPLOAD_USAGE = "upload_usage";
const FILE_BUCKET = "chat-files";
const FREE_DAILY_UPLOADS = 30;
const PRO_DAILY_UPLOADS = 50;
const FREE_MAX_FILE_BYTES = 50_000_000;
const PRO_MAX_FILE_BYTES = 50_000_000; // Current Appwrite project cap; raise when the plan supports larger files.

const unique = values => [...new Set(values.filter(Boolean))];
const parseParticipants = value => {
  try { return Array.isArray(value) ? value : JSON.parse(value || "[]"); }
  catch { return []; }
};
const permissionsFor = ids => unique(ids).map(id => Permission.read(Role.user(id)));
const fail = (res, status, message) => res.json({ ok: false, error: message }, status);
const todayUTC = () => new Date().toISOString().slice(0, 10);

export default async ({ req, res, log, error }) => {
  if (req.method === "OPTIONS") return res.empty();
  try {
    const jwt = req.headers["x-appwrite-user-jwt"];
    const apiKey = req.headers["x-appwrite-key"];
    if (!jwt || !apiKey) return fail(res, 401, "Please sign in again.");

    const endpoint = process.env.APPWRITE_FUNCTION_API_ENDPOINT;
    const projectId = process.env.APPWRITE_FUNCTION_PROJECT_ID;
    const authClient = new Client().setEndpoint(endpoint).setProject(projectId).setJWT(jwt);
    const me = await new Account(authClient).get();
    const adminClient = new Client().setEndpoint(endpoint).setProject(projectId).setKey(apiKey);
    const tables = new TablesDB(adminClient);
    const storage = new Storage(adminClient);

    const input = req.bodyJson || (req.bodyRaw ? JSON.parse(req.bodyRaw) : {});
    const action = input.action;
    const getRow = (tableId, rowId) => tables.getRow({ databaseId: DB, tableId, rowId });
    const listRows = async (tableId, queries) => (await tables.listRows({ databaseId: DB, tableId, queries })).rows || [];
    const createRow = (tableId, data, permissions, rowId = ID.unique()) =>
      tables.createRow({ databaseId: DB, tableId, rowId, data, permissions });
    const updateRow = (tableId, rowId, data) =>
      tables.updateRow({ databaseId: DB, tableId, rowId, data });
    const memberRows = () => listRows(MEMBERS, [Query.equal("userId", me.$id), Query.limit(100)]);\n    const requireOwner = () => { if (!process.env.LUXCHAT_OWNER_USER_ID || me.$id !== process.env.LUXCHAT_OWNER_USER_ID) throw Object.assign(new Error("Owner access required."), { status: 403 }); };
    const requireMember = async conversationId => {
      const rows = await listRows(MEMBERS, [
        Query.equal("conversationId", conversationId),
        Query.equal("userId", me.$id),
        Query.limit(1)
      ]);
      if (!rows.length) throw Object.assign(new Error("You are not a member of this conversation."), { status: 403 });
      return rows[0];
    };
    const ensureMembership = async (conversationId, userId, role) => {
      const found = await listRows(MEMBERS, [
        Query.equal("conversationId", conversationId),
        Query.equal("userId", userId),
        Query.limit(1)
      ]);
      if (found.length) return found[0];
      return createRow(MEMBERS, {
        conversationId, userId, role, joinedAt: new Date().toISOString()
      }, [Permission.read(Role.user(userId)), Permission.update(Role.user(userId)), Permission.delete(Role.user(userId))]);
    };
    const getPlan = async () => {
      const rows = await listRows(SUBSCRIPTIONS, [Query.equal("userId", me.$id), Query.limit(1)]);
      const row = rows[0];
      const activePro = Boolean(
        row &&
        row.plan === "pro" &&
        row.status === "active" &&
        row.expiresAt &&
        Date.parse(row.expiresAt) > Date.now()
      );
      return {
        plan: activePro ? "pro" : "free",
        billingPeriod: activePro ? row.billingPeriod : "free",
        expiresAt: activePro ? row.expiresAt : null,
        dailyLimit: activePro ? PRO_DAILY_UPLOADS : FREE_DAILY_UPLOADS,
        maxFileBytes: activePro ? PRO_MAX_FILE_BYTES : FREE_MAX_FILE_BYTES
      };
    };
    const getUsage = async (date = todayUTC()) => {
      const rows = await listRows(UPLOAD_USAGE, [
        Query.equal("userId", me.$id),
        Query.equal("usageDate", date),
        Query.limit(100)
      ]);
      const now = Date.now();
      let used = 0;
      for (const row of rows) {
        if (row.status === "completed") {
          used++;
        } else if (row.status === "reserved") {
          // A reservation left behind by a closed tab should not block the user all day.
          if (now - Date.parse(row.createdAt) > 10 * 60 * 1000) {
            await updateRow(UPLOAD_USAGE, row.$id, { status: "cancelled" }).catch(() => {});
          } else {
            used++;
          }
        }
      }
      return used;
    };

    let data;
    switch (action) {
      case "account.role": {
        const ownerUserId = process.env.LUXCHAT_OWNER_USER_ID || "";
        data = { role: ownerUserId && me.$id === ownerUserId ? "owner" : "member", ownerUserId };
        break;
      }
      case "profile.ensure": {
        try { data = await getRow(PROFILES, me.$id); }
        catch {
          const base = (me.email || "user").split("@")[0].replace(/[^a-z0-9_]/gi, "").slice(0, 20) || "user";
          const username = base + "_" + me.$id.slice(-6);
          data = await createRow(PROFILES, {
            userId: me.$id, username, displayName: me.name || "LuxChat User",
            bio: "", avatarFileId: "", createdAt: new Date().toISOString()
          }, [Permission.read(Role.any()), Permission.update(Role.user(me.$id)), Permission.delete(Role.user(me.$id))], me.$id);
        }
        break;
      }
      case "profile.search": {
        const term = String(input.username || "").trim().toLowerCase();
        if (term.length < 2) throw Object.assign(new Error("Enter at least 2 characters."), { status: 400 });
        let rows = await listRows(PROFILES, [Query.equal("username", term), Query.limit(5)]);
        if (!rows.length) rows = await listRows(PROFILES, [Query.search("displayName", term), Query.limit(10)]);
        data = rows.filter(p => p.userId !== me.$id).map(p => ({
          userId: p.userId, username: p.username, displayName: p.displayName
        }));
        break;
      }
      case "profile.update": {
        const current = await getRow(PROFILES, me.$id);
        data = await tables.updateRow({
          databaseId: DB, tableId: PROFILES, rowId: me.$id,
          data: {
            displayName: String(input.displayName ?? current.displayName).trim().slice(0, 50),
            bio: String(input.bio ?? current.bio ?? "").trim().slice(0, 2000)
          }
        });
        break;
      }
      case "subscription.status": {
        const plan = await getPlan();
        const used = await getUsage();
        data = { ...plan, used, remaining: Math.max(0, plan.dailyLimit - used), usageDate: todayUTC() };
        break;
      }
      case "upload.authorize": {
        const conversationId = String(input.conversationId || "");
        await requireMember(conversationId);
        const conversation = await getRow(CONVERSATIONS, conversationId);
        const participants = unique(parseParticipants(conversation.participantIds));
        if (!participants.includes(me.$id)) throw Object.assign(new Error("Conversation access denied."), { status: 403 });
        const fileSize = Number(input.fileSize);
        if (!Number.isSafeInteger(fileSize) || fileSize <= 0) throw Object.assign(new Error("Invalid file size."), { status: 400 });
        const plan = await getPlan();
        if (fileSize > plan.maxFileBytes) {
          const cap = plan.plan === "pro" ? "5 GB" : "200 MB";
          throw Object.assign(new Error("Your plan allows files up to " + cap + "."), { status: 413 });
        }
        const used = await getUsage();
        if (used >= plan.dailyLimit) {
          throw Object.assign(new Error("You've reached today's " + plan.dailyLimit + "-file limit. The limit resets at 00:00 UTC."), { status: 429 });
        }
        const reservation = await createRow(UPLOAD_USAGE, {
          userId: me.$id,
          usageDate: todayUTC(),
          conversationId,
          fileSize,
          fileName: String(input.fileName || "file").slice(0, 255),
          fileId: "",
          status: "reserved",
          createdAt: new Date().toISOString()
        }, []);
        data = { reservationId: reservation.$id, ...plan, used: used + 1, remaining: Math.max(0, plan.dailyLimit - used - 1) };
        break;
      }
      case "upload.complete": {
        const reservationId = String(input.reservationId || "");
        const fileId = String(input.fileId || "");
        if (!reservationId || !fileId) throw Object.assign(new Error("Upload confirmation is incomplete."), { status: 400 });
        const reservation = await getRow(UPLOAD_USAGE, reservationId);
        if (reservation.userId !== me.$id || reservation.status !== "reserved") {
          throw Object.assign(new Error("Upload reservation is invalid or expired."), { status: 403 });
        }
        const conversationId = reservation.conversationId;
        await requireMember(conversationId);
        const conversation = await getRow(CONVERSATIONS, conversationId);
        const participants = unique(parseParticipants(conversation.participantIds));
        if (!participants.includes(me.$id)) throw Object.assign(new Error("Conversation access denied."), { status: 403 });
        const plan = await getPlan();
        if (Number(reservation.fileSize) > plan.maxFileBytes) {
          throw Object.assign(new Error("Your current plan does not allow this file size."), { status: 413 });
        }
        const file = await storage.getFile({ bucketId: FILE_BUCKET, fileId });
        if (Number(file.sizeOriginal) !== Number(reservation.fileSize)) {
          throw Object.assign(new Error("The uploaded file does not match the authorized file size."), { status: 400 });
        }
        const userReadPermission = Permission.read(Role.user(me.$id));
        if (!(file.$permissions || []).includes(userReadPermission)) {
          throw Object.assign(new Error("The uploaded file does not have the expected private permissions."), { status: 403 });
        }
        const message = await createRow(MESSAGES, {
          conversationId,
          senderId: me.$id,
          body: "",
          attachmentFileId: file.$id,
          attachmentName: String(file.name || reservation.fileName || "Attachment").slice(0, 255),
          replyTo: "",
          createdAt: new Date().toISOString()
        }, [
          ...permissionsFor(participants),
          Permission.update(Role.user(me.$id)),
          Permission.delete(Role.user(me.$id))
        ]);
        await updateRow(UPLOAD_USAGE, reservationId, { status: "completed", fileId: file.$id });
        const used = await getUsage();
        data = { message, plan: plan.plan, used, dailyLimit: plan.dailyLimit, remaining: Math.max(0, plan.dailyLimit - used) };
        break;
      }
      case "upload.cancel": {
        const reservationId = String(input.reservationId || "");
        if (!reservationId) throw Object.assign(new Error("Reservation ID is required."), { status: 400 });
        const reservation = await getRow(UPLOAD_USAGE, reservationId);
        if (reservation.userId !== me.$id) throw Object.assign(new Error("Upload reservation access denied."), { status: 403 });
        if (reservation.status === "reserved") await updateRow(UPLOAD_USAGE, reservationId, { status: "cancelled" });
        data = { cancelled: true };
        break;
      }
      case "chats.list": {
        const memberships = await memberRows();
        const ids = unique(memberships.map(m => m.conversationId));
        const conversations = await Promise.all(ids.map(id => getRow(CONVERSATIONS, id).catch(() => null)));
        data = { memberships, conversations: conversations.filter(Boolean) };
        break;
      }
      case "chat.open": {
        const conversationId = String(input.conversationId || "");
        await requireMember(conversationId);
        const conversation = await getRow(CONVERSATIONS, conversationId);
        const messages = await listRows(MESSAGES, [
          Query.equal("conversationId", conversationId),
          Query.orderAsc("createdAt"),
          Query.limit(100)
        ]);
        data = { conversation, messages };
        break;
      }
      case "chat.direct": {
        const username = String(input.username || "").trim().toLowerCase();
        if (!username) throw Object.assign(new Error("Enter a username."), { status: 400 });
        const profiles = await listRows(PROFILES, [Query.equal("username", username), Query.limit(1)]);
        const target = profiles.find(p => p.userId !== me.$id);
        if (!target) throw Object.assign(new Error("No matching user found. Check the username."), { status: 404 });
        const ids = [me.$id, target.userId].sort();
        const directKey = ids.join("_");
        const existing = await listRows(CONVERSATIONS, [Query.equal("directKey", directKey), Query.limit(1)]);
        let conversation = existing[0];
        if (!conversation) {
          conversation = await createRow(CONVERSATIONS, {
            type: "direct", title: target.displayName || "Private chat", description: "",
            visibility: "private", ownerId: me.$id, inviteCode: ID.unique(),
            directKey, participantIds: JSON.stringify(ids), createdAt: new Date().toISOString()
          }, [
            ...permissionsFor(ids),
            Permission.update(Role.user(me.$id))
          ]);
        }
        await ensureMembership(conversation.$id, me.$id, "owner");
        await ensureMembership(conversation.$id, target.userId, "member");
        data = conversation;
        break;
      }
      case "message.send": {
        const conversationId = String(input.conversationId || "");
        await requireMember(conversationId);
        const conversation = await getRow(CONVERSATIONS, conversationId);
        const participants = unique(parseParticipants(conversation.participantIds));
        if (!participants.includes(me.$id)) throw Object.assign(new Error("Conversation access denied."), { status: 403 });
        const body = String(input.body || "").trim();
        if (!body) throw Object.assign(new Error("Message cannot be empty."), { status: 400 });
        if (body.length > 10000) throw Object.assign(new Error("Message is too long."), { status: 400 });
        data = await createRow(MESSAGES, {
          conversationId, senderId: me.$id, body, attachmentFileId: "",
          attachmentName: "", replyTo: "", createdAt: new Date().toISOString()
        }, [
          ...permissionsFor(participants),
          Permission.update(Role.user(me.$id)),
          Permission.delete(Role.user(me.$id))
        ]);
        break;
      }
      case "message.edit": {
        const messageId = String(input.messageId || "");
        const message = await getRow(MESSAGES, messageId);
        await requireMember(message.conversationId);
        if (message.senderId !== me.$id) throw Object.assign(new Error("You can only edit your own messages."), { status: 403 });
        const body = String(input.body || "").trim();
        if (!body || body.length > 10000) throw Object.assign(new Error("Message must contain 1–10000 characters."), { status: 400 });
        data = await tables.updateRow({
          databaseId: DB, tableId: MESSAGES, rowId: messageId,
          data: { body, editedAt: new Date().toISOString() }
        });
        break;
      }
      case "message.delete": {
        const messageId = String(input.messageId || "");
        const message = await getRow(MESSAGES, messageId);
        await requireMember(message.conversationId);
        if (message.senderId !== me.$id) throw Object.assign(new Error("You can only delete your own messages."), { status: 403 });
        await tables.deleteRow({ databaseId: DB, tableId: MESSAGES, rowId: messageId });
        data = { deleted: true };
        break;
      }
      default:
        return fail(res, 404, "Unknown API action.");
    }
    return res.json({ ok: true, data });
  } catch (e) {
    const status = e.status || (e.code === 401 ? 401 : 400);
    log("LuxChat API error: " + e.message);
    return fail(res, status, e.message || "Request failed.");
  }
};
