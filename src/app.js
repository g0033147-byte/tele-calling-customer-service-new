import "./style.css";
import { auth, db } from "./firebase.js";
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendPasswordResetEmail, updatePassword, onAuthStateChanged, signOut
} from "firebase/auth";
import {
  collection, doc, getDoc, getDocs, addDoc, setDoc, updateDoc,
  query, where, orderBy, serverTimestamp, runTransaction
} from "firebase/firestore";

const OWNER_UID = "SqrLtlNC73S1pMo6m2Mn3HrqvvH2";
function verifyRole(user, profile, expectedRole = null) {
  if (!user || !profile) return null;
  const isOwner = user.uid === OWNER_UID && profile.role === "owner";
  const isWorker =
    user.uid !== OWNER_UID &&
    profile.role === "worker" &&
    profile.status === "active" &&
    profile.approvalStatus === "approved";
  const actualRole = isOwner ? "owner" : isWorker ? "worker" : null;
  if (!actualRole) return null;
  if (expectedRole && actualRole !== expectedRole) return null;
  return actualRole;
}
const $ = (id) => document.getElementById(id);
const state = {
  user: null, profile: null, role: null, workers: [], projects: [],
  reports: [], payments: [], withdrawals: [], trainings: [], videos: [],
  notifications: [], support: [], selectedRequest: null, selectedReport: null,
  selectedWithdrawal: null, selectedSupport: null, settings: null
};
const money = (n = 0) => "₹" + Number(n || 0).toLocaleString("en-IN", {maximumFractionDigits:2});
const today = () => new Date().toISOString().slice(0,10);
const safe = (v = "") => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const show = (id, yes = true) => $(id)?.classList.toggle("hidden", !yes);
const value = (id) => $(id)?.value?.trim() ?? "";
const setValue = (id, v) => { if ($(id)) $(id).value = v ?? ""; };
const msg = (id, text, error = false) => {
  if (!$(id)) return;
  $(id).textContent = text;
  $(id).classList.toggle("error", error);
  $(id).classList.toggle("success", !error && !!text);
};
function toast(text, error = false) {
  const box = $("notification-container");
  if (!box) return alert(text);
  const item = document.createElement("div");
  item.className = `toast ${error ? "error" : "success"}`;
  item.textContent = text; box.append(item);
  setTimeout(() => item.remove(), 4500);
}
function loading(on, text = "Please wait...") {
  if ($("loading-text")) $("loading-text").textContent = text;
  show("loading-overlay", on);
}
function fail(error) {
  console.error(error);
  const message = error?.message || "Something went wrong. Please try again.";
  toast(message, true);
}
function go(screen) {
  if (screen === "opening-screen" && window.__mtsOpeningDismissed) screen = "owner-login-screen";
  document.querySelectorAll(".screen").forEach(x => { x.classList.add("hidden"); x.classList.remove("active"); });
  $(screen)?.classList.remove("hidden");
  $(screen)?.classList.add("active");
  window.scrollTo?.(0,0);
}
function openOwnerSection(id){
  
  document.querySelectorAll("#owner-dashboard-screen .dashboard-section").forEach(x => {
    x.classList.toggle("hidden", x.id !== id);
    x.classList.toggle("active", x.id === id);
  });
  document.querySelectorAll("#owner-nav-menu .nav-item").forEach(x => x.classList.toggle("active", x.dataset.ownerSection === id));
  show("owner-nav-menu", false);
  $("owner-menu-toggle-btn")?.setAttribute("aria-expanded","false");
  if (state.role === "owner") refreshOwnerData().catch(fail);
}
function openWorkerSection(id) {
  document.querySelectorAll("#worker-dashboard-screen .dashboard-section").forEach(x => {
    x.classList.toggle("hidden", x.id !== id);
    x.classList.toggle("active", x.id === id);
  });
  document.querySelectorAll("#worker-nav-menu .nav-item").forEach(x => x.classList.toggle("active", x.dataset.workerSection === id));
  show("worker-nav-menu", false);
  $("worker-menu-toggle-btn")?.setAttribute("aria-expanded","false");
  if (state.role === "worker") refreshWorkerData().catch(fail);
}
function formData(form) { return Object.fromEntries(new FormData(form).entries()); }
async function rows(name, filters = []) {
  let q = collection(db, name);
  if (filters.length) q = query(q, ...filters);
  const snap = await getDocs(q);
  return snap.docs.map(d => ({id:d.id, ...d.data()}));
}
async function userDoc(uid) {
  const snap = await getDoc(doc(db,"users",uid));
  return snap.exists() ? {id:snap.id,...snap.data()} : null;
}
function renderRows(id, list, columns, emptyId) {
  const body = $(id); if (!body) return;
  body.replaceChildren();
  list.forEach(item => {
    const tr = document.createElement("tr");
    tr.innerHTML = columns(item);
    body.append(tr);
  });
  if (emptyId) show(emptyId, list.length === 0);
}
function optionList(id, list, label, selected = "") {
  const el = $(id); if (!el) return;
  const first = el.querySelector("option")?.outerHTML || '<option value="">Select</option>';
  el.innerHTML = first + list.map(x => `<option value="${safe(x.id)}" ${x.id===selected?"selected":""}>${safe(label(x))}</option>`).join("");
}
function dateText(v) {
  if (!v) return "—";
  if (v.toDate) return v.toDate().toLocaleDateString("en-IN");
  return safe(String(v).slice(0,10));
}
function statusTag(s) { return `<span class="status-badge">${safe(s || "pending")}</span>`; }

let openingTimerDone = false;
let pendingAuthUser = null;
let pendingAuthProfile = null;

function routeAfterOpening() {
  pendingAuthUser = null;
  pendingAuthProfile = null;
  go("owner-login-screen");
}


$("show-owner-login-btn")?.addEventListener("click", () => go("owner-login-screen"));
$("show-worker-login-btn")?.addEventListener("click", () => go("worker-login-screen"));
$("show-worker-register-btn")?.addEventListener("click", () => go("worker-register-screen"));
["owner-login-back-btn","worker-login-back-btn","worker-register-back-btn"].forEach(id => $(id)?.addEventListener("click",()=>go("auth-choice-screen")));
$("switch-to-register-btn")?.addEventListener("click",()=>go("worker-register-screen"));
$("switch-to-worker-login-btn")?.addEventListener("click",()=>go("worker-login-screen"));
$("pending-back-to-login-btn")?.addEventListener("click",()=>go("worker-login-screen"));
function togglePassword(buttonId,inputId) {
  $(buttonId)?.addEventListener("click",()=>{
    const input=$(inputId); if(!input)return;
    input.type=input.type==="password"?"text":"password";
    $(buttonId).textContent=input.type==="password"?"Show":"Hide";
    $(buttonId).setAttribute("aria-pressed",String(input.type==="text"));
  });
}
togglePassword("owner-toggle-password-btn","owner-password");
togglePassword("worker-toggle-password-btn","worker-login-password");
togglePassword("reg-toggle-password-btn","reg-password");
togglePassword("reg-toggle-confirm-password-btn","reg-confirm-password");

async function login(formId,emailId,passwordId,expectedRole,messageId) {
  msg(messageId,""); loading(true,"Signing in...");
  try {
    const cred=await signInWithEmailAndPassword(auth,value(emailId),value(passwordId));
    const profile=await userDoc(cred.user.uid);
    const verifiedRole = verifyRole(cred.user, profile, expectedRole);
    if (!verifiedRole) {
      await signOut(auth);
      throw new Error(expectedRole==="owner"
        ? "Owner access is not configured for this account."
        : "This account is not authorized for Worker login.");
    }
    state.user=cred.user; state.profile=profile; state.role=verifiedRole; document.body.dataset.role=verifiedRole; document.body.dataset.userRole=verifiedRole;
    await enterDashboard();
  } catch(e) { msg(messageId,e.message,true); }
  finally { loading(false); }
}
$("owner-login-form")?.addEventListener("submit",e=>{e.preventDefault();login("owner-login-form","owner-email","owner-password","owner","owner-login-message");});
$("worker-login-form")?.addEventListener("submit",e=>{e.preventDefault();login("worker-login-form","worker-login-email","worker-login-password","worker","worker-login-message");});
$("owner-forgot-password-btn")?.addEventListener("click",async()=>{
  const email=value("owner-email"); if(!email)return msg("owner-login-message","Enter your email first.",true);
  try{await sendPasswordResetEmail(auth,email);msg("owner-login-message","Password reset email sent.");}catch(e){msg("owner-login-message",e.message,true);}
});
$("worker-forgot-password-btn")?.addEventListener("click",async()=>{
  const email=value("worker-login-email"); if(!email)return msg("worker-login-message","Enter your email first.",true);
  try{await sendPasswordResetEmail(auth,email);msg("worker-login-message","Password reset email sent.");}catch(e){msg("worker-login-message",e.message,true);}
});
$("reg-photo")?.addEventListener("change",e=>{
  const file=e.target.files?.[0]; if(!file)return;
  if(file.size>2*1024*1024){toast("Photo must be 2 MB or smaller.",true);e.target.value="";return;}
  const reader=new FileReader();reader.onload=()=>{if($("reg-photo-preview"))$("reg-photo-preview").src=reader.result;};reader.readAsDataURL(file);
});
$("worker-register-form")?.addEventListener("submit",async e=>{
  e.preventDefault();
  const d=formData(e.currentTarget);
  if(d.password!==d.confirmPassword)return msg("worker-register-message","Passwords do not match.",true);
  if(!/^[6-9]\d{9}$/.test(d.phone))return msg("worker-register-message","Enter a valid 10-digit Indian mobile number.",true);
  loading(true,"Submitting registration...");
  try{
    const cred=await createUserWithEmailAndPassword(auth,d.email,d.password);
    const profile={uid:cred.user.uid,role:"worker",status:"pending",approvalStatus:"pending",
      fullName:d.fullName,phone:d.phone,email:d.email,dob:d.dob,address:d.address,
      photoData:$("reg-photo-preview")?.src||"",createdAt:serverTimestamp(),updatedAt:serverTimestamp()};
    await setDoc(doc(db,"users",cred.user.uid),profile);
    await signOut(auth);
    e.currentTarget.reset(); show("registration-pending-card",true); e.currentTarget.classList.add("hidden");
    msg("worker-register-message","Registration submitted. Waiting for Owner approval.");
  }catch(err){msg("worker-register-message",err.message,true);}
  finally{loading(false);}
});

onAuthStateChanged(auth, async user => {
  if (!user) {
    pendingAuthUser = null;
    pendingAuthProfile = null;
    return;
  }
  try {
    const profile = await userDoc(user.uid);
    if (!profile || !verifyRole(user, profile)) {
      pendingAuthUser = null;
      pendingAuthProfile = null;
    }
  } catch (e) {
    console.error(e);
  }
});
let __mtsLoggingOut = false;
async function logout(e) {
  if (e && typeof e.preventDefault === "function") e.preventDefault();
  if (__mtsLoggingOut) return;
  __mtsLoggingOut = true;
  const prevRole = state.role || (document.getElementById("owner-dashboard-screen")?.classList.contains("active") ? "owner" : "worker");
  try {
    if (typeof pendingAuthUser !== "undefined") pendingAuthUser = null;
    if (typeof pendingAuthProfile !== "undefined") pendingAuthProfile = null;
  } catch (_) {}
  try {
    await Promise.race([signOut(auth), new Promise(r => setTimeout(r, 2500))]);
  } catch (err) {
    console.error(err);
  }
  state.user = null;
  state.profile = null;
  state.role = null;
  document.body.dataset.role = "";
  document.body.dataset.userRole = "";
  document.body.classList.remove("mts-owner-only", "mts-worker-active");
  try { sessionStorage.clear(); } catch (_) {}
  document.getElementById("owner-nav-menu")?.classList.add("hidden");
  document.getElementById("worker-nav-menu")?.classList.add("hidden");
  go(prevRole === "owner" ? "owner-login-screen" : "worker-login-screen");
  setTimeout(() => { __mtsLoggingOut = false; }, 500);
}
window.logout = logout;
["owner-logout-btn", "worker-logout-btn", "mts-quick-owner-logout", "mts-quick-worker-logout"].forEach(id => {
  document.getElementById(id)?.addEventListener("click", logout);
});

$("owner-menu-toggle-btn")?.addEventListener("click",()=>{
  const open=$("owner-nav-menu")?.classList.contains("hidden");show("owner-nav-menu",open);$("owner-menu-toggle-btn").setAttribute("aria-expanded",String(open));
});
$("worker-menu-toggle-btn")?.addEventListener("click",()=>{
  const open=$("worker-nav-menu")?.classList.contains("hidden");show("worker-nav-menu",open);$("worker-menu-toggle-btn").setAttribute("aria-expanded",String(open));
});
document.querySelectorAll("[data-owner-section]").forEach(b=>b.addEventListener("click",()=>openOwnerSection(b.dataset.ownerSection)));
document.querySelectorAll("[data-worker-section]").forEach(b=>b.addEventListener("click",()=>openWorkerSection(b.dataset.workerSection)));
$("owner-notification-bell-btn")?.addEventListener("click",()=>openOwnerSection("owner-notifications-section"));
$("worker-notification-bell-btn")?.addEventListener("click",()=>openWorkerSection("worker-notifications-section"));

