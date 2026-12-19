import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import {
  getAuth, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import {
  getFirestore, doc, getDoc, collection, addDoc,
  getDocs, query, where, updateDoc, deleteDoc, writeBatch, serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAwsaBRRSlaticpFzOuaVc4VNL6E2mvxVY",
  authDomain: "telecalling-customer-service.firebaseapp.com",
  projectId: "telecalling-customer-service",
  storageBucket: "telecalling-customer-service.firebasestorage.app",
  messagingSenderId: "218277763821",
  appId: "1:218277763821:web:68dbbfc57d2258d6138ae4",
  measurementId: "G-SYPJ6VEF4Z"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const $ = id => document.getElementById(id);
const message = (id, text) => { $(id).textContent = text; };

let ownerDashboardLoading = false;

// PROFILE PHOTO + AVATAR SYSTEM
const PROFILE_AVATARS = ["\U0001F464", "\U0001F468", "\U0001F469", "\u2B50"];

function createProfileEditor(user, data, target, options = {}) {
  const box = document.createElement("div");
  box.className = "profile-photo-editor";

  const preview = document.createElement("div");
  preview.className = "profile-photo-preview";

  const photo = data.profilePhoto || "";
  const avatar = data.profileAvatar || "👤";

  function renderPreview() {
    preview.replaceChildren();
    if (photo && !options.selectedAvatar) {
      const img = document.createElement("img");
      img.src = photo;
      img.alt = "Profile photo";
      preview.appendChild(img);
    } else {
      preview.textContent = options.selectedAvatar || avatar;
    }
  }

  renderPreview();
  box.appendChild(preview);

  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = "image/*";
  fileInput.hidden = true;

  const choosePhoto = document.createElement("button");
  choosePhoto.type = "button";
  choosePhoto.textContent = "Gallery से Photo चुनें";
  choosePhoto.addEventListener("click", () => fileInput.click());

  let selectedPhoto = photo;
  let selectedAvatar = avatar;

  fileInput.addEventListener("change", () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      alert("कृपया Image चुनें।");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 500 / Math.max(img.width, img.height));
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let quality = 0.75;
        let result = canvas.toDataURL("image/jpeg", quality);
        while (result.length > 180000 && quality > 0.25) {
          quality -= 0.1;
          result = canvas.toDataURL("image/jpeg", quality);
        }
        if (result.length > 180000) {
          alert("यह फोटो बहुत बड़ी है। छोटी फोटो चुनें।");
          return;
        }
        selectedPhoto = result;
        selectedAvatar = "";
        preview.replaceChildren();
        const image = document.createElement("img");
        image.src = result;
        image.alt = "Selected profile photo";
        preview.appendChild(image);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  box.appendChild(fileInput);
  box.appendChild(choosePhoto);

  const removePhoto = document.createElement("button");
  removePhoto.type = "button";
  removePhoto.textContent = "फोटो हटाएँ";
  removePhoto.addEventListener("click", () => {
    selectedPhoto = "";
    selectedAvatar = PROFILE_AVATARS[0];
    preview.textContent = selectedAvatar;
  });
  box.appendChild(removePhoto);

  const avatarHeading = document.createElement("p");
  avatarHeading.textContent = "या Avatar चुनें";
  box.appendChild(avatarHeading);

  const avatarChoices = document.createElement("div");
  avatarChoices.className = "profile-avatar-choices";

  PROFILE_AVATARS.forEach(value => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = value;
    button.addEventListener("click", () => {
      selectedAvatar = value;
      selectedPhoto = "";
      preview.textContent = value;
    });
    avatarChoices.appendChild(button);
  });
  box.appendChild(avatarChoices);

  const save = document.createElement("button");
  save.type = "button";
  save.textContent = "Profile Save करें";
  save.addEventListener("click", async () => {
    save.disabled = true;
    try {
      await updateDoc(doc(db, "users", user.uid), {
        profilePhoto: selectedPhoto,
        profileAvatar: selectedPhoto ? "" : selectedAvatar
      });
      data.profilePhoto = selectedPhoto;
      data.profileAvatar = selectedPhoto ? "" : selectedAvatar;

      if (data.role === "owner") {
        const ownerAvatar = document.querySelector(".owner-avatar");
        if (ownerAvatar) {
          ownerAvatar.replaceChildren();
          if (selectedPhoto) {
            const image = document.createElement("img");
            image.src = selectedPhoto;
            image.alt = "Owner profile";
            ownerAvatar.appendChild(image);
          } else {
            ownerAvatar.textContent = selectedAvatar || "G";
          }
        }
      }

      alert("Profile सफलतापूर्वक Save हो गई।");
    } catch (error) {
      console.error("Profile save error:", error);
      alert("Profile Save नहीं हुई: " + error.message);
    } finally {
      save.disabled = false;
    }
  });
  box.appendChild(save);

  target.appendChild(box);
  return box;
}


async function loadOwnerOverview(area) {
  const section = document.createElement("section");
  section.className = "owner-overview";
  const heading = document.createElement("h3");
  heading.textContent = "Business Overview";
  section.appendChild(heading);

  const cards = document.createElement("div");
  cards.className = "overview-cards";
  section.appendChild(cards);
  area.appendChild(section);

  try {
    const [usersSnap, workSnap, paymentsSnap] = await Promise.all([
      getDocs(collection(db, "users")),
      getDocs(collection(db, "workSubmissions")),
      getDocs(collection(db, "payments"))
    ]);

    const workers = usersSnap.docs.filter(d => d.data().role === "worker").length;

    const earnings = workSnap.docs.reduce((sum, d) => {
      const data = d.data();
      return data.status === "approved"
        ? sum + Number(data.earnedAmount || 0)
        : sum;
    }, 0);

    const paid = paymentsSnap.docs.reduce((sum, d) => {
      return sum + Number(d.data().amount || 0);
    }, 0);

    const items = [
      ["Total Workers", workers],
      ["Total Earnings", "₹" + earnings.toLocaleString("en-IN")],
      ["Paid Amount", "₹" + paid.toLocaleString("en-IN")]
    ];

    items.forEach(([label, value]) => {
      const card = document.createElement("div");
      card.className = "overview-card";
      const name = document.createElement("p");
      name.textContent = label;
      const number = document.createElement("strong");
      number.textContent = value;
      card.append(name, number);
      cards.appendChild(card);
    });
  } catch (error) {
    const note = document.createElement("p");
    note.textContent = "Overview लोड नहीं हुआ: " + error.message;
    section.appendChild(note);
  }
}

async function loadOwnerRecentActivities(area) {
  const section = document.createElement("section");
  section.className = "owner-activities-section";

  const heading = document.createElement("h3");
  heading.textContent = "Recent Activities";

  const list = document.createElement("div");
  list.className = "owner-activities-list";
  list.textContent = "Activities लोड हो रही हैं...";

  section.append(heading, list);
  area.appendChild(section);

  try {
    const [workSnap, paymentSnap, withdrawalSnap] = await Promise.all([
      getDocs(collection(db, "workSubmissions")),
      getDocs(collection(db, "payments")),
      getDocs(collection(db, "withdrawalRequests"))
    ]);

    const activities = [];

    workSnap.forEach(d => {
      const x = d.data();
      activities.push({
        time: x.createdAt?.seconds || 0,
        text: "Work Submission: " + (x.projectTitle || "Project") +
          " — " + (x.status || "pending"),
        detail: "Worker ID: " + (x.uid || "").slice(-6)
      });
    });

    paymentSnap.forEach(d => {
      const x = d.data();
      activities.push({
        time: x.createdAt?.seconds || 0,
        text: "Payment Recorded: ₹" + Number(x.amount || 0).toLocaleString("en-IN"),
        detail: "Worker ID: " + (x.uid || "").slice(-6)
      });
    });

    withdrawalSnap.forEach(d => {
      const x = d.data();
      activities.push({
        time: x.createdAt?.seconds || 0,
        text: "Withdrawal Request: ₹" + Number(x.amount || 0).toLocaleString("en-IN") +
          " — " + (x.status || "pending"),
        detail: "Worker ID: " + (x.uid || "").slice(-6)
      });
    });

    activities.sort((a, b) => b.time - a.time);
    list.replaceChildren();

    if (!activities.length) {
      list.textContent = "अभी कोई Activity उपलब्ध नहीं है।";
      return;
    }

    let showAll = false;

    const render = () => {
      list.replaceChildren();
      activities.slice(0, showAll ? activities.length : 5).forEach(item => {
        const card = document.createElement("div");
        card.className = "owner-activity-card";

        const title = document.createElement("strong");
        title.textContent = item.text;

        const detail = document.createElement("p");
        detail.textContent = item.detail;

        const date = document.createElement("small");
        date.textContent = item.time
          ? new Date(item.time * 1000).toLocaleString("en-IN")
          : "Date unavailable";

        card.append(title, detail, date);
        list.appendChild(card);
      });

      if (activities.length > 5) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = showAll ? "Show Less" : "View All";
        button.addEventListener("click", () => {
          showAll = !showAll;
          render();
        });
        list.appendChild(button);
      }
    };

    render();
  } catch (error) {
    list.textContent = "Activities लोड नहीं हुईं: " + error.message;
  }
}

