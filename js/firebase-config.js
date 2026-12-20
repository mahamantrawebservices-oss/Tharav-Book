// js/firebase-config.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// તમારા Firebase Project ના સાચા config મૂકો
const firebaseConfig = {
  apiKey: "AIzaSyCxjoPVDCfrZl-Ul3VsmR_qi_1IgH8D2OI",
  authDomain: "tharavbook.firebaseapp.com",
  projectId: "tharavbook",
  storageBucket: "tharavbook.firebasestorage.app",
  messagingSenderId: "631869995579",
  appId: "1:631869995579:web:ae91235fe657c355843a1e",
  measurementId: "G-YCN1TYVQ2T"
};

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
