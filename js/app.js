import { db } from "./firebase-config.js";
import {
  doc,
  getDoc,
  setDoc,
  collection,
  getDocs,
  query,
  orderBy,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const sessionRaw = sessionStorage.getItem("tharav_session");
if (!sessionRaw) {
  window.location.href = "index.html";
}
const session = JSON.parse(sessionRaw);

// State
let currentSabha = "gramsabha"; // "gramsabha" | "samanyasabha"
let currentYear = "";
let currentMeetingId = "";
let meetingsCache = [];
let tharavs = [];
let editingId = null;
let pendingNewMeetingAfterClose = false;

// DOM refs
const gpTitle = document.getElementById("gpTitle");
const gpMeta = document.getElementById("gpMeta");
const filterYear = document.getElementById("filterYear");
const filterMeeting = document.getElementById("filterMeeting");
const emptyState = document.getElementById("emptyState");
const meetingSection = document.getElementById("meetingSection");
const meetingBanner = document.getElementById("meetingBanner");
const tharavList = document.getElementById("tharavList");
const statusToast = document.getElementById("statusToast");

gpTitle.textContent = `${session.name} ગ્રામ પંચાયત — ઠરાવ બુક`;
gpMeta.textContent = `તા. ${session.taluka}, જિ. ${session.district} | LGD: ${session.lgdCode}`;

function showToast(msg, type = "info") {
  statusToast.textContent = msg;
  statusToast.className = `alert alert-${type === "error" ? "error" : "info"} no-print`;
  statusToast.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => statusToast.classList.add("hidden"), 4000);
}

// Default templates
function buildDefaultTharavs(sabhaType) {
  if (sabhaType === "gramsabha") {
    return [
      {
        id: "1",
        muddoNo: "1",
        tharavNo: "1",
        parentId: null,
        type: "normal",
        isDefault: true,
        muddoTitle: "ગત સભાની કાર્યવાહીનોંધ વંચાણે લેવા બાબત",
        detail:
          "આથી આજ રોજ મળેલ ગ્રામસભામાં ગત સભાની કાર્યવાહીનોંધ વિગતે વંચાણે લેવામાં આવી. જેમાં કોઈ પ્રશ્ન કે સવાલ ના હોવાથી ગત સભાની કાર્યવાહીનોંધને આજની સભામાં બહાલી આપવામાં આવે છે. ઠરાવ સર્વાનુમતે મંજૂર.",
        approvalType: "unanimous", // "unanimous" | "majority"
        votesFor: 0,
        votesAgainst: 0,
        cancelled: null,
        expenses: []
      }
    ];
  }

  return [
    {
      id: "1",
      muddoNo: "1",
      tharavNo: "1",
      parentId: null,
      type: "normal",
      isDefault: true,
      muddoTitle: "ગત સભાની કાર્યવાહીનોંધ વંચાણે લેવા બાબત",
      detail:
        "આથી આજ રોજ મળેલ સામાન્ય સભામાં ગત સભાની કાર્યવાહીનોંધને વિગતે વંચાણે લેવામાં આવી. જેમાં કોઈ પ્રશ્ન ના હોવાથી ગત સભાની કાર્યવાહીનોંધને આજની સભામાં બહાલી આપવામાં આવે છે. ઠરાવ સર્વાનુમતે મંજૂર.",
      approvalType: "unanimous",
      votesFor: 0,
      votesAgainst: 0,
      cancelled: null,
      expenses: []
    },
    {
      id: "2",
      muddoNo: "2",
      tharavNo: "2",
      parentId: null,
      type: "expense",
      isDefault: true,
      muddoTitle: "થયેલ ખર્ચો મંજૂર કરવા બાબત",
      detail:
        "આથી આજ રોજ મળેલ સામાન્ય સભામાં ગત સામાન્ય સભાથી લઈને આજની સામાન્ય સભા સુધી તે દરમિયાન થયેલ તમામ ખર્ચો નીચે મુજબ છે અને જેને આજની સભાની અંદર વિગતે વંચાણે લેવામાં આવ્યા. થયેલ ખર્ચો એ ગ્રામ પંચાયત દ્વારા આપવામાં આવતી સુવિધાઓ અને ગ્રામ પંચાયતના વહીવટને આધીન હોય ખર્ચો યોગ્ય અને વ્યાજબી હોય. આજની સભામાં નિમ્નલિખિત તમામ ખર્ચો મંજૂર કરવામાં આવે છે.",
      footerNote:
        "ઉપરોક્ત તમામ ખર્ચો વિગતવાર ચર્ચા વિચારણા અને અંતે આજની સભામાં તેને મંજૂર કરી બહાલી આપવામાં આવે છે. ઠરાવ સર્વાનુમતે મંજૂર.",
      approvalType: "unanimous",
      votesFor: 0,
      votesAgainst: 0,
      cancelled: null,
      expenses: [{ sr: 1, detail: "", amount: 0 }]
    }
  ];
}

