const GAS_BRIDGE_WEB_APP_URL = "https://script.google.com/macros/s/AKfycbwDr3oxOkRJ3QABVheIvdbJw2gN2DzVpoHnneCvcWlSUn9KPBgPCBrAW1ZoTBvhkDys4A/exec";
const pageName = document.body.dataset.page;
const DATA_CACHE_PREFIX = "pandan-portal-data-v1:";
const REPORT_CACHE_PREFIX = "pandan-report-";
const ORDER_OUTBOX_KEY = "pandan-portal-order-outbox-v1";
const pageInfo = {
  dashboard: { title: "Ringkasan", file: "dashboard.html", icon: "◫", role: "owner" },
  pos: { title: "Kasir", file: "pos.html", icon: "▣", role: "all" },
  transactions: { title: "Transaksi", file: "transactions.html", icon: "↗", role: "owner" },
  inventory: { title: "Persediaan", file: "inventory.html", icon: "▤", role: "owner" },
  menus: { title: "Menu", file: "menus.html", icon: "◉", role: "owner" },
  performance: { title: "Kinerja & Resep", file: "performance.html", icon: "◒", role: "owner" },
  budget: { title: "Budget vs Aktual", file: "budget.html", icon: "▥", role: "owner" },
  closing: { title: "Closing Shift", file: "closing.html", icon: "◷", role: "staff" },
  reports: { title: "Laporan", file: "reports.html", icon: "⌁", role: "owner" }
};
const state = {
  session: null,
  data: { transactions: [], menu: [], resep: [], stockData: { stock: [] } },
  performance: [],
  cachedAt: null,
  pendingOrders: 0
};
let toastTimer;
let flushingOrders = false;

function createRequestId() {
  if (!window.crypto || !window.crypto.getRandomValues) {
    throw new Error("Browser tidak mendukung koneksi aman ke backend.");
  }
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, function(byte) { return byte.toString(16).padStart(2, "0"); }).join("");
}

function isAppsScriptOrigin(origin) {
  try {
    const hostname = new URL(origin).hostname.toLowerCase();
    return hostname === "script.google.com" ||
      hostname === "script.googleusercontent.com" ||
      hostname.endsWith(".script.googleusercontent.com") ||
      hostname.endsWith("-script.googleusercontent.com");
  } catch (error) {
    return false;
  }
}

function currentUserKey() {
  return state.session && state.session.user ? String(state.session.user.name || "").toLowerCase().trim() : "";
}

function readOrderOutbox() {
  const raw = localStorage.getItem(ORDER_OUTBOX_KEY);
  if (!raw) return [];
  const queue = JSON.parse(raw);
  if (!Array.isArray(queue)) throw new Error("Antrian transaksi lokal tidak valid. Hubungi Owner sebelum menghapus data browser.");
  return queue;
}

function updatePendingOrderCount() {
  const userKey = currentUserKey();
  try {
    state.pendingOrders = readOrderOutbox().filter(function(entry) { return entry.userKey === userKey; }).length;
  } catch (error) {
    state.pendingOrders = 0;
    showToast(error.message, true);
  }
  window.dispatchEvent(new CustomEvent("pandan:outbox", { detail: { pending: state.pendingOrders } }));
}

function queueOrder(action, data) {
  const userKey = currentUserKey();
  if (!userKey || !data || !data.id) throw new Error("Transaksi offline tidak dapat disimpan tanpa akun dan ID pesanan.");
  const queue = readOrderOutbox();
  const queueKey = action + ":" + data.id;
  if (!queue.some(function(entry) { return entry.queueKey === queueKey; })) {
    queue.push({ queueKey: queueKey, action: action, data: data, userKey: userKey, createdAt: Date.now() });
    localStorage.setItem(ORDER_OUTBOX_KEY, JSON.stringify(queue));
  }
  updatePendingOrderCount();
  return { success: true, queued: true, id: data.id };
}

