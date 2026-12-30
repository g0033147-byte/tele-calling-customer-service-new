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
  document.querySelectorAll(".screen").forEach(x => { x.classList.add("hidden"); x.classList.remove("active"); });
  $(screen)?.classList.remove("hidden");
  $(screen)?.classList.add("active");
  window.scrollTo?.(0,0);
}
function openOwnerSection(id) {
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
  if (pendingAuthUser && pendingAuthProfile) {
    if (pendingAuthProfile.role === "owner" && pendingAuthUser.uid === OWNER_UID) {
      state.user = pendingAuthUser;
      state.profile = pendingAuthProfile;
      state.role = "owner";
      enterDashboard().catch(fail);
      return;
    }
    if (pendingAuthProfile.role === "worker" && pendingAuthProfile.status === "active" && pendingAuthProfile.approvalStatus === "approved") {
      state.user = pendingAuthUser;
      state.profile = pendingAuthProfile;
      state.role = "worker";
      enterDashboard().catch(fail);
      return;
    }
  }
  go("auth-choice-screen");
}

setTimeout(() => {
  openingTimerDone = true;
  if (!$("opening-screen")?.classList.contains("hidden")) {
    routeAfterOpening();
  }
}, 3000);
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
    if (!profile || profile.role!==expectedRole || (expectedRole==="owner" && cred.user.uid!==OWNER_UID)) {
      await signOut(auth);
      throw new Error(expectedRole==="owner"
        ? "Owner access is not configured for this account. Ask the project owner to set role=owner securely."
        : "Worker profile not found. Please register first.");
    }
    if (expectedRole==="worker" && (profile.status!=="active" || profile.approvalStatus!=="approved")) {
      await signOut(auth);
      throw new Error("Your account is waiting for Owner approval or is inactive.");
    }
    state.user=cred.user; state.profile=profile; state.role=expectedRole;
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

async function enterDashboard(){
  if(state.role==="owner"){go("owner-dashboard-screen");await refreshOwnerData();}
  else{go("worker-dashboard-screen");await refreshWorkerData();}
}
onAuthStateChanged(auth,async user=>{
  if(!user){pendingAuthUser=null;pendingAuthProfile=null;return;}
  try{
    const profile=await userDoc(user.uid);
    if(!profile)return;
    if((profile.role==="owner" && user.uid===OWNER_UID) || (profile.role==="worker" && profile.status==="active" && profile.approvalStatus==="approved")){
      pendingAuthUser=user;pendingAuthProfile=profile;
      /* Auto-login disabled for security: require explicit login */
    }
  }catch(e){console.error(e);}
});
async function logout(){const prevRole=state.role;await signOut(auth);state.user=null;state.profile=null;state.role=null;go(prevRole==="owner"?"owner-login-screen":"worker-login-screen");}
$("owner-logout-btn")?.addEventListener("click",logout);
$("worker-logout-btn")?.addEventListener("click",logout);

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
  state.trainings=training;state.videos=videos;state.notifications=notifications;state.support=support;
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
  renderCards("owner-videos-list",state.videos,x=>`${safe(x.title)} ${safe(x.caption)} ${statusTag(x.status)}`,"owner-videos-empty");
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

// === MTS_SHOPPING_STORE_PATCH ===
(function initMtsShoppingPatch() {
  const attach = () => {
    const panel = document.getElementById("mts-owner-active-panel");
    const btn = document.querySelector('[data-mts-section="shopping"]');
    if (!panel || !btn || btn.dataset.mtsShopBound) return;
    btn.dataset.mtsShopBound = "1";

    const renderShop = () => {
      panel.style.display = "block";
      const items = Array.isArray(window.__mtsShopItems) ? window.__mtsShopItems : [];
      const rows = items.length
        ? items.map(it => `<div style="padding:8px 0;border-bottom:1px solid rgba(255,255,255,0.08);">
            <strong>${it.title}</strong> — ₹${it.price || 0}
            <div style="font-size:12px;color:#94a3b8;">${it.source || "Meesho / Store"}</div>
          </div>`).join("")
        : "<div>अभी Shopping में कोई आइटम नहीं है। नीचे से इयरबड्स या अन्य प्रोडक्ट जोड़ें।</div>";
      panel.innerHTML = `
        <strong>Shopping</strong>
        <div style="margin-top:8px;">${rows}</div>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
          <input id="mts-shop-title" placeholder="प्रोडक्ट नाम (जैसे Earbuds)" style="flex:1;min-width:150px;padding:8px;border-radius:10px;border:1px solid #334155;background:#0f172a;color:#fff;" />
          <input id="mts-shop-price" type="number" placeholder="₹ दाम" style="width:90px;padding:8px;border-radius:10px;border:1px solid #334155;background:#0f172a;color:#fff;" />
          <button id="mts-add-shop-btn" type="button" class="mts-svc-btn mts-svc-amber" style="padding:8px 12px;">Add</button>
        </div>`;
      document.getElementById("mts-add-shop-btn")?.addEventListener("click", () => {
        const title = document.getElementById("mts-shop-title")?.value?.trim();
        const price = Number(document.getElementById("mts-shop-price")?.value || 0);
        if (!title) return;
        const safeTitle = title.replace(/[&<>"']/g, m => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[m]));
        window.__mtsShopItems = [...items, { id: "shop-" + Date.now(), title: safeTitle, price, source: "Meesho / Store" }];
        renderShop();
      });
    };

    btn.addEventListener("click", () => setTimeout(renderShop, 50));
  };
  setInterval(attach, 1000);
})();

// === MTS_OPENING_FALLBACK ===
setTimeout(() => {
  const op = document.getElementById("opening-screen");
  const isVisible = op && !op.classList.contains("hidden") && getComputedStyle(op).display !== "none";
  if (isVisible && typeof go === "function" && !window.__mtsManualLoginDone) {
    go("auth-choice-screen");
  }
}, 2500);

// === MTS_INNER_SHOPPING_GUARD ===
document.addEventListener("click", (e) => {
  const btn = e.target.closest?.('[data-mts-section="shopping"]');
  if (!btn) return;
  setTimeout(() => {
    const panel = document.getElementById("mts-owner-active-panel");
    if (!panel) return;
    panel.style.display = "block";
    if (!panel.querySelector("#mts-add-shop-btn")) {
      const items = Array.isArray(window.__mtsShopItems) ? window.__mtsShopItems : [];
      const rows = items.length
        ? items.map(it => `<div style="padding:8px 0;border-bottom:1px solid rgba(255,255,255,0.08);"><strong>${it.title}</strong> — ₹${it.price || 0}</div>`).join("")
        : "<div>अभी Shopping में कोई आइटम नहीं है। नीचे से इयरबड्स या अन्य प्रोडक्ट जोड़ें।</div>";
      panel.innerHTML = `
        <strong>Shopping</strong>
        <div style="margin-top:8px;">${rows}</div>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
          <input id="mts-shop-title" placeholder="प्रोडक्ट नाम (जैसे Earbuds)" style="flex:1;min-width:150px;padding:8px;border-radius:10px;border:1px solid #334155;background:#0f172a;color:#fff;" />
          <input id="mts-shop-price" type="number" placeholder="₹ दाम" style="width:90px;padding:8px;border-radius:10px;border:1px solid #334155;background:#0f172a;color:#fff;" />
          <button id="mts-add-shop-btn" type="button" class="mts-svc-btn mts-svc-amber" style="padding:8px 12px;">Add</button>
        </div>`;
      panel.querySelector("#mts-add-shop-btn")?.addEventListener("click", () => {
        const title = panel.querySelector("#mts-shop-title")?.value?.trim();
        const price = Number(panel.querySelector("#mts-shop-price")?.value || 0);
        if (!title) return;
        const safeTitle = title.replace(/[&<>"']/g, m => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[m]));
        window.__mtsShopItems = [...items, { id: "shop-" + Date.now(), title: safeTitle, price }];
        panel.innerHTML = "";
        btn.click();
      });
    }
  }, 80);
}, true);

// === MTS_SHOP_LOCAL_PERSIST ===
(function bindPersistentShopping() {
  const KEY = "mts_owner_shopping_v1";
  const loadItems = () => {
    try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
  };
  const saveItems = (arr) => {
    try { localStorage.setItem(KEY, JSON.stringify(arr)); } catch {}
  };
  window.__mtsShopItems = loadItems();

  const renderPanel = () => {
    const panel = document.getElementById("mts-owner-active-panel");
    if (!panel) return;
    panel.style.display = "block";
    const items = loadItems();
    window.__mtsShopItems = items;
    const esc = (s) => String(s || "").replace(/[&<>"']/g, m => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[m]));
    const rows = items.length
      ? items.map(it => `<div style="padding:8px 0;border-bottom:1px solid rgba(255,255,255,0.08);"><strong>${esc(it.title)}</strong> — ₹${Number(it.price || 0)}</div>`).join("")
      : "<div>अभी Shopping में कोई आइटम नहीं है। नीचे से इयरबड्स या अन्य प्रोडक्ट जोड़ें।</div>";
    panel.innerHTML = `
      <strong>Shopping</strong>
      <div style="margin-top:8px;">${rows}</div>
      <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
        <input id="mts-shop-title" placeholder="प्रोडक्ट नाम (जैसे Earbuds)" style="flex:1;min-width:150px;padding:8px;border-radius:10px;border:1px solid #334155;background:#0f172a;color:#fff;" />
        <input id="mts-shop-price" type="number" placeholder="₹ दाम" style="width:90px;padding:8px;border-radius:10px;border:1px solid #334155;background:#0f172a;color:#fff;" />
        <button id="mts-add-shop-btn" type="button" class="mts-svc-btn mts-svc-amber" style="padding:8px 12px;">Add</button>
      </div>`;
    panel.querySelector("#mts-add-shop-btn")?.addEventListener("click", () => {
      const title = panel.querySelector("#mts-shop-title")?.value?.trim();
      const price = Number(panel.querySelector("#mts-shop-price")?.value || 0);
      if (!title) return;
      const next = [...loadItems(), { id: "shop-" + Date.now(), title, price }];
      saveItems(next);
      renderPanel();
    });
  };

  document.addEventListener("click", (e) => {
    if (e.target.closest?.('[data-mts-section="shopping"]')) {
      setTimeout(renderPanel, 80);
    }
  }, true);
})();

// === MTS_OWNER_ALL_PANELS_V2 ===
(function wireOwnerCleanShell() {
  const esc = (s) => String(s || "").replace(/[&<>"']/g, m => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[m]));

  const renderSection = (sec) => {
    const panel = document.getElementById("mts-owner-active-panel");
    if (!panel) return;
    panel.style.display = "block";

    if (sec === "shopping") return; // handled by MTS_SHOP_LOCAL_PERSIST

    if (sec === "workers") {
      const workers = Array.isArray(state?.workers) ? state.workers : [];
      const rows = workers.length
        ? workers.map(w => `<div style="padding:7px 0;border-bottom:1px solid rgba(255,255,255,0.08);"><strong>${esc(w.fullName || w.name || "Worker")}</strong> • ${esc(w.status || "active")}</div>`).join("")
        : "<div>अभी कोई वर्कर रिकॉर्ड लोड नहीं हुआ है।</div>";
      panel.innerHTML = `<div style="font-weight:700;margin-bottom:6px;">Manage Worker (${workers.length})</div>${rows}`;
      return;
    }

    if (sec === "projects") {
      const projs = Array.isArray(state?.projects) ? state.projects : [];
      const rows = projs.length
        ? projs.map(p => `<div style="padding:7px 0;border-bottom:1px solid rgba(255,255,255,0.08);"><strong>${esc(p.title || p.name || "Project")}</strong> • ₹${Number(p.payout || p.price || 0)}</div>`).join("")
        : "<div>वीडियो एडिटिंग कैसे सीखें (PDF Guide) • ₹199</div>";
      panel.innerHTML = `<div style="font-weight:700;margin-bottom:6px;">Manage Project</div>${rows}`;
      return;
    }

    if (sec === "offers") {
      panel.innerHTML = `<div style="font-weight:700;margin-bottom:6px;">Company Offers</div><div>Demat KYC &amp; SIP Calling Bonus • 3-Day Free Training active for new executives.</div>`;
      return;
    }

    if (sec === "reports") {
      const wCount = Array.isArray(state?.workers) ? state.workers.length : 0;
      const pCount = Array.isArray(state?.projects) ? state.projects.length : 0;
      panel.innerHTML = `<div style="font-weight:700;margin-bottom:6px;">View Reports</div><div>Workers: <strong>${wCount}</strong> • Projects: <strong>${pCount}</strong></div>`;
      return;
    }

    if (sec === "videos") {
      panel.innerHTML = `<div style="font-weight:700;margin-bottom:6px;">Motivational Videos</div><div>Daily calling script, confidence &amp; onboarding clips section ready.</div>`;
      return;
    }

    if (sec === "support") {
      panel.innerHTML = `<div style="font-weight:700;margin-bottom:6px;">Support &amp; Help</div><div>Teleconnect Global Service • Jaipur (303905) • Direct WhatsApp/Ticket desk.</div>`;
    }
  };

  document.addEventListener("click", (e) => {
    const logoutBtn = e.target.closest?.("#mts-owner-logout-btn");
    if (logoutBtn) {
      if (typeof logout === "function") logout();
      return;
    }
    const btn = e.target.closest?.("#mts-owner-clean-shell [data-mts-section]");
    if (!btn) return;
    const sec = btn.getAttribute("data-mts-section");
    if (sec && sec !== "shopping") renderSection(sec);
  }, true);
})();

// === MTS_OWNER_ADD_PHOTOS_V1 ===
(function setupOwnerAddPhotos() {
  const PHOTO_KEY = "mts_owner_photo_v1";
  const esc = (s) => String(s || "").replace(/[&<>"']/g, m => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[m]));

  const mountProfilePhotoUI = () => {
    const shell = document.getElementById("mts-owner-clean-shell");
    if (!shell) return;
    const head = shell.querySelector(".mts-owner-head");
    if (!head) return;

    const ownerName = (head.querySelector(".mts-owner-name")?.textContent || "GANGADHAR").trim();
    const logoutBtn = head.querySelector("#mts-owner-logout-btn");
    const savedPhoto = localStorage.getItem(PHOTO_KEY) || "";

    if (head.getAttribute("data-photo-ui-ready") === "1") {
      const frame = head.querySelector("#mts-owner-photo-frame");
      if (frame) {
        frame.innerHTML = savedPhoto ? `<img src="${savedPhoto}" alt="Gangadhar" />` : "MTS";
      }
      return;
    }

    head.setAttribute("data-photo-ui-ready", "1");
    head.classList.add("mts-profile-bar");
    head.innerHTML = `
      <div class="mts-profile-left">
        <div class="mts-avatar-frame" id="mts-owner-photo-frame">
          ${savedPhoto ? `<img src="${savedPhoto}" alt="Gangadhar" />` : "MTS"}
        </div>
        <div>
          <div class="mts-owner-name">${esc(ownerName)}</div>
          <div class="mts-owner-sub">OWNER PROFILE</div>
          <div class="mts-profile-actions">
            <button type="button" class="mts-add-photo-btn" id="mts-add-photos-btn">Add Photos</button>
            <button type="button" class="mts-remove-photo-btn" id="mts-remove-photo-btn">Remove</button>
            <input type="file" id="mts-add-photos-input" accept="image/*" style="display:none;" />
          </div>
        </div>
      </div>`;
    if (logoutBtn) head.appendChild(logoutBtn);

    const input = head.querySelector("#mts-add-photos-input");
    head.querySelector("#mts-add-photos-btn")?.addEventListener("click", () => input?.click());
    input?.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          localStorage.setItem(PHOTO_KEY, String(reader.result || ""));
        } catch {}
        head.setAttribute("data-photo-ui-ready", "0");
        mountProfilePhotoUI();
      };
      reader.readAsDataURL(file);
    });

    head.querySelector("#mts-remove-photo-btn")?.addEventListener("click", () => {
      try { localStorage.removeItem(PHOTO_KEY); } catch {}
      head.setAttribute("data-photo-ui-ready", "0");
      mountProfilePhotoUI();
    });
  };

  setInterval(mountProfilePhotoUI, 700);
})();

// === MTS_OWNER_KPI_STEP2 ===
(function mountOwnerKpis() {
  const readArr = (k) => {
    try { const v = JSON.parse(localStorage.getItem(k)); return Array.isArray(v) ? v : []; } catch { return []; }
  };

  const syncKpis = () => {
    const shell = document.getElementById("mts-owner-clean-shell");
    if (!shell) return;
    const projCard = shell.querySelector(".mts-projects-card");
    if (!projCard) return;

    let strip = shell.querySelector("#mts-kpi-strip-v2");
    if (!strip) {
      strip = document.createElement("div");
      strip.id = "mts-kpi-strip-v2";
      strip.className = "mts-kpi-row";
      projCard.parentNode.insertBefore(strip, projCard);
    }

    const workers = readArr("mts_owner_workers_v1");
    const totalWorkers = workers.length || (Array.isArray(state?.workers) ? state.workers.length : 0);
    const totalEarning = Number(state?.totalEarnings ?? state?.earnings ?? 0)
      || workers.reduce((sum, w) => sum + Number(w.price || w.earning || 0), 0);
    const paidAmount = Number(localStorage.getItem("mts_owner_paid_v1") || state?.paidAmount || state?.paid || 0);

    strip.innerHTML = `
      <div class="mts-kpi-card"><div class="mts-kpi-val">${totalWorkers}</div><div class="mts-kpi-lbl">Total Workers</div></div>
      <div class="mts-kpi-card"><div class="mts-kpi-val">₹${totalEarning}</div><div class="mts-kpi-lbl">Total Earning</div></div>
      <div class="mts-kpi-card"><div class="mts-kpi-val">₹${paidAmount}</div><div class="mts-kpi-lbl">Paid Amount</div></div>`;
  };

  setInterval(syncKpis, 700);
})();

// === MTS_WORKER_PROJECTS_BUY_V1 ===
(function syncWorkerAvailableProjectsWithBuy() {
  const PROJ_KEY = "mts_owner_projects_v1";
  const BUY_KEY = "mts_worker_purchased_projects_v1";
  const esc = (s) => String(s || "").replace(/[&<>"']/g, m => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[m]));

  const readArr = (key, def) => {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      return Array.isArray(v) ? v : def;
    } catch {
      return def;
    }
  };
  const writeArr = (key, arr) => {
    try { localStorage.setItem(key, JSON.stringify(arr)); } catch {}
  };

  const findWorkerHost = () => {
    if (document.getElementById("mts-owner-clean-shell")?.offsetParent !== null) return null;
    const candidates = [
      "#worker-dashboard-screen",
      "#worker-screen",
      "[data-screen='worker']",
      ".worker-dashboard"
    ];
    for (const sel of candidates) {
      const el = document.querySelector(sel);
      if (el && el.offsetParent !== null) return el;
    }
    const headings = Array.from(document.querySelectorAll("h1,h2,h3,div,strong"));
    const match = headings.find(el =>
      el.offsetParent !== null &&
      !el.closest("#mts-owner-clean-shell") &&
      /available\s*projects/i.test(el.textContent || "")
    );
    return match ? (match.closest("section, .card, .panel") || match.parentElement) : null;
  };

  const renderWorkerProjects = () => {
    const host = findWorkerHost();
    if (!host) return;

    const projects = readArr(PROJ_KEY, [
      { id: "p-pdf", title: "वीडियो एडिटिंग कैसे सीखें (PDF Guide)", amount: 199 }
    ]);
    const purchased = new Set(readArr(BUY_KEY, []));

    let box = host.querySelector("#mts-worker-projects-sync");
    if (!box) {
      box = document.createElement("div");
      box.id = "mts-worker-projects-sync";
      host.prepend(box);
    }

    const rows = projects.length
      ? projects.map((p, idx) => {
          const id = String(p.id || p.title || idx);
          const amt = Number(p.amount ?? p.price ?? 0);
          const bought = purchased.has(id);
          return `
            <div class="mts-wp-row">
              <div>
                <div><strong>${esc(p.title)}</strong></div>
                <div style="color:#94a3b8;font-size:12px;">₹${amt}</div>
              </div>
              <button type="button" class="mts-buy-btn ${bought ? "is-bought" : ""}" data-wp-buy="${esc(id)}">
                ${bought ? "Purchased" : "Buy"}
              </button>
            </div>`;
        }).join("")
      : `<div style="color:#94a3b8;">अभी कोई प्रोजेक्ट उपलब्ध नहीं है।</div>`;

    box.innerHTML = `
      <div class="mts-wp-head">
        <strong>AVAILABLE PROJECTS</strong>
        <span style="font-size:12px;color:#7dd3fc;">${projects.length}</span>
      </div>
      <div>${rows}</div>`;

    box.querySelectorAll("[data-wp-buy]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-wp-buy");
        if (!id) return;
        const next = new Set(readArr(BUY_KEY, []));
        next.add(id);
        writeArr(BUY_KEY, Array.from(next));
        renderWorkerProjects();
      });
    });
  };

  setInterval(renderWorkerProjects, 800);
  window.addEventListener("storage", renderWorkerProjects);
})();

// === MTS_OWNER_VIEW_ALL_FIX_V2 ===
(function fixOwnerViewAllButton() {
  const PROJ_KEY = "mts_owner_projects_v1";
  const esc = (s) => String(s || "").replace(/[&<>"']/g, m => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[m]));

  const readProjects = () => {
    try {
      const v = JSON.parse(localStorage.getItem(PROJ_KEY));
      if (Array.isArray(v)) return v;
    } catch {}
    const def = [{ id: "p-pdf", title: "वीडियो एडिटिंग कैसे सीखें (PDF Guide)", amount: 199 }];
    try { localStorage.setItem(PROJ_KEY, JSON.stringify(def)); } catch {}
    return def;
  };

  const writeProjects = (arr) => {
    try { localStorage.setItem(PROJ_KEY, JSON.stringify(arr)); } catch {}
  };

  let modalOpen = false;

  const findProjectsCard = (shell) => {
    if (!shell) return null;
    const direct = shell.querySelector(".mts-projects-card");
    if (direct) return direct;
    const nodes = Array.from(shell.querySelectorAll("div, section"));
    return nodes.find(el => /available\s*projects/i.test(el.textContent || "") && el.children.length <= 4) || null;
  };

  const renderModal = (shell) => {
    let panel = shell.querySelector("#mts-projects-modal-panel");
    if (!modalOpen) {
      panel?.remove();
      return;
    }
    if (!panel) {
      panel = document.createElement("div");
      panel.id = "mts-projects-modal-panel";
      const grid = shell.querySelector(".mts-services-grid");
      if (grid) grid.parentNode.insertBefore(panel, grid);
      else shell.appendChild(panel);
    }

    const items = readProjects();
    const rows = items.length
      ? items.map((p, i) => `
          <div class="mts-proj-row">
            <div><strong>${esc(p.title)}</strong> • ₹${Number(p.amount ?? p.price ?? 0)}</div>
            <button type="button" class="mts-crud-del" data-v2-del="${i}">Remove</button>
          </div>`).join("")
      : `<div style="color:#94a3b8;">अभी कोई प्रोजेक्ट नहीं है। नीचे से Add करें।</div>`;

    panel.innerHTML = `
      <div class="mts-proj-head">
        <strong>All Projects (${items.length})</strong>
        <button type="button" class="mts-crud-close" id="mts-v2-close">Close</button>
      </div>
      <div>${rows}</div>
      <div class="mts-proj-form">
        <input id="mts-v2-title" placeholder="नया प्रोजेक्ट नाम" />
        <input id="mts-v2-amount" type="number" placeholder="₹ रेट" style="max-width:96px;" />
        <button type="button" class="mts-crud-add" id="mts-v2-add">Add</button>
      </div>`;

    panel.querySelector("#mts-v2-close")?.addEventListener("click", () => {
      modalOpen = false;
      renderModal(shell);
    });

    panel.querySelector("#mts-v2-add")?.addEventListener("click", () => {
      const title = panel.querySelector("#mts-v2-title")?.value?.trim();
      const amount = Number(panel.querySelector("#mts-v2-amount")?.value || 0);
      if (!title) return;
      writeProjects([...readProjects(), { id: "proj-" + Date.now(), title, amount }]);
      syncOwnerCard();
      renderModal(shell);
    });

    panel.querySelectorAll("[data-v2-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-v2-del"));
        writeProjects(readProjects().filter((_, i) => i !== idx));
        syncOwnerCard();
        renderModal(shell);
      });
    });
  };

  const syncOwnerCard = () => {
    const shell = document.getElementById("mts-owner-clean-shell");
    const card = findProjectsCard(shell);
    if (!card) return;

    const items = readProjects();
    const first = items[0];
    const firstText = first
      ? `${first.title} • ₹${Number(first.amount ?? first.price ?? 0)}`
      : "कोई प्रोजेक्ट नहीं • View All से Add करें";

    let top = card.querySelector(".mts-projects-top");
    if (!top) {
      card.innerHTML = `
        <div class="mts-projects-top">
          <div><strong>AVAILABLE PROJECTS</strong></div>
          <button type="button" class="mts-view-all-btn" id="mts-v2-view-all">View All</button>
        </div>
        <div id="mts-projects-summary" style="margin-top:6px;">${esc(firstText)}</div>`;
      card.querySelector("#mts-v2-view-all")?.addEventListener("click", () => {
        modalOpen = !modalOpen;
        renderModal(shell);
      });
    } else {
      const sum = card.querySelector("#mts-projects-summary");
      if (sum && sum.textContent !== firstText) sum.textContent = firstText;
      if (!top.querySelector("#mts-v2-view-all")) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.id = "mts-v2-view-all";
        btn.className = "mts-view-all-btn";
        btn.textContent = "View All";
        btn.addEventListener("click", () => {
          modalOpen = !modalOpen;
          renderModal(shell);
        });
        top.appendChild(btn);
      }
    }
    if (modalOpen) renderModal(shell);
  };

  setInterval(syncOwnerCard, 500);
})();

