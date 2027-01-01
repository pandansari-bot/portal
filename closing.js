const portal = window.PandanPortal;
const pageContent = document.getElementById("page-content");
const currentDate = new Date();
let closingDate = portal.localIsoDate(currentDate);
let requestNumber = 0;

function localDateKey() {
  return "pandan-report-closing:" + encodeURIComponent(portal.state.session.user.name.toLowerCase()) + ":" + closingDate;
}

function toSheetDate(isoDate) {
  return isoDate.split("-").reverse().join("/");
}

function renderClosing(report, errorMessage) {
  const summary = report && report.summary || {};
  const shift1 = summary.shift1 || {};
  const shift2 = summary.shift2 || {};
  const details = report && Array.isArray(report.details) ? report.details : [];
  const rows = details.length ? '<div class="table-wrap"><table><thead><tr><th>JAM / SHIFT</th><th>KASIR / MEJA</th><th>KETERANGAN</th><th>STATUS</th><th>MASUK</th><th>KELUAR</th></tr></thead><tbody>' +
    details.map(function(row) {
      return '<tr><td>' + portal.escapeHtml(row.tanggal) + '<small>' + portal.escapeHtml(row.shift) + '</small></td>' +
        '<td>' + portal.escapeHtml(row.meja || "-") + '</td><td>' + portal.escapeHtml(row.keterangan || "-") + '</td>' +
        '<td><span class="status-pill ' + (row.status === "OPEN" ? "open" : "") + '">' + portal.escapeHtml(row.status || "-") + '</span></td>' +
        '<td class="money-positive">' + portal.currency(row.masuk) + '</td><td class="money-negative">' + portal.currency(row.keluar) + '</td></tr>';
    }).join("") + '</tbody></table></div>' :
    '<div class="table-empty">' + portal.escapeHtml(errorMessage || "Tidak ada transaksi pada tanggal ini.") + '</div>';
  function shiftCards(label, shift) {
    return '<section class="panel"><div class="panel-head"><h3>' + label + '</h3><span>RINGKASAN SHIFT</span></div>' +
      '<div class="stats-grid shift-stats">' +
      portal.statCard("Pemasukan", portal.currency(shift.totalMasuk), "Transaksi lunas", "↗") +
      portal.statCard("Pengeluaran", portal.currency(shift.totalKeluar), "Biaya tercatat", "↘") +
      portal.statCard("Kas bersih", portal.currency(shift.saldo), "Masuk dikurangi keluar", "◒") +
      portal.statCard("Open bill", portal.currency(shift.totalOpen), "Belum dilunasi", "◷") + '</div></section>';
  }

  pageContent.innerHTML =
    '<div class="section-heading"><div><span class="section-kicker">SHIFT HANDOVER</span><h2>Closing shift</h2><p>Ringkasan pemasukan, pengeluaran, dan open bill untuk tanggal terpilih.</p></div></div>' +
    '<section class="panel"><form id="closing-form" class="report-filters"><label class="field"><span>Tanggal closing</span><input name="date" type="date" value="' + closingDate + '" required></label>' +
      '<button class="button button-primary" type="submit">Tampilkan closing</button></form></section>' +
    (report ? '<div class="shift-grid">' + shiftCards("Shift 1 · 00:00–11:59", shift1) + shiftCards("Shift 2 · 12:00–23:59", shift2) + '</div>' : '') +
    '<section class="panel table-panel"><div class="panel-head"><h3>Rincian transaksi</h3><span>' + details.length + ' baris</span></div>' + rows + '</section>';
}

async function loadClosing() {
  const request = ++requestNumber;
  try {
    const cached = localStorage.getItem(localDateKey());
    if (cached) renderClosing(JSON.parse(cached));
  } catch (error) {
    portal.showToast("Cache closing tidak dapat dibaca: " + error.message, true);
  }
  try {
    const report = await portal.api("closing_report", { date: toSheetDate(closingDate) });
    if (request !== requestNumber) return;
    try { localStorage.setItem(localDateKey(), JSON.stringify(report)); }
    catch (error) { portal.showToast("Closing tersinkron, tetapi cache offline gagal disimpan: " + error.message, true); }
    renderClosing(report);
  } catch (error) {
    if (request !== requestNumber) return;
    if (error.message.indexOf("Sesi berakhir") >= 0) return portal.clearSession();
    if (!pageContent.querySelector(".table-panel")) renderClosing(null, error.message);
    portal.showToast("Sinkronisasi closing gagal: " + error.message, true);
  }
}

window.addEventListener("pandan:ready", loadClosing);
window.addEventListener("pandan:data", loadClosing);

document.addEventListener("submit", function(event) {
  if (event.target.id !== "closing-form") return;
  event.preventDefault();
  closingDate = String(new FormData(event.target).get("date") || "");
  loadClosing();
});