async function refreshOwnerData(){
  if(state.role!=="owner")return;
  const [users,projects,reports,payments,withdrawals,training,videos,notifications,support]=await Promise.all([
    rows("users"),rows("projects"),rows("workReports"),rows("payments"),rows("withdrawals"),
    rows("trainings"),rows("motivationalVideos"),rows("notifications",[where("recipientRole","==","owner")]),rows("supportRequests")
  ]);
  state.workers=users.filter(x=>x.role==="worker");
  state.projects=projects.filter(x=>!x.deleted);
  state.reports=reports;state.payments=payments;state.withdrawals=withdrawals;
  state.trainings=training;state.videos=videos.filter(x=>x.status!=="deleted");
  renderOwnerMotivationalVideos(videos);state.notifications=notifications;state.support=support;
  const approved=reports.filter(x=>x.status==="approved");
  const totalEarn=approved.reduce((a,x)=>a+Number(x.earnedAmount||0),0);
  const paid=payments.filter(x=>x.status!=="void").reduce((a,x)=>a+Number(x.amount||0),0);
  setText("owner-total-workers-value",state.workers.filter(x=>x.status==="active").length);
  setText("owner-total-projects-value",state.projects.length);
  setText("owner-total-earnings-value",money(totalEarn));
  setText("owner-paid-amount-value",money(paid));
  setText("owner-pay-approved-value",money(totalEarn));setText("owner-pay-paid-value",money(paid));setText("owner-pay-balance-value",money(totalEarn-paid));
  renderOwnerLists();populateOwnerSelects();renderNotifications("owner-notifications-list",notifications,"owner-notifications-empty");
  const profile=state.profile||{};
  setValue("owner-profile-name",profile.fullName||"Gangadhar");setValue("owner-profile-email",state.user.email);
  setValue("owner-profile-phone",profile.phone);setValue("owner-profile-address",profile.address);
  setValue("owner-setting-support-phone",profile.supportPhone||"");setValue("owner-setting-min-withdrawal",profile.minWithdrawal||100);
  if(profile.photoURL){$("owner-profile-photo").src=profile.photoURL;$("owner-header-photo").src=profile.photoURL;}
  setText("owner-unread-count",notifications.filter(x=>!x.read).length);
  setText("worker-help-phone-link",profile.supportPhone||"Not configured");
}
function setText(id,v){if($(id))$(id).textContent=v;}
function renderOwnerLists(){
  renderRows("owner-requests-tbody",state.workers.filter(x=>x.approvalStatus==="pending"),x=>`<td>${safe(x.photoURL?"Photo":"—")}</td><td>${safe(x.fullName)}</td><td>${safe(x.phone)}</td><td>${safe(x.email)}</td><td>${safe(x.workerId||"—")}</td><td>${statusTag(x.approvalStatus)}</td><td><button data-request="${x.id}">Review</button></td>`,"owner-requests-empty");
  renderRows("owner-workers-tbody",state.workers.filter(x=>x.approvalStatus==="approved"),x=>`<td>${safe(x.workerId||"—")}</td><td>${safe(x.fullName)}</td><td>${safe(x.phone)}</td><td>${safe(x.email)}</td><td>${statusTag(x.approvalStatus)}</td><td>${statusTag(x.status)}</td><td><button data-worker="${x.id}">View</button></td>`,"owner-workers-empty");
  renderRows("owner-projects-tbody",state.projects,x=>`<td>${safe(x.title)}</td><td>${money(x.rate)}</td><td>${safe((x.assignedWorkers||[]).map(id=>state.workers.find(w=>w.id===id)?.fullName||id).join(", "))}</td><td>${Number(x.submittedQty||0)} / ${money(x.earnedTotal||0)}</td><td>${statusTag(x.status)}</td><td><button data-edit-project="${x.id}">Edit</button> <button data-delete-project="${x.id}">Archive</button></td>`,"owner-projects-empty");
  renderRows("owner-reports-tbody",state.reports,x=>`<td>${dateText(x.workDate)}</td><td>${safe(x.workerName||x.workerId)}</td><td>${safe(x.projectName||x.projectId)}</td><td>${Number(x.quantity||0)}</td><td>${money(x.rate)}</td><td>${money(x.earnedAmount)}</td><td>${statusTag(x.status)}</td><td><button data-report="${x.id}">Review</button></td>`,"owner-reports-empty");
  renderRows("owner-payment-history-tbody",state.payments,x=>`<td>${dateText(x.paymentDate)}</td><td>${safe(x.workerName||x.workerId)}</td><td>${money(x.amount)}</td><td>${safe(x.method)}</td><td>${safe(x.transactionRef)}</td><td>${statusTag(x.status)}</td>`,"owner-payment-history-empty");
  renderRows("owner-withdrawals-tbody",state.withdrawals,x=>`<td>${dateText(x.createdAt)}</td><td>${safe(x.workerName||x.workerId)}</td><td>${money(x.amount)}</td><td>${safe(x.method)} ${safe(x.upiId||x.bankIfsc||"")}</td><td>${statusTag(x.status)}</td><td><button data-withdrawal="${x.id}">Process</button></td>`,"owner-withdrawals-empty");
  renderRows("owner-support-tbody",state.support,x=>`<td>${dateText(x.createdAt)}</td><td>${safe(x.workerName||x.workerId)}</td><td>${safe(x.subject)}</td><td>${statusTag(x.status)}</td><td><button data-support="${x.id}">Reply</button></td>`,"owner-support-empty");
  renderCards("owner-training-list",state.trainings,x=>`${safe(x.title)} — ${safe(x.description)} ${statusTag(x.status)}`,"owner-training-empty");
  renderOwnerVideos();
}

function toVideoEmbed(url = "") {
  const m = String(url).match(/(?:youtu\.be\/|v=|shorts\/)([A-Za-z0-9_-]{6,})/);
  return m ? "https://www.youtube.com/embed/" + m[1] : "";
}
function renderOwnerVideos() {
  const box = $("owner-videos-list");
  if (!box) return;
  const list = state.videos || [];
  show("owner-videos-empty", list.length === 0);
  if (!list.length) { box.innerHTML = ""; return; }
  box.innerHTML = list.map(v => {
    const embed = toVideoEmbed(v.url || "");
    const nextStatus = v.status === "published" ? "unpublished" : "published";
    const media = embed
      ? `<iframe src="${embed}" style="width:100%;aspect-ratio:16/9;border:0;border-radius:8px;" allowfullscreen loading="lazy"></iframe>`
      : (v.url ? `<a href="${safe(v.url)}" target="_blank" rel="noopener">Open Video</a>` : "");
    return `<article class="list-card"><strong>${safe(v.title || "Untitled")}</strong><p>${safe(v.caption || "")}</p><div>${media}</div><div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">${statusTag(v.status || "published")}<button type="button" data-edit-video="${v.id}">Edit</button><button type="button" data-toggle-video="${v.id}" data-next-status="${nextStatus}">${v.status === "published" ? "Hide" : "Publish"}</button><button type="button" data-delete-video="${v.id}">Delete</button></div></article>`;
  }).join("");
}

