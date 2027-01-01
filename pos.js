const portal = window.PandanPortal;
const pageContent = document.getElementById("page-content");
let cart = [];
let searchQuery = "";
let selectedCategory = "Semua";
let customerName = "";
let cashAmount = 0;
let selectedOpenBill = null;
let receipt = null;

function getMenuCategory(item) {
  return String(portal.valueFrom(item, ["Jenis", "jenis", "Kategori"], "Lainnya"));
}

function getOrderGroups(status) {
  const groups = Object.create(null);
  portal.currentRows().forEach(function(row) {
    if (String(row.status || "").toUpperCase() !== status || !row.idTransaksi) return;
    const id = String(row.idTransaksi);
    if (!groups[id]) {
      groups[id] = {
        id: id,
        status: status,
        customer: row.customer || row.meja || "UMUM",
        cashier: row.karyawan || portal.state.session.user.name,
        date: row.tanggal || "",
        time: row.jam || "",
        items: [],
        total: 0
      };
    }
    const qty = portal.numberValue(row.qty);
    const total = portal.numberValue(row.masuk);
    groups[id].items.push({ name: row.keterangan || "Item", qty: qty, total: total });
    groups[id].total += total;
  });
  return Object.keys(groups).map(function(id) { return groups[id]; }).reverse();
}

function filteredMenus() {
  return (portal.state.data.menu || []).filter(function(item) {
    const categoryMatch = selectedCategory === "Semua" || getMenuCategory(item) === selectedCategory;
    const nameMatch = portal.menuName(item).toLowerCase().indexOf(searchQuery.toLowerCase()) >= 0;
    return categoryMatch && nameMatch;
  });
}

function cartTotal() {
  return cart.reduce(function(total, item) { return total + item.price * item.qty; }, 0);
}

function orderTotal() {
  return selectedOpenBill ? selectedOpenBill.total : cartTotal();
}

function makeOrderId() {
  if (!window.crypto || !window.crypto.getRandomValues) throw new Error("Browser tidak mendukung ID transaksi aman.");
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  const id = Array.from(bytes, function(byte) { return byte.toString(16).padStart(2, "0"); }).join("").toUpperCase();
  return "WEB-" + id;
}

function renderCart() {
  if (selectedOpenBill) {
    return '<div class="selected-bill"><span class="status-pill open">OPEN BILL</span><strong>' + portal.escapeHtml(selectedOpenBill.customer) + '</strong>' +
      '<small>ID ' + portal.escapeHtml(selectedOpenBill.id) + ' · ' + selectedOpenBill.items.length + ' item</small>' +
      '<div class="bill-items">' + selectedOpenBill.items.map(function(item) {
        return '<div><span>' + portal.escapeHtml(item.name) + ' × ' + item.qty + '</span><strong>' + portal.currency(item.total) + '</strong></div>';
      }).join("") + '</div><button class="small-button" data-pos-action="clear">Pilih pesanan baru</button></div>';
  }
  if (!cart.length) return '<div class="cart-empty">Pilih menu untuk mulai membuat pesanan.</div>';
  return cart.map(function(item, index) {
    return '<div class="cart-item"><div class="cart-item-info"><strong>' + portal.escapeHtml(item.name) + '</strong><small>' + portal.currency(item.price) + ' / item</small>' +
      '<div class="qty-control"><button type="button" data-cart-action="minus" data-cart-index="' + index + '" aria-label="Kurangi jumlah">−</button><span>' + item.qty + '</span>' +
      '<button type="button" data-cart-action="plus" data-cart-index="' + index + '" aria-label="Tambah jumlah">+</button></div></div>' +
      '<div class="cart-item-total"><strong>' + portal.currency(item.price * item.qty) + '</strong><button type="button" data-cart-action="remove" data-cart-index="' + index + '" aria-label="Hapus item">×</button></div></div>';
  }).join("");
}