function isQueueableOrder(action, data) {
  return (action === "create_order" || action === "settle_order") && data && !!data.id;
}

function cacheKeyForUser() {
  return DATA_CACHE_PREFIX + encodeURIComponent(currentUserKey());
}

function readDataCache() {
  try {
    const raw = localStorage.getItem(cacheKeyForUser());
    if (!raw) return null;
    const cached = JSON.parse(raw);
    if (!cached || !cached.data || !Array.isArray(cached.data.transactions)) {
      throw new Error("Format cache data portal tidak valid.");
    }
    return cached;
  } catch (error) {
    try { localStorage.removeItem(cacheKeyForUser()); }
    catch (storageError) { console.error("Cache portal rusak dan tidak dapat dibersihkan:", storageError); }
    showToast("Cache lokal rusak dan telah dibersihkan. Data akan dimuat ulang.", true);
    return null;
  }
}

function saveDataCache() {
  const data = Object.assign({}, state.data, {
    transactions: (state.data.transactions || []).slice(-1500)
  });
  try {
    localStorage.setItem(cacheKeyForUser(), JSON.stringify({
      savedAt: Date.now(),
      data: data,
      performance: state.performance
    }));
    state.cachedAt = Date.now();
  } catch (error) {
    showToast("Data sudah tersinkron, tetapi cache offline gagal disimpan: " + error.message, true);
  }
}

function clearPortalCaches() {
  try {
    const keys = Object.keys(localStorage).filter(function(key) {
      return key.indexOf(DATA_CACHE_PREFIX) === 0 || key.indexOf(REPORT_CACHE_PREFIX) === 0;
    });
    keys.forEach(function(key) { localStorage.removeItem(key); });
  } catch (error) {
    console.error("Cache portal tidak dapat dibersihkan:", error);
  }
}

function registerServiceWorker() {
  if (!window.isSecureContext || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("./sw.js").catch(function(error) {
    console.error("Service worker portal gagal didaftarkan:", error);
  });
}

function api(action, data, bypassOutbox) {
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(GAS_BRIDGE_WEB_APP_URL)) {
    return Promise.reject(new Error("URL Web App bridge belum diatur di app.js."));
  }
  data = data || {};
  const queueable = isQueueableOrder(action, data);
  if (navigator.onLine === false) {
    if (queueable && !bypassOutbox) {
      try { return Promise.resolve(queueOrder(action, data)); }
      catch (error) { return Promise.reject(error); }
    }
    return Promise.reject(new Error("Aksi ini membutuhkan koneksi internet."));
  }

  const requestId = createRequestId();
  const frame = document.createElement("iframe");
  const form = document.createElement("form");
  frame.name = "gas-" + requestId;
  frame.title = "Koneksi backend";
  frame.hidden = true;
  form.hidden = true;
  form.method = "POST";
  form.action = GAS_BRIDGE_WEB_APP_URL;
  form.target = frame.name;
  form.acceptCharset = "UTF-8";

  const input = document.createElement("input");
  input.type = "hidden";
  input.name = "portalRequest";
  input.value = JSON.stringify({
    requestId: requestId,
    action: action,
    token: state.session ? state.session.token : "",
    data: data || {}
  });
  form.appendChild(input);

  return new Promise(function(resolve, reject) {
    let done = false;
    const cleanup = function() {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      window.removeEventListener("message", onMessage);
      form.remove();
      frame.remove();
    };
    const timeout = setTimeout(function() {
      cleanup();
      const error = new Error("Backend tidak merespons. Periksa URL deployment dan akses Web App.");
      if (queueable && !bypassOutbox) {
        try { resolve(queueOrder(action, data)); }
        catch (queueError) { reject(queueError); }
      } else {
        reject(error);
      }
    }, 30000);
    const onMessage = function(event) {
      if (!isAppsScriptOrigin(event.origin)) return;
      const message = event.data;
      if (!message || message.source !== "pandan-sari-api" || message.requestId !== requestId) return;
      cleanup();
      if (!message.response || message.response.error) {
        reject(new Error(message.response ? message.response.error : "Respons backend tidak valid."));
      } else {
        resolve(message.response);
      }
    };

    window.addEventListener("message", onMessage);
    document.body.append(frame, form);
    form.submit();
  });
}