function renderCards(id,list,html,empty){const el=$(id);if(!el)return;el.innerHTML=list.map(x=>`<article class="list-card">${html(x)}</article>`).join("");show(empty,!list.length);}
function populateOwnerSelects(){
  optionList("owner-project-assign-workers-select",state.workers.filter(w=>w.status==="active"),w=>`${w.fullName} (${w.workerId||w.email})`);
  optionList("payment-worker-select",state.workers.filter(w=>w.status==="active"),w=>w.fullName);
  optionList("owner-report-project-filter",state.projects,p=>p.title);
}
$("owner-refresh-stats-btn")?.addEventListener("click",()=>refreshOwnerData().catch(fail));
$("owner-refresh-requests-btn")?.addEventListener("click",()=>refreshOwnerData().catch(fail));
document.addEventListener("click",async e=>{
  const t=e.target.closest("button");if(!t)return;
  try{
    if(t.dataset.request){state.selectedRequest=state.workers.find(x=>x.id===t.dataset.request);const w=state.selectedRequest;
      $("owner-request-detail-body").innerHTML=`<p>${safe(w.fullName)} · ${safe(w.email)} · ${safe(w.phone)}</p><p>${safe(w.address)}</p>`;
      show("owner-request-detail-card",true);setValue("owner-assign-worker-id-input",w.workerId||"");}
    if(t.dataset.worker){const w=state.workers.find(x=>x.id===t.dataset.worker);$("owner-worker-detail-body").innerHTML=`<p>${safe(w.fullName)} (${safe(w.workerId||"")})</p><p>${safe(w.email)} · ${safe(w.phone)}</p><p>${safe(w.address)}</p>`;
      $("owner-worker-bank-content").textContent="Private bank details are only shown if Firestore rules permit owner access.";show("owner-worker-detail-card",true);state.selectedWorker=w;}
    if(t.dataset.editProject){const p=state.projects.find(x=>x.id===t.dataset.editProject);setValue("owner-project-edit-id",p.id);setValue("project-title-input",p.title);setValue("project-rate-input",p.rate);setValue("project-description-input",p.description);setValue("project-status-select",p.status);const s=$("owner-project-assign-workers-select");if(s)[...s.options].forEach(o=>o.selected=(p.assignedWorkers||[]).includes(o.value));}
    if(t.dataset.deleteProject){await updateDoc(doc(db,"projects",t.dataset.deleteProject),{deleted:true,status:"archived",updatedAt:serverTimestamp()});toast("Project archived; earnings history retained.");await refreshOwnerData();}
    if(t.dataset.report){state.selectedReport=state.reports.find(x=>x.id===t.dataset.report);$("owner-report-detail-body").innerHTML=`<p>${safe(state.selectedReport.workerName)} · ${safe(state.selectedReport.projectName)}</p><p>Qty: ${state.selectedReport.quantity} | Amount: ${money(state.selectedReport.earnedAmount)}</p>`;show("owner-report-detail-card",true);}
    if(t.dataset.withdrawal){state.selectedWithdrawal=state.withdrawals.find(x=>x.id===t.dataset.withdrawal);$("owner-withdrawal-detail-body").textContent=`${state.selectedWithdrawal.workerName} · ${money(state.selectedWithdrawal.amount)} · ${state.selectedWithdrawal.method}`;show("owner-withdrawal-process-card",true);}
    if(t.dataset.support){state.selectedSupport=state.support.find(x=>x.id===t.dataset.support);$("owner-support-detail-body").textContent=state.selectedSupport.message||"";show("owner-support-reply-card",true);}
  }catch(err){fail(err);}
});
$("owner-close-request-detail-btn")?.addEventListener("click",()=>show("owner-request-detail-card",false));
$("owner-close-worker-detail-btn")?.addEventListener("click",()=>show("owner-worker-detail-card",false));
$("owner-close-report-detail-btn")?.addEventListener("click",()=>show("owner-report-detail-card",false));
$("owner-close-withdrawal-card-btn")?.addEventListener("click",()=>show("owner-withdrawal-process-card",false));
$("owner-close-support-reply-btn")?.addEventListener("click",()=>show("owner-support-reply-card",false));
$("owner-approve-request-btn")?.addEventListener("click",async()=>{
  const w=state.selectedRequest;if(!w)return;
  const workerId=value("owner-assign-worker-id-input");if(!workerId)return toast("Assign a Worker ID first.",true);
  try{await updateDoc(doc(db,"users",w.id),{workerId,status:"active",approvalStatus:"approved",approvedAt:serverTimestamp(),updatedAt:serverTimestamp()});toast("Worker approved.");show("owner-request-detail-card",false);await refreshOwnerData();}catch(e){fail(e);}
});
$("owner-reject-request-btn")?.addEventListener("click",async()=>{
  const w=state.selectedRequest;if(!w)return;const reason=value("owner-request-reject-reason");
  try{await updateDoc(doc(db,"users",w.id),{status:"rejected",approvalStatus:"rejected",rejectionReason:reason,updatedAt:serverTimestamp()});toast("Request rejected.");show("owner-request-detail-card",false);await refreshOwnerData();}catch(e){fail(e);}
});
$("owner-toggle-worker-status-btn")?.addEventListener("click",async()=>{
  const w=state.selectedWorker;if(!w)return;const next=w.status==="active"?"inactive":"active";
  try{await updateDoc(doc(db,"users",w.id),{status:next,updatedAt:serverTimestamp()});toast(`Worker ${next}.`);await refreshOwnerData();}catch(e){fail(e);}
});
$("owner-project-form")?.addEventListener("submit",async e=>{
  e.preventDefault();const d=formData(e.currentTarget);
  const assigned=[...$("owner-project-assign-workers-select").selectedOptions].map(o=>o.value);
  const data={title:d.projectTitle,rate:Number(d.projectRate),description:d.projectDescription,status:d.projectStatus,assignedWorkers:assigned,updatedAt:serverTimestamp()};
  try{if(d.projectId)await updateDoc(doc(db,"projects",d.projectId),data);else await addDoc(collection(db,"projects"),{...data,deleted:false,createdAt:serverTimestamp()});e.currentTarget.reset();setValue("owner-project-edit-id","");msg("owner-project-message","Project saved.");await refreshOwnerData();}catch(err){msg("owner-project-message",err.message,true);}
});
$("owner-cancel-project-edit-btn")?.addEventListener("click",()=>{$("owner-project-form").reset();setValue("owner-project-edit-id","");});
$("owner-report-status-filter")?.addEventListener("change",filterReports);
$("owner-report-worker-filter")?.addEventListener("input",filterReports);
$("owner-report-project-filter")?.addEventListener("change",filterReports);
$("owner-report-date-filter")?.addEventListener("change",filterReports);
function filterReports(){let list=state.reports;const s=value("owner-report-status-filter"),w=value("owner-report-worker-filter").toLowerCase(),p=value("owner-report-project-filter"),d=value("owner-report-date-filter");if(s!=="all")list=list.filter(x=>x.status===s);if(w)list=list.filter(x=>(x.workerName+" "+x.workerId).toLowerCase().includes(w));if(p!=="all")list=list.filter(x=>x.projectId===p);if(d)list=list.filter(x=>x.workDate===d);renderRows("owner-reports-tbody",list,x=>`<td>${dateText(x.workDate)}</td><td>${safe(x.workerName||x.workerId)}</td><td>${safe(x.projectName||x.projectId)}</td><td>${x.quantity}</td><td>${money(x.rate)}</td><td>${money(x.earnedAmount)}</td><td>${statusTag(x.status)}</td><td><button data-report="${x.id}">Review</button></td>`,"owner-reports-empty");}
async function reviewReport(status){
  const r=state.selectedReport;if(!r)return;
  const update={status,reviewedAt:serverTimestamp(),reviewedBy:state.user.uid};
  if(status==="rejected")update.rejectionReason=value("owner-report-reject-reason");
  try{
    await runTransaction(db,async tx=>{
      const ref=doc(db,"workReports",r.id),snap=await tx.get(ref);if(!snap.exists())throw new Error("Report not found.");
      const current=snap.data();if(current.status!=="pending")throw new Error("This report has already been reviewed.");
      tx.update(ref,update);
      if(status==="approved"){
        const earnRef=doc(db,"earnings",r.id);
        tx.set(earnRef,{reportId:r.id,workerId:r.workerId,workerName:r.workerName,projectId:r.projectId,projectName:r.projectName,workDate:r.workDate,quantity:r.quantity,rate:r.rate,earnedAmount:r.earnedAmount,status:"approved",createdAt:serverTimestamp()});
      }
    });
    toast(`Report ${status}.`);show("owner-report-detail-card",false);await refreshOwnerData();
  }catch(e){fail(e);}
}
$("owner-approve-report-btn")?.addEventListener("click",()=>reviewReport("approved"));
$("owner-reject-report-btn")?.addEventListener("click",()=>reviewReport("rejected"));
$("owner-payment-form")?.addEventListener("submit",async e=>{
  e.preventDefault();const d=formData(e.currentTarget),w=state.workers.find(x=>x.id===d.workerId);if(!w)return;
  const amount=Number(d.amount);if(!(amount>0))return msg("owner-payment-message","Enter a valid amount.",true);
  try{await addDoc(collection(db,"payments"),{workerId:w.id,workerName:w.fullName,amount,method:d.paymentMethod,paymentDate:d.paymentDate,transactionRef:d.transactionRef,status:"paid",createdAt:serverTimestamp(),createdBy:state.user.uid});e.currentTarget.reset();msg("owner-payment-message","Payment recorded.");await refreshOwnerData();}catch(err){msg("owner-payment-message",err.message,true);}
});
$("owner-withdrawal-status-filter")?.addEventListener("change",()=>renderOwnerLists());
$("owner-approve-withdrawal-btn")?.addEventListener("click",()=>setWithdrawalStatus("approved"));
$("owner-mark-withdrawal-paid-btn")?.addEventListener("click",()=>setWithdrawalStatus("paid"));
$("owner-reject-withdrawal-btn")?.addEventListener("click",()=>setWithdrawalStatus("rejected"));
async function setWithdrawalStatus(status){
  const w=state.selectedWithdrawal;if(!w)return;
  const data={status,updatedAt:serverTimestamp(),processedBy:state.user.uid};
  if(status==="paid"){data.transactionRef=value("owner-withdrawal-utr-input");data.paidDate=value("owner-withdrawal-pay-date-input")||today();if(!data.transactionRef)return toast("Enter UTR / transaction reference.",true);}
  if(status==="rejected"){data.rejectionReason=value("owner-withdrawal-reject-reason");if(!data.rejectionReason)return toast("Enter rejection reason.",true);}
  try{await updateDoc(doc(db,"withdrawals",w.id),data);toast(`Withdrawal ${status}.`);show("owner-withdrawal-process-card",false);await refreshOwnerData();}catch(e){fail(e);}
}
$("owner-training-form")?.addEventListener("submit",e=>saveSimple(e,"trainings",{title:"training-title-input",description:"training-desc-input",url:"training-link-input",status:"training-status-select"},"owner-training-edit-id","owner-training-message"));
$("owner-video-form")?.addEventListener("submit",e=>saveSimple(e,"motivationalVideos",{title:"video-title-input",url:"video-url-input",caption:"video-caption-input",status:"video-status-select"},"owner-video-edit-id","owner-video-message"));
async function saveSimple(e,col,fields,editId,messageId){
  e.preventDefault();const data={};for(const [k,id] of Object.entries(fields))data[k]=value(id);data.updatedAt=serverTimestamp();data.createdBy=state.user.uid;
  try{const id=value(editId);if(id)await updateDoc(doc(db,col,id),data);else await addDoc(collection(db,col),{...data,createdAt:serverTimestamp()});e.currentTarget.reset();setValue(editId,"");msg(messageId,"Saved.");await refreshOwnerData();}catch(err){msg(messageId,err.message,true);}
}
$("owner-settings-form")?.addEventListener("submit",async e=>{
  e.preventDefault();const supportPhone=value("owner-setting-support-phone"),minWithdrawal=Number(value("owner-setting-min-withdrawal"));
  if(minWithdrawal<100)return msg("owner-settings-message","Minimum withdrawal cannot be below ₹100.",true);
  try{await setDoc(doc(db,"settings","app"),{supportPhone,minWithdrawal,updatedAt:serverTimestamp(),updatedBy:state.user.uid},{merge:true});await updateDoc(doc(db,"users",state.user.uid),{supportPhone,minWithdrawal,updatedAt:serverTimestamp()});state.profile={...state.profile,supportPhone,minWithdrawal};msg("owner-settings-message","Settings saved.");}catch(err){msg("owner-settings-message",err.message,true);}
});
$("owner-save-profile-btn")?.addEventListener("click",()=>{});
$("owner-profile-form")?.addEventListener("submit",async e=>{
  e.preventDefault();try{const d=formData(e.currentTarget);await updateDoc(doc(db,"users",state.user.uid),{fullName:d.ownerName,phone:d.ownerPhone,address:d.ownerAddress,updatedAt:serverTimestamp()});state.profile={...state.profile,...d};msg("owner-profile-message","Profile saved.");}catch(err){msg("owner-profile-message",err.message,true);}
});
function renderNotifications(id,list,empty){renderCards(id,list,x=>`<strong>${safe(x.title||"Notification")}</strong><p>${safe(x.message||"")}</p><small>${dateText(x.createdAt)}</small>` ,empty);}
$("owner-mark-all-read-btn")?.addEventListener("click",()=>markAllRead("owner"));
$("worker-mark-all-read-btn")?.addEventListener("click",()=>markAllRead("worker"));
async function markAllRead(role){const list=state.notifications.filter(x=>!x.read);try{await Promise.all(list.map(x=>updateDoc(doc(db,"notifications",x.id),{read:true})));await (role==="owner"?refreshOwnerData():refreshWorkerData());}catch(e){fail(e);}}