function showOwnerPage(name) {
  const area = $("dashboardContent");
  area.querySelectorAll("[data-owner-page]").forEach(page => {
    page.hidden = page.dataset.ownerPage !== name;
  });
  $("dashboardBottomNav")?.querySelectorAll("button").forEach(button => {
    button.classList.toggle("active", button.dataset.page === name);
  });
}

function loadOwnerShortcuts(area) {
  const section = document.createElement("section");
  section.className = "owner-shortcuts-section";

  const heading = document.createElement("h3");
  heading.textContent = "Quick Actions";

  const grid = document.createElement("div");
  grid.className = "owner-shortcuts-grid";

  const shortcuts = [
    ["👥", "Manage Workers", "workers"],
    ["📁", "Manage Projects", "projects"],
    ["🏢", "Companies & Offers", "settings"],
    ["📊", "View Reports", "reports"],
    ["💳", "Payments & Payouts", "payments"],
    ["⚙️", "Settings", "settings"]
  ];

  shortcuts.forEach(([icon, label, page]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "owner-shortcut-card";

    const symbol = document.createElement("span");
    symbol.className = "owner-shortcut-icon";
    symbol.textContent = icon;

    const text = document.createElement("span");
    text.className = "owner-shortcut-label";
    text.textContent = label;

    button.append(symbol, text);
    button.addEventListener("click", () => showOwnerPage(page));
    grid.appendChild(button);
  });

  section.append(heading, grid);
  area.appendChild(section);
}

function renderDashboardBottomNav(role) {
  const nav = $("dashboardBottomNav");
  nav.replaceChildren();

  const items = role === "owner"
    ? [
        ["Home", "home"],
        ["Workers", "workers"],
        ["Reports", "reports"],
        ["Payments", "payments"],
        ["Settings", "settings"]
      ]
    : [
        ["Home", "home"],
        ["Work", "home"],
        ["Wallet", "earnings"],
        ["Activity", "more"],
        ["Profile", "profile"]
      ];

  items.forEach(([label, target], index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.className = "dashboard-nav-item";
    if (index === 0) button.classList.add("active");

    if (role === "owner") {
      button.dataset.page = target;
      button.addEventListener("click", () => showOwnerPage(target));
    } else {
      button.dataset.page = target;
      button.addEventListener("click", () => {
        $("dashboardContent").querySelectorAll("[data-worker-page]").forEach(page => {
          const workerTarget = ({ Work: "home", Wallet: "earnings", Activity: "more" })[target] || target;
          page.hidden = page.dataset.workerPage !== workerTarget;
        });
        nav.querySelectorAll("button").forEach(item => {
          item.classList.toggle("active", item.dataset.page === target);
        });
      });
    }

    nav.appendChild(button);
  });
}


function extractYouTubeId(value) {
  try {
    const url = new URL(value.trim());
    let id = "";
    if (url.hostname === "youtu.be") id = url.pathname.slice(1);
    else if (url.searchParams.get("v")) id = url.searchParams.get("v");
    else {
      const parts = url.pathname.split("/").filter(Boolean);
      const marker = parts.findIndex(part =>
        ["embed", "shorts", "live"].includes(part)
      );
      if (marker >= 0) id = parts[marker + 1] || "";
    }
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : "";
  } catch {
    return "";
  }
}

function renderMotivationalVideoCards(area, videos, isOwner) {
  const grid = document.createElement("div");
  grid.className = "motivational-video-grid";

  if (!videos.length) {
    const empty = document.createElement("p");
    empty.className = "motivational-video-empty";
    empty.textContent = "अभी कोई Motivational Video उपलब्ध नहीं है।";
    area.appendChild(empty);
    return;
  }

  videos.forEach(item => {
    const data = item.data;
    const card = document.createElement("article");
    card.className = "motivational-video-card";

    const thumbButton = document.createElement("button");
    thumbButton.type = "button";
    thumbButton.className = "motivational-video-thumb";
    thumbButton.setAttribute("aria-label", "वीडियो चलाएँ");

    const image = document.createElement("img");
    image.src = data.thumbnailUrl ||
      `https://img.youtube.com/vi/${data.youtubeId}/hqdefault.jpg`;
    image.alt = data.title || "Motivational video thumbnail";
    image.loading = "lazy";

    const play = document.createElement("span");
    play.className = "motivational-video-play";
    play.textContent = "▶";
    thumbButton.append(image, play);

    const body = document.createElement("div");
    body.className = "motivational-video-body";

    const title = document.createElement("h3");
    title.textContent = data.title || "Motivational Video";

    const watch = document.createElement("button");
    watch.type = "button";
    watch.className = "motivational-video-watch";
    watch.textContent = "▶ वीडियो देखें";
    const playVideo = () => {
      const player = document.createElement("div");
      player.className = "motivational-video-player";
      const frame = document.createElement("iframe");
      frame.src = `https://www.youtube-nocookie.com/embed/${data.youtubeId}?autoplay=1`;
      frame.title = data.title || "Motivational Video";
      frame.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
      frame.allowFullscreen = true;
      const close = document.createElement("button");
      close.type = "button";
      close.className = "motivational-video-close";
      close.textContent = "वीडियो बंद करें";
      close.addEventListener("click", () => player.remove());
      player.append(frame, close);
      card.appendChild(player);
      player.scrollIntoView({ behavior: "smooth", block: "center" });
    };
    thumbButton.addEventListener("click", playVideo);
    watch.addEventListener("click", playVideo);

    body.append(title, watch);

    if (isOwner) {
      const actions = document.createElement("div");
      actions.className = "motivational-video-actions";

      const edit = document.createElement("button");
      edit.type = "button";
      edit.textContent = "Edit";
      edit.addEventListener("click", async () => {
        const newTitle = prompt("वीडियो का नया नाम लिखें:", data.title || "");
        if (newTitle === null) return;
        const cleanTitle = newTitle.trim();
        if (!cleanTitle) return alert("वीडियो का नाम खाली नहीं हो सकता।");

        const newUrl = prompt("YouTube लिंक लिखें:", data.youtubeUrl || "");
        if (newUrl === null) return;
        const id = extractYouTubeId(newUrl);
        if (!id) return alert("सही YouTube लिंक डालें।");

        edit.disabled = true;
        try {
          await updateDoc(doc(db, "motivationalVideos", item.id), {
            title: cleanTitle,
            youtubeUrl: newUrl.trim(),
            youtubeId: id,
            thumbnailUrl: `https://img.youtube.com/vi/${id}/hqdefault.jpg`,
            updatedAt: serverTimestamp()
          });
          await loadOwnerMotivationalVideos(area);
        } catch (error) {
          alert("वीडियो अपडेट नहीं हुआ: " + error.message);
          edit.disabled = false;
        }
      });

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "motivational-video-delete";
      remove.textContent = "Delete";
      remove.addEventListener("click", async () => {
        if (!confirm("क्या आप यह वीडियो हटाना चाहते हैं?")) return;
        remove.disabled = true;
        try {
          await deleteDoc(doc(db, "motivationalVideos", item.id));
          await loadOwnerMotivationalVideos(area);
        } catch (error) {
          alert("वीडियो हटाया नहीं गया: " + error.message);
          remove.disabled = false;
        }
      });
      actions.append(edit, remove);
      body.appendChild(actions);
    }

    card.append(thumbButton, body);
    grid.appendChild(card);
  });

  area.appendChild(grid);
}

async function getMotivationalVideos() {
  const result = await getDocs(collection(db, "motivationalVideos"));
  const videos = result.docs.map(item => ({ id: item.id, data: item.data() }));
  videos.sort((a, b) =>
    (b.data.createdAt?.seconds || 0) - (a.data.createdAt?.seconds || 0)
  );
  return videos;
}

