// js/admin.js (Firebase Auth + Admin check + Row-level mailto + Filter counts + Txn ID & Date/Time + Passkey)
import { auth, db } from "./firebase-config.js";
import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection, doc, getDoc, getDocs, setDoc, deleteDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

let pendingAction = null;
let activePanchayatTab = "pending"; // "pending" | "active" | "all"
let allPanchayats = [];
let allRequests = [];
let currentAdminUser = null;
let isAdminVerified = false;

const loginView = document.getElementById("adminLoginView");
const dashView = document.getElementById("adminDashboardView");
const authMsg = document.getElementById("adminAuthMsg");
const toastEl = document.getElementById("adminToast");

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function generatePasskey(length = 8) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const arr = new Uint32Array(length);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join("");
}

function formatTxnDateTime(ts) {
  if (!ts) return "—";
  const d = typeof ts.toDate === "function" ? ts.toDate() : new Date(ts);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

const THARAV_APP_URL = "https://tcmguidegujarat.blogspot.com/2026/12/tharav-book.html";

function buildEmailDraft(p) {
  const passText = p.currentPasskey || "(હજુ જનરેટ થઈ નથી)";
  const txnText = p.transactionId || "—";
  const subject = `ઠરાવ બુક (TCM Guide) — ${p.name || ""} ગ્રામ પંચાયત લોગિન ક્રેડેન્શિયલ્સ`;
  const body = [
    "નમસ્કાર,",
    "",
    "ઠરાવ બુક (TCM Guide) માં તમારું હાર્દિક સ્વાગત છે. તમારું ટ્રાન્ઝેક્શન વેરીફાય કરવામાં આવેલ છે અને તમારા લોગિન ક્રેડેન્શિયલ્સ આ મુજબ છે:",
    "",
    `• જિલ્લો: ${p.district || "—"}`,
    `• તાલુકો: ${p.taluka || "—"}`,
    `• ગ્રામ પંચાયત: ${p.name || "—"}`,
    `• LGD કોડ: ${p.lgdCode || "—"}`,
    `• ટ્રાન્ઝેક્શન ID: ${txnText}`,
    `• પાસકી (Passkey): ${passText}`,
    "",
    "મહત્વની સૂચનાઓ:",
    "1. આ પાસકી અત્યંત ગોપનીય અને સુરક્ષિત રાખશો; કોઈપણ વ્યક્તિ સાથે શેર કરવી નહીં.",
    "2. જો તમે પાસકી ભૂલી જાવ, તો લોગિન પેજ પર 'ફોરગેટ પાસકી' વિકલ્પમાં જઈને નવી પાસકી માટે રિક્વેસ્ટ મોકલી શકો છો.",
    "3. તમારા ડિવાઈસ પર લોગિન કર્યા બાદ નિયમિત ઠરાવ અને PDF/પ્રિન્ટ નકલ સાચવતા રહેશો.",
    "",
    "ઠરાવ બુક એપ્લિકેશન લિંક:",
    THARAV_APP_URL,
    "",
    "આભાર,",
    "TCM Guide Gujarat"
  ].join("\n");

  return {
    to: p.email || "",
    subject,
    body,
    fullText: `To: ${p.email || ""}\nSubject: ${subject}\n\n${body}`
  };
}

function openEmailModal(p) {
  const draft = buildEmailDraft(p);
  document.getElementById("emailToInput").value = draft.to;
  document.getElementById("emailSubjectInput").value = draft.subject;
  document.getElementById("emailBodyTextarea").value = draft.body;
  document.getElementById("emailComposerModal")?.classList.remove("hidden");
}

async function copyTextWithToast(text, successMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg);
  } catch {
    showToast("કોપી કરવામાં સમસ્યા આવી; બોક્સમાંથી મેન્યુઅલી કોપી કરો.", "error");
  }
}

document.getElementById("btnCloseEmailModal")?.addEventListener("click", () => {
  document.getElementById("emailComposerModal")?.classList.add("hidden");
});

document.getElementById("emailComposerModal")?.addEventListener("click", (e) => {
  if (e.target.id === "emailComposerModal") {
    e.currentTarget.classList.add("hidden");
  }
});

