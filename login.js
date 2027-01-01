const portal = window.PandanPortal;
const loginForm = document.getElementById("login-form");
const loginButton = document.getElementById("login-button");
const loginError = document.getElementById("login-error");
const allowedPages = ["dashboard.html", "pos.html", "transactions.html", "inventory.html", "menus.html", "performance.html", "budget.html", "closing.html", "reports.html"];
const requestedPage = new URLSearchParams(window.location.search).get("next");

function canOpenRequestedPage(user) {
  if (!allowedPages.includes(requestedPage)) return false;
  return user.level === "owner" || requestedPage === "pos.html" || requestedPage === "closing.html";
}

function destinationForUser(user) {
  return canOpenRequestedPage(user) ? requestedPage : user.level === "owner" ? "dashboard.html" : "pos.html";
}

try {
  const savedSession = JSON.parse(sessionStorage.getItem("pandan-portal-session") || "null");
  if (savedSession && savedSession.token && savedSession.user && savedSession.user.level) {
    window.location.replace("./" + destinationForUser(savedSession.user));
  }
} catch (error) {
  sessionStorage.removeItem("pandan-portal-session");
}

document.getElementById("toggle-password").addEventListener("click", function() {
  const password = document.getElementById("password");
  const visible = password.type === "password";
  password.type = visible ? "text" : "password";
  this.textContent = visible ? "HIDE" : "SHOW";
  this.setAttribute("aria-label", visible ? "Sembunyikan password" : "Tampilkan password");
});

const accountModal = document.getElementById("account-help-modal");
const forgotForm = document.getElementById("forgot-password-form");
const resetForm = document.getElementById("reset-password-form");
const accountMessage = document.getElementById("account-help-message");

document.getElementById("forgot-password-open").addEventListener("click", function() {
  accountModal.hidden = false;
  forgotForm.hidden = false;
  resetForm.hidden = true;
  accountMessage.textContent = "";
  forgotForm.elements.identifier.value = loginForm.elements.username.value.trim();
  forgotForm.elements.identifier.focus();
});
document.getElementById("account-help-close").addEventListener("click", function() {
  accountModal.hidden = true;
});
accountModal.addEventListener("click", function(event) {
  if (event.target === accountModal) accountModal.hidden = true;
});

forgotForm.addEventListener("submit", async function(event) {
  event.preventDefault();
  const button = document.getElementById("forgot-password-button");
  const identifier = forgotForm.elements.identifier.value.trim();
  accountMessage.textContent = "";
  portal.setButtonLoading(button, true, "Mengirim kode...");
  try {
    const result = await portal.api("forgot_password", { identifier: identifier });
    accountMessage.textContent = result.msg || "Jika akun terdaftar, kode reset akan dikirim.";
    accountMessage.classList.add("is-success");
    resetForm.elements.identifier.value = identifier;
    forgotForm.hidden = true;
    resetForm.hidden = false;
    resetForm.elements.code.focus();
  } catch (error) {
    accountMessage.textContent = error.message;
    accountMessage.classList.remove("is-success");
  } finally {
    portal.setButtonLoading(button, false);
  }
});

resetForm.addEventListener("submit", async function(event) {
  event.preventDefault();
  const values = new FormData(resetForm);
  const newPassword = String(values.get("newPassword") || "");
  if (newPassword !== values.get("confirmPassword")) {
    accountMessage.textContent = "Konfirmasi password baru tidak sama.";
    accountMessage.classList.remove("is-success");
    return;
  }
  const button = document.getElementById("reset-password-button");
  portal.setButtonLoading(button, true, "Menyimpan...");
  try {
    const result = await portal.api("reset_password", {
      identifier: values.get("identifier"),
      code: values.get("code"),
      newPassword: newPassword
    });
    accountMessage.textContent = result.msg || "Password berhasil diubah. Silakan masuk.";
    accountMessage.classList.add("is-success");
    resetForm.reset();
    forgotForm.hidden = false;
    resetForm.hidden = true;
  } catch (error) {
    accountMessage.textContent = error.message;
    accountMessage.classList.remove("is-success");
  } finally {
    portal.setButtonLoading(button, false);
  }
});

loginForm.addEventListener("submit", async function(event) {
  event.preventDefault();
  loginError.textContent = "";
  portal.setButtonLoading(loginButton, true, "Memeriksa akun...");
  try {
    const result = await portal.api("login", {
      username: loginForm.elements.username.value.trim(),
      password: loginForm.elements.password.value
    });
    if (!result || !result.token || !result.user) throw new Error("Respons login backend tidak valid.");
    sessionStorage.setItem("pandan-portal-session", JSON.stringify(result));
    window.location.replace("./" + destinationForUser(result.user));
  } catch (error) {
    loginError.textContent = error.message;
    portal.setButtonLoading(loginButton, false);
  }
});
