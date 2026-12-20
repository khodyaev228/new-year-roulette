const express = require("express");
const { Pool } = require("pg");
const crypto = require("crypto");
const path = require("path");

const app = express();
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : false
});
const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

app.use(express.json({ limit: "20kb" }));
app.use(express.static(path.join(__dirname, "public")));

const initialGifts = [
  ["Уютная кружка", "Для любимого чая, кофе и зимних вечеров.", 750, "☕"],
  ["Мягкий плед", "Чтобы укутаться и смотреть любимые фильмы.", 1450, "🧣"],
  ["Набор ароматного чая", "Несколько вкусов для домашних чаепитий.", 850, "🍵"],
  ["Набор полотенец для кухни", "Практичный и красивый набор для уютной кухни.", 900, "🧺"],
  ["Ароматическая свеча", "Немного тепла и уюта в доме.", 700, "🕯️"],
  ["Термокружка", "Горячий напиток всегда под рукой.", 1200, "🥤"],
  ["Семейная настольная игра", "Для весёлого вечера в хорошей компании.", 1450, "🎲"],
  ["Коробка хороших конфет", "Маленькое сладкое удовольствие.", 900, "🍫"],
  ["Красивый ежедневник", "Для планов, идей и приятных записей.", 650, "📔"],
  ["Комнатное растение", "Живое украшение для дома.", 1100, "🪴"],
  ["Набор специй", "Чтобы добавить новым блюдам немного волшебства.", 800, "🧂"],
  ["Набор для рисования по номерам", "Творческий вечер и картина, созданная своими руками.", 1000, "🎨"],
  ["Тёплые домашние носки", "Маленькая забота о комфорте.", 500, "🧦"],
  ["Красивая фоторамка", "Для фотографии дорогих людей и моментов.", 750, "🖼️"],
  ["Набор для микрозелени", "Небольшой домашний сад своими руками.", 950, "🌱"],
  ["Подарочный сертификат Ozon", "Сертификат Ozon номиналом до 1 500 ₽ — выбери себе что-нибудь приятное.", 1500, "🎁"],
  ["Подставка для телефона", "Удобная мелочь для дома и рабочего стола.", 450, "📱"],
  ["Набор для домашнего SPA", "Чтобы устроить вечер заботы о себе.", 1200, "🛁"],
  ["Красивый кухонный фартук", "Для кулинарных экспериментов.", 900, "👩‍🍳"],
  ["Сертификат в книжный магазин", "Книгу можно выбрать самому.", 1500, "📚"]
];

async function init() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS gifts (
      id SERIAL PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL,
      price INTEGER NOT NULL CHECK (price <= 1500), emoji TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS visitors (
      id UUID PRIMARY KEY, spins INTEGER NOT NULL DEFAULT 0,
      current_gift_id INTEGER REFERENCES gifts(id), claimed BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), registered_name TEXT
    );
    ALTER TABLE visitors ADD COLUMN IF NOT EXISTS registered_name TEXT;
    CREATE TABLE IF NOT EXISTS spin_history (
      id BIGSERIAL PRIMARY KEY, visitor_id UUID NOT NULL REFERENCES visitors(id),
      gift_id INTEGER NOT NULL REFERENCES gifts(id), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS claims (
      id BIGSERIAL PRIMARY KEY, visitor_id UUID NOT NULL UNIQUE REFERENCES visitors(id),
      relative_name TEXT NOT NULL, gift_id INTEGER NOT NULL REFERENCES gifts(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  const count = await pool.query("SELECT COUNT(*)::int AS n FROM gifts");
  if (count.rows[0].n === 0) {
    for (const gift of initialGifts) {
      await pool.query("INSERT INTO gifts(title,description,price,emoji) VALUES($1,$2,$3,$4)", gift);
    }
  }
  // Migrate gift names and descriptions for databases already initialised.
  await pool.query(
    "UPDATE gifts SET title=$1, description=$2, price=$3, emoji=$4 WHERE title=$5",
    ["Набор для рисования по номерам", "Творческий вечер и картина, созданная своими руками.", 1000, "🎨", "Массажёр для головы"]
  );
  await pool.query(
    "UPDATE gifts SET title=$1, description=$2, price=$3, emoji=$4 WHERE title=$5",
    ["Подарочный сертификат Ozon", "Сертификат Ozon номиналом до 1 500 ₽ — выбери себе что-нибудь приятное.", 1500, "🎁", "Пазл с красивой картиной"]
  );
  await pool.query(
    "UPDATE gifts SET title=$1, description=$2, price=$3, emoji=$4 WHERE title=$5",
    ["Набор полотенец для кухни", "Практичный и красивый набор для уютной кухни.", 900, "🧺", "Баночка вкусного мёда"]
  );
  await pool.query(
    "INSERT INTO gifts(title,description,price,emoji) SELECT $1,$2,$3,$4 WHERE NOT EXISTS (SELECT 1 FROM gifts WHERE title=$1)",
    ["Винил советской эстрады", "Особенный музыкальный подарок — пластинка с советской эстрадой.", 1500, "💿"]
  );
}

function validVisitorId(id) {
  return typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}
function requireAdmin(req, res, next) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!ADMIN_PASSWORD || token !== ADMIN_PASSWORD) return res.status(401).json({ error: "Неверный пароль администратора" });
  next();
}

