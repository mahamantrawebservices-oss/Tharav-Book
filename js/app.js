import { db } from "./firebase-config.js";
import {
  doc, getDoc, setDoc, collection, getDocs, query, orderBy, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const sessionRaw = sessionStorage.getItem("tharav_session");
if (!sessionRaw) window.location.href = "index.html";
const session = JSON.parse(sessionRaw || "{}");

let currentSabha = "gramsabha";
let currentYear = "";
let currentMeetingId = "";
let meetingsCache = [];
let tharavs = [];
let editingId = null;
let templateTargetId = null; // null = new tharav, string = existing tharav
let pendingNewMeetingAfterClose = false;

// Master list of Sarpanch & Members (loaded from panchayats/{lgdCode})
let gpMembers = [];
let gpSarpanch = "";

// Fallback templates (જો js/tharav-templates.js લોડ ન થાય તો)
const FALLBACK_TEMPLATES_BY_SABHA = {
  gramsabha: [
    { id: "gram-blank", label: "ખાલી નવો ઠરાવ", title: "નવો મુદ્દો", detail: "" },
    { id: "gram-minutes", label: "ગત ગ્રામસભાની કાર્યવાહીનોંધ બહાલી", title: "ગત ગ્રામસભાની કાર્યવાહી નોંધ વંચાણે લેવા બાબત", detail: "આથી આજ રોજ મળેલ ગ્રામસભામાં ગત ગ્રામસભાની કાર્યવાહીનોંધ વંચાણે લેવામાં આવી અને કોઈ પ્રશ્ન કે વાંધા વિરોધ ના હોય ગત સભાની કાર્યવાહી નોંધને આજની સભામાં બહાલી આપવામાં આવે છે." },
    { id: "gram-audit", label: "ઓડિટ પારા પૂર્તતા બાબત", title: "ઓડિટ પારાની પૂર્તતા કરવા બાબત", detail: "આથી વર્ષ ................... ના અન્વેષણ દરમિયાન મળેલ ઓડિટ પારાની જરૂરી પૂર્તતા/જવાબ તૈયાર કરી ઉચ્ચ કક્ષાએ મોકલવા બાબત આજની સભામાં વિગતે ચર્ચા વિચારણા કરવામાં આવી જેમાં ઓડિટ પારાની જરૂરી પૂર્તતા/જવાબ તૈયાર કરી ઉચ્ચ કક્ષાએ મોકલવા ઠરાવવામાં આવે છે." }
  ],
  samanyasabha: [
    { id: "sam-blank", label: "ખાલી નવો ઠરાવ", title: "નવો મુદ્દો", detail: "" },
    { id: "sam-minutes", label: "ગત સામાન્ય સભાની કાર્યવાહીનોંધ બહાલી", title: "ગત સામાન્ય સભાની કાર્યવાહી નોંધ વંચાણે લેવા બાબત", detail: "આથી આજ રોજ મળેલ સામાન્ય સભામાં ગત સામાન્ય સભાની કાર્યવાહી નોંધ વિગતે વંચાણે લેવામાં આવી અને કોઈ પ્રશ્ન કે વાંધા-વિરોધ ના હોય આજની સભામાં ગત સભાની કાર્યવાહી નોંધને આજની સભામાં બહાલી આપવામાં આવે છે." },
    { id: "sam-expense", label: "થયેલ ખર્ચ મંજૂર કરવા બાબત", title: "થયેલ ખર્ચો મંજૂર કરવા બાબત", detail: "આથી ગત સભાથી લઈને આજની સભા સુધી થયેલ ખર્ચો આજ રોજ મળેલ સભામાં વિગતવાર વંચાણે લેવામાં આવ્યા, જેમાં થયેલ ખર્ચાઓ વ્યાજબી અને યોગ્ય હોય તેના ચૂકવાણા માટે મંજૂર કરવામાં આવે છે." },
    { id: "sam-audit", label: "આથી વર્ષ ................... ના અન્વેષણ દરમિયાન મળેલ ઓડિટ પારાની જરૂરી પૂર્તતા/જવાબ તૈયાર કરી ઉચ્ચ કક્ષાએ મોકલવા બાબત આજની સભામાં વિગતે ચર્ચા વિચારણા કરવામાં આવી જેમાં ઓડિટ પારાની જરૂરી પૂર્તતા/જવાબ તૈયાર કરી ઉચ્ચ કક્ષાએ મોકલવા ઠરાવવામાં આવે છે." }
  ]
};

function getTemplatesForCurrentSabha() {
  const key = currentSabha === "gramsabha" ? "gram" : "samanya";
  const external = window.THARAV_TEMPLATES_BY_MEETING?.[key];
  if (Array.isArray(external) && external.length) {
    return external.map((t) => ({
      id: t.id,
      label: t.label || t.title || "નમૂનો",
      title: t.subject || t.title || "નવો મુદ્દો",
      detail: t.body || t.detail || ""
    }));
  }
  return FALLBACK_TEMPLATES_BY_SABHA[currentSabha] || [];
}

const gpTitle = document.getElementById("gpTitle");
const gpMeta = document.getElementById("gpMeta");
const filterYear = document.getElementById("filterYear");
const filterMeeting = document.getElementById("filterMeeting");
const emptyState = document.getElementById("emptyState");
const meetingSection = document.getElementById("meetingSection");
const meetingBanner = document.getElementById("meetingBanner");
const tharavList = document.getElementById("tharavList");
const statusToast = document.getElementById("statusToast");

gpTitle.textContent = `${session.name || ""} ગ્રામ પંચાયત — ઠરાવ બુક`;
gpMeta.textContent = `તા. ${session.taluka || ""}, જિ. ${session.district || ""} | LGD: ${session.lgdCode || ""}`;

const docSafeId = (id) => String(id).replaceAll("/", "__");
const escapeHtml = (s = "") => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const escapeAttr = (s = "") => escapeHtml(s).replaceAll("'", "&#39;");

function plainTextToEditorHtml(text = "") {
  return String(text)
    .split(/\n{2,}/)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function sanitizeRichHtml(html = "") {
  const parsed = new DOMParser().parseFromString(String(html), "text/html");
  const allowedTags = new Set([
    "P", "BR", "B", "STRONG", "I", "EM", "U",
    "DIV", "UL", "OL", "LI", "SPAN",
    "TABLE", "THEAD", "TBODY", "TR", "TH", "TD"
  ]);

  const cleanNode = (node) => {
    [...node.children].forEach((child) => {
      if (!allowedTags.has(child.tagName)) {
        child.replaceWith(...child.childNodes);
        return;
      }
      [...child.attributes].forEach((attr) => {
        const name = attr.name.toLowerCase();
        if (name === "style") {
          const alignMatch = attr.value.match(/text-align\s*:\s*(left|center|right|justify)/i);
          child.setAttribute("style", alignMatch ? `text-align:${alignMatch[1].toLowerCase()};` : "");
        } else {
          child.removeAttribute(attr.name);
        }
      });
      cleanNode(child);
    });
  };

  cleanNode(parsed.body);
  return parsed.body.innerHTML;
}

function renderRichOrPlainHtml(text = "") {
  const raw = String(text || "");
  return /<[a-z][\s\S]*>/i.test(raw) ? sanitizeRichHtml(raw) : plainTextToEditorHtml(raw);
}

function setEditorContentFromTemplate(tpl) {
  const editor = document.getElementById("tplDetailEditor");
  if (!editor) return;
  const raw = tpl?.body ?? tpl?.detail ?? "";
  editor.innerHTML = renderRichOrPlainHtml(raw);
}

function getSanitizedEditorHtml(editorId = "tplDetailEditor") {
  const editor = document.getElementById(editorId);
  return editor ? sanitizeRichHtml(editor.innerHTML) : "";
}

function getSelectedTableCell(editor) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return null;
  let node = sel.getRangeAt(0).startContainer;
  if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
  const cell = node?.closest?.("td, th");
  return cell && editor.contains(cell) ? cell : null;
}

function addTableRow(editor) {
  const cell = getSelectedTableCell(editor);
  const tr = cell?.closest("tr");
  if (!tr) return false;
  const colCount = [...tr.children].reduce((sum, c) => sum + (c.colSpan || 1), 0);
  const newTr = document.createElement("tr");
  for (let i = 0; i < colCount; i++) {
    const td = document.createElement("td");
    td.innerHTML = "&nbsp;";
    newTr.appendChild(td);
  }
  tr.after(newTr);
  return true;
}

function deleteTableRow(editor) {
  const cell = getSelectedTableCell(editor);
  const tr = cell?.closest("tr");
  const tbody = tr?.parentElement;
  if (!tr || !tbody || tbody.tagName !== "TBODY") return false;
  if (tbody.rows.length <= 1) return false;
  tr.remove();
  return true;
}

function addTableColumn(editor) {
  const cell = getSelectedTableCell(editor);
  const table = cell?.closest("table");
  if (!cell || !table) return false;
  const colIndex = cell.cellIndex;
  [...table.rows].forEach((row) => {
    const isHeaderRow = row.parentElement?.tagName === "THEAD";
    const newCell = document.createElement(isHeaderRow ? "th" : "td");
    newCell.innerHTML = isHeaderRow ? `મુદ્દો ${row.cells.length + 1}` : "&nbsp;";
    const ref = row.cells[colIndex + 1] || null;
    row.insertBefore(newCell, ref);
  });
  return true;
}

function deleteTableColumn(editor) {
  const cell = getSelectedTableCell(editor);
  const table = cell?.closest("table");
  if (!cell || !table) return false;
  const colIndex = cell.cellIndex;
  if (table.rows[0]?.cells.length <= 1) return false;
  [...table.rows].forEach((row) => {
    if (row.cells[colIndex]) row.deleteCell(colIndex);
  });
  return true;
}

function bindRteToolbar(toolbar) {
  const targetId = toolbar.dataset.target;
  const editor = document.getElementById(targetId);
  if (!editor || toolbar.dataset.rteBound === "1") return;
  toolbar.dataset.rteBound = "1";

  toolbar.querySelectorAll(".rte-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      editor.focus();
      const cmd = btn.dataset.cmd;

      if (cmd === "insertHorizontalReadLine") {
        document.execCommand("insertHTML", false, "<p><br></p>");
        return;
      }

      if (cmd === "insertTable") {
        const rows = Math.max(1, Math.min(20, parseInt(prompt("કેટલી હરોળ (Rows) જોઈએ છે?", "3") || "0", 10)));
        const cols = Math.max(1, Math.min(10, parseInt(prompt("કેટલા ખાના / કૉલમ (Columns) જોઈએ છે?", "3") || "0", 10)));
        if (!rows || !cols) return;

        let html = "<table><thead><tr>";
        for (let c = 0; c < cols; c++) html += `<th>મુદ્દો ${c + 1}</th>`;
        html += "</tr></thead><tbody>";
        for (let r = 0; r < rows; r++) {
          html += "<tr>";
          for (let c = 0; c < cols; c++) html += "<td>&nbsp;</td>";
          html += "</tr>";
        }
        html += "</tbody></table><p><br></p>";

        document.execCommand("insertHTML", false, html);
        return;
      }

      if (cmd === "addRow") {
        if (!addTableRow(editor)) showToast("પહેલા ટેબલના કોઈ ખાનામાં ક્લિક કરો.", "error");
        return;
      }

      if (cmd === "delRow") {
        if (!deleteTableRow(editor)) showToast("છેલ્લી રો ડિલીટ ન થાય અથવા ટેબલ પસંદ નથી.", "error");
        return;
      }

      if (cmd === "addCol") {
        if (!addTableColumn(editor)) showToast("પહેલા ટેબલના કોઈ ખાનામાં ક્લિક કરો.", "error");
        return;
      }

      if (cmd === "delCol") {
        if (!deleteTableColumn(editor)) showToast("છેલ્લી કોલમ ડિલીટ ન થાય અથવા ટેબલ પસંદ નથી.", "error");
        return;
      }

      document.execCommand(cmd, false, null);
    });
  });
}

