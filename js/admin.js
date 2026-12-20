import { db } from "./firebase-config.js";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

let adminHashCache = "";
let pendingAction = null; // { type, lgdCode, reqId, panchayat }
let lastGeneratedMailText = "";

const loginView = document.getElementById("adminLoginView");
const dashView = document.getElementById("adminDashboardView");
const authMsg = document.getElementById("adminAuthMsg");
const toastEl = document.getElementById("adminToast");

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function generatePasskey(length = 8) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789@#$";
  let out = "";
  const arr = new Uint32Array(length);
  crypto.getRandomValues(arr);
  for (let i = 0; i < length; i++) out += chars[arr[i] % chars.length];
  return out;
}

function showToast(msg, type = "info") {
  toastEl.textContent = msg;
  toastEl.className = `alert alert-${type === "error" ? "error" : "info"}`;
  toastEl.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.add("hidden"), 4500);
}

// Admin Login against Firestore config/admin (hashed)
document.getElementById("adminLoginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = document.getElementById("adminCodeInput").value.trim();
  const cfgSnap = await getDoc(doc(db, "config", "admin"));
  if (!cfgSnap.exists() || !cfgSnap.data().passcodeHash) {
    authMsg.textContent = "Firestore માં config/admin.passcodeHash સેટ કરેલ નથી.";
    authMsg.classList.remove("hidden");
    return;
  }
  const inputHash = await sha256(code);
  if (inputHash !== cfgSnap.data().passcodeHash) {
    authMsg.textContent = "એડમિન કોડ ખોટો છે.";
    authMsg.classList.remove("hidden");
    return;
  }

  adminHashCache = inputHash;
  sessionStorage.setItem("tharav_admin_auth", inputHash);
  loginView.classList.add("hidden");
  dashView.classList.remove("hidden");
  await loadAdminData();
});

if (sessionStorage.getItem("tharav_admin_auth")) {
  adminHashCache = sessionStorage.getItem("tharav_admin_auth");
  loginView.classList.add("hidden");
  dashView.classList.remove("hidden");
  loadAdminData();
}

document.getElementById("btnAdminLogout").addEventListener("click", () => {
  sessionStorage.removeItem("tharav_admin_auth");
  adminHashCache = "";
  dashView.classList.add("hidden");
  loginView.classList.remove("hidden");
});

document.getElementById("btnRefreshAdmin").addEventListener("click", loadAdminData);

async function loadAdminData() {
  const [pSnap, rSnap] = await Promise.all([
    getDocs(collection(db, "panchayats")),
    getDocs(collection(db, "requests"))
  ]);

  const panchayats = pSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const requests = rSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

  // Render requests
  const reqTbody = document.getElementById("requestsTbody");
  reqTbody.innerHTML = requests.length
    ? requests
        .map(
          (r) => `
        <tr>
          <td><strong>${esc(r.lgdCode)}</strong></td>
          <td>${esc(r.email)}</td>
          <td><span class="pill pill-pending">${esc(r.status || "pending")}</span></td>
          <td>
            <button type="button" class="btn-warning" data-req-passkey="${esc(r.lgdCode)}" data-req-id="${esc(r.id)}">
              નવી પાસકી જનરેટ કરો
            </button>
          </td>
        </tr>`
        )
        .join("")
    : `<tr><td colspan="4" style="text-align:center;color:#6b7280;">કોઈ પેન્ડિંગ રિક્વેસ્ટ નથી.</td></tr>`;

  // Render panchayats
  const pTbody = document.getElementById("panchayatsTbody");
  pTbody.innerHTML = panchayats.length
    ? panchayats
        .map((p) => {
          const pillClass =
            p.status === "active"
              ? "pill-active"
              : p.status === "disabled"
              ? "pill-disabled"
              : "pill-pending";
          return `
            <tr>
              <td><strong>${esc(p.lgdCode)}</strong></td>
              <td>${esc(p.name)}</td>
              <td>તા. ${esc(p.taluka)}, જિ. ${esc(p.district)}</td>
              <td>${esc(p.email)}</td>
              <td><span class="pill ${pillClass}">${esc(p.status)}</span></td>
              <td>
                <div class="action-row">
                  ${p.status === "pending" ? `<button type="button" class="btn-success" data-act="approve" data-lgd="${esc(p.lgdCode)}">Approve & Passkey</button>` : ""}
                  <button type="button" class="btn-primary" data-act="passkey" data-lgd="${esc(p.lgdCode)}">Passkey Reset</button>
                  <button type="button" class="btn-warning" data-act="toggle" data-lgd="${esc(p.lgdCode)}">${p.status === "disabled" ? "ચાલુ કરો" : "બંધ કરો"}</button>
                  <button type="button" class="btn-secondary" data-act="email" data-lgd="${esc(p.lgdCode)}">Email Update</button>
                  <button type="button" class="btn-danger" data-act="delete" data-lgd="${esc(p.lgdCode)}">Delete</button>
                </div>
              </td>
            </tr>`;
        })
        .join("")
    : `<tr><td colspan="6" style="text-align:center;color:#6b7280;">કોઈ ગ્રામ પંચાયત નોંધાયેલ નથી.</td></tr>`;

  bindAdminButtons(panchayats);
}

