// 計算・データ作成の部分（画面に依存しない）。
// ブラウザでは window.PopupLogic として、Node（テスト）では require() で使えるようにしている。
(function (root) {
  "use strict";

  // 金額を「¥1,200」の形にする
  function formatYen(amount) {
    return "¥" + Math.round(amount).toLocaleString("ja-JP");
  }

  // 入力された値段の文字を整数にする。全角数字・カンマ・¥ も受け付ける。
  // 0 以上の整数にならなければ null を返す。
  function parsePrice(text) {
    const normalized = String(text)
      .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)) // 全角→半角
      .replace(/[,，¥￥円\s]/g, "");
    if (!/^\d+$/.test(normalized)) return null;
    return Number(normalized);
  }

  // 今日の日付を「2026-12-04」の形で返す（端末の時刻で）
  function todayString(now) {
    const d = now || new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  // ---- 番号札 ----
  // event.tickets = { enabled: true, numbers: [1, 2, 3, 5, 6] }（古い記録にはないので、ないときは「使わない」）
  // 番号札を使う出店の販売には sale.ticket（番号。空きがなかったときは null）が入る。
  // 提供が終わると sale.servedAt（時刻）が入る。ticket があって servedAt がない販売が「提供待ち」。

  const TICKET_MAX = 999; // 番号の上限
  const TICKET_COUNT_MAX = 300; // 番号の数の上限（打ち間違いで何万個も作らないように）

  // 「1-3, 5-11」のような文字を、番号の配列 [1,2,3,5,...,11] にする（小さい順・重なりなし）
  // 全角数字、「〜」「~」「ー」などの区切り、「、」「,」「空白」で区切ったものも受け付ける
  // { numbers, error } を返す（error は問題がなければ null）
  function parseTicketNumbers(text) {
    const normalized = String(text || "")
      .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
      .replace(/[〜～~ー－−‐―]/g, "-") // 範囲の記号を「-」にそろえる
      .replace(/\s*-\s*/g, "-") // 「1 - 10」のような、記号の前後の空白を取る
      .replace(/[、，,・\s]+/g, ",") // 区切りを「,」にそろえる
      .replace(/^,+|,+$/g, "");
    if (!normalized) return { numbers: [], error: "番号札の番号を入れてください（例: 1-10）。" };
    const set = new Set();
    for (const part of normalized.split(",")) {
      const m = /^(\d+)(?:-(\d+))?$/.exec(part);
      if (!m) return { numbers: [], error: "番号札の「" + part + "」が読み取れません（例: 1-3, 5-11）。" };
      const from = Number(m[1]);
      const to = m[2] === undefined ? from : Number(m[2]);
      if (from < 1 || to > TICKET_MAX) return { numbers: [], error: "番号札の番号は 1〜" + TICKET_MAX + " で入れてください。" };
      if (from > to) return { numbers: [], error: "番号札の「" + part + "」は、小さい番号から先に書いてください。" };
      if (to - from + 1 > TICKET_COUNT_MAX) return { numbers: [], error: "番号札は " + TICKET_COUNT_MAX + " 個までにしてください。" };
      for (let n = from; n <= to; n++) set.add(n);
    }
    if (set.size > TICKET_COUNT_MAX) return { numbers: [], error: "番号札は " + TICKET_COUNT_MAX + " 個までにしてください。" };
    return { numbers: Array.from(set).sort((a, b) => a - b), error: null };
  }

  // 番号の配列を「1-3, 5-11」の形の文字にする（設定画面に表示するため）
  function formatTicketNumbers(numbers) {
    const parts = [];
    let i = 0;
    while (i < numbers.length) {
      let j = i;
      while (j + 1 < numbers.length && numbers[j + 1] === numbers[j] + 1) j++;
      parts.push(i === j ? String(numbers[i]) : numbers[i] + "-" + numbers[j]);
      i = j + 1;
    }
    return parts.join(", ");
  }

  // この出店で番号札を使うか
  function ticketsEnabled(event) {
    return Boolean(event.tickets && event.tickets.enabled);
  }

  // 提供待ちの販売（記録した順）
  function waitingSales(event) {
    return event.sales.filter((s) => s.ticket !== undefined && !s.servedAt);
  }

  // 次に渡す番号。最後に渡した番号の次から順に（最後まで行ったら最初に戻って）探し、提供待ちの番号は飛ばす。
  // こうすると、提供完了にした番号は一周するまで使われない（同じ番号がすぐ回ってきて紛らわしくならない）。
  // 空きがなければ null
  function nextTicket(event) {
    if (!ticketsEnabled(event)) return null;
    const numbers = event.tickets.numbers;
    if (!Array.isArray(numbers) || numbers.length === 0) return null;
    const used = new Set(waitingSales(event).map((s) => s.ticket));
    // 最後に番号を渡した販売（番号なしの販売は数えない）
    const issued = event.sales.filter((s) => typeof s.ticket === "number");
    const last = issued.length ? issued[issued.length - 1].ticket : null;
    // 探しはじめる位置: 最後の番号より大きい最初の番号（なければ最初の番号）
    const after = last === null ? 0 : numbers.findIndex((n) => n > last);
    const start = after === -1 ? 0 : after;
    for (let i = 0; i < numbers.length; i++) {
      const n = numbers[(start + i) % numbers.length];
      if (!used.has(n)) return n;
    }
    return null;
  }

  // 提供完了にした、新しい出店データを返す
  function serveSale(event, saleId, now) {
    const at = (now || new Date()).toISOString();
    return Object.assign({}, event, {
      sales: event.sales.map((s) => (s.id === saleId ? Object.assign({}, s, { servedAt: at }) : s)),
    });
  }

  // 提供完了を取り消して、提供待ちに戻す。その番号がもう別の注文に使われていたら null（番号が重なるため）
  function unserveSale(event, saleId) {
    const sale = event.sales.find((s) => s.id === saleId);
    if (!sale) return null;
    if (!sale.servedAt) return event; // まだ提供待ちなら、何も変えない
    if (sale.ticket !== null && waitingSales(event).some((s) => s.ticket === sale.ticket)) return null;
    return Object.assign({}, event, {
      sales: event.sales.map((s) => {
        if (s.id !== saleId) return s;
        const copy = Object.assign({}, s);
        delete copy.servedAt;
        return copy;
      }),
    });
  }

  // 設定画面の入力から、番号札の設定を作る。使わないときも、番号は覚えておく（また使うときのため）
  // 使わないときは番号を確かめないので、読めない入力なら、前に覚えていた番号（previous）をそのまま残す
  function buildTickets(setup, previous) {
    const parsed = parseTicketNumbers(setup.ticketText);
    const kept = previous && Array.isArray(previous.numbers) ? previous.numbers : [];
    return { enabled: Boolean(setup.ticketsEnabled), numbers: parsed.error ? kept : parsed.numbers };
  }

  // 出店の設定（名前・日付・商品）を確かめる。問題があればメッセージの配列を返す（空なら OK）。
  // products は [{ name: "クッキー", priceText: "300" }] の形
  // 番号札を使うとき（ticketsEnabled）は、ticketText（例: "1-10"）も確かめる
  function validateSetup(setup) {
    const errors = [];
    if (!setup.name || !setup.name.trim()) errors.push("出店名を入れてください。");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(setup.date || "")) errors.push("日付を入れてください。");
    // 名前も値段も空の行は、無視する（入れかけて消した行）
    const rows = setup.products.filter((p) => p.name.trim() || String(p.priceText).trim());
    if (rows.length === 0) errors.push("商品を1つ以上入れてください。");
    const seen = new Set();
    rows.forEach((p, i) => {
      const label = p.name.trim() || i + 1 + "行目";
      if (!p.name.trim()) errors.push(i + 1 + "行目の商品名を入れてください。");
      if (parsePrice(p.priceText) === null) errors.push(label + " の値段を、0以上の数字で入れてください。");
      if (p.name.trim()) {
        if (seen.has(p.name.trim())) errors.push(p.name.trim() + " が2回入っています。");
        seen.add(p.name.trim());
      }
    });
    if (setup.ticketsEnabled) {
      const parsed = parseTicketNumbers(setup.ticketText);
      if (parsed.error) errors.push(parsed.error);
    }
    return errors;
  }

  // 設定から商品の配列を作る（空の行は除く）。すでに id がある商品はそのまま使う
  function buildProducts(rows, makeId) {
    return rows
      .filter((p) => p.name.trim() || String(p.priceText).trim())
      .map((p) => ({ id: p.id || makeId(), name: p.name.trim(), price: parsePrice(p.priceText) }));
  }

  // 新しい出店のデータを作る
  function createEvent(setup, makeId, now) {
    return {
      id: makeId(),
      name: setup.name.trim(),
      date: setup.date,
      products: buildProducts(setup.products, makeId),
      sales: [],
      deductions: [],
      tickets: buildTickets(setup),
      createdAt: (now || new Date()).toISOString(),
    };
  }

  // 出店の設定を変える（売上の記録は残す。記録には売ったときの名前・値段が入っているので変わらない）
  // 番号札の設定を変えても、提供待ちの注文はそのまま残る
  function updateEventSetup(event, setup, makeId) {
    return Object.assign({}, event, {
      name: setup.name.trim(),
      date: setup.date,
      products: buildProducts(setup.products, makeId),
      tickets: buildTickets(setup, event.tickets),
    });
  }

  // カゴ（{ 商品id: 個数 }）の個数を増減する。0 以下になったら消す。元のカゴは変えない
  function changeCart(cart, productId, delta) {
    const next = Object.assign({}, cart);
    const qty = (next[productId] || 0) + delta;
    if (qty > 0) next[productId] = qty;
    else delete next[productId];
    return next;
  }

  // カゴの中身を、商品の並び順で [{ productId, name, price, qty }] にする
  function cartLines(cart, products) {
    return products
      .filter((p) => cart[p.id] > 0)
      .map((p) => ({ productId: p.id, name: p.name, price: p.price, qty: cart[p.id] }));
  }

  // 行の合計個数・合計金額
  function linesTotal(lines) {
    return lines.reduce(
      (sum, l) => ({ qty: sum.qty + l.qty, amount: sum.amount + l.price * l.qty }),
      { qty: 0, amount: 0 },
    );
  }

  // カゴの中身を「1回の販売」として記録した、新しい出店データを返す。カゴが空なら null
  // 番号札を使う出店では、nextTicket の番号を付ける（空きがなければ null＝番号なし）
  function addSale(event, cart, makeId, now) {
    const lines = cartLines(cart, event.products);
    if (lines.length === 0) return null;
    const sale = { id: makeId(), at: (now || new Date()).toISOString(), lines: lines };
    if (ticketsEnabled(event)) sale.ticket = nextTicket(event);
    return Object.assign({}, event, { sales: event.sales.concat([sale]) });
  }

  // 販売の記録を1つ取り消した、新しい出店データを返す
  function removeSale(event, saleId) {
    return Object.assign({}, event, { sales: event.sales.filter((s) => s.id !== saleId) });
  }

  // 出店の集計。商品ごとの個数・金額と、全体の合計
  // 途中で値段を変えた商品は、売ったときの値段ごとに行を分ける（値段 × 個数 = 金額 が合うように）
  // 設定から消した商品でも、売った記録があれば集計に出す
  function summarize(event) {
    const rows = new Map(); // キーは「商品id@値段」
    const order = []; // 商品の並び順（設定の順 → 消した商品）
    function rowFor(productId, name, price) {
      const key = productId + "@" + price;
      if (!rows.has(key)) rows.set(key, { productId: productId, name: name, price: price, qty: 0, amount: 0 });
      if (!order.includes(productId)) order.push(productId);
      return rows.get(key);
    }
    event.products.forEach((p) => rowFor(p.id, p.name, p.price));
    event.sales.forEach((sale) => {
      sale.lines.forEach((l) => {
        const row = rowFor(l.productId, l.name, l.price);
        row.qty += l.qty;
        row.amount += l.price * l.qty;
      });
    });
    // 商品の順に並べ、同じ商品の中では安い順
    const perProduct = Array.from(rows.values()).sort(
      (a, b) => order.indexOf(a.productId) - order.indexOf(b.productId) || a.price - b.price,
    );
    return {
      perProduct: perProduct,
      totalQty: perProduct.reduce((sum, r) => sum + r.qty, 0),
      totalAmount: perProduct.reduce((sum, r) => sum + r.amount, 0),
      saleCount: event.sales.length,
    };
  }

  // 出店の一覧を、新しい日付が上になるように並べる（同じ日なら作った順の新しいほうが上）
  function sortEvents(events) {
    return events.slice().sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.createdAt < b.createdAt ? 1 : -1;
    });
  }

  // ---- 差し引かれる金額（出店料・手数料など） ----
  // event.deductions = [{ id, label: "出店料", kind: "yen" | "percent", value: 3000 }]
  // 古い記録には deductions がないので、ないときは空として扱う

  // 入力された % の文字を数にする（全角・「%」も受け付ける。小数は1桁まで）。0〜100 でなければ null
  function parsePercent(text) {
    const normalized = String(text)
      .replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
      .replace(/[%％\s]/g, "");
    if (!/^\d+(\.\d)?$/.test(normalized)) return null;
    const value = Number(normalized);
    return value <= 100 ? value : null;
  }

  // 差し引きの入力（{ label, kind, valueText }）を確かめる。問題があればメッセージの配列を返す
  function validateDeduction(input) {
    const errors = [];
    if (!input.label || !input.label.trim()) errors.push("差し引きの名前を入れてください（例: 出店料）。");
    if (input.kind === "percent") {
      if (parsePercent(input.valueText) === null) errors.push("割合は 0〜100 の数字で入れてください（小数は1桁まで）。");
    } else if (parsePrice(input.valueText) === null) {
      errors.push("金額は 0 以上の数字で入れてください。");
    }
    return errors;
  }

  // 差し引きを1つ足した、新しい出店データを返す（入力は validateDeduction で確かめてから渡す）
  function addDeduction(event, input, makeId) {
    const kind = input.kind === "percent" ? "percent" : "yen";
    const value = kind === "percent" ? parsePercent(input.valueText) : parsePrice(input.valueText);
    const deduction = { id: makeId(), label: input.label.trim(), kind: kind, value: value };
    return Object.assign({}, event, { deductions: (event.deductions || []).concat([deduction]) });
  }

  // 差し引きを1つ消した、新しい出店データを返す
  function removeDeduction(event, deductionId) {
    return Object.assign({}, event, {
      deductions: (event.deductions || []).filter((d) => d.id !== deductionId),
    });
  }

  // 差し引きの集計。% のものは売上から計算する（1円未満は切り捨て）
  // { lines: [{ id, label, kind, value, amount }], total, gross（売上）, net（差し引き後） }
  function summarizeDeductions(event) {
    const gross = summarize(event).totalAmount;
    const lines = (event.deductions || []).map((d) => ({
      id: d.id,
      label: d.label,
      kind: d.kind,
      value: d.value,
      // 小数の計算の誤差を避けるため、% を10倍して整数で計算する
      amount: d.kind === "percent" ? Math.floor((gross * Math.round(d.value * 10)) / 1000) : d.value,
    }));
    const total = lines.reduce((sum, l) => sum + l.amount, 0);
    return { lines: lines, total: total, gross: gross, net: gross - total };
  }

  // 書類（PDF）のファイル名の元になる名前。「販売記録_出店名_2026-12-04」
  // ファイル名に使えない文字（\ / : * ? " < > |）は「_」にする
  function reportFileName(event) {
    const safeName = event.name.replace(/[\\/:*?"<>|]/g, "_").trim();
    return "販売記録_" + safeName + "_" + event.date;
  }

  // 保存されていたデータが、正しい形かを確かめる（壊れたデータで画面が止まらないように）
  function isValidEvents(data) {
    return (
      Array.isArray(data) &&
      data.every(
        (e) =>
          e &&
          typeof e.id === "string" &&
          typeof e.name === "string" &&
          Array.isArray(e.products) &&
          Array.isArray(e.sales),
      )
    );
  }

  const api = {
    formatYen,
    parsePrice,
    todayString,
    validateSetup,
    parseTicketNumbers,
    formatTicketNumbers,
    ticketsEnabled,
    waitingSales,
    nextTicket,
    serveSale,
    unserveSale,
    createEvent,
    updateEventSetup,
    changeCart,
    cartLines,
    linesTotal,
    addSale,
    removeSale,
    summarize,
    sortEvents,
    parsePercent,
    validateDeduction,
    addDeduction,
    removeDeduction,
    summarizeDeductions,
    reportFileName,
    isValidEvents,
  };

  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PopupLogic = api;
})(this);