document.querySelectorAll(".rte-toolbar").forEach(bindRteToolbar);

function showToast(msg, type = "info") {
  statusToast.textContent = msg;
  statusToast.className = `alert alert-${type === "error" ? "error" : "info"} floating-toast no-print`;
  statusToast.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => statusToast.classList.add("hidden"), 3500);
}

const sabhaLabel = () => (currentSabha === "gramsabha" ? "ગ્રામસભા" : "સામાન્ય સભા");

function buildAttendanceSummaryText(att) {
  if (!att) return "";
  if (att.type === "gram") {
    return ` (હાજરી — પદાધિકારી: ${att.padadhikari || 0}, અધિકારી: ${att.adhikari || 0}, ગ્રામજનો: ${att.gramjano || 0}, કર્મચારી: ${att.karmchari || 0}; કોરમ: ${att.quorumMet ? "પૂર્ણ" : "અપૂર્ણ"})`;
  }
  return ` (હાજરી — કુલ સભ્યો: ${att.totalMembers || 0}, હાજર સભ્યો: ${att.presentMembers || 0}, જરૂરી 1/3: ${att.quorumRequired || 0}; કોરમ: ${att.quorumMet ? "પૂર્ણ" : "અપૂર્ણ"})`;
}

function buildPreambleText(m) {
  return `આથી આજ રોજ તારીખ ${m?.date || ""}, વાર ${m?.day || ""} અને સમય ${m?.time || ""} ના રોજ ${m?.chairRole || ""} ${m?.chairName || ""} ના અધ્યક્ષસ્થાને ${sabhaLabel()} યોજાય, જેમાં કોરમ થવાથી સભાની કાર્યવાહી શરૂ કરવામાં આવી.${buildAttendanceSummaryText(m?.attendance)}`;
}

function buildProposalSeconderLineHtml(t) {
  const proposer = (t?.proposer || "").trim();
  const seconder = (t?.seconder || "").trim();
  const parts = [];
  if (proposer) parts.push(`<strong>દરખાસ્ત મૂકનાર:</strong> ${escapeHtml(proposer)}`);
  if (seconder) parts.push(`<strong>ટેકો આપનાર:</strong> ${escapeHtml(seconder)}`);
  if (!parts.length) return "";
  return `<div style="font-size:13px;color:#1f2937;margin:8px 0 4px;">${parts.join(" &nbsp;|&nbsp; ")}</div>`;
}

// ---------- Voters pool & Approval quote ----------
function getVoterPool() {
  const pool = [];
  if (gpSarpanch) pool.push(`${gpSarpanch} (સરપંચશ્રી)`);
  for (const m of gpMembers) {
    if (m && !pool.includes(m)) pool.push(m);
  }
  return pool;
}

function formatApprovalQuote(t) {
  if (t.approvalType !== "majority") {
    return `"ઠરાવ સર્વાનુમતે મંજૂર"`;
  }
  if (currentSabha === "samanyasabha") {
    const forNames = Array.isArray(t.votesForNames) ? t.votesForNames : [];
    const againstNames = Array.isArray(t.votesAgainstNames) ? t.votesAgainstNames : [];
    const forCount = forNames.length || Number(t.votesFor || 0);
    const againstCount = againstNames.length || Number(t.votesAgainst || 0);
    const forText = forNames.length ? `${forCount} (${forNames.join(", ")})` : `${forCount}`;
    const againstText = againstNames.length ? `${againstCount} (${againstNames.join(", ")})` : `${againstCount}`;
    return `"ઠરાવ બહુમતીથી મંજૂર" (<span class="vote-for">▲ તરફેણ: ${escapeHtml(forText)}</span> | <span class="vote-against">▼ વિરુદ્ધ: ${escapeHtml(againstText)}</span>)`;
  }
  return `"ઠરાવ બહુમતીથી મંજૂર" (<span class="vote-for">▲ તરફેણ: ${Number(t.votesFor || 0)}</span> | <span class="vote-against">▼ વિરુદ્ધ: ${Number(t.votesAgainst || 0)}</span>)`;
}

