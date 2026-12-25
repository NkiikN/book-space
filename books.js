"use strict";

const $ = id => document.getElementById(id);
const list = $("bookList");
const dialog = $("bookDialog");
const types = ["小說", "同人本", "漫畫"];
const states = ["未閱讀", "閱讀中", "已讀完", "暫停閱讀", "棄讀"];
let db;
let books = [];

function say(text) {
  $("status").textContent = text;
}

function node(tag, text, className) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function button(text, action) {
  const el = node("button", text);
  el.type = "button";
  el.onclick = action;
  return el;
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("book-space-local", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("books", { keyPath: "id" })
        .createIndex("updatedAt", "updatedAt");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function store(mode, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("books", mode);
    let result;
    try {
      result = action(tx.objectStore("books"));
    } catch (error) {
      tx.abort();
      reject(error);
      return;
    }
    tx.oncomplete = () => resolve(result?.result);
    tx.onabort = () => reject(tx.error || new Error("操作未完成"));
  });
}

function webUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

async function refresh(message) {
  books = await store("readonly", table => table.getAll());
  render();
  if (message) say(message);
}

function render() {
  const query = $("search").value.trim().toLowerCase();
  const type = $("filter").value;
  const view = $("view").value;
  const shown = books.filter(book =>
    (!type || book.type === type) &&
    [book.title, book.author, book.fandom, book.cp, book.tags,
      book.notes, book.category, book.readingStatus, book.progress]
      .join(" ").toLowerCase().includes(query)
  ).sort((a, b) => String(b.updatedAt || "")
    .localeCompare(String(a.updatedAt || "")));

  list.dataset.view = view;
  list.replaceChildren();
  $("count").textContent = `顯示 ${shown.length} 筆，共收藏 ${books.length} 筆`;
  if (!shown.length) list.append(node("p", "還沒有符合的收藏。"));

  for (const book of shown) {
    const card = node("article", null, "book-card");
    const cover = webUrl(book.coverUrl);
    if (cover && view !== "text") {
      const img = node("img", null, "book-cover");
      img.alt = `${book.title} 封面`;
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      img.onerror = () => img.remove();
      img.src = cover;
      card.append(img);
    }

    const info = node("div", null, "book-info");
    info.append(
      node("h3", book.title),
      node("p", `${book.type} · ${book.author || "作者未填"}`)
    );

    for (const text of [
      [book.fandom, book.cp].filter(Boolean).join(" · "),
      [book.readingStatus, book.progress].filter(Boolean).join(" · "),
      book.category && `分類：${book.category}`,
      book.tags && `標籤：${book.tags}`,
      book.purchaseDate && `購入日期：${book.purchaseDate}`
    ]) {
      if (text) info.append(node("p", text));
    }

    const url = webUrl(book.url);
    if (url) {
      const link = node("a", "開啟作品網址");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      info.append(link);
    }

    const actions = node("div");
    actions.append(button("編輯", () => openEditor(book)));
    actions.append(button("刪除", async () => {
      if (!confirm(`確定刪除「${book.title}」？`)) return;
      try {
        await store("readwrite", table => table.delete(book.id));
        await refresh("收藏已刪除。");
      } catch (error) {
        say("刪除失敗：" + error.message);
      }
    }));
    info.append(actions);
    card.append(info);
    list.append(card);
  }
}

function openForm(title) {
  const heading = node("h2", title);
  heading.id = "dialogTitle";
  const form = node("form");
  const error = node("p");
  error.setAttribute("role", "alert");
  dialog.replaceChildren(heading, form);
  return { form, error };
}

function controls(form, error) {
  const save = node("button", "儲存");
  save.type = "submit";
  form.append(save, button("取消", () => dialog.close()), error);
  return save;
}

function openEditor(book) {
  const { form, error } = openForm(book ? "編輯收藏" : "新增收藏");
  const fields = {};

  function add(key, label, kind = "text", options = []) {
    const caption = node("label", label);
    const input = node(kind === "select" || kind === "textarea" ? kind : "input");
    if (kind === "select") options.forEach(value =>
      input.add(new Option(value || "尚未設定", value)));
    else if (kind === "textarea") input.rows = 4;
    else input.type = kind;
    input.value = book?.[key] ?? (key === "type" ? types[0] : "");
    fields[key] = input;
    caption.append(input);
    form.append(caption);
  }

  add("type", "作品類型", "select", types);
  add("title", "作品名稱（必填）");
  fields.title.required = true;
  add("author", "作者");
  add("fandom", "原作／圈子");
  add("cp", "CP 配對");
  add("category", "自訂分類");
  add("tags", "標籤（用逗號分開）");
  add("readingStatus", "閱讀狀態", "select", ["", ...states]);
  add("progress", "閱讀進度（例如：第 3 卷）");
  add("purchaseDate", "購入日期", "date");
  add("url", "作品網址", "url");
  add("coverUrl", "封面圖片網址", "url");
  add("notes", "備註", "textarea");

  const save = controls(form, error);
  form.onsubmit = async event => {
    event.preventDefault();
    const values = Object.fromEntries(Object.entries(fields)
      .map(([key, input]) => [key, input.value.trim()]));
    if (!values.title) {
      error.textContent = "請填寫作品名稱。";
      fields.title.focus();
      return;
    }
    if ([values.url, values.coverUrl].some(value => value && !webUrl(value))) {
      error.textContent = "作品及封面網址須以 https:// 或 http:// 開頭。";
      return;
    }
    save.disabled = true;
    try {
      const now = new Date().toISOString();
      const record = {
        ...book, ...values,
        id: book?.id || crypto.randomUUID(),
        createdAt: book?.createdAt || now,
        updatedAt: now
      };
      await store("readwrite", table => table.put(record));
      dialog.close();
      await refresh("收藏已儲存。");
    } catch (err) {
      error.textContent = "儲存失敗：" + err.message;
      say(error.textContent);
    } finally {
      save.disabled = false;
    }
  };
  dialog.showModal();
}

