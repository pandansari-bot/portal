const portal = window.PandanPortal;
const pageContent = document.getElementById("page-content");
const today = new Date();
const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
const reportRange = {
  startDate: portal.localIsoDate(firstDay),
  endDate: portal.localIsoDate(today)
};
let reportRequest = 0;

function reportCacheKey() {
  return "pandan-report-financial:" + encodeURIComponent(portal.state.session.user.name.toLowerCase()) +
    ":" + reportRange.startDate + ":" + reportRange.endDate;
}

function renderReport(report, message) {
  const details = report && Array.isArray(report.details) ? report.details : [];
  const rows = details.length ? '<div class="table-wrap"><table><thead><tr><th>TANGGAL</th><th>NAMA</th><th>KETERANGAN</th><th>KATEGORI</th><th>QTY</th><th>MASUK</th><th>KELUAR</th></tr></thead><tbody>' +
    details.map(function(row) {
      return '<tr><td>' + portal.escapeHtml(portal.shortDate(row.tanggal)) + '</td>' +
        '<td>' + portal.escapeHtml(row.nama || "-") + '</td>' +
        '<td>' + portal.escapeHtml(row.keterangan || "-") + '</td>' +
        '<td>' + portal.escapeHtml(row.kategori || "-") + '</td>' +
        '<td>' + portal.escapeHtml(row.qty || 0) + '</td>' +
        '<td class="money-positive">' + portal.currency(row.masuk) + '</td>' +
        '<td class="money-negative">' + portal.currency(row.keluar) + '</td></tr>';
    }).join("") + '</tbody></table></div>' :
    '<div class="table-empty">' + portal.escapeHtml(message || "Tidak ada transaksi pada rentang tanggal ini.") + '</div>';

  pageContent.innerHTML =
    '<div class="section-heading"><div><span class="section-kicker">FINANCIAL OVERVIEW</span><h2>Laporan keuangan</h2><p>Ringkasan pemasukan, biaya, dan transaksi berdasarkan periode.</p></div></div>' +
    '<section class="panel"><form id="report-form" class="report-filters">' +
      '<label class="field"><span>Dari tanggal</span><input name="startDate" type="date" value="' + portal.escapeHtml(reportRange.startDate) + '" required></label>' +
      '<label class="field"><span>Sampai tanggal</span><input name="endDate" type="date" value="' + portal.escapeHtml(reportRange.endDate) + '" required></label>' +
      '<button class="button button-primary" type="submit">Tampilkan laporan</button></form></section>' +
    (report ? '<div class="report-summary">' +
      portal.statCard("Pendapatan menu", portal.currency(report.revenue), "Penjualan pada periode", "↗") +
      portal.statCard("Modal terpakai", portal.currency(report.cogs), "HPP menu tercatat", "◒") +
      portal.statCard("Biaya operasional", portal.currency(report.totalExpense), "Pengeluaran operasional", "↘") +
      portal.statCard("Laba bersih", portal.currency(report.netProfit), "Setelah HPP dan operasional", "✳") +
      '</div>' +
      '<div class="stats-grid">' +
        portal.statCard("Belanja stok", portal.currency(report.totalStockBuy), "Pembelian persediaan", "▤") +
        portal.statCard("Konsumsi karyawan", portal.currency(report.konsumsiKaryawan), "Tercatat pada data menu", "◌") +
        portal.statCard("Modal awal", portal.currency(report.modalAwal), "Nilai dari sheet laporan", "◫") +
        portal.statCard("Aset", portal.currency(report.asset), "Nilai aset tercatat", "⌂") +
      '</div>' : '') +
    '<section class="panel table-panel"><div class="panel-head"><h3>Rincian transaksi</h3><span>' + details.length + ' baris</span></div>' + rows + '</section>';
}

async function loadReport() {
  const request = ++reportRequest;
  let hasCachedReport = false;
  try {
    const cached = localStorage.getItem(reportCacheKey());
    if (cached) {
      renderReport(JSON.parse(cached));
      hasCachedReport = true;
    }
  } catch (error) {
    portal.showToast("Cache laporan tidak dapat dibaca: " + error.message, true);
  }
  if (!hasCachedReport) {
    pageContent.innerHTML = '<div class="loading-state"><span class="spinner"></span><span>Memuat laporan...</span></div>';
  }
  try {
    const report = await portal.api("financial_report", {
      startDate: reportRange.startDate.split("-").reverse().join("/"),
      endDate: reportRange.endDate.split("-").reverse().join("/")
    });
    if (request !== reportRequest) return;
    try { localStorage.setItem(reportCacheKey(), JSON.stringify(report)); }
    catch (error) { portal.showToast("Laporan tersinkron, tetapi cache offline gagal disimpan: " + error.message, true); }
    renderReport(report);
  } catch (error) {
    if (request !== reportRequest) return;
    if (error.message.indexOf("Sesi berakhir") >= 0) return portal.clearSession();
    if (!hasCachedReport) renderReport(null, error.message);
    portal.showToast(error.message, true);
  }
}

window.addEventListener("pandan:ready", loadReport);
window.addEventListener("pandan:data", loadReport);

document.addEventListener("submit", function(event) {
  if (event.target.id !== "report-form") return;
  event.preventDefault();
  const values = new FormData(event.target);
  const startDate = String(values.get("startDate") || "");
  const endDate = String(values.get("endDate") || "");
  if (startDate > endDate) {
    portal.showToast("Tanggal awal tidak boleh melewati tanggal akhir.", true);
    return;
  }
  reportRange.startDate = startDate;
  reportRange.endDate = endDate;
  loadReport();
});