document.getElementById("btnCopyEmailAddr")?.addEventListener("click", () => {
  const addr = document.getElementById("emailToInput")?.value || "";
  copyTextWithToast(addr, "ઈમેલ આઈડી કોપી થઈ ગઈ.");
});

document.getElementById("btnCopyBodyOnly")?.addEventListener("click", () => {
  const body = document.getElementById("emailBodyTextarea")?.value || "";
  copyTextWithToast(body, "ઈમેલ મેસેજ કોપી થઈ ગયો.");
});

document.getElementById("btnCopyFullEmail")?.addEventListener("click", () => {
  const to = document.getElementById("emailToInput")?.value || "";
  const subject = document.getElementById("emailSubjectInput")?.value || "";
  const body = document.getElementById("emailBodyTextarea")?.value || "";
  const full = `To: ${to}\nSubject: ${subject}\n\n${body}`;
  copyTextWithToast(full, "ઈમેલ આઈડી સાથે આખો ઈમેલ કોપી થઈ ગયો.");
});



function showToast(msg, type = "info") {
  toastEl.textContent = msg;
  toastEl.className = `alert alert-${type === "error" ? "error" : "info"}`;
  toastEl.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.add("hidden"), 4500);
}

async function checkIsAdmin(user) {
  if (!user) return false;
  const [adminSnap, token] = await Promise.all([
    getDoc(doc(db, "admins", user.uid)),
    user.getIdTokenResult()
  ]);
  return Boolean(token.claims.admin === true || (adminSnap.exists() && adminSnap.data().active !== false));
}

function showAuthError(msg) {
  authMsg.textContent = msg;
  authMsg.classList.remove("hidden");
}

// Admin login (Firebase Authentication)
document.getElementById("adminLoginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  authMsg.classList.add("hidden");

  const emailEl = document.getElementById("adminEmailInput");
  const email = (emailEl ? emailEl.value : "").trim();
  const password = document.getElementById("adminCodeInput").value;

  if (!email) {
    return showAuthError("કૃપા કરીને એડમિન ઈમેલ આઈડી નાખો.");
  }

  try {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    const allowed = await checkIsAdmin(cred.user);
    if (!allowed) {
      await signOut(auth);
      return showAuthError("આ એકાઉન્ટને એડમિન પરવાનગી નથી (admins/{uid} ચકાસો).");
    }
    currentAdminUser = cred.user;
    isAdminVerified = true;
    loginView.classList.add("hidden");
    dashView.classList.remove("hidden");
    await loadAdminData();
  } catch (err) {
    showAuthError("એડમિન લોગિન નિષ્ફળ: " + (err.message || "ખોટી વિગત"));
  }
});

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    currentAdminUser = null;
    isAdminVerified = false;
    dashView.classList.add("hidden");
    loginView.classList.remove("hidden");
    return;
  }
  try {
    const allowed = await checkIsAdmin(user);
    if (!allowed) {
      await signOut(auth);
      return showAuthError("આ એકાઉન્ટને એડમિન પરવાનગી નથી.");
    }
    currentAdminUser = user;
    isAdminVerified = true;
    authMsg.classList.add("hidden");
    loginView.classList.add("hidden");
    dashView.classList.remove("hidden");
    await loadAdminData();
  } catch (err) {
    showToast("એડમિન ચકાસણીમાં ભૂલ: " + (err.message || ""), "error");
  }
});

document.getElementById("btnAdminLogout").addEventListener("click", async () => {
  await signOut(auth);
  pendingAction = null;
  dashView.classList.add("hidden");
  loginView.classList.remove("hidden");
});

document.getElementById("btnRefreshAdmin").addEventListener("click", loadAdminData);

// Filter dropdowns
const fDistrict = document.getElementById("admFilterDistrict");
const fTaluka = document.getElementById("admFilterTaluka");
const fStatus = document.getElementById("admFilterStatus");


document.querySelectorAll("[data-p-tab]").forEach((btn) => {
  btn.addEventListener("click", () => {
    activePanchayatTab = btn.dataset.pTab;
    document.querySelectorAll("[data-p-tab]").forEach((b) => {
      b.classList.toggle("active", b.dataset.pTab === activePanchayatTab);
    });
    renderFilteredTables();
  });
});



