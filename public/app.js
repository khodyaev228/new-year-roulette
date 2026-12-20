const $ = (id) => document.getElementById(id);
const getVisitorId = () => {
  let id = localStorage.getItem("nyr-visitor-id");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("nyr-visitor-id", id);
  }
  return id;
};
const visitorId = getVisitorId();
let adminToken = "";
let spins = 0;
let maxSpins = 3;
let registeredName = "";
const wheel = $("wheel");
const spinButton = $("spin");
const result = $("result");

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Что-то пошло не так");
  return data;
}
function updateAttempts() {
  const left = Math.max(0, maxSpins - spins);
  $("attempts").textContent = left
    ? "Осталось попыток: " + left + " из " + maxSpins
    : "Все попытки использованы";
  spinButton.disabled = left === 0;
  spinButton.textContent = left ? "Крутить рулетку ✦" : "Попытки закончились";
}
function showRegistered(name, special) {
  registeredName = name;
  maxSpins = special ? 1 : 3;
  $("registration").classList.add("hidden");
  $("registeredNote").classList.remove("hidden");
  $("registeredNote").textContent = "Участник: " + name + (special ? " · для тебя приготовлен особенный сюрприз 💿" : " · регистрация прошла успешно");
  spinButton.classList.remove("hidden");
  updateAttempts();
}
function showGift(gift) {
  $("giftEmoji").textContent = gift.emoji;
  $("giftTitle").textContent = gift.title;
  $("giftDescription").textContent = gift.description;
  $("giftPrice").textContent = "Ориентировочная стоимость — до " + Number(gift.price).toLocaleString("ru-RU") + " ₽";
  $("history").textContent = maxSpins === 1
    ? "Для тебя подготовлен один особенный подарок."
    : spins > 1 ? "Это твой вариант №" + spins + ". Можно попробовать ещё раз — всего доступно три попытки."
    : "Понравился сюрприз? Подтверди свой выбор ниже.";
  result.classList.remove("hidden", "is-claimed");
  $("claimSuccess").classList.add("hidden");
  $("claim").disabled = false;
  $("claim").textContent = "Забираю этот подарок 🎁";
  $("again").classList.toggle("hidden", spins >= maxSpins);
}
async function restore() {
  try {
    const status = await api("/api/status?visitorId=" + encodeURIComponent(visitorId));
    spins = status.spins;
    maxSpins = status.maxSpins || 3;
    if (status.registeredName) showRegistered(status.registeredName, status.special);
    updateAttempts();
    if (status.history.length) showGift(status.history[status.history.length - 1]);
    if (status.claimed) {
      result.classList.add("is-claimed");
      $("claimSuccess").classList.remove("hidden");
      $("claimSuccess").textContent = "✨ Твой выбор уже сохранён. С наступающим Новым годом!";
    }
  } catch (e) { console.error(e); }
}
$("registerButton").addEventListener("click", async () => {
  const name = $("registerName").value.trim();
  if (name.length < 2) {
    $("registerName").focus();
    $("registerError").textContent = "Введи имя (не менее двух символов).";
    return;
  }
  $("registerButton").disabled = true;
  $("registerError").textContent = "";
  try {
    const data = await api("/api/register", {
      method: "POST",
      body: JSON.stringify({ visitorId, name })
    });
    showRegistered(data.name, data.special);
  } catch (e) {
    $("registerError").textContent = e.message;
  } finally {
    $("registerButton").disabled = false;
  }
});
spinButton.addEventListener("click", async () => {
  spinButton.disabled = true;
  spinButton.textContent = "Колесо выбирает...";
  try {
    const data = await api("/api/spin", { method: "POST", body: JSON.stringify({ visitorId }) });
    spins = data.spins;
    maxSpins = data.maxSpins || maxSpins;
    const turns = 5 + Math.floor(Math.random() * 4);
    wheel.style.transform = "rotate(" + (turns * 360 + Math.floor(Math.random() * 360)) + "deg)";
    setTimeout(() => {
      showGift(data.gift);
      updateAttempts();
      result.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 4850);
  } catch (e) {
    alert(e.message);
    await restore();
  }
});
$("again").addEventListener("click", () => {
  result.classList.add("hidden");
  spinButton.disabled = false;
  updateAttempts();
  window.scrollTo({ top: 0, behavior: "smooth" });
});
$("claim").addEventListener("click", async () => {
  $("claim").disabled = true;
  try {
    await api("/api/claim", { method: "POST", body: JSON.stringify({ visitorId }) });
    result.classList.add("is-claimed");
    $("claimSuccess").classList.remove("hidden");
    $("claimSuccess").textContent = "✨ Спасибо, " + registeredName + "! Твой выбор сохранён. С наступающим Новым годом!";
  } catch (e) {
    $("claim").disabled = false;
    alert(e.message);
  }
});
$("adminOpen").addEventListener("click", () => $("adminModal").classList.remove("hidden"));
$("adminClose").addEventListener("click", () => $("adminModal").classList.add("hidden"));
$("adminModal").addEventListener("click", e => { if (e.target === $("adminModal")) $("adminModal").classList.add("hidden"); });
async function loadAdmin() {
  try {
    const headers = { Authorization: "Bearer " + adminToken };
    const [claims, stats] = await Promise.all([
      api("/api/admin/claims", { headers }),
      api("/api/admin/stats", { headers })
    ]);
    $("statVisitors").textContent = stats.visitors;
    $("statClaims").textContent = stats.claims;
    $("statTotal").textContent = Number(stats.total).toLocaleString("ru-RU") + " ₽";
    $("claimsBody").innerHTML = claims.length ? claims.map(c =>
      "<tr><td>" + escapeHtml(c.relative_name) + "</td><td>" + c.emoji + " " + escapeHtml(c.title) + "</td><td>" + c.price + " ₽</td><td>" + new Date(c.created_at).toLocaleString("ru-RU") + "</td></tr>"
    ).join("") : '<tr><td colspan="4">Пока никто не подтвердил подарок.</td></tr>';
    $("adminLogin").classList.add("hidden");
    $("adminData").classList.remove("hidden");
  } catch (e) {
    $("adminError").textContent = e.message;
  }
}
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c])); }
$("adminEnter").addEventListener("click", async () => {
  adminToken = $("adminPassword").value;
  $("adminError").textContent = "";
  await loadAdmin();
});
$("adminLogout").addEventListener("click", () => {
  adminToken = "";
  $("adminPassword").value = "";
  $("adminData").classList.add("hidden");
  $("adminLogin").classList.remove("hidden");
});
restore();
