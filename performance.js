const portal = window.PandanPortal;
const pageContent = document.getElementById("page-content");
const now = new Date();
const range = {
  start: portal.localIsoDate(new Date(now.getFullYear(), now.getMonth(), 1)),
  end: portal.localIsoDate(now)
};

function dateOnly(value) {
  const text = String(value || "");
  const parts = text.split("/");
  if (parts.length !== 3) return "";
  return parts[2] + "-" + parts[1].padStart(2, "0") + "-" + parts[0].padStart(2, "0");
}

function summarizePerformance() {
  const sold = Object.create(null);
  const ingredients = Object.create(null);
  const rows = portal.currentRows().filter(function(row) {
    const date = dateOnly(row.tanggal);
    return String(row.status || "").toUpperCase() === "LUNAS" && date >= range.start && date <= range.end;
  });

  rows.forEach(function(row) {
    const name = String(row.keterangan || "").trim();
    if (!name || portal.numberValue(row.masuk) <= 0) return;
    if (!sold[name]) sold[name] = { name: name, qty: 0, revenue: 0 };
    sold[name].qty += portal.numberValue(row.qty);
    sold[name].revenue += portal.numberValue(row.masuk);

    (portal.state.data.resep || []).forEach(function(recipe) {
      const recipeMenu = String(portal.valueFrom(recipe, ["Menu", "Nama Menu", "NamaMenu"], "")).trim();
      if (recipeMenu.toLowerCase() !== name.toLowerCase()) return;
      const ingredient = String(portal.valueFrom(recipe, ["Bahan", "Barang"], "")).trim();
      if (!ingredient) return;
      if (!ingredients[ingredient]) {
        ingredients[ingredient] = {
          name: ingredient,
          qty: 0,
          unit: portal.valueFrom(recipe, ["Satuan", "Unit"], "")
        };
      }
      ingredients[ingredient].qty += portal.numberValue(portal.valueFrom(recipe, ["Jumlah", "Qty", "Takaran"], 0)) * portal.numberValue(row.qty);
    });
  });
  return {
    sold: Object.values(sold).sort(function(a, b) { return b.qty - a.qty; }),
    ingredients: Object.values(ingredients).sort(function(a, b) { return b.qty - a.qty; })
  };
}

function renderPerformance() {
  const summary = summarizePerformance();
  const top = (portal.state.performance || []).slice(0, 10);
  const soldRows = summary.sold.length ? '<div class="table-wrap"><table><thead><tr><th>MENU</th><th>QTY TERJUAL</th><th>PENDAPATAN</th></tr></thead><tbody>' +
    summary.sold.map(function(item) {
      return '<tr><td>' + portal.escapeHtml(item.name) + '</td><td>' + item.qty + '</td><td class="money-positive">' + portal.currency(item.revenue) + '</td></tr>';
    }).join("") + '</tbody></table></div>' : '<div class="table-empty">Belum ada menu lunas pada periode ini.</div>';
  const recipeRows = summary.ingredients.length ? '<div class="table-wrap"><table><thead><tr><th>BAHAN</th><th>PERKIRAAN TERPAKAI</th><th>SATUAN</th></tr></thead><tbody>' +
    summary.ingredients.map(function(item) {
      return '<tr><td>' + portal.escapeHtml(item.name) + '</td><td>' + portal.escapeHtml(item.qty) + '</td><td>' + portal.escapeHtml(item.unit) + '</td></tr>';
    }).join("") + '</tbody></table></div>' : '<div class="table-empty">Resep belum tersedia untuk penjualan pada periode ini.</div>';
  const topRows = top.length ? '<div class="chart-list">' + top.map(function(item, index) {
    return '<div class="chart-row"><span class="chart-name">' + (index + 1) + '. ' + portal.escapeHtml(item.nama) + '</span>' +
      '<span class="chart-track"><span class="chart-fill" style="width:' + Math.max(4, portal.numberValue(item.qty) / Math.max(1, portal.numberValue(top[0].qty)) * 100) + '%"></span></span>' +
      '<span class="chart-value">' + portal.escapeHtml(item.qty) + ' terjual · ' + portal.currency(item.nominal) + '</span></div>';
  }).join("") + '</div>' : '<div class="empty-state">Belum ada data performa menu.</div>';

  pageContent.innerHTML =
    '<div class="section-heading"><div><span class="section-kicker">MENU & RECIPE PERFORMANCE</span><h2>Kinerja & pemakaian resep</h2><p>Estimasi pemakaian bahan dihitung dari transaksi lunas dan sheet Resep.</p></div></div>' +
    '<section class="panel"><form id="performance-range" class="report-filters">' +
      '<label class="field"><span>Dari tanggal</span><input name="start" type="date" value="' + range.start + '" required></label>' +
      '<label class="field"><span>Sampai tanggal</span><input name="end" type="date" value="' + range.end + '" required></label>' +
      '<button class="button button-primary" type="submit">Hitung</button></form></section>' +
    '<div class="performance-grid"><section class="panel table-panel"><div class="panel-head"><h3>Menu terjual</h3><span>' + summary.sold.length + ' menu</span></div>' + soldRows + '</section>' +
      '<section class="panel table-panel"><div class="panel-head"><h3>Prediksi bahan terpakai</h3><span>BERDASARKAN RESEP</span></div>' + recipeRows + '</section></div>' +
    '<section class="panel"><div class="panel-head"><h3>Performa menu kumulatif</h3><span>DARI TRANSAKSI LUNAS</span></div>' + topRows + '</section>';
}

window.addEventListener("pandan:ready", renderPerformance);
window.addEventListener("pandan:data", renderPerformance);

document.addEventListener("submit", function(event) {
  if (event.target.id !== "performance-range") return;
  event.preventDefault();
  const values = new FormData(event.target);
  const start = String(values.get("start") || "");
  const end = String(values.get("end") || "");
  if (start > end) return portal.showToast("Tanggal awal tidak boleh melewati tanggal akhir.", true);
  range.start = start;
  range.end = end;
  renderPerformance();
});