function receiptMarkup(data) {
  const items = (data.items || []).map(function(item) {
    return '<div class="receipt-item"><span>' + portal.escapeHtml(item.name) + ' × ' + item.qty + '</span><strong>' + portal.currency(item.total) + '</strong></div>';
  }).join("");
  const change = Math.max(0, portal.numberValue(data.cashAmount) - portal.numberValue(data.total));
  return '<div class="receipt-paper" id="receipt-print-area"><div class="receipt-brand"><img src="./logo.png" alt="Logo Warkop Pandan Sari"><strong>WARKOP PANDAN SARI</strong>' +
    '<small>Terima kasih telah berkunjung</small></div><hr><div class="receipt-meta"><span>No. transaksi</span><strong>' + portal.escapeHtml(data.id) + '</strong>' +
    '<span>Tanggal</span><strong>' + portal.escapeHtml(data.date) + '</strong><span>Kasir</span><strong>' + portal.escapeHtml(data.cashier) + '</strong>' +
    '<span>Pelanggan / meja</span><strong>' + portal.escapeHtml(data.customer || "UMUM") + '</strong></div><hr><div class="receipt-items">' + items + '</div><hr>' +
    '<div class="receipt-total"><span>TOTAL</span><strong>' + portal.currency(data.total) + '</strong>' +
    (data.cashAmount > 0 ? '<span>TUNAI</span><strong>' + portal.currency(data.cashAmount) + '</strong><span>KEMBALIAN</span><strong>' + portal.currency(change) + '</strong>' : '') +
    '</div><p class="receipt-thanks">Simpan struk ini sebagai bukti transaksi.</p></div>';
}

function renderPos() {
  const menus = filteredMenus();
  const categories = ["Semua"].concat(Array.from(new Set((portal.state.data.menu || []).map(getMenuCategory).filter(Boolean))));
  const openBills = getOrderGroups("OPEN");
  const paidOrders = getOrderGroups("LUNAS").slice(0, 8);
  const total = orderTotal();
  const change = cashAmount - total;
  const pending = portal.state.pendingOrders;

  pageContent.innerHTML =
    '<div class="section-heading"><div><span class="section-kicker">POINT OF SALE</span><h2>Kasir</h2><p>Penjualan, open bill, pembayaran, dan cetak struk.</p></div>' +
      '<span class="status-pill ' + (navigator.onLine === false ? "open" : "") + '">' + (navigator.onLine === false ? "● OFFLINE" : "● ONLINE") + '</span></div>' +
    (pending ? '<div class="offline-banner">⟳ ' + pending + ' transaksi menunggu sinkronisasi. Transaksi menggunakan ID unik agar aman dari pengiriman ulang.</div>' : '') +
    '<div class="pos-layout"><section class="panel pos-catalog"><div class="pos-catalog-head"><div><h3>Pilih menu</h3><p class="muted">Harga berasal dari sheet Menu.</p></div>' +
      '<label class="field pos-search"><span class="sr-only">Cari menu</span><input id="menu-search" type="search" value="' + portal.escapeHtml(searchQuery) + '" placeholder="Cari menu..."></label></div>' +
      '<div class="category-list">' + categories.map(function(category) {
        return '<button type="button" class="category-button ' + (category === selectedCategory ? "is-active" : "") + '" data-category="' + portal.escapeHtml(category) + '">' + portal.escapeHtml(category) + '</button>';
      }).join("") + '</div>' +
      (menus.length ? '<div class="menu-card-grid">' + menus.map(function(item) {
        const name = portal.menuName(item);
        return '<button type="button" class="menu-card" data-add-menu="' + portal.escapeHtml(name) + '"><span>' + portal.escapeHtml(name) + '</span><strong>' + portal.currency(portal.menuPrice(item)) + '</strong></button>';
      }).join("") + '</div>' : '<div class="table-empty">Tidak ada menu yang cocok.</div>') +
      '</section><section class="panel pos-billing"><div class="panel-head"><h3>Pesanan</h3><span>' + (selectedOpenBill ? "OPEN BILL" : "BARU") + '</span></div>' +
      (!selectedOpenBill ? '<label class="field pos-customer"><span>Pelanggan / meja</span><input id="customer-name" value="' + portal.escapeHtml(customerName) + '" placeholder="UMUM"></label>' : '') +
      '<div class="cart-list">' + renderCart() + '</div>' +
      '<div class="checkout-total"><span>Total pembayaran</span><strong>' + portal.currency(total) + '</strong></div>' +
      '<label class="field"><span>Uang tunai</span><input id="cash-amount" type="number" min="0" step="any" value="' + (cashAmount || "") + '" placeholder="Masukkan uang diterima"></label>' +
      '<div class="change-row"><span>Kembalian</span><strong id="change-due" class="' + (change < 0 ? "money-negative" : "money-positive") + '">' + portal.currency(Math.max(0, change)) + '</strong></div>' +
      '<div class="checkout-actions">' +
        (selectedOpenBill ? '<button class="button button-primary" type="button" data-pos-action="settle" ' + (!selectedOpenBill.items.length ? "disabled" : "") + '>Bayar open bill</button>' :
          '<button class="button button-primary" type="button" data-pos-action="pay" ' + (!cart.length ? "disabled" : "") + '>Bayar lunas</button><button class="button button-secondary" type="button" data-pos-action="open" ' + (!cart.length ? "disabled" : "") + '>Simpan open bill</button>') +
        '<button class="small-button danger" type="button" data-pos-action="clear">Kosongkan</button></div></section></div>' +
    '<div class="pos-history-grid"><section class="panel"><div class="panel-head"><h3>Open bill</h3><span>' + openBills.length + ' pesanan</span></div>' +
      (openBills.length ? '<div class="bill-list">' + openBills.map(function(order) {
        return '<button type="button" class="bill-card" data-open-bill="' + portal.escapeHtml(order.id) + '"><span><strong>' + portal.escapeHtml(order.customer) + '</strong><small>' +
          portal.escapeHtml(order.date + " " + order.time) + ' · ' + order.items.length + ' item</small></span><strong>' + portal.currency(order.total) + '</strong></button>';
      }).join("") + '</div>' : '<div class="table-empty">Tidak ada open bill.</div>') + '</section>' +
      '<section class="panel"><div class="panel-head"><h3>Struk terbaru</h3><span>' + paidOrders.length + ' transaksi</span></div>' +
      (paidOrders.length ? '<div class="bill-list">' + paidOrders.map(function(order) {
        return '<button type="button" class="bill-card" data-reprint-order="' + portal.escapeHtml(order.id) + '"><span><strong>' + portal.escapeHtml(order.customer) + '</strong><small>' +
          portal.escapeHtml(order.date + " " + order.time) + '</small></span><span>' + portal.currency(order.total) + ' · Cetak</span></button>';
      }).join("") + '</div>' : '<div class="table-empty">Belum ada transaksi lunas.</div>') + '</section></div>' +
    (receipt ? '<div id="receipt-modal" class="modal-backdrop"><section class="panel receipt-modal" role="dialog" aria-modal="true" aria-labelledby="receipt-title">' +
      '<div class="modal-heading"><h2 id="receipt-title">Struk transaksi</h2><button type="button" class="icon-button" data-pos-action="close-receipt" aria-label="Tutup">×</button></div>' +
      receiptMarkup(receipt) + '<div class="modal-actions receipt-actions"><button class="small-button" type="button" data-pos-action="close-receipt">Tutup</button>' +
      '<button class="button button-primary" type="button" data-pos-action="print">Cetak struk</button></div></section></div>' : '');
}