function buildMajorityControlsHtml(t, approvalType) {
  if (approvalType !== "majority") return "";

  if (currentSabha !== "samanyasabha") {
    return `
      <label style="margin:0;">તરફેણમાં: <input type="number" min="0" data-edit-for="${escapeAttr(t.id)}" value="${Number(t.votesFor || 0)}" style="width:95px;display:inline-block;" /></label>
      <label style="margin:0;">વિરોધમાં: <input type="number" min="0" data-edit-against="${escapeAttr(t.id)}" value="${Number(t.votesAgainst || 0)}" style="width:95px;display:inline-block;" /></label>
    `;
  }

  const voters = getVoterPool();
  const forSet = new Set(t.votesForNames || []);
  const againstSet = new Set(t.votesAgainstNames || []);

  if (!voters.length) {
    return `<div class="alert alert-info" style="margin-top:8px;width:100%;">પહેલા ઉપર <strong>"સભ્યો યાદી"</strong> બટનમાંથી સરપંચશ્રી અને સભ્યોના નામ ઉમેરો.</div>`;
  }

  return `
    <div class="attendance-box" style="margin-top:8px;width:100%;">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
        <div>
          <strong class="vote-for">તરફેણમાં (નામ પસંદ કરો)</strong>
          ${voters.map((name) => `
            <label class="checkbox-row" style="margin:4px 0;">
              <input type="checkbox" data-vote-for="${escapeAttr(t.id)}" value="${escapeAttr(name)}" ${forSet.has(name) ? "checked" : ""} />
              <span>${escapeHtml(name)}</span>
            </label>`).join("")}
        </div>
        <div>
          <strong class="vote-against">વિરોધમાં (નામ પસંદ કરો)</strong>
          ${voters.map((name) => `
            <label class="checkbox-row" style="margin:4px 0;">
              <input type="checkbox" data-vote-against="${escapeAttr(t.id)}" value="${escapeAttr(name)}" ${againstSet.has(name) ? "checked" : ""} />
              <span>${escapeHtml(name)}</span>
            </label>`).join("")}
        </div>
      </div>
    </div>
  `;
}

function buildProposalAndVotingHtml(t, isEditing) {
  const proposer = t.proposer || "";
  const seconder = t.seconder || "";

  if (!isEditing) {
    return `
      ${buildProposalSeconderLineHtml(t)}
      <div class="approval-quote">${formatApprovalQuote(t)}</div>
    `;
  }

  const approvalType = t.approvalType || "unanimous";

  return `
    <div class="grid-2" style="margin-top:10px;">
      <div class="form-group" style="margin:0;">
        <label>દરખાસ્ત મૂકનારનું નામ</label>
        <input type="text" data-edit-proposer="${escapeAttr(t.id)}" value="${escapeAttr(proposer)}" />
      </div>
      <div class="form-group" style="margin:0;">
        <label>ટેકો આપનારનું નામ</label>
        <input type="text" data-edit-seconder="${escapeAttr(t.id)}" value="${escapeAttr(seconder)}" />
      </div>
    </div>
    <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;align-items:center;">
      <select data-edit-approval="${escapeAttr(t.id)}" style="width:auto;">
        <option value="unanimous" ${approvalType === "unanimous" ? "selected" : ""}>સર્વાનુમતે મંજૂર</option>
        <option value="majority" ${approvalType === "majority" ? "selected" : ""}>બહુમતીથી મંજૂર</option>
      </select>
      <div data-majority-box="${escapeAttr(t.id)}" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;width:100%;">
        ${buildMajorityControlsHtml(t, approvalType)}
      </div>
    </div>
  `;
}

// ---------- 5-Column Expenses Table + Live Total ----------
function cleanExpenseFooterNote(note = "") {
  return String(note).replace(/ઠરાવ\s*સર્વાનુમતે\s*મંજૂર\.?/g, "").replace(/ઠરાવ\s*બહુમતીથી\s*મંજૂર\.?/g, "").trim();
}

function calcExpensesTotal(list = []) {
  return (list || []).reduce((s, r) => s + Number(r.amount || 0), 0);
}

function buildExpensesTableHtml(t, isEditing = false) {
  if (t.type !== "expense") return "";
  const list = t.expenses || [];
  const rows = list.map((ex, idx) => `
    <tr>
      <td>${idx + 1}</td>
      <td>${isEditing ? `<input data-exp-detail="${escapeAttr(t.id)}:${idx}" value="${escapeAttr(ex.detail || "")}" placeholder="ખર્ચની વિગત" />` : escapeHtml(ex.detail || "")}</td>
      <td>${isEditing ? `<input data-exp-voucher="${escapeAttr(t.id)}:${idx}" value="${escapeAttr(ex.voucherNo || "")}" placeholder="વાઉચર નં." />` : escapeHtml(ex.voucherNo || "—")}</td>
      <td>${isEditing ? `<input data-exp-check="${escapeAttr(t.id)}:${idx}" value="${escapeAttr(ex.checkNo || "")}" placeholder="ચેક નં." />` : escapeHtml(ex.checkNo || "—")}</td>
      <td>${isEditing ? `<input type="number" step="0.01" data-exp-amt="${escapeAttr(t.id)}:${idx}" value="${Number(ex.amount || 0)}" />` : `₹${Number(ex.amount || 0).toLocaleString("en-IN")}`}</td>
    </tr>`).join("");
  const total = calcExpensesTotal(list);
  return `
    <table class="expense-table" data-exp-table="${escapeAttr(t.id)}">
      <thead>
        <tr>
          <th>ક્રમ</th>
          <th>ખર્ચની વિગત</th>
          <th>વાઉચર નંબર</th>
          <th>ચેક નંબર</th>
          <th>રકમ</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
      <tfoot>
        <tr>
          <td colspan="4" style="text-align:right;"><strong>કુલ ખર્ચ</strong></td>
          <td><strong data-exp-total="${escapeAttr(t.id)}">₹${total.toLocaleString("en-IN")}</strong></td>
        </tr>
      </tfoot>
    </table>
    ${isEditing ? `<button type="button" class="btn-secondary no-print" data-add-exp="${escapeAttr(t.id)}">+ ખર્ચ લીટી ઉમેરો</button>` : ""}
    <p style="margin-top:8px;">${escapeHtml(cleanExpenseFooterNote(t.footerNote || ""))}</p>
  `;
}

function bindLiveExpenseTotals() {
  tharavList.querySelectorAll("[data-exp-amt]").forEach((inp) => {
    inp.addEventListener("input", () => {
      const [tId] = inp.dataset.expAmt.split(":");
      let sum = 0;
      tharavList.querySelectorAll(`[data-exp-amt^="${CSS.escape(tId)}:"]`).forEach((el) => {
        sum += Number(el.value || 0);
      });
      const totalEl = tharavList.querySelector(`[data-exp-total="${CSS.escape(tId)}"]`);
      if (totalEl) totalEl.textContent = `₹${sum.toLocaleString("en-IN")}`;
    });
  });
}

function buildCopyCertificateFooterHtml() {
  return `
    <div class="copy-cert-footer">
      <div><strong>અસલ ઉપરથી નકલ કરેલ છે</strong></div>
      <div style="text-align:center;">
        <div class="dotted-sig"></div>
        <strong>નકલ કરનાર</strong>
      </div>
    </div>
  `;
}