// === MTS_PROJECT_PDF_COMPLETE_V1 ===
(function setupCompleteProjectPdfFlow() {
  const PROJ_KEY = "mts_owner_projects_v1";
  const BUY_KEY = "mts_worker_purchased_projects_v1";
  const DB_NAME = "mts_projects_pdf_db";
  const STORE = "pdfs";

  const openDb = () => new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  const savePdfBlob = async (id, file) => {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put({ name: file.name, type: file.type || "application/pdf", blob: file }, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  };

  const getPdfRecord = async (id) => {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  };

  const deletePdfRecord = async (id) => {
    const db = await openDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  };

  const readArr = (key, def) => {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      return Array.isArray(v) ? v : def;
    } catch { return def; }
  };
  const writeArr = (key, arr) => {
    try { localStorage.setItem(key, JSON.stringify(arr)); } catch {}
  };

  let pendingFile = null;

  const enhanceOwnerModal = () => {
    const panel = document.getElementById("mts-projects-modal-panel");
    if (!panel || panel.getAttribute("data-pdf-ready") === "1") return;
    panel.setAttribute("data-pdf-ready", "1");

    const form = panel.querySelector(".mts-proj-form");
    if (!form) return;

    const fileBox = document.createElement("div");
    fileBox.className = "mts-proj-file-row";
    fileBox.innerHTML = `
      <button type="button" class="mts-pdf-pick-btn" id="mts-pdf-pick-btn">Choose PDF File</button>
      <span class="mts-pdf-badge" id="mts-pdf-name">कोई PDF नहीं चुनी गई</span>
      <input type="file" id="mts-pdf-input" accept="application/pdf,.pdf" style="display:none;" />`;
    form.insertAdjacentElement("afterend", fileBox);

    const input = fileBox.querySelector("#mts-pdf-input");
    const badge = fileBox.querySelector("#mts-pdf-name");
    fileBox.querySelector("#mts-pdf-pick-btn")?.addEventListener("click", () => input?.click());
    input?.addEventListener("change", (e) => {
      const f = e.target.files?.[0] || null;
      pendingFile = f;
      if (badge) badge.textContent = f ? `${f.name} (${Math.ceil(f.size / 1024)} KB)` : "कोई PDF नहीं चुनी गई";
    });

    const addBtn = panel.querySelector("#mts-v2-add, #mts-proj-add");
    if (addBtn) {
      addBtn.addEventListener("click", async () => {
        const titleEl = panel.querySelector("#mts-v2-title, #mts-proj-title");
        const amtEl = panel.querySelector("#mts-v2-amount, #mts-proj-amount");
        const title = titleEl?.value?.trim();
        const amount = Number(amtEl?.value || 0);
        if (!title) return;
        const id = "proj-" + Date.now();
        if (pendingFile) await savePdfBlob(id, pendingFile);
        const items = readArr(PROJ_KEY, []);
        const entry = {
          id,
          title,
          amount,
          pdfName: pendingFile ? pendingFile.name : "",
          pdfSize: pendingFile ? pendingFile.size : 0
        };
        writeArr(PROJ_KEY, [...items.filter(x => x.id !== id), entry]);
        pendingFile = null;
        if (input) input.value = "";
        if (badge) badge.textContent = "कोई PDF नहीं चुनी गई";
        panel.removeAttribute("data-pdf-ready");
      }, true);
    }

    panel.addEventListener("click", async (e) => {
      const delBtn = e.target.closest?.("[data-v2-del], [data-proj-del]");
      if (!delBtn) return;
      const idx = Number(delBtn.getAttribute("data-v2-del") ?? delBtn.getAttribute("data-proj-del"));
      const items = readArr(PROJ_KEY, []);
      const target = items[idx];
      if (target?.id) await deletePdfRecord(target.id);
      panel.removeAttribute("data-pdf-ready");
    }, true);
  };

  const enhanceWorkerRows = async () => {
    const box = document.getElementById("mts-worker-projects-sync");
    if (!box) return;
    const projects = readArr(PROJ_KEY, []);
    const purchased = new Set(readArr(BUY_KEY, []));
    const rows = Array.from(box.querySelectorAll(".mts-wp-row"));

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const p = projects[i];
      if (!p || row.getAttribute("data-pdf-wired") === "1") continue;
      row.setAttribute("data-pdf-wired", "1");

      const id = String(p.id || p.title || i);
      const info = row.firstElementChild;
      if (info && p.pdfName) {
        const sub = document.createElement("div");
        sub.style.cssText = "color:#86efac;font-size:11px;margin-top:2px;";
        sub.textContent = `PDF: ${p.pdfName}`;
        info.appendChild(sub);
      }

      const buyBtn = row.querySelector("[data-wp-buy]");
      if (buyBtn && !row.querySelector(".mts-open-pdf-btn")) {
        const openBtn = document.createElement("button");
        openBtn.type = "button";
        openBtn.className = "mts-open-pdf-btn";
        openBtn.textContent = "Open PDF";
        openBtn.addEventListener("click", async () => {
          const isBought = purchased.has(id) || buyBtn.classList.contains("is-bought");
          if (!isBought) {
            alert("पहले Buy पर टैप करें, उसके बाद PDF खुलेगी।");
            return;
          }
          const rec = await getPdfRecord(id);
          if (!rec?.blob) {
            alert("इस प्रोजेक्ट की PDF फ़ाइल इस डिवाइस पर नहीं मिली।");
            return;
          }
          const url = URL.createObjectURL(rec.blob);
          window.open(url, "_blank", "noopener,noreferrer");
          setTimeout(() => URL.revokeObjectURL(url), 60000);
        });
        buyBtn.insertAdjacentElement("afterend", openBtn);
      }
    }
  };

  setInterval(() => {
    enhanceOwnerModal();
    enhanceWorkerRows();
  }, 600);
})();