async function loadOwnerMotivationalVideos(area) {
  area.replaceChildren();
  area.className = "owner-page motivational-videos-page";

  const heading = document.createElement("h2");
  heading.textContent = "🎬 Motivational Videos";
  const intro = document.createElement("p");
  intro.textContent = "YouTube वीडियो जोड़ें। ये सभी Active Workers को दिखाई देंगे।";

  const form = document.createElement("form");
  form.className = "motivational-video-form";

  const titleLabel = document.createElement("label");
  titleLabel.textContent = "वीडियो का नाम";
  const titleInput = document.createElement("input");
  titleInput.type = "text";
  titleInput.placeholder = "वीडियो का नाम लिखें";
  titleInput.required = true;
  titleInput.maxLength = 120;

  const urlLabel = document.createElement("label");
  urlLabel.textContent = "YouTube लिंक";
  const urlInput = document.createElement("input");
  urlInput.type = "url";
  urlInput.placeholder = "https://www.youtube.com/watch?v=...";
  urlInput.required = true;

  const submit = document.createElement("button");
  submit.type = "submit";
  submit.textContent = "＋ वीडियो जोड़ें";
  const status = document.createElement("p");
  status.className = "motivational-video-status";

  form.append(titleLabel, titleInput, urlLabel, urlInput, submit, status);

  const listHeading = document.createElement("h3");
  listHeading.textContent = "सभी वीडियो";
  const list = document.createElement("div");

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const title = titleInput.value.trim();
    const youtubeUrl = urlInput.value.trim();
    const youtubeId = extractYouTubeId(youtubeUrl);

    if (!title) return;
    if (!youtubeId) {
      status.textContent = "सही YouTube लिंक डालें।";
      return;
    }

    submit.disabled = true;
    status.textContent = "वीडियो जोड़ा जा रहा है...";
    try {
      await addDoc(collection(db, "motivationalVideos"), {
        title,
        youtubeUrl,
        youtubeId,
        thumbnailUrl: `https://img.youtube.com/vi/${youtubeId}/hqdefault.jpg`,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      form.reset();
      status.textContent = "वीडियो सफलतापूर्वक जोड़ दिया गया।";
      await refreshList();
    } catch (error) {
      status.textContent = "वीडियो नहीं जुड़ा: " + error.message;
    } finally {
      submit.disabled = false;
    }
  });

  async function refreshList() {
    list.replaceChildren();
    try {
      renderMotivationalVideoCards(list, await getMotivationalVideos(), true);
    } catch (error) {
      list.textContent = "वीडियो लोड नहीं हुए: " + error.message;
    }
  }

  area.append(heading, intro, form, listHeading, list);
  await refreshList();
}

async function loadWorkerMotivationalVideos(area) {
  area.replaceChildren();
  area.className = "worker-page motivational-videos-page";

  const heading = document.createElement("h2");
  heading.textContent = "🎬 Motivational Videos";
  const intro = document.createElement("p");
  intro.textContent = "अपने काम और लक्ष्य के लिए प्रेरणा देने वाले वीडियो देखें।";
  area.append(heading, intro);

  try {
    renderMotivationalVideoCards(area, await getMotivationalVideos(), false);
  } catch (error) {
    const message = document.createElement("p");
    message.textContent = "वीडियो लोड नहीं हुए: " + error.message;
    area.appendChild(message);
  }
}


async function loadRequests() {
  if (ownerDashboardLoading) return;
  ownerDashboardLoading = true;
  const area = $("dashboardContent");
  area.replaceChildren();

  const pages = {};
  ["home", "workers", "projects", "reports", "payments", "settings", "motivationalVideos"].forEach(name => {
    const page = document.createElement("div");
    page.className = "owner-page";
    page.dataset.ownerPage = name;
    page.hidden = name !== "home";
    pages[name] = page;
    area.appendChild(page);
  });

  try {
    await loadOwnerOverview(pages.home);
    loadOwnerShortcuts(pages.home);
    await loadOwnerRecentActivities(pages.home);

    await loadWorkerManagement(pages.workers);

    const area = pages.workers;
  const heading = document.createElement("h3");
  heading.textContent = "Worker Registration Requests";
  area.appendChild(heading);

  const refresh = document.createElement("button");
  refresh.textContent = "Requests Refresh करें";
  refresh.addEventListener("click", loadRequests);
  area.appendChild(refresh);

  const list = document.createElement("div");
  area.appendChild(list);

  try {
    const q = query(
      collection(db, "registrationRequests"),
      where("status", "==", "pending")
    );
    const result = await getDocs(q);

    if (result.empty) {
      const empty = document.createElement("p");
      empty.textContent = "अभी कोई Pending Request नहीं है।";
      list.appendChild(empty);
    }

    result.forEach(item => {
      const data = item.data();
      const card = document.createElement("div");
      card.className = "note worker-record-card";

      const details = document.createElement("p");
      details.textContent =
        `नाम: ${data.name || ""} | ईमेल: ${data.email || ""} | मोबाइल: ${data.phone || ""}`;
      card.appendChild(details);

      const approve = document.createElement("button");
      approve.textContent = "Approve करें";
      approve.addEventListener("click", async () => {
        approve.disabled = true;
        try {
          const batch = writeBatch(db);
          batch.set(doc(db, "users", data.uid), {
            name: data.name || "",
            email: data.email || "",
            phone: data.phone || "",
            role: "worker",
            status: "active",
            createdAt: serverTimestamp()
          });
          batch.update(doc(db, "registrationRequests", item.id), {
            status: "approved",
            reviewedAt: serverTimestamp()
          });
          await batch.commit();
          alert("Worker अकाउंट मंजूर हो गया।");
          await loadRequests();
        } catch (error) {
          alert("Approve नहीं हुआ: " + error.message);
          approve.disabled = false;
        }
      });
      card.appendChild(approve);

      const reject = document.createElement("button");
      reject.className = "secondary";
      reject.textContent = "Reject करें";
      reject.addEventListener("click", async () => {
        reject.disabled = true;
        try {
          await updateDoc(doc(db, "registrationRequests", item.id), {
            status: "rejected",
            reviewedAt: serverTimestamp()
          });
          alert("Request Reject कर दी गई।");
          await loadRequests();
        } catch (error) {
          alert("Reject नहीं हुआ: " + error.message);
          reject.disabled = false;
        }
      });
      card.appendChild(reject);
      list.appendChild(card);
    });
  } catch (error) {
    const errorText = document.createElement("p");
    errorText.textContent = "Requests लोड नहीं हुईं: " + error.message;
    list.appendChild(errorText);
  }

    await loadProjects(pages.projects);
    await loadWorkSubmissions(pages.reports);
    await loadOwnerPayments(pages.payments);
    await loadOwnerWithdrawals(pages.payments);
    await loadOwnerMotivationalVideos(pages.motivationalVideos);

    const settingsHeading = document.createElement("h3");
    settingsHeading.textContent = "Settings";
    pages.settings.appendChild(settingsHeading);
    const settingsNote = document.createElement("p");
    settingsNote.textContent = "Settings विकल्प यहाँ उपलब्ध होंगे।";
    pages.settings.appendChild(settingsNote);
  } catch (error) {
    console.error("Owner dashboard loading error:", error);
  } finally {
    ownerDashboardLoading = false;
  }
}

async function loadWorkSubmissions(area) {
  area.querySelectorAll("section").forEach(item => {
    if (item.querySelector("h3")?.textContent === "Daily Work Submissions") {
      item.remove();
    }
  });

  const section = document.createElement("section");
  section.className = "owner-submission-section";
  const heading = document.createElement("h3");
  heading.textContent = "Daily Work Submissions";
  section.appendChild(heading);

  const list = document.createElement("div");
  list.className = "owner-submission-list";
  section.appendChild(list);
  area.appendChild(section);

  async function refreshSubmissions() {
    list.replaceChildren();

    try {
      const result = await getDocs(collection(db, "workSubmissions"));

      if (result.empty) {
        list.textContent = "अभी कोई Daily Work Submission नहीं आई है।";
        return;
      }

      result.forEach(item => {
        const data = item.data();
        const card = document.createElement("div");
        card.className = "note owner-submission-card";

        const details = document.createElement("p");
        details.textContent =
          `Worker UID: ${data.uid || ""} | Project: ${data.projectTitle || ""} | तारीख: ${data.workDate || ""} | Quantity: ${data.quantity || 0} | Status: ${data.status || "pending"}`;

        const work = document.createElement("p");
        work.textContent = "काम का विवरण: " + (data.workDetails || "");

        card.append(details, work);

        if (data.status === "pending") {
          const approve = document.createElement("button");
          approve.textContent = "Approve";
          approve.type = "button";

          const reject = document.createElement("button");
          reject.textContent = "Reject";
          reject.type = "button";
          reject.className = "secondary";

          async function reviewSubmission(newStatus) {
            approve.disabled = true;
            reject.disabled = true;

            try {
              const updateData = {
                status: newStatus,
                reviewedAt: serverTimestamp()
              };

              if (newStatus === "approved") {
                const projectSnap = await getDoc(
                  doc(db, "projects", data.projectId)
                );

                if (!projectSnap.exists()) {
                  throw new Error("Project नहीं मिला।");
                }

                const rate = Number(projectSnap.data().commissionRate ?? 0);
                const earned = Number(data.quantity || 0) * rate;

                updateData.commissionRateAtApproval = rate;
                updateData.earnedAmount = earned;
              }

              await updateDoc(
                doc(db, "workSubmissions", item.id),
                updateData
              );
              await refreshSubmissions();
            } catch (error) {
              alert("Status अपडेट नहीं हुआ: " + error.message);
              approve.disabled = false;
              reject.disabled = false;
            }
          }

          approve.addEventListener("click", () => reviewSubmission("approved"));
          reject.addEventListener("click", () => reviewSubmission("rejected"));

          card.append(approve, reject);
        }

        list.appendChild(card);
      });
    } catch (error) {
      list.textContent = "Submissions लोड नहीं हुईं: " + error.message;
    }
  }

  await refreshSubmissions();
}