// Modals
function openModal(id) { document.getElementById(id).classList.remove("hidden"); }
function closeModal(id) { document.getElementById(id).classList.add("hidden"); }
document.querySelectorAll("[data-close]").forEach((btn) => {
  btn.addEventListener("click", () => closeModal(btn.dataset.close));
});

// Logout
document.getElementById("btnLogout").addEventListener("click", () => {
  sessionStorage.removeItem("tharav_session");
  window.location.href = "index.html";
});

// Sabha tabs
document.getElementById("tabGramsabha").addEventListener("click", () => switchSabha("gramsabha"));
document.getElementById("tabSamanyasabha").addEventListener("click", () => switchSabha("samanyasabha"));





// 1. switchSabha() માં બેકગ્રાઉન્ડ થીમ
async function switchSabha(sabha) {
  currentSabha = sabha;
  document.body.classList.toggle("theme-gramsabha", sabha === "gramsabha");
  document.body.classList.toggle("theme-samanyasabha", sabha === "samanyasabha");
  document.getElementById("tabGramsabha").classList.toggle("active", sabha === "gramsabha");
  document.getElementById("tabSamanyasabha").classList.toggle("active", sabha === "samanyasabha");
  await loadMeetingsForSabha();
}

// 2. renderTharavs(isOpen) માં બટનો:
// - ખુલ્લી સભામાં: Edit, + સબ-ઠરાવ, Delete (કન્ફર્મેશન સાથે)
// - બંધ સભામાં: માત્ર રદ કરો (જો cancelled ન હોય તો)
// - બંનેમાં: ઠરાવની નકલ
const deleteBtnHtml = isOpen
  ? `<button type="button" class="btn-danger" data-delete-tharav="${t.id}">🗑️ ડિલીટ</button>`
  : "";
const cancelBtnHtml = !isOpen && !isCancelled
  ? `<button type="button" class="btn-warning" data-cancel-closed="${t.tharavNo}">રદ કરો</button>`
  : "";

// 3. Delete handler (Open sabha only, with confirmation)
tharavList.querySelectorAll("[data-delete-tharav]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const id = btn.dataset.deleteTharav;
    if (!confirm(`શું તમે ખરેખર ઠરાવ નં. ${id} ડિલીટ કરવા માંગો છો?`)) return;
    tharavs = tharavs.filter((x) => x.id !== id);
    await saveCurrentMeetingTharavs();
    renderTharavs(true);
  });
});

// 4. Cancel handler for closed sabha (requires new sabha/meeting reference + confirmation)
tharavList.querySelectorAll("[data-cancel-closed]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.getElementById("cancelTargetNo").value = btn.dataset.cancelClosed;
    openModal("cancelTharavModal");
  });
});

document.getElementById("cancelTharavForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const targetNo = document.getElementById("cancelTargetNo").value.trim();
  const byRefNo = document.getElementById("cancelByRefNo").value.trim();
  const reason = document.getElementById("cancelReason").value.trim();
  if (!confirm(`શું તમે ખરેખર ઠરાવ નં. ${targetNo} ને નવી સભાના ઠરાવ નં. ${byRefNo} ના સંદર્ભે રદ કરવા માંગો છો?`)) return;

  const target = tharavs.find((t) => t.tharavNo === targetNo);
  if (!target) return showToast("આ ઠરાવ નંબર મળ્યો નથી.", "error");
  target.cancelled = { byRefNo, reason, cancelledAt: new Date().toISOString() };

  // Closed meeting માં પણ cancellation save થાય તે માટે direct setDoc
  const ref = doc(db, "panchayats", session.lgdCode, currentSabha, currentYear, "meetings", currentMeetingId, "tharavs", encodeURIComponent(target.id));
  await setDoc(ref, { ...target, updatedAt: serverTimestamp() });
  closeModal("cancelTharavModal");
  const cur = meetingsCache.find((m) => m.id === currentMeetingId);
  renderTharavs(cur?.status === "open");
  showToast("ઠરાવ રદ નોંધવામાં આવ્યો.");
});