// === MTS_ANY_FILE_PROJECT_V2 ===
(function setupAnyFileProjects() {
  const PROJ_KEY = "mts_owner_projects_v1";
  const BUY_KEY = "mts_worker_purchased_projects_v1";
  const DB_NAME = "mts_projects_files_db";
  const STORE = "files";

  const openDb = () => new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  const saveFile = async (id, file) => {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put({
        name: file.name,
        type: file.type || "application/octet-stream",
        blob: file
      }, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  };

  const getFile = async (id) => {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  };

  const removeFile = async (id) => {
    const db = await openDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  };

  const readArr = (key, def) => {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      return Array.isArray(v) ? v : def;
    } catch { return def; }
  };
  const writeArr = (key, arr) => {
    try { localStorage.setItem(key, JSON.stringify(arr)); } catch {}
  };

  let pendingFile = null;

  const ensureFilePickerInModal = () => {
    const panel = document.getElementById("mts-projects-modal-panel");
    if (!panel) return;
    const form = panel.querySelector(".mts-proj-form");
    if (!form) return;

    let fileBox = panel.querySelector(".mts-proj-file-row");
    if (!fileBox) {
      fileBox = document.createElement("div");
      fileBox.className = "mts-proj-file-row";
      fileBox.innerHTML = `
        <button type="button" class="mts-file-pick-btn" id="mts-any-file-btn">Choose File</button>
        <span class="mts-file-badge" id="mts-any-file-label">${pendingFile ? `${pendingFile.name} (${Math.max(1, Math.ceil(pendingFile.size / 1024))} KB)` : "कोई फ़ाइल नहीं चुनी गई"}</span>
        <input type="file" id="mts-any-file-input" accept="*/*" style="display:none;" />`;
      form.insertAdjacentElement("afterend", fileBox);

      const input = fileBox.querySelector("#mts-any-file-input");
      const label = fileBox.querySelector("#mts-any-file-label");
      fileBox.querySelector("#mts-any-file-btn")?.addEventListener("click", () => input?.click());
      input?.addEventListener("change", (e) => {
        pendingFile = e.target.files?.[0] || null;
        if (label) {
          label.textContent = pendingFile
            ? `${pendingFile.name} (${Math.max(1, Math.ceil(pendingFile.size / 1024))} KB)`
            : "कोई फ़ाइल नहीं चुनी गई";
        }
      });
    }

    const addBtn = panel.querySelector("#mts-v2-add, #mts-proj-add");
    if (addBtn && addBtn.getAttribute("data-anyfile-wired") !== "1") {
      addBtn.setAttribute("data-anyfile-wired", "1");
      addBtn.addEventListener("click", async () => {
        const titleEl = panel.querySelector("#mts-v2-title, #mts-proj-title");
        const amtEl = panel.querySelector("#mts-v2-amount, #mts-proj-amount");
        const title = titleEl?.value?.trim();
        const amount = Number(amtEl?.value || 0);
        if (!title) return;

        const id = "proj-" + Date.now();
        const fileToSave = pendingFile;
        if (fileToSave) {
          await saveFile(id, fileToSave);
        }
        const items = readArr(PROJ_KEY, []);
        const entry = {
          id,
          title,
          amount,
          fileName: fileToSave ? fileToSave.name : "",
          fileType: fileToSave ? (fileToSave.type || "application/octet-stream") : "",
          fileSize: fileToSave ? fileToSave.size : 0
        };
        writeArr(PROJ_KEY, [...items.filter(x => x.id !== id), entry]);
        pendingFile = null;
        const input = panel.querySelector("#mts-any-file-input");
        const label = panel.querySelector("#mts-any-file-label");
        if (input) input.value = "";
        if (label) label.textContent = "कोई फ़ाइल नहीं चुनी गई";
      }, true);
    }

    if (panel.getAttribute("data-del-wired") !== "1") {
      panel.setAttribute("data-del-wired", "1");
      panel.addEventListener("click", async (e) => {
        const delBtn = e.target.closest?.("[data-v2-del], [data-proj-del]");
        if (!delBtn) return;
        const idx = Number(delBtn.getAttribute("data-v2-del") ?? delBtn.getAttribute("data-proj-del"));
        const items = readArr(PROJ_KEY, []);
        const target = items[idx];
        if (target?.id) await removeFile(target.id);
      }, true);
    }
  };

  const syncWorkerFiles = async () => {
    const box = document.getElementById("mts-worker-projects-sync");
    if (!box) return;
    const projects = readArr(PROJ_KEY, []);
    const purchased = new Set(readArr(BUY_KEY, []));
    const rows = Array.from(box.querySelectorAll(".mts-wp-row"));

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const p = projects[i];
      if (!p || row.getAttribute("data-anyfile-wired") === "1") continue;
      row.setAttribute("data-anyfile-wired", "1");

      const id = String(p.id || p.title || i);
      const fname = p.fileName || p.pdfName || "";
      const info = row.firstElementChild;
      if (info && fname && !info.querySelector(".mts-file-meta")) {
        const sub = document.createElement("div");
        sub.className = "mts-file-meta";
        sub.style.cssText = "color:#86efac;font-size:11px;margin-top:2px;";
        sub.textContent = `File: ${fname}`;
        info.appendChild(sub);
      }

      const buyBtn = row.querySelector("[data-wp-buy]");
      if (buyBtn && !row.querySelector(".mts-open-file-btn")) {
        const openBtn = document.createElement("button");
        openBtn.type = "button";
        openBtn.className = "mts-open-file-btn";
        openBtn.textContent = "Open File";
        openBtn.addEventListener("click", async () => {
          const isBought = purchased.has(id) || buyBtn.classList.contains("is-bought");
          if (!isBought) {
            alert("पहले Buy पर टैप करें, उसके बाद फ़ाइल खुलेगी।");
            return;
          }
          const rec = await getFile(id);
          if (!rec?.blob) {
            alert("इस प्रोजेक्ट की फ़ाइल इस डिवाइस पर नहीं मिली।");
            return;
          }
          const url = URL.createObjectURL(rec.blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = rec.name || fname || "project-file";
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 60000);
        });
        buyBtn.insertAdjacentElement("afterend", openBtn);
      }
    }
  };

  setInterval(() => {
    ensureFilePickerInModal();
    syncWorkerFiles();
  }, 500);
})();

// === MTS_ROLE_ISOLATION_V1 ===
(function enforceStrictRoleIsolation() {
  const OWNER_SEL = "#mts-owner-clean-shell, #mts-owner-crud-panel, #mts-projects-modal-panel, [data-screen='owner']";
  const WORKER_SEL = "#worker-dashboard-screen, #worker-screen, .worker-dashboard, #mts-worker-projects-sync, [data-screen='worker']";
  const AUTH_SEL = "#login-screen, #auth-screen, .auth-screen, .login-screen, [data-screen='login']";

  const detectRole = () => {
    const r = String(
      window.__MTS_ACTIVE_ROLE__ ||
      localStorage.getItem("mts_active_role") ||
      localStorage.getItem("mts_role") ||
      state?.role ||
      ""
    ).toLowerCase();
    if (r.includes("owner") || r.includes("admin")) return "owner";
    if (r.includes("worker") || r.includes("employee")) return "worker";

    const ownerShell = document.getElementById("mts-owner-clean-shell");
    if (ownerShell && !ownerShell.closest("[hidden]") && getComputedStyle(ownerShell).display !== "none") {
      const hasWorkerText = /welcome,\s*worker|withdrawals|submit work/i.test(document.body.innerText || "");
      if (!hasWorkerText) return "owner";
    }
    return "guest";
  };

  const setHidden = (el, hide) => {
    if (!el) return;
    if (hide) {
      el.setAttribute("data-mts-role-hidden", "1");
      el.style.setProperty("display", "none", "important");
    } else if (el.getAttribute("data-mts-role-hidden") === "1") {
      el.removeAttribute("data-mts-role-hidden");
      el.style.removeProperty("display");
    }
  };

  const applyIsolation = () => {
    const role = detectRole();
    document.body.setAttribute("data-mts-role", role);

    const ownerEls = document.querySelectorAll(OWNER_SEL);
    const workerEls = document.querySelectorAll(WORKER_SEL);
    const authEls = document.querySelectorAll(AUTH_SEL);

    if (role === "owner") {
      ownerEls.forEach(el => setHidden(el, false));
      workerEls.forEach(el => setHidden(el, true));
      authEls.forEach(el => setHidden(el, true));
    } else if (role === "worker") {
      workerEls.forEach(el => setHidden(el, false));
      ownerEls.forEach(el => setHidden(el, true));
      authEls.forEach(el => setHidden(el, true));
    } else {
      ownerEls.forEach(el => setHidden(el, true));
      workerEls.forEach(el => setHidden(el, true));
    }
  };

  document.addEventListener("click", (e) => {
    const t = e.target.closest?.("button, [role='tab'], a");
    if (!t) return;
    const txt = (t.textContent || "").toLowerCase();
    if (txt.includes("logout") || txt.includes("sign out")) {
      try {
        localStorage.removeItem("mts_active_role");
        localStorage.removeItem("mts_role");
      } catch {}
      document.body.setAttribute("data-mts-role", "guest");
    }
  }, true);

  setInterval(applyIsolation, 350);
})();






// === MTS_KPI_MODALS_V1 ===
(()=>{const K={tx:"mts_owner_earning_tx_v1",py:"mts_owner_payouts_v1",wk:"mts_owner_workers_v1",ov:"mts_worker_status_overrides_v1",ed:"mts_owner_earning_entries_v1"};const rd=(k,f)=>{try{const v=JSON.parse(localStorage.getItem(k)||"null");return v??f}catch{return f}};const wr=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};const inr=n=>"₹"+Number(n||0).toLocaleString("en-IN");const today=()=>new Date().toISOString().slice(0,10);const st={kind:null,wTab:"all",eTab:"tx",q:"",filter:"all",type:"shopping",status:"received",date:today()};const getW=()=>{const a=rd(K.wk,[]);if(Array.isArray(a)&&a.length)return a;const b=Array.isArray(window.state?.workers)?window.state.workers:[];return b.length?b:[{id:"HgrDKS5sfAMogjVvzXihrX4JJE23",name:"Test Worker",status:"approved"}]};const norm=x=>{const t=String(x||"").toLowerCase();return t.includes("susp")||t.includes("deact")?"suspended":t.includes("pend")?"pending":"approved"};const getEntries=()=>{const a=rd(K.ed,null);if(Array.isArray(a)&&a.length)return a;const tx=rd(K.tx,[]);if(Array.isArray(tx)&&tx.length)return tx.map(x=>({id:x.id||"tx-"+Math.random(),type:x.sourceType==="project"?"project":"shopping",name:x.name||x.projectTitle||x.workerName||"वीडियो एडिटिंग कैसे सीखें (PDF Guide)",amount:Number(x.amount||0),profit:Number(x.profit??x.amount??0),status:String(x.status||"received").toLowerCase(),date:x.date||today()}));return[{id:"seed-1",type:"shopping",name:"वीडियो एडिटिंग कैसे सीखें (PDF Guide)",amount:500,profit:500,status:"received",date:today()}]};const css=document.getElementById("mts-kpi-stable-css")||document.createElement("style");css.id="mts-kpi-stable-css";css.textContent="#mts-owner-clean-shell,#mts-owner-clean-shell *{overflow-anchor:none!important;animation:none!important;transition:none!important}#mts-owner-clean-shell .mts-all-projects,#mts-owner-clean-shell [class*=all-projects]{contain:layout style}.mts-ed-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:10px 0}.mts-ed-card{background:#121b2b;border:1px solid #26364d;border-radius:12px;padding:12px}.mts-ed-card.hi{border-color:#2b558a}.mts-ed-card.ok{border-color:#1f5e43}.mts-ed-lbl{font-size:12px;color:#9fb0c8}.mts-ed-val{font-size:20px;font-weight:700;color:#fff;margin-top:4px}.mts-ed-bar{display:grid;grid-template-columns:1.35fr .9fr;gap:8px;margin:10px 0}.mts-ed-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0}.mts-ed-tab{padding:7px 11px;border-radius:999px;border:1px solid #2c3e58;background:#152033;color:#dce6f5;font-size:12px;cursor:pointer}.mts-ed-tab.active{background:#2563eb;border-color:#2563eb;color:#fff}.mts-ed-row{display:flex;justify-content:space-between;align-items:center;gap:10px;background:#121b2b;border:1px solid #253449;border-radius:12px;padding:12px;margin-bottom:8px}.mts-ed-badge{display:inline-block;margin-top:4px;padding:2px 8px;border-radius:999px;font-size:10px;font-weight:700;background:#133827;color:#34d399}.mts-ed-badge.pend{background:#3b2d12;color:#fbbf24}.mts-ed-form{display:grid;gap:8px;margin-top:12px}.mts-ed-2{display:grid;grid-template-columns:1fr 1fr;gap:8px}.mts-ed-form input,.mts-ed-form select,.mts-ed-bar input,.mts-ed-bar select{width:100%;padding:10px 12px;border-radius:10px;border:1px solid #2b3c54;background:#0f1726;color:#e5edf8;font-size:13px;box-sizing:border-box}.mts-ed-submit{width:100%;padding:12px;border:0;border-radius:10px;background:#16a34a;color:#fff;font-weight:700;font-size:14px;cursor:pointer}";if(!css.parentNode)document.head.appendChild(css);let busy=false,timer=0,lastSig="";const sync=()=>{if(busy)return;const sh=document.getElementById("mts-owner-clean-shell");if(!sh||document.querySelector("#mts-kpi-modal-backdrop.open"))return;busy=true;try{const entries=getEntries();const eSum=entries.reduce((a,b)=>a+Number(b.amount||0),0);const pSum=rd(K.py,[]).reduce((a,b)=>a+Number(b.amount||0),0);const wCnt=getW().length;const sig=wCnt+"|"+eSum+"|"+pSum;if(sig===lastSig)return;sh.querySelectorAll("button,div").forEach(el=>{if(el.closest("#mts-kpi-modal-backdrop")||el.offsetHeight>180)return;const t=(el.textContent||"").toLowerCase();const n=[...el.querySelectorAll("b,strong,span,div")].find(x=>x.children.length===0&&/^[₹\s]*[\d,]+$/.test(x.textContent.trim()));if(!n)return;const val=t.includes("total earning")&&!t.includes("total workers")&&eSum?inr(eSum):t.includes("paid amount")&&!t.includes("total workers")&&pSum?inr(pSum):t.includes("total workers")&&!t.includes("total earning")&&wCnt?String(wCnt):"";if(val&&n.textContent.trim()!==val)n.textContent=val});lastSig=sig}finally{setTimeout(()=>{busy=false},200)}};const sched=()=>{clearTimeout(timer);timer=setTimeout(sync,400)};const ensure=()=>{let bd=document.getElementById("mts-kpi-modal-backdrop");if(!bd){bd=document.createElement("div");bd.id="mts-kpi-modal-backdrop";bd.innerHTML="<div id=mts-kpi-modal-panel></div>";document.body.appendChild(bd)}bd.onclick=e=>{if(e.target===bd)bd.classList.remove("open")};return bd};const draw=()=>{if(!st.kind)return;const bd=ensure(),pnl=document.getElementById("mts-kpi-modal-panel");bd.classList.add("open");pnl.dataset.kind=st.kind;if(st.kind==="workers"){const ov=rd(K.ov,{});const list=getW().map((w,i)=>{const id=String(w.id||w.name||i);return{id,name:w.name||"Worker",status:norm(ov[id]||w.status)}});const ap=list.filter(x=>x.status==="approved").length,pe=list.filter(x=>x.status==="pending").length,su=list.filter(x=>x.status==="suspended").length;const vis=st.wTab==="all"?list:list.filter(x=>x.status===st.wTab);pnl.innerHTML=`<div class=mts-kpi-head><h3>Total Workers (${list.length})</h3><button id=mts-kpi-close>Close</button></div><div class=mts-kpi-pills><div class=mts-kpi-pill><b>${ap}</b><span>Approved</span></div><div class=mts-kpi-pill><b>${pe}</b><span>Pending</span></div><div class=mts-kpi-pill><b>${su}</b><span>Suspended</span></div></div><div class=mts-kpi-tabs><button class="mts-kpi-tab ${st.wTab==="all"?"active":""}" data-wt="all">All (${list.length})</button><button class="mts-kpi-tab ${st.wTab==="approved"?"active":""}" data-wt="approved">Approved</button><button class="mts-kpi-tab ${st.wTab==="pending"?"active":""}" data-wt="pending">Pending</button><button class="mts-kpi-tab ${st.wTab==="suspended"?"active":""}" data-wt="suspended">Suspended</button></div><div class=mts-kpi-list>${vis.map(w=>{const act=w.status!=="suspended";return`<div class=mts-kpi-row><div><b>${w.name}</b><div class=mts-kpi-sub>${w.id}</div></div><div class=mts-worker-actions><span class="mts-status-badge ${act?"":"is-suspended"}">${act?"ACTIVE":"DEACTIVATED"}</span><button class="mts-toggle-btn ${act?"":"activate"}" data-wid="${w.id}">${act?"Deactivate":"Activate"}</button></div></div>`}).join("")}</div>`;pnl.querySelectorAll("[data-wt]").forEach(b=>b.onclick=()=>{st.wTab=b.dataset.wt;draw()});pnl.querySelectorAll("[data-wid]").forEach(b=>b.onclick=()=>{const id=b.dataset.wid;ov[id]=norm(ov[id]||"approved")==="suspended"?"approved":"suspended";wr(K.ov,ov);lastSig="";draw();sched()})}else if(st.kind==="earning"){const all=getEntries();const shopSales=all.filter(x=>x.type==="shopping").reduce((a,b)=>a+Number(b.amount||0),0);const totalSales=all.reduce((a,b)=>a+Number(b.amount||0),0);const netProfit=all.reduce((a,b)=>a+Number(b.profit??b.amount??0),0);const received=all.filter(x=>x.status!=="pending").reduce((a,b)=>a+Number(b.amount||0),0);const pending=all.filter(x=>x.status==="pending").reduce((a,b)=>a+Number(b.amount||0),0);const q=st.q.trim().toLowerCase();const filtered=all.filter(x=>{if(st.filter==="shopping"&&x.type!=="shopping")return false;if(st.filter==="project"&&x.type==="shopping")return false;if(st.filter==="received"&&x.status==="pending")return false;if(st.filter==="pending"&&x.status!=="pending")return false;if(!q)return true;return String(x.name||"").toLowerCase().includes(q)||String(x.date||"").toLowerCase().includes(q)||String(x.type||"").toLowerCase().includes(q)});const grp=(keyFn)=>Object.entries(filtered.reduce((m,x)=>{const k=keyFn(x)||"Entry";if(!m[k])m[k]={amount:0,profit:0,count:0};m[k].amount+=Number(x.amount||0);m[k].profit+=Number(x.profit??x.amount??0);m[k].count+=1;return m},{}));const listHtml=(()=>{if(st.eTab==="product")return grp(x=>x.type==="shopping"?x.name:null).map(([k,v])=>`<div class=mts-ed-row><div><b>${k}</b><div class=mts-kpi-sub>Shopping • ${v.count} entry</div></div><div style="text-align:right"><b>${inr(v.amount)}</b><div class=mts-kpi-sub>Profit: ${inr(v.profit)}</div></div></div>`).join("")||"<div class=mts-ed-row><span>कोई Product एंट्री नहीं मिली।</span></div>";if(st.eTab==="project")return grp(x=>x.type!=="shopping"?x.name:null).map(([k,v])=>`<div class=mts-ed-row><div><b>${k}</b><div class=mts-kpi-sub>Project • ${v.count} entry</div></div><div style="text-align:right"><b>${inr(v.amount)}</b><div class=mts-kpi-sub>Profit: ${inr(v.profit)}</div></div></div>`).join("")||"<div class=mts-ed-row><span>कोई Project एंट्री नहीं मिली।</span></div>";if(st.eTab==="date")return grp(x=>x.date||today()).map(([k,v])=>`<div class=mts-ed-row><div><b>${k}</b><div class=mts-kpi-sub>${v.count} entry</div></div><div style="text-align:right"><b>${inr(v.amount)}</b><div class=mts-kpi-sub>Profit: ${inr(v.profit)}</div></div></div>`).join("")||"<div class=mts-ed-row><span>कोई Date एंट्री नहीं मिली।</span></div>";return filtered.slice().reverse().map(x=>{const isPend=x.status==="pending";return`<div class=mts-ed-row><div><b>${x.name}</b><div class=mts-kpi-sub>${x.date||today()} • ${(x.type||"shopping").toUpperCase()} • Profit: ${inr(x.profit??x.amount??0)}</div></div><div style="text-align:right"><b>${inr(x.amount)}</b><div><span class="mts-ed-badge ${isPend?"pend":""}">${isPend?"PENDING":"RECEIVED"}</span></div></div></div>`}).join("")||"<div class=mts-ed-row><span>अभी कोई एंट्री नहीं मिली।</span></div>"})();pnl.innerHTML=`<div class=mts-kpi-head><h3>Total Earning Details</h3><button id=mts-kpi-close>Close</button></div><div class=mts-ed-grid><div class="mts-ed-card hi"><div class=mts-ed-lbl>Shopping बिक्री (Sales)</div><div class=mts-ed-val>${inr(shopSales)}</div></div><div class="mts-ed-card ok"><div class=mts-ed-lbl>असली मुनाफा (Net Profit)</div><div class=mts-ed-val>${inr(netProfit)}</div></div><div class=mts-ed-card><div class=mts-ed-val>${inr(totalSales)}</div><div class=mts-ed-lbl>Total Sales</div></div><div class=mts-ed-card><div class=mts-ed-val>${inr(received)}</div><div class=mts-ed-lbl>Total Received</div></div><div class=mts-ed-card><div class=mts-ed-val>${inr(pending)}</div><div class=mts-ed-lbl>Pending Payments</div></div><div class=mts-ed-card><div class=mts-ed-val>${inr(totalSales)}</div><div class=mts-ed-lbl>Total Earning</div></div></div><div class=mts-ed-bar><input id=mts-ed-q placeholder="Search Product / Project / Date..." value="${st.q.replace(/"/g,"&quot;")}"><select id=mts-ed-f><option value="all" ${st.filter==="all"?"selected":""}>All Filter</option><option value="shopping" ${st.filter==="shopping"?"selected":""}>Shopping Only</option><option value="project" ${st.filter==="project"?"selected":""}>Project Only</option><option value="received" ${st.filter==="received"?"selected":""}>Received</option><option value="pending" ${st.filter==="pending"?"selected":""}>Pending</option></select></div><div class=mts-ed-tabs><button class="mts-ed-tab ${st.eTab==="tx"?"active":""}" data-et="tx">Transaction History</button><button class="mts-ed-tab ${st.eTab==="product"?"active":""}" data-et="product">Product-wise</button><button class="mts-ed-tab ${st.eTab==="project"?"active":""}" data-et="project">Project-wise</button><button class="mts-ed-tab ${st.eTab==="date"?"active":""}" data-et="date">Date-wise</button></div><div class=mts-kpi-list>${listHtml}</div><form class=mts-ed-form id=mts-ed-f><div class=mts-ed-2><select name=type><option value="shopping" ${st.type==="shopping"?"selected":""}>Shopping (Product)</option><option value="project" ${st.type==="project"?"selected":""}>Project</option></select><input name=name placeholder="Product / Project नाम" required></div><div class=mts-ed-2><input name=amount type=number min=1 placeholder="रकम (₹)" required><input name=profit type=number min=0 placeholder="असली Profit (₹)" required></div><div class=mts-ed-2><select name=status><option value="received" ${st.status==="received"?"selected":""}>Received</option><option value="pending" ${st.status==="pending"?"selected":""}>Pending</option></select><input name=date type=date value="${st.date||today()}" required></div><button class=mts-ed-submit>+ Add Earning Entry</button></form>`;pnl.querySelector("#mts-ed-q").oninput=e=>{st.q=e.target.value;draw()};pnl.querySelector("#mts-ed-f").onchange=e=>{st.filter=e.target.value;draw()};pnl.querySelectorAll("[data-et]").forEach(b=>b.onclick=()=>{st.eTab=b.dataset.et;draw()});pnl.querySelector("#mts-ed-f").onsubmit=e=>{e.preventDefault();const f=new FormData(e.target);const amt=Number(f.get("amount")||0);const prf=Number(f.get("profit")??amt);const item={id:"ed-"+Date.now(),type:String(f.get("type")||"shopping"),name:String(f.get("name")||"").trim(),amount:amt,profit:prf,status:String(f.get("status")||"received"),date:String(f.get("date")||today())};const next=[...all,item];wr(K.ed,next);wr(K.tx,next.map(x=>({id:x.id,workerName:x.name,name:x.name,amount:x.amount,profit:x.profit,status:x.status,sourceType:x.type,date:x.date})));st.type=item.type;st.status=item.status;st.date=item.date;lastSig="";draw();sched()}}else{const py=rd(K.py,[]);const sum=py.reduce((a,b)=>a+Number(b.amount||0),0);pnl.innerHTML=`<div class=mts-kpi-head><h3>Paid Amount (${inr(sum)})</h3><button id=mts-kpi-close>Close</button></div><div class=mts-kpi-list>${py.length?py.slice().reverse().map(p=>`<div class=mts-kpi-row><div><b>${p.workerName||"Worker"}</b><div class=mts-kpi-sub>${p.date||""} • ${p.txnId||""}</div></div><b>${inr(p.amount)}</b></div>`).join(""): "<div class=mts-kpi-row><span>अभी कोई भुगतान दर्ज नहीं है।</span></div>"}</div><form class=mts-kpi-form id=mts-pay-f><input name=worker placeholder="Worker नाम" required><input name=amount type=number min=1 placeholder="भुगतान राशि (₹)" required><input name=txn placeholder="UTR / Txn ID" required><button class=mts-kpi-submit>+ Record Payout</button></form>`;pnl.querySelector("#mts-pay-f").onsubmit=e=>{e.preventDefault();const f=new FormData(e.target);wr(K.py,[...py,{id:"py-"+Date.now(),workerName:String(f.get("worker")||"").trim(),amount:Number(f.get("amount")||0),txnId:String(f.get("txn")||"").trim(),date:today()}]);lastSig="";draw();sched()}}document.getElementById("mts-kpi-close").onclick=()=>bd.classList.remove("open")};document.addEventListener("click",e=>{const sh=document.getElementById("mts-owner-clean-shell");if(!sh||e.target.closest("#mts-kpi-modal-panel"))return;const box=e.target.closest("button,div");if(!box||!sh.contains(box)||box.offsetHeight>190)return;const t=(box.textContent||"").toLowerCase();const k=t.includes("total workers")&&!t.includes("total earning")?"workers":t.includes("total earning")&&!t.includes("paid amount")?"earning":t.includes("paid amount")&&!t.includes("total workers")?"paid":"";if(!k)return;e.preventDefault();e.stopPropagation();st.kind=k;draw()},true);const mo=new MutationObserver(muts=>{if(busy)return;if(muts.some(m=>[...m.addedNodes,...m.removedNodes].some(n=>n.nodeType===1&&n.id!=="mts-kpi-modal-backdrop"&&!n.closest?.("#mts-kpi-modal-backdrop"))))sched()});window.addEventListener("load",()=>{const sh=document.getElementById("mts-owner-clean-shell");if(sh){mo.observe(sh,{childList:true});sched()}})})();

