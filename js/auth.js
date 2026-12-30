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

async function loadMaintenanceBanner() {
  const banner = document.getElementById("maintenanceTopBanner");
  const textEl = document.getElementById("maintenanceTopText");
  if (!banner) return;

  try {
    await ensureAuth();
    const snap = await getDoc(doc(db, "config", "maintenance"));
    if (!snap.exists()) {
      banner.classList.add("hidden");
      return;
    }
    const data = snap.data();
    if (data.enabled) {
      if (textEl) {
        textEl.textContent =
          data.message || "સિસ્ટમ હાલ મેન્ટેનન્સમાં છે, કૃપા કરીને હાલ લોગિન ન કરવા વિનંતી છે.";
      }
      banner.classList.remove("hidden");
    } else {
      banner.classList.add("hidden");
    }
  } catch (err) {
    console.warn("Maintenance banner check failed:", err);
  }
}

loadMaintenanceBanner();

const msgEl = document.getElementById("authMessage");
function showMsg(text, isError = false, isRegSuccess = false) {
  if (!msgEl) return;
  msgEl.textContent = text;

  if (isRegSuccess) {
    msgEl.className = "alert";
    msgEl.style.setProperty("background-color", "#ef4444", "important");
    msgEl.style.setProperty("color", "#ffffff", "important");
    msgEl.style.setProperty("border", "1px solid #dc2626", "important");
    msgEl.style.setProperty("font-weight", "700", "important");
  } else {
    msgEl.style.removeProperty("background-color");
    msgEl.style.removeProperty("color");
    msgEl.style.removeProperty("border");
    msgEl.style.removeProperty("font-weight");
    msgEl.className = `alert ${isError ? "alert-error" : "alert-info"}`;
  }

  msgEl.classList.remove("hidden");
}

// Center Round + Big Tick Animation for Registration Success
let regSuccessTimer = null;
function showRegistrationSuccessAnimation(options = {}) {
  const {
    title = "રજીસ્ટ્રેશન રિક્વેસ્ટ મોકલાઈ ગઈ છે",
    subtitle = "24 કલાકમાં પાસકી મળશે. મંજૂરી મળ્યા બાદ તમે લોગિન કરી શકશો.",
    autoCloseMs = 3500,
    onDone = null
  } = options;

  const overlay = document.getElementById("regSuccessOverlay");
  const okBtn = document.getElementById("btnRegSuccessOk");
  if (!overlay) {
    showMsg(`${title} ${subtitle}`, false, true);
    if (typeof onDone === "function") onDone();
    return;
  }

  const titleEl = overlay.querySelector(".reg-success-title");
  const subEl = overlay.querySelector(".reg-success-sub");
  if (titleEl) titleEl.textContent = title;
  if (subEl) subEl.textContent = subtitle;

  overlay.classList.remove("hidden", "is-active");
  void overlay.offsetWidth;
  overlay.classList.add("is-active");

  clearTimeout(regSuccessTimer);

  const closeOverlay = () => {
    clearTimeout(regSuccessTimer);
    overlay.classList.remove("is-active");
    overlay.classList.add("hidden");
    if (typeof onDone === "function") onDone();
  };

  if (okBtn) okBtn.onclick = closeOverlay;
  if (autoCloseMs > 0) {
    regSuccessTimer = setTimeout(closeOverlay, autoCloseMs);
  }
}

// 0. Tabs switching (Login / Register / Forgot)
const tabButtons = document.querySelectorAll(".tab-btn[data-tab]");
const formsByTab = {
  login: document.getElementById("loginForm"),
  register: document.getElementById("registerForm"),
  forgot: document.getElementById("forgotForm")
};
const postRegBox = document.getElementById("postRegHighlightBox");
function switchAuthTab(tabName) {
  tabButtons.forEach((btn) => btn.classList.toggle("active", btn.dataset.tab === tabName));
  Object.entries(formsByTab).forEach(([key, form]) => {
    form?.classList.toggle("hidden", key !== tabName);
  });
  postRegBox?.classList.toggle("hidden", tabName !== "register");
  msgEl?.classList.add("hidden");
}

tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => switchAuthTab(btn.dataset.tab));
});

// QR Payment Modal + regFields unlock
const qrModal = document.getElementById("qrPaymentModal");
const regFields = document.getElementById("regFields");
const regTxnId = document.getElementById("regTxnId");
const modalTxnInput = document.getElementById("modalTxnInput");
const regPaymentStatus = document.getElementById("regPaymentStatus");

document.getElementById("btnOpenQrModal")?.addEventListener("click", () => {
  if (modalTxnInput && regTxnId?.value) modalTxnInput.value = regTxnId.value;
  qrModal?.classList.remove("hidden");
});

document.getElementById("btnCloseQrModal")?.addEventListener("click", () => {
  qrModal?.classList.add("hidden");
});

document.getElementById("btnConfirmTxnToForm")?.addEventListener("click", () => {
  const txn = (modalTxnInput?.value || "").trim();
  if (!txn) {
    showMsg("કૃપા કરીને Transaction ID / UTR દાખલ કરો.", true);
    return;
  }
  if (regTxnId) regTxnId.value = txn;
  if (regFields) regFields.disabled = false;
  if (regPaymentStatus) regPaymentStatus.textContent = `Transaction ID નોંધાયો: ${txn}`;
  qrModal?.classList.add("hidden");
  msgEl?.classList.add("hidden");
});

// District -> Taluka helper
const distSel = document.getElementById("regDistrict");
const talSel = document.getElementById("regTaluka");
const locData = window.GUJARAT_LOCATIONS || window.LOCATIONS || null;

if (distSel && locData && distSel.options.length <= 1) {
  Object.keys(locData).forEach((dist) => {
    const opt = document.createElement("option");
    opt.value = dist;
    opt.textContent = dist;
    distSel.appendChild(opt);
  });
}

distSel?.addEventListener("change", () => {
  if (!talSel || !locData) return;
  const list = locData[distSel.value] || [];
  talSel.innerHTML = '<option value="">તાલુકો પસંદ કરો</option>' +
    list.map((t) => `<option value="${t}">${t}</option>`).join("");
  talSel.disabled = list.length === 0;
});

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
    window.location.href = "dashboard.html";
  } catch (err) {
    console.error("Login error:", err);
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

  if (!transactionId) {
    return showMsg("પહેલા QR કોડ પરથી Transaction ID દાખલ કરો.", true);
  }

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

    msgEl?.classList.add("hidden");
    e.target.reset();
    if (regFields) regFields.disabled = true;
    if (regPaymentStatus) regPaymentStatus.textContent = "પહેલા ₹800 પેમેન્ટ અને Transaction ID દાખલ કરો.";

    showRegistrationSuccessAnimation({
      title: "રજીસ્ટ્રેશન રિક્વેસ્ટ મોકલાઈ ગઈ છે",
      subtitle: "24 કલાકમાં પાસકી મળશે.",
      autoCloseMs: 3500,
      onDone: () => switchAuthTab("login")
    });
  } catch (err) {
    console.error("Register error:", err);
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
    const pSnap = await getDoc(doc(db, "panchayats", lgdCode));
    if (!pSnap.exists()) {
      return showMsg("આ LGD કોડ માટે કોઈ રજીસ્ટર્ડ ગ્રામ પંચાયત મળેલ નથી.", true);
    }
    const pData = pSnap.data();
    if (pData.status !== "active") {
      return showMsg("માત્ર એપ્રોવ્ડ (Active) ગ્રામ પંચાયત જ ફોરગેટ પાસકી રિક્વેસ્ટ મોકલી શકે છે.", true);
    }

    await addDoc(collection(db, "requests"), {
      lgdCode,
      email,
      status: "pending",
      createdAt: serverTimestamp()
    });
    showMsg("નવી પાસકી માટે રિક્વેસ્ટ મોકલાઈ ગઈ છે.");
    e.target.reset();
  } catch (err) {
    console.error("Forgot error:", err);
    showMsg("રિક્વેસ્ટ મોકલવામાં ભૂલ આવી: " + (err.message || "permission-denied"), true);
  }
});