// 5. Single-Tharav Print (માત્ર સિલેક્ટેડ ઠરાવ)
document.getElementById("btnPrintCopy").addEventListener("click", () => {
  const area = document.getElementById("singleCopyPrintArea");
  area.innerHTML = document.getElementById("copyPreview").innerHTML;
  document.body.classList.add("printing-single-copy");
  window.print();
  document.body.classList.remove("printing-single-copy");
});





// Initial setup check
async function checkInitialSetup() {
  const snap = await getDoc(doc(db, "panchayats", session.lgdCode));
  const data = snap.exists() ? snap.data() : {};
  if (!data.setupStartDate) {
    document.getElementById("setupGpName").value = `${session.name} ગ્રામ પંચાયત`;
    openModal("setupModal");
  } else {
    session.setupStartDate = data.setupStartDate;
  }
}

document.getElementById("btnSaveSetup").addEventListener("click", async () => {
  const startDate = document.getElementById("setupStartDate").value;
  if (!startDate) return showToast("કૃપા કરીને શરૂઆતની તારીખ પસંદ કરો.", "error");

  await setDoc(
    doc(db, "panchayats", session.lgdCode),
    { setupStartDate: startDate },
    { merge: true }
  );
  session.setupStartDate = startDate;
  closeModal("setupModal");
  showToast("પ્રારંભિક સેટઅપ સાચવવામાં આવ્યું.");
  await loadMeetingsForSabha();
});

// Load years & meetings for current sabha
async function loadMeetingsForSabha() {
  const currentCalendarYear = String(new Date().getFullYear());
  const yearsSet = new Set([currentCalendarYear]);
  if (session.setupStartDate) {
    yearsSet.add(session.setupStartDate.slice(0, 4));
  }

  // Scan years 2020..nextYear via known docs or existing meetings
  const candidateYears = Array.from(yearsSet);
  meetingsCache = [];

  for (const yr of candidateYears) {
    const colRef = collection(db, "panchayats", session.lgdCode, currentSabha, yr, "meetings");
    const snap = await getDocs(query(colRef, orderBy("date", "desc")));
    snap.forEach((d) => meetingsCache.push({ id: d.id, year: yr, ...d.data() }));
  }

  const allYears = Array.from(new Set(meetingsCache.map((m) => m.year).concat(candidateYears))).sort().reverse();
  filterYear.innerHTML = '<option value="">વર્ષ પસંદ કરો</option>';
  allYears.forEach((yr) => {
    const opt = document.createElement("option");
    opt.value = yr;
    opt.textContent = yr;
    filterYear.appendChild(opt);
  });

  // Rule: Open meeting auto-displays first
  const openMeeting = meetingsCache.find((m) => m.status === "open");
  if (openMeeting) {
    currentYear = openMeeting.year;
    filterYear.value = currentYear;
    populateMeetingDropdown(currentYear, openMeeting.id);
    await selectMeeting(openMeeting.year, openMeeting.id);
  } else {
    currentMeetingId = "";
    filterMeeting.innerHTML = '<option value="">સભા તારીખ પસંદ કરો</option>';
    filterMeeting.disabled = true;
    meetingSection.classList.add("hidden");
    emptyState.classList.remove("hidden");
  }
}

function populateMeetingDropdown(year, selectedId = "") {
  const list = meetingsCache.filter((m) => m.year === year);
  filterMeeting.innerHTML = '<option value="">સભા તારીખ પસંદ કરો</option>';
  list.forEach((m) => {
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = `${m.date} (${m.status === "open" ? "ચાલુ" : "બંધ"})`;
    filterMeeting.appendChild(opt);
  });
  filterMeeting.disabled = list.length === 0;
  if (selectedId) filterMeeting.value = selectedId;
}

