# ઠરાવ બુક (Tharav Book)

ગ્રામસભા અને સામાન્ય સભાના ઠરાવો, સબ-ઠરાવો (`5/1`), ખર્ચ પત્રક, વોટિંગ, રદ (Cancel) નોંધ, સર્ચ અને PDF/પ્રિન્ટ માટેની વેબ એપ્લિકેશન.

## ફાઇલ માળખું
- `index.html` — LGD + Passkey લોગિન, રજીસ્ટ્રેશન રિક્વેસ્ટ, ફોરગેટ પાસકી
- `dashboard.html` — ગ્રામસભા/સામાન્ય સભા ટેબ્સ, ફિલ્ટર, સર્ચ, ઠરાવ બુક, પ્રિન્ટ
- `admin.html` — એડમિન પેનલ (`mailto:` ઈમેલ બિલ્ડર, કન્ફર્મેશન ડાયલોગ)
- `css/style.css` — UI અને બધા બટન પર Hover કલર ઇફેક્ટ
- `css/print.css` — A4 PDF/પ્રિન્ટ લેઆઉટ (બટન વગર, બોક્સમાં ઠરાવ, સહી કોલમ)
- `js/locations.js` — જિલ્લો → તાલુકો → ગ્રામ પંચાયત ડેટા
- `js/firebase-config.js` — Firebase Config
- `js/auth.js`, `js/app.js`, `js/admin.js` — Auth, ઠરાવ એન્જિન અને Admin લોજિક
- `firestore.rules` — Firestore Security Rules

## સેટઅપ
1. **Firebase Project:** Firestore Database ચાલુ કરો અને `js/firebase-config.js` માં તમારા credentials મૂકો.
2. **Admin Hash:** `config/admin` ડોક્યુમેન્ટમાં `passcodeHash` (SHA-256) સેટ કરો.
3. **Security Rules:** `firestore.rules` ને Firebase Console અથવા CLI (`firebase deploy --only firestore:rules`) દ્વારા publish કરો.
4. **Locations Data:** `js/locations.js` માં જરૂરી જિલ્લા, તાલુકા અને ગ્રામ પંચાયતો ઉમેરો.

## GitHub Pages પર Deploy
1. GitHub પર `tharav-book` રિપોઝિટરી બનાવો અને બધી ફાઇલો `main` બ્રાન્ચમાં push કરો.
2. **Settings → Pages** માં જાઓ.
3. **Source** તરીકે `Deploy from a branch`, **Branch** તરીકે `main` અને `/ (root)` પસંદ કરીને **Save** કરો.
4. થોડી મિનિટોમાં `https://<username>.github.io/tharav-book/` પર એપ લાઈવ થઈ જશે.