// === MTS_SEED_500_FIX ===
(()=>{
  const EK = "mts_owner_earning_entries_v1";
  const TK = "mts_owner_earning_tx_v1";
  const seed = [{id:"seed-1",type:"shopping",name:"वीडियो एडिटिंग कैसे सीखें (PDF Guide)",amount:500,profit:500,status:"received",date:"2026-12-29"}];
  try {
    const cur = JSON.parse(localStorage.getItem(EK) || "null");
    if (!Array.isArray(cur) || cur.length === 0) {
      localStorage.setItem(EK, JSON.stringify(seed));
      localStorage.setItem(TK, JSON.stringify(seed.map(x=>({id:x.id,workerName:x.name,name:x.name,amount:x.amount,profit:x.profit,status:x.status,sourceType:x.type,date:x.date}))));
    }
  } catch {}
  const paintCard = () => {
    const sh = document.getElementById("mts-owner-clean-shell");
    if (!sh) return;
    let sum = 500;
    try {
      const arr = JSON.parse(localStorage.getItem(EK) || "[]");
      if (Array.isArray(arr) && arr.length) sum = arr.reduce((a,b)=>a+Number(b.amount||0),0);
    } catch {}
    const target = "₹" + Number(sum).toLocaleString("en-IN");
    sh.querySelectorAll("button,div").forEach(el=>{
      if (el.closest("#mts-kpi-modal-backdrop") || el.offsetHeight > 180) return;
      const t = (el.textContent || "").toLowerCase();
      if (!t.includes("total earning") || t.includes("total workers")) return;
      const n = [...el.querySelectorAll("b,strong,span,div")].find(x=>x.children.length===0 && /^[₹\s]*[\d,]+$/.test(x.textContent.trim()));
      if (n && n.textContent.trim() !== target) n.textContent = target;
    });
  };
  setTimeout(paintCard, 300);
  setTimeout(paintCard, 1200);
  document.addEventListener("click", ()=>setTimeout(paintCard, 150), true);
})();

// === MTS_LOCK_500_V1 ===
(()=>{
  const EK = "mts_owner_earning_entries_v1";
  const getTarget = () => {
    let sum = 500;
    try {
      const arr = JSON.parse(localStorage.getItem(EK) || "[]");
      if (Array.isArray(arr) && arr.length) sum = arr.reduce((a,b)=>a+Number(b.amount||0),0);
    } catch {}
    return "₹" + Number(sum).toLocaleString("en-IN");
  };
  let busy = false;
  const lockCard = () => {
    if (busy) return;
    const sh = document.getElementById("mts-owner-clean-shell");
    if (!sh) return;
    busy = true;
    try {
      const target = getTarget();
      sh.querySelectorAll("button,div").forEach(el=>{
        if (el.closest("#mts-kpi-modal-backdrop") || el.offsetHeight > 180) return;
        const t = (el.textContent || "").toLowerCase();
        if (!t.includes("total earning") || t.includes("total workers")) return;
        const n = [...el.querySelectorAll("b,strong,span,div")].find(x=>x.children.length===0 && /^[₹\s]*[\d,]+$/.test(x.textContent.trim()));
        if (n && n.textContent.trim() !== target) n.textContent = target;
      });
    } finally {
      queueMicrotask(()=>{ busy = false; });
    }
  };
  const start = () => {
    const sh = document.getElementById("mts-owner-clean-shell");
    if (!sh || sh._mts500Obs) return;
    sh._mts500Obs = true;
    lockCard();
    const mo = new MutationObserver(()=>lockCard());
    mo.observe(sh, {childList:true, subtree:true, characterData:true});
    setInterval(lockCard, 1200);
  };
  [100, 400, 1000, 2200].forEach(d=>setTimeout(start, d));
  window.addEventListener("load", start);
})();