filterYear.addEventListener("change", () => {
  currentYear = filterYear.value;
  if (!currentYear) {
    filterMeeting.innerHTML = '<option value="">સભા તારીખ પસંદ કરો</option>';
    filterMeeting.disabled = true;
    return;
  }
  populateMeetingDropdown(currentYear);
});

filterMeeting.addEventListener("change", async () => {
  if (currentYear && filterMeeting.value) {
    await selectMeeting(currentYear, filterMeeting.value);
  }
});

async function selectMeeting(year, meetingId) {
  currentYear = year;
  currentMeetingId = meetingId;
  const meeting = meetingsCache.find((m) => m.year === year && m.id === meetingId);
  if (!meeting) return;

  emptyState.classList.add("hidden");
  meetingSection.classList.remove("hidden");
  editingId = null;

  const isOpen = meeting.status === "open";
  meetingBanner.innerHTML = `
    <div>
      <strong>${currentSabha === "gramsabha" ? "ગ્રામસભા" : "સામાન્ય સભા"}</strong> — તારીખ: <strong>${meeting.date}</strong> (${meeting.day}, સમય: ${meeting.time})<br/>
      અધ્યક્ષ: <strong>${meeting.chairRole} — ${meeting.chairName}</strong>
    </div>
    <div>
      <span class="badge ${isOpen ? "badge-open" : "badge-closed"}">${isOpen ? "ખુલ્લી સભા (Editable)" : "બંધ સભા (Read-Only)"}</span>
    </div>
  `;

  document.getElementById("printPreamble").textContent =
    `આથી આજ રોજ ${session.name} ગ્રામ પંચાયતની ${currentSabha === "gramsabha" ? "ગ્રામસભા" : "સામાન્ય સભા"} તારીખ ${meeting.date}, વાર ${meeting.day} અને સમય ${meeting.time} ના રોજ ${meeting.chairRole} ${meeting.chairName} ના અધ્યક્ષસ્થાને યોજવામાં આવી. જેમાં કોરમ થવાથી સભાની કાર્યવાહી શરૂ કરવામાં આવી.`;

  document.getElementById("btnAddTharav").disabled = !isOpen;
  document.getElementById("btnSaveAll").disabled = !isOpen;
  document.getElementById("btnCloseCurrentMeeting").disabled = !isOpen;

  const thSnap = await getDocs(
    collection(db, "panchayats", session.lgdCode, currentSabha, year, "meetings", meetingId, "tharavs")
  );
  tharavs = thSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  tharavs.sort((a, b) => a.tharavNo.localeCompare(b.tharavNo, undefined, { numeric: true }));
  renderTharavs(isOpen);
}

