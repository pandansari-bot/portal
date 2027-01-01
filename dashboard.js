const portal = window.PandanPortal;
const pageContent = document.getElementById("page-content");

function renderDashboard() {
  const state = portal.state;
  const today = portal.todaySheetDate();
  const todays = portal.currentRows().filter(function(row) { return String(row.tanggal) === today; });
  const sales = todays.reduce(function(sum, row) { return sum + portal.numberValue(row.masuk); }, 0);
  const expenses = todays.reduce(function(sum, row) { return sum + portal.numberValue(row.keluar); }, 0);
  const stockValue = state.data.stockData ? state.data.stockData.totalStockValue : 0;
  const maximum = Math.max.apply(null, state.performance.map(function(item) { return portal.numberValue(item.qty); }).concat([1]));
  const performance = state.performance.length ? state.performance.slice(0, 5).map(function(item) {
    const width = Math.max(4, portal.numberValue(item.qty) / maximum * 100);
    return '<div class="chart-row"><span class="chart-name">' + portal.escapeHtml(item.nama) + '</span><span class="chart-track"><span class="chart-fill" style="width:' + width + '%"></span></span><span class="chart-value">' + portal.escapeHtml(item.qty) + ' terjual</span></div>';
  }).join("") : '<div class="empty-state">Data performa menu akan muncul setelah ada transaksi lunas.</div>';

  pageContent.innerHTML =
    '<div class="section-heading"><div><span class="section-kicker">OVERVIEW</span><h2>Halo, ' + portal.escapeHtml(state.session.user.name) + '.</h2><p>Berikut ringkasan operasional hari ini.</p></div><span class="status-pill">● LIVE</span></div>' +
    '<div class="stats-grid">' +
      portal.statCard("Penjualan hari ini", portal.currency(sales), "Transaksi masuk", "↗") +
      portal.statCard("Pengeluaran hari ini", portal.currency(expenses), "Pengeluaran tercatat", "↘") +
      portal.statCard("Saldo hari ini", portal.currency(sales - expenses), "Masuk dikurangi keluar", "◒") +
      portal.statCard("Nilai persediaan", portal.currency(stockValue), portal.stockRows().length + " item stok", "▤") +
    '</div>' +
    '<div class="dashboard-grid"><section class="panel"><div class="panel-head"><h3>Menu terlaris</h3><span>BERDASARKAN JUMLAH TERJUAL</span></div><div class="chart-list">' + performance + '</div></section>' +
      '<section class="panel"><div class="panel-head"><h3>Catat penjualan</h3><span>CEPAT &amp; MUDAH</span></div>' + portal.saleForm() + '</section></div>' +
    '<section class="panel table-panel"><div class="panel-head"><h3>Transaksi terbaru</h3><a class="small-button" href="./transactions.html">Lihat semua ↗</a></div>' +
      portal.transactionTable(portal.currentRows().slice().reverse().slice(0, 6), false) + '</section>';
}

async function submitSale(form) {
  const button = form.querySelector('button[type="submit"]');
  portal.setButtonLoading(button, true, "Menyimpan...");
  try {
    const values = new FormData(form);
    await portal.api("create_order", {
      items: [{ name: values.get("menu"), qty: Number(values.get("qty")) }],
      customer: values.get("customer") || "UMUM"
    });
    const refreshed = await portal.refreshData();
    form.reset();
    if (refreshed) portal.showToast("Transaksi tersimpan dan stok resep diperbarui.");
  } catch (error) {
    portal.showToast(error.message, true);
  } finally {
    portal.setButtonLoading(button, false);
  }
}

window.addEventListener("pandan:ready", renderDashboard);
window.addEventListener("pandan:data", renderDashboard);
document.addEventListener("submit", function(event) {
  if (!event.target.matches('[data-form="sale"]')) return;
  event.preventDefault();
  submitSale(event.target);
});