// === MTS_MANAGE_WORKER_V1 ===
(()=>{
  const K = {
    wk: "mts_owner_workers_v1",
    ov: "mts_worker_status_overrides_v1",
    tx: "mts_owner_earning_tx_v1",
    ed: "mts_owner_earning_entries_v1",
    as: "mts_worker_assignments_v1",
    rp: "mts_worker_reports_v1"
  };
  const rd = (k, f) => { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v ?? f; } catch { return f; } };
  const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const inr = n => "₹" + Number(n || 0).toLocaleString("en-IN");
  const norm = x => {
    const t = String(x || "").toLowerCase();
    if (t.includes("susp") || t.includes("deact")) return "suspended";
    if (t.includes("pend") || t.includes("req")) return "pending";
    return "approved";
  };
  const seedWorkers = () => {
    const cur = rd(K.wk, null);
    if (Array.isArray(cur) && cur.length) return cur;
    const base = [{
      id: "HgrDKS5sfAMogjVvzXihrX4JJE23",
      name: "Test Worker",
      email: "worker@teleconnect.in",
      phone: "9876543210",
      bank: "HDFC Bank • XXXX4321",
      ifsc: "HDFC0001234",
      status: "approved"
    }];
    wr(K.wk, base);
    return base;
  };
  const state = { tab: "all", q: "", selId: null, detailTab: "profile" };

  const css = document.getElementById("mts-mw-css") || document.createElement("style");
  css.id = "mts-mw-css";
  css.textContent = `
    #mts-mw-backdrop{position:fixed;inset:0;background:rgba(2,6,23,.78);display:none;align-items:center;justify-content:center;z-index:9999;padding:12px}
    #mts-mw-backdrop.open{display:flex}
    #mts-mw-panel{width:100%;max-width:560px;max-height:90vh;overflow:auto;background:#0b1322;border:1px solid #26364d;border-radius:16px;padding:14px;color:#e5edf8;box-sizing:border-box}
    .mts-mw-head{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px}
    .mts-mw-head h3{margin:0;font-size:17px}
    .mts-mw-close{padding:6px 12px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;cursor:pointer}
    .mts-mw-bar{display:grid;grid-template-columns:1fr auto;gap:8px;margin-bottom:10px}
    .mts-mw-bar input,.mts-mw-form input,.mts-mw-form select{width:100%;padding:9px 11px;border-radius:10px;border:1px solid #2b3c54;background:#0f1726;color:#e5edf8;font-size:13px;box-sizing:border-box}
    .mts-mw-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}
    .mts-mw-tab{padding:6px 11px;border-radius:999px;border:1px solid #2c3e58;background:#152033;color:#dce6f5;font-size:12px;cursor:pointer}
    .mts-mw-tab.active{background:#2563eb;border-color:#2563eb;color:#fff}
    .mts-mw-card{background:#121b2b;border:1px solid #253449;border-radius:12px;padding:11px;margin-bottom:8px}
    .mts-mw-row{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}
    .mts-mw-sub{font-size:12px;color:#9fb0c8;margin-top:2px}
    .mts-mw-badge{padding:3px 8px;border-radius:999px;font-size:10px;font-weight:700}
    .mts-mw-badge.approved{background:#133827;color:#34d399}
    .mts-mw-badge.pending{background:#3b2d12;color:#fbbf24}
    .mts-mw-badge.suspended{background:#3f161d;color:#fb7185}
    .mts-mw-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
    .mts-mw-btn{padding:6px 10px;border-radius:8px;border:1px solid #334155;background:#17253b;color:#fff;font-size:12px;cursor:pointer}
    .mts-mw-btn.ok{background:#15803d;border-color:#15803d}
    .mts-mw-btn.warn{background:#b91c1c;border-color:#b91c1c}
    .mts-mw-form{display:grid;gap:8px;background:#101929;border:1px solid #233349;border-radius:12px;padding:10px;margin-top:10px}
    .mts-mw-2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  `;
  if (!css.parentNode) document.head.appendChild(css);

  const ensure = () => {
    let bd = document.getElementById("mts-mw-backdrop");
    if (!bd) {
      bd = document.createElement("div");
      bd.id = "mts-mw-backdrop";
      bd.innerHTML = "<div id=mts-mw-panel></div>";
      document.body.appendChild(bd);
    }
    bd.onclick = e => { if (e.target === bd) bd.classList.remove("open"); };
    return bd;
  };

  const getAllWorkers = () => {
    const ov = rd(K.ov, {});
    return seedWorkers().map((w, i) => {
      const id = String(w.id || w.phone || w.name || i);
      const st = norm(ov[id] || w.status);
      return {
        id,
        name: w.name || "Worker",
        email: w.email || "",
        phone: w.phone || "",
        bank: w.bank || "",
        ifsc: w.ifsc || "",
        status: st
      };
    });
  };

  const setStatus = (id, nextStatus) => {
    const ov = rd(K.ov, {});
    ov[id] = nextStatus;
    wr(K.ov, ov);
    const list = seedWorkers().map((w, i) => {
      const wid = String(w.id || w.phone || w.name || i);
      return wid === id ? { ...w, status: nextStatus } : w;
    });
    wr(K.wk, list);
  };

  const workerEarning = (w) => {
    const tx = rd(K.tx, []);
    const ed = rd(K.ed, []);
    const all = [...tx, ...ed];
    return all
      .filter(x => {
        const key = String(x.workerName || x.name || "").toLowerCase();
        return key && (key === w.name.toLowerCase() || key.includes(w.name.toLowerCase()));
      })
      .reduce((a, b) => a + Number(b.amount || 0), 0);
  };

  const render = () => {
    const bd = ensure();
    const pnl = document.getElementById("mts-mw-panel");
    bd.classList.add("open");

    const all = getAllWorkers();
    const ov = rd(K.ov, {});
    const assigns = rd(K.as, {});
    const reports = rd(K.rp, {});

    if (state.selId) {
      const w = all.find(x => x.id === state.selId);
      if (!w) { state.selId = null; return render(); }
      const wProj = assigns[w.id] || [];
      const wRep = reports[w.id] || [];
      const earn = workerEarning(w);
      pnl.innerHTML = `
        <div class="mts-mw-head">
          <h3>${w.name} <span class="mts-mw-badge ${w.status}">${w.status.toUpperCase()}</span></h3>
          <div>
            <button class="mts-mw-close" id="mts-mw-back">Back</button>
            <button class="mts-mw-close" id="mts-mw-close">Close</button>
          </div>
        </div>
        <div class="mts-mw-tabs">
          <button class="mts-mw-tab ${state.detailTab==="profile"?"active":""}" data-dt="profile">Profile & Bank</button>
          <button class="mts-mw-tab ${state.detailTab==="project"?"active":""}" data-dt="project">Project (${wProj.length})</button>
          <button class="mts-mw-tab ${state.detailTab==="report"?"active":""}" data-dt="report">Earning & Reports</button>
        </div>
        ${state.detailTab === "profile" ? `
          <div class="mts-mw-card">
            <div><b>ID:</b> ${w.id}</div>
            <div class="mts-mw-sub"><b>ईमेल:</b> ${w.email || "—"} • <b>मोबाइल:</b> ${w.phone || "—"}</div>
            <div class="mts-mw-sub"><b>बैंक डिटेल:</b> ${w.bank || "—"} (${w.ifsc || "IFSC —"})</div>
          </div>
          <div class="mts-mw-actions">
            ${w.status !== "approved" ? `<button class="mts-mw-btn ok" id="mts-mw-approve">${w.status==="suspended"?"Activate Worker":"Approve Worker"}</button>` : ""}
            ${w.status !== "suspended" ? `<button class="mts-mw-btn warn" id="mts-mw-suspend">Suspend Worker</button>` : ""}
          </div>
        ` : state.detailTab === "project" ? `
          <div class="mts-mw-card">
            ${wProj.length ? wProj.map(p => `<div class="mts-mw-row" style="margin-bottom:6px"><div><b>${p.title}</b><div class="mts-mw-sub">${p.note || ""} • ${p.date || ""}</div></div><span class="mts-mw-badge approved">ASSIGNED</span></div>`).join("") : "<div class=mts-mw-sub>अभी कोई Project असाइन नहीं है।</div>"}
          </div>
          <form class="mts-mw-form" id="mts-mw-proj-f">
            <b>नया Project दें</b>
            <input name="title" placeholder="Project नाम (उदा. KYC Calling Batch)" required>
            <input name="note" placeholder="निर्देश / टारगेट (वैकल्पिक)">
            <button class="mts-mw-btn ok" type="submit">+ Assign Project</button>
          </form>
        ` : `
          <div class="mts-mw-card">
            <div><b>कुल कमाई:</b> ${inr(earn)}</div>
            <div class="mts-mw-sub">Work Reports: ${wRep.length}</div>
          </div>
          <div class="mts-mw-card">
            ${wRep.length ? wRep.slice().reverse().map(r => `<div style="margin-bottom:6px"><b>${r.title}</b><div class="mts-mw-sub">${r.date} • ${r.summary}</div></div>`).join("") : "<div class=mts-mw-sub>अभी कोई Work Report दर्ज नहीं है।</div>"}
          </div>
          <form class="mts-mw-form" id="mts-mw-rep-f">
            <b>Work Report जोड़ें</b>
            <input name="title" placeholder="Report शीर्षक" required>
            <input name="summary" placeholder="काम का विवरण (Calls / Leads)" required>
            <button class="mts-mw-btn" type="submit">+ Save Report</button>
          </form>
        `}
      `;
      pnl.querySelector("#mts-mw-close").onclick = () => bd.classList.remove("open");
      pnl.querySelector("#mts-mw-back").onclick = () => { state.selId = null; render(); };
      pnl.querySelectorAll("[data-dt]").forEach(b => b.onclick = () => { state.detailTab = b.dataset.dt; render(); });
      pnl.querySelector("#mts-mw-approve")?.addEventListener("click", () => { setStatus(w.id, "approved"); render(); });
      pnl.querySelector("#mts-mw-suspend")?.addEventListener("click", () => { setStatus(w.id, "suspended"); render(); });
      pnl.querySelector("#mts-mw-proj-f")?.addEventListener("submit", e => {
        e.preventDefault();
        const f = new FormData(e.target);
        const cur = assigns[w.id] || [];
        cur.push({ title: String(f.get("title")||"").trim(), note: String(f.get("note")||"").trim(), date: new Date().toISOString().slice(0,10) });
        assigns[w.id] = cur;
        wr(K.as, assigns);
        render();
      });
      pnl.querySelector("#mts-mw-rep-f")?.addEventListener("submit", e => {
        e.preventDefault();
        const f = new FormData(e.target);
        const cur = reports[w.id] || [];
        cur.push({ title: String(f.get("title")||"").trim(), summary: String(f.get("summary")||"").trim(), date: new Date().toISOString().slice(0,10) });
        reports[w.id] = cur;
        wr(K.rp, reports);
        render();
      });
      return;
    }

    const q = state.q.trim().toLowerCase();
    const filtered = all.filter(w => {
      if (state.tab !== "all" && w.status !== state.tab) return false;
      if (!q) return true;
      return [w.name, w.email, w.phone, w.id].some(v => String(v||"").toLowerCase().includes(q));
    });
    const counts = {
      all: all.length,
      pending: all.filter(x=>x.status==="pending").length,
      approved: all.filter(x=>x.status==="approved").length,
      suspended: all.filter(x=>x.status==="suspended").length
    };

    pnl.innerHTML = `
      <div class="mts-mw-head">
        <h3>Manage Worker (${counts.all})</h3>
        <button class="mts-mw-close" id="mts-mw-close">Close</button>
      </div>
      <div class="mts-mw-bar">
        <input id="mts-mw-q" placeholder="नाम, ईमेल या मोबाइल से खोजें..." value="${state.q.replace(/"/g,"&quot;")}">
        <span class="mts-mw-badge approved">Active: ${counts.approved}</span>
      </div>
      <div class="mts-mw-tabs">
        <button class="mts-mw-tab ${state.tab==="all"?"active":""}" data-t="all">All (${counts.all})</button>
        <button class="mts-mw-tab ${state.tab==="approved"?"active":""}" data-t="approved">Active (${counts.approved})</button>
        <button class="mts-mw-tab ${state.tab==="suspended"?"active":""}" data-t="suspended">Suspended (${counts.suspended})</button>
      </div>
      <div>
        ${filtered.length ? filtered.map(w => `
          <div class="mts-mw-card">
            <div class="mts-mw-row">
              <div>
                <b>${w.name}</b>
                <div class="mts-mw-sub">${w.phone || "—"} • ${w.email || "—"}</div>
                <div class="mts-mw-sub">बैंक: ${w.bank || "—"} • कमाई: ${inr(workerEarning(w))} • Projects: ${(assigns[w.id]||[]).length}</div>
              </div>
              <span class="mts-mw-badge ${w.status}">${w.status.toUpperCase()}</span>
            </div>
            <div class="mts-mw-actions">
              <button class="mts-mw-btn" data-open="${w.id}">Profile & Reports</button>
              ${w.status !== "approved" ? `<button class="mts-mw-btn ok" data-act="approved" data-id="${w.id}">${w.status==="suspended"?"Activate":"Approve"}</button>` : ""}
              ${w.status !== "suspended" ? `<button class="mts-mw-btn warn" data-act="suspended" data-id="${w.id}">Suspend</button>` : ""}
            </div>
          </div>
        `).join("") : "<div class=mts-mw-card><div class=mts-mw-sub>कोई Worker नहीं मिला।</div></div>"}
      </div>
      <form class="mts-mw-form" id="mts-mw-add">
      </form>
    `;

    pnl.querySelector("#mts-mw-close").onclick = () => bd.classList.remove("open");
    pnl.querySelector("#mts-mw-q").oninput = e => { state.q = e.target.value; render(); };
    pnl.querySelectorAll("[data-t]").forEach(b => b.onclick = () => { state.tab = b.dataset.t; render(); });
    pnl.querySelectorAll("[data-open]").forEach(b => b.onclick = () => { state.selId = b.dataset.open; state.detailTab = "profile"; render(); });
    pnl.querySelectorAll("[data-act]").forEach(b => b.onclick = () => { setStatus(b.dataset.id, b.dataset.act); render(); });
    pnl.querySelector("#mts-mw-add").onsubmit = e => {
      e.preventDefault();
      const f = new FormData(e.target);
      const id = "w-" + Date.now();
      const item = {
        id,
        name: String(f.get("name") || "").trim(),
        phone: String(f.get("phone") || "").trim(),
        email: String(f.get("email") || "").trim(),
        bank: String(f.get("bank") || "").trim(),
        ifsc: String(f.get("ifsc") || "").trim(),
        status: norm(f.get("status") || "pending")
      };
      const next = [...seedWorkers(), item];
      wr(K.wk, next);
      ov[id] = item.status;
      wr(K.ov, ov);
      render();
    };
  };

  document.addEventListener("click", e => {
    const sh = document.getElementById("mts-owner-clean-shell");
    if (!sh || e.target.closest("#mts-mw-panel")) return;
    const target = e.target.closest("button,a,div");
    if (!target || !sh.contains(target)) return;
    const txt = (target.textContent || "").trim().toLowerCase();
    if (txt === "manage worker" || (txt.startsWith("manage worker") && target.offsetHeight <= 180)) {
      e.preventDefault();
      e.stopPropagation();
      state.selId = null;
      render();
    }
  }, true);
})();


// === MTS_WITHDRAWALS_SAFE_V1 ===
(()=>{
  const K = {
    wk: "mts_owner_workers_v1",
    wd: "mts_owner_withdrawals_v1",
    py: "mts_owner_payouts_v1"
  };
  const rd = (k, f) => { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v ?? f; } catch { return f; } };
  const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const inr = n => "₹" + Number(n || 0).toLocaleString("en-IN");
  const today = () => new Date().toISOString().slice(0, 10);

  const getWithdrawals = () => {
    const cur = rd(K.wd, null);
    if (Array.isArray(cur)) return cur;
    const base = [{
      id: "wd-demo-1",
      workerId: "HgrDKS5sfAMogjVvzXihrX4JJE23",
      workerName: "Test Worker",
      phone: "9876543210",
      amount: 250,
      bank: "HDFC Bank • XXXX4321",
      ifsc: "HDFC0001234",
      status: "pending",
      requestedAt: today(),
      utr: ""
    }];
    wr(K.wd, base);
    return base;
  };

  const syncBank = (wId, wName, bank, ifsc) => {
    if (!bank && !ifsc) return;
    const list = rd(K.wk, []);
    let hit = false;
    const next = list.map((w, i) => {
      const id = String(w.id || w.phone || w.name || i);
      const match = (wId && id === String(wId)) || (wName && String(w.name || "").toLowerCase() === String(wName).toLowerCase());
      if (!match) return w;
      hit = true;
      return { ...w, bank: bank || w.bank || "", ifsc: ifsc || w.ifsc || "" };
    });
    if (hit) wr(K.wk, next);
  };

  const renderWd = (pnl) => {
    const list = getWithdrawals();
    const workers = rd(K.wk, []);
    const pending = list.filter(x => x.status === "pending");

    let box = pnl.querySelector("#mts-mw-wd-box");
    if (!box) {
      box = document.createElement("div");
      box.id = "mts-mw-wd-box";
      pnl.appendChild(box);
    }
    [...pnl.children].forEach(el => {
      if (el === box || el.classList.contains("mts-mw-head") || el.classList.contains("mts-mw-tabs")) {
        el.style.display = "";
      } else {
        el.style.display = "none";
      }
    });
    pnl.querySelectorAll(".mts-mw-tabs .mts-mw-tab").forEach(b => b.classList.toggle("active", b.dataset.t === "withdrawals"));

    box.innerHTML = `
      <div class="mts-mw-card">
        <div class="mts-mw-row">
          <div><b>Withdrawal Notifications <button type="button" class="mts-mw-btn" id="mts-wd-view-all" style="padding:4px 10px;font-size:11px;margin-left:8px;">View All</button></b><div class="mts-mw-sub">Pending: ${pending.length} • Total: ${list.length}</div></div>
          <span class="mts-mw-badge ${pending.length ? "pending" : "approved"}">${pending.length ? pending.length + " NEW" : "CLEAR"}</span>
        </div>
      </div>
      ${list.slice().reverse().map(w => `
        <div class="mts-mw-card">
          <div class="mts-mw-row">
            <div>
              <b>${w.workerName || "Worker"} • ${inr(w.amount)}</b>
              <div class="mts-mw-sub">${w.phone || "—"} • ${w.requestedAt || today()}</div>
              <div class="mts-mw-sub"><b>बैंक:</b> ${w.bank || "—"} • <b>IFSC:</b> ${w.ifsc || "—"}</div>
              ${w.utr ? `<div class="mts-mw-sub">UTR: ${w.utr}</div>` : ""}
            </div>
            <span class="mts-mw-badge ${w.status === "paid" ? "approved" : w.status === "rejected" ? "suspended" : "pending"}">${String(w.status || "pending").toUpperCase()}</span>
          </div>
          ${w.status === "pending" ? `
            <div class="mts-mw-actions">
              <input data-utr="${w.id}" placeholder="UTR / Txn ID (वैकल्पिक)" style="flex:1;min-width:130px;padding:6px 9px;border-radius:8px;border:1px solid #2b3c54;background:#0f1726;color:#fff;font-size:12px">
              <button class="mts-mw-btn ok" data-pay="${w.id}">Approve & Paid</button>
              <button class="mts-mw-btn warn" data-rej="${w.id}">Reject</button>
            </div>
          ` : ""}
        </div>
      `).join("")}
      
    `;

    box.querySelectorAll("[data-pay]").forEach(btn => btn.onclick = () => {
      const id = btn.dataset.pay;
      const utr = (box.querySelector('[data-utr="' + id + '"]')?.value || "").trim();
      const arr = getWithdrawals();
      const item = arr.find(x => x.id === id);
      if (!item || item.status === "paid") return;
      item.status = "paid";
      item.utr = utr || ("UTR-" + Date.now().toString().slice(-6));
      item.paidAt = today();
      wr(K.wd, arr);
      syncBank(item.workerId, item.workerName, item.bank, item.ifsc);
      const payouts = rd(K.py, []);
      payouts.push({ id: "pay-" + Date.now(), workerId: item.workerId, workerName: item.workerName, amount: Number(item.amount || 0), method: item.bank || "Bank Transfer", utr: item.utr, date: today(), source: "withdrawal" });
      wr(K.py, payouts);
      renderWd(pnl);
      attachTab();
    });

    box.querySelectorAll("[data-rej]").forEach(btn => btn.onclick = () => {
      const id = btn.dataset.rej;
      const arr = getWithdrawals().map(x => x.id === id ? { ...x, status: "rejected", rejectedAt: today() } : x);
      wr(K.wd, arr);
      renderWd(pnl);
      attachTab();
    });

  };

  const attachTab = () => {
    const pnl = document.getElementById("mts-mw-panel");
    if (!pnl) return;
    const tabs = pnl.querySelector(".mts-mw-tabs");
    if (!tabs || !tabs.querySelector("[data-t]")) return;
    const pending = getWithdrawals().filter(x => x.status === "pending").length;
    let wTab = tabs.querySelector("[data-t='withdrawals']");
    if (!wTab) {
      wTab = document.createElement("button");
      wTab.className = "mts-mw-tab";
      wTab.dataset.t = "withdrawals";
      wTab.onclick = () => renderWd(pnl);
      tabs.appendChild(wTab);
    }
    wTab.textContent = "Withdrawals (" + pending + ")";
    tabs.querySelectorAll("[data-t]").forEach(b => {
      if (b.dataset.t === "withdrawals") return;
      b.addEventListener("click", () => {
        const box = pnl.querySelector("#mts-mw-wd-box");
        if (box) box.style.display = "none";
        [...pnl.children].forEach(el => { if (el !== box) el.style.display = ""; });
      }, { once: true });
    });
  };

  document.addEventListener("click", () => {
    setTimeout(attachTab, 80);
  });
})();
(()=>{const lockWorker=()=>{if(localStorage.getItem("mts_active_role")==="worker"){document.body.dataset.mtsMode="worker";document.body.dataset.role="worker";const w=document.getElementById("worker-dashboard-screen");if(w){w.classList.remove("hidden");w.classList.add("active");}}};lockWorker();setInterval(lockWorker,1500);})();