function buildDefaultTharavs(sabhaType) {
  const base = [{
    id: "1", muddoNo: "1", tharavNo: "1", parentId: null, type: "normal", isDefault: true,
    muddoTitle: "ગત સભાની કાર્યવાહીનોંધ વંચાણે લેવા બાબત",
    detail: `આથી આજ રોજ મળેલ ${sabhaType === "gramsabha" ? "ગ્રામસભા" : "સામાન્ય સભા"}માં ગત સભાની કાર્યવાહી નોંધ વિગતે વંચાણે લેવામાં આવી જેમાં કોઈ પ્રશ્ન કે વાંધા-વિરોધ ના હોય આજની સભામાં ગત સભાની કાર્યવાહી નોંધને બહાલી આપવામાં આવે છે.`,
    proposer: "", seconder: "",
    approvalType: "unanimous", votesFor: 0, votesAgainst: 0, votesForNames: [], votesAgainstNames: [],
    cancelled: null, expenses: []
  }];
  if (sabhaType === "gramsabha") return base;
  return base.concat([{
    id: "2", muddoNo: "2", tharavNo: "2", parentId: null, type: "expense", isDefault: true,
    muddoTitle: "થયેલ ખર્ચો મંજૂર કરવા બાબત",
    detail: "આથી ગત સામાન્ય સભાથી લઈને આજની સામાન્ય સભા સુધી થયેલ નીચે મુજબના ખર્ચો વિગતવાર વંચાણે લેવામાં આવ્યા, જેમાં થયેલ ખર્ચો વ્યાજબી અને યોગ્ય હોય આજની સભામાં થયેલ ખર્ચો ચૂકવાણા માટે મંજૂર કરવામાં આવે છે.",
    footerNote: "ઉપરોક્ત તમામ ખર્ચો વિગતવાર ચર્ચા વિચારણાને અંતે મંજૂર કરવામાં આવે છે.",
    proposer: "", seconder: "",
    approvalType: "unanimous", votesFor: 0, votesAgainst: 0, votesForNames: [], votesAgainstNames: [],
    cancelled: null,
    expenses: [{ sr: 1, detail: "", voucherNo: "", checkNo: "", amount: 0 }]
  }]);
}

// Modals & Help
const openModal = (id) => document.getElementById(id)?.classList.remove("hidden");
const closeModal = (id) => document.getElementById(id)?.classList.add("hidden");
document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => closeModal(b.dataset.close)));
document.getElementById("btnHelpSupport").addEventListener("click", () => openModal("helpModal"));
document.getElementById("btnLogout").addEventListener("click", () => { sessionStorage.removeItem("tharav_session"); window.location.href = "index.html"; });
document.getElementById("btnInfoGuide")?.addEventListener("click", () => openModal("infoModal"));

document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) {
      backdrop.classList.add("hidden");
    }
  });
});

// ---------- Members & Sarpanch Management Modal ----------
function renderMembersModalList() {
  const box = document.getElementById("membersListContainer");
  if (!box) return;
  box.innerHTML = gpMembers.length
    ? gpMembers.map((name, i) => `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid #e2e8f0;">
          <span>${i + 1}. ${escapeHtml(name)}</span>
          <button type="button" class="btn-danger" data-del-member="${i}" style="padding:4px 10px;font-size:12px;">કાઢો</button>
        </div>`).join("")
    : `<div style="color:#6b7280;">હજુ કોઈ સભ્ય ઉમેરેલ નથી.</div>`;

  box.querySelectorAll("[data-del-member]").forEach((btn) => {
    btn.addEventListener("click", () => {
      gpMembers.splice(Number(btn.dataset.delMember), 1);
      renderMembersModalList();
    });
  });
}

document.getElementById("btnOpenMembersModal")?.addEventListener("click", async () => {
  const snap = await getDoc(doc(db, "panchayats", session.lgdCode));
  const data = snap.exists() ? snap.data() : {};
  gpSarpanch = data.sarpanchName || gpSarpanch || "";
  gpMembers = Array.isArray(data.members) ? [...data.members] : [...gpMembers];
  const sarpanchInp = document.getElementById("sarpanchNameInput");
  if (sarpanchInp) sarpanchInp.value = gpSarpanch;
  renderMembersModalList();
  openModal("membersModal");
});

document.getElementById("btnAddMemberItem")?.addEventListener("click", () => {
  const inp = document.getElementById("memberNewInput");
  const name = (inp?.value || "").trim();
  if (!name) return;
  gpMembers.push(name);
  inp.value = "";
  renderMembersModalList();
});

document.getElementById("btnSaveMembersList")?.addEventListener("click", async () => {
  gpSarpanch = (document.getElementById("sarpanchNameInput")?.value || "").trim();
  await setDoc(
    doc(db, "panchayats", session.lgdCode),
    { sarpanchName: gpSarpanch, members: gpMembers },
    { merge: true }
  );
  closeModal("membersModal");
  showToast("સરપંચશ્રી અને સભ્યોની યાદી સેવ થઈ.");
  if (currentMeetingId) {
    const cur = meetingsCache.find((m) => m.id === currentMeetingId);
    renderTharavs(cur?.status === "open");
  }
});

// Sabha tabs
document.getElementById("tabGramsabha").addEventListener("click", () => switchSabha("gramsabha"));
document.getElementById("tabSamanyasabha").addEventListener("click", () => switchSabha("samanyasabha"));

async function switchSabha(sabha) {
  currentSabha = sabha;
  editingId = null;
  document.getElementById("singleCopyPrintArea").innerHTML = "";
  document.getElementById("searchResultsSection").classList.add("hidden");
  closeModal("copyTharavModal");

  document.body.classList.toggle("theme-gramsabha", sabha === "gramsabha");
  document.body.classList.toggle("theme-samanyasabha", sabha === "samanyasabha");
  document.getElementById("tabGramsabha").classList.toggle("active", sabha === "gramsabha");
  document.getElementById("tabSamanyasabha").classList.toggle("active", sabha === "samanyasabha");
  await loadMeetingsForSabha();
}

function toggleAttendanceByType(meetingType) {
  const gramBox = document.getElementById("gramAttendanceBox");
  const samanyaBox = document.getElementById("samanyaAttendanceBox");
  gramBox?.classList.toggle("hidden", meetingType !== "gram");
  samanyaBox?.classList.toggle("hidden", meetingType !== "samanya");
  evaluateQuorum(meetingType);
}

function evaluateQuorum(meetingType) {
  if (meetingType === "gram") {
    const gramjano = Number(document.getElementById("attGramjano")?.value || 0);
    const ok = gramjano >= 50;
    const el = document.getElementById("gramQuorumStatus");
    if (el) {
      el.className = `alert ${ok ? "alert-info" : "alert-error"}`;
      el.textContent = ok
        ? `કોરમ પૂર્ણ છે (${gramjano} ગ્રામજનો હાજર — 50+ જરૂરી).`
        : `કોરમ અધૂરું છે (${gramjano} / 50 ગ્રામજનો હાજર).`;
    }
    return { met: ok, summary: `ગ્રામજનો: ${gramjano} (જરૂરી: 50)` };
  }

  const total = Number(document.getElementById("totalMembers")?.value || 0);
  const present = Number(document.getElementById("presentMembers")?.value || 0);
  const required = total > 0 ? Math.ceil(total / 3) : 0;
  const ok = total > 0 && present >= required;
  const el = document.getElementById("samanyaQuorumStatus");
  if (el) {
    el.className = `alert ${ok ? "alert-info" : "alert-error"}`;
    el.textContent = total > 0
      ? (ok
          ? `કોરમ પૂર્ણ છે (${present} / ${total} હાજર; 1/3 મુજબ ${required} જરૂરી).`
          : `કોરમ અધૂરું છે (${present} / ${total} હાજર; 1/3 મુજબ ${required} જરૂરી).`)
      : "કુલ સભ્યોની સંખ્યા દાખલ કરો.";
  }
  return { met: ok, required, summary: `હાજર: ${present}/${total} (1/3: ${required})` };
}

["attGramjano", "totalMembers", "presentMembers"].forEach((id) => {
  document.getElementById(id)?.addEventListener("input", () => {
    evaluateQuorum(currentSabha === "gramsabha" ? "gram" : "samanya");
  });
});

