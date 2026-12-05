// 画面の表示と操作。データの計算は logic.js、保存は storage.js に任せる。
// 画面は URL の # の後ろで切り替える（ブラウザの「戻る」も使える）
//   #/                 … ホーム（出店の一覧）
//   #/new              … 新しい出店の設定
//   #/event/<id>       … 販売（商品をタップして記録する）
//   #/event/<id>/waiting … 提供待ち（番号札を使う出店）
//   #/event/<id>/summary … 集計と販売の履歴
//   #/event/<id>/edit  … 出店の設定を変える
(function () {
  "use strict";

  const L = window.PopupLogic;
  const S = window.PopupStorage;
  const app = document.getElementById("app");
  const notice = document.getElementById("notice");
  const toast = document.getElementById("toast");

  // ---- 状態 ----
  let events = []; // 保存されている出店の一覧
  const carts = {}; // 出店ごとの「記録する前のカゴ」{ 出店id: { 商品id: 個数 } }（保存はしない）
  let draft = null; // 設定画面で入力中の内容
  let draftRoute = ""; // draft がどの画面のものか
  let deductionDraft = { label: "", kind: "yen", valueText: "", errors: [] }; // 差し引きの入力中の内容
  let toastTimer = null;
  let selectedWaitingId = null; // 提供待ちの画面で、タップして選んだ注文（「提供完了」ボタンを出す）
  // ネットなしで使う準備の状態（ホームの下に出す）
  //   "none" … ファイルを直接開いている（PC 用。準備は要らない）/ "preparing" … 準備中 / "ready" … 準備できた / "failed" … 失敗
  let offlineStatus = "none";

  // ---- 小さな道具 ----

  // HTML に文字を入れるときの安全対策（< などをそのまま表示する）
  function esc(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // "2026-12-04" → "2026年12月4日（金）"
  function formatDate(dateText) {
    const [y, m, d] = dateText.split("-").map(Number);
    const week = "日月火水木金土"[new Date(y, m - 1, d).getDay()];
    return y + "年" + m + "月" + d + "日（" + week + "）";
  }

  // ISO の時刻 → "14:05"
  function formatTime(iso) {
    const t = new Date(iso);
    return String(t.getHours()).padStart(2, "0") + ":" + String(t.getMinutes()).padStart(2, "0");
  }

  function findEvent(id) {
    return events.find((e) => e.id === id) || null;
  }

  function showNotice(message) {
    notice.textContent = message || "";
    notice.hidden = !message;
  }

  // 出店の一覧を変えて保存する
  function commit(nextEvents) {
    events = nextEvents;
    showNotice(S.saveEvents(events));
  }

  function replaceEvent(updated) {
    commit(events.map((e) => (e.id === updated.id ? updated : e)));
  }

  // 下に短いお知らせを出す。action を渡すとボタンが付く。lead を渡すと、前に大きな文字で出す（番号札の番号）
  function showToast(message, action, lead) {
    clearTimeout(toastTimer);
    toast.innerHTML =
      (lead ? '<strong class="toast-lead">' + esc(lead) + "</strong>" : "") +
      "<span>" + esc(message) + "</span>" +
      (action ? '<button type="button">' + esc(action.label) + "</button>" : "");
    toast.hidden = false;
    if (action) {
      toast.querySelector("button").addEventListener("click", () => {
        hideToast();
        action.run();
      });
    }
    toastTimer = setTimeout(hideToast, 6000);
  }

  function hideToast() {
    clearTimeout(toastTimer);
    toast.hidden = true;
  }

  // ---- 画面の切り替え ----

  function parseRoute() {
    const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    if (parts[0] === "new") return { name: "setup" };
    if (parts[0] === "event" && parts[1]) {
      const views = { summary: "summary", edit: "setup", waiting: "waiting" };
      const view = views[parts[2]] || "sell";
      return { name: view, eventId: parts[1] };
    }
    return { name: "home" };
  }

  function render() {
    const route = parseRoute();
    const event = route.eventId ? findEvent(route.eventId) : null;
    if (route.eventId && !event) {
      // 消した出店の URL などを開いたとき
      location.hash = "#/";
      return;
    }
    if (route.name === "setup") app.innerHTML = renderSetup(event);
    else if (route.name === "sell") app.innerHTML = renderSell(event);
    else if (route.name === "summary") app.innerHTML = renderSummary(event);
    else if (route.name === "waiting") app.innerHTML = renderWaiting(event);
    else app.innerHTML = renderHome();
    document.title = event ? event.name + " | 翠咲コーヒー 出店帳" : "翠咲コーヒー 出店帳";
  }

  // ---- ホーム ----

  function renderHome() {
    const list = L.sortEvents(events);
    const rows = list
      .map((e) => {
        const s = L.summarize(e);
        return (
          '<li><a class="event-row" href="#/event/' + esc(e.id) + '">' +
          '<span class="event-row-date">' + esc(formatDate(e.date)) + "</span>" +
          '<span class="event-row-name">' + esc(e.name) + "</span>" +
          '<span class="event-row-amount">' + L.formatYen(s.totalAmount) + "</span>" +
          '<span class="event-row-qty">' + s.totalQty + "個</span>" +
          "</a></li>"
        );
      })
      .join("");
    return (
      // 左上にロゴ、その横にアプリの名前
      '<header class="home-head">' +
      '<span class="logo"><img src="logo.jpeg" alt="翠咲コーヒー" /></span>' +
      '<h1 class="home-title">出店帳</h1>' +
      "</header>" +
      '<div class="page page-home">' +
      '<a class="btn btn-primary btn-wide" href="#/new">新しい出店を作る</a>' +
      '<h2 class="section-title">これまでの出店</h2>' +
      (rows
        ? '<ul class="event-list">' + rows + "</ul>"
        : '<p class="empty">まだ記録がありません。出店の前に「新しい出店を作る」で商品と値段を設定してください。</p>') +
      renderOfflineStatus() +
      "</div>"
    );
  }

  // ネットなしで使えるかの表示（機内モードにしてよいかがわかるように）
  function renderOfflineStatus() {
    const messages = {
      preparing: "ネットなしで使う準備をしています。このまま少しお待ちください。",
      ready: "ネットなしで使えます。",
      failed: "ネットなしで使う準備ができませんでした。ネットにつながった状態で開き直してください。",
    };
    if (!messages[offlineStatus]) return "";
    return '<p class="offline-status is-' + offlineStatus + '" role="status">' + messages[offlineStatus] + "</p>";
  }

  // ---- 出店の設定（新規・変更） ----

  function blankRow() {
    return { name: "", priceText: "" };
  }

  const DEFAULT_TICKET_TEXT = "1-10"; // 番号札の番号の、最初に入っている値

  // 出店の番号札の番号を、入力欄用の文字にする（覚えている番号がなければ最初の値）
  function ticketTextOf(event) {
    const numbers = event.tickets ? event.tickets.numbers : [];
    return numbers.length ? L.formatTicketNumbers(numbers) : DEFAULT_TICKET_TEXT;
  }

  // 番号札の欄（使う／使わないの切り替えと、番号の入力）
  function renderTicketSetup() {
    const on = draft.ticketsEnabled;
    const option = (value, label) =>
      '<label class="segment"><input type="radio" name="tickets" data-field="tickets" value="' + value + '"' +
      ((value === "on") === on ? " checked" : "") + " /><span>" + label + "</span></label>";
    return (
      '<fieldset class="tickets-setup"><legend class="field-label">番号札</legend>' +
      '<div class="segments">' + option("off", "使わない") + option("on", "使う") + "</div>" +
      (on
        ? '<label class="field ticket-numbers"><span class="field-label">使う番号</span>' +
          '<input class="input" data-field="ticketText" value="' + esc(draft.ticketText) +
          '" placeholder="例: 1-10" autocomplete="off" /></label>' +
          '<p class="hint">「1-10」や「1-3, 5-11」のように入れます。記録すると、前の番号の続きから順に付きます（最後まで行ったら最初に戻ります。提供待ちの番号は飛ばします）。</p>'
        : "") +
      "</fieldset>"
    );
  }

  // 設定画面に入ったときに、入力用の内容を用意する
  function prepareDraft(event) {
    const route = location.hash;
    if (draft && draftRoute === route) return; // 同じ画面の中（行の追加など）では入力を残す
    draftRoute = route;
    if (event) {
      draft = {
        name: event.name,
        date: event.date,
        products: event.products.map((p) => ({ id: p.id, name: p.name, priceText: String(p.price) })),
        ticketsEnabled: L.ticketsEnabled(event),
        ticketText: ticketTextOf(event),
        errors: [],
      };
    } else {
      draft = {
        name: "",
        date: L.todayString(),
        products: [blankRow(), blankRow(), blankRow()],
        ticketsEnabled: false,
        ticketText: DEFAULT_TICKET_TEXT,
        errors: [],
      };
    }
  }

  function renderSetup(event) {
    prepareDraft(event);
    const isNew = !event;
    const others = L.sortEvents(events);
    const rows = draft.products
      .map(
        (p, i) =>
          '<div class="product-row">' +
          '<input class="input" data-field="pname" data-index="' + i + '" value="' + esc(p.name) +
          '" placeholder="商品名" aria-label="' + (i + 1) + '行目の商品名" autocomplete="off" />' +
          '<span class="price-input"><input class="input" data-field="pprice" data-index="' + i + '" value="' + esc(p.priceText) +
          '" placeholder="値段" inputmode="numeric" aria-label="' + (i + 1) + '行目の値段" autocomplete="off" /><span>円</span></span>' +
          '<button type="button" class="btn-icon" data-action="remove-row" data-index="' + i +
          '" aria-label="' + (i + 1) + '行目を消す">×</button>' +
          "</div>",
      )
      .join("");
    const copySelect =
      isNew && others.length
        ? '<label class="field"><span class="field-label">前の出店の商品を使う</span>' +
          '<select class="input" data-action="copy-from"><option value="">使わない</option>' +
          others.map((e) => '<option value="' + esc(e.id) + '">' + esc(formatDate(e.date) + " " + e.name) + "</option>").join("") +
          "</select></label>"
        : "";
    const errors = draft.errors.length
      ? '<ul class="errors" role="alert">' + draft.errors.map((e) => "<li>" + esc(e) + "</li>").join("") + "</ul>"
      : "";
    const back = isNew ? "#/" : "#/event/" + esc(event.id);
    return (
      '<header class="bar"><a class="bar-link" href="' + back + '">戻る</a>' +
      '<h1 class="bar-title">' + (isNew ? "新しい出店" : "出店の設定") + "</h1></header>" +
      '<form class="page setup" id="setup-form" novalidate>' +
      errors +
      '<label class="field"><span class="field-label">出店名</span>' +
      '<input class="input" data-field="name" value="' + esc(draft.name) + '" placeholder="例: 駅前クリスマスマーケット" autocomplete="off" /></label>' +
      '<label class="field"><span class="field-label">日付</span>' +
      '<input class="input" type="date" data-field="date" value="' + esc(draft.date) + '" /></label>' +
      copySelect +
      '<fieldset class="products"><legend class="field-label">商品と値段</legend>' +
      rows +
      '<button type="button" class="btn btn-ghost" data-action="add-row">商品を追加</button>' +
      (isNew ? "" : '<p class="hint">値段を変えても、記録済みの販売は売ったときの値段のままです。</p>') +
      "</fieldset>" +
      renderTicketSetup() +
      '<button type="submit" class="btn btn-primary btn-wide">' + (isNew ? "保存して販売を始める" : "保存する") + "</button>" +
      (isNew ? "" : '<button type="button" class="btn btn-danger" data-action="delete-event">この出店を削除</button>') +
      "</form>"
    );
  }

  function saveSetup() {
    const route = parseRoute();
    const event = route.eventId ? findEvent(route.eventId) : null;
    draft.errors = L.validateSetup(draft);
    if (draft.errors.length) {
      render();
      app.querySelector(".errors").scrollIntoView({ block: "center" });
      return;
    }
    let saved;
    if (event) {
      saved = L.updateEventSetup(event, draft, S.makeId);
      replaceEvent(saved);
    } else {
      saved = L.createEvent(draft, S.makeId);
      commit(events.concat([saved]));
    }
    draft = null;
    location.hash = "#/event/" + saved.id;
  }

  // ---- 販売 ----

  function eventHeader(event, tab) {
    const s = L.summarize(event);
    const d = L.summarizeDeductions(event);
    const base = "#/event/" + esc(event.id);
    return (
      '<header class="bar"><a class="bar-link" href="#/">ホーム</a>' +
      '<h1 class="bar-title">' + esc(event.name) + "</h1>" +
      '<a class="bar-link" href="' + base + '/edit">設定</a></header>' +
      '<div class="running">' +
      '<span class="running-label">売上</span>' +
      '<strong class="running-amount">' + L.formatYen(s.totalAmount) + "</strong>" +
      '<span class="running-detail">' + s.totalQty + "個 / " + s.saleCount + "回</span>" +
      "</div>" +
      // 合計は差し引き前のまま。差し引かれる金額は小さく添えるだけ
      (d.lines.length ? '<p class="running-deduct">差し引き −' + L.formatYen(d.total) + "</p>" : "") +
      '<nav class="tabs" aria-label="画面の切り替え">' +
      '<a href="' + base + '"' + (tab === "sell" ? ' aria-current="page"' : "") + ">販売</a>" +
      waitingTab(event, tab, base) +
      '<a href="' + base + '/summary"' + (tab === "summary" ? ' aria-current="page"' : "") + ">集計と履歴</a>" +
      "</nav>"
    );
  }

  function waitingTab(event, tab, base) {
    const count = L.waitingSales(event).length;
    if (!L.ticketsEnabled(event) && count === 0) return "";
    return (
      '<a href="' + base + '/waiting"' + (tab === "waiting" ? ' aria-current="page"' : "") + ">提供待ち" +
      (count ? '<span class="tab-count" aria-label="' + count + '件">' + count + "</span>" : "") +
      "</a>"
    );
  }

  // 番号の表示（番号がなかった注文は「番号なし」）
  function ticketLabel(ticket) {
    return ticket === null ? "番号なし" : ticket + "番";
  }

  function renderSell(event) {
    const cart = carts[event.id] || {};
    const tags = event.products
      .map((p) => {
        const qty = cart[p.id] || 0;
        return (
          '<li class="tag' + (qty ? " is-picked" : "") + '">' +
          '<button type="button" class="tag-main" data-action="plus" data-id="' + esc(p.id) +
          '" aria-label="' + esc(p.name) + " " + p.price + "円を1つ追加" + (qty ? "（今 " + qty + "個）" : "") + '">' +
          '<span class="tag-name">' + esc(p.name) + "</span>" +
          '<span class="tag-price">' + L.formatYen(p.price) + "</span>" +
          (qty ? '<span class="tag-qty" aria-hidden="true">' + qty + "</span>" : "") +
          "</button>" +
          (qty
            ? '<button type="button" class="tag-minus" data-action="minus" data-id="' + esc(p.id) +
              '" aria-label="' + esc(p.name) + 'を1つ減らす">−</button>'
            : "") +
          "</li>"
        );
      })
      .join("");
    const total = L.linesTotal(L.cartLines(cart, event.products));
    const empty = total.qty === 0;
    return (
      eventHeader(event, "sell") +
      '<div class="page page-sell">' +
      '<ul class="tags">' + tags + "</ul>" +
      "</div>" +
      '<div class="cartbar">' +
      '<div class="cart-sum">' +
      (empty
        ? '<span class="cart-hint">売れた商品をタップ</span>'
        : '<span class="cart-qty">' + total.qty + '点</span><strong class="cart-amount">' + L.formatYen(total.amount) + "</strong>") +
      "</div>" +
      '<button type="button" class="btn btn-quiet" data-action="clear"' + (empty ? " disabled" : "") + ">クリア</button>" +
      '<button type="button" class="btn btn-record" data-action="record"' + (empty ? " disabled" : "") + ">記録する</button>" +
      "</div>"
    );
  }

  function recordSale(event) {
    const cart = carts[event.id] || {};
    const updated = L.addSale(event, cart, S.makeId);
    if (!updated) return;
    const sale = updated.sales[updated.sales.length - 1];
    const total = L.linesTotal(sale.lines);
    replaceEvent(updated);
    carts[event.id] = {};
    render();
    // 番号札を使う出店では、番号を大きく出す（空きがなかったときは、そのことを知らせる）
    const hasTicket = sale.ticket !== undefined;
    const lead = hasTicket ? (sale.ticket === null ? "番号なし" : sale.ticket + "番です") : "";
    const message =
      (hasTicket && sale.ticket === null ? "空いている番号札がないので、番号なしで記録しました " : "記録しました ") +
      total.qty + "点 " + L.formatYen(total.amount);
    showToast(message, {
      label: "取り消す",
      run: () => {
        // 記録を取り消し、カゴに戻す（個数を直してから記録し直せるように）
        const current = findEvent(event.id);
        if (!current) return;
        replaceEvent(L.removeSale(current, sale.id));
        const back = {};
        sale.lines.forEach((l) => (back[l.productId] = l.qty));
        carts[event.id] = back;
        render();
      },
    }, lead);
  }

  // ---- 提供待ち ----

  function renderWaiting(event) {
    const waiting = L.waitingSales(event);
    const next = L.nextTicket(event);
    const items = waiting
      .map((sale) => {
        const selected = sale.id === selectedWaitingId;
        return (
          '<li class="order' + (selected ? " is-selected" : "") + '">' +
          '<button type="button" class="order-main" data-action="select-order" data-id="' + esc(sale.id) +
          '" aria-expanded="' + selected + '">' +
          '<span class="order-ticket' + (sale.ticket === null ? " is-none" : "") + '">' + esc(ticketLabel(sale.ticket)) + "</span>" +
          '<span class="order-lines">' + sale.lines.map((l) => esc(l.name) + " ×" + l.qty).join("<br />") + "</span>" +
          '<span class="order-time">' + formatTime(sale.at) + "</span>" +
          "</button>" +
          (selected
            ? '<button type="button" class="btn btn-serve" data-action="serve" data-id="' + esc(sale.id) + '">提供完了</button>'
            : "") +
          "</li>"
        );
      })
      .join("");
    const nextText = !L.ticketsEnabled(event)
      ? "この出店は番号札を使わない設定です。"
      : next === null
        ? "空いている番号札がありません。"
        : "次の番号札: " + next + "番";
    return (
      eventHeader(event, "waiting") +
      '<div class="page page-waiting">' +
      '<p class="waiting-next">' + esc(nextText) + "</p>" +
      (items
        ? '<p class="hint">注文をタップすると「提供完了」が出ます。</p><ol class="orders">' + items + "</ol>"
        : '<p class="empty">提供待ちの注文はありません。</p>') +
      "</div>"
    );
  }

  // 提供完了にする（その番号はまた使えるようになる）。間違えたとき用に「元に戻す」を出す
  function serveOrder(event, saleId) {
    const sale = event.sales.find((s) => s.id === saleId);
    if (!sale) return;
    replaceEvent(L.serveSale(event, saleId));
    selectedWaitingId = null;
    render();
    showToast(ticketLabel(sale.ticket) + "を提供完了にしました", {
      label: "元に戻す",
      run: () => {
        const current = findEvent(event.id);
        if (!current) return;
        const back = L.unserveSale(current, saleId);
        if (!back) {
          showToast(ticketLabel(sale.ticket) + "はもう次の注文に使われているので、戻せません");
          return;
        }
        replaceEvent(back);
        render();
      },
    });
  }

  // ---- 集計と履歴 ----

  function renderSummary(event) {
    const s = L.summarize(event);
    const rows = s.perProduct
      .map(
        (r) =>
          "<tr><th scope=\"row\">" + esc(r.name) + "</th>" +
          '<td class="num">' + L.formatYen(r.price) + "</td>" +
          '<td class="num">' + r.qty + "</td>" +
          '<td class="num">' + L.formatYen(r.amount) + "</td></tr>",
      )
      .join("");
    const history = event.sales
      .slice()
      .reverse()
      .map((sale) => {
        const t = L.linesTotal(sale.lines);
        return (
          '<li class="sale">' +
          '<span class="sale-time">' + formatTime(sale.at) + "</span>" +
          '<span class="sale-lines">' +
          (sale.ticket !== undefined ? '<span class="sale-ticket screen-only">' + esc(ticketLabel(sale.ticket)) + "</span>" : "") +
          sale.lines.map((l) => esc(l.name) + " ×" + l.qty).join("、") + "</span>" +
          '<span class="sale-amount">' + L.formatYen(t.amount) + "</span>" +
          '<button type="button" class="btn-text" data-action="remove-sale" data-id="' + esc(sale.id) + '">取り消す</button>' +
          "</li>"
        );
      })
      .join("");
    const d = L.summarizeDeductions(event);
    return (
      eventHeader(event, "summary") +
      '<div class="page">' +
      // 印刷・PDF のときだけ出る、書類の見出し（画面では隠す）
      '<div class="print-head">' +
      '<div class="print-title-row">' +
      '<span class="logo"><img src="logo.jpeg" alt="翠咲コーヒー" /></span>' +
      '<div><h2 class="print-title">販売記録</h2>' +
      '<p class="print-event">' + esc(event.name) + "</p>" +
      '<p class="print-meta">出店日 ' + esc(formatDate(event.date)) + "</p>" +
      '<p class="print-meta">作成 <span data-print-time></span></p></div>' +
      "</div>" +
      '<dl class="print-totals">' +
      "<div><dt>売上合計</dt><dd>" + L.formatYen(s.totalAmount) + "</dd></div>" +
      // 書類では差し引きも集計する
      "<div><dt>差し引き合計</dt><dd>−" + L.formatYen(d.total) + "</dd></div>" +
      '<div class="print-net"><dt>差し引き後</dt><dd>' + L.formatYen(d.net) + "</dd></div>" +
      "<div><dt>販売個数</dt><dd>" + s.totalQty + "個</dd></div>" +
      "<div><dt>販売回数</dt><dd>" + s.saleCount + "回</dd></div>" +
      "</dl>" +
      "</div>" +
      '<button type="button" class="btn btn-wide screen-only" data-action="print">PDFで保存・印刷</button>' +
      '<p class="hint screen-only">印刷の画面で、保存先（プリンター）に「PDF に保存」を選ぶと PDF になります。</p>' +
      '<h2 class="section-title">商品ごと</h2>' +
      '<div class="table-wrap"><table class="summary-table">' +
      '<thead><tr><th scope="col">商品</th><th scope="col" class="num">値段</th><th scope="col" class="num">個数</th><th scope="col" class="num">金額</th></tr></thead>' +
      "<tbody>" + rows + "</tbody>" +
      '<tfoot><tr><th scope="row">合計</th><td></td><td class="num">' + s.totalQty + '</td><td class="num">' + L.formatYen(s.totalAmount) + "</td></tr></tfoot>" +
      "</table></div>" +
      renderDeductions(d) +
      '<h2 class="section-title">販売の履歴</h2>' +
      (history ? '<ol class="sales">' + history + "</ol>" : '<p class="empty">まだ販売の記録はありません。「販売」で商品をタップして記録してください。</p>') +
      "</div>"
    );
  }

  // 集計の画面を書類として印刷する（印刷の画面で「PDF に保存」を選ぶと PDF になる）
  // 差し引かれる金額の欄（一覧と追加のフォーム）。d は L.summarizeDeductions の結果
  // 画面では差し引き後の金額は出さない（書類のときだけ出す）
  function renderDeductions(d) {
    const rows = d.lines
      .map(
        (l) =>
          '<tr><th scope="row">' + esc(l.label) + "</th>" +
          '<td class="num">' + (l.kind === "percent" ? "売上の " + l.value + "%" : L.formatYen(l.value)) + "</td>" +
          '<td class="num">−' + L.formatYen(l.amount) + "</td>" +
          '<td class="num screen-only"><button type="button" class="btn-text" data-action="remove-deduction" data-id="' +
          esc(l.id) + '" aria-label="' + esc(l.label) + 'を消す">消す</button></td></tr>',
      )
      .join("");
    const table = rows
      ? '<div class="table-wrap"><table class="summary-table">' +
        '<thead><tr><th scope="col">名前</th><th scope="col" class="num">内容</th><th scope="col" class="num">金額</th><th class="screen-only"></th></tr></thead>' +
        "<tbody>" + rows + "</tbody>" +
        '<tfoot><tr><th scope="row">差し引き合計</th><td></td><td class="num">−' + L.formatYen(d.total) + '</td><td class="screen-only"></td></tr>' +
        '<tr class="print-only-row"><th scope="row">差し引き後</th><td></td><td class="num">' + L.formatYen(d.net) + '</td><td class="screen-only"></td></tr></tfoot>' +
        "</table></div>"
      : '<p class="empty screen-only">出店料や手数料など、売上から差し引かれる金額をここに追加します。</p>';
    const f = deductionDraft;
    const errors = f.errors.length
      ? '<ul class="errors" role="alert">' + f.errors.map((e) => "<li>" + esc(e) + "</li>").join("") + "</ul>"
      : "";
    const form =
      '<form class="deduct-form screen-only" id="deduction-form" novalidate>' +
      errors +
      '<input class="input deduct-label" data-ded-field="label" value="' + esc(f.label) +
      '" placeholder="名前（例: 出店料）" aria-label="差し引きの名前" autocomplete="off" />' +
      '<select class="input" data-ded-field="kind" aria-label="差し引きの種類">' +
      '<option value="yen"' + (f.kind === "yen" ? " selected" : "") + ">金額（円）</option>" +
      '<option value="percent"' + (f.kind === "percent" ? " selected" : "") + ">売上の %</option></select>" +
      '<input class="input deduct-value" data-ded-field="valueText" value="' + esc(f.valueText) + '" placeholder="' +
      (f.kind === "percent" ? "例: 10" : "例: 3000") + '" inputmode="decimal" aria-label="' +
      (f.kind === "percent" ? "割合（%）" : "金額（円）") + '" autocomplete="off" />' +
      '<button type="submit" class="btn">追加</button>' +
      "</form>";
    return (
      '<section class="deduct-section' + (rows ? "" : " is-empty") + '">' +
      '<h2 class="section-title">差し引かれる金額</h2>' +
      table +
      form +
      "</section>"
    );
  }

  function blankDeduction() {
    return { label: "", kind: "yen", valueText: "", errors: [] };
  }

  // 差し引きを追加する（フォームの「追加」）
  function saveDeduction(event) {
    deductionDraft.errors = L.validateDeduction(deductionDraft);
    if (deductionDraft.errors.length === 0) {
      replaceEvent(L.addDeduction(event, deductionDraft, S.makeId));
      deductionDraft = blankDeduction();
    }
    render();
    const focusTarget = app.querySelector(deductionDraft.errors.length ? ".deduct-form .errors" : ".deduct-label");
    if (focusTarget) focusTarget.scrollIntoView({ block: "center" });
  }

  // 作成日時・ファイル名は beforeprint で入れる（ブラウザのメニューや Ctrl+P で印刷したときも入るように）
  function printReport() {
    window.print();
  }

  let titleBeforePrint = null;
  window.addEventListener("beforeprint", () => {
    const route = parseRoute();
    const event = route.eventId ? findEvent(route.eventId) : null;
    if (route.name !== "summary" || !event) return;
    const now = new Date();
    const stamp = formatDate(L.todayString(now)) + " " + formatTime(now.toISOString());
    app.querySelectorAll("[data-print-time]").forEach((el) => (el.textContent = stamp));
    // PDF のファイル名は、ページのタイトルから付けられる
    titleBeforePrint = document.title;
    document.title = L.reportFileName(event);
  });
  window.addEventListener("afterprint", () => {
    if (titleBeforePrint !== null) document.title = titleBeforePrint;
    titleBeforePrint = null;
  });

  // ---- 操作の受け付け（画面全体で1つだけ登録する） ----

  app.addEventListener("click", (e) => {
    const target = e.target.closest("[data-action]");
    if (!target || target.tagName === "SELECT") return;
    const route = parseRoute();
    const event = route.eventId ? findEvent(route.eventId) : null;
    const action = target.dataset.action;

    if (action === "plus" || action === "minus") {
      carts[event.id] = L.changeCart(carts[event.id] || {}, target.dataset.id, action === "plus" ? 1 : -1);
      render();
      // 減らして 0 になったときもキーボードの位置を保つ
      const again = app.querySelector('[data-action="plus"][data-id="' + CSS.escape(target.dataset.id) + '"]');
      if (again && document.activeElement === document.body) again.focus();
    } else if (action === "clear") {
      carts[event.id] = {};
      render();
    } else if (action === "record") {
      recordSale(event);
    } else if (action === "select-order") {
      // もう一度タップしたら閉じる
      selectedWaitingId = selectedWaitingId === target.dataset.id ? null : target.dataset.id;
      render();
      const again = app.querySelector('[data-action="select-order"][data-id="' + CSS.escape(target.dataset.id) + '"]');
      if (again) again.focus();
    } else if (action === "serve") {
      serveOrder(event, target.dataset.id);
    } else if (action === "remove-sale") {
      const sale = event.sales.find((s) => s.id === target.dataset.id);
      const t = L.linesTotal(sale.lines);
      if (confirm(formatTime(sale.at) + " の販売（" + t.qty + "点 " + L.formatYen(t.amount) + "）を取り消しますか？")) {
        replaceEvent(L.removeSale(event, sale.id));
        render();
      }
    } else if (action === "remove-deduction") {
      const item = (event.deductions || []).find((x) => x.id === target.dataset.id);
      if (item && confirm("差し引き「" + item.label + "」を消しますか？")) {
        replaceEvent(L.removeDeduction(event, item.id));
        render();
      }
    } else if (action === "print") {
      printReport();
    } else if (action === "add-row") {
      draft.products.push(blankRow());
      render();
      const inputs = app.querySelectorAll('[data-field="pname"]');
      inputs[inputs.length - 1].focus();
    } else if (action === "remove-row") {
      draft.products.splice(Number(target.dataset.index), 1);
      if (draft.products.length === 0) draft.products.push(blankRow());
      render();
    } else if (action === "delete-event") {
      const s = L.summarize(event);
      if (confirm("「" + event.name + "」を削除しますか？ 販売の記録（" + s.saleCount + "回）も消え、元に戻せません。")) {
        commit(events.filter((x) => x.id !== event.id));
        delete carts[event.id];
        draft = null;
        location.hash = "#/";
      }
    }
  });

  // 設定画面の入力を draft に覚えておく（画面は書き直さない＝入力中の文字が消えない）
  // 差し引きのフォームの入力を覚える（選択肢は input と change のどちらで来ても受け取る）
  function onDeductionInput(e) {
    const dedField = e.target.dataset.dedField;
    if (!dedField) return false;
    deductionDraft[dedField] = e.target.value;
    if (dedField === "kind") {
      // 種類を変えたら、入力欄の例の表示を変える
      const valueInput = app.querySelector(".deduct-value");
      valueInput.placeholder = e.target.value === "percent" ? "例: 10" : "例: 3000";
      valueInput.setAttribute("aria-label", e.target.value === "percent" ? "割合（%）" : "金額（円）");
    }
    return true;
  }
  app.addEventListener("change", onDeductionInput);

  app.addEventListener("input", (e) => {
    if (onDeductionInput(e)) return;
    const field = e.target.dataset.field;
    if (!field || !draft) return;
    if (field === "name") draft.name = e.target.value;
    else if (field === "date") draft.date = e.target.value;
    else if (field === "pname") draft.products[Number(e.target.dataset.index)].name = e.target.value;
    else if (field === "pprice") draft.products[Number(e.target.dataset.index)].priceText = e.target.value;
    else if (field === "ticketText") draft.ticketText = e.target.value;
    else if (field === "tickets") {
      // 使う／使わないを切り替えたら、番号の入力欄を出し入れする
      draft.ticketsEnabled = e.target.value === "on";
      render();
      const checked = app.querySelector('[data-field="tickets"]:checked');
      if (checked) checked.focus();
    }
  });

  // 前の出店の商品をコピーする
  app.addEventListener("change", (e) => {
    if (e.target.dataset.action !== "copy-from" || !draft) return;
    const from = findEvent(e.target.value);
    draft.products = from
      ? from.products.map((p) => ({ name: p.name, priceText: String(p.price) }))
      : [blankRow(), blankRow(), blankRow()];
    // 番号札の設定もコピーする
    draft.ticketsEnabled = from ? L.ticketsEnabled(from) : false;
    draft.ticketText = from ? ticketTextOf(from) : DEFAULT_TICKET_TEXT;
    render();
    app.querySelector('[data-action="copy-from"]').value = e.target.value;
  });

  app.addEventListener("submit", (e) => {
    e.preventDefault();
    if (e.target.id === "deduction-form") {
      const route = parseRoute();
      saveDeduction(findEvent(route.eventId));
    } else {
      saveSetup();
    }
  });

  window.addEventListener("hashchange", () => {
    hideToast();
    selectedWaitingId = null;
    deductionDraft = blankDeduction(); // 別の画面に移ったら、差し引きの入力中の内容は捨てる
    render();
    window.scrollTo(0, 0);
  });

  // ---- 起動 ----
  const loaded = S.loadEvents();
  events = loaded.events;
  showNotice(loaded.error);
  render();

  // Web サーバーに置いたときだけ、ネットなしでも開けるようにする（ファイルを直接開いたときは不要）
  // 準備の状態を変えて、ホームを開いていれば表示を書き直す
  function setOfflineStatus(status) {
    offlineStatus = status;
    if (parseRoute().name === "home") render();
  }

  if (location.protocol.startsWith("http") && "serviceWorker" in navigator) {
    setOfflineStatus("preparing");
    // すでに前の版が動いていたか（初めて開いたときは、更新のお知らせを出さない）
    // 初めて開いた画面も、最初の切り替わり（準備ができて動き出したとき）のあとは「動いていた」にする
    // （開いたままの間に新しい版が出たときも、お知らせを出すため）
    let hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker
      .register("sw.js")
      .then((registration) => {
        // ほかのアプリから戻ってきたときにも、新しい版がないか確かめる
        // （ホーム画面のアプリは閉じずに残っていることが多く、開き直しても確かめないことがあるため）
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") registration.update().catch(() => {}); // ネットがないときは何もしない
        });
      })
      .catch(() => setOfflineStatus("failed"));
    // ready は、ファイルの保存が終わって Service Worker が動き出したときに進む
    navigator.serviceWorker.ready.then(() => setOfflineStatus("ready"));
    // 新しい版の保存が終わって切り替わったら、上にお知らせを出す。
    // 販売の途中で勝手に読み込み直すと入力中のカゴが消えるので、「更新する」を押したときだけ読み込み直す
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController) document.getElementById("update-bar").hidden = false;
      hadController = true;
    });
    document.getElementById("update-button").addEventListener("click", () => location.reload());
  }
})();