async function refreshWorkerData(){
  if(state.role!=="worker")return;
  const uid=state.user.uid;
  const [projects,reports,payments,withdrawals,trainings,videos,notifications,support,settings]=await Promise.all([
    rows("projects",[where("assignedWorkers","array-contains",uid)]),
    rows("workReports",[where("workerId","==",uid)]),
    rows("payments",[where("workerId","==",uid)]),
    rows("withdrawals",[where("workerId","==",uid)]),
    rows("trainings",[where("status","==","published")]),
    rows("motivationalVideos",[where("status","==","published")]),
    rows("notifications",[where("recipientUid","==",uid)]),
    rows("supportRequests",[where("workerId","==",uid)]),
    getDoc(doc(db,"settings","app"))
  ]);
  state.projects=projects.filter(p=>!p.deleted&&p.status==="active");state.reports=reports;state.payments=payments;state.withdrawals=withdrawals;state.trainings=trainings;state.videos=videos;state.notifications=notifications;state.support=support;
  const approved=reports.filter(x=>x.status==="approved").reduce((a,x)=>a+Number(x.earnedAmount||0),0);
  const pending=reports.filter(x=>x.status==="pending").reduce((a,x)=>a+Number(x.earnedAmount||0),0);
  const paid=payments.filter(x=>x.status==="paid").reduce((a,x)=>a+Number(x.amount||0),0);
  const reserved=withdrawals.filter(x=>["pending","approved"].includes(x.status)).reduce((a,x)=>a+Number(x.amount||0),0);
  const balance=Math.max(0,approved-paid-reserved);
  setText("worker-header-welcome",`Welcome, ${state.profile.fullName||"Worker"}`);setText("worker-welcome-heading",`Welcome, ${state.profile.fullName||"Worker"}`);
  setText("worker-total-earnings-value",money(approved+pending));setText("worker-pending-earnings-value",money(pending));setText("worker-available-balance-value",money(balance));setText("worker-completed-work-value",reports.filter(x=>x.status==="approved").reduce((a,x)=>a+Number(x.quantity||0),0));
  setText("worker-earnings-pending-value",money(pending));setText("worker-earnings-approved-value",money(approved));setText("worker-earnings-paid-value",money(paid));setText("worker-earnings-available-value",money(balance));setText("withdrawal-available-balance-hint",money(balance));
  setText("worker-profile-id",state.profile.workerId||"");setText("worker-profile-status",state.profile.status||"");setValue("worker-profile-name",state.profile.fullName);setValue("worker-profile-phone",state.profile.phone);setValue("worker-profile-dob",state.profile.dob);setValue("worker-profile-email",state.user.email);setValue("worker-profile-address",state.profile.address);
  if(state.profile.photoURL){$("worker-profile-photo").src=state.profile.photoURL;$("worker-header-photo").src=state.profile.photoURL;}
  optionList("work-project-select",state.projects,p=>p.title);
  renderCards("worker-projects-list",state.projects,p=>`<strong>${safe(p.title)}</strong><p>${safe(p.description)}</p><p>Commission: ${money(p.rate)} per unit</p>`,"worker-projects-empty");
  renderRows("worker-earnings-tbody",reports,x=>`<td>${dateText(x.workDate)}</td><td>${safe(x.projectName)}</td><td>${x.quantity}</td><td>${money(x.rate)}</td><td>${money(x.earnedAmount)}</td><td>${statusTag(x.status)}</td>`,"worker-earnings-empty");
  renderRows("worker-payment-history-tbody",payments,x=>`<td>${dateText(x.paymentDate)}</td><td>${money(x.amount)}</td><td>${safe(x.method)}</td><td>${safe(x.transactionRef)}</td><td>${statusTag(x.status)}</td>`,"worker-payment-history-empty");
  renderRows("worker-withdrawals-tbody",withdrawals,x=>`<td>${dateText(x.createdAt)}</td><td>${money(x.amount)}</td><td>${safe(x.method)}</td><td>${safe(x.transactionRef||"—")}</td><td>${statusTag(x.status)}</td>`,"worker-withdrawals-empty");
  renderCards("worker-training-list",trainings,x=>`<strong>${safe(x.title)}</strong><p>${safe(x.description)}</p>${x.url?`<a href="${safe(x.url)}" target="_blank" rel="noopener">Open training</a>`:""}`,"worker-training-empty");
  renderCards("worker-dashboard-videos-list",videos,x=>`<strong>${safe(x.title)}</strong><p>${safe(x.caption)}</p><a href="${safe(x.url)}" target="_blank" rel="noopener">Watch video</a>`,"worker-dashboard-videos-empty");
  renderCards("worker-support-tickets-list",support,x=>`<strong>${safe(x.subject)}</strong><p>${safe(x.message)}</p><p>${statusTag(x.status)}</p>${safe(x.reply||"")}`,"worker-support-empty");
  renderNotifications("worker-notifications-list",notifications,"worker-notifications-empty");
  const settingsData=settings.exists()?settings.data():{};
  const phone=settingsData.supportPhone||"";state.settings=settingsData;
  for(const id of ["worker-help-phone-link","worker-support-phone-link"]){if($(id)){ $(id).textContent=phone||"Not configured";$(id).href=phone?`tel:${phone}`:"tel:";}}
  setText("worker-unread-count",notifications.filter(x=>!x.read).length);
}
$("worker-refresh-dashboard-btn")?.addEventListener("click",()=>refreshWorkerData().catch(fail));
$("worker-submit-work-form")?.addEventListener("submit",async e=>{
  e.preventDefault();const d=formData(e.currentTarget),p=state.projects.find(x=>x.id===d.projectId);if(!p)return msg("worker-submit-work-message","Select an assigned active project.",true);
  const quantity=Number(d.workCount),rate=Number(p.rate),earnedAmount=quantity*rate;
  if(!Number.isInteger(quantity)||quantity<1)return msg("worker-submit-work-message","Enter a valid work quantity.",true);
  try{await addDoc(collection(db,"workReports"),{workerId:state.user.uid,workerName:state.profile.fullName,projectId:p.id,projectName:p.title,workDate:d.workDate,quantity,rate,earnedAmount,details:d.workDetails,status:"pending",createdAt:serverTimestamp()});e.currentTarget.reset();msg("worker-submit-work-message","Work submitted for Owner review.");await refreshWorkerData();}catch(err){msg("worker-submit-work-message",err.message,true);}
});
$("worker-profile-form")?.addEventListener("submit",async e=>{
  e.preventDefault();const d=formData(e.currentTarget);try{await updateDoc(doc(db,"users",state.user.uid),{fullName:d.fullName,phone:d.phone,dob:d.dob,address:d.address,updatedAt:serverTimestamp()});state.profile={...state.profile,...d};msg("worker-profile-message","Profile updated.");}catch(err){msg("worker-profile-message",err.message,true);}
});
$("worker-bank-form")?.addEventListener("submit",async e=>{
  e.preventDefault();const d=formData(e.currentTarget);
  if(d.accountNumber!==d.confirmAccountNumber)return msg("worker-bank-message","Account numbers do not match.",true);
  if(!/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/.test(d.ifscCode))return msg("worker-bank-message","Enter a valid IFSC code.",true);
  try{await setDoc(doc(db,"privateWorkerDetails",state.user.uid),{workerId:state.user.uid,accountHolder:d.accountHolder,ifscCode:d.ifscCode.toUpperCase(),accountNumber:d.accountNumber,updatedAt:serverTimestamp()});e.currentTarget.reset();msg("worker-bank-message","Bank details saved securely.");}catch(err){msg("worker-bank-message",err.message,true);}
});
$("withdrawal-method-select")?.addEventListener("change",()=>{
  const bank=value("withdrawal-method-select")==="bank";show("withdrawal-bank-fields",bank);show("withdrawal-upi-fields",!bank);
  ["withdrawal-bank-holder","withdrawal-bank-ifsc","withdrawal-bank-account","withdrawal-bank-confirm"].forEach(id=>{if($(id))$(id).required=bank;});
  if($("withdrawal-upi-id-input"))$("withdrawal-upi-id-input").required=!bank;
});
$("worker-withdrawal-form")?.addEventListener("submit",async e=>{
  e.preventDefault();const d=formData(e.currentTarget),amount=Number(d.amount);
  const approved=state.reports.filter(x=>x.status==="approved").reduce((a,x)=>a+Number(x.earnedAmount||0),0);
  const paid=state.payments.filter(x=>x.status==="paid").reduce((a,x)=>a+Number(x.amount||0),0);
  const reserved=state.withdrawals.filter(x=>["pending","approved"].includes(x.status)).reduce((a,x)=>a+Number(x.amount||0),0);
  const available=Math.max(0,approved-paid-reserved),minimum=Number(state.settings?.minWithdrawal||state.profile?.minWithdrawal||100);
  if(amount<minimum||amount>available)return msg("worker-withdrawal-message",`Amount must be between ${money(minimum)} and ${money(available)}.`,true);
  const bank=d.method==="bank";
  if(bank&&d.bankAccount!==d.bankConfirm)return msg("worker-withdrawal-message","Bank account numbers do not match.",true);
  if(bank&&!/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/.test(d.bankIfsc))return msg("worker-withdrawal-message","Enter a valid IFSC code.",true);
  const details=bank?{bankHolder:d.bankHolder,bankIfsc:d.bankIfsc.toUpperCase(),bankAccount:d.bankAccount}:{upiId:d.upiId};
  try{await addDoc(collection(db,"withdrawals"),{workerId:state.user.uid,workerName:state.profile.fullName,amount,method:d.method,...details,status:"pending",createdAt:serverTimestamp()});e.currentTarget.reset();msg("worker-withdrawal-message","Withdrawal request submitted.");await refreshWorkerData();}catch(err){msg("worker-withdrawal-message",err.message,true);}
});
$("worker-support-form")?.addEventListener("submit",async e=>{
  e.preventDefault();const d=formData(e.currentTarget);try{await addDoc(collection(db,"supportRequests"),{workerId:state.user.uid,workerName:state.profile.fullName,subject:d.subject,message:d.message,status:"open",createdAt:serverTimestamp()});e.currentTarget.reset();msg("worker-support-message","Support request submitted.");await refreshWorkerData();}catch(err){msg("worker-support-message",err.message,true);}
});
$("worker-password-change-form")?.addEventListener("submit",async e=>{
  e.preventDefault();const a=value("worker-new-password"),b=value("worker-confirm-new-password");
  if(a.length<6||a!==b)return msg("worker-settings-message","Passwords must match and contain at least 6 characters.",true);
  try{await updatePassword(state.user,a);e.currentTarget.reset();msg("worker-settings-message","Password updated.");}catch(err){msg("worker-settings-message",err.message,true);}
});
$("owner-photo-input")?.addEventListener("change",()=>toast("Owner photo upload needs Firebase Storage setup."));
$("worker-photo-input")?.addEventListener("change",()=>toast("Worker photo upload needs Firebase Storage setup."));
$("confirm-cancel-btn")?.addEventListener("click",()=>$("confirm-dialog")?.close());
$("confirm-ok-btn")?.addEventListener("click",()=>$("confirm-dialog")?.close());
if($("payment-date-input"))$("payment-date-input").value=today();
if($("work-date-input"))$("work-date-input").value=today();
if($("owner-withdrawal-pay-date-input"))$("owner-withdrawal-pay-date-input").value=today();
go("opening-screen");

// MTS_VIDEO_SECTION_V1
function toEmbedUrl(u=''){const m=String(u).match(/(?:youtu\.be\/|v=|shorts\/)([A-Za-z0-9_-]{6,})/);return m?`https://www.youtube.com/embed/${m[1]}`:u;}
function ensureOwnerVideoSection(){return;}
function renderOwnerMotivationalVideos(){return;}