async function loadWorkerPaymentSummary(area, uid) {
  const section = document.createElement("section");
  section.className = "panel worker-earnings-panel";

  const heading = document.createElement("h3");
  heading.textContent = "My Earnings & Payment History";
  section.appendChild(heading);

  const summary = document.createElement("div");
  summary.className = "note worker-earnings-summary";
  summary.textContent = "Payment जानकारी लोड हो रही है...";
  section.appendChild(summary);

  const withdrawalHeading = document.createElement("h4");
  withdrawalHeading.textContent = "Withdraw Earnings";
  section.appendChild(withdrawalHeading);

  const form = document.createElement("form");
  const amount = document.createElement("input");
  amount.type = "number";
  amount.min = "100";
  amount.step = "1";
  amount.placeholder = "Withdrawal राशि (न्यूनतम ₹100)";
  amount.required = true;

  const appSelect = document.createElement("select");
  ["PhonePe", "Google Pay", "Paytm", "Other UPI App"].forEach(value => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    appSelect.appendChild(option);
  });

  const upiId = document.createElement("input");
  upiId.type = "text";
  upiId.placeholder = "अपना UPI ID लिखें";
  upiId.required = true;

  const submit = document.createElement("button");
  submit.type = "submit";
  submit.textContent = "Withdrawal Request भेजें";

  const formStatus = document.createElement("p");
  form.append(amount, appSelect, upiId, submit, formStatus);
  section.appendChild(form);

  const requestHeading = document.createElement("h4");
  requestHeading.textContent = "My Withdrawal Requests";
  section.appendChild(requestHeading);
  const requestList = document.createElement("div");
  section.appendChild(requestList);

  const historyHeading = document.createElement("h4");
  historyHeading.textContent = "Payment History";
  section.appendChild(historyHeading);
  const history = document.createElement("div");
  section.appendChild(history);
  area.appendChild(section);

  try {
    const [workResult, paymentResult, requestResult] = await Promise.all([
      getDocs(query(collection(db, "workSubmissions"), where("uid", "==", uid))),
      getDocs(query(collection(db, "payments"), where("uid", "==", uid))),
      getDocs(query(collection(db, "withdrawalRequests"), where("uid", "==", uid)))
    ]);

    let earned = 0;
    let todayEarned = 0;
    const todayKey = new Date().toLocaleDateString("en-CA");
    const rateCache = new Map();

    for (const item of workResult.docs) {
      const data = item.data();
      if (data.status !== "approved") continue;
      let rate = data.commissionRateAtApproval;
      let workAmount = 0;
      if (data.earnedAmount != null) {
        workAmount = Number(data.earnedAmount) || 0;
      } else {
        if (rate == null && data.projectId) {
          if (!rateCache.has(data.projectId)) {
            const projectSnap = await getDoc(doc(db, "projects", data.projectId));
            rateCache.set(data.projectId, projectSnap.exists()
              ? Number(projectSnap.data().commissionRate ?? 0) : 0);
          }
          rate = rateCache.get(data.projectId);
        }
        workAmount = Number(data.quantity || 0) * Number(rate || 0);
      }
      earned += workAmount;
      if (data.workDate === todayKey) todayEarned += workAmount;
    }

    const payments = paymentResult.docs.map(item => item.data())
      .sort((a, b) => (b.paymentDate || "").localeCompare(a.paymentDate || ""));
    const requests = requestResult.docs.map(item => item.data());
    const paid = payments.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const pending = requests
      .filter(item => item.status === "pending")
      .reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const balance = Math.max(0, earned - paid - pending);

    summary.replaceChildren();
    const earningsCards = document.createElement("div");
    earningsCards.className = "worker-earnings-cards";

    [
      ["Approved Earnings", earned],
      ["Received", paid],
      ["Pending Withdrawal", pending],
      ["Available Balance", balance]
    ].forEach(([label, value]) => {
      const card = document.createElement("div");
      card.className = "worker-earning-card";
      const title = document.createElement("p");
      title.textContent = label;
      const amountText = document.createElement("strong");
      amountText.textContent = "₹" + Number(value).toFixed(2);
      card.append(title, amountText);
      earningsCards.appendChild(card);
    });

    summary.appendChild(earningsCards);

    const money = value => "₹" + Number(value || 0).toLocaleString("en-IN", {
      minimumFractionDigits: 2, maximumFractionDigits: 2
    });
    const todayHome = document.getElementById("workerTodayEarnings");
    const totalHome = document.getElementById("workerTotalEarnings");
    const receivedHome = document.getElementById("workerReceivedAmount");
    if (todayHome) todayHome.textContent = money(todayEarned);
    if (totalHome) totalHome.textContent = money(earned);
    if (receivedHome) receivedHome.textContent = money(paid);

    if (requests.length === 0) {
      requestList.textContent = "अभी कोई Withdrawal Request नहीं है।";
    } else {
      requests.sort((a, b) => {
        const ta = a.createdAt?.seconds || 0;
        const tb = b.createdAt?.seconds || 0;
        return tb - ta;
      });
      requests.forEach(item => {
        const card = document.createElement("div");
        card.className = "note";
        card.textContent = "₹" + Number(item.amount || 0).toFixed(2) +
          " | " + (item.paymentApp || "") +
          " | " + (item.upiId || "") +
          " | Status: " + (item.status || "pending");
        requestList.appendChild(card);
      });
    }

    if (payments.length === 0) {
      history.textContent = "अभी कोई Payment Record नहीं है।";
    } else {
      payments.forEach(payment => {
        const item = document.createElement("div");
        item.className = "note worker-record-card";
        item.textContent = "₹" + Number(payment.amount).toFixed(2) +
          " | " + (payment.paymentDate || "") +
          " | " + (payment.method || "") +
          (payment.reference ? " | " + payment.reference : "");
        history.appendChild(item);
      });
    }

    form.addEventListener("submit", async event => {
      event.preventDefault();
      const value = Number(amount.value);
      const enteredUpi = upiId.value.trim();
      if (value < 100 || value > balance || !Number.isFinite(value)) {
        formStatus.textContent = "कम से कम ₹100 और उपलब्ध Balance के अंदर राशि डालें।";
        return;
      }
      if (!enteredUpi || !enteredUpi.includes("@")) {
        formStatus.textContent = "सही UPI ID डालें।";
        return;
      }
      submit.disabled = true;
      try {
        await addDoc(collection(db, "withdrawalRequests"), {
          uid,
          workerName: $("userInfo").textContent.replace("स्वागत है, ", ""),
          amount: value,
          paymentApp: appSelect.value,
          upiId: enteredUpi,
          status: "pending",
          createdAt: serverTimestamp()
        });
        formStatus.textContent = "Request भेज दी गई।";
        amount.value = "";
        upiId.value = "";
        await loadWorkerPaymentSummary(area, uid);
      } catch (error) {
        formStatus.textContent = "Request नहीं भेजी गई: " + error.message;
        submit.disabled = false;
      }
    });
  } catch (error) {
    summary.textContent = "Payment जानकारी लोड नहीं हुई: " + error.message;
    formStatus.textContent = "Withdrawal सुविधा लोड नहीं हुई।";
    submit.disabled = true;
  }
}

