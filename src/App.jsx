import React, { useEffect, useRef, useState } from "react";
import splashImg from "./assets/splash-logo.jpg";

const OWNER_UID = "SqrLtlNC73S1pMo6m2Mn3HrqvvH2";
const SPLASH_MS = 9000;
const TABS = {
  overview: "Active campaigns: 3 | Today calls: 140 | KYC pending: 12",
  projects: "Demat KYC Drive | SIP Follow-up | Teleconnect Onboarding",
  workers: "Active callers: 8 | Online now: 5 | Avg conversion: 18%",
  payouts: "Pending payouts: ₹14,500 | Settled this week: ₹32,000",
};

export default function App() {
  const [stage, setStage] = useState("splash");
  const [roleTab, setRoleTab] = useState("owner");
  const [uidInput, setUidInput] = useState("");
  const [workerPhone, setWorkerPhone] = useState("");
  const [error, setError] = useState("");
  const [ownerView, setOwnerView] = useState("overview");
  const splashStartedAt = useRef(Date.now());

  useEffect(() => {
    if (stage !== "splash") return;
    const interval = setInterval(() => {
      if (Date.now() - splashStartedAt.current >= SPLASH_MS) {
        clearInterval(interval);
        setStage("login");
      }
    }, 250);
    return () => clearInterval(interval);
  }, [stage]);

  const handleLogin = (e) => {
    e.preventDefault();
    setError("");
    if (roleTab === "owner") {
      if (uidInput.trim() === OWNER_UID) setStage("owner");
      else setError("Owner UID match nahi hua.");
    } else if (workerPhone.trim().length < 10) {
      setError("Valid mobile number daalein.");
    } else {
      setStage("worker");
    }
  };

  if (stage === "splash") {
    return (
      <div style={{ position: "fixed", inset: 0, width: "100vw", height: "100dvh", overflow: "hidden", background: "#0b1220" }}>
        <img src={splashImg} alt="My Tele Calling Service" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
      </div>
    );
  }

  if (stage === "login") {
    return (
      <div style={{ height: "100dvh", display: "grid", placeItems: "center", padding: 16, background: "#f4f6f9", fontFamily: "sans-serif" }}>
        <form onSubmit={handleLogin} style={{ width: "100%", maxWidth: 380, background: "#fff", padding: 20, borderRadius: 10, boxShadow: "0 2px 10px rgba(0,0,0,.08)" }}>
          <h2 style={{ margin: "0 0 12px", fontSize: 18 }}>My Tele Calling Service</h2>
          <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
            {["owner", "worker"].map((r) => (
              <button key={r} type="button" onClick={() => { setRoleTab(r); setError(""); }} style={{ flex: 1, padding: 8, fontWeight: 600, background: roleTab === r ? "#111827" : "#e5e7eb", color: roleTab === r ? "#fff" : "#111827", border: 0, borderRadius: 6 }}>
                {r === "owner" ? "Owner Login" : "Worker Login"}
              </button>
            ))}
          </div>
          <input
            type={roleTab === "owner" ? "text" : "tel"}
            placeholder={roleTab === "owner" ? "Owner UID daalein" : "Mobile number daalein"}
            value={roleTab === "owner" ? uidInput : workerPhone}
            onChange={(e) => (roleTab === "owner" ? setUidInput(e.target.value) : setWorkerPhone(e.target.value))}
            style={{ width: "100%", padding: 10, marginBottom: 10, borderRadius: 6, border: "1px solid #cbd5e1", boxSizing: "border-box" }}
          />
          {error && <p style={{ color: "#dc2626", fontSize: 13, margin: "0 0 10px" }}>{error}</p>}
          <button type="submit" style={{ width: "100%", padding: 10, background: "#2563eb", color: "#fff", border: 0, borderRadius: 6, fontWeight: 600 }}>Login</button>
        </form>
      </div>
    );
  }

  if (stage === "owner") {
    return (
      <div style={{ padding: 20, fontFamily: "sans-serif", maxWidth: 680, margin: "0 auto" }}>
        <h2>Owner Dashboard</h2>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
          {Object.keys(TABS).map((tab) => (
            <button key={tab} onClick={() => setOwnerView(tab)} style={{ padding: "8px 12px", borderRadius: 6, border: 0, background: ownerView === tab ? "#111827" : "#e5e7eb", color: ownerView === tab ? "#fff" : "#111827", fontWeight: 600 }}>
              {tab}
            </button>
          ))}
        </div>
        <div style={{ padding: 14, borderRadius: 8, background: "#f8fafc", border: "1px solid #e2e8f0", marginBottom: 16 }}>
          <strong>{ownerView.toUpperCase()}:</strong> {TABS[ownerView]}
        </div>
        <button onClick={() => setStage("login")} style={{ padding: "8px 14px", borderRadius: 6, border: 0, background: "#dc2626", color: "#fff" }}>Logout</button>
      </div>
    );
  }

  return (
    <div style={{ padding: 20, fontFamily: "sans-serif", maxWidth: 520, margin: "0 auto" }}>
      <h2>Worker Dashboard</h2>
      <p>Logged in: {workerPhone}</p>
      <p>Today assigned leads: Demat KYC (15) | SIP Callback (10)</p>
      <button onClick={() => setStage("login")} style={{ padding: "8px 14px", borderRadius: 6, border: 0, background: "#111827", color: "#fff" }}>Logout</button>
    </div>
  );
}
