
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";

import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  deleteUser
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";


// ==========================================
// 1. FIREBASE CONFIGURATION
// ==========================================

const firebaseConfig = {
   apiKey: "AIzaSyAgNfCot_m-SfJelIk5zJWymyPi_2iquvc",
  authDomain: "tele-calling-customer-service.firebaseapp.com",
  projectId: "tele-calling-customer-service",
  storageBucket: "tele-calling-customer-service.firebasestorage.app",
  messagingSenderId: "940940314639",
  appId: "1:940940314639:web:b93ff7263bd3cdedb13b7a"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);


// ==========================================
// 2. HTML ELEMENTS
// ==========================================

const welcomeSection = document.getElementById("welcomeSection");

const loginSection = document.getElementById("loginSection");
const registrationSection = document.getElementById("registrationSection");
const appSection = document.getElementById("appSection");

const ownerLoginBtn = document.getElementById("ownerLoginBtn");
const workerLoginBtn = document.getElementById("workerLoginBtn");
const welcomeRegisterBtn = document.getElementById("welcomeRegisterBtn");

const backToWelcomeLogin = document.getElementById("backToWelcomeLogin");
const backToWelcomeRegister = document.getElementById("backToWelcomeRegister");

const loginForm = document.getElementById("loginForm");
const registrationForm = document.getElementById("registrationForm");

const loginRole = document.getElementById("loginRole");
const loginHeading = document.getElementById("loginHeading");
const loginDescription = document.getElementById("loginDescription");

const loginEmail = document.getElementById("loginEmail");
const loginPassword = document.getElementById("loginPassword");

const regName = document.getElementById("regName");
const regEmail = document.getElementById("regEmail");
const regMobile = document.getElementById("regMobile");
const regPassword = document.getElementById("regPassword");

const loginMessage = document.getElementById("loginMessage");
const registrationMessage = document.getElementById("registrationMessage");

const forgotPasswordBtn = document.getElementById("forgotPasswordBtn");

const profileName = document.getElementById("profileName");
const profileRole = document.getElementById("profileRole");

const mainNavigation = document.getElementById("mainNavigation");
const pageContent = document.getElementById("pageContent");

const menuToggle = document.getElementById("menuToggle");
const sidebar = document.getElementById("sidebar");
const logoutBtn = document.getElementById("logoutBtn");


// ==========================================
// 3. CURRENT USER DATA
// ==========================================

let currentUserData = null;


// ==========================================
// 4. MESSAGE FUNCTION
// ==========================================

function showMessage(element, message, isError = false) {
  if (!element) return;

  element.textContent = message;
  element.style.color = isError ? "#dc3545" : "#16a36a";
}


// ==========================================
// 5. SCREEN NAVIGATION
// ==========================================

function showWelcome() {
  welcomeSection.hidden = false;
  loginSection.hidden = true;
  registrationSection.hidden = true;
  appSection.hidden = true;
}

function showLogin(role) {
  welcomeSection.hidden = true;
  loginSection.hidden = false;
  registrationSection.hidden = true;
  appSection.hidden = true;

  loginRole.value = role;

  if (role === "owner") {
    loginHeading.textContent = "OWNER LOGIN";
    loginDescription.textContent =
      "Owner Gangadhar अपने अकाउंट में Login करें";
  } else {
    loginHeading.textContent = "WORKER LOGIN";
    loginDescription.textContent =
      "Worker अपने अकाउंट में Login करें";
  }

  loginForm.reset();
  loginRole.value = role;

  showMessage(loginMessage, "");
}

function showRegistration() {
  welcomeSection.hidden = true;
  loginSection.hidden = true;
  registrationSection.hidden = false;
  appSection.hidden = true;

  registrationForm.reset();
  showMessage(registrationMessage, "");
}

function showApp() {
  welcomeSection.hidden = true;
  loginSection.hidden = true;
  registrationSection.hidden = true;
  appSection.hidden = false;
}


// ==========================================
// 6. WELCOME SCREEN BUTTONS
// ==========================================

ownerLoginBtn.addEventListener("click", () => {
  showLogin("owner");
});

workerLoginBtn.addEventListener("click", () => {
  showLogin("worker");
});

welcomeRegisterBtn.addEventListener("click", () => {
  showRegistration();
});

backToWelcomeLogin.addEventListener("click", () => {
  showWelcome();
});

backToWelcomeRegister.addEventListener("click", () => {
  showWelcome();
});