function renderTharavs(isOpen) {
  tharavList.innerHTML = "";
  tharavs.forEach((t) => {
    const isCancelled = Boolean(t.cancelled);
    const isEditing = isOpen && editingId === t.id;
    const box = document.createElement("div");
    box.className = `tharav-box ${t.parentId ? "sub-tharav" : ""} ${isCancelled ? "cancelled-overlay" : ""}`;

    const voteText =
      t.approvalType === "majority"
        ? `બહુમતીથી મંજૂર (<span class="vote-for">▲ તરફેણ: ${t.votesFor || 0}</span> | <span class="vote-against">▼ વિરુદ્ધ: ${t.votesAgainst || 0}</span>)`
        : "સર્વાનુમતે મંજૂર";

    let expensesHtml = "";
    if (t.type === "expense") {
      const rows = (t.expenses || [])
        .map(
          (ex, idx) => `
          <tr>
            <td>${idx + 1}</td>
            <td>${isEditing ? `<input data-exp-detail="${t.id}:${idx}" value="${escapeAttr(ex.detail || "")}" />` : escapeHtml(ex.detail || "")}</td>
            <td>${isEditing ? `<input type="number" data-exp-amt="${t.id}:${idx}" value="${ex.amount || 0}" />` : `₹${Number(ex.amount || 0).toLocaleString("en-IN")}`}</td>
          </tr>`
        )
        .join("");
      const total = (t.expenses || []).reduce((s, r) => s + Number(r.amount || 0), 0);
      expensesHtml = `
        <table class="expense-table">
          <thead><tr><th>ક્રમ</th><th>ખર્ચની વિગત</th><th>રકમ</th></tr></thead>
          <tbody>${rows}</tbody>
          <tfoot>
            <tr>
              <td colspan="2" style="text-align:right;"><strong>કુલ ખર્ચ</strong></td>
              <td><strong>₹${total.toLocaleString("en-IN")}</strong></td>
            </tr>
          </tfoot>
        </table>
        ${isEditing ? `<button type="button" class="btn-secondary no-print" data-add-exp="${t.id}">+ ખર્ચ લીટી ઉમેરો</button>` : ""}
        <p style="margin-top:8px;">${escapeHtml(t.footerNote || "")}</p>
      `;
    }

    box.innerHTML = `
      <div class="tharav-header">
        <div>
          <strong>મુદ્દા નં. ${escapeHtml(t.muddoNo)}</strong> — ${
            isEditing
              ? `<input data-edit-title="${t.id}" value="${escapeAttr(t.muddoTitle)}" style="display:inline-block;width:300px;" />`
              : escapeHtml(t.muddoTitle)
          }
          <div style="font-size:13px;color:#374151;">ઠરાવ નં. <strong>${escapeHtml(t.tharavNo)}</strong></div>
        </div>
        <div class="tharav-actions no-print">
          ${isOpen ? `<button type="button" data-edit="${t.id}" title="એડિટ કરો">✏️ એડિટ</button>` : ""}
          ${isOpen && !t.parentId ? `<button type="button" class="btn-primary" data-sub="${t.id}">+ સબ-ઠરાવ</button>` : ""}
          ${isOpen && !isCancelled ? `<button type="button" class="btn-danger" data-cancel-open="${t.id}">રદ કરો</button>` : ""}
          <button type="button" class="btn-secondary" data-copy-single="${t.tharavNo}">ઠરાવની નકલ</button>
        </div>
      </div>
      <div>
        ${
          isEditing
            ? `<textarea data-edit-detail="${t.id}" rows="4">${escapeHtml(t.detail)}</textarea>
               <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
                 <select data-edit-approval="${t.id}" style="width:auto;">
                   <option value="unanimous" ${t.approvalType === "unanimous" ? "selected" : ""}>સર્વાનુમતે મંજૂર</option>
                   <option value="majority" ${t.approvalType === "majority" ? "selected" : ""}>બહુમતીથી મંજૂર</option>
                 </select>
                 <input type="number" data-edit-for="${t.id}" value="${t.votesFor || 0}" placeholder="તરફેણ" style="width:110px;" />
                 <input type="number" data-edit-against="${t.id}" value="${t.votesAgainst || 0}" placeholder="વિરુદ્ધ" style="width:110px;" />
               </div>`
            : `<p style="margin:0 0 8px;">${escapeHtml(t.detail)}</p>`
        }
        ${expensesHtml}
        <div style="margin-top:8px;font-size:13px;">${voteText}</div>
        ${
          isCancelled
            ? `<div class="cancelled-stamp">ઠરાવ રદ કરેલ છે (ઠરાવ નં. ${escapeHtml(t.cancelled.byRefNo)} મુજબ)</div>`
            : ""
        }
      </div>
    `;
    tharavList.appendChild(box);
  });

  bindTharavEvents(isOpen);
}

