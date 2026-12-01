(() => {
  "use strict";

  // 描画前の素のページを控えておく。ダウンロードではこれを保存する（タスクのデータは含めない）
  const PRISTINE_HTML = "<!DOCTYPE html>\n" + document.documentElement.outerHTML;

  const KEY = "todo-list:v1";
  const LISTS = ["today", "someday"];
  const OTHER = { today: "someday", someday: "today" };
  const MOVE_LABEL = { today: "→ いつか", someday: "→ 今日" };
  const EMPTY = {
    today: "今日やることを書きましょう",
    someday: "いつかやることを、ここにためておく",
  };
  const WD = ["日", "月", "火", "水", "木", "金", "土"];
  const HISTORY_MAX = 3000;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const $ = (sel) => document.querySelector(sel);
  const listEl = { today: $("#list-today"), someday: $("#list-someday") };
  const countEl = { today: $("#count-today"), someday: $("#count-someday"), memo: $("#count-memo") };

  // ---------- 保存 ----------
  const fresh = () => ({ version: 1, tasks: [], history: [], memos: [] });
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  function load() {
    let raw;
    try {
      raw = localStorage.getItem(KEY);
    } catch (e) {
      showBanner(true);
      return fresh();
    }
    if (!raw) return fresh();
    try {
      const d = JSON.parse(raw);
      const tasks = Array.isArray(d.tasks) ? d.tasks : [];
      const history = Array.isArray(d.history) ? d.history : [];
      return {
        version: 1,
        tasks: tasks
          .filter((t) => t && typeof t.text === "string" && LISTS.includes(t.list))
          .map((t) => ({
            id: String(t.id || uid()),
            text: t.text,
            list: t.list,
            done: !!t.done,
            starred: !!t.starred,
            createdAt: Number(t.createdAt) || Date.now(),
            doneAt: Number(t.doneAt) || null,
          })),
        history: history.filter((h) => h && typeof h.text === "string" && typeof h.doneAt === "number"),
        // メモは後から足した項目。無い古いデータは空として読む
        memos: (Array.isArray(d.memos) ? d.memos : [])
          .filter((m) => m && typeof m.text === "string")
          .map((m) => ({
            id: String(m.id || uid()),
            text: m.text,
            createdAt: Number(m.createdAt) || Date.now(),
            updatedAt: Number(m.updatedAt) || null,
          })),
      };
    } catch (e) {
      // 壊れたデータは消さずに退避しておく
      try { localStorage.setItem(KEY + ":broken-" + Date.now(), raw); } catch (_) {}
      return fresh();
    }
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      showBanner(false);
    } catch (e) {
      showBanner(true);
    }
  }

  function showBanner(on) {
    $("#banner").hidden = !on;
  }

  let state = load();

  const find = (id) => state.tasks.find((t) => t.id === id);

  // 状態を変える操作はここを通す。直前の「元に戻す」は無効にする
  function mutate(fn) {
    hideToast();
    fn();
    save();
  }

  // ---------- 描画 ----------
  let pendingRender = 0;

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function render(animate = true) {
    clearTimeout(pendingRender);
    const motion = animate && !reduceMotion.matches;

    // フォーカスを描画後に戻すため覚えておく
    const active = document.activeElement;
    const focusId = active && active.closest ? active.closest(".item")?.dataset.id : null;
    const focusRole = active?.dataset?.role;

    const before = new Map();
    if (motion) {
      document.querySelectorAll(".item[data-id]").forEach((e) => before.set(e.dataset.id, e.getBoundingClientRect()));
    }

    for (const list of LISTS) {
      const ul = listEl[list];
      ul.replaceChildren();
      const items = state.tasks.filter((t) => t.list === list);
      const open = items.filter((t) => !t.done);
      const done = items.filter((t) => t.done);
      if (!items.length) ul.append(el("li", "empty", EMPTY[list]));
      for (const t of [...open, ...done]) ul.append(renderItem(t));
    }
    renderMemos();
    updateCounts();

    if (before.size) {
      document.querySelectorAll(".item[data-id]").forEach((e) => {
        const r0 = before.get(e.dataset.id);
        if (!r0) { e.classList.add("enter"); return; }
        const r1 = e.getBoundingClientRect();
        const dx = r0.left - r1.left;
        const dy = r0.top - r1.top;
        if (dx || dy) {
          e.animate(
            [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }],
            { duration: 340, easing: "cubic-bezier(.2,.7,.2,1)" }
          );
        }
      });
    }

    if (focusId && focusRole) {
      const target = document.querySelector(`.item[data-id="${CSS.escape(focusId)}"] [data-role="${focusRole}"]`);
      if (target) target.focus({ preventScroll: true });
    }
  }

  function updateCounts() {
    const open = (list) => state.tasks.filter((t) => t.list === list && !t.done).length;
    const doneToday = state.tasks.filter((t) => t.list === "today" && t.done).length;
    const nToday = open("today");
    countEl.today.replaceChildren("残り", el("b", null, String(nToday)), "件");
    if (doneToday) countEl.today.append(` ／ 完了 ${doneToday}`);
    countEl.someday.replaceChildren(el("b", null, String(open("someday"))), "件");
    $("#tab-n-today").textContent = String(nToday);
    $("#tab-n-someday").textContent = String(open("someday"));
    countEl.memo.replaceChildren(el("b", null, String(state.memos.length)), "件");
    $("#tab-n-memo").textContent = String(state.memos.length);
    document.title = nToday ? `(${nToday}) Todo` : "Todo";
  }

  function renderItem(t) {
    const li = el("li", "item");
    li.dataset.id = t.id;
    li.classList.toggle("done", t.done);
    li.classList.toggle("starred", t.starred);
    li.draggable = !t.done;

    const grip = el("span", "grip", "⋮⋮");
    grip.setAttribute("aria-hidden", "true");

    const check = el("button", "check");
    check.type = "button";
    check.dataset.role = "check";
    check.setAttribute("aria-pressed", String(t.done));
    check.setAttribute("aria-label", t.done ? "未完了に戻す" : "完了にする");
    check.addEventListener("click", () => toggleDone(t.id, li));

    const body = el("div", "body");
    const text = el("span", "text", t.text);
    text.tabIndex = 0;
    text.dataset.role = "text";
    text.title = "ダブルクリックで編集";
    text.addEventListener("dblclick", () => startEdit(li, t));
    text.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === "F2") { e.preventDefault(); startEdit(li, t); }
    });
    body.append(text);

    const actions = el("div", "actions");
    const star = el("button", "act star", t.starred ? "★" : "☆");
    star.type = "button";
    star.dataset.role = "star";
    star.setAttribute("aria-pressed", String(t.starred));
    star.setAttribute("aria-label", "重要マーク");
    star.title = "重要マーク";
    star.addEventListener("click", () => mutate(() => { t.starred = !t.starred; render(false); }));

    const move = el("button", "act move", MOVE_LABEL[t.list]);
    move.type = "button";
    move.dataset.role = "move";
    move.title = MOVE_LABEL[t.list].replace("→ ", "") + "へ移す";
    move.addEventListener("click", () => {
      const to = OTHER[t.list];
      moveTo(t.id, to);
      // 狭い幅ではタスクが見えなくなるので、どこへ行ったかを知らせる
      showToast(`「${to === "today" ? "今日" : "いつか"}」へ移しました`);
    });

    const del = el("button", "act del", "×");
    del.type = "button";
    del.dataset.role = "del";
    del.setAttribute("aria-label", "削除");
    del.title = "削除";
    del.addEventListener("click", () => removeTask(t.id));

    actions.append(star, move, del);
    li.append(grip, check, body, actions);

    li.addEventListener("dragstart", (e) => {
      if (t.done) { e.preventDefault(); return; }
      dragId = t.id;
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", t.id);
      requestAnimationFrame(() => { if (dragId === t.id) li.classList.add("dragging"); });
    });
    li.addEventListener("dragend", () => {
      li.classList.remove("dragging");
      clearDropMarks();
      dragId = null;
    });
    return li;
  }

  // ---------- 操作 ----------
  function addTask(list, text) {
    mutate(() => {
      state.tasks.push({
        id: uid(), text, list, done: false, starred: false, createdAt: Date.now(), doneAt: null,
      });
    });
    render();
  }

  function toggleDone(id, li) {
    const t = find(id);
    if (!t) return;
    if (!t.done) {
      mutate(() => {
        t.done = true;
        t.doneAt = Date.now();
        state.history.push({ taskId: t.id, text: t.text, doneAt: t.doneAt });
        if (state.history.length > HISTORY_MAX) state.history.splice(0, state.history.length - HISTORY_MAX);
      });
      // 斜線を引き終えてから下へ移す
      li.classList.add("done");
      li.draggable = false;
      const check = li.querySelector(".check");
      check.setAttribute("aria-pressed", "true");
      check.setAttribute("aria-label", "未完了に戻す");
      updateCounts();
      clearTimeout(pendingRender);
      pendingRender = setTimeout(() => render(), reduceMotion.matches ? 0 : 650);
    } else {
      mutate(() => {
        t.done = false;
        t.doneAt = null;
        // 誤って完了にした分は履歴からも外す
        for (let i = state.history.length - 1; i >= 0; i--) {
          if (state.history[i].taskId === t.id) { state.history.splice(i, 1); break; }
        }
      });
      render();
    }
  }

  function moveTo(id, list) {
    const i = state.tasks.findIndex((t) => t.id === id);
    if (i < 0) return;
    mutate(() => {
      const [t] = state.tasks.splice(i, 1);
      t.list = list;
      state.tasks.push(t);
    });
    render();
  }

  function removeTask(id) {
    const t = find(id);
    if (!t) return;
    const snap = JSON.stringify(state);
    mutate(() => { state.tasks = state.tasks.filter((x) => x.id !== id); });
    render();
    const short = t.text.length > 18 ? t.text.slice(0, 18) + "…" : t.text;
    showToast(`「${short}」を削除しました`, () => restore(snap));
  }

  function clearDone() {
    const n = state.tasks.filter((t) => t.done).length;
    if (!n) { showToast("完了したタスクはありません"); return; }
    const snap = JSON.stringify(state);
    mutate(() => { state.tasks = state.tasks.filter((t) => !t.done); });
    render();
    showToast(`完了した ${n} 件を削除しました`, () => restore(snap));
  }

  function restore(snap) {
    state = JSON.parse(snap);
    save();
    render();
  }

  function startEdit(li, t) {
    if (li.querySelector(".edit")) return;
    const span = li.querySelector(".text");
    const input = el("input", "edit");
    input.type = "text";
    input.maxLength = 200;
    input.value = t.text;
    input.setAttribute("aria-label", "タスクを編集");
    li.draggable = false;
    span.replaceWith(input);
    input.focus();
    input.select();

    let finished = false;
    const finish = (commit) => {
      if (finished) return;
      finished = true;
      const v = input.value.trim();
      if (commit && v && v !== t.text) mutate(() => { t.text = v; });
      render(false);
      const target = document.querySelector(`.item[data-id="${CSS.escape(t.id)}"] .text`);
      if (target) target.focus({ preventScroll: true });
    };
    input.addEventListener("keydown", (e) => {
      if (e.isComposing || e.keyCode === 229) return; // 変換確定の Enter は無視
      if (e.key === "Enter") { e.preventDefault(); finish(true); }
      else if (e.key === "Escape") { e.preventDefault(); finish(false); }
    });
    input.addEventListener("blur", () => finish(true));
  }

  // ---------- ドラッグ ----------
  let dragId = null;
  let dropTarget = null;

  function clearDropMarks() {
    document.querySelectorAll(".drop-before, .drop-after").forEach((e) => e.classList.remove("drop-before", "drop-after"));
    document.querySelectorAll(".drop-zone").forEach((e) => e.classList.remove("drop-zone"));
  }

  // タスクのドラッグ中に入力欄へ落としても、内部 ID が文字として入らないようにする
  document.addEventListener("drop", (e) => {
    if (dragId && e.target.closest?.("textarea, input")) e.preventDefault();
  }, true);

  document.querySelectorAll(".sheet:not(.memo)").forEach((sheet) => {
    const list = sheet.dataset.list;

    sheet.addEventListener("dragover", (e) => {
      if (!dragId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      clearDropMarks();
      sheet.classList.add("drop-zone");

      const item = e.target.closest(".item");
      if (item && item.dataset.id === dragId) { dropTarget = { self: true }; return; }
      if (item && !item.classList.contains("done")) {
        const r = item.getBoundingClientRect();
        const after = e.clientY > r.top + r.height / 2;
        item.classList.add(after ? "drop-after" : "drop-before");
        dropTarget = { id: item.dataset.id, after };
        return;
      }
      // 余白や完了済みの上 → 未完了の末尾
      dropTarget = { id: null };
      const opens = sheet.querySelectorAll(".item:not(.done)");
      const last = opens[opens.length - 1];
      if (last && last.dataset.id !== dragId) last.classList.add("drop-after");
    });

    sheet.addEventListener("dragleave", (e) => {
      if (!sheet.contains(e.relatedTarget)) clearDropMarks();
    });

    sheet.addEventListener("drop", (e) => {
      e.preventDefault();
      clearDropMarks();
      if (!dragId || !dropTarget || dropTarget.self) return;
      const from = state.tasks.findIndex((t) => t.id === dragId);
      if (from < 0) return;
      const target = dropTarget;
      mutate(() => {
        const [t] = state.tasks.splice(from, 1);
        t.list = list;
        const j = target.id ? state.tasks.findIndex((x) => x.id === target.id) : -1;
        if (j >= 0) state.tasks.splice(j + (target.after ? 1 : 0), 0, t);
        else state.tasks.push(t);
      });
      dragId = null;
      render();
    });
  });

  // ---------- 入力 ----------
  document.querySelectorAll("form.add").forEach((form) => {
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const input = form.querySelector("input");
      const v = input.value.trim();
      if (!v) return;
      input.value = "";
      addTask(form.dataset.list, v);
      input.focus();
    });
  });

  $("#btn-clear").addEventListener("click", clearDone);

  $("#btn-download").addEventListener("click", () => {
    const blob = new Blob([PRISTINE_HTML], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = el("a");
    a.href = url;
    a.download = "todo.html";
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast("todo.html を保存しました。置き場所を決めてから開いてください");
  });

  // Chrome 拡張機能（サイドパネル）として動いているときは、ダウンロードとファイル置き場の注意が要らない
  if (location.protocol === "chrome-extension:") {
    $("#btn-download").hidden = true;
    $("#btn-extension").hidden = true;
    $(".note").textContent = "ダブルクリックで編集 ・ データはこのブラウザの拡張機能に保存されます";
  }

  // ---------- つぶやきメモ ----------
  const memoList = $("#list-memo");
  const memoForm = $("#memo-form");
  const memoInput = $("#memo-input");

  function autoGrow(ta) {
    ta.style.height = "auto";
    ta.style.height = ta.scrollHeight + "px";
  }

  function memoTime(ts) {
    const d = new Date(ts);
    const now = new Date();
    const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    if (dayKey(d) === dayKey(now)) return `今日 ${hm}`;
    const md = `${d.getMonth() + 1}/${d.getDate()}`;
    return d.getFullYear() === now.getFullYear() ? `${md} ${hm}` : `${d.getFullYear()}/${md} ${hm}`;
  }

  // 改行や Ctrl+Enter を扱う複数行入力の共通処理。変換確定中の Enter は無視する
  const isCtrlEnter = (e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.isComposing && e.keyCode !== 229;

  function renderMemos() {
    memoList.replaceChildren();
    const memos = [...state.memos].sort((a, b) => b.createdAt - a.createdAt);
    if (!memos.length) {
      memoList.append(el("li", "empty", "「こういう機能があったらいい」など、思いついたことを気軽に"));
      return;
    }
    for (const m of memos) memoList.append(renderMemo(m));
  }

  function renderMemo(m) {
    const li = el("li", "memo-item");
    li.dataset.memoId = m.id;

    const meta = el("div", "memo-meta");
    const time = el("time", null, memoTime(m.createdAt));
    time.dateTime = new Date(m.createdAt).toISOString();
    meta.append(time);
    if (m.updatedAt) meta.append(el("span", "edited", "編集済み"));

    const text = el("p", "memo-text", m.text);
    text.tabIndex = 0;
    text.title = "ダブルクリックで編集";
    text.addEventListener("dblclick", () => editMemo(li, m));
    text.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === "F2") { e.preventDefault(); editMemo(li, m); }
    });

    const actions = el("div", "actions");
    const toTask = el("button", "act move", "→ タスク");
    toTask.type = "button";
    toTask.title = "1行目を「いつか」のタスクにする";
    toTask.addEventListener("click", () => memoToTask(m.id));
    const del = el("button", "act del", "×");
    del.type = "button";
    del.title = "削除";
    del.setAttribute("aria-label", "メモを削除");
    del.addEventListener("click", () => removeMemo(m.id));
    actions.append(toTask, del);

    li.append(meta, actions, text);
    return li;
  }

  function focusMemo(id) {
    const t = memoList.querySelector(`.memo-item[data-memo-id="${CSS.escape(id)}"] .memo-text`);
    if (t) t.focus({ preventScroll: true });
  }

  function editMemo(li, m) {
    if (li.querySelector(".memo-edit")) return;
    const p = li.querySelector(".memo-text");
    const ta = el("textarea", "edit memo-edit");
    ta.maxLength = 2000;
    ta.value = m.text;
    ta.setAttribute("aria-label", "メモを編集");
    p.replaceWith(ta);
    autoGrow(ta);
    ta.focus();

    let finished = false;
    const finish = (commit) => {
      if (finished) return;
      finished = true;
      const v = ta.value.trim();
      if (commit && v && v !== m.text) mutate(() => { m.text = v; m.updatedAt = Date.now(); });
      renderMemos();
      focusMemo(m.id);
    };
    ta.addEventListener("input", () => autoGrow(ta));
    ta.addEventListener("keydown", (e) => {
      if (isCtrlEnter(e)) { e.preventDefault(); finish(true); }
      else if (e.key === "Escape") { e.preventDefault(); finish(false); }
    });
    ta.addEventListener("blur", () => finish(true));
  }

  function memoToTask(id) {
    const m = state.memos.find((x) => x.id === id);
    if (!m) return;
    const first = (m.text.split(/\r?\n/).find((l) => l.trim()) || "").trim().slice(0, 200);
    if (!first) return;
    const snap = JSON.stringify(state);
    mutate(() => {
      state.memos = state.memos.filter((x) => x.id !== id);
      state.tasks.push({
        id: uid(), text: first, list: "someday", done: false, starred: false, createdAt: Date.now(), doneAt: null,
      });
    });
    render();
    showToast("「いつか」にタスクとして追加しました", () => restore(snap));
  }

  function removeMemo(id) {
    const snap = JSON.stringify(state);
    mutate(() => { state.memos = state.memos.filter((x) => x.id !== id); });
    render(false);
    showToast("メモを削除しました", () => restore(snap));
  }

  memoForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const v = memoInput.value.trim();
    if (!v) return;
    mutate(() => {
      state.memos.push({ id: uid(), text: v, createdAt: Date.now(), updatedAt: null });
    });
    memoInput.value = "";
    autoGrow(memoInput);
    renderMemos();
    updateCounts();
    memoInput.focus();
  });
  memoInput.addEventListener("input", () => autoGrow(memoInput));
  memoInput.addEventListener("keydown", (e) => {
    if (isCtrlEnter(e)) { e.preventDefault(); memoForm.requestSubmit(); }
  });

  // ---------- タブ（狭い幅のときだけ表示される） ----------
  // どちらのタブを開いていたかは見た目の状態なので、タスクのデータとは別のキーに置く
  const TAB_KEY = "todo-list:ui-tab";
  const board = $(".board");
  const tabs = document.querySelectorAll(".tab");

  function setActiveList(list) {
    board.dataset.active = list;
    tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.list === list)));
    try { localStorage.setItem(TAB_KEY, list); } catch (_) {}
  }

  tabs.forEach((tab) => {
    const list = tab.dataset.list;
    tab.addEventListener("click", () => {
      setActiveList(list);
      (list === "memo" ? memoInput : $(`form.add[data-list="${list}"] input`)).focus();
    });
    if (list === "memo") return; // メモのタブはタスクのドロップ先にしない
    // タブにドロップすると、そのリストの末尾へ移す
    tab.addEventListener("dragover", (e) => {
      if (!dragId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      tab.classList.add("drop-zone");
    });
    tab.addEventListener("dragleave", () => tab.classList.remove("drop-zone"));
    tab.addEventListener("drop", (e) => {
      e.preventDefault();
      tab.classList.remove("drop-zone");
      if (!dragId) return;
      const id = dragId;
      dragId = null;
      const t = find(id);
      if (t && t.list !== list) {
        moveTo(id, list);
        showToast(`「${list === "today" ? "今日" : "いつか"}」へ移しました`);
      }
    });
  });

  let savedTab = null;
  try { savedTab = localStorage.getItem(TAB_KEY); } catch (_) {}
  setActiveList(LISTS.includes(savedTab) || savedTab === "memo" ? savedTab : "today");

  // ---------- 履歴 ----------
  const dlg = $("#history");
  const pad = (n) => String(n).padStart(2, "0");
  const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  function renderHistory() {
    const body = $("#history-body");
    body.replaceChildren();
    if (!state.history.length) {
      body.append(el("p", "dlg-empty", "完了したタスクはまだありません"));
      return;
    }
    const groups = new Map();
    [...state.history].sort((a, b) => b.doneAt - a.doneAt).forEach((h) => {
      const k = dayKey(new Date(h.doneAt));
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(h);
    });
    const todayKey = dayKey(new Date());
    for (const [k, items] of groups) {
      const d = new Date(items[0].doneAt);
      const sec = el("section", "day");
      const h3 = el("h3", null, `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`);
      const meta = el("span", null, `${k === todayKey ? "今日 ・ " : d.getFullYear() !== new Date().getFullYear() ? d.getFullYear() + "年 ・ " : ""}${items.length}件`);
      h3.append(meta);
      const ul = el("ul");
      for (const h of items) {
        const li = el("li");
        const t = new Date(h.doneAt);
        const time = el("time", null, `${pad(t.getHours())}:${pad(t.getMinutes())}`);
        time.dateTime = t.toISOString();
        li.append(time, el("span", null, h.text));
        ul.append(li);
      }
      sec.append(h3, ul);
      body.append(sec);
    }
  }

  $("#btn-history").addEventListener("click", () => {
    disarmClearHistory();
    renderHistory();
    dlg.showModal();
  });
  $("#btn-close-history").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });

  // ---------- 拡張機能の入れ方 ----------
  const extDlg = $("#extension");
  $("#btn-extension").addEventListener("click", () => extDlg.showModal());
  $("#btn-close-extension").addEventListener("click", () => extDlg.close());
  extDlg.addEventListener("click", (e) => { if (e.target === extDlg) extDlg.close(); });

  const clearHistoryBtn = $("#btn-clear-history");
  let armTimer = 0;
  function disarmClearHistory() {
    clearTimeout(armTimer);
    clearHistoryBtn.dataset.armed = "";
    clearHistoryBtn.textContent = "履歴を消去";
  }
  clearHistoryBtn.addEventListener("click", () => {
    if (!state.history.length) return;
    if (!clearHistoryBtn.dataset.armed) {
      clearHistoryBtn.dataset.armed = "1";
      clearHistoryBtn.textContent = "もう一度押すと消去";
      armTimer = setTimeout(disarmClearHistory, 3000);
      return;
    }
    disarmClearHistory();
    mutate(() => { state.history = []; });
    renderHistory();
  });

  // ---------- トースト ----------
  const toast = $("#toast");
  const toastBtn = toast.querySelector("button");
  let toastTimer = 0;
  let toastUndo = null;

  function showToast(msg, undo) {
    clearTimeout(toastTimer);
    toast.querySelector(".msg").textContent = msg;
    toastUndo = undo || null;
    toastBtn.hidden = !undo;
    toast.classList.add("show");
    toastTimer = setTimeout(hideToast, undo ? 6000 : 2500);
  }
  function hideToast() {
    clearTimeout(toastTimer);
    toast.classList.remove("show");
    toastUndo = null;
  }
  toastBtn.addEventListener("click", () => {
    const fn = toastUndo;
    hideToast();
    if (fn) fn();
  });

  // ---------- 日付 ----------
  let shownDay = "";
  function renderDate() {
    const d = new Date();
    const k = dayKey(d);
    if (k === shownDay) return;
    shownDay = k;
    const h1 = $("#date");
    h1.replaceChildren(
      `${d.getMonth() + 1}月${d.getDate()}日`,
      el("span", "wd", `${WD[d.getDay()]}曜日`),
      el("span", "yr", String(d.getFullYear()))
    );
  }
  setInterval(renderDate, 60 * 1000);

  // 別タブで変更されたら読み直す（編集中は邪魔しない）
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    if (document.activeElement?.classList.contains("edit")) return;
    state = load();
    render(false);
  });

  renderDate();
  render(false);
})();