// === MTS_WD_VIEW_ALL_WORKER_FLOW ===
(()=>{
  const readAllWd=()=>{
    const out=[];
    try{
      for(const k of Object.keys(localStorage)){
        if(!/wd|withdraw/i.test(k))continue;
        const v=JSON.parse(localStorage.getItem(k)||"null");
        if(Array.isArray(v))out.push(...v);
      }
    }catch{}
    const seen=new Set();
    return out.filter(x=>{
      if(!x||typeof x!=="object")return false;
      const id=String(x.id||(x.workerName||x.name||"")+"|"+(x.amount||"")+"|"+(x.requestedAt||""));
      if(seen.has(id))return false;
      seen.add(id);
      return Boolean(x.workerName||x.name||x.amount||x.bank||x.ifsc);
    });
  };

  const renderWdAll=(panel)=>{
    const btn=panel.querySelector("#mts-wd-view-all");
    if(!btn)return;
    let box=panel.querySelector("#mts-wd-all-box");
    if(!box){
      box=document.createElement("div");
      box.id="mts-wd-all-box";
      box.style.cssText="margin-top:10px;padding:10px;border-radius:10px;background:rgba(15,23,42,0.92);border:1px solid rgba(148,163,184,0.28);font-size:12px;max-height:280px;overflow:auto;display:none;";
      btn.parentElement.appendChild(box);
    }
    const rows=readAllWd();
    box.innerHTML=rows.length
      ? rows.map(r=>`<div style="padding:8px 0;border-bottom:1px solid rgba(148,163,184,0.16);line-height:1.45;">
          <b>${r.workerName||r.name||"Worker"}</b> • ₹${r.amount||0} • <span>${String(r.status||"pending").toUpperCase()}</span><br>
          <span>Phone: ${r.phone||"-"}</span><br>
          <span>Bank/Account: ${r.bank||"-"} • IFSC: ${r.ifsc||"-"}</span>
          ${r.utr?`<br><span>UTR: ${r.utr}</span>`:""}
        </div>`).join("")
      : `<div style="opacity:.75;">अभी कोई withdrawal notification नहीं है।</div>`;
    return box;
  };

  const bindOwnerViewAll=()=>{
    const btn=document.getElementById("mts-wd-view-all");
    if(!btn||btn.dataset.bound)return;
    btn.dataset.bound="1";
    btn.onclick=()=>{
      const panel=document.getElementById("mts-mw-panel")||btn.closest(".mts-mw-panel,section,div");
      if(!panel)return;
      const box=renderWdAll(panel);
      if(!box)return;
      const open=box.dataset.open==="1";
      box.dataset.open=open?"0":"1";
      box.style.display=open?"none":"block";
      btn.textContent=open?"View All":"Hide";
    };
  };

  const mountWorkerWdForm=()=>{
    if(localStorage.getItem("mts_active_role")!=="worker")return;
    const host=document.getElementById("worker-dashboard-screen");
    if(!host||host.querySelector("#mts-worker-wd-card"))return;
    const card=document.createElement("div");
    card.id="mts-worker-wd-card";
    card.style.cssText="margin:12px 0;padding:12px;border-radius:12px;background:rgba(15,23,42,0.85);border:1px solid rgba(148,163,184,0.25);";
    card.innerHTML=`
      <div style="font-weight:700;margin-bottom:8px;">Withdrawal Request</div>
      <div style="display:grid;gap:8px;">
        <input id="mts-w-amount" type="number" min="1" placeholder="Amount (₹)">
        <input id="mts-w-bank" type="text" placeholder="Bank / Account Number">
        <input id="mts-w-ifsc" type="text" placeholder="IFSC Code">
        <button type="button" id="mts-w-submit" class="mts-mw-btn">Send Withdrawal Request</button>
        <div id="mts-w-msg" style="font-size:12px;opacity:.85;"></div>
      </div>`;
    host.appendChild(card);
    card.querySelector("#mts-w-submit").onclick=()=>{
      const amount=Number(card.querySelector("#mts-w-amount").value||0);
      const bank=card.querySelector("#mts-w-bank").value.trim();
      const ifsc=card.querySelector("#mts-w-ifsc").value.trim().toUpperCase();
      const msg=card.querySelector("#mts-w-msg");
      if(!amount||!bank||!ifsc){msg.textContent="Amount, Bank/Account और IFSC भरें।";return;}
      const key="mts_withdrawals";
      let arr=[];
      try{arr=JSON.parse(localStorage.getItem(key)||"[]");if(!Array.isArray(arr))arr=[];}catch{arr=[];}
      arr.unshift({
        id:"wd-"+Date.now(),
        workerName:localStorage.getItem("mts_worker_name")||"Worker",
        phone:localStorage.getItem("mts_worker_phone")||"",
        amount,bank,ifsc,status:"pending",
        requestedAt:new Date().toISOString().slice(0,10),utr:""
      });
      localStorage.setItem(key,JSON.stringify(arr));
      msg.textContent="Withdrawal request भेज दी गई है।";
    };
  };

  setInterval(()=>{bindOwnerViewAll();mountWorkerWdForm();},900);
})();