async function loadOwnerPayments(area) {
  const section = document.createElement("section");
  section.className = "owner-payment-section";
  const heading = document.createElement("h3");
  heading.textContent = "Worker Payment Recording";
  section.appendChild(heading);

  const status = document.createElement("p");
  const workerSelect = document.createElement("select");
  workerSelect.className = "owner-payment-worker-select";
  workerSelect.required = true;

  const summary = document.createElement("div");
  summary.className = "note owner-payment-summary";

  const form = document.createElement("form");
  form.className = "owner-payment-form";
  const amount = document.createElement("input");
  amount.type = "number";
  amount.min = "0.01";
  amount.step = "0.01";
  amount.placeholder = "Payment Amount";
  amount.required = true;

  const paymentDate = document.createElement("input");
  paymentDate.type = "date";
  paymentDate.value = new Date().toISOString().slice(0, 10);
  paymentDate.required = true;

  const method = document.createElement("select");
  ["UPI", "Bank Transfer", "Cash"].forEach(value => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    method.appendChild(option);
  });

  const reference = document.createElement("input");
  reference.placeholder = "Reference / Note (Optional)";

  const save = document.createElement("button");
  save.type = "submit";
  save.textContent = "Payment Record करें";

  form.append(amount, paymentDate, method, reference, save);
  section.append(workerSelect, summary, form, status);
  area.appendChild(section);

  const historyHeading = document.createElement("h3");
  historyHeading.textContent = "All Workers Payment History";
  const history = document.createElement("div");
  history.className = "owner-payment-history";
  section.append(historyHeading, history);

  let workers = [];

  async function refreshPaymentHistory() {
    history.replaceChildren();
    const result = await getDocs(collection(db, "payments"));
    const records = result.docs.map(item => item.data())
      .sort((a, b) => (b.paymentDate || "").localeCompare(a.paymentDate || ""));

    if (!records.length) {
      history.textContent = "अभी कोई Payment Record नहीं है।";
      return;
    }

    records.forEach(payment => {
      const item = document.createElement("div");
      item.className = "note owner-payment-record";
      const worker = workers.find(w => w.id === payment.uid);
      item.textContent =
        (payment.workerName || worker?.name || worker?.email || "Worker") +
        " | ₹" + Number(payment.amount || 0).toFixed(2) +
        " | " + (payment.paymentDate || "") +
        " | " + (payment.method || "") +
        (payment.reference ? " | " + payment.reference : "");
      history.appendChild(item);
    });
  }

  try {
    const result = await getDocs(query(
      collection(db, "users"),
      where("role", "==", "worker")
    ));

    workers = result.docs.map(item => ({
      id: item.id,
      ...item.data()
    }));

    const first = document.createElement("option");
    first.value = "";
    first.textContent = "Worker चुनें";
    workerSelect.appendChild(first);

    workers.forEach(worker => {
      const option = document.createElement("option");
      option.value = worker.id;
      option.textContent = (worker.name || worker.email || worker.id)
        + (worker.status === "inactive" ? " (Inactive)" : "");
      workerSelect.appendChild(option);
    });
  } catch (error) {
    status.textContent = "Workers लोड नहीं हुए: " + error.message;
    return;
  }

  async function updateBalance() {
    const uid = workerSelect.value;
    summary.replaceChildren();

    if (!uid) {
      summary.textContent = "Payment के लिए Worker चुनें।";
      return { earned: 0, paid: 0, balance: 0 };
    }

    const [workResult, paymentResult] = await Promise.all([
      getDocs(query(collection(db, "workSubmissions"), where("uid", "==", uid))),
      getDocs(query(collection(db, "payments"), where("uid", "==", uid)))
    ]);

    let earned = 0;
    const rateCache = new Map();

    for (const item of workResult.docs) {
      const data = item.data();
      if (data.status !== "approved") continue;

      let rate = data.commissionRateAtApproval;

      if (data.earnedAmount != null) {
        earned += Number(data.earnedAmount);
        continue;
      }

      if (rate == null && data.projectId) {
        if (!rateCache.has(data.projectId)) {
          const projectSnap = await getDoc(doc(db, "projects", data.projectId));
          rateCache.set(data.projectId,
            projectSnap.exists()
              ? Number(projectSnap.data().commissionRate ?? 0)
              : 0
          );
        }
        rate = rateCache.get(data.projectId);
      }

      earned += Number(data.quantity || 0) * Number(rate || 0);
    }

    const paid = paymentResult.docs.reduce((sum, item) =>
      sum + Number(item.data().amount || 0), 0);

    const balance = Math.max(0, earned - paid);

    summary.textContent =
      "Approved Earnings: ₹" + earned.toFixed(2) +
      " | Paid: ₹" + paid.toFixed(2) +
      " | बाकी Balance: ₹" + balance.toFixed(2);

    return { earned, paid, balance };
  }

  workerSelect.addEventListener("change", async () => {
    try {
      await updateBalance();
      status.textContent = "";
    } catch (error) {
      status.textContent = "Balance लोड नहीं हुआ: " + error.message;
    }
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const uid = workerSelect.value;

    if (!uid) {
      status.textContent = "पहले Worker चुनें।";
      return;
    }

    save.disabled = true;
    try {
      const balance = await updateBalance();
      const value = Number(amount.value);

      if (value <= 0 || value > balance.balance) {
        throw new Error("Payment राशि शेष Balance से अधिक नहीं हो सकती।");
      }

      const worker = workers.find(item => item.id === uid);

      await addDoc(collection(db, "payments"), {
        uid,
        workerName: worker.name || worker.email || "",
        amount: value,
        paymentDate: paymentDate.value,
        method: method.value,
        ...(reference.value.trim() ? { reference: reference.value.trim() } : {}),
        createdAt: serverTimestamp()
      });

      form.reset();
      paymentDate.value = new Date().toISOString().slice(0, 10);
      await updateBalance();
      await refreshPaymentHistory();
      status.textContent = "Payment Record सफलतापूर्वक सेव हुआ।";
    } catch (error) {
      status.textContent = "Payment सेव नहीं हुआ: " + error.message;
    } finally {
      save.disabled = false;
    }
  });

  summary.textContent = "Payment के लिए Worker चुनें।";
  try {
    await refreshPaymentHistory();
  } catch (error) {
    history.textContent = "Payment History लोड नहीं हुई: " + error.message;
  }
}


async function loadOwnerWithdrawals(area) {
  const section = document.createElement("section");
  section.className = "owner-withdrawal-section";
  const heading = document.createElement("h3");
  heading.textContent = "Worker Withdrawal Requests";
  section.appendChild(heading);

  const list = document.createElement("div");
  list.className = "owner-withdrawal-list";
  section.appendChild(list);
  area.appendChild(section);

  try {
    const result = await getDocs(collection(db, "withdrawalRequests"));

    if (result.empty) {
      list.textContent = "अभी कोई Withdrawal Request नहीं आई है।";
      return;
    }

    const requests = result.docs.sort((a, b) =>
      (b.data().createdAt?.seconds || 0) -
      (a.data().createdAt?.seconds || 0)
    );

    requests.forEach(item => {
      const data = item.data();
      const card = document.createElement("div");
      card.className = "note owner-withdrawal-card";

      const details = document.createElement("p");
      details.textContent =
        "Worker: " + (data.workerName || "") +
        " | Amount: ₹" + Number(data.amount || 0) +
        " | App: " + (data.paymentApp || "") +
        " | UPI ID: " + (data.upiId || "") +
        " | Status: " + (data.status || "pending");

      card.appendChild(details);

      if (data.status === "pending") {
        const paidButton = document.createElement("button");
        paidButton.type = "button";
        paidButton.textContent = "Paid";
        paidButton.addEventListener("click", async () => {
          if (!confirm("क्या आपने Worker को ₹" + data.amount + " भेज दिए हैं?")) return;

          paidButton.disabled = true;
          rejectButton.disabled = true;

          try {
            const batch = writeBatch(db);
            const paymentRef = doc(db, "payments", "withdrawal_" + item.id);

            batch.set(paymentRef, {
              uid: data.uid,
              workerName: data.workerName,
              amount: Number(data.amount),
              paymentDate: new Date().toISOString().slice(0, 10),
              method: "UPI",
              reference: (data.paymentApp || "") + " | " + (data.upiId || ""),
              withdrawalRequestId: item.id,
              createdAt: serverTimestamp()
            });

            batch.update(doc(db, "withdrawalRequests", item.id), {
              status: "paid",
              reviewedAt: serverTimestamp(),
              paymentId: "withdrawal_" + item.id
            });

            await batch.commit();
            alert("Payment History में भुगतान दर्ज हो गया।");
            window.location.reload();
          } catch (error) {
            alert("Payment अपडेट नहीं हुआ: " + error.message);
            paidButton.disabled = false;
            rejectButton.disabled = false;
          }
        });

        const rejectButton = document.createElement("button");
        rejectButton.type = "button";
        rejectButton.textContent = "Reject";
        rejectButton.className = "secondary";
        rejectButton.addEventListener("click", async () => {
          if (!confirm("क्या आप यह Withdrawal Request Reject करना चाहते हैं?")) return;

          paidButton.disabled = true;
          rejectButton.disabled = true;

          try {
            await updateDoc(doc(db, "withdrawalRequests", item.id), {
              status: "rejected",
              reviewedAt: serverTimestamp()
            });
            alert("Withdrawal Request Reject हो गई।");
            window.location.reload();
          } catch (error) {
            alert("Request अपडेट नहीं हुई: " + error.message);
            paidButton.disabled = false;
            rejectButton.disabled = false;
          }
        });

        card.append(paidButton, rejectButton);
      }

      list.appendChild(card);
    });
  } catch (error) {
    list.textContent = "Withdrawal Requests लोड नहीं हुईं: " + error.message;
  }
}