// MTS_OWNER_SHELL_V2
function mtsAmt(obj) {
  return Number(obj?.earnedAmount ?? obj?.amount ?? obj?.earning ?? 0) || 0;
}
function mtsINR(n) {
  return "₹" + Number(n || 0).toLocaleString("en-IN");
}
function mtsSyncOwnerUI() {
  const dash = document.getElementById("owner-dashboard-screen");
  if (!dash || dash.classList.contains("hidden")) return;

  let shell = document.getElementById("mts-owner-shell");
  if (!shell) {
    shell = document.createElement("div");
    shell.id = "mts-owner-shell";
    shell.className = "mts-shell";
    shell.innerHTML = `
      <header class="mts-top-bar">
        <div class="mts-top-left">
          <button type="button" class="mts-icon-btn" id="mts-menu-btn">☰</button>
          <div class="mts-title">Owner Dashboard <span>👑</span></div>
        </div>
        <button type="button" class="mts-icon-btn" id="mts-notif-btn">🔔</button>
      </header>
      <section class="mts-profile-card">
        <div class="mts-avatar-wrap">
          <div class="mts-avatar" id="mts-av">A</div>
          <span class="mts-online-dot"></span>
        </div>
        <div style="flex:1;min-width:0;">
          <div id="mts-name" style="font-size:20px;font-weight:800;">Admin</div>
          <div class="mts-role-sub" id="mts-sub">Owner / Founder</div>
          <div class="mts-online-text">● Online</div>
        </div>
      </section>
      <section class="mts-stats-strip">
        <div class="mts-stat-item"><div class="mts-stat-lbl">Today Earnings</div><div class="mts-stat-val" id="mts-today">₹0</div></div>
        <div class="mts-stat-item"><div class="mts-stat-lbl">Total Workers</div><div class="mts-stat-val" id="mts-w">0</div></div>
        <div class="mts-stat-item"><div class="mts-stat-lbl">Total Earnings</div><div class="mts-stat-val" id="mts-e">₹0</div></div>
      </section>
      <section class="mts-card" style="padding:12px 14px;display:flex;justify-content:space-between;align-items:center;">
        <div>
          <div style="font-size:12px;color:#64748b;font-weight:600;">Paid Amount</div>
          <div id="mts-p" style="font-size:18px;font-weight:800;color:#15803d;">₹0</div>
        </div>
        <button type="button" class="mts-link-btn" data-j="payouts">Manage Payouts →</button>
      </section>
      <section class="mts-menu-grid">
        <button type="button" class="mts-tile t-blue" data-j="workers"><span class="ico">👥</span><span>Manage Workers</span></button>
        <button type="button" class="mts-tile t-green" data-j="projects"><span class="ico">💼</span><span>Manage Projects</span></button>
        <button type="button" class="mts-tile t-purple" data-j="offers"><span class="ico">🏢</span><span>Companies & Offers</span></button>
        <button type="button" class="mts-tile t-orange" data-j="reports"><span class="ico">📊</span><span>View Reports</span></button>
        <button type="button" class="mts-tile t-cyan" data-j="payouts"><span class="ico">👛</span><span>Payments & Payouts</span></button>
        <button type="button" class="mts-tile t-pink" data-j="settings"><span class="ico">⚙️</span><span>Settings</span></button>
      </section>
      <section class="mts-card">
        <div class="mts-card-head">
          <strong style="font-size:17px;">Recent Activities</strong>
          <button type="button" class="mts-link-btn" data-j="reports">View All →</button>
        </div>
        <div id="mts-recent"></div>
      </section>
      <div id="mts-legacy-host"></div>
      <nav class="mts-bottom-nav">
        <button type="button" class="mts-nav-btn active" data-j="home"><span>🏠</span><span>Home</span></button>
        <button type="button" class="mts-nav-btn" data-j="workers"><span>👥</span><span>Workers</span></button>
        <button type="button" class="mts-nav-btn" data-j="reports"><span>📊</span><span>Reports</span></button>
        <button type="button" class="mts-nav-btn" data-j="settings"><span>⚙️</span><span>Settings</span></button>
      </nav>
    `;
    const host = shell.querySelector("#mts-legacy-host");
    Array.from(dash.children).forEach(c => { if (c !== shell) host.appendChild(c); });
    dash.appendChild(shell);
    const vidSec = document.getElementById("owner-videos-section");
    if (vidSec) { vidSec.className = "mts-card"; host.before(vidSec); }
    shell.addEventListener("click", e => {
      const b = e.target.closest("[data-j]");
      if (!b) return;
      const j = b.dataset.j;
      shell.querySelectorAll(".mts-nav-btn").forEach(btn => btn.classList.toggle("active", btn === b));

      const sections = Array.from(dash.querySelectorAll("[id^=\"owner-\"][id$=\"-section\"]"));
      if (j === "home") {
        sections.forEach(sec => { sec.classList.add("hidden"); sec.classList.remove("active"); });
        const ov = document.getElementById("owner-overview-section");
        if (ov) { ov.classList.remove("hidden"); ov.classList.add("active"); }
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      const mapByKey = {
        workers: ["owner-workers-section"],
        projects: ["owner-projects-section"],
        offers: ["owner-projects-section", "owner-requests-section"],
        reports: ["owner-reports-section"],
        payouts: ["owner-payments-section", "owner-withdrawals-section"],
        withdrawals: ["owner-withdrawals-section", "owner-payments-section"],
        settings: ["owner-settings-section", "owner-profile-section"]
      };

      const targetIds = mapByKey[j] || [`owner-${j}-section`];
      const primaryId = targetIds.find(id => document.getElementById(id));
      if (!primaryId) return;

      sections.forEach(sec => {
        const match = targetIds.includes(sec.id);
        sec.classList.toggle("hidden", !match);
        sec.classList.toggle("active", match);
      });

      const el = document.getElementById(primaryId);
      if (state.role === "owner" && typeof refreshOwnerData === "function") {
        refreshOwnerData().catch(fail);
      }
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  const u = state.profile || state.user || {};
  const name = u.fullName || u.name || "Gangadhar";
  const av = document.getElementById("mts-av");
  if (u.photoURL) {
    av.innerHTML = `<img src="${safe(u.photoURL)}" alt="${safe(name)}" style="width:100%;height:100%;border-radius:50%;object-fit:cover;" />`;
  } else {
    av.textContent = (name || "G").trim().slice(0, 1).toUpperCase();
  }
  document.getElementById("mts-name").textContent = name;
  document.getElementById("mts-sub").textContent = u.email || "Owner / Founder";

  const activeWorkers = (state.workers || []).filter(w => w.status === "active");
  const approvedReports = (state.reports || []).filter(r => r.status === "approved");
  const tKey = today();

  const todayEarn = approvedReports
    .filter(r => (r.workDate || "") === tKey)
    .reduce((s, r) => s + mtsAmt(r), 0);
  const totalEarn = approvedReports.reduce((s, r) => s + mtsAmt(r), 0);
  const paidAmt = (state.payments || [])
    .filter(x => x.status !== "void")
    .reduce((s, x) => s + Number(x.amount || 0), 0);

  document.getElementById("mts-today").textContent = mtsINR(todayEarn);
  document.getElementById("mts-w").textContent = String(activeWorkers.length);
  document.getElementById("mts-e").textContent = mtsINR(totalEarn);
  document.getElementById("mts-p").textContent = mtsINR(paidAmt);

  const rec = document.getElementById("mts-recent");
  const items = [
    ...activeWorkers.slice(0, 2).map(w => ["+", "Active Worker", w.fullName || w.email || "Worker"]),
    ...approvedReports.slice(0, 2).map(r => ["₹", "Approved Work", `${r.workerName || ""} · ${mtsINR(mtsAmt(r))}`]),
    ...(state.payments || []).filter(x => x.status !== "void").slice(0, 2).map(p => ["✓", "Payment Sent", `${p.workerName || ""} · ${mtsINR(p.amount)}`])
  ].slice(0, 4);
  rec.innerHTML = items.length
    ? items.map(i => `<div class="mts-activity-row"><div class="mts-activity-ico">${i[0]}</div><div><div style="font-weight:700;font-size:13px;">${safe(i[1])}</div><div style="font-size:12px;color:#64748b;">${safe(i[2])}</div></div></div>`).join("")
    : `<div style="font-size:13px;color:#64748b;">No recent activities yet.</div>`;
}
setInterval(mtsSyncOwnerUI, 1200);
/* MTS_WORKER_FLOW_V1 */
(() => {
  const loginForm = document.getElementById("worker-login-form");
  const regForm = document.getElementById("worker-register-form");
  const showLoginBtn = document.getElementById("worker-show-login-btn");
  const showRegBtn = document.getElementById("worker-show-register-btn");
  const authMsg = document.getElementById("worker-auth-message");

  function setAuthMode(mode) {
    const isReg = mode === "register";
    regForm?.classList.toggle("hidden", !isReg);
    loginForm?.classList.toggle("hidden", isReg);
    showRegBtn?.classList.toggle("active", isReg);
    showLoginBtn?.classList.toggle("active", !isReg);
    if (authMsg) authMsg.textContent = "";
  }

  showLoginBtn?.addEventListener("click", () => setAuthMode("login"));
  showRegBtn?.addEventListener("click", () => setAuthMode("register"));

  document.querySelectorAll("[data-worker-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.workerTab;
      document.querySelectorAll("[data-worker-tab]").forEach((b) => {
        b.classList.toggle("active", b === btn);
      });
      document.querySelectorAll("#worker-dashboard-screen .worker-panel").forEach((panel) => {
        panel.classList.toggle("hidden", panel.id !== `worker-tab-${tab}`);
      });
    });
  });
})();


/* Unified extra login handlers disabled */


/* safe-opening-and-owner-nav */
(() => {
  const dismissOpening = () => {
    window.__mtsOpeningDismissed = true;
    if (window.__mtsSplashTimer) clearTimeout(window.__mtsSplashTimer);
    const op = document.getElementById("opening-screen");
    if (op) {
      op.classList.remove("active");
      op.classList.add("hidden");
      op.style.setProperty("display", "none", "important");
      op.style.setProperty("pointer-events", "none", "important");
    }
    const target = "owner-login-screen";
    if (typeof go === "function") go(target);
    const el = document.getElementById(target);
    if (el) { el.classList.remove("hidden"); el.classList.add("active"); el.style.removeProperty("display"); }
  };
  window.__mtsDismissOpening = dismissOpening;
  const arm = () => {
    clearTimeout(window.__mtsSplashTimer);
    window.__mtsSplashTimer = setTimeout(dismissOpening, 1800);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", arm, { once: true });
  else arm();
  document.addEventListener("click", (e) => { if (e.target.closest("#opening-screen")) dismissOpening(); }, true);
})();

/* OWNER_UNIFIED_PHOTO_WIRING */
(() => {
  const routes = {
    "manage-workers": "owner-workers-section",
    "workers": "owner-workers-section",
    "manage-projects": "owner-projects-section",
    "projects": "owner-projects-section",
    "companies": "owner-projects-section",
    "offers": "owner-projects-section",
    "view-reports": "owner-reports-section",
    "reports": "owner-reports-section",
    "payment": "owner-withdrawals-section",
    "payouts": "owner-withdrawals-section",
    "withdrawals": "owner-withdrawals-section",
    "motivational": "owner-videos-section",
    "videos": "owner-videos-section",
    "settings": "owner-settings-section"
  };

  function openOwnerSection(targetId) {
    const dash = document.getElementById("owner-dashboard-screen");
    if (!dash || !targetId) return;
    const sec = document.getElementById(targetId);
    if (!sec) return;

    dash.querySelectorAll(".dashboard-section").forEach((s) => {
      const isTarget = s === sec;
      s.classList.toggle("hidden", !isTarget);
      s.classList.toggle("active", isTarget);
      s.classList.toggle("owner-active-view", isTarget);
      s.style.display = isTarget ? "block" : "none";
    });

    if (typeof refreshOwnerData === "function") {
      Promise.resolve(refreshOwnerData()).catch(() => {});
    }
    sec.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  document.addEventListener("click", (e) => {
    const dash = document.getElementById("owner-dashboard-screen");
    if (!dash || dash.classList.contains("hidden")) return;
    const btn = e.target.closest(
      "button, [role=button], .mts-tile, .mgmt-card, .nav-item, .mts-nav-btn"
    );
    if (!btn || !dash.contains(btn)) return;

    const explicit = btn.dataset.ownerSection || btn.dataset.target || btn.dataset.section;
    if (explicit) {
      const mapped = explicit === "owner-motivational-videos-section" ? "owner-videos-section" : explicit;
      if (document.getElementById(mapped)) {
        openOwnerSection(mapped);
        return;
      }
    }

    const kt = [btn.id || "", btn.className || "", btn.textContent || ""].join(" ").toLowerCase();
    for (const [k, secId] of Object.entries(routes)) {
      if (kt.includes(k)) {
        openOwnerSection(secId);
        return;
      }
    }
  });
})();

/* MTS_ADD_PHOTO_AND_VIDEOS_V1 */
(() => {
  const MAX_MB = 1.5;
  function bindOwnerExtras() {
    const dash = document.getElementById("owner-dashboard-screen");
    if (!dash) return;
    if (!document.getElementById("owner-photo-input")) {
      const inp = document.createElement("input");
      inp.type = "file";
      inp.accept = "image/*";
      inp.id = "owner-photo-input";
      inp.style.display = "none";
      dash.appendChild(inp);
    }
    const prof = dash.querySelector(".mts-profile-card, .owner-profile-card, [id*=\"profile\"]");
    if (prof && !document.getElementById("mts-photo-upload-btn")) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = "mts-photo-upload-btn";
      btn.textContent = "Upload Photo";
      btn.style.cssText = "margin-left:auto;padding:6px 10px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;color:#0f172a;font-size:12px;font-weight:700;cursor:pointer;";
      btn.addEventListener("click", () => document.getElementById("owner-photo-input")?.click());
      prof.appendChild(btn);
    }
    const inp = document.getElementById("owner-photo-input");
    if (inp && !inp.dataset.mtsBound) {
      inp.dataset.mtsBound = "1";
      inp.addEventListener("change", () => {
        const file = inp.files && inp.files[0];
        if (!file) return;
        if (file.size > MAX_MB * 1024 * 1024) {
          toast("Photo 1.5 MB se kam rakhein.");
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || "");
          try { localStorage.setItem("mts_owner_photo_v1", dataUrl); } catch (_) {}
          applySavedPhoto(dataUrl);
          toast("Profile photo update ho gayi.");
        };
        reader.readAsDataURL(file);
      });
    }
    const saved = (() => { try { return localStorage.getItem("mts_owner_photo_v1") || ""; } catch (_) { return ""; } })();
    if (saved) applySavedPhoto(saved);

    if (typeof ensureOwnerVideoSection === "function") ensureOwnerVideoSection();
    const vidSec = document.getElementById("owner-videos-section");
    if (vidSec) {
      vidSec.classList.remove("hidden");
      vidSec.style.display = "block";
    }
    const nav = dash.querySelector(".mts-bottom-nav, nav");
    if (nav && !nav.querySelector("[data-mts-vid-tab]")) {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.mtsVidTab = "1";
      b.innerHTML = "<span>🎬</span><span>Videos</span>";
      b.style.cssText = "border:0;background:transparent;font-size:12px;color:#475569;display:flex;flex-direction:column;align-items:center;gap:2px;";
      b.addEventListener("click", () => {
        const sec = document.getElementById("owner-videos-section");
        if (sec) {
          sec.classList.remove("hidden");
          sec.style.display = "block";
          sec.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
      nav.appendChild(b);
    }
  }
  function applySavedPhoto(src) {
    if (!src) return;
    document.querySelectorAll("#mts-av, .mts-avatar, #owner-avatar-preview, .owner-avatar img").forEach(el => {
      if (el.tagName === "IMG") { el.src = src; }
      else { el.innerHTML = `<img src="${src}" alt="Gangadhar" style="width:100%;height:100%;border-radius:50%;object-fit:cover;" />`; }
    });
  }
  setInterval(bindOwnerExtras, 1200);
  if (document.readyState !== "loading") bindOwnerExtras();
  else document.addEventListener("DOMContentLoaded", bindOwnerExtras);
})();

/* MTS_PHOTO_VID_FORCE_V2 */
(() => {
  const MAX_MB = 1.5;
  function applySavedPhoto(src) {
    if (!src) return;
    document.querySelectorAll("#mts-av, .mts-avatar, #owner-avatar-preview, .owner-avatar img, [id*=\"owner-avatar\"], [class*=\"owner-avatar\"]").forEach(el => {
      if (el.tagName === "IMG") {
        el.src = src;
      } else {
        el.innerHTML = `<img src="${src}" alt="Gangadhar" style="width:56px;height:56px;border-radius:50%;object-fit:cover;" />`;
      }
    });
    const prev = document.getElementById("mts-owner-photo-thumb");
    if (prev) prev.src = src;
  }

  function forceOwnerExtras() {
    const dash = document.getElementById("owner-dashboard-screen");
    if (!dash) return;

    if (!document.getElementById("owner-photo-input")) {
      const inp = document.createElement("input");
      inp.type = "file";
      inp.accept = "image/*";
      inp.id = "owner-photo-input";
      inp.style.display = "none";
      dash.appendChild(inp);
    }

    let bar = document.getElementById("mts-owner-extras-bar");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "mts-owner-extras-bar";
      bar.style.cssText = "display:flex;align-items:center;gap:10px;padding:10px 12px;margin:10px 0;border-radius:12px;background:#f8fafc;border:1px solid #cbd5e1;";
      bar.innerHTML = `
        <img id="mts-owner-photo-thumb" alt="Gangadhar" style="width:44px;height:44px;border-radius:50%;object-fit:cover;background:#e2e8f0;" />
        <div style="flex:1;min-width:0;">
          <div style="font-weight:700;color:#0f172a;font-size:14px;">Gangadhar</div>
          <div style="font-size:12px;color:#475569;">Profile Photo</div>
        </div>
        <button type="button" id="mts-photo-upload-btn" style="padding:7px 12px;border-radius:8px;border:1px solid #0f172a;background:#0f172a;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">Upload Photo</button>
        
      `;
      dash.insertBefore(bar, dash.firstChild);

      bar.querySelector("#mts-photo-upload-btn")?.addEventListener("click", () => {
        document.getElementById("owner-photo-input")?.click();
      });
      bar.querySelector("#mts-jump-videos-btn")?.addEventListener("click", () => {
        const sec = document.getElementById("owner-videos-section");
        if (sec) {
          sec.classList.remove("hidden");
          sec.style.display = "block";
          sec.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    }

    const inp = document.getElementById("owner-photo-input");
    if (inp && !inp.dataset.mtsForceBound) {
      inp.dataset.mtsForceBound = "1";
      inp.addEventListener("change", () => {
        const file = inp.files && inp.files[0];
        if (!file) return;
        if (file.size > MAX_MB * 1024 * 1024) {
          if (typeof toast === "function") toast("Photo 1.5 MB se kam rakhein.");
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || "");
          try { localStorage.setItem("mts_owner_photo_v1", dataUrl); } catch (_) {}
          applySavedPhoto(dataUrl);
          if (typeof toast === "function") toast("Profile photo update ho gayi.");
        };
        reader.readAsDataURL(file);
      });
    }

    const saved = (() => {
      try { return localStorage.getItem("mts_owner_photo_v1") || ""; } catch (_) { return ""; }
    })();
    if (saved) applySavedPhoto(saved);

    if (typeof ensureOwnerVideoSection === "function") {
      ensureOwnerVideoSection();
    }
    const vidSec = document.getElementById("owner-videos-section");
    if (vidSec) {
      vidSec.classList.remove("hidden");
      vidSec.style.display = "block";
      if (vidSec.parentElement !== dash) dash.appendChild(vidSec);
    }
  }

  setInterval(forceOwnerExtras, 1000);
  if (document.readyState !== "loading") forceOwnerExtras();
  else document.addEventListener("DOMContentLoaded", forceOwnerExtras);
})();

/* MTS_PRODUCTS_SWAP_V1 */
(() => {
  if (typeof window.__mtsProductsUnlocked === "undefined") window.__mtsProductsUnlocked = false;
  const STORAGE_KEY = "mts_products_catalog_v1";
  const DEFAULT_PRODUCTS = [
    {
      id: "ebook-mobile-skills",
      title: "मोबाइल से डिजिटल स्किल्स कैसे सीखें (PDF eBook)",
      price: "199",
      desc: "लेखक: गंगाधर — मोबाइल से काम, कंटेंट और डिजिटल स्किल्स की प्रैक्टिकल गाइड।",
      buyUrl: ""
    }
  ];

  function loadProducts() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (Array.isArray(parsed) && parsed.length) return parsed;
    } catch (_) {}
    return DEFAULT_PRODUCTS.slice();
  }

  function saveProducts(list) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); } catch (_) {}
  }

  function hidePayoutUI() {
    const keywords = ["payment", "payout", "withdrawal", "withdraw"];
    document.querySelectorAll("section, [id], button, a").forEach(el => {
      const id = (el.id || "").toLowerCase();
      const sec = (el.dataset && (el.dataset.ownerSection || el.dataset.workerSection || "")).toLowerCase();
      const txt = (el.textContent || "").trim().toLowerCase();
      const isMatch =
        keywords.some(k => id.includes(k) || sec.includes(k)) ||
        (el.tagName === "BUTTON" && txt.length <= 28 && keywords.some(k => txt.includes(k)));
      if (isMatch && !el.closest("#mts-products-section")) {
        el.dataset.mtsHiddenPayout = "1";
        el.style.setProperty("display", "none", "important");
      }
    });
  }

  function renderProductsGrid(container, isOwner) {
    const list = loadProducts();
    container.innerHTML = list.map((p, idx) => `
      <div style="border:1px solid #cbd5e1;border-radius:12px;padding:12px;background:#fff;display:grid;gap:6px;">
        <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
          <strong style="font-size:14px;color:#0f172a;">${p.title}</strong>
          <span style="font-weight:700;color:#0f172a;">₹${p.price}</span>
        </div>
        <div style="font-size:12px;color:#475569;">${p.desc || ""}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px;">
          <button type="button" data-mts-buy="${idx}" style="padding:7px 12px;border-radius:8px;border:0;background:#16a34a;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">Buy</button>
          ${isOwner ? `<button type="button" data-mts-del-prod="${idx}" style="padding:7px 10px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;color:#0f172a;font-size:12px;cursor:pointer;">Remove</button>` : ""}
        </div>
      </div>
    `).join("");
  }

  function ensureProductsSection() {
    const screens = [
      document.getElementById("owner-dashboard-screen"),
      document.getElementById("worker-dashboard-screen")
    ].filter(Boolean);

    screens.forEach(screen => {
      const isOwner = screen.id === "owner-dashboard-screen";
      let sec = screen.querySelector(".mts-products-section");
      if (!sec) {
        sec = document.createElement("section");
        sec.id = isOwner ? "owner-products-section" : "worker-products-section";
        sec.className = "mts-products-section dashboard-section";
        sec.style.cssText = "margin:12px 0;padding:12px;border-radius:12px;border:1px solid #cbd5e1;background:#f8fafc;display:grid;gap:10px;";
        sec.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <strong style="font-size:15px;color:#0f172a;">Products</strong>
            ${isOwner ? `<button type="button" data-mts-toggle-prod-form style="padding:6px 10px;border-radius:8px;border:1px solid #0f172a;background:#0f172a;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">+ Add Product</button>` : ""}
          </div>
          ${isOwner ? `
            <form data-mts-prod-form class="hidden" style="display:grid;gap:8px;">
              <input type="text" name="title" placeholder="Product name" required style="padding:8px;border-radius:8px;border:1px solid #cbd5e1;" />
              <input type="number" name="price" placeholder="Price (INR)" required style="padding:8px;border-radius:8px;border:1px solid #cbd5e1;" />
              <input type="text" name="desc" placeholder="Short description" style="padding:8px;border-radius:8px;border:1px solid #cbd5e1;" />
              <input type="url" name="buyUrl" placeholder="Optional Buy / Payment link" style="padding:8px;border-radius:8px;border:1px solid #cbd5e1;" />
              <button type="submit" style="padding:8px 12px;border-radius:8px;border:0;background:#0f172a;color:#fff;font-weight:700;cursor:pointer;">Save Product</button>
            </form>
          ` : ""}
          <div class="mts-products-grid" style="display:grid;gap:8px;"></div>
        `;
        screen.appendChild(sec);

        const form = sec.querySelector("[data-mts-prod-form]");
        sec.querySelector("[data-mts-toggle-prod-form]")?.addEventListener("click", () => {
          form?.classList.toggle("hidden");
        });
        form?.addEventListener("submit", e => {
          e.preventDefault();
          const fd = new FormData(form);
          const next = loadProducts();
          next.unshift({
            id: "prod-" + Date.now(),
            title: String(fd.get("title") || "").trim(),
            price: String(fd.get("price") || "0").trim(),
            desc: String(fd.get("desc") || "").trim(),
            buyUrl: String(fd.get("buyUrl") || "").trim()
          });
          saveProducts(next);
          form.reset();
          form.classList.add("hidden");
          renderProductsGrid(sec.querySelector(".mts-products-grid"), isOwner);
          if (typeof toast === "function") toast("Product added.");
        });

        sec.addEventListener("click", e => {
          const t = e.target;
          const list = loadProducts();
          if (t.dataset && t.dataset.mtsBuy !== undefined) {
            const item = list[Number(t.dataset.mtsBuy)];
            if (!item) return;
            try {
              const orders = JSON.parse(localStorage.getItem("mts_product_orders_v1") || "[]");
              orders.unshift({ ...item, orderedAt: new Date().toISOString() });
              localStorage.setItem("mts_product_orders_v1", JSON.stringify(orders));
            } catch (_) {}
            if (item.buyUrl) {
              window.open(item.buyUrl, "_blank", "noopener");
            } else {
              const msg = encodeURIComponent(`Namaste, mujhe product buy karna hai: ${item.title} (₹${item.price})`);
              window.open(`https://wa.me/?text=${msg}`, "_blank", "noopener");
            }
          } else if (t.dataset && t.dataset.mtsDelProd !== undefined) {
            list.splice(Number(t.dataset.mtsDelProd), 1);
            saveProducts(list);
            renderProductsGrid(sec.querySelector(".mts-products-grid"), isOwner);
          }
        });
      }

      const grid = sec.querySelector(".mts-products-grid");
      if (grid && !grid.dataset.mtsRendered) {
        grid.dataset.mtsRendered = "1";
        renderProductsGrid(grid, isOwner);
      }

      const nav = screen.querySelector(".mts-bottom-nav, nav");
      if (nav && !nav.querySelector("[data-mts-products-tab]")) {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.mtsProductsTab = "1";
        b.innerHTML = "<span>🛍️</span><span>Products</span>";
        b.style.cssText = "border:0;background:transparent;font-size:12px;color:#0f172a;display:flex;flex-direction:column;align-items:center;gap:2px;font-weight:700;";
        b.addEventListener("click", () => {
          sec.classList.remove("hidden");
          sec.style.display = "grid";
          sec.scrollIntoView({ behavior: "smooth", block: "start" });
        });
        nav.appendChild(b);
      }
    });
  }

  function syncProductsSwap() {
    hidePayoutUI();
    const sec = document.getElementById("owner-products-section") || document.getElementById("worker-products-section");
      if (!window.__mtsProductsUnlocked) {
        if (sec) { sec.classList.add("hidden"); sec.style.setProperty("display", "none", "important"); }
        return;
      }
      ensureProductsSection();
  }

  setInterval(syncProductsSwap, 1200);
  if (document.readyState !== "loading") syncProductsSwap();
  else document.addEventListener("DOMContentLoaded", syncProductsSwap);
})();