async function flushQueuedOrders() {
  if (!state.session || navigator.onLine === false || flushingOrders) return;
  flushingOrders = true;
  let sent = 0;
  try {
    const userKey = currentUserKey();
    const queue = readOrderOutbox().filter(function(entry) { return entry.userKey === userKey; });
    for (let i = 0; i < queue.length; i++) {
      const entry = queue[i];
      try {
        const result = await api(entry.action, entry.data, true);
        const currentQueue = readOrderOutbox().filter(function(item) { return item.queueKey !== entry.queueKey; });
        localStorage.setItem(ORDER_OUTBOX_KEY, JSON.stringify(currentQueue));
        updatePendingOrderCount();
        sent++;
        window.dispatchEvent(new CustomEvent("pandan:order-synced", {
          detail: { action: entry.action, data: entry.data, response: result }
        }));
      } catch (error) {
        if (error.message.indexOf("Sesi berakhir") >= 0) {
          clearSession();
          return;
        }
        showToast("Sinkronisasi transaksi tertunda: " + error.message, true);
        break;
      }
    }
    if (sent) {
      await refreshData();
      showToast(sent + " transaksi offline berhasil disinkronkan.");
    }
  } catch (error) {
    showToast("Antrian transaksi tidak dapat dibaca: " + error.message, true);
  } finally {
    flushingOrders = false;
  }
}

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, function(character) {
    return {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[character];
  });
}

function valueFrom(row, keys, fallback) {
  for (let i = 0; i < keys.length; i++) {
    if (row && row[keys[i]] !== undefined && row[keys[i]] !== null && row[keys[i]] !== "") {
      return row[keys[i]];
    }
  }
  return fallback == null ? "" : fallback;
}

function menuName(item) {
  return valueFrom(item, ["NamaMenu", "Nama Menu", "Menu", "namaMenu", "Nama"], Object.values(item || {})[1]);
}

function menuCode(item) {
  return valueFrom(item, ["Penulisan", "Kode", "ID", "id"], Object.values(item || {})[0]);
}

function menuPrice(item) {
  return Number(valueFrom(item, ["Harga", "harga", "Price"], 0)) || 0;
}

function stockName(item) {
  return valueFrom(item, ["Barang", "Nama Barang", "barang", "Nama"], Object.values(item || {})[0]);
}

function stockValue(item, key, fallback) {
  const aliases = {
    Awal: ["Awal", "Stok Awal", "awal"],
    Masuk: ["Masuk", "masuk"],
    Keluar: ["Keluar", "keluar"],
    Terpakai: ["Terpakai", "terpakai"],
    Satuan: ["Satuan", "satuan"],
    "Harga Beli": ["Harga Beli", "Harga", "hargaBeli"],
    Keterangan: ["Keterangan", "Kategori", "keterangan"],
    Expired: ["Expired", "Kadaluarsa", "expired"]
  };
  return valueFrom(item, aliases[key] || [key], fallback);
}

function numberValue(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function currency(value) {
  return "Rp " + Math.round(numberValue(value)).toLocaleString("id-ID");
}

function todayText() {
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(new Date());
}

function todaySheetDate() {
  const now = new Date();
  return [String(now.getDate()).padStart(2, "0"), String(now.getMonth() + 1).padStart(2, "0"), now.getFullYear()].join("/");
}

function localIsoDate(date) {
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
}

function asDate(value) {
  if (value instanceof Date) return value;
  const text = String(value || "");
  const parts = text.split("/");
  if (parts.length === 3) return new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]));
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function shortDate(value) {
  const date = asDate(value);
  return date ? new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric" }).format(date) : String(value || "-");
}

