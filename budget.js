const portal = window.PandanPortal;
const pageContent = document.getElementById("page-content");
const cacheKey = "pandan-report-budget:" + encodeURIComponent(portal.state.session.user.name.toLowerCase());

function renderBudget(data, errorMessage) {
  const periods = data && Array.isArray(data.tableData) ? data.tableData : [];
  const rows = periods.length ? '<div class="table-wrap"><table><thead><tr><th>PERIODE</th><th>PENDAPATAN MENU</th><th>BELANJA STOK</th><th>BUDGET OPERASIONAL</th><th>AKTUAL OPERASIONAL</th><th>STOK TERPAKAI</th><th>LABA NETO</th></tr></thead><tbody>' +
    periods.map(function(row) {
      const overBudget = portal.numberValue(row.pengeluaranOps) > portal.numberValue(data.budgetBulanan);
      return '<tr><td>' + portal.escapeHtml(row.periode) + '</td><td class="money-positive">' + portal.currency(row.pendapatanMenu) + '</td>' +
        '<td>' + portal.currency(row.belanjaStock) + '</td><td>' + portal.currency(data.budgetBulanan) + '</td>' +
        '<td class="' + (overBudget ? "money-negative" : "money-positive") + '">' + portal.currency(row.pengeluaranOps) + '</td>' +
        '<td>' + portal.currency(row.stockTerpakai) + '</td>' +
        '<td class="' + (portal.numberValue(row.pendapatanMenu) >= portal.numberValue(row.stockTerpakai) + portal.numberValue(row.pengeluaranOps) ? "money-positive" : "money-negative") + '">' +
          portal.currency(portal.numberValue(row.pendapatanMenu) - portal.numberValue(row.stockTerpakai) - portal.numberValue(row.pengeluaranOps)) + '</td></tr>';
    }).join("") + '</tbody></table></div>' :
    '<div class="table-empty">' + portal.escapeHtml(errorMessage || "Belum ada periode keuangan.") + '</div>';

  pageContent.innerHTML =
    '<div class="section-heading"><div><span class="section-kicker">BUDGET CONTROL</span><h2>Budget vs Aktual</h2><p>Perbandingan biaya operasional dan kinerja per periode.</p></div></div>' +
    (data ? '<div class="stats-grid">' +
      portal.statCard("Uang kas", portal.currency(data.uangKas), "Pemasukan dikurangi pengeluaran", "◫") +
      portal.statCard("Kas + nilai stok", portal.currency(data.uangKasStock), "Kas dan stok belum terpakai", "▤") +
      portal.statCard("Total budget operasional", portal.currency(data.totalBudgetOperasional), "Anggaran semua periode", "▥") +
      portal.statCard("Total laba neto", portal.currency(data.totalLabaNeto), "Akumulasi setelah biaya", "✳") +
      '</div>' : '') +
    '<section class="panel table-panel"><div class="panel-head"><h3>Rincian per bulan</h3><span>' + periods.length + ' periode</span></div>' + rows + '</section>';
}

async function loadBudget() {
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) renderBudget(JSON.parse(cached));
  } catch (error) {
    portal.showToast("Cache laporan budget tidak dapat dibaca: " + error.message, true);
  }
  try {
    const report = await portal.api("budget_report");
    try { localStorage.setItem(cacheKey, JSON.stringify(report)); }
    catch (error) { portal.showToast("Budget tersinkron, tetapi cache offline gagal disimpan: " + error.message, true); }
    renderBudget(report);
  } catch (error) {
    if (error.message.indexOf("Sesi berakhir") >= 0) return portal.clearSession();
    if (!pageContent.querySelector(".table-panel")) renderBudget(null, error.message);
    portal.showToast("Sinkronisasi budget gagal: " + error.message, true);
  }
}

window.addEventListener("pandan:ready", loadBudget);
window.addEventListener("pandan:data", loadBudget);