/* MTS_NAV_PRODUCTS_V3 */
(() => {
  const payKeys = ["payment", "payout", "withdrawal", "withdraw"];

  function patchMenus() {
    document.querySelectorAll("#owner-nav-menu .nav-item, #worker-nav-menu .nav-item").forEach(item => {
      const secKey = (item.dataset.ownerSection || item.dataset.workerSection || "").toLowerCase();
      const txt = (item.textContent || "").trim().toLowerCase();
      if (payKeys.some(k => secKey.includes(k) || txt.includes(k))) {
        item.dataset.mtsProductNav = "1";
        item.textContent = "Products";
      }
    });

    [
      "owner-payment-form",
      "owner-payment-history-tbody",
      "owner-withdrawals-tbody",
      "owner-withdrawal-process-card",
      "worker-withdrawal-form",
      "worker-withdrawals-tbody"
    ].forEach(id => {
      const el = document.getElementById(id);
      const box = el ? (el.closest("section, .card, .dashboard-section") || el) : null;
      if (box && !box.closest(".mts-products-section")) {
        box.style.setProperty("display", "none", "important");
      }
    });
  }

  document.addEventListener("click", e => {
    const item = e.target.closest("#owner-nav-menu .nav-item, #worker-nav-menu .nav-item");
    if (!item || !item.dataset.mtsProductNav) return;
    e.preventDefault();
    e.stopPropagation();

    const isOwner = Boolean(item.closest("#owner-nav-menu"));
    const screen = document.getElementById(isOwner ? "owner-dashboard-screen" : "worker-dashboard-screen");
    const menu = document.getElementById(isOwner ? "owner-nav-menu" : "worker-nav-menu");
    if (menu) menu.classList.add("hidden");

    const prodSec = document.getElementById(isOwner ? "owner-products-section" : "worker-products-section");
    if (screen && prodSec) {
      screen.querySelectorAll("section.dashboard-section, [data-owner-section], [data-worker-section]").forEach(sec => {
        if (sec !== prodSec && !sec.id.includes("videos") && !sec.id.includes("extras")) {
          sec.style.setProperty("display", "none", "important");
        }
      });
      prodSec.classList.remove("hidden");
      prodSec.style.setProperty("display", "grid", "important");
      prodSec.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, true);

  setInterval(patchMenus, 1000);
  if (document.readyState !== "loading") patchMenus();
  else document.addEventListener("DOMContentLoaded", patchMenus);
})();

/* MTS_PRODUCTS_HARD_V4 */
(() => {
  const sync = () => {
    try {
      document.querySelectorAll("#owner-nav-menu .nav-item, #worker-nav-menu .nav-item, .mgmt-card").forEach(el => {
        const sec = ((el.dataset && (el.dataset.ownerSection || el.dataset.workerSection)) || "").toLowerCase();
        if (sec.includes("payment") || sec.includes("withdrawal")) {
          el.dataset.ownerSection = el.dataset.ownerSection ? "owner-products-section" : el.dataset.ownerSection;
          el.dataset.workerSection = el.dataset.workerSection ? "worker-products-section" : el.dataset.workerSection;
          const lbl = el.querySelector(".mgmt-label");
          if (lbl) lbl.textContent = "Products";
          else if (!el.querySelector("svg, img")) el.textContent = "Products";
        }
      });
      ["owner-payment-form", "owner-withdrawal-process-card", "worker-withdrawal-form"].forEach(id => {
        const el = document.getElementById(id);
        const card = el && (el.closest(".card, section") || el);
        if (card) card.style.setProperty("display", "none", "important");
      });
      ["owner-dashboard-screen", "worker-dashboard-screen"].forEach(id => {
        const screen = document.getElementById(id);
        const prod = screen && screen.querySelector(".mts-products-section");
        if (prod) {
          prod.classList.remove("hidden");
          prod.style.setProperty("display", "grid", "important");
        }
      });
    } catch (_) {}
  };
  new MutationObserver(sync).observe(document.documentElement, { childList: true, subtree: true });
  setInterval(sync, 1500);
  sync();
})();

/* MTS_CLEAN_PRODUCTS_V6 */
(() => {
  const ITEMS = [
    { title: "मोबाइल से डिजिटल स्किल्स कैसे सीखें (PDF eBook)", price: "199", desc: "लेखक: गंगाधर" }
  ];
  function mountProducts() {
    ["owner-dashboard-screen", "worker-dashboard-screen"].forEach(id => {
      const screen = document.getElementById(id);
      if (!screen) return;
      const isOwner = id === "owner-dashboard-screen";
      const secId = isOwner ? "owner-products-section" : "worker-products-section";
      let sec = document.getElementById(secId);
      if (!sec) {
        sec = document.createElement("section");
        sec.id = secId;
        sec.className = "dashboard-section hidden";
        sec.style.cssText = "margin:12px 0;padding:12px;border-radius:12px;border:1px solid #cbd5e1;background:#f8fafc;display:grid;gap:10px;";
        sec.innerHTML = '<strong style="font-size:15px;color:#0f172a;">Products</strong>' + ITEMS.map(p =>
          '<div style="border:1px solid #cbd5e1;border-radius:10px;padding:10px;background:#fff;display:flex;justify-content:space-between;align-items:center;gap:8px;">' +
          '<div><div style="font-weight:700;color:#0f172a;">' + p.title + ' — ₹' + p.price + '</div><div style="font-size:12px;color:#475569;">' + p.desc + '</div></div>' +
          '<a href="https://wa.me/?text=' + encodeURIComponent("Namaste, mujhe buy karna hai: " + p.title + " (₹" + p.price + ")") + '" target="_blank" rel="noopener" style="padding:7px 12px;border-radius:8px;background:#16a34a;color:#fff;font-weight:700;text-decoration:none;font-size:12px;">Buy</a>' +
          '</div>'
        ).join("");
        screen.appendChild(sec);
      }
      ["payments", "payment-history", "withdrawals"].forEach(k => {
        const old = document.getElementById((isOwner ? "owner-" : "worker-") + k + "-section");
        if (old) old.style.setProperty("display", "none", "important");
      });
    });
  }
  document.addEventListener("click", e => {
    const btn = e.target.closest('[data-owner-section="owner-products-section"], [data-worker-section="worker-products-section"]');
    if (!btn) return;
    const isOwner = btn.hasAttribute("data-owner-section");
    const screen = document.getElementById(isOwner ? "owner-dashboard-screen" : "worker-dashboard-screen");
    const sec = document.getElementById(isOwner ? "owner-products-section" : "worker-products-section");
    if (!screen || !sec) return;
    screen.querySelectorAll("section.dashboard-section").forEach(s => { if (s !== sec) s.classList.add("hidden"); });
    sec.classList.remove("hidden");
    sec.style.setProperty("display", "grid", "important");
  }, true);
  if (document.readyState !== "loading") mountProducts();
  else document.addEventListener("DOMContentLoaded", mountProducts);
})();

/* MTS_HIDE_PAYOUT_PAIR_V7 */
(() => {
  const matchPayout = (s = "") => /manages*payout|payouts?|payments?|withdraw/i.test(String(s));
  const hideBoth = () => {
    try {
      document.querySelectorAll("button, a, span, div, section, .nav-item, .mgmt-card, .card").forEach(el => {
        if (el.closest("#owner-products-section, #worker-products-section, .mts-products-section")) return;
        const txt = (el.textContent || "").trim();
        const id = (el.id || "").toLowerCase();
        const isLeafOrAction = el.matches("button, a, span, .nav-item, .mgmt-card") && txt.length <= 40;
        if ((isLeafOrAction && matchPayout(txt)) || matchPayout(id)) {
          const target = el.matches("span") && /manages*payout/i.test(txt) && el.closest("button, a")
            ? el.closest("button, a")
            : el;
          target.dataset.mtsHiddenPayoutPair = "1";
          target.style.setProperty("display", "none", "important");
        }
      });
    } catch (_) {}
  };
  setInterval(hideBoth, 800);
  hideBoth();
})();


/* MTS_V11_TOGGLES */
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-mts-toggle]");
  if (!btn) return;
  const targetId = btn.getAttribute("data-mts-toggle");
  const panel = document.getElementById("mts-v11-drawer");
  const vid = document.getElementById("mts-v11-video-box");
  const prod = document.getElementById("mts-v11-product-box");
  if (!panel || !vid || !prod) return;

  const target = targetId === "video" ? vid : prod;
  const other = targetId === "video" ? prod : vid;
  const isOpen = !panel.classList.contains("hidden") && !target.classList.contains("hidden");

  other.classList.add("hidden");
  if (isOpen) {
    target.classList.add("hidden");
    panel.classList.add("hidden");
  } else {
    target.classList.remove("hidden");
    panel.classList.remove("hidden");
    panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
});