$("addBook").onclick = () => openEditor();
$("search").oninput = render;
$("filter").onchange = render;
$("view").onchange = render;

$("batchAdd").onclick = () => {
  const { form, error } = openForm("批量新增");
  const input = node("textarea");
  input.rows = 8;
  input.setAttribute("aria-label", "每行輸入一筆作品");
  input.placeholder = "漫畫｜作品名稱｜作者";
  form.append(node("p", "每行一筆：作品類型｜作品名稱｜作者（可留空）"), input);
  const save = controls(form, error);
  form.onsubmit = async event => {
    event.preventDefault();
    const rows = input.value.split(/\r?\n/).filter(line => line.trim());
    const now = new Date().toISOString();
    const records = [];
    for (let i = 0; i < rows.length; i++) {
      const [type, title, author = ""] = rows[i].split("｜").map(s => s.trim());
      if (!types.includes(type) || !title) {
        error.textContent = `第 ${i + 1} 筆格式有誤，尚未新增任何作品。`;
        return;
      }
      records.push({
        id: crypto.randomUUID(), type, title, author,
        createdAt: now, updatedAt: now
      });
    }
    if (!records.length) {
      error.textContent = "請至少輸入一筆作品。";
      return;
    }
    save.disabled = true;
    try {
      await store("readwrite", table => {
        records.forEach(record => table.put(record));
      });
      dialog.close();
      await refresh(`批量新增完成：${records.length} 筆。`);
    } catch (err) {
      error.textContent = "新增失敗：" + err.message;
      say(error.textContent);
    } finally {
      save.disabled = false;
    }
  };
  dialog.showModal();
};

function withoutPrice(book) {
  const { price, currency, ...rest } = book;
  return rest;
}

$("exportBackup").onclick = async () => {
  try {
    const records = await store("readonly", table => table.getAll());
    const data = {
      app: "book-space", version: 1,
      exportedAt: new Date().toISOString(),
      books: records.map(withoutPrice)
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json"
    }));
    const link = node("a");
    link.href = url;
    link.download = `book-space-backup-${data.exportedAt.slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    say("已開始下載備份，請到「下載」資料夾確認。");
  } catch (error) {
    say("備份失敗：" + error.message);
  }
};

$("importBackup").onclick = () => $("backupFile").click();
$("backupFile").onchange = async event => {
  const input = event.target;
  const file = input.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data?.app !== "book-space" || data.version !== 1 ||
        !Array.isArray(data.books) || data.books.some(book =>
          !book || typeof book.id !== "string" || !book.id ||
          typeof book.title !== "string" || !book.title.trim() ||
          !types.includes(book.type))) {
      throw new Error("請選擇書境匯出的 JSON 備份。");
    }
    if (!confirm(`匯入 ${data.books.length} 筆？相同 ID 的紀錄會更新，其他收藏會保留。`)) return;
    await store("readwrite", table => {
      data.books.forEach(book => table.put(withoutPrice(book)));
    });
    await refresh("備份匯入完成。");
  } catch (error) {
    say("匯入失敗：" + error.message);
  } finally {
    input.value = "";
  }
};

$("settings").onclick = () => {
  const color = prompt("輸入主題色，例如 #007aff：", "#007aff");
  if (color === null) return;
  if (!/^#[0-9a-f]{6}$/i.test(color)) {
    say("請輸入 # 加 6 位十六進位字元，例如 #007aff。");
    return;
  }
  document.documentElement.style.setProperty("--accent", color);
  try {
    localStorage.setItem("book-space-accent", color);
    say("主題色已儲存。");
  } catch {
    say("主題色已套用，但瀏覽器未能保存設定。");
  }
};

async function start() {
  try {
    db = await openDatabase();
    await refresh();
    for (const id of ["addBook", "batchAdd", "settings", "exportBackup", "importBackup"]) {
      $(id).disabled = false;
    }
    try {
      const color = localStorage.getItem("book-space-accent");
      if (/^#[0-9a-f]{6}$/i.test(color || "")) {
        document.documentElement.style.setProperty("--accent", color);
      }
    } catch {
      // 外觀偏好讀不到時，不影響收藏功能。
    }
    say("書境已就緒。收藏存在這部裝置的瀏覽器，請定期匯出備份。");
  } catch (error) {
    say("無法開啟本機資料庫：" + error.message);
  }
}

start();