// ==========================================
// 7. WORKER REGISTRATION
// ==========================================

registrationForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const name = regName.value.trim();
  const email = regEmail.value.trim().toLowerCase();
  const mobile = regMobile.value.trim();
  const password = regPassword.value;

  if (!name || !email || !mobile || !password) {
    showMessage(
      registrationMessage,
      "कृपया सभी जानकारी भरें।",
      true
    );
    return;
  }

  const submitButton = registrationForm.querySelector(
    'button[type="submit"]'
  );

  submitButton.disabled = true;

  showMessage(
    registrationMessage,
    "Registration हो रहा है..."
  );

  let createdUser = null;

  try {
    const result = await createUserWithEmailAndPassword(
      auth,
      email,
      password
    );

    createdUser = result.user;

    await setDoc(
      doc(db, "users", createdUser.uid),
      {
        name: name,
        email: email,
        mobile: mobile,
        role: "worker",
        status: "pending",
        createdAt: serverTimestamp()
      }
    );

    await signOut(auth);

    registrationForm.reset();

    showMessage(
      registrationMessage,
      "Registration सफल हुआ! Owner की Approval के बाद आप Login कर सकेंगे।"
    );

  } catch (error) {
    console.error("Registration Error:", error);

    // Firestore में Profile सेव न होने पर
    // बनाया गया Auth Account हटाने की कोशिश करें।

    if (createdUser) {
      try {
        await deleteUser(createdUser);
      } catch (deleteError) {
        console.error(
          "Account Cleanup Error:",
          deleteError
        );

        try {
          await signOut(auth);
        } catch (signOutError) {
          console.error(signOutError);
        }
      }
    }

    let message = "Registration असफल हुआ। कृपया दोबारा कोशिश करें।";

    if (error.code === "auth/email-already-in-use") {
      message = "यह Email पहले से Registered है।";
    } else if (error.code === "auth/invalid-email") {
      message = "Email Address सही नहीं है।";
    } else if (error.code === "auth/weak-password") {
      message = "Password कम से कम 6 अक्षरों का होना चाहिए।";
    } else if (error.code === "permission-denied") {
      message = "Registration की अनुमति नहीं मिली। कृपया Owner से संपर्क करें।";
    } else if (error.code === "auth/network-request-failed") {
      message = "Internet Connection जाँचें और दोबारा कोशिश करें।";
    }

    showMessage(registrationMessage, message, true);

  } finally {
    submitButton.disabled = false;
  }
});


// ==========================================
// 8. LOGIN
// ==========================================

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = loginEmail.value.trim().toLowerCase();
  const password = loginPassword.value;
  const selectedRole = loginRole.value;

  if (!selectedRole) {
    showMessage(
      loginMessage,
      "कृपया Welcome Screen से Login करें।",
      true
    );
    return;
  }

  const submitButton = loginForm.querySelector(
    'button[type="submit"]'
  );

  submitButton.disabled = true;

  showMessage(loginMessage, "Login हो रहा है...");

  try {
    const result = await signInWithEmailAndPassword(
      auth,
      email,
      password
    );

    const userDoc = await getDoc(
      doc(db, "users", result.user.uid)
    );

    if (!userDoc.exists()) {
      await signOut(auth);
      throw new Error(
        "आपका User Profile नहीं मिला। Owner से संपर्क करें।"
      );
    }

    const userData = userDoc.data();

    // Role Verification

    if (userData.role !== selectedRole) {
      await signOut(auth);

      throw new Error(
        selectedRole === "owner"
          ? "यह Owner Account नहीं है। Worker Login का इस्तेमाल करें।"
          : "यह Worker Account नहीं है। Owner Login का इस्तेमाल करें।"
      );
    }

    // Account Approval Verification

    if (userData.status !== "active") {
      await signOut(auth);

      throw new Error(
        "आपका Account अभी Owner की Approval का इंतजार कर रहा है।"
      );
    }

    if (!["owner", "worker"].includes(userData.role)) {
      await signOut(auth);

      throw new Error(
        "आपके Account का Role सही नहीं है।"
      );
    }

    currentUserData = {
      ...userData,
      uid: result.user.uid
    };

    openDashboard(currentUserData);

  } catch (error) {
    console.error("Login Error:", error);

    let message = error.message || "Login असफल हुआ।";

    if (error.code === "auth/invalid-credential") {
      message = "Email या Password गलत है।";
    } else if (error.code === "auth/user-disabled") {
      message = "यह Account बंद कर दिया गया है।";
    } else if (error.code === "auth/too-many-requests") {
      message = "बहुत बार कोशिश हुई है। कुछ समय बाद दोबारा कोशिश करें।";
    } else if (error.code === "auth/network-request-failed") {
      message = "Internet Connection जाँचें।";
    }

    showMessage(loginMessage, message, true);

  } finally {
    submitButton.disabled = false;
  }
});