/* MTS_V12_TOGGLES */
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-mts-v12]");
  if (!btn) return;
  const kind = btn.getAttribute("data-mts-v12");
  const drawer = document.getElementById("mts-v12-drawer");
  const vid = document.getElementById("mts-v12-video-box");
  const prod = document.getElementById("mts-v12-product-box");
  if (!drawer || !vid || !prod) return;

  const target = kind === "video" ? vid : prod;
  const other = kind === "video" ? prod : vid;
  const isOpen = !drawer.classList.contains("hidden") && !target.classList.contains("hidden");

  other.classList.add("hidden");
  if (isOpen) {
    target.classList.add("hidden");
    drawer.classList.add("hidden");
  } else {
    target.classList.remove("hidden");
    drawer.classList.remove("hidden");
    drawer.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
});

(() => {
  const hideStrayVideos = () => {
    const ownerScreen = document.getElementById("owner-dashboard-screen");
    if (!ownerScreen) return;
    ownerScreen.querySelectorAll("section, div").forEach((el) => {
      if (el.closest("#mts-v12-drawer")) return;
      if (el.id === "mts-v12-drawer" || el.classList.contains("mts-v12-boxes")) return;
      const txt = (el.textContent || "").trim();
      if (/^motivationals*videoss*management/i.test(txt) && el.querySelector("input, select, textarea")) {
        el.style.setProperty("display", "none", "important");
      }
    });
  };
  if (document.readyState !== "loading") hideStrayVideos();
  else document.addEventListener("DOMContentLoaded", hideStrayVideos);
  setTimeout(hideStrayVideos, 800);
})();

/* MTS_KILL_STRAY_VIDEO_GRID_JS */
(() => {
  const cleanStrayGrid = () => {
    const owner = document.getElementById("owner-dashboard-screen");
    if (!owner) return;
    owner.querySelectorAll("section, div").forEach((el) => {
      if (el.closest("#mts-v12-drawer")) return;
      if (el.id === "mts-v12-drawer" || el.classList.contains("mts-v12-boxes")) return;
      const t = (el.textContent || "").trim();
      const hasForm = !!el.querySelector("input, textarea, select");
      if (
        hasForm &&
        (/motivationals*videoss*management/i.test(t) || /adds*/s*edits*motivationals*video/i.test(t))
      ) {
        el.remove();
      }
    });
  };
  cleanStrayGrid();
  new MutationObserver(cleanStrayGrid).observe(document.body, { childList: true, subtree: true });
})();



/* MTS_FIX_3_ISSUES_V1 */
(function () {
  function getVideoModal() {
    let ov = document.getElementById("mts-video-modal-overlay");
    if (ov) return ov;
    ov = document.createElement("div");
    ov.id = "mts-video-modal-overlay";
    ov.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,0.72);z-index:2147483647;display:none;align-items:center;justify-content:center;padding:16px;";
    ov.innerHTML = `
      <div style="width:100%;max-width:420px;background:#ffffff;border-radius:16px;padding:18px;box-shadow:0 20px 50px rgba(0,0,0,0.35);">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">
          <strong style="font-size:16px;color:#0f172a;">Upload Motivational Video</strong>
          <button type="button" id="mts-vid-close" style="border:0;background:#e2e8f0;color:#0f172a;border-radius:8px;padding:6px 10px;font-weight:700;cursor:pointer;">✕</button>
        </div>
        <form id="mts-vid-modal-form" style="display:grid;gap:10px;">
          <input id="mts-vid-title" type="text" placeholder="Video title" required style="width:100%;padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;font-size:14px;box-sizing:border-box;" />
          <input id="mts-vid-url" type="url" placeholder="YouTube / MP4 link" required style="width:100%;padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;font-size:14px;box-sizing:border-box;" />
          <select id="mts-vid-status" style="width:100%;padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;font-size:14px;background:#fff;box-sizing:border-box;">
            <option value="published">Published</option>
            <option value="draft">Draft</option>
          </select>
          <button type="submit" id="mts-vid-save-btn" style="border:0;background:#1d4ed8;color:#fff;padding:11px 14px;border-radius:10px;font-weight:700;font-size:14px;cursor:pointer;">Save Video</button>
          <div id="mts-vid-msg" style="font-size:13px;color:#0f766e;min-height:18px;"></div>
        </form>
      </div>
    `;
    document.body.appendChild(ov);

    ov.querySelector("#mts-vid-close").addEventListener("click", () => { ov.style.display = "none"; });
    ov.addEventListener("click", (ev) => { if (ev.target === ov) ov.style.display = "none"; });

    ov.querySelector("#mts-vid-modal-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const btn = ov.querySelector("#mts-vid-save-btn");
      const msgEl = ov.querySelector("#mts-vid-msg");
      const title = ov.querySelector("#mts-vid-title").value.trim();
      const url = ov.querySelector("#mts-vid-url").value.trim();
      const status = ov.querySelector("#mts-vid-status").value;
      if (!title || !url) return;
      btn.disabled = true;
      btn.textContent = "Saving...";
      msgEl.style.color = "#0f766e";
      msgEl.textContent = "";
      try {
        await addDoc(collection(db, "motivationalVideos"), { title, url, status, createdAt: serverTimestamp() });
        ov.querySelector("#mts-vid-modal-form").reset();
        msgEl.textContent = "Video saved successfully!";
        if (typeof refreshOwnerData === "function") await refreshOwnerData();
        setTimeout(() => { ov.style.display = "none"; msgEl.textContent = ""; }, 700);
      } catch (err) {
        msgEl.style.color = "#dc2626";
        msgEl.textContent = err?.message || "Save failed.";
      } finally {
        btn.disabled = false;
        btn.textContent = "Save Video";
      }
    });
    return ov;
  }

  function cleanProfileVideosRow() {
    document.querySelectorAll("section, div").forEach((el) => {
      if (el.id === "owner-videos-section") return;
      const txt = (el.textContent || "");
      const hasPhoto = !!el.querySelector('input[type="file"], [id*="avatar"], [id*="photo"], [class*="avatar"], [class*="profile"]');
      if (hasPhoto && /videos/i.test(txt) && el.offsetHeight < 180) {
        el.querySelectorAll("button, a, [data-section*='video'], [id*='video']").forEach((node) => {
          if (/^videos?$/i.test((node.textContent || "").trim())) {
            node.style.display = "none";
          }
        });
      }
    });
  }

  async function forceLogout() {
    try {
      if (typeof auth !== "undefined" && auth && typeof signOut === "function") {
        await signOut(auth);
      }
    } catch (_) {}
    try {
      localStorage.clear();
      sessionStorage.clear();
    } catch (_) {}
    const login = document.getElementById("login-screen") || document.getElementById("auth-screen");
    const owner = document.getElementById("owner-dashboard-screen");
    const worker = document.getElementById("worker-dashboard-screen");
    if (owner) owner.classList.add("hidden");
    if (worker) worker.classList.add("hidden");
    if (login) login.classList.remove("hidden");
    window.location.reload();
  }

  document.addEventListener("click", (e) => {
    const el = e.target.closest("button, a, [role='button'], .mts-tile, .mts-nav-btn, .nav-item");
    if (!el) return;
    const text = (el.textContent || "").trim().toLowerCase();
    const id = (el.id || "").toLowerCase();

    // 1. Logout (Owner + Worker)
    if (id.includes("logout") || id.includes("signout") || text === "logout" || text === "log out" || text === "sign out") {
      e.preventDefault();
      e.stopPropagation();
      forceLogout();
      return;
    }

    // 2. Motivational Videos / Add Video Modal
    if (id === "owner-add-video-btn" || (text.includes("motivational") && text.includes("video")) || (text.includes("add") && text.includes("video"))) {
      e.preventDefault();
      e.stopPropagation();
      const ov = getVideoModal();
      ov.style.display = "flex";
    }
  }, true);

  const obs = new MutationObserver(() => cleanProfileVideosRow());
  if (document.body) {
    cleanProfileVideosRow();
    obs.observe(document.body, { childList: true, subtree: true });
  }
})();