// === MTS_FULL_SYNC_FIX_V3 ===
(()=>{
  const getDb=()=>window.db||window.firestore||null;

  const readWithdrawals=()=>{
    const out=[];
    try{
      for(const k of Object.keys(localStorage)){
        if(!/wd|withdraw/i.test(k))continue;
        const v=JSON.parse(localStorage.getItem(k)||"null");
        if(Array.isArray(v))out.push(...v);
      }
    }catch{}
    const seen=new Set();
    return out.filter(x=>{
      if(!x||typeof x!=="object")return false;
      const id=String(x.id||x.docId||((x.workerName||x.name||"")+"|"+(x.amount||"")+"|"+(x.requestedAt||x.createdAt||"")));
      if(seen.has(id))return false;
      seen.add(id);
      return Boolean(x.workerName||x.name||x.amount||x.bank||x.ifsc);
    });
  };

  const syncWdCounts=(panel)=>{
    if(!panel)return;
    const rows=readWithdrawals();
    const pending=rows.filter(r=>String(r.status||"pending").toLowerCase()==="pending").length;
    panel.querySelectorAll("button").forEach(btn=>{
      if(/^Withdrawals\s*\(/i.test((btn.textContent||"").trim())){
        btn.textContent=`Withdrawals (${pending})`;
      }
    });
    panel.querySelectorAll("*").forEach(el=>{
      if(el.children.length===0 && /Pending:\s*\d+\s*[•|]\s*Total:\s*\d+/i.test(el.textContent||"")){
        el.textContent=`Pending: ${pending} • Total: ${rows.length}`;
      }
    });
  };

  const markPaidWithUtr=async(row,utr)=>{
    row.status="paid";
    row.utr=utr;
    row.paidAt=new Date().toISOString().slice(0,10);
    try{
      const cur=JSON.parse(localStorage.getItem("mts_withdrawals")||"[]");
      const next=cur.map(x=>(x.id===row.id?{...x,...row}:x));
      localStorage.setItem("mts_withdrawals",JSON.stringify(next));
    }catch{}
    try{
      const db=getDb();
      if(db && window.doc && window.updateDoc && row.docId){
        await window.updateDoc(window.doc(db,"withdrawals",row.docId),{status:"paid",utr,paidAt:row.paidAt});
      }
    }catch{}
  };

  const renderWdBox=(panel,box)=>{
    const rows=readWithdrawals();
    box.innerHTML=rows.length
      ? rows.map((r,i)=>{
          const st=String(r.status||"pending").toLowerCase();
          return `<div data-wd-i="${i}" style="padding:8px 0;border-bottom:1px solid rgba(148,163,184,0.18);line-height:1.45;">
            <b>${r.workerName||r.name||"Worker"}</b> • ₹${r.amount||0} • <b>${st.toUpperCase()}</b><br>
            <span>Phone: ${r.phone||"-"}</span><br>
            <span>Bank: ${r.bank||"-"} • IFSC: ${r.ifsc||"-"}</span><br>
            <span>UTR: ${r.utr||"-"}</span>
            ${st!=="paid"?`<div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap;">
              <input data-utr-in="${i}" type="text" value="${r.utr||""}" placeholder="Enter UTR" style="padding:4px 8px;border-radius:6px;border:1px solid #334155;background:#0f172a;color:#fff;font-size:12px;">
              <button type="button" class="mts-mw-btn ok" data-pay-i="${i}" style="padding:4px 10px;font-size:11px;">Mark Paid & Save UTR</button>
            </div>`:""}
          </div>`;
        }).join("")
      : `<div style="opacity:.75;">कोई withdrawal request नहीं मिली।</div>`;

    box.querySelectorAll("[data-pay-i]").forEach(btn=>{
      btn.onclick=async()=>{
        const idx=Number(btn.getAttribute("data-pay-i"));
        const row=rows[idx];
        const inp=box.querySelector(`[data-utr-in="${idx}"]`);
        const utr=(inp?.value||"").trim().toUpperCase();
        if(!utr){alert("कृपया UTR डालें।");return;}
        await markPaidWithUtr(row,utr);
        syncWdCounts(panel);
        renderWdBox(panel,box);
      };
    });
  };

  const enhanceOwnerPanel=()=>{
    const panel=document.getElementById("mts-mw-panel");
    if(!panel)return;
    syncWdCounts(panel);

    const viewBtn=panel.querySelector("#mts-wd-view-all")||document.getElementById("mts-wd-view-all");
    if(viewBtn && !viewBtn.dataset.v3){
      viewBtn.dataset.v3="1";
      viewBtn.onclick=()=>{
        let box=panel.querySelector("#mts-wd-all-box");
        if(!box){
          box=document.createElement("div");
          box.id="mts-wd-all-box";
          box.style.cssText="display:none;margin-top:8px;padding:10px;border-radius:10px;background:rgba(15,23,42,0.95);border:1px solid rgba(148,163,184,0.3);font-size:12px;max-height:320px;overflow:auto;";
          viewBtn.parentElement.appendChild(box);
        }
        const open=box.dataset.open==="1";
        if(open){box.dataset.open="0";box.style.display="none";viewBtn.textContent="View All";return;}
        renderWdBox(panel,box);
        box.dataset.open="1";
        box.style.display="block";
        viewBtn.textContent="Hide";
      };
    }

    // Worker cards: ensure Approve (if pending) + Remove (DB/local cleanup)
    panel.querySelectorAll("button").forEach(btn=>{
      const t=(btn.textContent||"").trim();
      const card=btn.closest(".mts-mw-card,div");
      if(!card||card.dataset.v3Actions)return;
      if(t==="Suspend"||t==="Activate"){
        card.dataset.v3Actions="1";
        if(!card.querySelector("[data-v3-remove]")){
          const rm=document.createElement("button");
          rm.type="button";
          rm.className="mts-mw-btn danger";
          rm.setAttribute("data-v3-remove","1");
          rm.textContent="Remove";
          rm.style.cssText="margin-left:6px;";
          rm.onclick=async()=>{
            if(!confirm("क्या आप इस worker को हटाना चाहते हैं?"))return;
            const uid=card.getAttribute("data-uid")||card.dataset.workerId||"";
            try{
              const db=getDb();
              if(db && window.doc && window.deleteDoc && uid){
                await window.deleteDoc(window.doc(db,"workers",uid));
              }
            }catch{}
            card.remove();
          };
          btn.insertAdjacentElement("afterend",rm);
        }
      }
    });
  };

  // Worker withdrawal submit: save local + Firestore (if available)
  document.addEventListener("click",async(e)=>{
    const btn=e.target.closest("#mts-w-submit");
    if(!btn)return;
    setTimeout(async()=>{
      try{
        const arr=JSON.parse(localStorage.getItem("mts_withdrawals")||"[]");
        const top=arr[0];
        const db=getDb();
        if(top && !top.docId && db && window.collection && window.addDoc){
          const ref=await window.addDoc(window.collection(db,"withdrawals"),{...top,createdAt:new Date().toISOString()});
          top.docId=ref.id;
          localStorage.setItem("mts_withdrawals",JSON.stringify(arr));
        }
      }catch{}
    },120);
  });

  setInterval(enhanceOwnerPanel,700);
})();

// === MTS_AUTO_WD_DEDUP_V4 ===
(()=>{
  const readWdUnique=()=>{
    const out=[];
    try{
      for(const k of Object.keys(localStorage)){
        if(!/wd|withdraw/i.test(k))continue;
        const v=JSON.parse(localStorage.getItem(k)||"null");
        if(Array.isArray(v))out.push(...v);
      }
    }catch{}
    const seen=new Set();
    return out.filter(x=>{
      if(!x||typeof x!=="object")return false;
      const sig=[
        String(x.id||x.docId||"").trim(),
        String(x.workerName||x.name||"").trim().toLowerCase(),
        String(x.amount||"").trim(),
        String(x.bank||"").trim(),
        String(x.ifsc||"").trim().toUpperCase(),
        String(x.requestedAt||x.createdAt||"").slice(0,10)
      ].join("|");
      const key=x.id||x.docId||sig;
      if(seen.has(key))return false;
      seen.add(key);
      return Boolean(x.workerName||x.name||x.amount||x.bank||x.ifsc);
    });
  };

  const syncPanelAuto=()=>{
    const panel=document.getElementById("mts-mw-panel");
    if(!panel)return;

    const rows=readWdUnique();
    const pending=rows.filter(r=>String(r.status||"pending").toLowerCase()==="pending").length;

    // 1) Auto-sync Withdrawals tab count
    panel.querySelectorAll("button,[role=tab]").forEach(btn=>{
      const txt=(btn.textContent||"").trim();
      if(/^Withdrawals\s*\(/i.test(txt)){
        const target=`Withdrawals (${pending})`;
        if(txt!==target)btn.textContent=target;
      }
    });

    // 2) Auto-sync Pending • Total line
    panel.querySelectorAll("*").forEach(el=>{
      if(el.children.length===0 && /Pending:\s*\d+\s*[•|]\s*Total:\s*\d+/i.test(el.textContent||"")){
        const target=`Pending: ${pending} • Total: ${rows.length}`;
        if(el.textContent!==target)el.textContent=target;
      }
    });

    // 3) Hide duplicate outer withdrawal cards while View All box is open
    const box=panel.querySelector("#mts-wd-all-box");
    const isOpen=Boolean(box && box.dataset.open==="1" && box.style.display!=="none");
    const wdSection=panel.querySelector("#mts-wd-view-all")?.closest("section,div");
    const cardsContainer=wdSection?.parentElement||panel;

    cardsContainer.querySelectorAll(":scope > div, :scope > .mts-mw-card").forEach(card=>{
      if(card.contains(box)||card.querySelector("#mts-wd-view-all"))return;
      const t=(card.textContent||"");
      const looksLikeWdCard=/UTR:|IFSC:|बैंक:|PENDING|PAID/i.test(t) && /₹/.test(t);
      if(looksLikeWdCard){
        card.style.display=isOpen?"none":"";
      }
    });
  };

  // Auto-refresh on storage changes & every 600ms
  window.addEventListener("storage",()=>setTimeout(syncPanelAuto,50));
  setInterval(syncPanelAuto,600);
})();

// === MTS_WD_DEDUP_FIX_V6 ===
(()=>{
  const syncSingleView = ()=>{
    const panel = document.getElementById("mts-mw-panel");
    if(!panel) return;

    const box = panel.querySelector("#mts-wd-all-box");
    const viewBtn = panel.querySelector("#mts-wd-view-all") || document.getElementById("mts-wd-view-all");
    const isOpen = Boolean(box && box.dataset.open === "1" && box.style.display !== "none");

    panel.querySelectorAll("div,article,section").forEach(el=>{
      if(el === panel || el.contains(panel) || el.id === "mts-mw-panel") return;
      if(box && (el === box || el.contains(box) || box.contains(el))) return;
      if(viewBtn && (el === viewBtn || el.contains(viewBtn))) return;
      if(el.querySelector && (el.querySelector("#mts-wd-view-all") || el.querySelector("#mts-wd-all-box"))) return;

      const t = (el.textContent || "");
      const hasAction = Boolean(el.querySelector("button,input"));
      const isOuterCard = (
        /UTR\s*\/\s*Txn\s*ID|Approve\s*&\s*Paid|Reject/i.test(t) ||
        (/बैंक:|IFSC:/i.test(t) && /₹/.test(t) && hasAction && t.length < 700)
      );
      if(isOuterCard){
        el.style.display = isOpen ? "none" : "";
      }
    });
  };

  setInterval(syncSingleView, 350);
})();

// === MTS_WD_DEDUP_FIX_V7 ===
(()=>{
  const syncSingleViewV7 = ()=>{
    const panel = document.getElementById("mts-mw-panel");
    if(!panel) return;

    const box = panel.querySelector("#mts-wd-all-box");
    const isOpen = Boolean(box && box.dataset.open === "1" && box.style.display !== "none");

    panel.querySelectorAll("div,article,section").forEach(el=>{
      if(el === panel || el.contains(panel) || el.id === "mts-mw-panel") return;
      if(box && (el === box || el.contains(box) || box.contains(el))) return;
      if(el.querySelector && (el.querySelector("#mts-wd-view-all") || el.querySelector("#mts-wd-all-box"))) return;

      const t = (el.textContent || "");
      const hasAction = Boolean(el.querySelector("button,input"));
      const isOuterCard = (
        /UTR\s*\/\s*Txn\s*ID|Approve\s*&\s*Paid|Reject/i.test(t) ||
        (/बैंक:|IFSC:/i.test(t) && /₹/.test(t) && hasAction && t.length < 700)
      );

      if(isOuterCard){
        if(isOpen){
          el.dataset.mtsV7Hidden = "1";
          el.style.setProperty("display", "none", "important");
        } else if(el.dataset.mtsV7Hidden === "1"){
          delete el.dataset.mtsV7Hidden;
          el.style.removeProperty("display");
        }
      }
    });
  };

  setInterval(syncSingleViewV7, 300);
})();

// === MTS_WD_LOCK_TERMINAL_V8 ===
(()=>{
  const lockTerminalRows = ()=>{
    const box = document.getElementById("mts-wd-all-box");
    if(!box) return;

    box.querySelectorAll("[data-wd-i], div").forEach(item=>{
      const txt = (item.textContent || "");
      const isTerminal = /\b(REJECTED|PAID|APPROVED)\b/i.test(txt);
      if(!isTerminal) return;

      const payBtn = item.querySelector("[data-pay-i], button");
      const utrInp = item.querySelector("[data-utr-in], input");
      if(payBtn && /UTR|Paid/i.test(payBtn.textContent || "")){
        payBtn.disabled = true;
        payBtn.style.setProperty("display", "none", "important");
      }
      if(utrInp){
        utrInp.disabled = true;
        utrInp.style.setProperty("display", "none", "important");
      }
    });
  };

  setInterval(lockTerminalRows, 300);
})();

// === MTS_WORKER_CLEAN_BLANK_V1 ===
(()=>{
  const isOwnerActive = ()=>{
    const t = document.body ? (document.body.innerText || "") : "";
    return /OWNER PROFILE|Manage Worker|Paid Amount/i.test(t);
  };

  const cleanWorkerShell = ()=>{
    if(isOwnerActive()) return;

    // 1. Remove full-screen blank/stuck overlays when no modal content is inside
    document.querySelectorAll("div,section,main").forEach(el=>{
      const r = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      if(!r || r.width < 260 || r.height < 320) return;
      const cs = getComputedStyle(el);
      const isOverlay = (cs.position === "fixed" || cs.position === "sticky") && parseFloat(cs.opacity || "1") > 0;
      const txt = (el.innerText || "").trim();
      const hasControls = el.querySelector("button,input,select,textarea,a[href]");
      if(isOverlay && !txt && !hasControls){
        el.style.setProperty("display", "none", "important");
      }
    });

    // 2. Hide legacy unstyled worker nav/dump blocks
    const legacyMarks = [
      "Submit Work", "Payment History", "Completed Work",
      "No motivational videos published yet", "Need Help? Contact Support"
    ];
    document.querySelectorAll("div,section,nav,header").forEach(el=>{
      if(el.closest("#mts-mw-panel") || el.dataset.mtsCleanKeep === "1") return;
      const txt = (el.innerText || "").trim();
      if(!txt || txt.length > 1800) return;
      const hits = legacyMarks.filter(k => txt.includes(k)).length;
      const hasBrokenImg = Array.from(el.querySelectorAll("img")).some(img => !img.complete || img.naturalWidth === 0);
      if(hits >= 2 || (hasBrokenImg && /Worker profile photo/i.test(txt))){
        el.style.setProperty("display", "none", "important");
      }
    });

    // 3. Collapse giant empty vertical spacer above AVAILABLE PROJECTS
    const projBox = Array.from(document.querySelectorAll("div,section")).find(el =>
      /AVAILABLE PROJECTS/i.test((el.innerText || "").slice(0, 80)) &&
      (el.innerText || "").length < 500
    );
    if(projBox && projBox.parentElement){
      const prev = projBox.previousElementSibling;
      if(prev && prev.getBoundingClientRect().height > 180 && !(prev.innerText || "").trim()){
        prev.style.setProperty("display", "none", "important");
      }
    }
  };

  setInterval(cleanWorkerShell, 350);
})();




// === MTS_WORKER_FULL_V6 ===
(()=>{
  const ROOT_ID = "mts-wk-dash-v3";
  const MODAL_ID = "mts-wk-modal-v3";
  const STYLE_ID = "mts-wk-lock-css-v6";
  const CACHE_KEY = "mts_wk_v3_cache";
  let lastSig = "";

  const isOwnerView = ()=>{
    const t = document.body ? (document.body.innerText || "") : "";
    return /OWNER PROFILE|Manage Worker|Paid Amount/i.test(t);
  };

  const ensureLockStyle = ()=>{
    if(document.getElementById(STYLE_ID)) return;
    const st = document.createElement("style");
    st.id = STYLE_ID;
    st.textContent = `
      html.mts-wk-boot, body.mts-wk-boot {
        background:#071226 !important;
        color:#f8fafc !important;
      }
      body.mts-wk-active > :not(#${ROOT_ID}):not(#${MODAL_ID}):not(script):not(style){
        display:none !important;
        visibility:hidden !important;
      }
      #${ROOT_ID}{
        position:relative !important;
        z-index:10 !important;
        min-height:100vh;
        background:#071226;
        color:#f8fafc;
        padding:14px;
        font-family:system-ui,sans-serif;
        box-sizing:border-box;
      }
    `;
    (document.head || document.documentElement).appendChild(st);
  };

  const getStore = ()=>{
    try { return JSON.parse(localStorage.getItem("mts_wk_v3_state") || "{}"); }
    catch { return {}; }
  };
  const setStore = (s)=>{
    try { localStorage.setItem("mts_wk_v3_state", JSON.stringify(s)); } catch {}
  };

  const readWithdrawals = ()=>{
    const keys = Object.keys(localStorage).filter(k => /wd|withdraw/i.test(k));
    const out = [];
    for(const k of keys){
      try{
        const v = JSON.parse(localStorage.getItem(k) || "null");
        const arr = Array.isArray(v) ? v : (v && Array.isArray(v.items) ? v.items : []);
        for(const item of arr){
          if(item && (item.amount || item.amt)){
            out.push({
              id: item.id || item.docId || k,
              amount: Number(item.amount ?? item.amt ?? 0) || 0,
              status: String(item.status || "PENDING").toUpperCase(),
              utr: item.utr || item.txnId || item.ref || "",
              bank: item.bank || item.bankName || "",
              ifsc: item.ifsc || "",
              date: item.date || item.createdAt || ""
            });
          }
        }
      }catch{}
    }
    return out;
  };

  const computeEarnings = ()=>{
    const st = getStore();
    const wds = readWithdrawals();
    const paidTotal = wds.filter(x => x.status === "PAID").reduce((a,b)=>a+b.amount, 0);
    const pendingHold = wds.filter(x => x.status === "PENDING").reduce((a,b)=>a+b.amount, 0);
    const totalEarning = Math.max(Number(st.totalEarning ?? 500) || 0, paidTotal + pendingHold);
    const todayEarning = Number(st.todayEarning ?? 250) || 0;
    const receivedAmount = paidTotal > 0 ? paidTotal : (Number(st.receivedAmount ?? 200) || 0);
    const available = Math.max(0, totalEarning - receivedAmount - pendingHold);
    return { todayEarning, totalEarning, receivedAmount, pendingHold, available, wds };
  };

  const hideLegacyOutside = ()=>{
    ensureLockStyle();
    document.documentElement.classList.add("mts-wk-boot");
    if(document.body){
      document.body.classList.add("mts-wk-boot", "mts-wk-active");
      Array.from(document.body.children).forEach(el=>{
        if(el.id === ROOT_ID || el.id === MODAL_ID || el.tagName === "SCRIPT" || el.tagName === "STYLE") return;
        el.style.setProperty("display", "none", "important");
        el.style.setProperty("visibility", "hidden", "important");
      });
    }
  };

  const buildShellHtml = (name, photo, e)=>{
    return `
      <div style="max-width:460px;margin:0 auto;display:grid;gap:12px;">
        <div style="display:flex;align-items:center;gap:12px;background:#0f1f3d;border:1px solid #1e3a5f;border-radius:16px;padding:14px;">
          <div style="width:62px;height:62px;border-radius:14px;background:#2563eb;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:18px;overflow:hidden;">
            ${photo ? `<img src="${photo}" style="width:100%;height:100%;object-fit:cover;">` : "MTS"}
          </div>
          <div style="flex:1;min-width:0;">
            <div style="font-weight:800;font-size:15px;letter-spacing:.4px;">${name}</div>
            <div style="font-size:11px;color:#94a3b8;">WORKER PROFILE</div>
            <div style="display:flex;gap:6px;margin-top:8px;">
              <label style="background:#1d4ed8;padding:4px 10px;border-radius:8px;font-size:11px;cursor:pointer;">Add Photos<input id="mts-wk-photo-in" type="file" accept="image/*" style="display:none;"></label>
              <button id="mts-wk-photo-rm" style="background:#3f1d2e;color:#fda4af;border:0;padding:4px 10px;border-radius:8px;font-size:11px;cursor:pointer;">Remove</button>
            </div>
          </div>
          <button id="mts-wk-logout" style="background:#2a1724;color:#f87171;border:1px solid #5c2b3a;border-radius:10px;padding:8px 12px;font-weight:700;cursor:pointer;">LOGOUT</button>
        </div>

        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">
          <div data-wk-open="reports" style="background:#0f1f3d;border:1px solid #1e3a5f;border-radius:14px;padding:12px 8px;text-align:center;cursor:pointer;">
            <div style="font-size:18px;font-weight:800;">₹${e.todayEarning}</div>
            <div style="font-size:11px;color:#94a3b8;margin-top:3px;">Today Earning</div>
          </div>
          <div data-wk-open="reports" style="background:#0f1f3d;border:1px solid #1e3a5f;border-radius:14px;padding:12px 8px;text-align:center;cursor:pointer;">
            <div style="font-size:18px;font-weight:800;">₹${e.totalEarning}</div>
            <div style="font-size:11px;color:#94a3b8;margin-top:3px;">Total Earning</div>
          </div>
          <div data-wk-open="received" style="background:#0f1f3d;border:1px solid #1e3a5f;border-radius:14px;padding:12px 8px;text-align:center;cursor:pointer;">
            <div style="font-size:18px;font-weight:800;">₹${e.receivedAmount}</div>
            <div style="font-size:11px;color:#94a3b8;margin-top:3px;">Received Amount</div>
          </div>
        </div>

        <div style="background:#0f294a;border:1px solid #1e4976;border-radius:16px;padding:14px;">
          <div style="font-size:12px;font-weight:700;letter-spacing:.6px;color:#cbd5e1;margin-bottom:8px;">AVAILABLE PROJECTS</div>
          <button data-wk-open="projects" style="width:100%;background:#e2e8f0;color:#0f172a;border:0;border-radius:8px;padding:8px;font-weight:700;text-align:left;margin-bottom:10px;cursor:pointer;">View All</button>
          <div style="font-size:14px;font-weight:600;">वीडियो एडिटिंग कैसे सीखें (PDF Guide) • ₹199</div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <button data-wk-open="projects" style="background:#1d4ed8;color:#fff;border:0;border-radius:16px;padding:24px 12px;font-size:15px;font-weight:700;cursor:pointer;">My Projects</button>
          <button data-wk-open="offers" style="background:#0f766e;color:#fff;border:0;border-radius:16px;padding:24px 12px;font-size:15px;font-weight:700;cursor:pointer;">Company Offers</button>
          <button data-wk-open="reports" style="background:#6d28d9;color:#fff;border:0;border-radius:16px;padding:24px 12px;font-size:15px;font-weight:700;cursor:pointer;">My Reports</button>
          <button data-wk-open="videos" style="background:#9a3412;color:#fff;border:0;border-radius:16px;padding:24px 12px;font-size:15px;font-weight:700;cursor:pointer;">Motivational Videos</button>
          <button data-wk-open="shopping" style="background:#1e40af;color:#fff;border:0;border-radius:16px;padding:24px 12px;font-size:15px;font-weight:700;cursor:pointer;">Shopping</button>
          <button data-wk-open="withdrawal" style="background:#d97706;color:#fff;border:0;border-radius:16px;padding:24px 12px;font-size:15px;font-weight:700;cursor:pointer;">Withdrawal</button>
        </div>

        <button data-wk-open="support" style="width:100%;background:#115e59;color:#fff;border:0;border-radius:16px;padding:18px;font-size:15px;font-weight:700;cursor:pointer;">SUPPORT & HELP</button>
      </div>
    `;
  };

  const openModal = (title, bodyHtml)=>{
    let m = document.getElementById(MODAL_ID);
    if(!m){
      m = document.createElement("div");
      m.id = MODAL_ID;
      m.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(2,6,23,.85);display:flex;align-items:center;justify-content:center;padding:14px;";
      document.body.appendChild(m);
    }
    m.innerHTML = `
      <div style="width:100%;max-width:460px;max-height:84vh;overflow:auto;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:16px;padding:16px;font-family:system-ui,sans-serif;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <strong style="font-size:16px;">${title}</strong>
          <button id="mts-wk-m-close" style="background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:8px;padding:5px 10px;cursor:pointer;">Close</button>
        </div>
        <div>${bodyHtml}</div>
      </div>`;
    m.style.display = "flex";
    m.querySelector("#mts-wk-m-close").onclick = ()=>{ m.style.display = "none"; };
    m.onclick = (e)=>{ if(e.target === m) m.style.display = "none"; };
  };

  const openPanel = (key)=>{
    const e = computeEarnings();
    const st = getStore();
    if(key === "received"){
      const paidRows = e.wds.filter(x => x.status === "PAID");
      const listHtml = paidRows.length ? paidRows.map(r=>`
        <div style="padding:10px;border:1px solid #1e293b;border-radius:10px;margin-bottom:8px;background:#111827;">
          <div style="display:flex;justify-content:space-between;"><b>₹${r.amount}</b><span style="color:#4ade80;">PAID</span></div>
          <div style="font-size:12px;color:#cbd5e1;margin-top:4px;">UTR: ${r.utr || "Pending sync"}</div>
          <div style="font-size:11px;color:#94a3b8;">${r.date || ""}</div>
        </div>`).join("") : `<div style="color:#94a3b8;font-size:13px;">कुल प्राप्त राशि: ₹${e.receivedAmount}. नया UTR भुगतान आते ही यहाँ दिखेगा।</div>`;
      openModal("Received Amount", `<div style="margin-bottom:10px;font-size:14px;">Total Received: <b style="color:#4ade80;">₹${e.receivedAmount}</b></div>${listHtml}`);
    } else if(key === "withdrawal"){
      const histHtml = e.wds.length ? e.wds.map(r=>{
        const badge = r.status === "PAID" ? "#4ade80" : (r.status === "REJECTED" ? "#f87171" : "#fbbf24");
        const note = r.status === "REJECTED" ? "Balance Refunded" : (r.utr ? `UTR: ${r.utr}` : "Awaiting owner review");
        return `<div style="padding:10px;border:1px solid #1e293b;border-radius:10px;margin-bottom:8px;background:#111827;">
          <div style="display:flex;justify-content:space-between;"><b>₹${r.amount}</b><span style="color:${badge};">${r.status}</span></div>
          <div style="font-size:12px;color:#cbd5e1;margin-top:3px;">${note}</div>
        </div>`;
      }).join("") : `<div style="color:#94a3b8;font-size:12px;">अभी कोई विड्रॉल रिक्वेस्ट नहीं है।</div>`;
      openModal("Withdrawal", `
        <div style="display:flex;gap:8px;margin-bottom:12px;font-size:12px;">
          <div style="flex:1;background:#111827;padding:8px;border-radius:10px;">Available<br><b style="color:#38bdf8;">₹${e.available}</b></div>
          <div style="flex:1;background:#111827;padding:8px;border-radius:10px;">Pending Hold<br><b style="color:#fbbf24;">₹${e.pendingHold}</b></div>
        </div>
        <div style="display:grid;gap:8px;margin-bottom:14px;">
          <input id="mts-wd-amt" type="number" placeholder="Amount (₹)" style="padding:9px;border-radius:8px;border:1px solid #334155;background:#020617;color:#fff;">
          <input id="mts-wd-bank" placeholder="Bank / UPI" value="${st.bank || ""}" style="padding:9px;border-radius:8px;border:1px solid #334155;background:#020617;color:#fff;">
          <input id="mts-wd-ifsc" placeholder="IFSC Code" value="${st.ifsc || ""}" style="padding:9px;border-radius:8px;border:1px solid #334155;background:#020617;color:#fff;">
          <button id="mts-wd-submit" style="padding:10px;border-radius:10px;border:0;background:#d97706;color:#fff;font-weight:600;cursor:pointer;">Submit Withdrawal</button>
        </div>
        <div style="font-size:13px;margin-bottom:6px;"><b>History</b></div>
        ${histHtml}
      `);
      const btn = document.getElementById("mts-wd-submit");
      if(btn) btn.onclick = ()=>{
        const amt = Number(document.getElementById("mts-wd-amt").value || 0);
        const bank = (document.getElementById("mts-wd-bank").value || "").trim();
        const ifsc = (document.getElementById("mts-wd-ifsc").value || "").trim();
        if(amt <= 0 || amt > e.available) return alert("Valid available amount डालें।");
        const cur = JSON.parse(localStorage.getItem("mts_wk_wd_list") || "[]");
        cur.unshift({ id:"wd_"+Date.now(), amount:amt, status:"PENDING", bank, ifsc, date:new Date().toLocaleString("en-IN") });
        localStorage.setItem("mts_wk_wd_list", JSON.stringify(cur));
        setStore({ ...st, bank, ifsc });
        document.getElementById(MODAL_ID).style.display = "none";
        lastSig = "";
        renderWorkerDash(true);
      };
    } else if(key === "projects"){
      openModal("My Projects", `<div style="font-size:13px;line-height:1.6;">• Telecalling KYC & SIP Follow-up — <b>Active</b><br>• वीडियो एडिटिंग कैसे सीखें (PDF Guide) — <b>₹199</b></div>`);
    } else if(key === "offers"){
      openModal("Company Offers", `<div style="font-size:13px;line-height:1.6;">• Daily 25 Verified Calls Bonus — <b>₹100</b><br>• Weekly Target Completion — <b>Extra Incentive</b></div>`);
    } else if(key === "reports"){
      openModal("My Reports", `<div style="font-size:13px;line-height:1.6;">Today Earning: <b>₹${e.todayEarning}</b><br>Total Earning: <b>₹${e.totalEarning}</b><br>Received Amount: <b>₹${e.receivedAmount}</b></div>`);
    } else if(key === "videos"){
      openModal("Motivational Videos", `<div style="font-size:13px;color:#cbd5e1;">ट्रेनिंग और मोटिवेशन वीडियो यहाँ दिखेंगे।</div>`);
    } else if(key === "shopping"){
      openModal("Shopping", `<div style="font-size:13px;color:#cbd5e1;">Digital Guides & Work Kits यहाँ उपलब्ध होंगे।</div>`);
    } else if(key === "support"){
      openModal("Support & Help", `<div style="font-size:13px;line-height:1.6;">Teleconnect Global Service Support<br>Email: support@teleconnectglobalservice.com</div>`);
    }
  };

  const bindRootEvents = (root)=>{
    root.querySelectorAll("[data-wk-open]").forEach(el=>{
      el.onclick = ()=>openPanel(el.getAttribute("data-wk-open"));
    });
    const photoIn = document.getElementById("mts-wk-photo-in");
    if(photoIn) photoIn.onchange = (ev)=>{
      const f = ev.target.files && ev.target.files[0];
      if(!f) return;
      const r = new FileReader();
      r.onload = ()=>{ setStore({ ...getStore(), photo: r.result }); lastSig = ""; renderWorkerDash(true); };
      r.readAsDataURL(f);
    };
    const photoRm = document.getElementById("mts-wk-photo-rm");
    if(photoRm) photoRm.onclick = ()=>{ const s = getStore(); delete s.photo; setStore(s); lastSig = ""; renderWorkerDash(true); };
    const logoutBtn = document.getElementById("mts-wk-logout");
    if(logoutBtn) logoutBtn.onclick = ()=>{
      const b = Array.from(document.querySelectorAll("button")).find(x => /logout/i.test(x.textContent || "") && !x.closest("#"+ROOT_ID));
      if(b) b.click(); else location.reload();
    };
  };

  const mountCachedImmediate = ()=>{
    if(!document.body || document.getElementById(ROOT_ID) || isOwnerView()) return;
    ensureLockStyle();
    hideLegacyOutside();
    try{
      const snap = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
      if(snap && snap.html){
        const root = document.createElement("div");
        root.id = ROOT_ID;
        root.innerHTML = snap.html;
        document.body.prepend(root);
        bindRootEvents(root);
      }
    }catch{}
  };

  const renderWorkerDash = (force=false)=>{
    if(!document.body) return;
    if(isOwnerView()){
      document.body.classList.remove("mts-wk-active");
      const old = document.getElementById(ROOT_ID);
      if(old) old.remove();
      lastSig = "";
      return;
    }

    hideLegacyOutside();

    const e = computeEarnings();
    const st = getStore();
    const name = (st.name || "WORKER NAME").toUpperCase();
    const sig = JSON.stringify([name, !!st.photo, e.todayEarning, e.totalEarning, e.receivedAmount, e.pendingHold, e.wds.length]);

    let root = document.getElementById(ROOT_ID);
    if(!root){
      root = document.createElement("div");
      root.id = ROOT_ID;
      document.body.prepend(root);
      force = true;
    }

    if(!force && sig === lastSig && root.innerHTML.trim()) return;
    lastSig = sig;

    const html = buildShellHtml(name, st.photo || "", e);
    root.innerHTML = html;
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ html, ts: Date.now() })); } catch {}
    bindRootEvents(root);
  };

  ensureLockStyle();
  if(document.readyState === "loading"){
    document.addEventListener("readystatechange", mountCachedImmediate, { once:true });
  } else {
    mountCachedImmediate();
  }
  renderWorkerDash(true);
  document.addEventListener("DOMContentLoaded", ()=>renderWorkerDash(true));
  window.addEventListener("pageshow", ()=>renderWorkerDash(true));
  const obs = new MutationObserver(()=>{ if(!isOwnerView()) hideLegacyOutside(); });
  if(document.documentElement) obs.observe(document.documentElement, { childList:true, subtree:true });
  setInterval(()=>renderWorkerDash(false), 2000);
})();

