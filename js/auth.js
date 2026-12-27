import { auth, db } from "./firebase-config.js";
import { signInAnonymously } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  doc, getDoc, setDoc, addDoc, collection, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function ensureAuth() {
  if (!auth.currentUser) {
    await signInAnonymously(auth);
  }
  return auth.currentUser;
}

const msgEl = document.getElementById("authMessage");
function showMsg(text, isError = false) {
  msgEl.textContent = text;
  msgEl.className = `alert ${isError ? "alert-error" : "alert-info"}`;
  msgEl.classList.remove("hidden");
}

// 1. Login
document.getElementById("loginForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const lgdCode = document.getElementById("loginLgd").value.trim();
  const passkey = document.getElementById("loginPasskey").value.trim();

  try {
    await ensureAuth();
    const snap = await getDoc(doc(db, "panchayats", lgdCode));
    if (!snap.exists()) return showMsg("આ LGD કોડ માટે રજીસ્ટ્રેશન મળેલ નથી.", true);

    const data = snap.data();
    if (data.status !== "active") {
      return showMsg(`તમારું એકાઉન્ટ હજુ ${data.status || "pending"} સ્થિતિમાં છે.`, true);
    }

    const inputHash = await sha256(passkey);
    const valid = data.passkeyHash ? inputHash === data.passkeyHash : passkey === data.currentPasskey;
    if (!valid) return showMsg("પાસકી ખોટી છે.", true);

    sessionStorage.setItem("tharav_session", JSON.stringify({
      lgdCode,
      name: data.name || "",
      taluka: data.taluka || "",
      district: data.district || "",
      email: data.email || ""
    }));
    window.location.href = "dashboard.html"; // તમારું મુખ્ય પેજ
  } catch (err) {
    showMsg("લોગિન દરમિયાન ભૂલ આવી: " + (err.message || "permission-denied"), true);
  }
});

// 2. Register
document.getElementById("registerForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const lgdCode = document.getElementById("regLgd").value.trim();
  const name = document.getElementById("regPanchayat").value.trim();
  const district = document.getElementById("regDistrict").value;
  const taluka = document.getElementById("regTaluka").value;
  const email = document.getElementById("regEmail").value.trim();
  const transactionId = document.getElementById("regTxnId").value.trim();

  try {
    const user = await ensureAuth();
    const ref = doc(db, "panchayats", lgdCode);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      return showMsg("આ LGD કોડ પહેલાથી રજીસ્ટર્ડ છે.", true);
    }

    await setDoc(ref, {
      lgdCode,
      name,
      district,
      taluka,
      email,
      transactionId,
      paymentAmount: 800,
      status: "pending",
      authUid: user.uid,
      paymentSubmittedAt: serverTimestamp(),
      createdAt: serverTimestamp()
    });
    showMsg("રજીસ્ટ્રેશન રિક્વેસ્ટ સફળતાપૂર્વક મોકલાઈ ગઈ છે. 24 કલાકમાં પાસકી મળશે.");
  } catch (err) {
    showMsg("રજીસ્ટ્રેશનમાં ભૂલ આવી: " + (err.message || "permission-denied"), true);
  }
});

// 3. Forgot Passkey
document.getElementById("forgotForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const lgdCode = document.getElementById("forgotLgd").value.trim();
  const email = document.getElementById("forgotEmail").value.trim();

  try {
    await ensureAuth();
    await addDoc(collection(db, "requests"), {
      lgdCode,
      email,
      status: "pending",
      createdAt: serverTimestamp()
    });
    showMsg("નવી પાસકી માટે રિક્વેસ્ટ મોકલાઈ ગઈ છે.");
  } catch (err) {
    showMsg("રિક્વેસ્ટ મોકલવામાં ભૂલ આવી: " + (err.message || "permission-denied"), true);
  }
});