async function loadProjects(area) {
  const section = document.createElement("section");
  section.className = "owner-project-section";
  const heading = document.createElement("h3");
  heading.textContent = "Projects Management";
  section.appendChild(heading);

  const backButton = document.createElement("button");
  backButton.textContent = "↑ Dashboard पर वापस जाएँ";
  backButton.className = "secondary";
  backButton.type = "button";
  backButton.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  section.appendChild(backButton);

  const form = document.createElement("form");
  form.className = "owner-project-form";

  const title = document.createElement("input");
  title.placeholder = "Project का नाम";
  title.required = true;

  const description = document.createElement("textarea");
  description.placeholder = "Project की जानकारी";

  const commissionRate = document.createElement("input");
  commissionRate.type = "number";
  commissionRate.min = "0";
  commissionRate.step = "0.01";
  const commissionLabel = document.createElement("label");
  commissionLabel.textContent = "Commission";
  commissionRate.placeholder = "राशि दर्ज करें";
  commissionRate.required = true;

  const save = document.createElement("button");
  save.textContent = "Project बनाएं";

  const status = document.createElement("p");
  const list = document.createElement("div");
  list.className = "owner-project-list";

  form.append(title, description, commissionLabel, commissionRate, save, status);
  section.append(form, list);
  area.appendChild(section);

  let activeWorkers = [];
  try {
    const workers = await getDocs(query(
      collection(db, "users"),
      where("role", "==", "worker"),
      where("status", "==", "active")
    ));
    activeWorkers = workers.docs.map(item => ({
      id: item.id,
      ...item.data()
    }));
  } catch (error) {
    status.textContent = "Workers लोड नहीं हुए: " + error.message;
  }

  async function refreshProjects() {
    list.replaceChildren();
    try {
      const result = await getDocs(collection(db, "projects"));

      if (result.empty) {
        list.textContent = "अभी कोई Project नहीं है।";
        return;
      }

      result.forEach(item => {
        const data = item.data();
        const projectName = (data.title || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        if (projectName === "telecallingcustomerservice") return;
        const card = document.createElement("div");
        card.className = "note";

        const name = document.createElement("p");
        name.textContent = data.title || "बिना नाम का Project";

        const info = document.createElement("p");
        info.textContent = data.description || "";
        const commissionInfo = document.createElement("p");
        commissionInfo.textContent = "प्रति काम Commission: ₹" + (data.commissionRate ?? 0);

        const state = document.createElement("p");
        state.textContent = "स्थिति: " + (data.status || "active");

        const workerSelect = document.createElement("div");
        workerSelect.className = "owner-worker-select";
        workerSelect.style.display = "grid";
        workerSelect.style.gap = "8px";

        const workerChecks = [];
        activeWorkers.forEach(worker => {
          const label = document.createElement("label");
          const checkbox = document.createElement("input");
          checkbox.type = "checkbox";
          checkbox.value = worker.id;
          checkbox.checked = (data.assignedWorkerIds || []).includes(worker.id);
          label.append(checkbox, document.createTextNode(" " + (worker.name || worker.email || worker.id)));
          workerSelect.appendChild(label);
          workerChecks.push(checkbox);
        });

        const assignButton = document.createElement("button");
        assignButton.textContent = "Selected Workers को Assign करें";
        assignButton.addEventListener("click", async () => {
          const selectedIds = workerChecks.filter(box => box.checked).map(box => box.value);
          if (selectedIds.length === 0) {
            status.textContent = "पहले कम से कम एक Worker चुनें।";
            return;
          }
          try {
            await updateDoc(doc(db, "projects", item.id), {
              assignedWorkerIds: selectedIds
            });
            status.textContent = "Workers सफलतापूर्वक Assign हो गए।";
          } catch (error) {
            status.textContent = "Assign नहीं हुआ: " + error.message;
          }
        });
        const toggleButton = document.createElement("button");
        toggleButton.textContent =
          (data.status || "active") === "active"
            ? "Project Remove करें"
            : "Project फिर से Active करें";

        toggleButton.addEventListener("click", async () => {
          const nextStatus =
            (data.status || "active") === "active" ? "inactive" : "active";
          toggleButton.disabled = true;
          try {
            await updateDoc(doc(db, "projects", item.id), {
              status: nextStatus
            });
            status.textContent =
              nextStatus === "inactive"
                ? "Project सुरक्षित रूप से Remove हो गया।"
                : "Project फिर से Active हो गया।";
            await refreshProjects();
          } catch (error) {
            status.textContent = "बदलाव नहीं हुआ: " + error.message;
            toggleButton.disabled = false;
          }
        });

        card.append(name, info, commissionInfo, state, workerSelect, assignButton, toggleButton);
        list.appendChild(card);
      });
    } catch (error) {
      list.textContent = "Projects लोड नहीं हुए: " + error.message;
    }
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    save.disabled = true;
    status.textContent = "Project सेव हो रहा है...";

    try {
      await addDoc(collection(db, "projects"), {
        title: title.value.trim(),
        description: description.value.trim(),
        commissionRate: Number(commissionRate.value),
        status: "active",
        assignedWorkerIds: [],
        createdAt: serverTimestamp()
      });

      form.reset();
      status.textContent = "Project सफलतापूर्वक बन गया।";
      await refreshProjects();
    } catch (error) {
      status.textContent = "Project सेव नहीं हुआ: " + error.message;
    } finally {
      save.disabled = false;
    }
  });

  await refreshProjects();
}


async function loadWorkerManagement(area) {
  const section = document.createElement("section");
  section.className = "owner-worker-section";

  const heading = document.createElement("h3");
  heading.textContent = "Manage Workers";

  const tabs = document.createElement("div");
  tabs.className = "owner-worker-tabs";

  const list = document.createElement("div");
  list.className = "owner-worker-list";

  section.append(heading, tabs, list);
  area.appendChild(section);

  let allWorkers = [];
  let activeTab = "active";

  function renderWorkers() {
    tabs.replaceChildren();
    list.replaceChildren();

    const counts = {
      active: allWorkers.filter(w => w.data.status === "active").length,
      inactive: allWorkers.filter(w => w.data.status !== "active").length,
      all: allWorkers.length
    };

    [["active", "Active"], ["inactive", "Inactive"], ["all", "All"]]
      .forEach(([key, label]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "owner-worker-tab";
        button.textContent = `${label} (${counts[key]})`;
        button.classList.toggle("active", activeTab === key);
        button.addEventListener("click", () => {
          activeTab = key;
          renderWorkers();
        });
        tabs.appendChild(button);
      });

    const filtered = allWorkers.filter(item => {
      if (activeTab === "active") return item.data.status === "active";
      if (activeTab === "inactive") return item.data.status !== "active";
      return true;
    });

    if (!filtered.length) {
      list.textContent = "इस श्रेणी में कोई Worker नहीं है।";
      return;
    }

    filtered.forEach(item => {
      const worker = item.data;
      const card = document.createElement("div");
      card.className = "note owner-worker-card";

      const details = document.createElement("p");
      details.textContent =
        "नाम: " + (worker.name || "") +
        " | ईमेल: " + (worker.email || "") +
        " | मोबाइल: " + (worker.phone || "") +
        " | स्टेटस: " + (worker.status || "अज्ञात");

      const button = document.createElement("button");
      const active = worker.status === "active";
      button.textContent = active ? "Deactivate" : "Reactivate";

      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          await updateDoc(doc(db, "users", item.id), {
            status: active ? "inactive" : "active"
          });
          await refreshWorkers();
        } catch (error) {
          details.textContent += " | बदलाव नहीं हुआ: " + error.message;
          button.disabled = false;
        }
      });


      const bankInfo = document.createElement("p");
      bankInfo.className = "owner-worker-bank-info";
      bankInfo.textContent = worker.bankAccountNumber
        ? "Bank: " + (worker.bankAccountHolder || "—") +
          " | IFSC: " + worker.bankIfsc +
          " | Account: " + worker.bankAccountNumber
        : "Bank Details: अभी उपलब्ध नहीं";

      card.append(details, bankInfo, button);
      list.appendChild(card);
    });
  }

  async function refreshWorkers() {
    list.textContent = "Workers लोड हो रहे हैं...";
    try {
      const workers = await getDocs(query(
        collection(db, "users"),
        where("role", "==", "worker")
      ));

      allWorkers = workers.docs.map(item => ({
        id: item.id,
        data: item.data()
      }));

      renderWorkers();
    } catch (error) {
      list.textContent = "Workers लोड नहीं हुए: " + error.message;
    }
  }

  await refreshWorkers();
}
let loginInProgress = false;
let registrationInProgress = false;
let dashboardUid = null;
let dashboardPromise = null;