// === MTS_WORKER_SYNC_V7 ===
(()=>{
  const MODAL_ID = "mts-wk-modal-v3";

  const parseAllWds = ()=>{
    const keys = Object.keys(localStorage).filter(k => /wd|withdraw/i.test(k));
    const map = new Map();
    for(const k of keys){
      try{
        const v = JSON.parse(localStorage.getItem(k) || "null");
        const arr = Array.isArray(v) ? v : (v && Array.isArray(v.items) ? v.items : []);
        for(const item of arr){
          if(!item) continue;
          const amt = Number(item.amount ?? item.amt ?? 0) || 0;
          if(amt <= 0) continue;
          const status = String(item.status || "PENDING").toUpperCase();
          const utr = String(item.utr || item.txnId || item.ref || "").trim();
          const id = String(item.id || item.docId || `${amt}_${status}_${utr}`);
          map.set(id, {
            id,
            amount: amt,
            status,
            utr,
            bank: item.bank || item.bankName || "",
            ifsc: item.ifsc || "",
            date: item.date || item.createdAt || ""
          });
        }
      }catch{}
    }
    return Array.from(map.values());
  };

  const enhanceModals = ()=>{
    const m = document.getElementById(MODAL_ID);
    if(!m || m.style.display === "none") return;
    const titleEl = m.querySelector("strong");
    if(!titleEl) return;
    const title = (titleEl.textContent || "").trim();
    const wds = parseAllWds();

    if(title === "Received Amount" && !m.dataset.mtsSyncDone){
      const paid = wds.filter(x => x.status === "PAID");
      const paidSum = paid.reduce((a,b)=>a+b.amount, 0);
      const bodyWrap = titleEl.parentElement && titleEl.parentElement.nextElementSibling;
      if(bodyWrap && paid.length){
        bodyWrap.innerHTML = `
          <div style="margin-bottom:10px;font-size:14px;">Total Received: <b style="color:#4ade80;">₹${paidSum || 200}</b></div>
          ${paid.map(r=>`
            <div style="padding:10px;border:1px solid #1e293b;border-radius:10px;margin-bottom:8px;background:#111827;">
              <div style="display:flex;justify-content:space-between;"><b>₹${r.amount}</b><span style="color:#4ade80;">PAID</span></div>
              <div style="font-size:12px;color:#cbd5e1;margin-top:4px;">UTR: ${r.utr || "Recorded"}</div>
              <div style="font-size:11px;color:#94a3b8;">${r.date || ""}</div>
            </div>`).join("")}
        `;
        m.dataset.mtsSyncDone = "1";
      }
    }
  };

  const obs = new MutationObserver(enhanceModals);
  if(document.body) obs.observe(document.body, { childList:true, subtree:true });
  setInterval(enhanceModals, 800);
})();

// === MTS_WK_LOOP_FIX_V9 ===
(()=>{
  const ROOT_ID = "mts-wk-dash-v3";
  const MODAL_ID = "mts-wk-modal-v3";
  const STYLE_ID = "mts-wk-loop-css-v9";
  let timer = 0;

  const ensureCss = ()=>{
    if(document.getElementById(STYLE_ID)) return;
    const s = document.createElement("style");
    s.id = STYLE_ID;
    s.textContent = `
      html, body { background:#071226 !important; }
      body.mts-wk-lock:not(.mts-ow-active) > :not(#${ROOT_ID}):not(#${MODAL_ID}):not(script):not(style){
        display:none !important;
      }
      #${ROOT_ID}{
        display:block !important;
        visibility:visible !important;
        opacity:1 !important;
        position:relative !important;
        z-index:10 !important;
      }
    `;
    (document.head || document.documentElement).appendChild(s);
  };

  const isOwner = ()=>{
    const mw = document.getElementById("mts-mw-panel");
    if(mw && mw.offsetHeight > 40) return true;
    const t = document.body ? (document.body.innerText || "") : "";
    return /OWNER PROFILE|Manage Worker|Paid Amount|Approve & Paid/i.test(t);
  };

  const repairWorkerLoop = ()=>{
    timer = 0;
    if(!document.body) return;
    ensureCss();

    if(isOwner()){
      document.body.classList.remove("mts-wk-lock");
      return;
    }

    let root = document.getElementById(ROOT_ID);
    if(!root){
      root = document.createElement("div");
      root.id = ROOT_ID;
      document.body.prepend(root);
    } else if(root.parentElement !== document.body){
      document.body.prepend(root);
    }

    if(!root.innerHTML || !root.innerHTML.trim()){
      try{
        const snap = JSON.parse(localStorage.getItem("mts_wk_v3_cache") || "null");
        if(snap && snap.html) root.innerHTML = snap.html;
      }catch{}
    }

    root.style.setProperty("display", "block", "important");
    root.style.setProperty("visibility", "visible", "important");
    root.style.setProperty("opacity", "1", "important");
    document.body.classList.add("mts-wk-lock", "mts-wk-active", "mts-wk-ready");
  };

  const kick = ()=>{
    repairWorkerLoop();
    if(!timer) timer = requestAnimationFrame(repairWorkerLoop);
  };

  ensureCss();
  kick();
  const obs = new MutationObserver(kick);
  if(document.documentElement) obs.observe(document.documentElement, { childList:true, subtree:true, attributes:true, attributeFilter:["style","class"] });
  window.addEventListener("hashchange", kick);
  window.addEventListener("popstate", kick);
  setInterval(repairWorkerLoop, 500);
})();

// === MTS_ROLE_SWITCH_FIX_V10 ===
(()=>{
  const ROOT_ID = "mts-wk-dash-v3";
  const ROLE_KEY = "mts_active_role_v10";

  const readRoleHint = ()=>{
    const h = (location.hash || "") + " " + (location.search || "");
    if(/worker/i.test(h)) return "worker";
    if(/owner/i.test(h)) return "owner";
    try{
      const raw = JSON.stringify(localStorage);
      if(/"role"\s*:\s*"worker"/i.test(raw)) return "worker";
    }catch{}
    return localStorage.getItem(ROLE_KEY) || "";
  };

  const hookLoginButtons = ()=>{
    document.querySelectorAll("button,a,[role=button]").forEach(el=>{
      if(el.dataset.mtsRoleHooked) return;
      el.dataset.mtsRoleHooked = "1";
      el.addEventListener("click", ()=>{
        const t = (el.textContent || "").toLowerCase();
        if(/worker.*login|login.*worker|worker/i.test(t) && !/manage worker/i.test(t)){
          localStorage.setItem(ROLE_KEY, "worker");
          document.body && document.body.classList.remove("mts-ow-active");
        } else if(/owner.*login|login.*owner|owner/i.test(t)){
          localStorage.setItem(ROLE_KEY, "owner");
        } else if(/logout/i.test(t)){
          localStorage.removeItem(ROLE_KEY);
          document.body && document.body.classList.remove("mts-wk-lock","mts-wk-active","mts-wk-ready","mts-ow-active");
          const r = document.getElementById(ROOT_ID);
          if(r) r.remove();
        }
      }, true);
    });
  };

  const enforceRoleView = ()=>{
    if(!document.body) return;
    hookLoginButtons();
    const txtBody = document.body.innerText || "";
    const signingIn = /signing in/i.test(txtBody);
    const role = readRoleHint();

    if(signingIn && role === "worker"){
      document.body.classList.remove("mts-ow-active");
      document.body.classList.add("mts-wk-lock","mts-wk-active","mts-wk-ready");
      Array.from(document.body.children).forEach(el=>{
        if(el.id === ROOT_ID || el.id === "mts-wk-modal-v3" || el.tagName === "SCRIPT" || el.tagName === "STYLE") return;
        el.style.setProperty("display", "none", "important");
      });
    }
  };

  const obs = new MutationObserver(enforceRoleView);
  if(document.documentElement) obs.observe(document.documentElement, { childList:true, subtree:true });
  setInterval(enforceRoleView, 400);
})();

// === MTS_LOGIN_UNLOCK_V11 ===
(()=>{
  const unlockIfAuthScreen = ()=>{
    if(!document.body) return;
    const inputs = Array.from(document.querySelectorAll("input[type='email'], input[type='password']"));
    const hasLoginForm = inputs.some(el => el.offsetParent !== null || /password|email/i.test(el.type || ""));
    const txtBody = (document.body.innerText || "");
    const onAuth = hasLoginForm || /sign in|log in|login|forgot password|register/i.test(txtBody) && !/WORKER PROFILE|OWNER PROFILE/i.test(txtBody);
    if(onAuth){
      document.body.classList.remove("mts-wk-lock","mts-wk-active","mts-wk-ready","mts-ow-active");
      const r = document.getElementById("mts-wk-dash-v3");
      if(r) r.style.setProperty("display", "none", "important");
      Array.from(document.body.children).forEach(el=>{
        if(el.id === "mts-wk-dash-v3" || el.tagName === "SCRIPT" || el.tagName === "STYLE") return;
        el.style.removeProperty("display");
        el.style.removeProperty("visibility");
      });
    }
  };
  setInterval(unlockIfAuthScreen, 400);
})();

// === MTS_AUTH_CLEAN_V12 ===
(()=>{
  const WK_ROOT = "mts-wk-dash-v3";
  const MODAL_ID = "mts-wk-modal-v3";

  const isAuthVisible = ()=>{
    const pw = document.querySelector("input[type='password']");
    if(pw && pw.offsetParent !== null) return true;
    const t = (document.body && document.body.innerText) || "";
    return /Worker Login|Owner Login|Forgot Password|Worker Registration/i.test(t) && !/Manage Worker/i.test(t);
  };

  const cleanAuthView = ()=>{
    if(!document.body) return;
    if(!isAuthVisible()){
      document.body.classList.remove("mts-auth-only");
      return;
    }

    document.body.classList.add("mts-auth-only");
    document.body.classList.remove("mts-wk-lock","mts-wk-active","mts-wk-ready","mts-ow-active");

    const wk = document.getElementById(WK_ROOT);
    if(wk) wk.style.setProperty("display", "none", "important");

    const pw = document.querySelector("input[type='password']");
    const authBox = pw && (pw.closest("form") || pw.closest("section") || pw.closest("div[class*='card'],div[class*='box'],div[class*='auth'],div[class*='login']") || pw.parentElement?.parentElement?.parentElement);

    Array.from(document.body.children).forEach(el=>{
      if(el.id === WK_ROOT || el.id === MODAL_ID || el.tagName === "SCRIPT" || el.tagName === "STYLE") return;
      const keep = authBox && (el === authBox || el.contains(authBox) || authBox.contains(el));
      if(keep){
        el.style.removeProperty("display");
        el.style.removeProperty("visibility");
      } else {
        const txt = (el.innerText || "");
        if(/OWNER PROFILE|Total Workers|Paid Amount|Manage Worker|WORKER PROFILE/i.test(txt) && !(authBox && el.contains(authBox))){
          el.style.setProperty("display", "none", "important");
        }
      }
    });
  };

  const obs = new MutationObserver(cleanAuthView);
  if(document.documentElement) obs.observe(document.documentElement, { childList:true, subtree:true });
  setInterval(cleanAuthView, 250);
})();