function populateAdminDistricts() {
  const dists = Array.from(
    new Set([...Object.keys(window.LOCATION_DATA || {}), ...allPanchayats.map((p) => p.district).filter(Boolean)])
  ).sort((a, b) => a.localeCompare(b, "gu"));
  fDistrict.innerHTML = '<option value="">બધા જિલ્લા</option>' + dists.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join("");
}

fDistrict.addEventListener("change", () => {
  const d = fDistrict.value;
  fTaluka.innerHTML = '<option value="">બધા તાલુકા</option>';
  if (!d) {
    fTaluka.disabled = true;
    return renderFilteredTables();
  }
  const talukas = Array.from(
    new Set([
      ...Object.keys((window.LOCATION_DATA && window.LOCATION_DATA[d]) || {}),
      ...allPanchayats.filter((p) => p.district === d).map((p) => p.taluka).filter(Boolean)
    ])
  ).sort((a, b) => a.localeCompare(b, "gu"));
  fTaluka.innerHTML += talukas.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join("");
  fTaluka.disabled = false;
  renderFilteredTables();
});

fTaluka.addEventListener("change", renderFilteredTables);
fStatus.addEventListener("change", renderFilteredTables);
document.getElementById("btnResetAdmFilters").addEventListener("click", () => {
  fDistrict.value = "";
  fTaluka.innerHTML = '<option value="">બધા તાલુકા</option>';
  fTaluka.disabled = true;
  fStatus.value = "";
  renderFilteredTables();
});

async function loadAdminData() {
  if (!currentAdminUser || !isAdminVerified) return;
  try {
    const [pSnap, rSnap] = await Promise.all([
      getDocs(collection(db, "panchayats")),
      getDocs(collection(db, "requests"))
    ]);
    allPanchayats = pSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    allRequests = rSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    populateAdminDistricts();
    await loadMaintenanceConfig();
    renderFilteredTables();
  } catch (err) {
    showToast("ડેટા લોડ કરવામાં ભૂલ: " + (err.message || "permission-denied"), "error");
  }
}

