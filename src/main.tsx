import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, NavLink, Route, Routes } from "react-router-dom";
import "./style.css";
type Feed = {
  id: string;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  minimum: number;
  location: string;
  expiryDate: string;
};
type Operation = {
  id: string;
  feedId: string;
  feedName: string;
  unit: string;
  type: "in" | "out";
  quantity: number;
  date: string;
  comment: string;
  location: string;
};
type Draft = {
  name: string;
  category: string;
  unit: string;
  quantity: string;
  minimum: string;
  location: string;
  expiryDate: string;
};
const blank: Draft = {
  name: "",
  category: "Грубые корма",
  unit: "кг",
  quantity: "0",
  minimum: "0",
  location: "",
  expiryDate: "",
};
const localDay = (d: Date) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
const expiryDays = (value: string) =>
  value
    ? Math.round(
        (Date.parse(value + "T00:00:00Z") -
          Date.parse(localDay(new Date()) + "T00:00:00Z")) /
          86400000,
      )
    : null;
const dateLabel = (value: string) =>
  value ? value.split("-").reverse().join(".") : "Не указан";
const fmt = (n: number) =>
  new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 3 }).format(n);
async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const r = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json" },
  });
  if (!r.ok) {
    const data = await r.json().catch(() => ({}));
    throw new Error(data.error || "Ошибка запроса");
  }
  return r.status === 204 ? (undefined as T) : r.json();
}
function App() {
  const [feeds, setFeeds] = useState<Feed[]>([]);
  const [ops, setOps] = useState<Operation[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState<Draft>(blank);
  const [edit, setEdit] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [storageFilter, setStorageFilter] = useState("all");
  const [feedId, setFeedId] = useState("");
  const [type, setType] = useState<"in" | "out">("in");
  const [amount, setAmount] = useState("");
  const [comment, setComment] = useState("");
  const [checked, setChecked] = useState<string[]>([]);
  const [sortKey, setSortKey] = useState<keyof Feed>("name");
  const [sortAscending, setSortAscending] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [opQuery, setOpQuery] = useState("");
  const [opType, setOpType] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  async function load() {
    try {
      const [f, o] = await Promise.all([
        request<Feed[]>("/api/feeds"),
        request<Operation[]>("/api/operations"),
      ]);
      setFeeds(f);
      setChecked((current) =>
        current.filter((id) => f.some((feed) => feed.id === id)),
      );
      setOps(o);
      setError("");
      setLoaded(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function act(fn: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      await load();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const visibleFeeds = feeds
    .filter(
      (f) =>
        (f.name + " " + f.location + " " + f.category)
          .toLowerCase()
          .includes(query.trim().toLowerCase()) &&
        (filter === "all" ||
          (filter === "low" && f.quantity <= f.minimum) ||
          (filter === "expiry" &&
            f.quantity > 0 &&
            expiryDays(f.expiryDate) !== null &&
            expiryDays(f.expiryDate)! <= 30)) &&
        (categoryFilter === "all" || f.category === categoryFilter),
    )
    .sort((a, b) => {
      const av = a[sortKey],
        bv = b[sortKey];
      return (
        (typeof av === "number" && typeof bv === "number"
          ? av - bv
          : String(av).localeCompare(String(bv), "ru", { numeric: true })) *
        (sortAscending ? 1 : -1)
      );
    });
  const visibleOps = ops.filter((o) => {
    const date = new Date(o.date);
    const localDate = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");
    return (
      (o.feedName + " " + o.comment + " " + o.location)
        .toLowerCase()
        .includes(opQuery.trim().toLowerCase()) &&
      (opType === "all" || o.type === opType) &&
      (!dateFrom || localDate >= dateFrom) &&
      (!dateTo || localDate <= dateTo)
    );
  });
  const expiring = feeds
    .filter(
      (f) =>
        f.quantity > 0 &&
        expiryDays(f.expiryDate) !== null &&
        expiryDays(f.expiryDate)! <= 30,
    )
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  const low = feeds.filter((f) => f.quantity <= f.minimum);
  const locations = Array.from(new Set(feeds.map((f) => f.location))).sort(
    (a, b) => a.localeCompare(b, "ru"),
  );
  const lowVisible = low.filter(
    (f) => storageFilter === "all" || f.location === storageFilter,
  );
  const emptyCount = feeds.filter((f) => f.quantity === 0).length;
  const selected = feeds.find((f) => f.id === feedId);
  function openEdit(f: Feed) {
    setDraft({
      name: f.name,
      category: f.category,
      unit: f.unit,
      quantity: String(f.quantity),
      minimum: String(f.minimum),
      location: f.location,
      expiryDate: f.expiryDate || "",
    });
    setEdit(f.id);
    setError("");
    setShow(true);
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      ...draft,
      quantity: Number(draft.quantity),
      minimum: Number(draft.minimum),
    };
    if (
      await act(() =>
        request("/api/feeds" + (edit ? "/" + edit : ""), {
          method: edit ? "PATCH" : "POST",
          body: JSON.stringify(payload),
        }),
      )
    ) {
      setShow(false);
      setEdit(null);
      setDraft(blank);
      setNotice(edit ? "Данные корма обновлены." : "Корм добавлен.");
    }
  }
  function changeSort(key: keyof Feed) {
    if (sortKey === key) setSortAscending(!sortAscending);
    else {
      setSortKey(key);
      setSortAscending(true);
    }
  }
  function sortHeading(label: string, key: keyof Feed) {
    return (
      <button
        type="button"
        className="sort-button"
        onClick={() => changeSort(key)}
      >
        {label}{" "}
        <span aria-hidden="true">
          {sortKey === key ? (sortAscending ? "↑" : "↓") : "↕"}
        </span>
      </button>
    );
  }
  async function operation(e: React.FormEvent) {
    e.preventDefault();
    if (
      await act(() =>
        request("/api/operations", {
          method: "POST",
          body: JSON.stringify({
            feedId,
            type,
            quantity: Number(amount),
            comment,
          }),
        }),
      )
    ) {
      setAmount("");
      setComment("");
      setNotice("Операция сохранена, остаток обновлён.");
    }
  }
  return (
    <div className="layout">
      <aside>
        <div className="nav-inner">
          <div className="brand">
            <span className="brand-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none">
                <path d="M3 10 12 4l9 6v10H3V10Z" />
                <path d="M7 20v-7h10v7M7 10h10M10 16h4" />
              </svg>
            </span>
            <b>Кормовой запас</b>
          </div>
          <nav>
            <NavLink to="/" end>
              <span>Обзор</span>
            </NavLink>
            <NavLink to="/feeds">
              <span>Склад кормов</span>
            </NavLink>
            <NavLink to="/operations">
              <span>Движение кормов</span>
            </NavLink>
            <NavLink to="/reports">
              <span>Отчёты</span>
            </NavLink>
          </nav>
        </div>
      </aside>
      <main>
        <div className="content">
          {!show && error && (
            <div role="alert" className="error">
              {error}
              <button onClick={() => setError("")}>×</button>
            </div>
          )}
          {notice && (
            <div role="status" className="success">
              {notice}
              <button onClick={() => setNotice("")}>×</button>
            </div>
          )}
          {loading ? (
            <p>Загрузка данных...</p>
          ) : !loaded ? (
            <section>
              <h2>Не удалось загрузить данные</h2>
              <p>Проверьте, что сервер запущен, и повторите попытку.</p>
              <button
                className="primary"
                onClick={() => {
                  setLoading(true);
                  void load();
                }}
              >
                Повторить
              </button>
            </section>
          ) : (
            <Routes>
              <Route
                path="/"
                element={
                  <>
                    <div className="heading">
                      <div>
                        <h1>Обзор запасов</h1>
                      </div>
                      <NavLink className="primary" to="/operations">
                        Записать операцию
                      </NavLink>
                    </div>
                    <div className="cards">
                      <div className="card">
                        <span>Позиций на складе</span>
                        <div className="kpi-line">
                          <strong>{feeds.length}</strong>
                          <span className="kpi-meta">
                            {locations.length}{" "}
                            {
                              {
                                one: "место",
                                few: "места",
                                many: "мест",
                                other: "места",
                                zero: "мест",
                                two: "места",
                              }[new Intl.PluralRules("ru-RU").select(locations.length)]
                            }{" "}
                            хранения
                          </span>
                        </div>
                      </div>
                      <div className="card">
                        <span>Требуют внимания</span>
                        <div className="kpi-line">
                          <strong className={low.length ? "orange" : ""}>
                            {low.length}
                          </strong>
                          <span
                            className={
                              emptyCount ? "kpi-meta critical" : "kpi-meta"
                            }
                          >
                            {emptyCount
                              ? `Нулевой остаток: ${emptyCount}`
                              : "Нулевых остатков нет"}
                          </span>
                        </div>
                      </div>
                      <div className="card">
                        <span>Операций в журнале</span>
                        <div className="kpi-line">
                          <strong>{ops.length}</strong>
                          <span className="kpi-meta">
                            {
                              ops.filter(
                                (o) =>
                                  Date.now() - new Date(o.date).getTime() <=
                                    7 * 24 * 60 * 60 * 1000 &&
                                  Date.now() >= new Date(o.date).getTime(),
                              ).length
                            }{" "}
                            за 7 дней
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="dashboard-grid">
                      <section>
                        <div className="section-head">
                          <div>
                            <h2>Последние операции</h2>
                          </div>
                          <NavLink
                            className="secondary action-link"
                            to="/operations"
                          >
                            Открыть журнал <span aria-hidden="true">→</span>
                          </NavLink>
                        </div>
                        <RecentOperations ops={ops.slice(0, 5)} />
                      </section>
                      <section className="stock-section">
                        <div className="section-head stock-head">
                          <h2>
                            Контроль остатков{" "}
                            <span className="section-count">
                              {lowVisible.length}
                            </span>
                          </h2>
                          <div
                            className="storage-tabs"
                            role="group"
                            aria-label="Место хранения"
                          >
                            {["all", ...locations].map((location) => (
                              <button
                                key={location}
                                type="button"
                                aria-pressed={storageFilter === location}
                                className={
                                  storageFilter === location ? "active" : ""
                                }
                                onClick={() => setStorageFilter(location)}
                              >
                                {location === "all" ? "Все" : location}
                              </button>
                            ))}
                          </div>
                        </div>
                        {lowVisible.length ? (
                          <div className="stock-list">
                            {lowVisible.map((f) => {
                              const percent =
                                f.minimum > 0
                                  ? Math.min(
                                      100,
                                      Math.max(
                                        0,
                                        (f.quantity / f.minimum) * 100,
                                      ),
                                    )
                                  : 0;
                              return (
                                <div className="stock-row" key={f.id}>
                                  <div className="stock-name">
                                    <b>{f.name}</b>
                                    <span>{f.location}</span>
                                  </div>
                                  <div className="stock-level">
                                    <div className="level-label">
                                      <span>Остаток относительно минимума</span>
                                      <strong>
                                        {fmt(f.quantity)} {f.unit} из{" "}
                                        {fmt(f.minimum)} {f.unit}
                                      </strong>
                                    </div>
                                    <div
                                      className="progress"
                                      role="progressbar"
                                      aria-label={`Запас ${f.name} относительно минимума`}
                                      aria-valuemin={0}
                                      aria-valuemax={100}
                                      aria-valuenow={Math.round(percent)}
                                    >
                                      <div
                                        className={
                                          percent <= 50 ? "critical" : ""
                                        }
                                        style={{ width: `${percent}%` }}
                                      />
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="empty">
                            {!feeds.length
                              ? "На складе пока нет кормов. Добавьте корм, чтобы начать учёт."
                              : storageFilter === "all"
                                ? "Все остатки выше минимального уровня."
                                : "В этом месте хранения нет остатков ниже минимума."}
                          </div>
                        )}
                      </section>
                    </div>
                    <section className="expiry-section">
                      <div className="section-head">
                        <div>
                          <h2>Сроки хранения</h2>
                          <p>Истёкшие и истекающие в ближайшие 30 дней</p>
                        </div>
                        <NavLink className="secondary" to="/feeds">
                          Открыть склад
                        </NavLink>
                      </div>
                      {expiring.length ? (
                        <div className="expiry-list">
                          {expiring.map((f) => (
                            <div className="expiry-row" key={f.id}>
                              <div>
                                <b>{f.name}</b>
                                <small>
                                  {f.location} · {fmt(f.quantity)} {f.unit}
                                </small>
                              </div>
                              <span
                                className={
                                  "badge " +
                                  (expiryDays(f.expiryDate)! < 0
                                    ? "expired"
                                    : "low")
                                }
                              >
                                {expiryDays(f.expiryDate)! < 0
                                  ? "Срок истёк"
                                  : expiryDays(f.expiryDate) === 0
                                    ? "Истекает сегодня"
                                    : `До ${dateLabel(f.expiryDate)}`}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="empty">
                          Нет кормов с истекающим сроком хранения.
                        </div>
                      )}
                    </section>
                  </>
                }
              />
              <Route
                path="/feeds"
                element={
                  <>
                    <div className="heading">
                      <div>
                        <h1>Склад кормов</h1>
                      </div>
                      <div className="heading-actions">
                        <button
                          className="secondary"
                          disabled={!visibleFeeds.length}
                          onClick={() => exportInventory(visibleFeeds)}
                        >
                          Скачать остатки
                        </button>
                        <button
                          className="secondary"
                          disabled={!checked.length}
                          onClick={() =>
                            exportInventory(
                              feeds.filter((f) => checked.includes(f.id)),
                            )
                          }
                        >
                          Скачать выбранные ({checked.length})
                        </button>
                        <button
                          className="primary"
                          onClick={() => {
                            setDraft(blank);
                            setEdit(null);
                            setError("");
                            setShow(true);
                          }}
                        >
                          Добавить корм
                        </button>
                      </div>
                    </div>
                    <section>
                      <div className="toolbar">
                        <input
                          aria-label="Поиск корма"
                          placeholder="Поиск по названию или складу"
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                        />
                        <select
                          aria-label="Фильтр остатков"
                          value={filter}
                          onChange={(e) => setFilter(e.target.value)}
                        >
                          <option value="all">Все остатки</option>
                          <option value="low">Требуют пополнения</option>
                          <option value="expiry">Истекает срок хранения</option>
                        </select>
                        <select
                          aria-label="Категория корма"
                          value={categoryFilter}
                          onChange={(e) => setCategoryFilter(e.target.value)}
                        >
                          <option value="all">Все категории</option>
                          {Array.from(new Set(feeds.map((f) => f.category)))
                            .sort((a, b) => a.localeCompare(b, "ru"))
                            .map((category) => (
                              <option key={category} value={category}>
                                {category}
                              </option>
                            ))}
                        </select>
                      </div>
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>
                                <input
                                  type="checkbox"
                                  aria-label="Выбрать все видимые корма"
                                  checked={
                                    visibleFeeds.length > 0 &&
                                    visibleFeeds.every((f) =>
                                      checked.includes(f.id),
                                    )
                                  }
                                  onChange={(e) =>
                                    setChecked(
                                      e.target.checked
                                        ? Array.from(
                                            new Set([
                                              ...checked,
                                              ...visibleFeeds.map((f) => f.id),
                                            ]),
                                          )
                                        : checked.filter(
                                            (id) =>
                                              !visibleFeeds.some(
                                                (f) => f.id === id,
                                              ),
                                          ),
                                    )
                                  }
                                />
                              </th>
                              <th>{sortHeading("Корм", "name")}</th>
                              <th>{sortHeading("Категория", "category")}</th>
                              <th>{sortHeading("Хранение", "location")}</th>
                              <th className="number">
                                {sortHeading("Остаток", "quantity")}
                              </th>
                              <th className="number">
                                {sortHeading("Минимум", "minimum")}
                              </th>
                              <th>{sortHeading("Годен до", "expiryDate")}</th>
                              <th>Статус</th>
                              <th>Действия</th>
                            </tr>
                          </thead>
                          <tbody>
                            {visibleFeeds.map((f) => (
                              <tr key={f.id}>
                                <td>
                                  <input
                                    type="checkbox"
                                    aria-label={`Выбрать ${f.name}`}
                                    checked={checked.includes(f.id)}
                                    onChange={(e) =>
                                      setChecked(
                                        e.target.checked
                                          ? [...checked, f.id]
                                          : checked.filter((id) => id !== f.id),
                                      )
                                    }
                                  />
                                </td>
                                <td>
                                  <b>{f.name}</b>
                                </td>
                                <td>
                                  <span className="category">{f.category}</span>
                                </td>
                                <td>{f.location}</td>
                                <td className="number">
                                  <b>
                                    {fmt(f.quantity)} {f.unit}
                                  </b>
                                </td>
                                <td className="number">
                                  {fmt(f.minimum)} {f.unit}
                                </td>
                                <td>
                                  <span
                                    className={
                                      expiryDays(f.expiryDate) !== null &&
                                      expiryDays(f.expiryDate)! < 0
                                        ? "expiry-expired"
                                        : expiryDays(f.expiryDate) !== null &&
                                            expiryDays(f.expiryDate)! <= 30
                                          ? "expiry-soon"
                                          : ""
                                    }
                                  >
                                    {dateLabel(f.expiryDate)}
                                  </span>
                                </td>
                                <td>
                                  <span
                                    className={
                                      "badge " +
                                      (f.quantity <= f.minimum ? "low" : "ok")
                                    }
                                  >
                                    {f.quantity <= f.minimum
                                      ? "Пополнить"
                                      : "В норме"}
                                  </span>
                                </td>
                                <td className="actions">
                                  <button onClick={() => openEdit(f)}>
                                    Изменить
                                  </button>
                                  <button
                                    onClick={() => {
                                      if (confirm(`Удалить «${f.name}»?`))
                                        void act(() =>
                                          request("/api/feeds/" + f.id, {
                                            method: "DELETE",
                                          }),
                                        );
                                    }}
                                  >
                                    Удалить
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {!visibleFeeds.length && (
                          <div className="empty">
                            {feeds.length
                              ? "По вашему запросу ничего не найдено."
                              : "Добавьте первый корм, чтобы начать учёт."}
                          </div>
                        )}
                      </div>
                    </section>
                    {show && (
                      <div className="overlay">
                        <div
                          className="modal"
                          role="dialog"
                          aria-modal="true"
                          aria-label={edit ? "Изменить корм" : "Новый корм"}
                        >
                          <div className="section-head">
                            <h2>{edit ? "Изменить корм" : "Новый корм"}</h2>
                            <button
                              className="close"
                              onClick={() => setShow(false)}
                            >
                              ×
                            </button>
                          </div>
                          {error && (
                            <div role="alert" className="error">
                              {error}
                            </div>
                          )}
                          <form onSubmit={save} className="form">
                            <label>
                              Название
                              <input
                                required
                                maxLength={100}
                                value={draft.name}
                                onChange={(e) =>
                                  setDraft({ ...draft, name: e.target.value })
                                }
                              />
                            </label>
                            <label>
                              Категория
                              <select
                                value={draft.category}
                                onChange={(e) =>
                                  setDraft({
                                    ...draft,
                                    category: e.target.value,
                                  })
                                }
                              >
                                <option>Грубые корма</option>
                                <option>Сочные корма</option>
                                <option>Концентраты</option>
                                <option>Добавки</option>
                                <option>Другое</option>
                              </select>
                            </label>
                            <div className="two">
                              <label>
                                Единица измерения
                                <select
                                  value={draft.unit}
                                  onChange={(e) =>
                                    setDraft({ ...draft, unit: e.target.value })
                                  }
                                >
                                  <option>кг</option>
                                  <option>т</option>
                                  <option>л</option>
                                  <option>шт</option>
                                </select>
                              </label>
                              <label>
                                Минимальный остаток
                                <input
                                  required
                                  type="number"
                                  min="0"
                                  max="1000000000"
                                  step="0.001"
                                  value={draft.minimum}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      minimum: e.target.value,
                                    })
                                  }
                                />
                              </label>
                            </div>
                            {!edit && (
                              <label>
                                Начальный остаток
                                <input
                                  required
                                  type="number"
                                  min="0"
                                  max="1000000000"
                                  step="0.001"
                                  value={draft.quantity}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      quantity: e.target.value,
                                    })
                                  }
                                />
                              </label>
                            )}
                            <label>
                              Годен до (необязательно)
                              <input
                                type="date"
                                value={draft.expiryDate}
                                onChange={(e) =>
                                  setDraft({
                                    ...draft,
                                    expiryDate: e.target.value,
                                  })
                                }
                              />
                            </label>
                            <label>
                              Место хранения
                              <input
                                required
                                maxLength={100}
                                value={draft.location}
                                onChange={(e) =>
                                  setDraft({
                                    ...draft,
                                    location: e.target.value,
                                  })
                                }
                              />
                            </label>
                            <button disabled={busy} className="primary">
                              Сохранить
                            </button>
                          </form>
                        </div>
                      </div>
                    )}
                  </>
                }
              />
              <Route
                path="/operations"
                element={
                  <>
                    <div className="heading">
                      <div>
                        <h1>Движение кормов</h1>
                      </div>
                    </div>
                    <div className="operation-layout">
                      <section>
                        <div className="section-head">
                          <div>
                            <h2>Новая операция</h2>
                          </div>
                        </div>
                        <form className="form" onSubmit={operation}>
                          {!feeds.length && (
                            <p>
                              Сначала{" "}
                              <NavLink className="textlink" to="/feeds">
                                добавьте корм на склад
                              </NavLink>
                              .
                            </p>
                          )}
                          <label>
                            Корм
                            <select
                              required
                              disabled={!feeds.length}
                              value={feedId}
                              onChange={(e) => setFeedId(e.target.value)}
                            >
                              <option value="">
                                {feeds.length
                                  ? "Выберите корм"
                                  : "Сначала добавьте корм"}
                              </option>
                              {feeds.map((f) => (
                                <option value={f.id} key={f.id}>
                                  {f.name} — {fmt(f.quantity)} {f.unit}
                                </option>
                              ))}
                            </select>
                          </label>
                          {selected && (
                            <small>
                              Доступно: {fmt(selected.quantity)} {selected.unit}
                            </small>
                          )}
                          <label>
                            Тип операции
                            <select
                              value={type}
                              onChange={(e) =>
                                setType(e.target.value as "in" | "out")
                              }
                            >
                              <option value="in">Приход</option>
                              <option value="out">Расход</option>
                            </select>
                          </label>
                          <label>
                            Количество ({selected?.unit || "кг"})
                            <input
                              required
                              type="number"
                              min="0.001"
                              max={
                                type === "out" && selected
                                  ? selected.quantity
                                  : 1000000000
                              }
                              step="0.001"
                              value={amount}
                              onChange={(e) => setAmount(e.target.value)}
                              placeholder="0"
                            />
                          </label>
                          <label>
                            Примечание
                            <input
                              maxLength={200}
                              value={comment}
                              onChange={(e) => setComment(e.target.value)}
                              placeholder="Дополнительное примечание"
                            />
                          </label>
                          <button
                            disabled={busy || !feeds.length}
                            className="primary"
                          >
                            Сохранить операцию
                          </button>
                        </form>
                      </section>
                      <section>
                        <div className="section-head">
                          <div>
                            <h2>Журнал операций</h2>
                          </div>
                        </div>
                        <div className="journal-filters">
                          <input
                            aria-label="Поиск в журнале"
                            placeholder="Поиск по корму или примечанию"
                            value={opQuery}
                            onChange={(e) => setOpQuery(e.target.value)}
                          />
                          <select
                            aria-label="Тип операции"
                            value={opType}
                            onChange={(e) => setOpType(e.target.value)}
                          >
                            <option value="all">Все операции</option>
                            <option value="in">Приход</option>
                            <option value="out">Расход</option>
                          </select>
                          <label>
                            С{" "}
                            <input
                              type="date"
                              value={dateFrom}
                              onChange={(e) => setDateFrom(e.target.value)}
                            />
                          </label>
                          <label>
                            По{" "}
                            <input
                              type="date"
                              value={dateTo}
                              onChange={(e) => setDateTo(e.target.value)}
                            />
                          </label>
                          <button
                            className="secondary"
                            type="button"
                            disabled={!visibleOps.length}
                            onClick={() => exportCsv(visibleOps)}
                          >
                            Скачать CSV
                          </button>
                        </div>
                        {dateFrom && dateTo && dateFrom > dateTo && (
                          <p className="hint">
                            Начало периода позже окончания.
                          </p>
                        )}
                        <History
                          ops={visibleOps}
                          empty={
                            ops.length
                              ? "Нет операций по выбранным условиям."
                              : "Операций пока нет."
                          }
                        />
                      </section>
                    </div>
                  </>
                }
              />
              <Route path="/reports" element={<Report ops={ops} />} />
              <Route
                path="*"
                element={
                  <section>
                    Страница не найдена. <NavLink to="/">На главную</NavLink>
                  </section>
                }
              />
            </Routes>
          )}
        </div>
      </main>
    </div>
  );
}
function Report({ ops }: { ops: Operation[] }) {
  const today = localDay(new Date());
  const [from, setFrom] = useState(today.slice(0, 8) + "01"),
    [to, setTo] = useState(today);
  const valid = !!from && !!to && from <= to;
  const grouped = new Map<
    string,
    { id: string; name: string; unit: string; income: number; expense: number }
  >();
  if (valid) {
    for (const op of ops) {
      const day = localDay(new Date(op.date));
      if (day < from || day > to) continue;
      const key = op.feedId + "|" + op.unit;
      let row = grouped.get(key);
      if (!row) {
        row = {
          id: op.feedId,
          name: op.feedName,
          unit: op.unit,
          income: 0,
          expense: 0,
        };
        grouped.set(key, row);
      }
      if (op.type === "in") row.income += Math.round(op.quantity * 1000);
      else row.expense += Math.round(op.quantity * 1000);
    }
  }
  const rows = [...grouped.values()].sort(
    (a, b) =>
      a.name.localeCompare(b.name, "ru") || a.unit.localeCompare(b.unit, "ru"),
  );
  return (
    <>
      <div className="heading">
        <h1>Отчёт о движении кормов</h1>
      </div>
      <section>
        <div className="report-controls">
          <label>
            С
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label>
            По
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
          <button
            className="secondary"
            disabled={!valid || !rows.length}
            onClick={() =>
              downloadCsv("otchet-dvizhenie.csv", [
                ["Корм", "Единица", "Приход", "Расход", "Изменение"],
                ...rows.map((r) => [
                  r.name,
                  r.unit,
                  r.income / 1000,
                  r.expense / 1000,
                  (r.income - r.expense) / 1000,
                ]),
              ])
            }
          >
            Скачать отчёт
          </button>
        </div>
        {!valid ? (
          <p className="hint">
            Укажите корректный период: дата начала не должна быть позже даты
            окончания.
          </p>
        ) : rows.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Корм</th>
                  <th>Единица</th>
                  <th className="number">Приход</th>
                  <th className="number">Расход</th>
                  <th className="number">Изменение</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id + "|" + r.unit}>
                    <td>
                      <b>{r.name}</b>
                    </td>
                    <td>{r.unit}</td>
                    <td className="number">{fmt(r.income / 1000)}</td>
                    <td className="number">{fmt(r.expense / 1000)}</td>
                    <td className="number">
                      {fmt((r.income - r.expense) / 1000)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">За выбранный период операций нет.</div>
        )}
      </section>
    </>
  );
}
function exportInventory(feeds: Feed[]) {
  downloadCsv("ostatki-kormov.csv", [
    [
      "Корм",
      "Категория",
      "Место хранения",
      "Остаток",
      "Единица",
      "Минимум",
      "Годен до",
      "Статус",
    ],
    ...feeds.map((f) => [
      f.name,
      f.category,
      f.location,
      f.quantity,
      f.unit,
      f.minimum,
      f.expiryDate,
      f.quantity <= f.minimum ? "Пополнить" : "В норме",
    ]),
  ]);
}
function exportCsv(ops: Operation[]) {
  const rows = [
    [
      "Дата",
      "Корм",
      "Место хранения",
      "Операция",
      "Количество",
      "Единица",
      "Примечание",
    ],
    ...ops.map((o) => [
      new Date(o.date).toLocaleString("ru-RU"),
      o.feedName,
      o.location,
      o.type === "in" ? "Приход" : "Расход",
      o.quantity,
      o.unit,
      o.comment,
    ]),
  ];
  downloadCsv("operacii-kormov.csv", rows);
}
function downloadCsv(filename: string, rows: (string | number)[][]) {
  const cell = (v: string | number) => {
    let value = String(v);
    if (typeof v === "string" && /^[\s]*[=+@\-\t\r]/.test(value))
      value = "'" + value;
    return '"' + value.replace(/"/g, '""') + '"';
  };
  const data =
    "\ufeff" + rows.map((row) => row.map(cell).join(";")).join("\r\n");
  const url = URL.createObjectURL(
    new Blob([data], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function RecentOperations({ ops }: { ops: Operation[] }) {
  return ops.length ? (
    <div className="table-wrap">
      <table className="recent-table">
        <thead>
          <tr>
            <th>Тип операции</th>
            <th>Корм</th>
            <th>Дата и время</th>
            <th className="number">Количество</th>
          </tr>
        </thead>
        <tbody>
          {ops.map((o) => (
            <tr key={o.id}>
              <td>
                <span
                  className={
                    "operation-type " +
                    (o.type === "in" ? "receipt" : "expense")
                  }
                >
                  {o.type === "in" ? "Приход" : "Расход"}
                </span>
              </td>
              <td>
                <b>{o.feedName}</b>
              </td>
              <td>
                {new Date(o.date).toLocaleString("ru-RU", {
                  day: "2-digit",
                  month: "2-digit",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </td>
              <td
                className={
                  "number " + (o.type === "in" ? "in-text" : "out-text")
                }
              >
                {o.type === "in" ? "+" : "−"}
                {fmt(o.quantity)} {o.unit}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <div className="empty">Операций пока нет.</div>
  );
}
function History({
  ops,
  empty = "Операций пока нет.",
}: {
  ops: Operation[];
  empty?: string;
}) {
  return ops.length ? (
    <div className="history">
      {ops.map((o) => (
        <div className="history-row" key={o.id}>
          <div className={"history-icon " + (o.type === "out" ? "out" : "")}>
            {o.type === "in" ? "↙" : "↗"}
          </div>
          <div>
            <b>{o.feedName}</b>
            <small>
              {new Date(o.date).toLocaleString("ru-RU")}{" "}
              {o.location && " · " + o.location}
              {o.comment && " · " + o.comment}
            </small>
          </div>
          <strong className={o.type === "out" ? "out-text" : "in-text"}>
            {o.type === "in" ? "+" : "−"}
            {fmt(o.quantity)} {o.unit}
          </strong>
        </div>
      ))}
    </div>
  ) : (
    <div className="empty">{empty}</div>
  );
}
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);