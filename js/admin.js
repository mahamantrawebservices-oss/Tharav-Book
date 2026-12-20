<!DOCTYPE html>
<html lang="gu">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ઠરાવ બુક — એડમિન પેનલ</title>
  <link rel="stylesheet" href="css/style.css" />
  <style>
    .admin-wrap { max-width: 1180px; margin: 24px auto; padding: 0 16px 40px; }
    .admin-top {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center;
      gap: 12px; background: #fff; padding: 14px 18px; border-radius: 10px;
      border: 1px solid var(--border); margin-bottom: 18px;
    }
    .panel {
      background: #fff; border: 1px solid var(--border); border-radius: 10px;
      padding: 16px; margin-bottom: 18px; overflow-x: auto;
    }
    table.admin-table { width: 100%; border-collapse: collapse; min-width: 860px; }
    table.admin-table th, table.admin-table td {
      border: 1px solid #e5e7eb; padding: 9px 10px; font-size: 13px; text-align: left;
      vertical-align: middle;
    }
    table.admin-table th { background: #f3f4f6; }
    .action-row { display: flex; flex-wrap: wrap; gap: 5px; }
    .pill {
      padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 700;
      display: inline-block;
    }
    .pill-pending { background: #fef3c7; color: #92400e; }
    .pill-active { background: #dcfce7; color: #166534; }
    .pill-disabled { background: #fee2e2; color: #991b1b; }
    .modal-backdrop {
      position: fixed; inset: 0; background: rgba(15, 23, 42, 0.55);
      display: grid; place-items: center; z-index: 50; padding: 16px;
    }
    .modal-card {
      background: #fff; width: 100%; max-width: 540px; border-radius: 12px;
      padding: 20px; box-shadow: 0 20px 45px rgba(0, 0, 0, 0.25);
    }
  </style>
</head>
<body>
  <!-- Admin Login Card -->
  <div id="adminLoginView" class="auth-wrapper">
    <div class="auth-card">
      <div class="auth-header">
        <h1>એડમિન પેનલ</h1>
        <p style="margin:4px 0 0;color:#6b7280;font-size:13px;">ઠરાવ બુક — સુરક્ષિત એડમિન લોગિન</p>
      </div>
      <form id="adminLoginForm">
        <div class="form-group">
          <label for="adminCodeInput">એડમિન લોગિન કોડ / પાસવર્ડ *</label>
          <input type="password" id="adminCodeInput" required placeholder="એડમિન કોડ દાખલ કરો" />
        </div>
        <button type="submit" class="btn-primary" style="width:100%;">એડમિન પેનલમાં પ્રવેશ કરો</button>
      </form>
      <div id="adminAuthMsg" class="alert alert-error hidden"></div>
      <div class="footer-link"><a href="index.html">← ગ્રામ પંચાયત લોગિન પેજ પર જાઓ</a></div>
    </div>
  </div>

  <!-- Admin Dashboard -->
  <div id="adminDashboardView" class="admin-wrap hidden">
    <div class="admin-top">
      <div>
        <h2 style="margin:0;">ઠરાવ બુક — એડમિન કંટ્રોલ પેનલ</h2>
        <small style="color:#6b7280;">રજીસ્ટ્રેશન એપ્રોવલ, પાસકી જનરેશન, એક્સેસ કંટ્રોલ અને mailto ઈમેલ</small>
      </div>
      <div style="display:flex;gap:8px;">
        <button type="button" id="btnRefreshAdmin" class="btn-primary">રીફ્રેશ</button>
        <button type="button" id="btnAdminLogout" class="btn-danger">લોગ આઉટ</button>
      </div>
    </div>

    <div id="adminToast" class="alert alert-info hidden"></div>

    <!-- Forget Passkey Requests -->
    <section class="panel">
      <h3 style="margin-top:0;">ફોરગેટ પાસકી રિક્વેસ્ટ્સ</h3>
      <table class="admin-table">
        <thead>
          <tr>
            <th>LGD કોડ</th>
            <th>ઈમેલ</th>
            <th>સ્થિતિ</th>
            <th>કાર્યવાહી</th>
          </tr>
        </thead>
        <tbody id="requestsTbody"></tbody>
      </table>
    </section>

    <!-- Panchayats Management -->
    <section class="panel">
      <h3 style="margin-top:0;">નોંધાયેલ ગ્રામ પંચાયતો</h3>
      <table class="admin-table">
        <thead>
          <tr>
            <th>LGD કોડ</th>
            <th>ગ્રામ પંચાયત</th>
            <th>તાલુકો / જિલ્લો</th>
            <th>ઈમેલ</th>
            <th>સ્થિતિ</th>
            <th>બટનો</th>
          </tr>
        </thead>
        <tbody id="panchayatsTbody"></tbody>
      </table>
    </section>
  </div>

  <!-- Confirm + Passkey / Email Modal -->
  <div id="adminActionModal" class="modal-backdrop hidden">
    <div class="modal-card">
      <h3 id="actionModalTitle" style="margin-top:0;">કન્ફર્મેશન</h3>
      <p id="actionModalDesc" style="font-size:14px;color:#374151;"></p>

      <div id="verifyCodeGroup" class="form-group">
        <label for="verifyAdminCode">કન્ફર્મેશન માટે એડમિન લોગિન કોડ ફરી નાખો *</label>
        <input type="password" id="verifyAdminCode" required />
      </div>

      <div id="emailInputGroup" class="form-group hidden">
        <label for="modalEmailInput">નવું ઈમેલ આઈડી *</label>
        <input type="email" id="modalEmailInput" />
      </div>

      <div id="passkeyResultBox" class="alert alert-info hidden"></div>

      <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin-top:14px;">
        <button type="button" id="btnCancelAction" class="btn-secondary">બંધ કરો</button>
        <a id="btnMailtoLink" class="btn btn-success hidden" href="#">ઈમેલ એપમાં ખોલો (mailto)</a>
        <button type="button" id="btnCopyMailText" class="btn-primary hidden">મેસેજ કોપી કરો</button>
        <button type="button" id="btnConfirmAction" class="btn-danger">કન્ફર્મ અને આગળ વધો</button>
      </div>
    </div>
  </div>

  <script type="module" src="js/admin.js"></script>
</body>
</html>