function bindTharavEvents(isOpen) {
  tharavList.querySelectorAll("[data-edit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      editingId = editingId === btn.dataset.edit ? null : btn.dataset.edit;
      renderTharavs(isOpen);
    });
  });

  tharavList.querySelectorAll("[data-add-exp]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const t = tharavs.find((x) => x.id === btn.dataset.addExp);
      if (!t) return;
      t.expenses = t.expenses || [];
      t.expenses.push({ sr: t.expenses.length + 1, detail: "", amount: 0 });
      renderTharavs(isOpen);
    });
  });

  tharavList.querySelectorAll("[data-sub]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const parent = tharavs.find((x) => x.id === btn.dataset.sub);
      if (!parent) return;
      const existingSubs = tharavs.filter((x) => x.parentId === parent.id);
      const nextSubNo = `${parent.tharavNo}/${existingSubs.length + 1}`;
      tharavs.push({
        id: nextSubNo,
        muddoNo: nextSubNo,
        tharavNo: nextSubNo,
        parentId: parent.id,
        type: "normal",
        isDefault: false,
        muddoTitle: "પેટા-મુદ્દો / અરજીનો નિકાલ",
        detail: "",
        approvalType: "unanimous",
        votesFor: 0,
        votesAgainst: 0,
        cancelled: null,
        expenses: []
      });
      tharavs.sort((a, b) => a.tharavNo.localeCompare(b.tharavNo, undefined, { numeric: true }));
      editingId = nextSubNo;
      renderTharavs(isOpen);
    });
  });

  tharavList.querySelectorAll("[data-cancel-open]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById("cancelTargetNo").value = btn.dataset.cancelOpen;
      openModal("cancelTharavModal");
    });
  });

  tharavList.querySelectorAll("[data-copy-single]").forEach((btn) => {
    btn.addEventListener("click", () => openCopyModalFor(currentYear, currentMeetingId, btn.dataset.copySingle));
  });
}

function collectEditsIntoState() {
  tharavs.forEach((t) => {
    const titleEl = document.querySelector(`[data-edit-title="${CSS.escape(t.id)}"]`);
    const detailEl = document.querySelector(`[data-edit-detail="${CSS.escape(t.id)}"]`);
    if (titleEl) t.muddoTitle = titleEl.value;
    if (detailEl) t.detail = detailEl.value;

    const appEl = document.querySelector(`[data-edit-approval="${CSS.escape(t.id)}"]`);
    const forEl = document.querySelector(`[data-edit-for="${CSS.escape(t.id)}"]`);
    const agEl = document.querySelector(`[data-edit-against="${CSS.escape(t.id)}"]`);
    if (appEl) t.approvalType = appEl.value;
    if (forEl) t.votesFor = Number(forEl.value || 0);
    if (agEl) t.votesAgainst = Number(agEl.value || 0);

    if (t.type === "expense" && Array.isArray(t.expenses)) {
      t.expenses.forEach((ex, idx) => {
        const dEl = document.querySelector(`[data-exp-detail="${CSS.escape(t.id)}:${idx}"]`);
        const aEl = document.querySelector(`[data-exp-amt="${CSS.escape(t.id)}:${idx}"]`);
        if (dEl) ex.detail = dEl.value;
        if (aEl) ex.amount = Number(aEl.value || 0);
      });
    }
  });
}

// Add new main tharav
document.getElementById("btnAddTharav").addEventListener("click", () => {
  collectEditsIntoState();
  const mainNums = tharavs
    .filter((t) => !t.parentId)
    .map((t) => parseInt(t.tharavNo, 10) || 0);
  const nextNo = String((mainNums.length ? Math.max(...mainNums) : 0) + 1);
  tharavs.push({
    id: nextNo,
    muddoNo: nextNo,
    tharavNo: nextNo,
    parentId: null,
    type: "normal",
    isDefault: false,
    muddoTitle: "નવો મુદ્દો",
    detail: "",
    approvalType: "unanimous",
    votesFor: 0,
    votesAgainst: 0,
    cancelled: null,
    expenses: []
  });
  editingId = nextNo;
  renderTharavs(true);
});

// General Save button
document.getElementById("btnSaveAll").addEventListener("click", saveCurrentMeetingTharavs);

async function saveCurrentMeetingTharavs() {
  if (!currentMeetingId) return;
  collectEditsIntoState();
  for (const t of tharavs) {
    const ref = doc(
      db,
      "panchayats",
      session.lgdCode,
      currentSabha,
      currentYear,
      "meetings",
      currentMeetingId,
      "tharavs",
      encodeURIComponent(t.id)
    );
    await setDoc(ref, { ...t, updatedAt: serverTimestamp() });
  }
  editingId = null;
  showToast("બધા ઠરાવો સફળતાપૂર્વક સેવ થઈ ગયા.");
  renderTharavs(true);
}

