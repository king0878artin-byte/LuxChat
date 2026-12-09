import { Client, Account, TablesDB, Storage, Functions, ID, Query, Permission, Role } from "appwrite";

const STORE="luxchat_appwrite_config";
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const initials=s=>(s||"U").trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase();
const DEFAULTS={endpoint:"https://fra.cloud.appwrite.io/v1",projectId:"6b0db586002b14baef19",databaseId:"6b0db98e002e8c5d96f4",profilesCollection:"6b0db9be003b1e0caba8",conversationsCollection:"conversations",membersCollection:"members",messagesCollection:"messages",filesBucket:"chat-files"};
const ownerBadgeHtml='<span class="owner-badge"><span class="verified-mark">✓</span> OWNER</span>';let ownerUserId=null,isOwner=false;
let cfg=loadConfig(),client,account,tables,db,storage,functionsApi,user=null,active=null,chatDocs=[],memberDocs=[],messageDocs=[],subscription=null,filter="all",planStatus={plan:"free",billingPeriod:"free",dailyLimit:30,maxFileBytes:50000000,used:0,remaining:30};
function loadConfig(){try{const saved=JSON.parse(localStorage.getItem(STORE)||"{}");if(!saved.projectId||saved.projectId===DEFAULTS.projectId){saved.projectId=DEFAULTS.projectId;saved.databaseId=DEFAULTS.databaseId;saved.profilesCollection=DEFAULTS.profilesCollection}return {...DEFAULTS,...saved}}catch{return {...DEFAULTS}}}
function toast(s){const n=$("notice");if(!n)return; n.textContent=s;n.classList.remove("hidden");clearTimeout(toast.t);toast.t=setTimeout(()=>n.classList.add("hidden"),4200)}
function initClient(){if(!cfg.projectId||!cfg.databaseId)return false;client=new Client().setEndpoint(cfg.endpoint).setProject(cfg.projectId);account=new Account(client);tables=new TablesDB(client);storage=new Storage(client);functionsApi=new Functions(client);db={
 getDocument:(databaseId,tableId,rowId)=>tables.getRow({databaseId,tableId,rowId}),
 createDocument:(databaseId,tableId,rowId,data,permissions)=>tables.createRow({databaseId,tableId,rowId,data,permissions}),
 listDocuments:async(databaseId,tableId,queries=[])=>{const result=await tables.listRows({databaseId,tableId,queries});return {...result,documents:result.rows||[]}},
 updateDocument:(databaseId,tableId,rowId,data)=>tables.updateRow({databaseId,tableId,rowId,data}),
 deleteDocument:(databaseId,tableId,rowId)=>tables.deleteRow({databaseId,tableId,rowId})
};return true}
const col=id=>id;
async function api(action,payload={}) {
 const jwt=await account.createJWT();const execution=await functionsApi.createExecution({functionId:"luxchat-api",body:JSON.stringify({action,...payload}),async:false,headers:{"x-appwrite-user-jwt":jwt.jwt}});
 let result={};try{result=JSON.parse(execution.responseBody||"{}")}catch{throw new Error("The LuxChat API returned an invalid response.")}
 if(execution.responseStatusCode>=400||!result.ok)throw new Error(result.error||("API request failed ("+execution.responseStatusCode+")."));
 return result.data;
}