function buildAttendancePayload(meetingType) {
  if (meetingType === "gram") {
    const padadhikari = Number(document.getElementById("attPadadhikari")?.value || 0);
    const adhikari = Number(document.getElementById("attAdhikari")?.value || 0);
    const gramjano = Number(document.getElementById("attGramjano")?.value || 0);
    const karmchari = Number(document.getElementById("attKarmchari")?.value || 0);
    const quorum = evaluateQuorum("gram");
    return {
      type: "gram",
      padadhikari,
      adhikari,
      gramjano,
      karmchari,
      quorumMet: quorum.met,
      quorumRequired: 50
    };
  }

  const totalMembers = Number(document.getElementById("totalMembers")?.value || 0);
  const presentMembers = Number(document.getElementById("presentMembers")?.value || 0);
  const quorum = evaluateQuorum("samanya");
  return {
    type: "samanya",
    totalMembers,
    presentMembers,
    quorumMet: quorum.met,
    quorumRequired: quorum.required || 0
  };
}

// Template modal (Sabha-specific templates)
function openTemplateModalFor(targetId = null, preset = null) {
  templateTargetId = targetId;
  const templates = getTemplatesForCurrentSabha();
  const sel = document.getElementById("tplSelect");
  sel.innerHTML = templates.map((t) => `<option value="${escapeAttr(t.id)}">${escapeHtml(t.label)}</option>`).join("");
  if (preset) {
    document.getElementById("tplMuddoTitle").value = preset.muddoTitle || "";
    setEditorContentFromTemplate({ detail: preset.detail || "" });
  } else {
    sel.selectedIndex = 0;
    document.getElementById("tplMuddoTitle").value = templates[0]?.title || "નવો મુદ્દો";
    setEditorContentFromTemplate({ detail: templates[0]?.detail || "" });
  }
  document.getElementById("tplModalTitle").textContent = targetId
    ? `નમૂનામાંથી ઠરાવ બદલો (${sabhaLabel()})`
    : `નવો મુદ્દો / ઠરાવ નમૂનો પસંદ કરો (${sabhaLabel()})`;
  openModal("templateTharavModal");
}

document.getElementById("tplSelect").addEventListener("change", (e) => {
  const templates = getTemplatesForCurrentSabha();
  const tpl = templates.find((x) => x.id === e.target.value);
  if (!tpl) return;
  document.getElementById("tplMuddoTitle").value = tpl.title;
  setEditorContentFromTemplate(tpl);
});

document.getElementById("btnApplyTemplateTharav").addEventListener("click", () => {
  const title = document.getElementById("tplMuddoTitle").value.trim();
  const detailHtml = getSanitizedEditorHtml("tplDetailEditor").trim();
  const plainCheck = detailHtml.replace(/<[^>]*>/g, "&nbsp;").replace(/&nbsp;/g, "").trim();
  const detail = plainCheck ? detailHtml : "";
  if (!title) return showToast("મુદ્દાનું ટાઇટલ જરૂરી છે.", "error");

  if (templateTargetId) {
    const existing = tharavs.find((x) => x.id === templateTargetId);
    if (existing) { existing.muddoTitle = title; existing.detail = detail; editingId = existing.id; }
  } else {
    const mainNums = tharavs.filter((t) => !t.parentId).map((t) => parseInt(t.tharavNo, 10) || 0);
    const nextNo = String((mainNums.length ? Math.max(...mainNums) : 0) + 1);
    tharavs.push({
      id: nextNo, muddoNo: nextNo, tharavNo: nextNo, parentId: null, type: "normal", isDefault: false,
      muddoTitle: title, detail,
      proposer: "", seconder: "",
      approvalType: "unanimous", votesFor: 0, votesAgainst: 0, votesForNames: [], votesAgainstNames: [],
      cancelled: null, expenses: []
    });
    editingId = nextNo;
  }
  closeModal("templateTharavModal");
  renderTharavs(true);
});

// Initial setup & meetings
async function checkInitialSetup() {
  const snap = await getDoc(doc(db, "panchayats", session.lgdCode));
  const data = snap.exists() ? snap.data() : {};
  gpSarpanch = data.sarpanchName || "";
  gpMembers = Array.isArray(data.members) ? [...data.members] : [];
  if (!data.setupStartDate) {
    document.getElementById("setupGpName").value = `${session.name} ગ્રામ પંચાયત`;
    openModal("setupModal");
  } else {
    session.setupStartDate = data.setupStartDate;
  }
}

document.getElementById("btnSaveSetup").addEventListener("click", async () => {
  const startDate = document.getElementById("setupStartDate").value;
  if (!startDate) return showToast("શરૂઆતની તારીખ પસંદ કરો.", "error");
  await setDoc(doc(db, "panchayats", session.lgdCode), { setupStartDate: startDate }, { merge: true });
  session.setupStartDate = startDate;
  closeModal("setupModal");
  await loadMeetingsForSabha();
});

async function loadMeetingsForSabha() {
  const yearsSet = new Set([String(new Date().getFullYear())]);
  if (session.setupStartDate) yearsSet.add(session.setupStartDate.slice(0, 4));
  meetingsCache = [];
  for (const yr of Array.from(yearsSet)) {
    const snap = await getDocs(query(collection(db, "panchayats", session.lgdCode, currentSabha, yr, "meetings"), orderBy("date", "desc")));
    snap.forEach((d) => meetingsCache.push({ id: d.id, year: yr, ...d.data() }));
  }
  const allYears = Array.from(new Set(meetingsCache.map((m) => m.year).concat(Array.from(yearsSet)))).sort().reverse();
  filterYear.innerHTML = '<option value="">વર્ષ પસંદ કરો</option>' + allYears.map((y) => `<option value="${y}">${y}</option>`).join("");
  const openM = meetingsCache.find((m) => m.status === "open");
  if (openM) {
    currentYear = openM.year; filterYear.value = currentYear;
    populateMeetingDropdown(currentYear, openM.id);
    await selectMeeting(openM.year, openM.id);
  } else {
    currentMeetingId = ""; filterMeeting.disabled = true;
    meetingSection.classList.add("hidden"); emptyState.classList.remove("hidden");
  }
}

function populateMeetingDropdown(year, selectedId = "") {
  const list = meetingsCache.filter((m) => m.year === year);
  filterMeeting.innerHTML = '<option value="">સભા તારીખ પસંદ કરો</option>' + list.map((m) => `<option value="${m.id}">${m.date} (${m.status === "open" ? "ચાલુ" : "બંધ"})</option>`).join("");
  filterMeeting.disabled = list.length === 0;
  if (selectedId) filterMeeting.value = selectedId;
}

filterYear.addEventListener("change", () => { currentYear = filterYear.value; populateMeetingDropdown(currentYear); });
filterMeeting.addEventListener("change", () => { if (currentYear && filterMeeting.value) selectMeeting(currentYear, filterMeeting.value); });