function currentRows() {
  return state.data.transactions || [];
}

function stockRows() {
  return state.data.stockData && state.data.stockData.stock ? state.data.stockData.stock : [];
}

function isOwner() {
  return !!state.session && state.session.user.level === "owner";
}

function canAccessPage(name) {
  if (!state.session || !pageInfo[name]) return false;
  return pageInfo[name].role === "all" ||
    (pageInfo[name].role === "owner" && isOwner()) ||
    (pageInfo[name].role === "staff" && !isOwner());
}

function defaultPage() {
  return isOwner() ? "dashboard.html" : "pos.html";
}

function showToast(message, isError) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.toggle("error", !!isError);
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function() { toast.classList.remove("show"); }, 3600);
}

function setButtonLoading(button, loading, label) {
  if (!button) return;
  button.disabled = loading;
  if (loading) {
    button.dataset.originalHtml = button.innerHTML;
    button.textContent = label || "Memproses...";
  } else if (button.dataset.originalHtml) {
    button.innerHTML = button.dataset.originalHtml;
    delete button.dataset.originalHtml;
  }
}

function statCard(label, value, note, icon) {
  return '<article class="stat-card"><div class="stat-top"><span>' + escapeHtml(label) + '</span><span class="stat-icon">' + escapeHtml(icon) + '</span></div><div class="stat-value">' + escapeHtml(value) + '</div><div class="stat-note">' + escapeHtml(note) + '</div></article>';
}

function saleForm() {
  const options = (state.data.menu || []).map(function(item) {
    return '<option value="' + escapeHtml(menuName(item)) + '">' + escapeHtml(menuName(item)) + " — " + currency(menuPrice(item)) + "</option>";
  }).join("");
  return '<form class="quick-sale sale-form" data-form="sale">' +
    '<label class="field"><span>Pilih menu</span><select name="menu" required><option value="">Pilih menu...</option>' + options + '</select></label>' +
    '<div class="field-row"><label class="field"><span>Jumlah</span><input name="qty" type="number" min="1" step="1" value="1" required></label>' +
    '<label class="field"><span>Pelanggan / meja</span><input name="customer" placeholder="UMUM"></label></div>' +
    '<button class="button button-primary" type="submit"><span>Simpan transaksi</span><span aria-hidden="true">↗</span></button>' +
    '</form>';
}

function transactionTable(rows, showActions) {
  if (!rows.length) return '<div class="table-empty">Belum ada transaksi untuk ditampilkan.</div>';
  return '<div class="table-wrap"><table><thead><tr><th>TANGGAL</th><th>ITEM</th><th>QTY</th><th>MASUK</th><th>KELUAR</th><th>STATUS</th>' +
    (showActions && isOwner() ? "<th></th>" : "") +
    '</tr></thead><tbody>' + rows.map(function(row) {
      const status = String(row.status || "LUNAS").toUpperCase();
      return '<tr><td>' + escapeHtml(shortDate(row.tanggal)) + '<small>' + escapeHtml(row.jam || "") + '</small></td>' +
        '<td>' + escapeHtml(row.keterangan || "-") + '<small>' + escapeHtml(row.karyawan || "") + '</small></td>' +
        '<td>' + escapeHtml(row.qty || 0) + '</td><td class="money-positive">' + currency(row.masuk) + '</td>' +
        '<td class="money-negative">' + currency(row.keluar) + '</td><td><span class="status-pill ' + (status === "OPEN" ? "open" : "") + '">' + escapeHtml(status) + '</span></td>' +
        (showActions && isOwner() ? '<td>' + (Number(row.rowNumber) >= 2 ? '<button class="small-button danger" data-delete-transaction="' + escapeHtml(row.idTransaksi) + '" data-delete-row="' + escapeHtml(row.rowNumber) + '">Hapus</button>' : '') + '</td>' : "") +
        '</tr>';
    }).join("") + "</tbody></table></div>";
}