app.get("/api/gifts", async (_req, res) => {
  const result = await pool.query("SELECT id,title,description,price,emoji FROM gifts ORDER BY id");
  res.json(result.rows);
});

function isTonyaName(name) {
  const normalized = String(name || "").trim().toLocaleLowerCase("ru-RU").replace(/ё/g, "е");
  return normalized === "тоня" || normalized === "антонина";
}

app.post("/api/register", async (req, res) => {
  const { visitorId, name } = req.body || {};
  const cleanName = typeof name === "string" ? name.trim().replace(/\\s+/g, " ").slice(0, 60) : "";
  if (!validVisitorId(visitorId) || cleanName.length < 2) {
    return res.status(400).json({ error: "Укажи имя (не менее двух символов)." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO visitors(id) VALUES($1) ON CONFLICT(id) DO NOTHING", [visitorId]);
    const v = await client.query("SELECT registered_name FROM visitors WHERE id=$1 FOR UPDATE", [visitorId]);
    if (v.rows[0].registered_name) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "На этом устройстве участник уже зарегистрирован как " + v.rows[0].registered_name + "." });
    }
    if (isTonyaName(cleanName)) {
      await client.query("SELECT pg_advisory_xact_lock(728194)");
      const existing = await client.query(
        "SELECT id FROM visitors WHERE id<>$1 AND lower(replace(registered_name,'ё','е')) IN ('тоня','антонина') LIMIT 1",
        [visitorId]
      );
      if (existing.rows.length) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Особенный участник Тоня / Антонина уже зарегистрирован." });
      }
    }
    await client.query("UPDATE visitors SET registered_name=$2 WHERE id=$1", [visitorId, cleanName]);
    await client.query("COMMIT");
    res.json({ ok: true, name: cleanName, special: isTonyaName(cleanName) });
  } catch (e) {
    await client.query("ROLLBACK");
    console.error(e);
    res.status(500).json({ error: "Не удалось зарегистрироваться. Попробуй ещё раз." });
  } finally { client.release(); }
});