// ==========================================
// 9. FORGOT PASSWORD
// ==========================================

forgotPasswordBtn.addEventListener("click", async () => {
  const email = loginEmail.value.trim().toLowerCase();

  if (!email) {
    showMessage(
      loginMessage,
      "पहले अपना Email Address लिखें।",
      true
    );
    return;
  }

  try {
    await sendPasswordResetEmail(auth, email);

    showMessage(
      loginMessage,
      "Password Reset Link आपके Email पर भेज दिया गया है।"
    );

  } catch (error) {
    console.error("Password Reset Error:", error);

    let message = "Password Reset Link नहीं भेजा जा सका।";

    if (error.code === "auth/invalid-email") {
      message = "Email Address सही नहीं है।";
    } else if (error.code === "auth/user-not-found") {
      message = "इस Email से कोई Account नहीं मिला।";
    }

    showMessage(loginMessage, message, true);
  }
});


// ==========================================
// 10. ROLE-BASED DASHBOARD
// ==========================================

function openDashboard(userData) {
  showApp();

  const isOwner = userData.role === "owner";

  profileName.textContent = isOwner
    ? (userData.name || "Gangadhar")
    : (userData.name || "Worker");

  profileRole.textContent = isOwner ? "Owner" : "Worker";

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

  mainNavigation.innerHTML = "";

  pages.forEach(([id, label]) => {
    const button = document.createElement("button");

    button.type = "button";
    button.textContent = label;
    button.dataset.page = id;

    button.addEventListener("click", () => {
      openPage(id);
    });

    mainNavigation.appendChild(button);
  });

  if (window.innerWidth < 768) {
    sidebar.style.display = "none";
  } else {
    sidebar.style.display = "";
  }

  openPage("dashboard");
}


// ==========================================
// 11. PAGE NAVIGATION
// ==========================================

