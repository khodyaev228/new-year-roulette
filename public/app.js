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
let currentGift = null;
let adminToken = "";
let spins = 0;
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
  const left = Math.max(0, 3 - spins);
  $("attempts").textContent = left ? "Осталось попыток: " + left + " из 3" : "Все три попытки использованы";
  spinButton.disabled = left === 0;
  spinButton.textContent = left ? "Крутить рулетку ✦" : "Попытки закончились";
}
function showGift(gift) {
  currentGift = gift;
  $("giftEmoji").textContent = gift.emoji;
  $("giftTitle").textContent = gift.title;
  $("giftDescription").textContent = gift.description;
  $("giftPrice").textContent = "Ориентировочная стоимость — до " + Number(gift.price).toLocaleString("ru-RU") + " ₽";
  $("history").textContent = spins > 1 ? "Это твой вариант №" + spins + ". Если хочется, можно попробовать ещё раз — всего доступно три попытки." : "Понравился сюрприз? Подтверди свой выбор ниже.";
  result.classList.remove("hidden", "is-claimed");
  $("claimSuccess").classList.add("hidden");
  $("claim").disabled = false;
  $("claim").textContent = "Забираю этот подарок 🎁";
  $("again").classList.toggle("hidden", spins >= 3);
}
async function restore() {
  try {
    const status = await api("/api/status?visitorId=" + encodeURIComponent(visitorId));
    spins = status.spins;
    updateAttempts();
    if (status.history.length) showGift(status.history[status.history.length - 1]);
    if (status.claimed) {
      result.classList.add("is-claimed");
      $("claimSuccess").classList.remove("hidden");
      $("claimSuccess").textContent = "✨ Твой выбор уже сохранён. С наступающим Новым годом!";
    }
  } catch (e) { console.error(e); }
}
spinButton.addEventListener("click", async () => {
  spinButton.disabled = true;
  spinButton.textContent = "Колесо выбирает...";
  try {
    const data = await api("/api/spin", { method: "POST", body: JSON.stringify({ visitorId }) });
    spins = data.spins;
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
  const name = $("relativeName").value.trim();
  if (name.length < 2) { $("relativeName").focus(); alert("Напиши, пожалуйста, как тебя зовут."); return; }
  $("claim").disabled = true;
  try {
    await api("/api/claim", { method: "POST", body: JSON.stringify({ visitorId, name }) });
    result.classList.add("is-claimed");
    $("claimSuccess").classList.remove("hidden");
    $("claimSuccess").textContent = "✨ Спасибо, " + name + "! Твой выбор сохранён. С наступающим Новым годом!";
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
