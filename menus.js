const portal = window.PandanPortal;
const pageContent = document.getElementById("page-content");

function renderMenus() {
  const menus = portal.state.data.menu || [];
  const rows = menus.length ? '<div class="table-wrap"><table><thead><tr><th>KODE</th><th>NAMA MENU</th><th>KATEGORI</th><th>HARGA</th>' +
    (portal.isOwner() ? "<th>AKSI</th>" : "") + '</tr></thead><tbody>' +
    menus.map(function(item) {
      const name = portal.menuName(item);
      const key = portal.menuCode(item) || name;
      return '<tr><td>' + portal.escapeHtml(portal.menuCode(item) || "-") + '</td>' +
        '<td>' + portal.escapeHtml(name) + '</td>' +
        '<td>' + portal.escapeHtml(portal.valueFrom(item, ["Jenis", "jenis", "Kategori"], "-")) + '</td>' +
        '<td>' + (portal.isOwner() ?
          '<form class="menu-price-form" data-menu-key="' + portal.escapeHtml(key) + '"><input aria-label="Harga ' + portal.escapeHtml(name) + '" name="price" type="number" min="0" step="any" value="' + portal.menuPrice(item) + '" required><button class="small-button" type="submit">Simpan</button></form>' :
          portal.currency(portal.menuPrice(item))) + '</td>' +
        (portal.isOwner() ? '<td><button class="small-button danger" data-delete-menu="' + portal.escapeHtml(key) + '">Hapus</button></td>' : "") +
        '</tr>';
    }).join("") + '</tbody></table></div>' : '<div class="table-empty">Belum ada menu.</div>';

  const form = portal.isOwner() ? '<section class="panel form-panel"><h3>Tambah menu</h3><p class="muted">Menu baru langsung tersedia untuk pencatatan transaksi.</p>' +
    '<form id="menu-form" class="form-panel">' +
      '<label class="field"><span>Kode menu (opsional)</span><input name="code" placeholder="Contoh: M001"></label>' +
      '<label class="field"><span>Nama menu</span><input name="name" required placeholder="Contoh: Kopi Susu"></label>' +
      '<div class="field-row"><label class="field"><span>Harga jual</span><input name="price" type="number" min="0" step="any" required></label>' +
      '<label class="field"><span>Kategori</span><input name="category" placeholder="Minuman"></label></div>' +
      '<button class="button button-primary" type="submit">Tambah menu</button>' +
    '</form></section>' : "";

  pageContent.innerHTML =
    '<div class="section-heading"><div><span class="section-kicker">MENU CATALOG</span><h2>Menu</h2><p>Kelola daftar menu dan harga jual.</p></div></div>' +
    '<div class="content-grid' + (form ? ' has-form' : '') + '">' + form +
      '<section class="panel table-panel"><div class="panel-head"><h3>Katalog menu</h3><span>' + menus.length + ' menu</span></div>' + rows + '</section></div>';
}

window.addEventListener("pandan:ready", renderMenus);
window.addEventListener("pandan:data", renderMenus);

document.addEventListener("submit", async function(event) {
  const form = event.target;
  if (form.id === "menu-form") {
    event.preventDefault();
    const values = new FormData(form);
    const button = form.querySelector('button[type="submit"]');
    portal.setButtonLoading(button, true, "Menambahkan...");
    try {
      await portal.api("add_menu", {
        code: values.get("code"),
        name: values.get("name"),
        price: portal.numberValue(values.get("price")),
        category: values.get("category") || "umum"
      });
      const refreshed = await portal.refreshData();
      if (refreshed) portal.showToast("Menu berhasil ditambahkan.");
    } catch (error) {
      portal.showToast(error.message, true);
    } finally {
      portal.setButtonLoading(button, false);
    }
    return;
  }

  if (!form.matches(".menu-price-form")) return;
  event.preventDefault();
  const values = new FormData(form);
  const button = form.querySelector('button[type="submit"]');
  portal.setButtonLoading(button, true, "...");
  try {
    await portal.api("set_menu_price", {
      key: form.dataset.menuKey,
      price: portal.numberValue(values.get("price"))
    });
    const refreshed = await portal.refreshData();
    if (refreshed) portal.showToast("Harga menu berhasil diperbarui.");
  } catch (error) {
    portal.showToast(error.message, true);
  } finally {
    portal.setButtonLoading(button, false);
  }
});

document.addEventListener("click", async function(event) {
  const button = event.target.closest("[data-delete-menu]");
  if (!button || !portal.isOwner() || !confirm("Hapus menu ini?")) return;
  try {
    await portal.api("delete_menu", { key: button.dataset.deleteMenu });
    const refreshed = await portal.refreshData();
    if (refreshed) portal.showToast("Menu berhasil dihapus.");
  } catch (error) {
    portal.showToast(error.message, true);
  }
});