// New Meeting trigger (checks open meeting first)
function handleNewMeetingClick() {
  const openM = meetingsCache.find((m) => m.status === "open");
  if (openM) {
    pendingNewMeetingAfterClose = true;
    document.getElementById("closeMeetingInfo").textContent =
      `સભા: ${openM.date} (${openM.chairRole} ${openM.chairName})`;
    document.getElementById("lastTharavPreview").textContent =
      tharavs.length ? `ઠરાવ નં. ${tharavs[tharavs.length - 1].tharavNo}: ${tharavs[tharavs.length - 1].muddoTitle}` : "કોઈ ઠરાવ નથી";
    openModal("closeMeetingModal");
  } else {
    openModal("newMeetingModal");
  }
}

document.getElementById("btnNewMeeting").addEventListener("click", handleNewMeetingClick);
document.getElementById("btnEmptyNewMeeting").addEventListener("click", handleNewMeetingClick);

document.getElementById("btnConfirmCloseMeeting").addEventListener("click", async () => {
  const openM = meetingsCache.find((m) => m.status === "open");
  if (!openM) return;
  await saveCurrentMeetingTharavs();
  await setDoc(
    doc(db, "panchayats", session.lgdCode, currentSabha, openM.year, "meetings", openM.id),
    { status: "closed", closedAt: serverTimestamp() },
    { merge: true }
  );
  openM.status = "closed";
  closeModal("closeMeetingModal");
  showToast("અગાઉની સભા બંધ થઈ ગઈ છે.");
  if (pendingNewMeetingAfterClose) {
    pendingNewMeetingAfterClose = false;
    openModal("newMeetingModal");
  } else {
    await selectMeeting(openM.year, openM.id);
  }
});

document.getElementById("btnCloseCurrentMeeting").addEventListener("click", () => {
  const cur = meetingsCache.find((m) => m.id === currentMeetingId);
  if (!cur || cur.status !== "open") return;
  pendingNewMeetingAfterClose = false;
  document.getElementById("closeMeetingInfo").textContent = `સભા: ${cur.date}`;
  document.getElementById("lastTharavPreview").textContent =
    tharavs.length ? `ઠરાવ નં. ${tharavs[tharavs.length - 1].tharavNo}: ${tharavs[tharavs.length - 1].muddoTitle}` : "";
  openModal("closeMeetingModal");
});

document.getElementById("newMeetingForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const date = document.getElementById("mtgDate").value;
  if (session.setupStartDate && date < session.setupStartDate) {
    return showToast(`સેટઅપ તારીખ (${session.setupStartDate}) પછીની જ તારીખ પસંદ કરો.`, "error");
  }
  const year = date.slice(0, 4);
  const meetingId = `mtg_${Date.now()}`;
  const meetingData = {
    date,
    day: document.getElementById("mtgDay").value,
    time: document.getElementById("mtgTime").value,
    chairRole: document.getElementById("mtgChairRole").value,
    chairName: document.getElementById("mtgChairName").value.trim(),
    status: "open",
    createdAt: serverTimestamp()
  };

  await setDoc(
    doc(db, "panchayats", session.lgdCode, currentSabha, year, "meetings", meetingId),
    meetingData
  );

  const defaults = buildDefaultTharavs(currentSabha);
  for (const d of defaults) {
    await setDoc(
      doc(db, "panchayats", session.lgdCode, currentSabha, year, "meetings", meetingId, "tharavs", d.id),
      d
    );
  }

  closeModal("newMeetingModal");
  e.target.reset();
  await loadMeetingsForSabha();
});

// Cancel Tharav submit
document.getElementById("cancelTharavForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const targetNo = document.getElementById("cancelTargetNo").value.trim();
  const byRefNo = document.getElementById("cancelByRefNo").value.trim();
  const reason = document.getElementById("cancelReason").value.trim();
  const target = tharavs.find((t) => t.tharavNo === targetNo);
  if (!target) return showToast("આ ઠરાવ નંબર મળ્યો નથી.", "error");

  target.cancelled = { byRefNo, reason };
  await saveCurrentMeetingTharavs();
  closeModal("cancelTharavModal");
});