function addMenuToCart(name) {
  if (selectedOpenBill) {
    portal.showToast("Pilih pesanan baru sebelum menambah menu.", true);
    return;
  }
  const menu = (portal.state.data.menu || []).find(function(item) {
    return portal.menuName(item) === name;
  });
  if (!menu) return portal.showToast("Menu tidak ditemukan. Sinkronkan data lalu coba lagi.", true);
  const existing = cart.find(function(item) { return item.name === name; });
  if (existing) existing.qty++;
  else cart.push({ name: name, qty: 1, price: portal.menuPrice(menu) });
  renderPos();
}

function createReceipt(orderData, response) {
  const items = Array.isArray(response.items) ? response.items : orderData.items.map(function(item) {
    return { name: item.name, qty: item.qty, total: item.total || 0 };
  });
  return {
    id: response.id || orderData.id,
    date: new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(new Date()),
    cashier: portal.state.session.user.name,
    customer: orderData.customer || "UMUM",
    items: items,
    total: portal.numberValue(response.total) || items.reduce(function(sum, item) { return sum + portal.numberValue(item.total); }, 0),
    cashAmount: portal.numberValue(orderData.cashAmount)
  };
}

async function submitOrder(status) {
  if (selectedOpenBill && status !== "LUNAS") return portal.showToast("Open bill yang dipilih hanya dapat dilunasi.", true);
  if (!selectedOpenBill && !cart.length) return portal.showToast("Keranjang masih kosong.", true);
  const total = orderTotal();
  if ((selectedOpenBill || status === "LUNAS") && cashAmount < total) {
    return portal.showToast("Uang tunai kurang dari total pembayaran.", true);
  }

  const button = pageContent.querySelector('[data-pos-action="' + (selectedOpenBill ? "settle" : status === "OPEN" ? "open" : "pay") + '"]');
  portal.setButtonLoading(button, true, "Memproses...");
  const orderData = selectedOpenBill ? {
    id: selectedOpenBill.id,
    customer: selectedOpenBill.customer,
    cashAmount: cashAmount
  } : {
    id: makeOrderId(),
    items: cart.map(function(item) { return { name: item.name, qty: item.qty }; }),
    status: status,
    customer: customerName.trim() || "UMUM",
    cashAmount: cashAmount
  };
  const action = selectedOpenBill ? "settle_order" : "create_order";
  try {
    const response = await portal.api(action, orderData);
    if (response.queued) {
      cart = [];
      selectedOpenBill = null;
      customerName = "";
      cashAmount = 0;
      renderPos();
      portal.showToast("Transaksi tersimpan di perangkat dan akan dikirim saat koneksi tersedia.");
      return;
    }
    if (status === "LUNAS") receipt = createReceipt(orderData, response);
    cart = [];
    selectedOpenBill = null;
    customerName = "";
    cashAmount = 0;
    await portal.refreshData(true);
    renderPos();
    portal.showToast(status === "OPEN" ? "Open bill berhasil disimpan." : "Pembayaran berhasil. Struk siap dicetak.");
  } catch (error) {
    portal.showToast(error.message, true);
  } finally {
    portal.setButtonLoading(button, false);
  }
}