function openPage(page) {
  if (!currentUserData) return;

  const isOwner = currentUserData.role === "owner";

  const ownerPages = [
    "dashboard", "profile", "requests", "workers", "projects",
    "reports", "payments", "paymentHistory", "withdrawals", "settings"
  ];

  const workerPages = [
    "dashboard", "profile", "earnings", "training", "support", "settings"
  ];

  const allowedPages = isOwner ? ownerPages : workerPages;

  if (!allowedPages.includes(page)) return;

  const pageTitles = {
    dashboard: "Dashboard",
    profile: "My Profile",
    requests: "Worker Requests",
    workers: "Manage Workers",
    projects: "Projects",
    reports: "Work Reports",
    payments: "Payments",
    paymentHistory: "Payment History",
    withdrawals: "Withdrawals",
    earnings: "My Earnings",
    training: "Training",
    support: "Support",
    settings: "Settings"
  };

  const title = pageTitles[page];

  if (isOwner && page === "dashboard") {
    const summaries = [
      ["👥", "Total Workers"],
      ["📁", "Projects"],
      ["💰", "Total Earnings"],
      ["💳", "Paid Amount"]
    ];

    const management = [
      ["👤", "Profile", "profile"],
      ["📩", "Requests", "requests"],
      ["👥", "Workers", "workers"],
      ["📁", "Projects", "projects"],
      ["📋", "Work Reports", "reports"],
      ["💰", "Payments", "payments"],
      ["📜", "Payment History", "paymentHistory"],
      ["🏦", "Withdrawals", "withdrawals"],
      ["⚙️", "Settings", "settings"]
    ];

    pageContent.innerHTML = `
      <section class="owner-dashboard">
        <div class="owner-welcome">
          <div>
            <h2>Welcome, Gangadhar 👑</h2>
            <p>Owner Dashboard</p>
          </div>
          <span class="owner-status">● Owner</span>
        </div>

        <div class="owner-summary-grid">
          ${summaries.map(item => `
            <div class="owner-summary-card">
              <span>${item[0]}</span>
              <strong>—</strong>
              <small>${item[1]}</small>
            </div>
          `).join("")}
        </div>

        <h3 class="owner-section-title">Manage Your Business</h3>

        <div class="owner-management-grid">
          ${management.map(item => `
            <button type="button"
              class="owner-management-card"
              data-owner-page="${item[2]}">
              <span>${item[0]}</span>
              <strong>${item[1]}</strong>
            </button>
          `).join("")}
        </div>

        <p class="owner-dashboard-footer">
          Tele Calling Customer Service
        </p>
      </section>
    `;

    pageContent.querySelectorAll("[data-owner-page]").forEach(button => {
      button.addEventListener("click", () => {
        openPage(button.dataset.ownerPage);
      });
    });

  } else if (!isOwner && page === "dashboard") {
    const workerName = currentUserData.name || "Worker";

    const summaries = [
      ["💰", "—", "Today's Earnings"],
      ["📈", "—", "Total Earnings"],
      ["⏳", "—", "Pending Work"],
      ["✅", "—", "Approved Work"]
    ];

    const workerMenu = [
      ["👤", "My Profile", "profile"],
      ["💵", "My Earnings", "earnings"],
      ["🎓", "Training", "training"],
      ["🎧", "Support", "support"],
      ["⚙️", "Settings", "settings"]
    ];

    pageContent.innerHTML = `
      <section class="worker-dashboard">
        <div class="worker-welcome">
          <div>
            <h2>Welcome, ${workerName} 👋</h2>
            <p>Your Worker Dashboard</p>
          </div>
          <span class="worker-status">● Worker</span>
        </div>

        <div class="worker-summary-grid">
          ${summaries.map(item => `
            <div class="worker-summary-card">
              <span>${item[0]}</span>
              <strong>${item[1]}</strong>
              <small>${item[2]}</small>
            </div>
          `).join("")}
        </div>

        <h3 class="worker-section-title">My Work</h3>
        <div class="worker-menu-grid">
          ${workerMenu.map(item => `
            <button type="button"
              class="worker-menu-card"
              data-worker-page="${item[2]}">
              <span>${item[0]}</span>
              <strong>${item[1]}</strong>
            </button>
          `).join("")}
        </div>

        <h3 class="worker-section-title">🎬 Motivational Videos</h3>
        <div class="worker-video-section">
          <div class="worker-video-placeholder">▶</div>
          <p>Motivational videos will appear here.</p>
        </div>

        <p class="worker-dashboard-footer">Tele Calling Customer Service</p>
      </section>
    `;

    pageContent.querySelectorAll("[data-worker-page]").forEach(button => {
      button.addEventListener("click", () => {
        openPage(button.dataset.workerPage);
      });
    });

  } else {
    pageContent.innerHTML = `
      <div id="dashboardPage">
        <h2>${title}</h2>
        <p>Welcome to Tele Calling Customer Service</p>
        <p>Hello, ${isOwner ? "Gangadhar" : "Worker"}</p>
        <p>${isOwner ? "Owner Dashboard" : "Worker Dashboard"}</p>
      </div>
    `;
  }

  if (window.innerWidth < 768) {
    sidebar.style.display = "none";
  }

  mainNavigation.querySelectorAll("button").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.page === page
    );
  });
}

// ==========================================
// 12. MOBILE MENU
// ==========================================

menuToggle.addEventListener("click", () => {
  if (window.innerWidth >= 768) {
    return;
  }

  const isHidden = getComputedStyle(sidebar).display === "none";

  sidebar.style.display = isHidden ? "block" : "none";
});


// ==========================================
// 13. LOGOUT
// ==========================================

logoutBtn.addEventListener("click", async () => {
  try {
    await signOut(auth);

    currentUserData = null;

    loginForm.reset();
    registrationForm.reset();

    showWelcome();

  } catch (error) {
    console.error("Logout Error:", error);

    alert("Logout नहीं हुआ। कृपया दोबारा कोशिश करें।");
  }
});


// ==========================================
// 14. INITIAL SCREEN
// ==========================================

// App खुलने पर 3 सेकंड Opening, फिर Welcome Screen.
const openingSection = document.getElementById("openingSection");

function showOpening() {
  openingSection.hidden = false;
  welcomeSection.hidden = true;
  loginSection.hidden = true;
  registrationSection.hidden = true;
  appSection.hidden = true;

  window.setTimeout(() => {
    openingSection.hidden = true;
    showWelcome();
  }, 3000);
}

showOpening();
