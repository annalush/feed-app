import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
const temp = mkdtempSync(path.join(process.cwd(), "test-db-"));
const port = 31991;
const server = spawn(process.execPath, ["server.js"], {
  env: {
    ...process.env,
    INVENTORY_DB: path.join(temp, "test.sqlite"),
    PORT: String(port),
  },
  stdio: "ignore",
});
const base = `http://127.0.0.1:${port}`;
async function call(route, method = "GET", body) {
  const r = await fetch(base + route, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: r.status, data: r.status === 204 ? null : await r.json() };
}
try {
  let ready = false;
  for (let i = 0; i < 50; i++) {
    try {
      await fetch(base + "/api/feeds");
      ready = true;
      break;
    } catch {
      await delay(100);
    }
  }
  assert.ok(ready, "Сервер не запустился");
  assert.equal((await call("/api/feeds")).data.length, 0);
  const input = {
    name: "Тестовое сено",
    category: "Грубые корма",
    unit: "кг",
    quantity: 10,
    minimum: 5,
    location: "Склад",
  };
  assert.equal(
    (await call("/api/feeds", "POST", { ...input, quantity: -1 })).status,
    400,
  );
  assert.equal(
    (await call("/api/feeds", "POST", { ...input, expiryDate: "2026-02-30" }))
      .status,
    400,
  );
  const created = await call("/api/feeds", "POST", {
    ...input,
    expiryDate: "2027-01-31",
  });
  assert.equal(created.status, 201);
  const id = created.data.id;
  assert.equal(created.data.expiryDate, "2027-01-31");
  assert.equal((await call("/api/feeds")).data[0].expiryDate, "2027-01-31");
  assert.equal(
    (
      await call("/api/feeds/" + id, "PATCH", {
        ...input,
        expiryDate: "2027-02-28",
      })
    ).data.expiryDate,
    "2027-02-28",
  );
  assert.equal((await call("/api/operations", "POST", {})).status, 400);
  assert.equal(
    (
      await call("/api/operations", "POST", {
        feedId: id,
        type: "out",
        quantity: 11,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call("/api/operations", "POST", {
        feedId: id,
        type: "out",
        quantity: 3.5,
        comment: "Кормление",
      })
    ).status,
    201,
  );
  assert.equal((await call("/api/feeds")).data[0].quantity, 6.5);
  const saved = (await call("/api/operations")).data[0];
  assert.equal(saved.location, "Склад");
  assert.equal(saved.comment, "Кормление");
  assert.equal(
    (await call("/api/feeds/" + id, "PATCH", { ...input, unit: "т" })).status,
    400,
  );
  assert.equal((await call("/api/feeds/" + id, "DELETE")).status, 400);
  assert.equal(
    (
      await call("/api/operations", "POST", {
        feedId: id,
        type: "out",
        quantity: 6.5,
      })
    ).status,
    201,
  );
  assert.equal((await call("/api/feeds/" + id, "DELETE")).status, 204);
  assert.equal((await call("/api/feeds")).data.length, 0);
  assert.equal((await call("/api/operations")).data.length, 3);
  assert.equal((await call("/api/unknown")).status, 404);
  console.log(
    "Проверены создание корма, валидация, расход, ограничения удаления и сохранение истории.",
  );
} finally {
  server.kill();
  await new Promise((resolve) => server.once("exit", resolve));
  rmSync(temp, { recursive: true, force: true });
}