const readPermissionsForUsers=ids=>[...new Set(ids)].map(id=>Permission.read(Role.user(id)));
const participantsOf=conversation=>{const value=conversation?.participantIds;if(Array.isArray(value))return value;try{return JSON.parse(value||"[]")}catch{return [user?.$id].filter(Boolean)}};
function showAuth(mode="login"){$("authScreen").classList.remove("hidden");$("app").classList.add("hidden");$("authForm").dataset.mode=mode;$("authTitle").textContent=mode==="signup"?"Create your LuxChat account":"Welcome back";$("authSubtitle").textContent="Use your email address and password.";$("displayNameField").classList.toggle("hidden",mode!=="signup");$("authSubmit").textContent=mode==="signup"?"Create account":"Sign in";$("authSwitchText").textContent=mode==="signup"?"Already registered?":"New to LuxChat?";$("authSwitch").textContent=mode==="signup"?"Sign in":"Create account"}
function showSettings(){$("configEndpoint").value=cfg.endpoint;$("configProject").value=cfg.projectId;$("configDatabase").value=cfg.databaseId;$("configProfiles").value=cfg.profilesCollection;$("configConversations").value=cfg.conversationsCollection;$("configMembers").value=cfg.membersCollection;$("configMessages").value=cfg.messagesCollection;$("configBucket").value=cfg.filesBucket;$("configModal").classList.remove("hidden")}
async function boot(){
 if(!initClient()){showAuth();showSettings();return}
 try{
  await account.getSession("current");
  user=await account.get();
 }catch(err){
  user=null;
  showAuth("login");
  if(err?.code && ![401,404].includes(err.code)) toast("Could not restore your sign-in: "+err.message);
  return;
 }
 // A valid session must survive startup/API errors. Never turn a startup failure into a logout.
 try{await start()}catch(err){
  console.error("LuxChat startup error:",err);
  $("authScreen").classList.add("hidden");
  $("app").classList.remove("hidden");
  toast("Signed in, but some features could not load: "+(err?.message||"Unknown error"));
 }
}
async function start(){
 if(!user)return;
 $("authScreen").classList.add("hidden");
 $("app").classList.remove("hidden");
 $("meName").textContent=user.name||user.email||"My account";
 $("mePhone").textContent=user.email||"";
 $("myAvatar").textContent=initials(user.name||user.email);
 // Role lookup is cosmetic; a temporary function failure must not block sign-in.
 try{
  const role=await api("account.role");
  ownerUserId=role.ownerUserId||null;
  isOwner=role.role==="owner";
  $("meName").innerHTML=esc(user.name||user.email||"My account")+(isOwner?ownerBadgeHtml:"");
 }catch(err){console.warn("Could not load account role:",err)}
 const pendingInvite=new URLSearchParams(location.search).get("invite");
 if(pendingInvite){try{await joinInvite(pendingInvite)}catch(err){toast("Invite could not be processed: "+err.message)}}
 try{await ensureProfile()}catch(err){toast("Profile could not be loaded: "+err.message)}
 await refreshSubscription();
 await loadChats();
 try{subscribeGlobal()}catch(err){console.warn("Realtime subscription failed:",err)}
}
async function ensureProfile(){await api("profile.ensure")}
async function refreshSubscription(){try{planStatus=await api("subscription.status");renderPlanStatus()}catch(e){toast("Could not load subscription: "+e.message)}}
function renderPlanStatus(){const pro=planStatus.plan==="pro";$("planCurrent").textContent=pro?"Pro · "+(planStatus.billingPeriod==="yearly"?"Yearly":"Monthly"):"Free · Lifetime";$("planUsage").textContent="Today's uploads: "+(planStatus.used||0)+" / "+planStatus.dailyLimit+" · "+(planStatus.remaining||0)+" remaining · Max 50 MB per file"}
async function openPlans(){await refreshSubscription();$("plansModal").classList.remove("hidden")}
function closePlans(){$("plansModal").classList.add("hidden")}
async function myMemberships(){const result=await api("chats.list");return result.memberships||[]}
async function loadChats(){try{const result=await api("chats.list");memberDocs=result.memberships||[];chatDocs=result.conversations||[];renderChats()}catch(e){toast("Could not load chats: "+e.message)}}
function chatName(c){if(c.type!=="direct")return c.title||"Untitled";return c.title||"Private chat"}
function renderChats(){const q=$("searchInput").value.toLowerCase();const list=chatDocs.filter(c=>(filter==="all"||c.type===filter)&&chatName(c).toLowerCase().includes(q));$("chatList").innerHTML=list.length?list.map(c=>'<div class="chat-item '+(active?.$id===c.$id?"active":"")+'" data-id="'+esc(c.$id)+'"><div class="avatar">'+esc(initials(chatName(c)))+'</div><div class="chat-meta"><div class="chat-line"><span class="chat-name">'+esc(chatName(c))+'</span><span class="time">'+esc(c.type)+'</span></div><div class="preview">'+esc(c.description||"Open conversation")+'</div></div></div>').join(""):'<div class="empty">No chats yet.<br>Create a conversation to get started.</div>';document.querySelectorAll(".chat-item").forEach(el=>el.onclick=()=>openChat(el.dataset.id))}
function subscribeGlobal(){if(subscription)subscription();subscription=client.subscribe("tablesdb."+cfg.databaseId+".tables."+cfg.messagesCollection+".rows",event=>{const m=event.payload;if(m.conversationId!==active?.$id)return;if(event.events.some(x=>x.endsWith(".create"))&&!messageDocs.some(x=>x.$id===m.$id))messageDocs.push(m);if(event.events.some(x=>x.endsWith(".update")))messageDocs=messageDocs.map(x=>x.$id===m.$id?m:x);if(event.events.some(x=>x.endsWith(".delete")))messageDocs=messageDocs.filter(x=>x.$id!==m.$id);drawMessages()})}
async function openChat(id){try{const result=await api("chat.open",{conversationId:id});active=result.conversation;messageDocs=result.messages||[];$("app").classList.add("chat-open");$("welcome").classList.add("hidden");$("chatPanel").classList.remove("hidden");$("activeName").textContent=chatName(active);$("activeAvatar").textContent=initials(chatName(active));$("activeStatus").textContent=active.type==="direct"?"Private conversation":active.type;$("messages").innerHTML="";drawMessages();renderChats()}catch(e){toast("Cannot open conversation: "+e.message)}}
async function drawMessages(){const box=$("messages");const items=await Promise.all(messageDocs.map(async m=>{let attachment="";if(m.attachmentFileId){try{const url=storage.getFileView(cfg.filesBucket,m.attachmentFileId);attachment='<div><a href="'+esc(url)+'" target="_blank" rel="noopener">'+esc(m.attachmentName||"Attachment")+'</a></div>'}catch{}}const mine=m.senderId===user.$id,t=new Date(m.createdAt).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}),ownerTag=(ownerUserId&&m.senderId===ownerUserId)?'<div class="sender-owner">dream_persian <span class="owner-badge"><span class="verified-mark">✓</span> OWNER</span></div>':"";return '<div class="bubble '+(mine?"mine":"")+'">'+ownerTag+esc(m.body||"")+attachment+'<div class="bubble-meta">'+t+(m.editedAt?" · edited":"")+(mine?' · <button class="link edit" data-id="'+esc(m.$id)+'">Edit</button> <button class="link del" data-id="'+esc(m.$id)+'">Delete</button>':"")+'</div></div>'}));box.innerHTML='<div class="day">Conversation</div>'+items.join("");box.scrollTop=box.scrollHeight;document.querySelectorAll(".edit").forEach(b=>b.onclick=()=>editMessage(b.dataset.id));document.querySelectorAll(".del").forEach(b=>b.onclick=()=>deleteMessage(b.dataset.id))}
async function send(e){e.preventDefault();if(!active)return;const input=$("messageInput"),body=input.value.trim();if(!body)return;input.value="";try{const message=await api("message.send",{conversationId:active.$id,body});if(!messageDocs.some(m=>m.$id===message.$id))messageDocs.push(message);drawMessages()}catch(err){input.value=body;toast("Message not sent: "+err.message)}}
async function editMessage(id){const m=messageDocs.find(x=>x.$id===id);const body=prompt("Edit message",m?.body||"");if(body===null)return;try{const updated=await api("message.edit",{messageId:id,body});messageDocs=messageDocs.map(x=>x.$id===id?updated:x);drawMessages()}catch(e){toast(e.message)}}
async function deleteMessage(id){if(!confirm("Delete this message?"))return;try{await api("message.delete",{messageId:id});messageDocs=messageDocs.filter(x=>x.$id!==id);drawMessages()}catch(e){toast(e.message)}}
async function createCommunity(type){const title=prompt(type==="channel"?"Channel name":"Group name");if(!title?.trim())return;const description=prompt("Description (optional)")||"";const visibility=confirm("Make this community public and searchable? Choose Cancel for private/invite-only.")?"public":"private";try{const doc=await db.createDocument(cfg.databaseId,col(cfg.conversationsCollection),ID.unique(),{type,title:title.trim(),description,visibility,ownerId:user.$id,inviteCode:ID.unique(),directKey:ID.unique(),participantIds:JSON.stringify([user.$id]),createdAt:new Date().toISOString()},[Permission.read(Role.user(user.$id)),Permission.update(Role.user(user.$id)),Permission.delete(Role.user(user.$id)),...(visibility==="public"?[Permission.read(Role.any())]:[])]);await db.createDocument(cfg.databaseId,col(cfg.membersCollection),ID.unique(),{conversationId:doc.$id,userId:user.$id,role:"owner",joinedAt:new Date().toISOString()},[Permission.read(Role.user(user.$id)),Permission.update(Role.user(user.$id)),Permission.delete(Role.user(user.$id))]);await loadChats();await openChat(doc.$id)}catch(e){toast("Could not create "+type+": "+e.message)}}
async function createDirect(){const target=prompt("Enter the other person's LuxChat username (without @):");if(!target?.trim())return;try{const conv=await api("chat.direct",{username:target.trim()});await loadChats();await openChat(conv.$id)}catch(e){toast("Could not start private chat: "+e.message)}}
async function discover(){const q=prompt("Search public groups and channels (at least 2 characters):");if(!q||q.trim().length<2)return;try{const r=await db.listDocuments(cfg.databaseId,col(cfg.conversationsCollection),[Query.equal("visibility","public"),Query.search("title",q.trim()),Query.limit(30)]);const options=r.documents.map((c,i)=>(i+1)+". "+c.title+" ("+c.type+")").join("\\n");if(!r.documents.length)return toast("No public communities found.");const choice=prompt("Public communities:\\n"+options+"\\nEnter a number to view:");const c=r.documents[Number(choice)-1];if(!c)return;toast("Public community preview is available. Joining requires the secure Appwrite membership Function.")}catch(e){toast("Search/join failed: "+e.message)}}
async function invite(){if(!active||active.type==="direct")return toast("Open a group or channel first.");toast("Secure invite links will be enabled after the Appwrite membership Function is deployed.")}
async function joinInvite(code){history.replaceState({},"",location.pathname);toast("Invite joining is not active yet. It requires the secure Appwrite membership Function.")}
async function editProfile(){try{const p=await api("profile.ensure");const displayName=prompt("Display name:",p.displayName||"");if(displayName===null)return;const bio=prompt("Bio:",p.bio||"");if(bio===null)return;await api("profile.update",{displayName:displayName.trim(),bio:bio.trim()});$("meName").textContent=displayName.trim();toast("Profile updated.")}catch(e){toast(e.message)}}
async function uploadFile(e){
 const f=e.target.files[0];e.target.value="";
 if(!f||!active)return;
 const maxBytes=Number(planStatus.maxFileBytes||50000000);
 if(f.size>maxBytes)return toast("Your current plan allows files up to "+"50 MB"+".");
 if((planStatus.remaining??30)<=0){await refreshSubscription();return toast("You've reached today's file limit.")}
 let reservation=null,uploaded=null;
 try{
  reservation=await api("upload.authorize",{conversationId:active.$id,fileSize:f.size,fileName:f.name});
  const participantIds=participantsOf(active).length?participantsOf(active):[user.$id];
  const filePerms=[...readPermissionsForUsers(participantIds),Permission.update(Role.user(user.$id)),Permission.delete(Role.user(user.$id))];
  uploaded=await storage.createFile(cfg.filesBucket,ID.unique(),f,filePerms);
  const completed=await api("upload.complete",{reservationId:reservation.reservationId,fileId:uploaded.$id});
  if(completed.message&&!messageDocs.some(m=>m.$id===completed.message.$id))messageDocs.push(completed.message);
  planStatus={...planStatus,plan:completed.plan,used:completed.used,dailyLimit:completed.dailyLimit,remaining:completed.remaining};
  renderPlanStatus();await drawMessages();toast("File shared successfully.");
 }catch(err){
  if(reservation?.reservationId)await api("upload.cancel",{reservationId:reservation.reservationId}).catch(()=>{});
  toast("Upload failed: "+err.message);
 }
}
async function logout(){
 try{
  await account.deleteSession("current");
  if(subscription){subscription();subscription=null}
  user=null;active=null;chatDocs=[];memberDocs=[];messageDocs=[];
  $("chatList").innerHTML='<div class="empty">Sign in to see your chats.</div>';
  $("messages").innerHTML="";
  showAuth("login");
 }catch(err){
  toast("Could not sign out on this device: "+err.message);
 }
}
$("authForm").onsubmit=async e=>{
 e.preventDefault();
 const mode=e.currentTarget.dataset.mode,email=$("email").value.trim().toLowerCase(),password=$("password").value;
 const btn=$("authSubmit");btn.disabled=true;
 try{
  if(mode==="signup"){
   await account.create(ID.unique(),email,password,$("displayName").value.trim()||"LuxChat User");
   await account.createEmailPasswordSession(email,password);
  }else{
   // Reuse a valid session for this account instead of creating a duplicate session.
   let current=null;
   try{current=await account.get()}catch{}
   if(current&&String(current.email||"").toLowerCase()===email){
    user=current;await start();return;
   }
   // A browser can hold only one active session in this simple single-account UI.
   // Other devices keep their own sessions and are not signed out here.
   if(current) await account.deleteSession("current");
   await account.createEmailPasswordSession(email,password);
  }
  user=await account.get();
  await start();
 }catch(err){
  const msg=err?.type==="user_session_already_exists"
   ?"This browser already has another account signed in. Sign out first, then sign in with this email."
   :(err?.message||"Sign-in failed.");
  toast(msg);
 }finally{btn.disabled=false}
};
$("authSwitch").onclick=()=>showAuth($("authForm").dataset.mode==="signup"?"login":"signup");
$("configForm").onsubmit=e=>{e.preventDefault();cfg={endpoint:$("configEndpoint").value.trim().replace(/\/$/,""),projectId:$("configProject").value.trim(),databaseId:$("configDatabase").value.trim(),profilesCollection:$("configProfiles").value.trim(),conversationsCollection:$("configConversations").value.trim(),membersCollection:$("configMembers").value.trim(),messagesCollection:$("configMessages").value.trim(),filesBucket:$("configBucket").value.trim()};if(!cfg.endpoint.startsWith("https://")||!cfg.projectId||!cfg.databaseId)return toast("Endpoint, Project ID and Database ID are required.");localStorage.setItem(STORE,JSON.stringify(cfg));location.reload()};
$("navPlans").onclick=openPlans;$("closePlans").onclick=closePlans;$("plansDone").onclick=closePlans;$("plansModal").addEventListener("click",e=>{if(e.target===$("plansModal"))closePlans()});$("authSettings").onclick=showSettings;$("openConfig").onclick=showSettings;$("navSettings").onclick=showSettings;$("newChat").onclick=createDirect;$("navContacts").onclick=createDirect;$("newGroup").onclick=()=>createCommunity("group");$("navGroups").onclick=()=>createCommunity("group");$("newChannel").onclick=()=>createCommunity("channel");$("navChannels").onclick=()=>createCommunity("channel");$("logout").onclick=logout;$("profileButton").onclick=editProfile;$("inviteButton").onclick=invite;$("discover").onclick=discover;$("composer").onsubmit=send;$("searchInput").oninput=renderChats;$("backMobile").onclick=()=>{$("app").classList.remove("chat-open")};$("attachButton").onclick=()=>$("fileInput").click();$("fileInput").onchange=uploadFile;
document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>{document.querySelectorAll(".tab").forEach(x=>x.classList.remove("active"));b.classList.add("active");filter=b.dataset.filter;renderChats()});
window.addEventListener("load",()=>{const inviteCode=new URLSearchParams(location.search).get("invite");if(inviteCode&&user)joinInvite(inviteCode)});
if("serviceWorker"in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
boot();