async function renderDashboard(user) {
  if (dashboardUid === user.uid && dashboardPromise) {
    return dashboardPromise;
  }

  dashboardUid = user.uid;
  dashboardPromise = (async () => {
    const profile = await getDoc(doc(db, "users", user.uid));

    if (!profile.exists() || profile.data().status !== "active") {
      await signOut(auth);
      throw new Error("आपका अकाउंट अभी सक्रिय नहीं है। Owner से संपर्क करें।");
    }

    const data = profile.data();

    if (!["owner", "worker"].includes(data.role)) {
      await signOut(auth);
      throw new Error("इस अकाउंट का Role मान्य नहीं है। Owner से संपर्क करें।");
    }
    $("loginPanel").classList.add("hidden");
    $("registerPanel").classList.add("hidden");
    $("dashboard").classList.remove("hidden");
    document.body.classList.remove("owner-mode", "worker-mode");
    document.body.classList.add(data.role === "owner" ? "owner-mode" : "worker-mode");
    $("dashboard").classList.add(data.role === "owner" ? "owner-dashboard" : "worker-dashboard");
    $("dashboardTitle").textContent =
      data.role === "owner" ? "Owner Dashboard" : "Worker Dashboard";
    $("dashboardStatus").textContent =
      data.role === "owner" ? "Owner Account Active" : "Worker Account Active";
    $("userInfo").textContent = "स्वागत है, " +
      (data.role === "owner" ? "Gangadhar" : (data.name || user.email || ""));

    if (data.role === "owner") {
      const uidBox = $("ownerUid");
      if (uidBox) uidBox.textContent = "Admin ID: " + user.uid;
      const avatar = document.querySelector(".owner-avatar");
      if (avatar) {
        avatar.replaceChildren();
        if (data.profilePhoto) {
          const img = document.createElement("img");
          img.src = data.profilePhoto;
          img.alt = "Owner profile";
          avatar.appendChild(img);
        } else {
          avatar.textContent = data.profileAvatar || "G";
        }
        createProfileEditor(user, data, avatar.parentElement);
      }

      await loadRequests();
      renderDashboardBottomNav("owner");

      const menuButton = $("ownerMenuButton");
      if (menuButton && !menuButton.dataset.menuBound) {
        menuButton.dataset.menuBound = "true";
        menuButton.addEventListener("click", () => {
          const choices = [
            ["Dashboard", "home"],
            ["Manage Workers", "workers"],
            ["Manage Projects", "projects"],
            ["View Reports", "reports"],
            ["Settings", "settings"],
            ["Motivational Videos", "motivationalVideos"]
          ];

          const menu = document.createElement("div");
          menu.className = "owner-menu-panel";

          choices.forEach(([label, page]) => {
            const item = document.createElement("button");
            item.type = "button";
            item.textContent = label;
            item.addEventListener("click", () => {
              showOwnerPage(page);
              menu.remove();
            });
            menu.appendChild(item);
          });

          const existing = document.querySelector(".owner-menu-panel");
          if (existing) {
            existing.remove();
          } else {
            document.body.appendChild(menu);
          }
        });
      }
    } else {

      const area = $("dashboardContent");
      area.replaceChildren();

      const pages = {};
      ["home", "profile", "earnings", "more", "motivationalVideos"].forEach(name => {
        const page = document.createElement("section");
        page.className = "worker-page";
        page.dataset.workerPage = name;
        page.hidden = name !== "home";
        pages[name] = page;
        area.appendChild(page);
      });

      function showWorkerPage(name) {
        Object.entries(pages).forEach(([key, page]) => {
          page.hidden = key !== name;
        });
        $("dashboardBottomNav").querySelectorAll("button").forEach(button => {
          button.classList.toggle("active", button.dataset.page === name);
        });
      }

      const name = data.name || "Worker";
      const workerId = user.uid;

      // HOME: worker identity and dashboard summary
      const homeHeader = document.createElement("div");
      homeHeader.className = "worker-home-header";
      const welcome = document.createElement("h2");
      welcome.textContent = name;
      const idLine = document.createElement("p");
      idLine.textContent = "Worker ID: " + workerId;
      homeHeader.append(welcome, idLine);
      pages.home.appendChild(homeHeader);

      const homeMetrics = document.createElement("div");
      homeMetrics.className = "worker-home-metrics";
      const todayCard = document.createElement("div");
      todayCard.className = "worker-home-metric today";
      todayCard.innerHTML = '<span>Today Earnings</span><strong id="workerTodayEarnings">लोड हो रहा है...</strong>';
      const totalCard = document.createElement("div");
      totalCard.className = "worker-home-metric total";
      totalCard.innerHTML = '<span>Total Earnings</span><strong id="workerTotalEarnings">लोड हो रहा है...</strong>';
      const paidCard = document.createElement("div");
      paidCard.className = "worker-home-metric paid";
      paidCard.innerHTML = '<span>Received Amount</span><strong id="workerReceivedAmount">लोड हो रहा है...</strong>';
      homeMetrics.append(todayCard, totalCard, paidCard);
      pages.home.appendChild(homeMetrics);

      // PROFILE
      const profileCard = document.createElement("div");
      profileCard.className = "worker-profile-card";
      const profileHeading = document.createElement("h2");
      profileHeading.textContent = "My Profile";
      profileCard.appendChild(profileHeading);

      [
        "नाम: " + name,
        "Worker ID: " + workerId,
        "ईमेल: " + (data.email || user.email || "उपलब्ध नहीं"),
        "मोबाइल: " + (data.phone || "उपलब्ध नहीं"),
        "अकाउंट: सक्रिय"
      ].forEach(value => {
        const line = document.createElement("p");
        line.textContent = value;
        profileCard.appendChild(line);
      });
      pages.profile.appendChild(profileCard);
      createProfileEditor(user, data, profileCard);
      // BANK ACCOUNT DETAILS
      const bankSection = document.createElement("section");
      bankSection.className = "worker-bank-section";

      const bankHeading = document.createElement("h3");
      bankHeading.textContent = "Bank Account Details";

      const bankNote = document.createElement("p");
      bankNote.textContent = "भुगतान के लिए अपनी बैंक जानकारी भरें।";

      const bankForm = document.createElement("form");
      bankForm.className = "worker-bank-form";

      function bankField(labelText, fieldName, type = "text") {
        const label = document.createElement("label");
        label.textContent = labelText;
        const input = document.createElement("input");
        input.name = fieldName;
        input.type = type;
        input.required = true;
        input.autocomplete = "off";
        label.appendChild(input);
        bankForm.appendChild(label);
        return input;
      }

      const holderInput = bankField("Account Holder Name", "holder");
      const ifscInput = bankField("IFSC Code", "ifsc");
      const accountInput = bankField("Account Number", "account", "password");
      const confirmInput = bankField("Confirm Account Number", "confirm", "password");

      holderInput.value = data.bankAccountHolder || "";
      ifscInput.value = data.bankIfsc || "";
      accountInput.value = data.bankAccountNumber || "";
      confirmInput.value = data.bankAccountNumber || "";

      const saveBank = document.createElement("button");
      saveBank.type = "submit";
      saveBank.textContent = "Save Bank Details";

      const bankStatus = document.createElement("p");
      bankStatus.className = "worker-bank-status";

      bankForm.append(saveBank, bankStatus);
      bankSection.append(bankHeading, bankNote, bankForm);
      pages.profile.appendChild(bankSection);

      bankForm.addEventListener("submit", async event => {
        event.preventDefault();

        const holder = holderInput.value.trim();
        const ifsc = ifscInput.value.trim().toUpperCase();
        const account = accountInput.value.trim();
        const confirm = confirmInput.value.trim();

        if (account !== confirm) {
          bankStatus.textContent = "दोनों Account Number समान नहीं हैं।";
          return;
        }
        if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
          bankStatus.textContent = "कृपया सही IFSC Code भरें।";
          return;
        }
        if (!/^[0-9]{8,20}$/.test(account)) {
          bankStatus.textContent = "Account Number 8 से 20 अंकों का होना चाहिए।";
          return;
        }

        saveBank.disabled = true;
        bankStatus.textContent = "सेव हो रहा है...";
        try {
          await updateDoc(doc(db, "users", user.uid), {
            bankAccountHolder: holder,
            bankIfsc: ifsc,
            bankAccountNumber: account
          });
          bankStatus.textContent = "बैंक डिटेल्स सफलतापूर्वक सेव हो गईं।";
        } catch (error) {
          bankStatus.textContent = "सेव नहीं हुआ: " + error.message;
        } finally {
          saveBank.disabled = false;
        }
      });


      // EARNINGS: existing Firebase calculation and payment history
      await loadWorkerPaymentSummary(pages.earnings, user.uid);

      const earnedValue = pages.earnings.querySelector(
        ".worker-earning-card strong"
      );
      const paidValue = pages.earnings.querySelectorAll(
        ".worker-earning-card strong"
      )[1];

      totalCard.querySelector("strong").textContent =
        earnedValue ? earnedValue.textContent : "₹0.00";
      paidCard.querySelector("strong").textContent =
        paidValue ? paidValue.textContent : "₹0.00";

      // PROJECTS on Home, preserving existing work submission process
      const projectsHeading = document.createElement("h3");
      projectsHeading.textContent = "Available Projects";
      pages.home.appendChild(projectsHeading);

      const projectsList = document.createElement("div");
      projectsList.className = "worker-project-grid";
      pages.home.appendChild(projectsList);

      try {
        const assigned = await getDocs(query(
          collection(db, "projects"),
          where("assignedWorkerIds", "array-contains", user.uid)
        ));

        const activeProjects = assigned.docs.filter(item => {
          const project = item.data();
          const projectName = (project.title || "").toLowerCase().replace(/[^a-z0-9]/g, "");
          return (project.status || "active") === "active" &&
            projectName !== "telecallingcustomerservice";
        });

        if (!activeProjects.length) {
          projectsList.textContent = "अभी आपको कोई Project Assign नहीं हुआ है।";
        } else {
          activeProjects.forEach(item => {
            const project = item.data();
            const card = document.createElement("div");
            card.className = "note worker-project-card";

            const projectTitle = document.createElement("p");
            projectTitle.textContent = project.title || "Project";

            const description = document.createElement("p");
            description.textContent = project.description || "";

            const commissionRate = Number(project.commissionRate ?? 0);
            const commissionInfo = document.createElement("p");
            commissionInfo.textContent = "प्रति काम Commission: ₹" + commissionRate;

            const workForm = document.createElement("form");
            workForm.className = "note worker-work-form";

            const formHeading = document.createElement("h4");
            formHeading.textContent = "Daily Work Submission";

            const workDate = document.createElement("input");
            workDate.type = "date";
            workDate.required = true;

            const workDetails = document.createElement("textarea");
            workDetails.placeholder = "आज किए गए काम की जानकारी लिखें";
            workDetails.required = true;

            const quantity = document.createElement("input");
            quantity.type = "number";
            quantity.min = "1";
            quantity.placeholder = "आज कितने काम / Leads पूरे किए";
            quantity.required = true;

            const estimatedCommission = document.createElement("p");
            estimatedCommission.textContent = "अनुमानित Commission: ₹0";
            quantity.addEventListener("input", () => {
              estimatedCommission.textContent =
                "अनुमानित Commission: ₹" +
                (Number(quantity.value || 0) * commissionRate);
            });

            const submitButton = document.createElement("button");
            submitButton.type = "submit";
            submitButton.textContent = "काम Submit करें";

            const submitStatus = document.createElement("p");
            workForm.append(
              formHeading, workDate, workDetails, quantity,
              estimatedCommission, submitButton, submitStatus
            );

            workForm.addEventListener("submit", async event => {
              event.preventDefault();
              submitButton.disabled = true;
              submitStatus.textContent = "काम Submit हो रहा है...";

              try {
                await addDoc(collection(db, "workSubmissions"), {
                  uid: user.uid,
                  projectId: item.id,
                  projectTitle: project.title || "Project",
                  workDate: workDate.value,
                  workDetails: workDetails.value.trim(),
                  quantity: Number(quantity.value),
                  status: "pending",
                  createdAt: serverTimestamp()
                });
                workForm.reset();
                estimatedCommission.textContent = "अनुमानित Commission: ₹0";
                submitStatus.textContent = "काम सफलतापूर्वक Submit हो गया।";
              } catch (error) {
                submitStatus.textContent = "Submit नहीं हुआ: " + error.message;
              } finally {
                submitButton.disabled = false;
              }
            });

            card.append(
              projectTitle, description, commissionInfo, workForm
            );
            projectsList.appendChild(card);
          });
        }
      } catch (error) {
        projectsList.textContent = "Projects लोड नहीं हुए: " + error.message;
      }

      // HOME quick links
      const quickHeading = document.createElement("h3");
      quickHeading.textContent = "Quick Links";
      pages.home.appendChild(quickHeading);

      const quickGrid = document.createElement("div");
      quickGrid.className = "worker-quick-grid";

      [
        ["Training", () => alert("Training जानकारी जल्द उपलब्ध होगी।")],
        ["My Work", () => showWorkerPage("home")],
        ["My Wallet", () => showWorkerPage("earnings")],
        ["Motivational Videos", () => showWorkerPage("motivationalVideos")],
        ["Support", () => alert("सहायता के लिए Owner से संपर्क करें।")]
      ].forEach(([label, action]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label;
        button.addEventListener("click", action);
        quickGrid.appendChild(button);
      });
      pages.home.appendChild(quickGrid);

      // MORE page
      const moreHeading = document.createElement("h2");
      moreHeading.textContent = "More";
      pages.more.appendChild(moreHeading);

      [
        ["Training", () => alert("Training जानकारी जल्द उपलब्ध होगी।")],
        ["My Work", () => showWorkerPage("home")],
        ["My Wallet", () => showWorkerPage("earnings")],
        ["Motivational Videos", () => showWorkerPage("motivationalVideos")],
        ["Support", () => alert("सहायता के लिए Owner से संपर्क करें।")]
      ].forEach(([label, action]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "worker-more-button";
        button.textContent = label;
        button.addEventListener("click", action);
        pages.more.appendChild(button);
      });

      await loadWorkerMotivationalVideos(pages.motivationalVideos);
      renderDashboardBottomNav("worker");
      showWorkerPage("home");

    }
  })();

  try {
    await dashboardPromise;
  } catch (error) {
    dashboardUid = null;
    dashboardPromise = null;
    throw error;
  }
}

