import express from "express";
import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { randomUUID } from "node:crypto";
const dir = path.dirname(fileURLToPath(import.meta.url));
mkdirSync(path.join(dir, "data"), { recursive: true });
const db = new DatabaseSync(
  process.env.INVENTORY_DB || path.join(dir, "data", "inventory.sqlite"),
);
db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS feeds (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    unit TEXT NOT NULL,
    quantity REAL NOT NULL CHECK(quantity >= 0),
    minimum REAL NOT NULL CHECK(minimum >= 0),
    location TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS operations (
    id TEXT PRIMARY KEY,
    feedId TEXT NOT NULL,
    feedName TEXT NOT NULL,
    unit TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('in', 'out')),
    quantity REAL NOT NULL CHECK(quantity > 0),
    date TEXT NOT NULL,
    comment TEXT NOT NULL
  );
`);
const feedColumns = db
  .prepare("PRAGMA table_info(feeds)")
  .all()
  .map((c) => c.name);
if (!feedColumns.includes("expiryDate"))
  db.exec("ALTER TABLE feeds ADD COLUMN expiryDate TEXT NOT NULL DEFAULT ''");
const columns = db
  .prepare("PRAGMA table_info(operations)")
  .all()
  .map((c) => c.name);
for (const column of ["location", "documentNumber", "counterparty"]) {
  if (!columns.includes(column))
    db.exec(
      `ALTER TABLE operations ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`,
    );
}
const app = express();
app.use(express.json());
const text = (x) =>
  typeof x === "string" && x.trim().length > 0 && x.trim().length <= 100;
const number = (x) =>
  typeof x === "number" &&
  Number.isFinite(x) &&
  x >= 0 &&
  x <= 1000000000 &&
  Math.abs(x * 1000 - Math.round(x * 1000)) < 0.00001;
const validDate = (value) =>
  value === undefined ||
  value === "" ||
  (typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value);
const valid = (f) =>
  validDate(f.expiryDate) &&
  text(f.name) &&
  text(f.category) &&
  ["кг", "т", "л", "шт"].includes(f.unit) &&
  number(f.minimum) &&
  text(f.location);
const get = (id) => db.prepare("SELECT * FROM feeds WHERE id = ?").get(id);
function transaction(fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
function addOperation(feed, type, quantity, comment) {
  const op = {
    id: randomUUID(),
    feedId: feed.id,
    feedName: feed.name,
    unit: feed.unit,
    type,
    quantity,
    date: new Date().toISOString(),
    comment,
    location: feed.location,
  };
  db.prepare(
    "INSERT INTO operations (id,feedId,feedName,unit,type,quantity,date,comment,location) VALUES (?,?,?,?,?,?,?,?,?)",
  ).run(...Object.values(op));
  return op;
}
app.get("/api/feeds", (_req, res) =>
  res.json(db.prepare("SELECT * FROM feeds ORDER BY name").all()),
);
app.get("/api/operations", (_req, res) =>
  res.json(
    db
      .prepare(
        "SELECT id, feedId, feedName, unit, type, quantity, date, comment, location FROM operations ORDER BY rowid DESC",
      )
      .all(),
  ),
);
app.post("/api/feeds", (req, res) => {
  const f = req.body;
  if (!f || !valid(f) || !number(f.quantity))
    return res.status(400).json({
      error:
        "Проверьте поля корма и начальный остаток (не более трёх знаков после запятой).",
    });
  const feed = {
    id: randomUUID(),
    name: f.name.trim(),
    category: f.category.trim(),
    unit: f.unit,
    quantity: f.quantity,
    minimum: f.minimum,
    location: f.location.trim(),
    expiryDate: f.expiryDate || "",
  };
  transaction(() => {
    db.prepare(
      "INSERT INTO feeds (id,name,category,unit,quantity,minimum,location,expiryDate) VALUES (?,?,?,?,?,?,?,?)",
    ).run(...Object.values(feed));
    if (feed.quantity > 0)
      addOperation(feed, "in", feed.quantity, "Начальный остаток");
  });
  res.status(201).json(feed);
});
app.patch("/api/feeds/:id", (req, res) => {
  const f = get(req.params.id);
  if (!f) return res.status(404).json({ error: "Корм не найден." });
  const v = req.body;
  if (!v || !valid(v))
    return res.status(400).json({ error: "Проверьте поля корма." });
  if (
    v.unit !== f.unit &&
    (f.quantity !== 0 ||
      db.prepare("SELECT 1 FROM operations WHERE feedId=? LIMIT 1").get(f.id))
  )
    return res.status(400).json({
      error:
        "Единицу измерения нельзя изменить, если есть остаток или операции.",
    });
  db.prepare(
    "UPDATE feeds SET name=?, category=?, unit=?, minimum=?, location=?, expiryDate=? WHERE id=?",
  ).run(
    v.name.trim(),
    v.category.trim(),
    v.unit,
    v.minimum,
    v.location.trim(),
    v.expiryDate || "",
    f.id,
  );
  res.json(get(f.id));
});
app.delete("/api/feeds/:id", (req, res) => {
  const f = get(req.params.id);
  if (!f) return res.status(404).json({ error: "Корм не найден." });
  if (f.quantity !== 0)
    return res
      .status(400)
      .json({ error: "Удаление возможно только при нулевом остатке." });
  db.prepare("DELETE FROM feeds WHERE id=?").run(f.id);
  res.status(204).end();
});
app.post("/api/operations", (req, res) => {
  const { feedId, type, quantity, comment = "" } = req.body || {};
  if (typeof feedId !== "string" || !feedId)
    return res.status(400).json({ error: "Выберите корм." });
  const feed = get(feedId);
  if (!feed) return res.status(404).json({ error: "Корм не найден." });
  if (
    !["in", "out"].includes(type) ||
    !number(quantity) ||
    quantity === 0 ||
    typeof comment !== "string" ||
    comment.length > 200
  )
    return res
      .status(400)
      .json({ error: "Проверьте тип операции, количество и примечание." });
  if (
    type === "out" &&
    Math.round(quantity * 1000) > Math.round(feed.quantity * 1000)
  )
    return res.status(400).json({ error: "Недостаточно корма на складе." });
  const balance =
    Math.round(
      (feed.quantity + (type === "in" ? quantity : -quantity)) * 1000,
    ) / 1000;
  if (balance > 1000000000)
    return res.status(400).json({ error: "Превышен допустимый остаток." });
  const op = transaction(() => {
    db.prepare("UPDATE feeds SET quantity=? WHERE id=?").run(balance, feedId);
    return addOperation(feed, type, quantity, comment.trim());
  });
  res.status(201).json(op);
});
app.use("/api", (_req, res) =>
  res.status(404).json({ error: "Маршрут не найден." }),
);
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.status === 400 ? 400 : 500).json({
    error: err.status === 400 ? "Некорректный JSON." : "Ошибка сервера.",
  });
});
const dist = path.join(dir, "dist");
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get("/{*path}", (_req, res) =>
    res.sendFile(path.join(dist, "index.html")),
  );
}
const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`Сервер: http://localhost:${port}`));