// Global search across loaded meetings
document.getElementById("btnSearch").addEventListener("click", async () => {
  const q = document.getElementById("globalSearch").value.trim().toLowerCase();
  const resSec = document.getElementById("searchResultsSection");
  if (!q) return resSec.classList.add("hidden");

  const matches = [];
  for (const m of meetingsCache) {
    const snap = await getDocs(
      collection(db, "panchayats", session.lgdCode, currentSabha, m.year, "meetings", m.id, "tharavs")
    );
    snap.forEach((d) => {
      const t = d.data();
      if ((t.muddoTitle + " " + t.detail + " " + t.tharavNo).toLowerCase().includes(q)) {
        matches.push({ year: m.year, meetingId: m.id, date: m.date, tharavNo: t.tharavNo, title: t.muddoTitle });
      }
    });
  }

  resSec.innerHTML = matches.length
    ? `<strong>સર્ચ પરિણામો (${matches.length}):</strong><ul>` +
      matches
        .map(
          (x) =>
            `<li>${x.date} (${x.year}) — ઠરાવ નં. <strong>${x.tharavNo}</strong>: ${escapeHtml(x.title)}</li>`
        )
        .join("") +
      `</ul>`
    : "કોઈ મેળ ખાતો ઠરાવ મળ્યો નથી.";
  resSec.classList.remove("hidden");
});

// Copy modal helper
async function openCopyModalFor(year, meetingId, tharavNo) {
  const copyYear = document.getElementById("copyYear");
  const copyMtg = document.getElementById("copyMeetingId");
  const years = Array.from(new Set(meetingsCache.map((m) => m.year)));
  copyYear.innerHTML = years.map((y) => `<option value="${y}">${y}</option>`).join("");
  copyYear.value = year || years[0] || "";
  const list = meetingsCache.filter((m) => m.year === copyYear.value);
  copyMtg.innerHTML = list.map((m) => `<option value="${m.id}">${m.date}</option>`).join("");
  copyMtg.value = meetingId || (list[0]?.id ?? "");
  document.getElementById("copyTharavNo").value = tharavNo || "";
  await renderCopyPreview();
  openModal("copyTharavModal");
}

document.getElementById("btnOpenCopyModal").addEventListener("click", () =>
  openCopyModalFor(currentYear, currentMeetingId, "")
);
document.getElementById("copyTharavNo").addEventListener("input", renderCopyPreview);
document.getElementById("btnPrintCopy").addEventListener("click", () => window.print());
document.getElementById("btnPrintMeeting").addEventListener("click", () => window.print());

async function renderCopyPreview() {
  const y = document.getElementById("copyYear").value;
  const mId = document.getElementById("copyMeetingId").value;
  const no = document.getElementById("copyTharavNo").value.trim();
  const prev = document.getElementById("copyPreview");
  if (!y || !mId || !no) return (prev.innerHTML = "તારીખ અને ઠરાવ નંબર પસંદ કરો.");

  const snap = await getDocs(
    collection(db, "panchayats", session.lgdCode, currentSabha, y, "meetings", mId, "tharavs")
  );
  const found = snap.docs.map((d) => d.data()).find((t) => t.tharavNo === no);
  if (!found) return (prev.innerHTML = "ઠરાવ મળ્યો નથી.");

  const m = meetingsCache.find((x) => x.id === mId);
  prev.innerHTML = `
    <div style="text-align:center;border-bottom:1px solid #ccc;padding-bottom:6px;">
      <strong>${session.name} ગ્રામ પંચાયત</strong><br/>તા. ${session.taluka}, જિ. ${session.district}
    </div>
    <p style="font-size:13px;">
      આથી આજ રોજ તારીખ ${m?.date || ""} (${m?.day || ""}) સમય ${m?.time || ""} ના રોજ ${m?.chairRole || ""} ${m?.chairName || ""} ના અધ્યક્ષસ્થાને સભા યોજાઈ, જેમાં કોરમ થવાથી કાર્યવાહી શરૂ કરવામાં આવી.
    </p>
    <p><strong>મુદ્દા નં. ${escapeHtml(found.muddoNo)}:</strong> ${escapeHtml(found.muddoTitle)}</p>
    <p><strong>ઠરાવ નં. ${escapeHtml(found.tharavNo)}:</strong> ${escapeHtml(found.detail)}</p>
    ${found.cancelled ? `<div class="cancelled-stamp">ઠરાવ રદ કરેલ છે</div>` : ""}
  `;
}

function escapeHtml(s = "") {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
function escapeAttr(s = "") {
  return escapeHtml(s).replaceAll("'", "&#39;");
}

// Boot
await checkInitialSetup();
await switchSabha("gramsabha");