function printReceipt() {
  window.print();
}

window.addEventListener("pandan:ready", renderPos);
window.addEventListener("pandan:data", renderPos);
window.addEventListener("pandan:outbox", renderPos);
window.addEventListener("online", renderPos);
window.addEventListener("offline", renderPos);
window.addEventListener("pandan:order-synced", function(event) {
  const detail = event.detail;
  if (!detail || detail.action !== "create_order" && detail.action !== "settle_order") return;
  if ((detail.data.status || "LUNAS") !== "OPEN") {
    receipt = createReceipt(detail.data, detail.response);
  }
  renderPos();
  portal.showToast("Transaksi offline sudah disinkronkan.");
});

document.addEventListener("input", function(event) {
  if (event.target.id === "menu-search") {
    searchQuery = event.target.value;
    renderPos();
    const input = document.getElementById("menu-search");
    input.focus();
    input.setSelectionRange(searchQuery.length, searchQuery.length);
  } else if (event.target.id === "customer-name") {
    customerName = event.target.value;
  } else if (event.target.id === "cash-amount") {
    cashAmount = portal.numberValue(event.target.value);
    const due = cashAmount - orderTotal();
    const target = document.getElementById("change-due");
    target.textContent = portal.currency(Math.max(0, due));
    target.classList.toggle("money-negative", due < 0);
    target.classList.toggle("money-positive", due >= 0);
  }
});

document.addEventListener("click", function(event) {
  const category = event.target.closest("[data-category]");
  if (category) {
    selectedCategory = category.dataset.category;
    return renderPos();
  }
  const menuButton = event.target.closest("[data-add-menu]");
  if (menuButton) return addMenuToCart(menuButton.dataset.addMenu);

  const cartButton = event.target.closest("[data-cart-action]");
  if (cartButton) {
    const index = Number(cartButton.dataset.cartIndex);
    const item = cart[index];
    if (!item) return;
    if (cartButton.dataset.cartAction === "plus") item.qty++;
    if (cartButton.dataset.cartAction === "minus") item.qty = Math.max(1, item.qty - 1);
    if (cartButton.dataset.cartAction === "remove") cart.splice(index, 1);
    return renderPos();
  }

  const openButton = event.target.closest("[data-open-bill]");
  if (openButton) {
    selectedOpenBill = getOrderGroups("OPEN").find(function(order) { return order.id === openButton.dataset.openBill; }) || null;
    cashAmount = 0;
    return renderPos();
  }

  const reprintButton = event.target.closest("[data-reprint-order]");
  if (reprintButton) {
    const order = getOrderGroups("LUNAS").find(function(item) { return item.id === reprintButton.dataset.reprintOrder; });
    if (!order) return portal.showToast("Data struk tidak ditemukan.", true);
    receipt = {
      id: order.id,
      date: order.date + " " + order.time,
      cashier: order.cashier,
      customer: order.customer,
      items: order.items,
      total: order.total,
      cashAmount: 0
    };
    return renderPos();
  }

  const actionButton = event.target.closest("[data-pos-action]");
  if (!actionButton) return;
  const action = actionButton.dataset.posAction;
  if (action === "pay" || action === "settle") return submitOrder("LUNAS");
  if (action === "open") return submitOrder("OPEN");
  if (action === "clear") {
    cart = [];
    selectedOpenBill = null;
    customerName = "";
    cashAmount = 0;
    return renderPos();
  }
  if (action === "close-receipt") {
    receipt = null;
    return renderPos();
  }
  if (action === "print") printReceipt();
});

window.addEventListener("afterprint", function() {
  if (receipt) {
    receipt = null;
    renderPos();
  }
});
