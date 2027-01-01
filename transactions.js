const portal = window.PandanPortal;
const pageContent = document.getElementById("page-content");
let dateRange = { start: "", end: "" };

function sheetDateToIso(value) {
  const parts = String(value || "").split("/");
  if (parts.length !== 3) return "";
  return parts[2] + "-" + parts[1].padStart(2, "0") + "-" + parts[0].padStart(2, "0");
}

function filteredTransactions() {
  let rows = portal.currentRows().slice().reverse();
  if (dateRange.start && dateRange.end) {
    rows = rows.filter(function(row) {
      const date = sheetDateToIso(row.tanggal);
      return date && date >= dateRange.start && date <= dateRange.end;
    });
  }
  return rows;
}

function csvCell(value, textValue) {
  let safe = String(value == null ? "" : value);
  if (textValue && /^\s*[=+\-@]/.test(safe)) safe = "'" + safe;
  return '"' + safe.replace(/"/g, '""') + '"';
}

function exportTransactions() {
  const rows = filteredTransactions();
  if (!rows.length) return portal.showToast("Tidak ada transaksi untuk diekspor.", true);
  const headings = ["Tanggal", "Jam", "Kasir", "Pelanggan/Meja", "Keterangan", "Qty", "Masuk", "Keluar", "Status", "ID"];
  const csv = [headings.map(function(value) { return csvCell(value, true); }).join(",")].concat(
    rows.map(function(row) {
      return [
        row.tanggal, row.jam, row.karyawan, row.customer || row.meja, row.keterangan,
        portal.numberValue(row.qty), portal.numberValue(row.masuk), portal.numberValue(row.keluar),
        row.status, row.idTransaksi
      ].map(function(value, index) { return csvCell(value, index < 5 || index > 7); }).join(",");
    })
  ).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "Transaksi_Pandan_Sari_" + new Date().toISOString().slice(0, 10) + ".csv";
  anchor.click();
  URL.revokeObjectURL(url);
}

function renderTransactions() {
  const rows = filteredTransactions();
  const displayRows = rows.slice(0, 100);
  pageContent.innerHTML =
    '<div class="section-heading"><div><span class="section-kicker">TRANSACTION LOG</span><h2>Transaksi</h2><p>Riwayat kasir dan transaksi tercatat.</p></div></div>' +
    '<section class="panel"><form id="transaction-filter" class="report-filters">' +
      '<label class="field"><span>Dari tanggal</span><input name="start" type="date" value="' + dateRange.start + '"></label>' +
      '<label class="field"><span>Sampai tanggal</span><input name="end" type="date" value="' + dateRange.end + '"></label>' +
      '<button class="button button-primary" type="submit">Filter</button>' +
      '<button class="small-button" type="button" data-clear-filter>Reset</button>' +
      '<button class="small-button" type="button" data-export>Export CSV</button></form></section>' +
    '<section class="panel table-panel"><div class="panel-head"><h3>Daftar transaksi</h3><span>' + rows.length + ' baris' + (rows.length > 100 ? ' · 100 terbaru ditampilkan' : '') + '</span></div>' +
      portal.transactionTable(displayRows, true) + '</section>';
}

window.addEventListener("pandan:ready", renderTransactions);
window.addEventListener("pandan:data", renderTransactions);

document.addEventListener("submit", function(event) {
  if (event.target.id !== "transaction-filter") return;
  event.preventDefault();
  const values = new FormData(event.target);
  const start = String(values.get("start") || "");
  const end = String(values.get("end") || "");
  if (!!start !== !!end) return portal.showToast("Isi tanggal awal dan akhir, atau kosongkan keduanya.", true);
  if (start && start > end) return portal.showToast("Tanggal awal tidak boleh melewati tanggal akhir.", true);
  dateRange = { start: start, end: end };
  renderTransactions();
});

document.addEventListener("click", async function(event) {
  if (event.target.closest("[data-export]")) return exportTransactions();
  if (event.target.closest("[data-clear-filter]")) {
    dateRange = { start: "", end: "" };
    return renderTransactions();
  }
  const button = event.target.closest("[data-delete-transaction]");
  if (!button || !portal.isOwner() || !confirm("Hapus satu baris transaksi ini?")) return;
  button.disabled = true;
  try {
    await portal.api("delete_transaction", {
      id: button.dataset.deleteTransaction,
      rowNumber: Number(button.dataset.deleteRow)
    });
    const refreshed = await portal.refreshData(true);
    if (refreshed) portal.showToast("Baris transaksi berhasil dihapus.");
  } catch (error) {
    portal.showToast(error.message, true);
    button.disabled = false;
  }
});