function renderFilteredTables() {
  const dVal = fDistrict.value;
  const tVal = fTaluka.value;
  const sVal = fStatus.value;

  const districtVillagesCount = dVal
    ? Object.values((window.LOCATION_DATA && window.LOCATION_DATA[dVal]) || {}).reduce((s, arr) => s + arr.length, 0)
    : 0;

  // Location & status dropdown filter (before tab split)
  const scopedP = allPanchayats.filter((p) => {
    if (dVal && p.district !== dVal) return false;
    if (tVal && p.taluka !== tVal) return false;
    if (sVal && p.status !== sVal) return false;
    return true;
  });

  const pendingCount = scopedP.filter((p) => p.status === "pending").length;
  const approvedCount = scopedP.filter((p) => p.status === "active").length;

  const tabAllEl = document.getElementById("tabAllP");
  const tabPendEl = document.getElementById("tabPendingP");
  const tabApprEl = document.getElementById("tabApprovedP");
  if (tabAllEl) tabAllEl.textContent = `બધી (${scopedP.length})`;
  if (tabPendEl) tabPendEl.textContent = `પેન્ડિંગ રિક્વેસ્ટ (${pendingCount})`;
  if (tabApprEl) tabApprEl.textContent = `એપ્રોવ્ડ (${approvedCount})`;

  const filteredP = scopedP.filter((p) => {
    if (activePanchayatTab === "pending") return p.status === "pending";
    if (activePanchayatTab === "active") return p.status === "active";
    return true;
  });

  // માત્ર Approved (active) પંચાયતોની જ ફોરગેટ પાસકી રિક્વેસ્ટ્સ સ્વીકારવી/દર્શાવવી
  const activeLgds = new Set(
    allPanchayats.filter((p) => p.status === "active").map((p) => p.lgdCode)
  );
  const scopedLgds = new Set(scopedP.map((p) => p.lgdCode));

  let unapprovedReqCount = 0;
  const filteredReq = allRequests.filter((r) => {
    if (!activeLgds.has(r.lgdCode)) {
      unapprovedReqCount += 1;
      return false;
    }
    if (!dVal && !tVal) return true;
    return scopedLgds.has(r.lgdCode);
  });

  const reqNoteEl = document.getElementById("reqSkippedNote");
  if (reqNoteEl) {
    reqNoteEl.textContent = unapprovedReqCount > 0
      ? `(${unapprovedReqCount} બિન-એપ્રોવ્ડ રિક્વેસ્ટ છુપાવેલ છે)`
      : "";
  }

  const pendingInScope = scopedP.filter((p) => p.status === "pending").length;
  document.getElementById("adminStatsBar").innerHTML = `
    <span><strong>દર્શાવેલ પંચાયતો (${activePanchayatTab}):</strong> ${filteredP.length}</span>
    <span><strong>પેન્ડિંગ:</strong> ${pendingInScope}</span>
    <span><strong>એપ્રોવ્ડ:</strong> ${approvedCount}</span>
    <span><strong>ફોરગેટ રિક્વેસ્ટ્સ:</strong> ${filteredReq.length}</span>
    ${dVal ? `<span><strong>${esc(dVal)} જિલ્લામાં ગામો (Locations list):</strong> ${districtVillagesCount}</span>` : ""}
    ${tVal ? `<span><strong>${esc(tVal)} તાલુકામાં પંચાયતો:</strong> ${scopedP.length}</span>` : ""}
  `;

  document.getElementById("requestsTbody").innerHTML = filteredReq.length
    ? filteredReq.map((r) => `
        <tr>
          <td><strong>${esc(r.lgdCode)}</strong></td>
          <td>${esc(r.email)}</td>
          <td><span class="pill pill-active">Approved GP</span></td>
          <td>
            <div class="action-row">
              <button type="button" class="btn-warning" data-req-passkey="${esc(r.lgdCode)}" data-req-id="${esc(r.id)}">નવી પાસકી જનરેટ કરો</button>
              <button type="button" class="btn-danger" data-req-delete="${esc(r.id)}" data-req-lgd="${esc(r.lgdCode)}">Delete</button>
            </div>
          </td>
        </tr>`).join("")
    : `<tr><td colspan="4" style="text-align:center;color:#6b7280;">કોઈ એપ્રોવ્ડ GP ની ફોરગેટ રિક્વેસ્ટ નથી.</td></tr>`;

  document.getElementById("panchayatsTbody").innerHTML = filteredP.length
    ? filteredP.map((p) => {
        const pillClass = p.status === "active" ? "pill-active" : p.status === "disabled" ? "pill-disabled" : "pill-pending";
        const txnLabel = p.transactionId
          ? `<code>${esc(p.transactionId)}</code>${p.paymentAmount ? `<br/><small style="color:#6b7280;">₹${esc(p.paymentAmount)}</small>` : ""}`
          : "—";
        const dtLabel = esc(formatTxnDateTime(p.paymentSubmittedAt || p.createdAt));
        return `
          <tr>
            <td><strong>${esc(p.lgdCode)}</strong></td>
            <td>${esc(p.name)}</td>
            <td>તા. ${esc(p.taluka)}, જિ. ${esc(p.district)}</td>
            <td>${esc(p.email)}</td>
            <td>${txnLabel}</td>
            <td style="white-space:nowrap;">${dtLabel}</td>
            <td><code>${esc(p.currentPasskey || "—")}</code></td>
            <td><span class="pill ${pillClass}">${esc(p.status)}</span></td>
            <td>
              <div class="action-row">
                ${p.status === "pending" ? `<button type="button" class="btn-success" data-act="approve" data-lgd="${esc(p.lgdCode)}">Approve</button>` : ""}
                <button type="button" class="btn-primary" data-act="passkey" data-lgd="${esc(p.lgdCode)}">Passkey</button>
                <button type="button" class="btn-success" data-email-lgd="${esc(p.lgdCode)}" title="ઈમેલ પોપઅપ ખોલો">Email</button>
                <button type="button" class="btn-secondary" data-copy-lgd="${esc(p.lgdCode)}">Copy Mail</button>
                <button type="button" class="btn-warning" data-act="toggle" data-lgd="${esc(p.lgdCode)}">${p.status === "disabled" ? "ચાલુ" : "બંધ"}</button>
                <button type="button" class="btn-secondary" data-act="email" data-lgd="${esc(p.lgdCode)}">Email Edit</button>
                <button type="button" class="btn-danger" data-act="delete" data-lgd="${esc(p.lgdCode)}">Delete</button>
              </div>
            </td>
          </tr>`;
      }).join("")
    : `<tr><td colspan="9" style="text-align:center;color:#6b7280;">આ ટેબમાં કોઈ ગ્રામ પંચાયત નથી.</td></tr>`;

  bindRowEvents();
}

