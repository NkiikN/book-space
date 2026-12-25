"use strict";

const DB_NAME = "book-space-local";
const DB_VERSION = 1;
const STORE = "books";

const $ = id => document.getElementById(id);
const status = $("status");
const list = $("bookList");
const dialog = $("bookDialog");

let db;
let books = [];
let editingId = null;

function say(message) {
  status.textContent = message;
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) {
        const store = database.createObjectStore(STORE, {
          keyPath: "id"
        });
        store.createIndex("updatedAt", "updatedAt");
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function allBooks() {
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, "readonly")
      .objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

function saveBook(book) {
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, "readwrite")
      .objectStore(STORE).put(book);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

function removeBook(id) {
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, "readwrite")
      .objectStore(STORE).delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

function make(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function visibleBooks() {
  const query = $("search").value.trim().toLowerCase();
  const type = $("filter").value;
  const mode = $("view").value;

  list.dataset.view = mode;

  return books
    .filter(book => !type || book.type === type)
    .filter(book => {
      if (!query) return true;
      const text = [
        book.title, book.author, book.fandom,
        book.cp, book.tags, book.notes
      ].join(" ").toLowerCase();
      return text.includes(query);
    })
    .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
}

function render() {
  const shown = visibleBooks();
  list.replaceChildren();

  $("count").textContent =
    `顯示 ${shown.length} 筆，共收藏 ${books.length} 筆`;

  if (!shown.length) {
    list.append(make("p", "還沒有符合的收藏。"));
    return;
  }

  shown.forEach(book => {
    const card = make("article", undefined, "book-card");

    if (book.coverUrl) {
      const image = document.createElement("img");
      image.className = "book-cover";
      image.src = book.coverUrl;
      image.alt = book.title + " 封面";
      image.loading = "lazy";
      image.onerror = () => image.remove();
      card.append(image);
    }

    const info = make("div", undefined, "book-info");
    info.append(
      make("h3", book.title),
      make("p", `${book.type} · ${book.author || "作者未填"}`),
      make("p", [book.fandom, book.cp].filter(Boolean).join(" · "))
    );

    const price = book.price
      ? `${book.currency || ""} ${book.price}`.trim()
      : "未記錄價格";

    info.append(make("p", `${price} · ${book.purchaseDate || "日期未填"}`));

    if (book.tags) info.append(make("p", "標籤：" + book.tags));
    if (book.url) {
      const link = document.createElement("a");
      link.href = book.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "開啟作品網址";
      info.append(link);
    }

    const actions = make("div");
    const edit = make("button", "編輯");
    edit.type = "button";
    edit.onclick = () => openEditor(book);

    const remove = make("button", "刪除");
    remove.type = "button";
    remove.onclick = async () => {
      if (!confirm(`確定刪除「${book.title}」？`)) return;
      await removeBook(book.id);
      await refresh();
      say("收藏已刪除");
    };

    actions.append(edit, remove);
    info.append(actions);
    card.append(info);
    list.append(card);
  });
}

function field(labelText, id, value = "", type = "text") {
  const wrap = make("div");
  const label = make("label", labelText);
  label.htmlFor = id;

  const input = document.createElement("input");
  input.id = id;
  input.type = type;
  input.value = value || "";

  wrap.append(label, input);
  return wrap;
}

function openEditor(book = null) {
  editingId = book?.id || null;
  dialog.replaceChildren();

  dialog.append(make("h2", book ? "編輯收藏" : "新增收藏"));

  const form = document.createElement("form");
  form.id = "bookForm";

  const typeLabel = make("label", "作品類型");
  typeLabel.htmlFor = "fType";
  const type = document.createElement("select");
  type.id = "fType";
  ["小說", "同人本", "漫畫"].forEach(item => {
    const option = new Option(item, item);
    if ((book?.type || "小說") === item) option.selected = true;
    type.add(option);
  });
  form.append(typeLabel, type);

  form.append(
    field("作品名稱（必填）", "fTitle", book?.title),
    field("作者", "fAuthor", book?.author),
    field("原作／圈子", "fFandom", book?.fandom),
    field("CP 配對", "fCp", book?.cp),
    field("標籤（用逗號分開）", "fTags", book?.tags),
    field("作品網址", "fUrl", book?.url, "url"),
    field("封面圖片網址（可選）", "fCover", book?.coverUrl, "url"),
    field("購入日期", "fDate", book?.purchaseDate, "date"),
    field("價格", "fPrice", book?.price, "number")
  );

  const currencyLabel = make("label", "貨幣");
  currencyLabel.htmlFor = "fCurrency";
  const currency = document.createElement("select");
  currency.id = "fCurrency";
  [
    ["HKD", "港幣 HKD"],
    ["CNY", "人民幣 CNY"],
    ["TWD", "新台幣 TWD"],
    ["JPY", "日圓 JPY"],
    ["KRW", "韓圜 KRW"],
    ["USD", "美元 USD"],
    ["OTHER", "其他"]
  ].forEach(([value, label]) => currency.add(new Option(label, value)));

  if (book?.currency) currency.value = book.currency;
  form.append(currencyLabel, currency);

  const notesLabel = make("label", "備註");
  notesLabel.htmlFor = "fNotes";
  const notes = document.createElement("textarea");
  notes.id = "fNotes";
  notes.value = book?.notes || "";
  notes.rows = 4;
  form.append(notesLabel, notes);

  const buttons = make("div");
  const save = make("button", "儲存");
  save.type = "submit";
  save.id = "saveBook";

  const cancel = make("button", "取消");
  cancel.type = "button";
  cancel.onclick = () => dialog.close();

  buttons.append(save, cancel);
  form.append(buttons);

  form.onsubmit = async event => {
    event.preventDefault();

    const titleValue = $("fTitle").value.trim();
    if (!titleValue) {
      $("fTitle").focus();
      say("請先填寫作品名稱。");
      return;
    }

    const urlValue = $("fUrl").value.trim();
    const coverValue = $("fCover").value.trim();

    for (const value of [urlValue, coverValue]) {
      if (value && !/^https?:\/\//i.test(value)) {
        say("網址請以 http:// 或 https:// 開頭。");
        return;
      }
    }

    const old = books.find(item => item.id === editingId);
    const record = {
      id: editingId || crypto.randomUUID(),
      type: $("fType").value,
      title: titleValue,
      author: $("fAuthor").value.trim(),
      fandom: $("fFandom").value.trim(),
      cp: $("fCp").value.trim(),
      tags: $("fTags").value.trim(),
      url: urlValue,
      coverUrl: coverValue,
      purchaseDate: $("fDate").value,
      price: $("fPrice").value,
      currency: $("fCurrency").value,
      notes: $("fNotes").value.trim(),
      createdAt: old?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    await saveBook(record);
    dialog.close();
    await refresh();
    say("收藏已儲存。");
  };

  dialog.append(form);
  dialog.showModal();
}

async function refresh() {
  books = await allBooks();
  render();
}

$("addBook").onclick = () => openEditor();

$("search").oninput = render;
$("filter").onchange = render;
$("view").onchange = render;

$("exportBackup").onclick = () => {
  const data = {
    app: "book-space",
    version: 1,
    exportedAt: new Date().toISOString(),
    books
  };

  const blob = new Blob(
    [JSON.stringify(data, null, 2)],
    { type: "application/json" }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `book-space-backup-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  say("備份已下載到此裝置。");
};

$("importBackup").onclick = () => $("backupFile").click();

$("backupFile").onchange = async event => {
  const file = event.target.files?.[0];
  if (!file) return;

  try {
    const parsed = JSON.parse(await file.text());
    if (!Array.isArray(parsed.books)) {
      throw new Error("備份格式不正確");
    }

    if (!confirm(`準備匯入 ${parsed.books.length} 筆。相同 ID 的紀錄會更新，其他資料保留。繼續嗎？`)) {
      event.target.value = "";
      return;
    }

    for (const book of parsed.books) {
      if (!book || typeof book.title !== "string" || !book.id) continue;
      await saveBook(book);
    }

    await refresh();
    say("備份匯入完成。");
  } catch (error) {
    say("匯入失敗：" + error.message);
  } finally {
    event.target.value = "";
  }
};

$("batchAdd").onclick = () => {
  const text = prompt(
    "每行輸入一筆：作品類型｜作品名稱｜作者\n例如：漫畫｜作品A｜作者A"
  );
  if (text === null) return;

  (async () => {
    let added = 0;
    for (const line of text.split(/\r?\n/)) {
      const parts = line.split("｜").map(value => value.trim());
      if (parts.length < 2 || !parts[1]) continue;

      const type = ["小說", "同人本", "漫畫"].includes(parts[0])
        ? parts[0]
        : "小說";

      await saveBook({
        id: crypto.randomUUID(),
        type,
        title: parts[1],
        author: parts[2] || "",
        fandom: "",
        cp: "",
        tags: "",
        url: "",
        coverUrl: "",
        purchaseDate: "",
        price: "",
        currency: "HKD",
        notes: "",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      added++;
    }

    await refresh();
    say(`批量新增完成：${added} 筆。`);
  })();
};

$("settings").onclick = () => {
  const color = prompt("輸入主題色 HEX，例如 #007aff：", "#007aff");
  if (!color || !/^#[0-9a-f]{6}$/i.test(color)) {
    if (color !== null) say("顏色格式應為 # 加 6 位英數字。");
    return;
  }

  document.documentElement.style.setProperty("--accent", color);
  localStorage.setItem("book-space-accent", color);
  say("主題色已套用到這部裝置。");
};

(async function start() {
  try {
    if (!("indexedDB" in window)) {
      throw new Error("此瀏覽器不支援本機資料庫");
    }

    db = await openDatabase();
    await refresh();

    for (const id of ["addBook", "batchAdd", "settings", "exportBackup", "importBackup"]) {
      $(id).disabled = false;
    }

    const savedColor = localStorage.getItem("book-space-accent");
    if (savedColor && /^#[0-9a-f]{6}$/i.test(savedColor)) {
      document.documentElement.style.setProperty("--accent", savedColor);
    }

    say("書境已就緒。資料只存在這部裝置的瀏覽器，請定期匯出備份。");
  } catch (error) {
    say("無法啟動本機資料庫：" + error.message);
  }
})();