/* MTS_FINAL_UI_FIX_V7 */
(function () {
  let productsUnlocked = false;

  function cleanProfileSubtitle() {
    document.querySelectorAll("p, span, div, small").forEach((el) => {
      if (el.children.length) return;
      const t = (el.textContent || "").trim();
      if (/profile photo\s*&\s*motivational videos/i.test(t)) {
        el.textContent = "Profile Photo";
      }
    });
  }

  function findProductsSection() {
    const byId = document.getElementById("owner-products-section") || document.getElementById("products-section");
    if (byId) return byId;
    const headings = [...document.querySelectorAll("h1, h2, h3, h4, strong, div")];
    for (const h of headings) {
      if (h.children.length) continue;
      if ((h.textContent || "").trim() === "Products") {
        const box = h.closest("section, article, .card, .dashboard-section") || h.parentElement;
        if (box && box !== document.body && /ebook|pdf|add product/i.test(box.textContent || "")) {
          return box;
        }
      }
    }
    return null;
  }

  function syncProductsVisibility() {
    const sec = findProductsSection();
    if (!sec) return;
    if (productsUnlocked) {
      sec.classList.remove("hidden");
      sec.style.setProperty("display", "block", "important");
    } else {
      sec.classList.add("hidden");
      sec.style.setProperty("display", "none", "important");
    }
  }

  async function forceLogoutNow() {
    try { if (typeof logout === "function") await logout(); } catch (_) {}
    try { if (typeof auth !== "undefined" && auth && typeof signOut === "function") await signOut(auth); } catch (_) {}
    try { localStorage.clear(); sessionStorage.clear(); } catch (_) {}
    try {
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch (_) {}
    const target = window.location.origin + window.location.pathname;
    window.location.replace(target + "?logout=" + Date.now());
  }

  document.addEventListener("click", (e) => {
    const el = e.target.closest("button, a, [role=button], .mts-tile, .dashboard-tile, .nav-item, [id*=logout i]");
    if (!el) return;
    const id = (el.id || "").toLowerCase();
    const txt = (el.textContent || "").trim().toLowerCase();

    if (id.includes("logout") || id.includes("signout") || txt === "logout" || txt === "log out" || txt === "sign out") {
      e.preventDefault();
      e.stopImmediatePropagation();
      forceLogoutNow();
      return;
    }

    if (txt.includes("products") && !el.closest("#owner-products-section, #products-section")) {
      productsUnlocked = true;
      setTimeout(() => {
        syncProductsVisibility();
        const sec = findProductsSection();
        if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
    }
  }, true);

  function runAll() {
    cleanProfileSubtitle();
    syncProductsVisibility();
  }

  runAll();
  if (document.body) {
    new MutationObserver(runAll).observe(document.body, { childList: true, subtree: true });
  }
})();


/* MTS_PROD_TAP_OPEN_V1 */
document.addEventListener("click", (e) => {
  const el = e.target.closest("button, a, [role=button], .mts-tile, .dashboard-tile, .nav-item");
  if (!el) return;
  const txt = (el.textContent || "").trim().toLowerCase();
  if (txt.includes("products") && !el.closest("#owner-products-section, #worker-products-section, .mts-products-section")) {
    window.__mtsProductsUnlocked = true;
    setTimeout(() => {
      if (typeof syncProductsSwap === "function") syncProductsSwap();
      const sec = document.getElementById("owner-products-section") || document.getElementById("worker-products-section") || document.querySelector(".mts-products-section");
      if (sec) {
        sec.classList.remove("hidden");
        sec.style.setProperty("display", "block", "important");
        sec.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 80);
  }
}, true);




/* MTS_CLEAN_LOGOUT_VID_V9 */
(function () {
  function mountVideoUploadForm() {
    const sec = document.getElementById("owner-videos-section");
    if (!sec) return null;
    if (!document.getElementById("owner-video-form")) {
      const wrap = document.createElement("div");
      wrap.innerHTML = `
        <div class="mts-video-head" style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">
          <strong>Motivational Videos</strong>
          <button type="button" id="owner-add-video-btn">+ Add Video</button>
        </div>
        <form id="owner-video-form" style="display:grid;gap:8px;margin-bottom:12px;">
          <input type="text" id="video-title" placeholder="Video title" required />
          <input type="url" id="video-url" placeholder="YouTube / MP4 link" required />
          <select id="video-status">
            <option value="published">Published</option>
            <option value="draft">Draft</option>
          </select>
          <button type="submit">Save Video</button>
        </form>
        <div id="owner-videos-grid" class="mts-video-grid"></div>
      `;
      sec.appendChild(wrap);
    }
    const form = document.getElementById("owner-video-form");
    if (form) {
      form.classList.remove("hidden", "mts-user-closed");
      form.style.setProperty("display", "grid", "important");
    }
    return sec;
  }

  function openVideosTab() {
    const dash = document.getElementById("owner-dashboard-screen");
    if (dash) {
      document.querySelectorAll(".screen").forEach((sc) => {
        const isDash = sc === dash;
        sc.classList.toggle("active", isDash);
        sc.classList.toggle("hidden", !isDash);
      });
    }
    const sec = (typeof mountVideoUploadForm === "function" ? mountVideoUploadForm() : null)
      || document.getElementById("owner-videos-section");
    if (!sec) return;
    document.querySelectorAll("#owner-dashboard-screen .dashboard-section").forEach((el) => {
      const match = el.id === "owner-videos-section";
      el.classList.toggle("hidden", !match);
      el.classList.toggle("active", match);
      el.style.setProperty("display", match ? "block" : "none", "important");
    });
    sec.classList.remove("hidden");
    sec.style.setProperty("visibility", "visible", "important");
    sec.style.setProperty("opacity", "1", "important");
    ["owner-video-form", "owner-videos-list", "owner-videos-empty"].forEach((id) => {
      const node = document.getElementById(id);
      if (!node) return;
      node.classList.remove("hidden");
      node.style.removeProperty("display");
    });
    document.getElementById("owner-nav-menu")?.classList.add("hidden");
    if (typeof renderOwnerMotivationalVideos === "function") {
      try { renderOwnerMotivationalVideos(); } catch (_) {}
    } else if (typeof renderOwnerVideos === "function") {
      try { renderOwnerVideos(); } catch (_) {}
    }
    sec.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function runCleanLogout() {
    window.__mtsOpeningDismissed = true;
    try { if (typeof logout === "function") await logout(); } catch (_) {}
    try {
      if (typeof auth !== "undefined" && auth && typeof signOut === "function") {
        await signOut(auth);
      }
    } catch (_) {}
    try { localStorage.clear(); sessionStorage.clear(); } catch (_) {}
    try {
      if (indexedDB && typeof indexedDB.databases === "function") {
        const dbs = await indexedDB.databases();
        await Promise.all(
          (dbs || [])
            .filter((d) => d && d.name && /firebase|auth/i.test(d.name))
            .map((d) => new Promise((res) => {
              const req = indexedDB.deleteDatabase(d.name);
              req.onsuccess = req.onerror = req.onblocked = () => res();
            }))
        );
      }
    } catch (_) {}
    if (typeof go === "function") {
      try { go("owner-login-screen"); } catch (_) {}
    }
  }

  document.addEventListener("click", (e) => {
    const btn = e.target.closest("button, a, [role=button], .mts-tile, .dashboard-tile, .nav-item");
    if (!btn) return;
    const id = (btn.id || "").toLowerCase();
    const txt = (btn.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();

    if (id.includes("logout") || txt === "logout" || txt === "log out") {
      e.preventDefault();
      e.stopImmediatePropagation();
      runCleanLogout();
      return;
    }

    if (id === "owner-nav-videos-btn" || id === "owner-add-video-btn" || txt.includes("motivational videos")) {
      e.preventDefault();
      e.stopImmediatePropagation();
      openVideosTab();
    }
  }, true);
})();






/* MTS_PROD_FIRST_TRAIN_SYNC_V2 */
window.mtsSyncOwnerNavOrder = function mtsSyncOwnerNavOrder() {
  document.querySelectorAll("#owner-nav-videos-btn, #owner-videos-section, [data-owner-section='owner-videos-section']").forEach((el) => {
    el.classList.add("hidden");
    el.style.setProperty("display", "none", "important");
  });
  const prodBtn = document.getElementById("owner-nav-payments-btn")
    || document.querySelector("[data-owner-section='owner-products-section']");
  const trainBtn = document.getElementById("owner-nav-training-btn");
  if (prodBtn && trainBtn && prodBtn.parentElement === trainBtn.parentElement && prodBtn.nextElementSibling !== trainBtn) {
    prodBtn.parentElement.insertBefore(trainBtn, prodBtn.nextSibling);
  }
};
window.mtsOpenOwnerSection = function mtsOpenOwnerSection(secId) {
  const dash = document.getElementById("owner-dashboard-screen");
  const sec = document.getElementById(secId);
  if (!dash || !sec) return;
  document.querySelectorAll(".screen").forEach((sc) => {
    const ok = sc === dash;
    sc.classList.toggle("hidden", !ok);
    sc.classList.toggle("active", ok);
    sc.style.setProperty("display", ok ? "block" : "none", "important");
  });
  dash.querySelectorAll(".dashboard-section").forEach((el) => {
    const ok = el === sec;
    el.classList.toggle("hidden", !ok);
    el.classList.toggle("active", ok);
    el.style.setProperty("display", ok ? "block" : "none", "important");
  });
  sec.classList.remove("hidden");
  sec.classList.add("active");
  sec.style.setProperty("display", "block", "important");
  sec.style.setProperty("visibility", "visible", "important");
  sec.style.setProperty("opacity", "1", "important");
  document.getElementById("owner-nav-menu")?.classList.add("hidden");
};
window.mtsSyncOwnerNavOrder();
document.addEventListener("DOMContentLoaded", () => {
  window.mtsSyncOwnerNavOrder();
  setTimeout(() => window.mtsSyncOwnerNavOrder(), 400);
});
let mtsSyncTimer = null;
new MutationObserver(() => {
  clearTimeout(mtsSyncTimer);
  mtsSyncTimer = setTimeout(() => window.mtsSyncOwnerNavOrder(), 120);
}).observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener("click", (e) => {
  const btn = e.target instanceof Element ? e.target.closest("button,a,[role='button'],[data-owner-section]") : null;
  if (!btn) return;
  const targetSec = btn.getAttribute("data-owner-section");
  if (targetSec === "owner-training-section" || (btn.textContent || "").toLowerCase().includes("training")) {
    setTimeout(() => window.mtsOpenOwnerSection("owner-training-section"), 80);
  } else if (targetSec === "owner-products-section" || (btn.textContent || "").toLowerCase().includes("product")) {
    setTimeout(() => window.mtsOpenOwnerSection("owner-products-section"), 80);
  }
}, true);

/* MTS_VID_REDIRECT_TAIL_2026 */
(() => {
  const prev = window.mtsOpenOwnerSection;
  window.mtsOpenOwnerSection = function(secId) {
    const target = secId === "owner-videos-section" ? "owner-training-section" : secId;
    if (typeof prev === "function") prev(target);
  };
})();

/* MTS_KILL_VID_EVERYWHERE_FINAL */
(() => {
  const hideVid = () => {
    document.querySelectorAll('#owner-nav-videos-btn, #owner-videos-section, [data-owner-section="owner-videos-section"], [data-section="owner-videos-section"]').forEach((el) => {
      el.classList.add("hidden");
      el.classList.remove("active");
      el.setAttribute("hidden", "");
      el.style.setProperty("display", "none", "important");
    });
  };
  hideVid();
  const obs = new MutationObserver(hideVid);
  obs.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "hidden"] });
  setInterval(hideVid, 500);
})();

// mts-worker-gate-patch
(function(){
  const syncGate = () => {
    const role = document.body.dataset.role || document.body.dataset.userRole || "";
    document.body.classList.toggle("mts-worker-active", role === "worker");
    const oldDash = document.getElementById("worker-dashboard-screen");
    const newBox = document.getElementById("mts-w-box");
    if (oldDash) oldDash.style.removeProperty("display");
    if (newBox) newBox.style.removeProperty("display");
  };
  syncGate();
  document.addEventListener("DOMContentLoaded", syncGate);
})();