function renderShell() {
  const page = pageInfo[pageName];
  if (!page) return;
  const nav = Object.keys(pageInfo).filter(canAccessPage).map(function(key) {
    const item = pageInfo[key];
    return '<a class="nav-item ' + (key === pageName ? "is-active" : "") + '" href="./' + item.file + '" ' +
      (key === pageName ? 'aria-current="page"' : "") + '><span class="nav-icon">' + item.icon + '</span>' + item.title + '</a>';
  }).join("");
  document.title = page.title + " — Warkop Pandan Sari";
  document.getElementById("app-shell").innerHTML =
    '<main class="app-layout"><aside class="sidebar">' +
      '<a class="brand sidebar-brand" href="./' + defaultPage() + '" aria-label="Warkop Pandan Sari">' +
        '<span class="brand-mark"><img class="app-logo" src="./logo.png" alt="" hidden><span class="app-fallback">PS</span></span>' +
        '<span class="brand-copy"><strong>pandan sari</strong><small>MANAGEMENT</small></span></a>' +
      '<div class="sidebar-label">WORKSPACE</div><nav class="main-nav" aria-label="Navigasi utama">' + nav + '</nav>' +
      '<div class="sidebar-bottom"><div class="shift-card"><span class="shift-light"></span><div><strong>Sistem aktif</strong><small>Data tersinkron melalui Apps Script</small></div></div>' +
        '<button id="change-password-button" class="logout-button" type="button"><span>⌁</span> Ganti password</button>' +
        '<button id="logout-button" class="logout-button" type="button"><span>↪</span> Keluar</button></div></aside>' +
      '<section class="workspace"><header class="topbar">' +
        '<div class="topbar-title"><span class="eyebrow">WARKOP PANDAN SARI</span><h1>' + page.title + '</h1></div>' +
        '<div class="topbar-actions"><span class="today-label">' + todayText() + '</span>' +
          '<button id="refresh-button" class="icon-button" type="button" title="Muat ulang data" aria-label="Muat ulang data">↻</button>' +
          '<button id="change-password-mobile" class="icon-button mobile-logout" type="button" title="Ganti password" aria-label="Ganti password">⌁</button>' +
          '<button id="mobile-logout-button" class="icon-button mobile-logout" type="button" title="Keluar" aria-label="Keluar">↪</button>' +
          '<div class="user-chip"><span class="user-avatar"></span><span><strong class="user-name"></strong><small class="user-role"></small></span></div></div></header>' +
        '<div id="toast" class="toast" role="status" aria-live="polite"></div>' +
        '<div id="page-content" class="page-content"><div class="loading-state"><span class="spinner"></span><span>Memuat data...</span></div></div>' +
        '<footer class="workspace-footer"><span>© ' + new Date().getFullYear() + ' WARKOP PANDAN SARI</span><span>MADE FOR A BETTER SHIFT <i>✳</i></span></footer>' +
      '</section></main>' +
      '<div id="change-password-modal" class="modal-backdrop" hidden><section class="panel modal-card" role="dialog" aria-modal="true" aria-labelledby="change-password-title">' +
        '<h2 id="change-password-title">Ganti password</h2><p class="muted">Password baru minimal 8 karakter. Setelah diganti, silakan masuk kembali.</p>' +
        '<form id="change-password-form" class="form-panel"><label class="field"><span>Password lama</span><input name="oldPassword" type="password" autocomplete="current-password" required></label>' +
        '<label class="field"><span>Password baru</span><input name="newPassword" type="password" minlength="8" maxlength="128" autocomplete="new-password" required></label>' +
        '<label class="field"><span>Ulangi password baru</span><input name="confirmPassword" type="password" minlength="8" maxlength="128" autocomplete="new-password" required></label>' +
        '<div class="modal-actions"><button id="change-password-cancel" class="small-button" type="button">Batal</button><button class="button button-primary" type="submit">Simpan password</button></div></form></section></div>';

  const user = state.session.user;
  document.querySelector(".user-name").textContent = user.name;
  document.querySelector(".user-role").textContent = user.level.toUpperCase();
  document.querySelector(".user-avatar").textContent = (user.name || "PS").slice(0, 2).toUpperCase();
  document.querySelectorAll(".app-logo").forEach(function(image) {
    image.addEventListener("load", function() {
      image.hidden = false;
      image.parentElement.querySelector(".app-fallback").hidden = true;
    });
    image.addEventListener("error", function() { image.hidden = true; });
  });
  document.getElementById("refresh-button").addEventListener("click", refreshData);
  document.getElementById("logout-button").addEventListener("click", logout);
  document.getElementById("mobile-logout-button").addEventListener("click", logout);
  document.getElementById("change-password-button").addEventListener("click", openPasswordModal);
  document.getElementById("change-password-mobile").addEventListener("click", openPasswordModal);
  document.getElementById("change-password-cancel").addEventListener("click", closePasswordModal);
  document.getElementById("change-password-form").addEventListener("submit", changePassword);
}