function bindAdminButtons(panchayats) {
  const byLgd = Object.fromEntries(panchayats.map((p) => [p.lgdCode, p]));

  document.querySelectorAll("[data-act]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const type = btn.dataset.act;
      const p = byLgd[btn.dataset.lgd];
      if (!p) return;
      openActionModal({ type, lgdCode: p.lgdCode, panchayat: p });
    });
  });

  document.querySelectorAll("[data-req-passkey]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const lgdCode = btn.dataset.reqPasskey;
      const reqId = btn.dataset.reqId;
      const p = byLgd[lgdCode] || { lgdCode, name: lgdCode, email: "" };
      openActionModal({ type: "passkey", lgdCode, reqId, panchayat: p });
    });
  });
}

function openActionModal(action) {
  pendingAction = action;
  const modal = document.getElementById("adminActionModal");
  const title = document.getElementById("actionModalTitle");
  const desc = document.getElementById("actionModalDesc");
  const emailGroup = document.getElementById("emailInputGroup");
  const emailInput = document.getElementById("modalEmailInput");
  const resBox = document.getElementById("passkeyResultBox");
  const mailtoBtn = document.getElementById("btnMailtoLink");
  const copyBtn = document.getElementById("btnCopyMailText");
  const confirmBtn = document.getElementById("btnConfirmAction");

  document.getElementById("verifyAdminCode").value = "";
  resBox.classList.add("hidden");
  mailtoBtn.classList.add("hidden");
  copyBtn.classList.add("hidden");
  confirmBtn.classList.remove("hidden");
  emailGroup.classList.add("hidden");

  const { type, panchayat } = action;
  if (type === "approve") {
    title.textContent = "રજીસ્ટ્રેશન એપ્રોવ અને પાસકી બનાવો";
    desc.textContent = `${panchayat.name} (LGD: ${panchayat.lgdCode}) ને એપ્રોવ કરીને નવી પાસકી જનરેટ કરવી છે?`;
  } else if (type === "passkey") {
    title.textContent = "નવી પાસકી જનરેટ કરો";
    desc.textContent = `${panchayat.name} (LGD: ${panchayat.lgdCode}) માટે નવી પાસકી બનાવવી છે?`;
  } else if (type === "toggle") {
    const nextState = panchayat.status === "disabled" ? "ચાલુ (Active)" : "બંધ (Disabled)";
    title.textContent = "એક્સેસ સ્થિતિ બદલો";
    desc.textContent = `${panchayat.name} નો એક્સેસ ${nextState} કરવો છે?`;
  } else if (type === "email") {
    title.textContent = "ઈમેલ આઈડી અપડેટ કરો";
    desc.textContent = `${panchayat.name} (LGD: ${panchayat.lgdCode}) નું નવું ઈમેલ આઈડી દાખલ કરો.`;
    emailGroup.classList.remove("hidden");
    emailInput.value = panchayat.email || "";
  } else if (type === "delete") {
    title.textContent = "ગ્રામ પંચાયત ડિલીટ કરો";
    desc.textContent = `ચેતવણી: ${panchayat.name} (LGD: ${panchayat.lgdCode}) નો રેકોર્ડ કાયમ માટે ડિલીટ થશે.`;
  }

  modal.classList.remove("hidden");
}

