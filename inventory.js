const portal = window.PandanPortal;
const pageContent = document.getElementById("page-content");

function dateInputValue(value) {
  if (!value) return "";
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const parts = text.split("/");
  return parts.length === 3 ? parts[2] + "-" + parts[1].padStart(2, "0") + "-" + parts[0].padStart(2, "0") : "";
}

function renderInventory() {
  const rows = portal.stockRows();
  const table = rows.length ? '<div class="table-wrap"><table><thead><tr><th>BARANG</th><th>STOK AWAL</th><th>MASUK</th><th>KELUAR</th><th>TERPAKAI</th><th>AKHIR</th><th>SATUAN</th>' +
    (portal.isOwner() ? "<th>AKSI</th>" : "") + '</tr></thead><tbody>' +
    rows.map(function(item) {
      return '<tr><td>' + portal.escapeHtml(portal.stockName(item)) + '</td>' +
        '<td>' + portal.escapeHtml(portal.stockValue(item, "Awal", 0)) + '</td>' +
        '<td>' + portal.escapeHtml(portal.stockValue(item, "Masuk", 0)) + '</td>' +
        '<td>' + portal.escapeHtml(portal.stockValue(item, "Keluar", 0)) + '</td>' +
        '<td>' + portal.escapeHtml(portal.stockValue(item, "Terpakai", 0)) + '</td>' +
        '<td class="money-positive">' + portal.escapeHtml(portal.valueFrom(item, ["Akhir", "Stok Akhir", "Stock Akhir", "akhir"], "-")) + '</td>' +
        '<td>' + portal.escapeHtml(portal.stockValue(item, "Satuan", "")) + '</td>' +
        (portal.isOwner() ? '<td class="table-action"><button class="small-button" data-edit-stock="' + portal.escapeHtml(portal.stockName(item)) + '">Edit</button><button class="small-button danger" data-delete-stock="' + portal.escapeHtml(portal.stockName(item)) + '">Hapus</button></td>' : "") +
        '</tr>';
    }).join("") + '</tbody></table></div>' : '<div class="table-empty">Data stok belum tersedia.</div>';

  const form = portal.isOwner() ? '<section class="panel form-panel"><h3 id="stock-form-title">Tambah / ubah stok</h3>' +
    '<p class="muted">Isi jumlah dalam satuan stok yang digunakan pada spreadsheet.</p>' +
    '<form id="stock-form" class="form-panel">' +
      '<label class="field"><span>Nama barang</span><input name="name" required placeholder="Contoh: Gula"></label>' +
      '<div class="field-row"><label class="field"><span>Stok awal</span><input name="awal" type="number" step="any" value="0"></label><label class="field"><span>Satuan</span><input name="satuan" placeholder="kg / pcs"></label></div>' +
      '<div class="field-row"><label class="field"><span>Masuk</span><input name="masuk" type="number" step="any" value="0"></label><label class="field"><span>Keluar</span><input name="keluar" type="number" step="any" value="0"></label></div>' +
      '<div class="field-row"><label class="field"><span>Terpakai</span><input name="terpakai" type="number" step="any" value="0"></label><label class="field"><span>Harga beli</span><input name="harga" type="number" min="0" step="any" value="0"></label></div>' +
      '<div class="field-row"><label class="field"><span>Kategori / keterangan</span><input name="keterangan" placeholder="Bahan baku"></label><label class="field"><span>Kedaluwarsa</span><input name="expired" type="date"></label></div>' +
      '<button class="button button-primary" type="submit">Simpan stok</button>' +
    '</form></section>' : "";

  pageContent.innerHTML =
    '<div class="section-heading"><div><span class="section-kicker">INVENTORY</span><h2>Persediaan</h2><p>Pantau jumlah bahan baku dan persediaan.</p></div></div>' +
    '<div class="content-grid' + (form ? ' has-form' : '') + '">' + form +
      '<section class="panel table-panel"><div class="panel-head"><h3>Daftar stok</h3><span>' + rows.length + ' item</span></div>' + table + '</section></div>';
}

function populateStockForm(name) {
  const item = portal.stockRows().find(function(row) {
    return String(portal.stockName(row)).toLowerCase() === String(name).toLowerCase();
  });
  const form = document.getElementById("stock-form");
  if (!item || !form) return;
  form.elements.name.value = portal.stockName(item);
  form.elements.name.readOnly = true;
  form.elements.awal.value = portal.stockValue(item, "Awal", 0);
  form.elements.masuk.value = portal.stockValue(item, "Masuk", 0);
  form.elements.keluar.value = portal.stockValue(item, "Keluar", 0);
  form.elements.terpakai.value = portal.stockValue(item, "Terpakai", 0);
  form.elements.satuan.value = portal.stockValue(item, "Satuan", "");
  form.elements.harga.value = portal.stockValue(item, "Harga Beli", 0);
  form.elements.keterangan.value = portal.stockValue(item, "Keterangan", "");
  form.elements.expired.value = dateInputValue(portal.stockValue(item, "Expired", ""));
  document.getElementById("stock-form-title").textContent = "Ubah stok: " + portal.stockName(item);
  form.scrollIntoView({ behavior: "smooth", block: "center" });
}

window.addEventListener("pandan:ready", renderInventory);
window.addEventListener("pandan:data", renderInventory);

document.addEventListener("click", async function(event) {
  const editButton = event.target.closest("[data-edit-stock]");
  if (editButton) return populateStockForm(editButton.dataset.editStock);

  const deleteButton = event.target.closest("[data-delete-stock]");
  if (!deleteButton || !portal.isOwner() || !confirm("Hapus stok " + deleteButton.dataset.deleteStock + "?")) return;
  try {
    await portal.api("delete_stock", { name: deleteButton.dataset.deleteStock });
    const refreshed = await portal.refreshData();
    if (refreshed) portal.showToast("Barang stok berhasil dihapus.");
  } catch (error) {
    portal.showToast(error.message, true);
  }
});

document.addEventListener("submit", async function(event) {
  const form = event.target;
  if (form.id !== "stock-form") return;
  event.preventDefault();
  const button = form.querySelector('button[type="submit"]');
  const values = new FormData(form);
  portal.setButtonLoading(button, true, "Menyimpan...");
  try {
    await portal.api("save_stock", {
      Barang: values.get("name"),
      Awal: portal.numberValue(values.get("awal")),
      Masuk: portal.numberValue(values.get("masuk")),
      Keluar: portal.numberValue(values.get("keluar")),
      Terpakai: portal.numberValue(values.get("terpakai")),
      Satuan: values.get("satuan"),
      "Harga Beli": portal.numberValue(values.get("harga")),
      Keterangan: values.get("keterangan"),
      Expired: values.get("expired")
    });
    const refreshed = await portal.refreshData();
    if (refreshed) portal.showToast("Data stok berhasil disimpan.");
  } catch (error) {
    portal.showToast(error.message, true);
  } finally {
    portal.setButtonLoading(button, false);
  }
});
