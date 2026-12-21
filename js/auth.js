// js/auth.js
import { db } from "./firebase-config.js";
import {
  doc,
  getDoc,
  setDoc,
  addDoc,
  collection,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

initLocationDropdowns("regDistrict", "regTaluka", "regPanchayat");

const tabButtons = document.querySelectorAll(".tab-btn");
const forms = {
  login: document.getElementById("loginForm"),
  register: document.getElementById("registerForm"),
  forgot: document.getElementById("forgotForm")
};
const msgBox = document.getElementById("authMessage");

function showMessage(text, type = "info") {
  msgBox.textContent = text;
  msgBox.className = `alert alert-${type === "error" ? "error" : "info"}`;
  msgBox.classList.remove("hidden");
}

tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.tab;
    tabButtons.forEach((b) => b.classList.toggle("active", b === btn));
    Object.entries(forms).forEach(([key, form]) => {
      form.classList.toggle("hidden", key !== target);
    });
    msgBox.classList.add("hidden");
  });
});

// SHA-256 hash helper (passkey comparison માટે)
async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// Login: માત્ર LGD કોડ + Passkey
forms.login.addEventListener("submit", async (e) => {
  e.preventDefault();
  const lgdCode = document.getElementById("loginLgd").value.trim();
  const passkey = document.getElementById("loginPasskey").value.trim();

  try {
    const snap = await getDoc(doc(db, "panchayats", lgdCode));
    if (!snap.exists()) {
      return showMessage("આ LGD કોડ માટે કોઈ ગ્રામ પંચાયત નોંધાયેલ નથી.", "error");
    }
    const data = snap.data();
    if (data.status !== "active") {
      return showMessage(
        data.status === "pending"
          ? "તમારી રજીસ્ટ્રેશન રિક્વેસ્ટ હજુ એડમિન એપ્રોવલની રાહમાં છે."
          : "તમારી ગ્રામ પંચાયતનો એક્સેસ બંધ કરવામાં આવેલ છે.",
        "error"
      );
    }
    const inputHash = await sha256(passkey);
    if (inputHash !== data.passkeyHash) {
      return showMessage("પાસકી ખોટી છે. કૃપા કરીને ફરી પ્રયાસ કરો.", "error");
    }

    sessionStorage.setItem(
      "tharav_session",
      JSON.stringify({
        lgdCode: data.lgdCode,
        name: data.name,
        district: data.district,
        taluka: data.taluka,
        email: data.email,
        setupStartDate: data.setupStartDate || ""
      })
    );
    window.location.href = "dashboard.html";
  } catch (err) {
    showMessage("લોગિન દરમિયાન ભૂલ આવી: " + err.message, "error");
  }
});

// Registration Request
forms.register.addEventListener("submit", async (e) => {
  e.preventDefault();

  const district = document.getElementById("regDistrict").value.trim();
  const taluka = document.getElementById("regTaluka").value.trim();
  const gpEl = document.getElementById("regPanchayat");
  const customGpEl = document.getElementById("regPanchayatCustom");

  const rawName =
    gpEl?.tagName === "SELECT" && gpEl.value === "__OTHER__"
      ? (customGpEl?.value || "")
      : (gpEl?.value || "");
  const name = rawName.trim();

  const lgdCode = document.getElementById("regLgd").value.trim();
  const email = document.getElementById("regEmail").value.trim();

  if (!district || !taluka) {
    return showMessage("કૃપા કરીને જિલ્લો અને તાલુકો પસંદ કરો.", "error");
  }
  if (!name) {
    return showMessage("કૃપા કરીને ગ્રામ પંચાયતનું નામ લખો.", "error");
  }
  if (!lgdCode || !email) {
    return showMessage("કૃપા કરીને LGD કોડ અને ઈમેલ આઈડી લખો.", "error");
  }

  try {
    const existing = await getDoc(doc(db, "panchayats", lgdCode));
    if (existing.exists()) {
      return showMessage("આ LGD કોડ પહેલેથી રજીસ્ટર્ડ છે.", "error");
    }

    await setDoc(doc(db, "panchayats", lgdCode), {
      district,
      taluka,
      name,
      lgdCode,
      email,
      status: "pending",
      passkeyHash: "",
      setupStartDate: "",
      createdAt: serverTimestamp()
    });

    forms.register.reset();
    customGpEl?.classList.add("hidden");
    showMessage(
      "રજીસ્ટ્રેશન રિક્વેસ્ટ સફળતાપૂર્વક મોકલાઈ ગઈ છે. એડમિન એપ્રોવલ પછી તમને પાસકી મળશે.",
      "info"
    );
  } catch (err) {
    showMessage("રજીસ્ટ્રેશન ભૂલ: " + err.message, "error");
  }
});
// Forget Passkey Request
forms.forgot.addEventListener("submit", async (e) => {
  e.preventDefault();
  const lgdCode = document.getElementById("forgotLgd").value.trim();
  const email = document.getElementById("forgotEmail").value.trim();

  try {
    await addDoc(collection(db, "requests"), {
      type: "forgot_passkey",
      lgdCode,
      email,
      status: "pending",
      createdAt: serverTimestamp()
    });
    forms.forgot.reset();
    showMessage(
      "નવી પાસકી માટેની રિક્વેસ્ટ એડમિનને મોકલી દેવામાં આવી છે. તમારા ઈમેલ પર નવી પાસકી મળશે.",
      "info"
    );
  } catch (err) {
    showMessage("રિક્વેસ્ટ મોકલવામાં ભૂલ: " + err.message, "error");
  }
});
