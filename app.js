
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

// Firebase Configuration
const firebaseConfig = {
  apiKey: "AIzaSyAgNfCot_m-SfJelIk5zJWymyPi2_iquvc",
  authDomain: "tele-calling-customer-service.firebaseapp.com",
  projectId: "tele-calling-customer-service",
  storageBucket: "tele-calling-customer-service.firebasestorage.app",
  messagingSenderId: "940940314639",
  appId: "1:940940314639:web:b93ff7263bd3cdedb13b7a"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// HTML Elements
const loginSection = document.getElementById("loginSection");
const appSection = document.getElementById("appSection");
const loginForm = document.getElementById("loginForm");
const registrationForm = document.getElementById("registrationForm");
const loginMessage = document.getElementById("loginMessage");
const registrationMessage = document.getElementById("registrationMessage");
const forgotPasswordBtn = document.getElementById("forgotPasswordBtn");
const logoutBtn = document.getElementById("logoutBtn");
const menuToggle = document.getElementById("menuToggle");
const pageContent = document.getElementById("pageContent");

let currentUserData = null;

function showMessage(element, message, isError = false) {
  if (!element) return;
  element.textContent = message;
  element.style.color = isError ? "#dc3545" : "#16a36a";
}

function showLogin() {
  loginSection.hidden = false;
  appSection.hidden = true;
}

function showApp() {
  loginSection.hidden = true;
  appSection.hidden = false;
}

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

// Worker Registration
registrationForm?.addEventListener("submit", async (event) => {
  event.preventDefault();

  const name = document.getElementById("regName").value.trim();
  const email = document.getElementById("regEmail").value.trim();
  const mobile = document.getElementById("regMobile").value.trim();
  const password = document.getElementById("regPassword").value;

  showMessage(registrationMessage, "Registration हो रहा है...");

  try {
    const result = await createUserWithEmailAndPassword(
      auth,
      email,
      password
    );

    await setDoc(doc(db, "users", result.user.uid), {
      name,
      email,
      mobile,
      role: "worker",
      status: "pending",
      createdAt: serverTimestamp()
    });

    showMessage(
      registrationMessage,
      "आपका Registration सफल हुआ। Owner की Approval के बाद Login कर सकेंगे।"
    );

    registrationForm.reset();
    await signOut(auth);

  } catch (error) {
    console.error(error);
    showMessage(
      registrationMessage,
      error.code === "auth/email-already-in-use"
        ? "यह Email पहले से Registered है।"
        : "Registration नहीं हुआ: " + error.message,
      true
    );
  }
});

// Login
loginForm?.addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = document.getElementById("loginEmail").value.trim();
  const password = document.getElementById("loginPassword").value;

  showMessage(loginMessage, "Login हो रहा है...");

  try {
    const result = await signInWithEmailAndPassword(auth, email, password);
    const userDoc = await getDoc(doc(db, "users", result.user.uid));

    if (!userDoc.exists()) {
      await signOut(auth);
      throw new Error("आपका User Profile नहीं मिला। Owner से संपर्क करें।");
    }

    const userData = userDoc.data();

    if (userData.status !== "active") {
      await signOut(auth);
      throw new Error("आपका Account अभी Owner की Approval का इंतजार कर रहा है।");
    }

    if (!["owner", "worker"].includes(userData.role)) {
      await signOut(auth);
      throw new Error("आपके Account का Role सही नहीं है।");
    }

    currentUserData = userData;
    openDashboard(userData);

  } catch (error) {
    console.error(error);
    showMessage(loginMessage, error.message || "Login असफल हुआ।", true);
  }
});

// Forgot Password
forgotPasswordBtn?.addEventListener("click", async () => {
  const email = document.getElementById("loginEmail").value.trim();

  if (!email) {
    showMessage(loginMessage, "पहले Email Address लिखें।", true);
    return;
  }

  try {
    await sendPasswordResetEmail(auth, email);
    showMessage(loginMessage, "Password Reset Link आपके Email पर भेज दिया गया है।");
  } catch (error) {
    showMessage(loginMessage, error.message, true);
  }
});

// Dashboard
function openDashboard(userData) {
  showApp();

  const isOwner = userData.role === "owner";
  const name = escapeHTML(userData.name || (isOwner ? "Gangadhar" : "Worker"));

  document.getElementById("profileName").textContent = name;
  document.getElementById("profileRole").textContent = isOwner ? "Owner" : "Worker";

  const ownerPages = [
    ["dashboard", "Dashboard"],
    ["profile", "My Profile"],
    ["requests", "Requests"],
    ["workers", "Workers"],
    ["projects", "Projects"],
    ["reports", "Work Reports"],
    ["payments", "Payments"],
    ["paymentHistory", "Payment History"],
    ["withdrawals", "Withdrawals"],
    ["settings", "Settings"]
  ];

  const workerPages = [
    ["dashboard", "Dashboard"],
    ["profile", "My Profile"],
    ["earnings", "Earnings"],
    ["training", "Training"],
    ["support", "Support"],
    ["settings", "Settings"]
  ];

  const pages = isOwner ? ownerPages : workerPages;
  const navigation = document.getElementById("mainNavigation");

  navigation.innerHTML = pages.map(([id, label]) =>
    `<button type="button" data-page="${id}">${label}</button>`
  ).join("");

  navigation.querySelectorAll("button").forEach(button => {
    button.addEventListener("click", () => openPage(button.dataset.page));
  });

  openPage("dashboard");
}

// Page Navigation
function openPage(page) {
  const isOwner = currentUserData?.role === "owner";
  const titles = {
    dashboard: "Dashboard",
    profile: "My Profile",
    requests: "Worker Requests",
    workers: "Manage Workers",
    projects: "Projects",
    reports: "Work Reports",
    payments: "Payments",
    paymentHistory: "Payment History",
    withdrawals: "Withdrawals",
    settings: "Settings",
    earnings: "My Earnings",
    training: "Training",
    support: "Support"
  };

  const title = titles[page] || "Dashboard";

  pageContent.innerHTML = `
    <div id="dashboardPage">
      <h2>${escapeHTML(title)}</h2>
      <p>Welcome to Tele Calling Customer Service</p>
      <p>Hello, ${escapeHTML(currentUserData?.name || "")}</p>
      <p>${isOwner ? "Owner Dashboard" : "Worker Dashboard"}</p>
    </div>
  `;

  if (window.innerWidth < 768) {
    document.getElementById("sidebar").style.display = "none";
  }
}

// Mobile Menu
menuToggle?.addEventListener("click", () => {
  const sidebar = document.getElementById("sidebar");
  sidebar.style.display =
    sidebar.style.display === "none" ? "block" : "none";
});

// Logout
logoutBtn?.addEventListener("click", async () => {
  try {
    await signOut(auth);
    currentUserData = null;
    showLogin();
    loginForm?.reset();
    showMessage(loginMessage, "आप Logout हो गए हैं।");
  } catch (error) {
    alert("Logout नहीं हुआ: " + error.message);
  }
});

// Initial Screen
showLogin();