async function selectMeeting(year, meetingId) {
  currentYear = year; currentMeetingId = meetingId;
  const meeting = meetingsCache.find((m) => m.year === year && m.id === meetingId);
  if (!meeting) return;
  emptyState.classList.add("hidden"); meetingSection.classList.remove("hidden"); editingId = null;
  const isOpen = meeting.status === "open";
  meetingBanner.innerHTML = `<div><strong>${escapeHtml(sabhaLabel())}</strong> — તારીખ: <strong>${escapeHtml(meeting.date)}</strong> (${escapeHtml(meeting.day)}, ${escapeHtml(meeting.time)})<br/>અધ્યક્ષ: <strong>${escapeHtml(meeting.chairRole)} — ${escapeHtml(meeting.chairName)}</strong><br/><small style="color:#4b5563;">${escapeHtml(buildAttendanceSummaryText(meeting.attendance).replace(/^\s*\(|\)$/g, ""))}</small></div><span class="badge ${isOpen ? "badge-open" : "badge-closed"}">${isOpen ? "ખુલ્લી સભા" : "બંધ સભા"}</span>`;
  document.getElementById("printPreamble").innerHTML = `<div class="print-gp-header"><strong>${escapeHtml(session.name)} ગ્રામ પંચાયત</strong><br/>તા. ${escapeHtml(session.taluka)}, જિ. ${escapeHtml(session.district)}</div><div class="print-copy-heading">તારીખ ${escapeHtml(meeting.date)} ની ${escapeHtml(sabhaLabel())}ની કાર્યવાહી નોંધ</div><p>${escapeHtml(buildPreambleText(meeting))}</p>`;
  document.getElementById("btnAddTharav").disabled = !isOpen;
  document.getElementById("btnSaveAll").disabled = !isOpen;
  document.getElementById("btnFloatingSave").disabled = !isOpen;
  document.getElementById("btnCloseCurrentMeeting").disabled = !isOpen;
  const thSnap = await getDocs(collection(db, "panchayats", session.lgdCode, currentSabha, year, "meetings", meetingId, "tharavs"));
  tharavs = thSnap.docs.map((d) => ({ id: d.data().id || d.id, ...d.data() }));
  tharavs.sort((a, b) => String(a.tharavNo).localeCompare(String(b.tharavNo), undefined, { numeric: true }));
  renderTharavs(isOpen);
}

function renderTharavs(isOpen) {
  tharavList.innerHTML = "";
  tharavs.forEach((t) => {
    const isCancelled = Boolean(t.cancelled);
    const isEditing = isOpen && editingId === t.id;
    const box = document.createElement("div");
    box.className = `tharav-box ${t.parentId ? "sub-tharav" : ""} ${isCancelled ? "cancelled-overlay" : ""}`;
    box.innerHTML = `
      <div class="tharav-header">
        <div>
          <strong>મુદ્દા નં. ${escapeHtml(t.muddoNo)}</strong> — ${isEditing ? `<input data-edit-title="${escapeAttr(t.id)}" value="${escapeAttr(t.muddoTitle)}" style="display:inline-block;width:300px;" />` : escapeHtml(t.muddoTitle)}
          <div style="font-size:13px;color:#374151;">ઠરાવ નં. <strong>${escapeHtml(t.tharavNo)}</strong></div>
        </div>
        <div class="tharav-actions no-print">
          ${isOpen ? `<button type="button" data-edit="${escapeAttr(t.id)}">✏️ એડિટ</button>` : ""}
          ${isOpen ? `<button type="button" class="btn-secondary" data-tpl="${escapeAttr(t.id)}">📄 નમૂનો</button>` : ""}
          ${isOpen && !t.parentId ? `<button type="button" class="btn-primary" data-sub="${escapeAttr(t.id)}">+ સબ-ઠરાવ</button>` : ""}
          ${isOpen ? `<button type="button" class="btn-danger" data-delete-tharav="${escapeAttr(t.id)}">🗑️ ડિલીટ</button>` : ""}
          ${!isOpen && !isCancelled ? `<button type="button" class="btn-warning" data-cancel-closed="${escapeAttr(t.tharavNo)}">રદ કરો</button>` : ""}
          <button type="button" class="btn-secondary" data-copy-single="${escapeAttr(t.tharavNo)}">ઠરાવની નકલ</button>
        </div>
      </div>
      <div>
        ${isEditing ? `
          <div class="rte-toolbar" data-target="editDetail_${escapeAttr(t.id)}">
            <button type="button" class="rte-btn" data-cmd="bold"><b>B</b></button>
            <button type="button" class="rte-btn" data-cmd="italic"><i>I</i></button>
            <button type="button" class="rte-btn" data-cmd="underline"><u>U</u></button>
            <button type="button" class="rte-btn" data-cmd="justifyLeft">≡ Left</button>
            <button type="button" class="rte-btn" data-cmd="justifyCenter">≡ Center</button>
            <button type="button" class="rte-btn" data-cmd="justifyRight">≡ Right</button>
            <button type="button" class="rte-btn" data-cmd="insertTable">⊞ ટેબલ</button>
            <button type="button" class="rte-btn" data-cmd="addRow">+ Row</button>
            <button type="button" class="rte-btn" data-cmd="delRow">- Row</button>
            <button type="button" class="rte-btn" data-cmd="addCol">+ Col</button>
            <button type="button" class="rte-btn" data-cmd="delCol">- Col</button>
            <button type="button" class="rte-btn" data-cmd="removeFormat">Clear</button>
          </div>
          <div id="editDetail_${escapeAttr(t.id)}" contenteditable="true" class="rte-editor" data-edit-detail="${escapeAttr(t.id)}">${renderRichOrPlainHtml(t.detail)}</div>
        ` : `<div class="tharav-rich-detail" style="margin:0 0 8px;">${renderRichOrPlainHtml(t.detail)}</div>`}
        ${buildExpensesTableHtml(t, isEditing)}
        ${buildProposalAndVotingHtml(t, isEditing)}
        ${buildCancelledStampHtml(t)}
      </div>
    `;
    tharavList.appendChild(box);
  });
  tharavList.querySelectorAll(".rte-toolbar").forEach(bindRteToolbar);
  bindLiveExpenseTotals();
  bindTharavEvents(isOpen);
}

function buildCancelledStampHtml(t) {
  if (!t?.cancelled) return "";
  const refText = t.cancelled.byRefNo
    ? ` (ઠરાવ નં. ${escapeHtml(t.cancelled.byRefNo)} મુજબ)`
    : "";
  const reasonText = (t.cancelled.reason || "").trim();
  const reasonHtml = reasonText
    ? `<div style="font-size:14px;font-weight:600;margin-top:4px;color:#7f1d1d;">કારણ / નોંધ: ${escapeHtml(reasonText)}</div>`
    : "";
  return `<div class="cancelled-stamp">ઠરાવ રદ કરેલ છે${refText}${reasonHtml}</div>`;
}

function bindTharavEvents(isOpen) {
  tharavList.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => { editingId = editingId === b.dataset.edit ? null : b.dataset.edit; renderTharavs(isOpen); }));
  tharavList.querySelectorAll("[data-tpl]").forEach((b) => b.addEventListener("click", () => { const t = tharavs.find((x) => x.id === b.dataset.tpl); if (t) openTemplateModalFor(t.id, t); }));
  tharavList.querySelectorAll("[data-add-exp]").forEach((b) => b.addEventListener("click", () => {
    const t = tharavs.find((x) => x.id === b.dataset.addExp);
    if (!t) return;
    t.expenses = t.expenses || [];
    t.expenses.push({ sr: t.expenses.length + 1, detail: "", voucherNo: "", checkNo: "", amount: 0 });
    renderTharavs(isOpen);
  }));
  tharavList.querySelectorAll("[data-sub]").forEach((b) => b.addEventListener("click", () => {
    const parent = tharavs.find((x) => x.id === b.dataset.sub); if (!parent) return;
    const nextSubNo = `${parent.tharavNo}/${tharavs.filter((x) => x.parentId === parent.id).length + 1}`;
    tharavs.push({
      id: nextSubNo, muddoNo: nextSubNo, tharavNo: nextSubNo, parentId: parent.id, type: "normal", isDefault: false,
      muddoTitle: "પેટા-મુદ્દો", detail: "",
      proposer: "", seconder: "",
      approvalType: "unanimous", votesFor: 0, votesAgainst: 0, votesForNames: [], votesAgainstNames: [],
      cancelled: null, expenses: []
    });
    tharavs.sort((a, b2) => String(a.tharavNo).localeCompare(String(b2.tharavNo), undefined, { numeric: true }));
    editingId = nextSubNo; renderTharavs(isOpen);
  }));
  tharavList.querySelectorAll("[data-delete-tharav]").forEach((b) => b.addEventListener("click", async () => {
    if (!confirm(`શું તમે ખરેખર ઠરાવ નં. ${b.dataset.deleteTharav} ડિલીટ કરવા માંગો છો?`)) return;
    tharavs = tharavs.filter((x) => x.id !== b.dataset.deleteTharav);
    await saveCurrentMeetingTharavs();
  }));
  tharavList.querySelectorAll("[data-cancel-closed]").forEach((b) => b.addEventListener("click", () => { document.getElementById("cancelTargetNo").value = b.dataset.cancelClosed; openModal("cancelTharavModal"); }));
  tharavList.querySelectorAll("[data-copy-single]").forEach((b) => b.addEventListener("click", () => openCopyModalFor(currentYear, currentMeetingId, b.dataset.copySingle)));

  // Toggle majority voter/count UI immediately when approvalType changes
  tharavList.querySelectorAll("[data-edit-approval]").forEach((sel) => {
    sel.addEventListener("change", () => {
      const tId = sel.dataset.editApproval;
      const t = tharavs.find((x) => x.id === tId);
      const box = tharavList.querySelector(`[data-majority-box="${CSS.escape(tId)}"]`);
      if (!t || !box) return;
      t.approvalType = sel.value;
      if (sel.value !== "majority") {
        t.votesFor = 0;
        t.votesAgainst = 0;
        t.votesForNames = [];
        t.votesAgainstNames = [];
      }
      box.innerHTML = buildMajorityControlsHtml(t, sel.value);
      bindVoteMutualExclusion(tId);
    });
  });

  tharavList.querySelectorAll("[data-edit-approval]").forEach((sel) => {
    bindVoteMutualExclusion(sel.dataset.editApproval);
  });
}

