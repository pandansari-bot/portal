const CACHE_NAME = "pandan-portal-shell-v3";
const SHELL_FILES = [
  "./",
  "./index.html",
  "./dashboard.html",
  "./pos.html",
  "./transactions.html",
  "./inventory.html",
  "./menus.html",
  "./performance.html",
  "./budget.html",
  "./closing.html",
  "./reports.html",
  "./style.css",
  "./app.js",
  "./login.js",
  "./dashboard.js",
  "./pos.js",
  "./transactions.js",
  "./inventory.js",
  "./menus.js",
  "./performance.js",
  "./budget.js",
  "./closing.js",
  "./reports.js"
];

self.addEventListener("install", function(event) {
  event.waitUntil(caches.open(CACHE_NAME).then(function(cache) {
    return cache.addAll(SHELL_FILES);
  }));
  self.skipWaiting();
});

self.addEventListener("activate", function(event) {
  event.waitUntil(caches.keys().then(function(names) {
    return Promise.all(names.filter(function(name) {
      return name.indexOf("pandan-portal-shell-") === 0 && name !== CACHE_NAME;
    }).map(function(name) {
      return caches.delete(name);
    }));
  }).then(function() {
    return self.clients.claim();
  }));
});

self.addEventListener("fetch", function(event) {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  const networkUpdate = caches.open(CACHE_NAME).then(function(cache) {
    return fetch(request).then(function(response) {
      if (response && response.ok) cache.put(request, response.clone());
      return response;
    });
  });
  event.waitUntil(networkUpdate.catch(function(error) {
    console.warn("Cache shell portal tetap dipakai; pembaruan jaringan gagal:", error);
  }));
  event.respondWith(caches.match(request, { ignoreSearch: true }).then(function(cached) {
    if (cached) return cached;
    return networkUpdate.catch(function() {
      if (request.mode === "navigate") {
        return caches.match(new URL("./index.html", self.registration.scope).href);
      }
      throw new Error("Aset portal tidak tersedia saat offline.");
    });
  }));
});