function redirectToLogin() {
  const next = encodeURIComponent(pageInfo[pageName] ? pageInfo[pageName].file : defaultPage());
  window.location.replace("./index.html?next=" + next);
}

function clearSession() {
  sessionStorage.removeItem("pandan-portal-session");
  state.session = null;
  clearPortalCaches();
  redirectToLogin();
}

function openPasswordModal() {
  document.getElementById("change-password-modal").hidden = false;
  document.querySelector('#change-password-form [name="oldPassword"]').focus();
}

function closePasswordModal() {
  document.getElementById("change-password-modal").hidden = true;
  document.getElementById("change-password-form").reset();
}

async function changePassword(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const values = new FormData(form);
  const newPassword = String(values.get("newPassword") || "");
  if (newPassword !== values.get("confirmPassword")) {
    showToast("Konfirmasi password baru tidak sama.", true);
    return;
  }
  const button = form.querySelector('button[type="submit"]');
  setButtonLoading(button, true, "Menyimpan...");
  try {
    const result = await api("change_password", {
      oldPassword: values.get("oldPassword"),
      newPassword: newPassword
    });
    closePasswordModal();
    showToast(result.msg || "Password berhasil diubah.");
    setTimeout(clearSession, 1600);
  } catch (error) {
    showToast(error.message, true);
  } finally {
    setButtonLoading(button, false);
  }
}

async function loadData() {
  state.data = await api("initial_data");
  if (pageName === "dashboard" || pageName === "performance") state.performance = await api("menu_performance");
}

function publishDataEvent(eventName) {
  window.dispatchEvent(new CustomEvent(eventName, { detail: state }));
}

async function refreshData(silent) {
  const content = document.getElementById("page-content");
  if (!silent && content) content.innerHTML = '<div class="loading-state"><span class="spinner"></span><span>Menyinkronkan data...</span></div>';
  try {
    await loadData();
    saveDataCache();
    publishDataEvent("pandan:data");
    if (!silent) showToast("Data berhasil diperbarui.");
    return true;
  } catch (error) {
    if (error.message.indexOf("Sesi berakhir") >= 0) {
      clearSession();
      return false;
    }
    showToast(error.message, true);
    return false;
  }
}

async function logout() {
  try {
    if (state.session) await api("logout");
  } catch (error) {
    showToast(error.message, true);
  }
  clearSession();
}