function bindVoteMutualExclusion(tId) {
  tharavList.querySelectorAll(`[data-vote-for="${CSS.escape(tId)}"]`).forEach((cb) => {
    cb.addEventListener("change", () => {
      if (!cb.checked) return;
      const opp = tharavList.querySelector(`[data-vote-against="${CSS.escape(tId)}"][value="${CSS.escape(cb.value)}"]`);
      if (opp) opp.checked = false;
    });
  });
  tharavList.querySelectorAll(`[data-vote-against="${CSS.escape(tId)}"]`).forEach((cb) => {
    cb.addEventListener("change", () => {
      if (!cb.checked) return;
      const opp = tharavList.querySelector(`[data-vote-for="${CSS.escape(tId)}"][value="${CSS.escape(cb.value)}"]`);
      if (opp) opp.checked = false;
    });
  });
}

function collectEditsIntoState() {
  tharavs.forEach((t) => {
    const ti = document.querySelector(`[data-edit-title="${CSS.escape(t.id)}"]`);
    const de = document.querySelector(`[data-edit-detail="${CSS.escape(t.id)}"]`);
    if (ti) t.muddoTitle = ti.value;
    if (de) t.detail = de.tagName === "TEXTAREA" ? de.value : sanitizeRichHtml(de.innerHTML);

    const pr = document.querySelector(`[data-edit-proposer="${CSS.escape(t.id)}"]`);
    const se = document.querySelector(`[data-edit-seconder="${CSS.escape(t.id)}"]`);
    if (pr) t.proposer = pr.value.trim();
    if (se) t.seconder = se.value.trim();

    const ap = document.querySelector(`[data-edit-approval="${CSS.escape(t.id)}"]`);
    if (ap) t.approvalType = ap.value;

    if (t.approvalType !== "majority") {
      t.votesFor = 0;
      t.votesAgainst = 0;
      t.votesForNames = [];
      t.votesAgainstNames = [];
    } else if (currentSabha === "samanyasabha") {
      const forBox = document.querySelector(`[data-vote-for="${CSS.escape(t.id)}"]`);
      if (forBox) {
        const forNames = [...document.querySelectorAll(`[data-vote-for="${CSS.escape(t.id)}"]:checked`)].map((el) => el.value);
        const againstNames = [...document.querySelectorAll(`[data-vote-against="${CSS.escape(t.id)}"]:checked`)].map((el) => el.value);
        t.votesForNames = forNames;
        t.votesAgainstNames = againstNames;
        t.votesFor = forNames.length;
        t.votesAgainst = againstNames.length;
      }
    } else {
      const fo = document.querySelector(`[data-edit-for="${CSS.escape(t.id)}"]`);
      const ag = document.querySelector(`[data-edit-against="${CSS.escape(t.id)}"]`);
      if (fo) t.votesFor = Number(fo.value || 0);
      if (ag) t.votesAgainst = Number(ag.value || 0);
      t.votesForNames = [];
      t.votesAgainstNames = [];
    }

    if (t.type === "expense" && Array.isArray(t.expenses)) {
      t.expenses.forEach((ex, idx) => {
        const dEl = document.querySelector(`[data-exp-detail="${CSS.escape(t.id)}:${idx}"]`);
        const vEl = document.querySelector(`[data-exp-voucher="${CSS.escape(t.id)}:${idx}"]`);
        const cEl = document.querySelector(`[data-exp-check="${CSS.escape(t.id)}:${idx}"]`);
        const aEl = document.querySelector(`[data-exp-amt="${CSS.escape(t.id)}:${idx}"]`);
        if (dEl) ex.detail = dEl.value;
        if (vEl) ex.voucherNo = vEl.value.trim();
        if (cEl) ex.checkNo = cEl.value.trim();
        if (aEl) ex.amount = Number(aEl.value || 0);
      });
    }
  });
}

document.getElementById("btnAddTharav").addEventListener("click", () => { collectEditsIntoState(); openTemplateModalFor(null); });
document.getElementById("btnSaveAll").addEventListener("click", saveCurrentMeetingTharavs);
document.getElementById("btnFloatingSave").addEventListener("click", saveCurrentMeetingTharavs);

async function saveCurrentMeetingTharavs() {
  if (!currentMeetingId || !currentYear) return showToast("પહેલા સભા પસંદ કરો.", "error");
  collectEditsIntoState();
  for (const t of tharavs) {
    await setDoc(doc(db, "panchayats", session.lgdCode, currentSabha, currentYear, "meetings", currentMeetingId, "tharavs", docSafeId(t.id)), { ...t, updatedAt: serverTimestamp() });
  }
  editingId = null;
  showToast("Successfully saved");
  const cur = meetingsCache.find((m) => m.id === currentMeetingId);
  renderTharavs(cur?.status === "open");
}

// New & Close meeting
function openNewMeetingWithAttendance() {
  toggleAttendanceByType(currentSabha === "gramsabha" ? "gram" : "samanya");
  openModal("newMeetingModal");
}

function handleNewMeetingClick() {
  const openM = meetingsCache.find((m) => m.status === "open");
  if (openM) {
    pendingNewMeetingAfterClose = true;
    const chk = document.getElementById("confirmCloseCheck");
    if (chk) chk.checked = false;
    document.getElementById("closeMeetingInfo").textContent = `સભા: ${openM.date} (${openM.chairRole} ${openM.chairName})`;
    document.getElementById("lastTharavPreview").textContent = tharavs.length ? `ઠરાવ નં. ${tharavs[tharavs.length - 1].tharavNo}: ${tharavs[tharavs.length - 1].muddoTitle}` : "કોઈ ઠરાવ નથી";
    openModal("closeMeetingModal");
  } else {
    openNewMeetingWithAttendance();
  }
}

document.getElementById("btnNewMeeting").addEventListener("click", handleNewMeetingClick);
document.getElementById("btnEmptyNewMeeting").addEventListener("click", handleNewMeetingClick);
document.getElementById("btnCloseCurrentMeeting").addEventListener("click", () => {
  pendingNewMeetingAfterClose = false;
  const chk = document.getElementById("confirmCloseCheck");
  if (chk) chk.checked = false;
  openModal("closeMeetingModal");
});