function bindRowEvents() {
  const byLgd = Object.fromEntries(allPanchayats.map((p) => [p.lgdCode, p]));

  document.querySelectorAll("[data-act]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const p = byLgd[btn.dataset.lgd];
      if (p) openActionModal({ type: btn.dataset.act, lgdCode: p.lgdCode, panchayat: p });
    });
  });

  document.querySelectorAll("[data-req-passkey]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const lgdCode = btn.dataset.reqPasskey;
      const p = byLgd[lgdCode] || { lgdCode, name: lgdCode, email: "", currentPasskey: "" };
      openActionModal({ type: "passkey", lgdCode, reqId: btn.dataset.reqId, panchayat: p });
    });
  });

  document.querySelectorAll("[data-copy-lgd]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const p = byLgd[btn.dataset.copyLgd];
      if (!p) return;
      const text = `LGD: ${p.lgdCode}\nPanchayat: ${p.name}\nTxn ID: ${p.transactionId || "—"}\nPasskey: ${p.currentPasskey || "—"}`;
      await navigator.clipboard.writeText(text);
      showToast(`${p.name} ની ઈમેલ/પાસકી વિગત કોપી થઈ.`);
    });
  });

 document.querySelectorAll("[data-email-lgd]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const p = byLgd[btn.dataset.emailLgd];
      if (!p) return;
      openEmailModal(p);
    });
  });

document.querySelectorAll("[data-req-delete]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const reqId = btn.dataset.reqDelete;
      const lgdCode = btn.dataset.reqLgd || "";
      const p = byLgd[lgdCode] || { lgdCode, name: lgdCode, email: "", currentPasskey: "" };
      openActionModal({ type: "deleteRequest", lgdCode, reqId, panchayat: p });
    });
  });  


  
}


function openActionModal(action) {
  pendingAction = action;
  document.getElementById("verifyAdminCode").value = "";
  document.getElementById("passkeyResultBox").classList.add("hidden");
  document.getElementById("emailInputGroup").classList.toggle("hidden", action.type !== "email");
  if (action.type === "email") document.getElementById("modalEmailInput").value = action.panchayat.email || "";

  const titles = {
    approve: "રજીસ્ટ્રેશન એપ્રોવ અને પાસકી બનાવો",
    passkey: "નવી પાસકી જનરેટ કરો",
    toggle: "એક્સેસ સ્થિતિ બદલો",
    email: "ઈમેલ આઈડી અપડેટ કરો",
    deleteRequest: "ફોરગેટ પાસકી રિક્વેસ્ટ ડિલીટ કરો",
    delete: "ગ્રામ પંચાયત ડિલીટ કરો"
    
  };
  const txnInfo = action.panchayat.transactionId ? ` | Txn ID: ${action.panchayat.transactionId}` : "";
  document.getElementById("actionModalTitle").textContent = titles[action.type] || "કન્ફર્મેશન";
  document.getElementById("actionModalDesc").textContent = `${action.panchayat.name} (LGD: ${action.lgdCode}${txnInfo}) માટે કન્ફર્મ કરો.`;
  document.getElementById("adminActionModal").classList.remove("hidden");
}

document.getElementById("btnCancelAction").addEventListener("click", () => {
  document.getElementById("adminActionModal").classList.add("hidden");
  pendingAction = null;
});