function initialize() {
  registerServiceWorker();
  if (pageName === "login") {
    const logo = document.getElementById("brand-logo");
    if (logo) {
      logo.addEventListener("load", function() {
        logo.hidden = false;
        document.getElementById("brand-fallback").hidden = true;
      });
      logo.addEventListener("error", function() { logo.hidden = true; });
    }
    document.querySelectorAll(".mobile-logo").forEach(function(image) {
      image.addEventListener("load", function() {
        image.hidden = false;
        image.parentElement.querySelector(".mobile-fallback").hidden = true;
      });
      image.addEventListener("error", function() { image.hidden = true; });
    });
    return;
  }

  let saved;
  try {
    saved = sessionStorage.getItem("pandan-portal-session");
  } catch (error) {
    console.error("Sesi portal tidak dapat dibaca:", error);
    showToast("Penyimpanan sesi browser tidak tersedia.", true);
    redirectToLogin();
    return;
  }
  if (!saved) return redirectToLogin();
  try {
    state.session = JSON.parse(saved);
  } catch (error) {
    sessionStorage.removeItem("pandan-portal-session");
    return redirectToLogin();
  }
  if (!state.session || !state.session.token || !state.session.user ||
      !state.session.user.name || !state.session.user.level) {
    sessionStorage.removeItem("pandan-portal-session");
    return redirectToLogin();
  }
  if (!pageInfo[pageName]) return redirectToLogin();
  if (!canAccessPage(pageName)) return window.location.replace("./" + defaultPage());

  renderShell();
  updatePendingOrderCount();
  const cached = readDataCache();
  let hasRenderedInitialData = false;
  const modulesReady = new Promise(function(resolve) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", resolve, { once: true });
    } else {
      setTimeout(resolve, 0);
    }
  });
  if (cached) {
    state.data = cached.data;
    state.performance = Array.isArray(cached.performance) ? cached.performance : [];
    state.cachedAt = cached.savedAt || null;
    modulesReady.then(function() {
      hasRenderedInitialData = true;
      publishDataEvent("pandan:ready");
    });
  }
  loadData().then(function() {
    saveDataCache();
    modulesReady.then(function() {
      if (hasRenderedInitialData) publishDataEvent("pandan:data");
      else {
        hasRenderedInitialData = true;
        publishDataEvent("pandan:ready");
      }
    });
    flushQueuedOrders();
  }).catch(function(error) {
    if (error.message.indexOf("Sesi berakhir") >= 0) return clearSession();
    if (!cached) {
      const content = document.getElementById("page-content");
      if (content) content.innerHTML = '<div class="empty-state">' + escapeHtml(error.message) + '</div>';
      showToast("Data belum dapat dimuat.", true);
    } else {
      showToast("Menampilkan cache lokal; sinkronisasi gagal: " + error.message, true);
    }
  });
  window.addEventListener("online", function() {
    refreshData(true).then(flushQueuedOrders);
  });
  document.addEventListener("visibilitychange", function() {
    if (document.visibilityState === "visible" && navigator.onLine !== false) {
      refreshData(true).then(flushQueuedOrders);
    }
  });
  setInterval(function() {
    if (document.visibilityState === "visible" && navigator.onLine !== false) refreshData(true);
  }, 120000);
}

window.PandanPortal = {
  state: state,
  api: api,
  escapeHtml: escapeHtml,
  valueFrom: valueFrom,
  menuName: menuName,
  menuCode: menuCode,
  menuPrice: menuPrice,
  stockName: stockName,
  stockValue: stockValue,
  numberValue: numberValue,
  currency: currency,
  shortDate: shortDate,
  localIsoDate: localIsoDate,
  todaySheetDate: todaySheetDate,
  statCard: statCard,
  saleForm: saleForm,
  transactionTable: transactionTable,
  currentRows: currentRows,
  stockRows: stockRows,
  isOwner: isOwner,
  pendingOrderCount: function() { updatePendingOrderCount(); return state.pendingOrders; },
  showToast: showToast,
  setButtonLoading: setButtonLoading,
  refreshData: refreshData,
  clearSession: clearSession,
  flushQueuedOrders: flushQueuedOrders
};

initialize();