app.post("/api/spin", async (req, res) => {
  const { visitorId } = req.body || {};
  if (!validVisitorId(visitorId)) return res.status(400).json({ error: "Не удалось определить участника. Обновите страницу." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO visitors(id) VALUES($1) ON CONFLICT(id) DO NOTHING", [visitorId]);
    const v = await client.query("SELECT * FROM visitors WHERE id=$1 FOR UPDATE", [visitorId]);
    const person = v.rows[0];
    if (!person.registered_name) { await client.query("ROLLBACK"); return res.status(403).json({ error: "Сначала зарегистрируйся, указав своё имя." }); }
    const special = isTonyaName(person.registered_name);
    const maxSpins = special ? 1 : 3;
    if (person.claimed) { await client.query("ROLLBACK"); return res.status(409).json({ error: "Подарок уже выбран и подтверждён." }); }
    if (person.spins >= maxSpins) { await client.query("ROLLBACK"); return res.status(409).json({ error: "Попытки закончились." }); }
    const picked = special
      ? await client.query("SELECT id,title,description,price,emoji FROM gifts WHERE title=$1 LIMIT 1", ["Винил советской эстрады"])
      : await client.query("SELECT id,title,description,price,emoji FROM gifts WHERE title<>$1 AND id NOT IN (SELECT gift_id FROM spin_history WHERE visitor_id=$2) ORDER BY random() LIMIT 1", ["Винил советской эстрады", visitorId]);
    if (!picked.rows.length) { await client.query("ROLLBACK"); return res.status(409).json({ error: "Подарки закончились. Обратитесь к организатору." }); }
    const gift = picked.rows[0];
    await client.query("INSERT INTO spin_history(visitor_id,gift_id) VALUES($1,$2)", [visitorId, gift.id]);
    await client.query("UPDATE visitors SET spins=spins+1,current_gift_id=$2 WHERE id=$1", [visitorId, gift.id]);
    const updated = await client.query("SELECT spins FROM visitors WHERE id=$1", [visitorId]);
    await client.query("COMMIT");
    res.json({ gift, spins: updated.rows[0].spins, remaining: maxSpins - updated.rows[0].spins, maxSpins });
  } catch (e) {
    await client.query("ROLLBACK");
    console.error(e);
    res.status(500).json({ error: "Не удалось запустить рулетку. Попробуйте ещё раз." });
  } finally { client.release(); }
});

app.post("/api/claim", async (req, res) => {
  const { visitorId } = req.body || {};
  if (!validVisitorId(visitorId)) return res.status(400).json({ error: "Не удалось определить участника." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const v = await client.query("SELECT * FROM visitors WHERE id=$1 FOR UPDATE", [visitorId]);
    if (!v.rows.length || !v.rows[0].registered_name) { await client.query("ROLLBACK"); return res.status(400).json({ error: "Сначала зарегистрируйся." }); }
    if (!v.rows[0].current_gift_id) { await client.query("ROLLBACK"); return res.status(400).json({ error: "Сначала покрути рулетку." }); }
    if (v.rows[0].claimed) { await client.query("ROLLBACK"); return res.status(409).json({ error: "Этот подарок уже подтверждён." }); }
    const result = await client.query(
      "INSERT INTO claims(visitor_id,relative_name,gift_id) VALUES($1,$2,$3) RETURNING id,created_at",
      [visitorId, v.rows[0].registered_name, v.rows[0].current_gift_id]
    );
    await client.query("UPDATE visitors SET claimed=TRUE WHERE id=$1", [visitorId]);
    await client.query("COMMIT");
    res.json({ ok: true, claimId: result.rows[0].id });
  } catch (e) {
    await client.query("ROLLBACK");
    console.error(e);
    res.status(500).json({ error: "Не удалось сохранить выбор. Попробуйте ещё раз." });
  } finally { client.release(); }
});

app.get("/api/status", async (req, res) => {
  const id = req.query.visitorId;
  if (!validVisitorId(id)) return res.json({ spins: 0, claimed: false, history: [] });
  const v = await pool.query("SELECT spins,claimed,current_gift_id,registered_name FROM visitors WHERE id=$1", [id]);
  const history = await pool.query(
    "SELECT g.id,g.title,g.description,g.price,g.emoji FROM spin_history h JOIN gifts g ON g.id=h.gift_id WHERE h.visitor_id=$1 ORDER BY h.id",
    [id]
  );
  res.json({ spins: v.rows[0]?.spins || 0, claimed: v.rows[0]?.claimed || false, registeredName: v.rows[0]?.registered_name || null, special: isTonyaName(v.rows[0]?.registered_name), maxSpins: isTonyaName(v.rows[0]?.registered_name) ? 1 : 3, history: history.rows });
});

app.get("/api/admin/claims", requireAdmin, async (_req, res) => {
  const result = await pool.query(`
    SELECT c.id,c.relative_name,c.created_at,g.title,g.price,g.emoji
    FROM claims c JOIN gifts g ON g.id=c.gift_id ORDER BY c.created_at DESC
  `);
  res.json(result.rows);
});

app.get("/api/admin/stats", requireAdmin, async (_req, res) => {
  const result = await pool.query(`
    SELECT (SELECT COUNT(*) FROM visitors)::int AS visitors,
           (SELECT COUNT(*) FROM claims)::int AS claims,
           (SELECT COALESCE(SUM(g.price),0) FROM claims c JOIN gifts g ON g.id=c.gift_id)::int AS total
  `);
  res.json(result.rows[0]);
});

app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

init().then(() => app.listen(PORT, () => console.log("Gift roulette listening on " + PORT)))
  .catch(err => { console.error("Database initialisation failed", err); process.exit(1); });