document.getElementById("btnCancelAction").addEventListener("click", () => {
  document.getElementById("adminActionModal").classList.add("hidden");
  pendingAction = null;
});

document.getElementById("btnConfirmAction").addEventListener("click", async () => {
  if (!pendingAction) return;
  const codeVal = document.getElementById("verifyAdminCode").value.trim();
  const inputHash = await sha256(codeVal);
  if (inputHash !== adminHashCache) {
    return showToast("કન્ફર્મેશન માટે એડમિન કોડ ખોટો છે.", "error");
  }

  const { type, lgdCode, reqId, panchayat } = pendingAction;
  const pRef = doc(db, "panchayats", lgdCode);

  if (type === "approve" || type === "passkey") {
    const rawPasskey = generatePasskey(8);
    const passkeyHash = await sha256(rawPasskey);
    await setDoc(
      pRef,
      { status: "active", passkeyHash, passkeyUpdatedAt: serverTimestamp() },
      { merge: true }
    );
    if (reqId) {
      await deleteDoc(doc(db, "requests", reqId));
    }

    const subject = encodeURIComponent(`ઠરાવ બુક — ${panchayat.name} ગ્રામ પંચાયત પાસકી`);
    const bodyText =
      `નમસ્તે,\n\n${panchayat.name} ગ્રામ પંચાયત (LGD Code: ${lgdCode}) માટે 'ઠરાવ બુક' ની પાસકી તૈયાર છે:\n\n` +
      `LGD કોડ: ${lgdCode}\nપાસકી (Passkey): ${rawPasskey}\n\nકૃપા કરીને આ પાસકી સુરક્ષિત રાખશો.`;
    lastGeneratedMailText = bodyText;

    const mailtoLink = document.getElementById("btnMailtoLink");
    mailtoLink.href = `mailto:${encodeURIComponent(panchayat.email || "")}?subject=${subject}&body=${encodeURIComponent(bodyText)}`;
    mailtoLink.classList.remove("hidden");

    const copyBtn = document.getElementById("btnCopyMailText");
    copyBtn.classList.remove("hidden");

    const resBox = document.getElementById("passkeyResultBox");
    resBox.innerHTML = `<strong>નવી પાસકી:</strong> <code>${esc(rawPasskey)}</code><br/><small>હવે નીચેના 'ઈમેલ એપમાં ખોલો (mailto)' બટનથી સીધો ઈમેલ મોકલી શકો છો.</small>`;
    resBox.classList.remove("hidden");
    document.getElementById("btnConfirmAction").classList.add("hidden");
    showToast("પાસકી જનરેટ થઈ ગઈ છે.");
    await loadAdminData();
    return;
  }

  if (type === "toggle") {
    const nextStatus = panchayat.status === "disabled" ? "active" : "disabled";
    await setDoc(pRef, { status: nextStatus }, { merge: true });
    showToast(`એક્સેસ ${nextStatus} કરવામાં આવ્યું.`);
  } else if (type === "email") {
    const newEmail = document.getElementById("modalEmailInput").value.trim();
    if (!newEmail) return showToast("કૃપા કરીને માન્ય ઈમેલ આઈડી લખો.", "error");
    await setDoc(pRef, { email: newEmail }, { merge: true });
    showToast("ઈમેલ અપડેટ થઈ ગયું.");
  } else if (type === "delete") {
    await deleteDoc(pRef);
    showToast("ગ્રામ પંચાયત ડિલીટ થઈ ગઈ.");
  }

  document.getElementById("adminActionModal").classList.add("hidden");
  pendingAction = null;
  await loadAdminData();
});

document.getElementById("btnCopyMailText").addEventListener("click", async () => {
  await navigator.clipboard.writeText(lastGeneratedMailText);
  showToast("ઈમેલ મેસેજ કોપી થઈ ગયો.");
});

function esc(s = "") {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