document.getElementById("btnConfirmCloseMeeting").addEventListener("click", async () => {
  const chk = document.getElementById("confirmCloseCheck");
  if (chk && !chk.checked) {
    return showToast("સભા બંધ કરતા પહેલા કન્ફર્મેશન ચેકબોક્સ પર ટીક કરો.", "error");
  }
  const openM = meetingsCache.find((m) => m.status === "open");
  if (!openM) return;
  await saveCurrentMeetingTharavs();
  await setDoc(doc(db, "panchayats", session.lgdCode, currentSabha, openM.year, "meetings", openM.id), { status: "closed", closedAt: serverTimestamp() }, { merge: true });
  closeModal("closeMeetingModal");
  if (pendingNewMeetingAfterClose) {
    pendingNewMeetingAfterClose = false;
    openNewMeetingWithAttendance();
  } else {
    await loadMeetingsForSabha();
  }
});

document.getElementById("newMeetingForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const meetingType = currentSabha === "gramsabha" ? "gram" : "samanya";
  const attendance = buildAttendancePayload(meetingType);

  if (!attendance.quorumMet) {
    const proceed = window.confirm("કોરમ પૂર્ણ થયેલ નથી. શું તમે કોરમની નોંધ સાથે સભા બનાવવા માંગો છો?");
    if (!proceed) return;
  }

  const date = document.getElementById("mtgDate").value;
  const year = date.slice(0, 4);
  const meetingId = `mtg_${Date.now()}`;
  await setDoc(doc(db, "panchayats", session.lgdCode, currentSabha, year, "meetings", meetingId), {
    date,
    day: document.getElementById("mtgDay").value,
    time: document.getElementById("mtgTime").value,
    chairRole: document.getElementById("mtgChairRole").value,
    chairName: document.getElementById("mtgChairName").value.trim(),
    attendance,
    status: "open",
    createdAt: serverTimestamp()
  });
  for (const d of buildDefaultTharavs(currentSabha)) {
    await setDoc(doc(db, "panchayats", session.lgdCode, currentSabha, year, "meetings", meetingId, "tharavs", docSafeId(d.id)), d);
  }
  closeModal("newMeetingModal");
  e.target.reset();
  await loadMeetingsForSabha();
  showToast("સેવ સક્સેસફુલી");
});

document.getElementById("cancelTharavForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const targetNo = document.getElementById("cancelTargetNo").value.trim();
  const byRefNo = document.getElementById("cancelByRefNo").value.trim();
  if (!confirm(`શું તમે ખરેખર ઠરાવ નં. ${targetNo} ને ઠરાવ નં. ${byRefNo} ના સંદર્ભે રદ કરવા માંગો છો?`)) return;
  const target = tharavs.find((t) => String(t.tharavNo) === targetNo);
  if (!target) return showToast("ઠરાવ મળ્યો નથી.", "error");
  target.cancelled = { byRefNo, reason: document.getElementById("cancelReason").value.trim(), cancelledAt: new Date().toISOString() };
  await setDoc(doc(db, "panchayats", session.lgdCode, currentSabha, currentYear, "meetings", currentMeetingId, "tharavs", docSafeId(target.id)), { ...target, updatedAt: serverTimestamp() });
  closeModal("cancelTharavModal");
  const cur = meetingsCache.find((m) => m.id === currentMeetingId);
  renderTharavs(cur?.status === "open");
  showToast("સેવ સક્સેસફુલી");
});

// Search
document.getElementById("btnSearch").addEventListener("click", async () => {
  const q = document.getElementById("globalSearch").value.trim().toLowerCase();
  const resSec = document.getElementById("searchResultsSection");
  if (!q) return resSec.classList.add("hidden");
  const matches = [];
  for (const m of meetingsCache) {
    const snap = await getDocs(collection(db, "panchayats", session.lgdCode, currentSabha, m.year, "meetings", m.id, "tharavs"));
    snap.forEach((d) => { const t = d.data(); if ((t.muddoTitle + " " + t.detail + " " + t.tharavNo).toLowerCase().includes(q)) matches.push({ year: m.year, date: m.date, tharavNo: t.tharavNo, title: t.muddoTitle }); });
  }
  resSec.innerHTML = matches.length ? `<strong>સર્ચ પરિણામો (${matches.length}):</strong><ul>` + matches.map((x) => `<li>${x.date} (${x.year}) — ઠરાવ નં. <strong>${x.tharavNo}</strong>: ${escapeHtml(x.title)}</li>`).join("") + `</ul>` : "કોઈ ઠરાવ મળ્યો નથી.";
  resSec.classList.remove("hidden");
});

// Copy & Print (includes expenses table + proposer/seconder + signature footer)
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
document.getElementById("btnOpenCopyModal").addEventListener("click", () => openCopyModalFor(currentYear, currentMeetingId, ""));
document.getElementById("copyYear").addEventListener("change", async () => { const list = meetingsCache.filter((m) => m.year === document.getElementById("copyYear").value); document.getElementById("copyMeetingId").innerHTML = list.map((m) => `<option value="${m.id}">${m.date}</option>`).join(""); await renderCopyPreview(); });
document.getElementById("copyMeetingId").addEventListener("change", renderCopyPreview);
document.getElementById("copyTharavNo").addEventListener("input", renderCopyPreview);

document.getElementById("btnPrintCopy").addEventListener("click", () => {
  const area = document.getElementById("singleCopyPrintArea");
  area.innerHTML = document.getElementById("copyPreview").innerHTML;
  document.body.classList.add("printing-single-copy");
  window.print();
  setTimeout(() => document.body.classList.remove("printing-single-copy"), 500);
});
document.getElementById("btnPrintMeeting").addEventListener("click", () => {
  document.getElementById("singleCopyPrintArea").innerHTML = "";
  document.body.classList.remove("printing-single-copy");
  window.print();
});
window.addEventListener("afterprint", () => {
  document.body.classList.remove("printing-single-copy");
});
async function renderCopyPreview() {
  const y = document.getElementById("copyYear").value;
  const mId = document.getElementById("copyMeetingId").value;
  const no = document.getElementById("copyTharavNo").value.trim();
  const prev = document.getElementById("copyPreview");
  if (!y || !mId || !no) return (prev.innerHTML = "તારીખ અને ઠરાવ નંબર પસંદ કરો.");
  const snap = await getDocs(collection(db, "panchayats", session.lgdCode, currentSabha, y, "meetings", mId, "tharavs"));
  const found = snap.docs.map((d) => d.data()).find((t) => String(t.tharavNo) === no);
  if (!found) return (prev.innerHTML = "ઠરાવ મળ્યો નથી.");
  const m = meetingsCache.find((x) => x.id === mId);
  prev.innerHTML = `
    <div class="print-gp-header print-gp-header--with-logo">
      <img src="logo.png" alt="ગ્રામ પંચાયત લોગો" class="print-gp-logo" width="64" height="64" />
      <div class="print-gp-header-text">
        <strong>${escapeHtml(session.name)} ગ્રામ પંચાયત</strong><br/>
        તા. ${escapeHtml(session.taluka)}, જિ. ${escapeHtml(session.district)}
      </div>
    </div>
    <div class="print-copy-heading">
      તારીખ ${escapeHtml(m?.date || "")} ની ${escapeHtml(sabhaLabel())}ના ઠરાવ નંબર ${escapeHtml(found.tharavNo)} ની નકલ
    </div>
    <p style="font-size:13px;">${escapeHtml(buildPreambleText(m))}</p>
    <p><strong>મુદ્દા નં. ${escapeHtml(found.muddoNo)}:</strong> ${escapeHtml(found.muddoTitle)}</p>
    <div><strong>ઠરાવ નં. ${escapeHtml(found.tharavNo)}:</strong> ${renderRichOrPlainHtml(found.detail)}</div>
    ${buildProposalSeconderLineHtml(found)}
    ${buildExpensesTableHtml(found, false)}
    <div class="approval-quote">${formatApprovalQuote(found)}</div>
    ${buildCancelledStampHtml(found)}
    ${buildCopyCertificateFooterHtml()}
  `;
}

(async () => {
  if (!session.lgdCode) return;
  await checkInitialSetup();
  await switchSabha("gramsabha");
})();