document.getElementById("btnConfirmAction").addEventListener("click", async () => {
  if (!pendingAction || !currentAdminUser || !isAdminVerified) return;

  const verifyPass = document.getElementById("verifyAdminCode").value;
  if (!verifyPass) {
    return showToast("કન્ફર્મેશન માટે એડમિન પાસવર્ડ નાખો.", "error");
  }

  try {
    // Re-verify admin credentials with Firebase Auth before sensitive write
    await signInWithEmailAndPassword(auth, currentAdminUser.email, verifyPass);
  } catch {
    return showToast("કન્ફર્મેશન માટે એડમિન પાસવર્ડ ખોટો છે.", "error");
  }

  const { type, lgdCode, reqId, panchayat } = pendingAction;
  const pRef = doc(db, "panchayats", lgdCode);

  try {
    if (type === "approve" || type === "passkey") {
      const rawPasskey = generatePasskey(8);
      const passkeyHash = await sha256(rawPasskey);
      await setDoc(
        pRef,
        {
          status: "active",
          passkeyHash,
          currentPasskey: rawPasskey,
          passkeyUpdatedAt: serverTimestamp()
        },
        { merge: true }
      );
      if (reqId) await deleteDoc(doc(db, "requests", reqId));
      showToast(`નવી પાસકી (${rawPasskey}) સેવ થઈ. હવે ટેબલના Email બટનથી મોકલી શકો છો.`);
    } else if (type === "toggle") {
      await setDoc(
        pRef,
        { status: panchayat.status === "disabled" ? "active" : "disabled" },
        { merge: true }
      );
      showToast("એક્સેસ સ્થિતિ અપડેટ થઈ.");
    } else if (type === "email") {
      const email = document.getElementById("modalEmailInput").value.trim();
      if (!email) return showToast("ઈમેલ આઈડી જરૂરી છે.", "error");
      await setDoc(pRef, { email }, { merge: true });
      showToast("ઈમેલ અપડેટ થઈ ગયું.");
    } else if (type === "deleteRequest") {
      if (reqId) await deleteDoc(doc(db, "requests", reqId));
      showToast("ફોરગેટ પાસકી રિક્વેસ્ટ ડિલીટ થઈ.");
    } else if (type === "delete") {
      await deleteDoc(pRef);
      showToast("ગ્રામ પંચાયત ડિલીટ થઈ.");
    }

    document.getElementById("adminActionModal").classList.add("hidden");
    pendingAction = null;
    await loadAdminData();
  } catch (err) {
    showToast("કાર્યવાહી નિષ્ફળ: " + (err.message || "permission-denied"), "error");
  }
});

function esc(s = "") {
  return String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}




// Maintenance config (config/maintenance)
const maintRef = doc(db, "config", "maintenance");
const maintEnabledCheck = document.getElementById("maintEnabledCheck");
const maintMessageInput = document.getElementById("maintMessageInput");
const maintStatusBadge = document.getElementById("maintStatusBadge");
const btnSaveMaintenance = document.getElementById("btnSaveMaintenance");

function updateMaintBadge(enabled) {
  if (!maintStatusBadge) return;
  maintStatusBadge.textContent = enabled ? "ON (Active)" : "OFF";
  maintStatusBadge.className = `pill ${enabled ? "pill-disabled" : "pill-active"}`;
}

async function loadMaintenanceConfig() {
  try {
    const snap = await getDoc(maintRef);
    if (!snap.exists()) return;
    const data = snap.data();
    const enabled = Boolean(data.enabled);
    if (maintEnabledCheck) maintEnabledCheck.checked = enabled;
    if (maintMessageInput && data.message) maintMessageInput.value = data.message;
    updateMaintBadge(enabled);
  } catch (err) {
    console.warn("Maintenance config load error:", err);
  }
}

btnSaveMaintenance?.addEventListener("click", async () => {
  if (!currentAdminUser || !isAdminVerified) return;
  const enabled = Boolean(maintEnabledCheck?.checked);
  const message = (maintMessageInput?.value || "").trim() ||
    "સિસ્ટમ હાલ મેન્ટેનન્સમાં છે, કૃપા કરીને હાલ લોગિન ન કરવા વિનંતી છે.";

  try {
    await setDoc(
      maintRef,
      {
        enabled,
        message,
        updatedAt: serverTimestamp(),
        updatedBy: currentAdminUser.email || currentAdminUser.uid
      },
      { merge: true }
    );
    updateMaintBadge(enabled);
    showToast(enabled ? "મેન્ટેનન્સ મેસેજ ચાલુ થઈ ગયો." : "મેન્ટેનન્સ મેસેજ બંધ થઈ ગયો.");
  } catch (err) {
    showToast("મેન્ટેનન્સ સેવ કરવામાં ભૂલ: " + (err.message || "permission-denied"), "error");
  }
});