$("loginForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (loginInProgress) return;
  loginInProgress = true;
  message("loginMessage", "लॉगिन हो रहा है...");

  try {
    const email = $("email").value.trim();
    const password = $("password").value;
    const result = await signInWithEmailAndPassword(auth, email, password);
    await renderDashboard(result.user);
    message("loginMessage", "");
  } catch (error) {
    message("loginMessage", error.message);
  } finally {
    loginInProgress = false;
  }
});

window.__startupStartedAt = Date.now();

onAuthStateChanged(auth, async user => {
  const startup = $("startupScreen");

  if (!user) {
    const startupStartedAt = window.__startupStartedAt || Date.now();
    const remaining = Math.max(0, 3000 - (Date.now() - startupStartedAt));
    if (remaining) await new Promise(resolve => setTimeout(resolve, remaining));
    dashboardUid = null;
    dashboardPromise = null;
    $("dashboard").classList.add("hidden");
    $("loginPanel").classList.remove("hidden");
    $("registerPanel").classList.remove("hidden");
    $("dashboardContent").replaceChildren();
    document.body.classList.remove("owner-mode", "worker-mode");
    $("dashboard").classList.remove("owner-dashboard", "worker-dashboard");
    if (startup) startup.classList.add("hidden");
    return;
  }

  if (registrationInProgress) return;

  try {
    await renderDashboard(user);
    message("loginMessage", "");
  } catch (error) {
    await signOut(auth);
    message("loginMessage", error.message);
  } finally {
    if (startup) startup.classList.add("hidden");
  }
});

$("registerForm").addEventListener("submit", async event => {
  event.preventDefault();
  registrationInProgress = true;
  message("registerMessage", "अनुरोध भेजा जा रहा है...");

  try {
    const name = $("workerName").value.trim();
    const email = $("workerEmail").value.trim();
    const phone = $("workerPhone").value.trim();
    const password = $("workerPassword").value;

    let user;

    try {
      const result = await createUserWithEmailAndPassword(auth, email, password);
      user = result.user;
    } catch (error) {
      if (error.code !== "auth/email-already-in-use") throw error;
      const result = await signInWithEmailAndPassword(auth, email, password);
      user = result.user;
    }

    const profile = await getDoc(doc(db, "users", user.uid));
    if (profile.exists() && profile.data().status === "active") {
      await signOut(auth);
      throw new Error("यह अकाउंट पहले से सक्रिय है।");
    }

    const pendingQuery = query(
      collection(db, "registrationRequests"),
      where("uid", "==", user.uid),
      where("status", "==", "pending")
    );
    const pending = await getDocs(pendingQuery);

    if (!pending.empty) {
      await signOut(auth);
      throw new Error("आपका आवेदन पहले से Pending है।");
    }

    await addDoc(collection(db, "registrationRequests"), {
      uid: user.uid,
      name,
      email,
      phone,
      status: "pending",
      createdAt: serverTimestamp()
    });

    await signOut(auth);
    message("registerMessage", "आपका आवेदन भेज दिया गया है। Owner की मंजूरी का इंतजार करें।");
    $("registerForm").reset();
    registrationInProgress = false;
  } catch (error) {
    await signOut(auth).catch(() => {});
    registrationInProgress = false;
    message("registerMessage", error.message);
  }
});

$("logoutButton").addEventListener("click", async () => {
  await signOut(auth);
  $("dashboard").classList.add("hidden");
  $("loginPanel").classList.remove("hidden");
  $("registerPanel").classList.remove("hidden");
  $("dashboardContent").replaceChildren();
});
