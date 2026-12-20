// શરૂઆત માટે સેમ્પલ ડેટા — GitHub પર તમે ગુજરાતના બધા જિલ્લા/તાલુકા/પંચાયતો અહીં ઉમેરી શકશો
const LOCATION_DATA = {
  "આણંદ": {
    "ખંભાત": ["વાડોલા", "નગરા", "કાણીસા", "રાલજ"],
    "આણંદ": ["કરમસદ", "મોગરી", "ગામડી"]
  },
  "અમદાવાદ": {
    "દસ્ક્રોઈ": ["અસલાલી", "બારેજડી", "હાથીજણ"],
    "સાણંદ": ["ચાંગોદર", "મોડાસર"]
  }
};

function initLocationDropdowns(districtId, talukaId, panchayatId) {
  const districtSel = document.getElementById(districtId);
  const talukaSel = document.getElementById(talukaId);
  const panchayatSel = document.getElementById(panchayatId);
  if (!districtSel || !talukaSel || !panchayatSel) return;

  Object.keys(LOCATION_DATA).forEach((dist) => {
    const opt = document.createElement("option");
    opt.value = dist;
    opt.textContent = dist;
    districtSel.appendChild(opt);
  });

  districtSel.addEventListener("change", () => {
    talukaSel.innerHTML = '<option value="">તાલુકો પસંદ કરો</option>';
    panchayatSel.innerHTML = '<option value="">પહેલા તાલુકો પસંદ કરો</option>';
    panchayatSel.disabled = true;

    const talukas = LOCATION_DATA[districtSel.value];
    if (!talukas) {
      talukaSel.disabled = true;
      return;
    }
    Object.keys(talukas).forEach((tal) => {
      const opt = document.createElement("option");
      opt.value = tal;
      opt.textContent = tal;
      talukaSel.appendChild(opt);
    });
    talukaSel.disabled = false;
  });

  talukaSel.addEventListener("change", () => {
    panchayatSel.innerHTML = '<option value="">ગ્રામ પંચાયત પસંદ કરો</option>';
    const list = LOCATION_DATA[districtSel.value]?.[talukaSel.value];
    if (!list) {
      panchayatSel.disabled = true;
      return;
    }
    list.forEach((gp) => {
      const opt = document.createElement("option");
      opt.value = gp;
      opt.textContent = gp;
      panchayatSel.appendChild(opt);
    });
    panchayatSel.disabled = false;
  });
}
