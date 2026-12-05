// 計算部分のテスト（Node に入っているテスト機能を使う。実行: npm test）
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../js/logic.js");

// テスト用の id 作成（呼ぶたびに id1, id2, ... を返す）
function idMaker() {
  let n = 0;
  return () => "id" + ++n;
}

function sampleEvent() {
  return L.createEvent(
    {
      name: "冬のマルシェ",
      date: "2026-12-04",
      products: [
        { name: "クッキー", priceText: "300" },
        { name: "マフィン", priceText: "450" },
        { name: "", priceText: "" }, // 空の行は無視される
      ],
    },
    idMaker(),
    new Date("2026-12-04T09:00:00Z"),
  );
}

test("formatYen は桁区切りと ¥ を付ける", () => {
  assert.equal(L.formatYen(0), "¥0");
  assert.equal(L.formatYen(1200), "¥1,200");
  assert.equal(L.formatYen(1234567), "¥1,234,567");
});

test("parsePrice は全角・カンマ・円を受け付け、数字でなければ null", () => {
  assert.equal(L.parsePrice("300"), 300);
  assert.equal(L.parsePrice("１，２００円"), 1200);
  assert.equal(L.parsePrice("¥500"), 500);
  assert.equal(L.parsePrice("0"), 0);
  assert.equal(L.parsePrice(""), null);
  assert.equal(L.parsePrice("-100"), null);
  assert.equal(L.parsePrice("12.5"), null);
  assert.equal(L.parsePrice("abc"), null);
});

test("todayString は端末の日付を YYYY-MM-DD にする", () => {
  assert.equal(L.todayString(new Date(2026, 0, 5)), "2026-01-05");
});

test("validateSetup は正しい設定ならエラーなし", () => {
  const errors = L.validateSetup({
    name: "マルシェ",
    date: "2026-12-04",
    products: [{ name: "クッキー", priceText: "300" }, { name: "", priceText: "" }],
  });
  assert.deepEqual(errors, []);
});

test("validateSetup は名前・日付・商品の問題を見つける", () => {
  const errors = L.validateSetup({
    name: " ",
    date: "",
    products: [
      { name: "クッキー", priceText: "三百" },
      { name: "", priceText: "100" },
      { name: "クッキー", priceText: "300" },
    ],
  });
  assert.ok(errors.includes("出店名を入れてください。"));
  assert.ok(errors.includes("日付を入れてください。"));
  assert.ok(errors.some((e) => e.includes("クッキー の値段")));
  assert.ok(errors.includes("2行目の商品名を入れてください。"));
  assert.ok(errors.includes("クッキー が2回入っています。"));
});

test("validateSetup は商品が1つもないとエラー", () => {
  const errors = L.validateSetup({ name: "a", date: "2026-12-04", products: [{ name: "", priceText: "" }] });
  assert.deepEqual(errors, ["商品を1つ以上入れてください。"]);
});

test("createEvent は空の行を除いて商品を作る", () => {
  const event = sampleEvent();
  assert.equal(event.name, "冬のマルシェ");
  assert.deepEqual(
    event.products.map((p) => [p.name, p.price]),
    [
      ["クッキー", 300],
      ["マフィン", 450],
    ],
  );
  assert.deepEqual(event.sales, []);
});

test("changeCart は個数を増減し、0 になったら消す。元のカゴは変えない", () => {
  const empty = {};
  const one = L.changeCart(empty, "a", 1);
  const three = L.changeCart(one, "a", 2);
  assert.deepEqual(empty, {});
  assert.deepEqual(three, { a: 3 });
  assert.deepEqual(L.changeCart(three, "a", -3), {});
  assert.deepEqual(L.changeCart({}, "a", -1), {});
});

test("addSale はカゴを記録し、合計が集計に反映される", () => {
  const event = sampleEvent();
  const [cookie, muffin] = event.products;
  let cart = L.changeCart({}, cookie.id, 3);
  cart = L.changeCart(cart, muffin.id, 1);

  const lines = L.cartLines(cart, event.products);
  assert.deepEqual(L.linesTotal(lines), { qty: 4, amount: 300 * 3 + 450 });

  const ids = idMaker();
  const after = L.addSale(event, cart, () => "sale-" + ids(), new Date("2026-12-04T10:00:00Z"));
  assert.equal(event.sales.length, 0, "元のデータは変えない");
  assert.equal(after.sales.length, 1);

  const second = L.addSale(after, L.changeCart({}, cookie.id, 1), () => "sale-x");
  const s = L.summarize(second);
  assert.equal(s.saleCount, 2);
  assert.equal(s.totalQty, 5);
  assert.equal(s.totalAmount, 300 * 4 + 450);
  assert.deepEqual(
    s.perProduct.map((r) => [r.name, r.qty, r.amount]),
    [
      ["クッキー", 4, 1200],
      ["マフィン", 1, 450],
    ],
  );
});

test("addSale は空のカゴなら null", () => {
  assert.equal(L.addSale(sampleEvent(), {}, idMaker()), null);
});

test("removeSale は指定した販売だけを取り消す", () => {
  const event = sampleEvent();
  const cookie = event.products[0];
  const a = L.addSale(event, { [cookie.id]: 1 }, () => "s1");
  const b = L.addSale(a, { [cookie.id]: 2 }, () => "s2");
  const removed = L.removeSale(b, "s1");
  assert.deepEqual(
    removed.sales.map((s) => s.id),
    ["s2"],
  );
  assert.equal(L.summarize(removed).totalQty, 2);
});

test("設定で値段を変えても、記録済みの販売は売ったときの値段で集計する", () => {
  const event = sampleEvent();
  const cookie = event.products[0];
  const sold = L.addSale(event, { [cookie.id]: 2 }, () => "s1");
  const edited = L.updateEventSetup(
    sold,
    {
      name: "冬のマルシェ",
      date: "2026-12-04",
      products: [{ id: cookie.id, name: "クッキー", priceText: "350" }],
    },
    idMaker(),
  );
  const s = L.summarize(edited);
  assert.equal(s.totalAmount, 600);
  assert.equal(edited.products[0].price, 350);
  assert.equal(edited.sales.length, 1);
  // 集計の表は、売ったときの値段ごとに行を分ける（値段 × 個数 = 金額 が合うように）
  assert.deepEqual(
    s.perProduct.map((r) => [r.name, r.price, r.qty, r.amount]),
    [
      ["クッキー", 300, 2, 600],
      ["クッキー", 350, 0, 0],
    ],
  );
});

test("設定から消した商品も、売った記録があれば集計に残る", () => {
  const event = sampleEvent();
  const muffin = event.products[1];
  const sold = L.addSale(event, { [muffin.id]: 1 }, () => "s1");
  const edited = L.updateEventSetup(
    sold,
    { name: "x", date: "2026-12-04", products: [{ name: "クッキー", priceText: "300" }] },
    idMaker(),
  );
  const names = L.summarize(edited).perProduct.map((r) => r.name);
  assert.ok(names.includes("マフィン"));
  assert.equal(L.summarize(edited).totalAmount, 450);
});

test("sortEvents は新しい日付が上", () => {
  const events = [
    { id: "a", date: "2026-11-01", createdAt: "1" },
    { id: "b", date: "2026-12-04", createdAt: "1" },
    { id: "c", date: "2026-12-04", createdAt: "2" },
  ];
  assert.deepEqual(
    L.sortEvents(events).map((e) => e.id),
    ["c", "b", "a"],
  );
});

test("parsePercent は 0〜100 の数（小数1桁まで）を受け付ける", () => {
  assert.equal(L.parsePercent("10"), 10);
  assert.equal(L.parsePercent("１０％"), 10);
  assert.equal(L.parsePercent("7.5%"), 7.5);
  assert.equal(L.parsePercent("100"), 100);
  assert.equal(L.parsePercent("101"), null);
  assert.equal(L.parsePercent("7.55"), null);
  assert.equal(L.parsePercent("-5"), null);
  assert.equal(L.parsePercent(""), null);
});

test("validateDeduction は名前と値を確かめる", () => {
  assert.deepEqual(L.validateDeduction({ label: "出店料", kind: "yen", valueText: "3000" }), []);
  assert.deepEqual(L.validateDeduction({ label: "手数料", kind: "percent", valueText: "10" }), []);
  const errors = L.validateDeduction({ label: " ", kind: "percent", valueText: "150" });
  assert.equal(errors.length, 2);
  assert.equal(L.validateDeduction({ label: "a", kind: "yen", valueText: "abc" }).length, 1);
});

test("差し引きは金額と売上の % を合計し、% は1円未満を切り捨てる", () => {
  let event = sampleEvent();
  const [cookie, muffin] = event.products;
  // 売上 300×3 + 450×1 = 1,350円
  event = L.addSale(event, { [cookie.id]: 3, [muffin.id]: 1 }, () => "s1");
  const ids = idMaker();
  event = L.addDeduction(event, { label: "出店料", kind: "yen", valueText: "1,000" }, ids);
  event = L.addDeduction(event, { label: "手数料", kind: "percent", valueText: "7.5" }, ids);

  const d = L.summarizeDeductions(event);
  assert.equal(d.gross, 1350);
  // 1,350 × 7.5% = 101.25 → 101円
  assert.deepEqual(
    d.lines.map((l) => [l.label, l.amount]),
    [
      ["出店料", 1000],
      ["手数料", 101],
    ],
  );
  assert.equal(d.total, 1101);
  assert.equal(d.net, 249);
  // 差し引きは売上の集計（画面の合計）には入らない
  assert.equal(L.summarize(event).totalAmount, 1350);
});

test("% の差し引きは小数の誤差で1円ずれない", () => {
  let event = sampleEvent();
  // 売上 300 × 7 = 2,100円。2,100 × 1.1% = 23.1 → 23円（そのまま掛けると 23.100000000000001 になる）
  event = L.addSale(event, { [event.products[0].id]: 7 }, () => "s1");
  event = L.addDeduction(event, { label: "手数料", kind: "percent", valueText: "1.1" }, idMaker());
  assert.equal(L.summarizeDeductions(event).total, 23);
});

test("removeDeduction は指定した差し引きだけ消す。差し引きのない古い記録も扱える", () => {
  const old = Object.assign({}, sampleEvent());
  delete old.deductions; // 差し引きの機能を足す前の記録
  assert.deepEqual(L.summarizeDeductions(old), { lines: [], total: 0, gross: 0, net: 0 });
  const ids = idMaker();
  let event = L.addDeduction(old, { label: "出店料", kind: "yen", valueText: "500" }, ids);
  event = L.addDeduction(event, { label: "駐車場", kind: "yen", valueText: "300" }, ids);
  const removed = L.removeDeduction(event, event.deductions[0].id);
  assert.deepEqual(
    removed.deductions.map((d) => d.label),
    ["駐車場"],
  );
});

test("reportFileName は出店名と日付から、ファイル名に使える名前を作る", () => {
  assert.equal(L.reportFileName({ name: "冬のマルシェ", date: "2026-12-04" }), "販売記録_冬のマルシェ_2026-12-04");
  assert.equal(L.reportFileName({ name: 'A/B:C*"D"', date: "2026-12-04" }), "販売記録_A_B_C__D__2026-12-04");
});

test("isValidEvents は壊れたデータを見分ける", () => {
  assert.equal(L.isValidEvents([sampleEvent()]), true);
  assert.equal(L.isValidEvents([]), true);
  assert.equal(L.isValidEvents({}), false);
  assert.equal(L.isValidEvents([{ id: "a" }]), false);
  assert.equal(L.isValidEvents(null), false);
});

// ---- 番号札 ----

// 番号札を使う出店（番号は ticketText で指定）
function ticketEvent(ticketText) {
  return L.createEvent(
    {
      name: "番号札のテスト",
      date: "2026-12-06",
      products: [{ name: "ラテ", priceText: "500" }],
      ticketsEnabled: true,
      ticketText: ticketText,
    },
    idMaker(),
    new Date("2026-12-06T09:00:00Z"),
  );
}

// 1点の販売を記録して、新しい出店データを返す
function sellOne(event, ids) {
  return L.addSale(event, { [event.products[0].id]: 1 }, ids, new Date("2026-12-06T10:00:00Z"));
}

function lastTicket(event) {
  return event.sales[event.sales.length - 1].ticket;
}

test("parseTicketNumbers は範囲と区切りを読み取り、小さい順にする", () => {
  assert.deepEqual(L.parseTicketNumbers("1-10").numbers, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(L.parseTicketNumbers("1-3,5-11").numbers, [1, 2, 3, 5, 6, 7, 8, 9, 10, 11]);
  assert.deepEqual(L.parseTicketNumbers("１〜３、 ７ 5").numbers, [1, 2, 3, 5, 7]);
  assert.deepEqual(L.parseTicketNumbers("3~4, 1-3").numbers, [1, 2, 3, 4]); // 重なりは1つにする
  assert.equal(L.parseTicketNumbers("1-10").error, null);
});

test("parseTicketNumbers は読めない入力をエラーにする", () => {
  assert.notEqual(L.parseTicketNumbers("").error, null);
  assert.notEqual(L.parseTicketNumbers("a-3").error, null);
  assert.notEqual(L.parseTicketNumbers("5-2").error, null); // 大きい番号が先
  assert.notEqual(L.parseTicketNumbers("0-3").error, null); // 0 は使えない
  assert.notEqual(L.parseTicketNumbers("1-5000").error, null); // 多すぎる・大きすぎる
  assert.notEqual(L.parseTicketNumbers("1--3").error, null);
});

test("formatTicketNumbers は連続した番号をまとめる", () => {
  assert.equal(L.formatTicketNumbers([1, 2, 3, 5, 6, 7, 9]), "1-3, 5-7, 9");
  assert.equal(L.formatTicketNumbers([4]), "4");
  assert.equal(L.formatTicketNumbers([]), "");
});

test("validateSetup は番号札を使うときだけ番号を確かめる", () => {
  const base = { name: "マルシェ", date: "2026-12-06", products: [{ name: "ラテ", priceText: "500" }] };
  assert.deepEqual(L.validateSetup(Object.assign({}, base, { ticketsEnabled: false, ticketText: "abc" })), []);
  assert.equal(L.validateSetup(Object.assign({}, base, { ticketsEnabled: true, ticketText: "abc" })).length, 1);
  assert.deepEqual(L.validateSetup(Object.assign({}, base, { ticketsEnabled: true, ticketText: "1-10" })), []);
});

test("番号札を使わない出店の販売には番号が付かない", () => {
  const event = sellOne(sampleEvent(), idMaker());
  assert.equal(L.ticketsEnabled(event), false);
  assert.equal("ticket" in event.sales[0], false);
  assert.deepEqual(L.waitingSales(event), []);
  // 古い記録（tickets がない）も「使わない」として扱う
  const old = Object.assign({}, sampleEvent());
  delete old.tickets;
  assert.equal(L.ticketsEnabled(old), false);
  assert.equal(L.nextTicket(old), null);
});

test("記録すると、番号が順に付く", () => {
  const ids = idMaker();
  let event = ticketEvent("1-3, 5");
  event = sellOne(event, ids);
  event = sellOne(event, ids);
  event = sellOne(event, ids);
  event = sellOne(event, ids);
  assert.deepEqual(event.sales.map((s) => s.ticket), [1, 2, 3, 5]);
  assert.equal(L.waitingSales(event).length, 4);
});

test("提供完了にした番号は、一周するまで使わない", () => {
  const ids = idMaker();
  let event = ticketEvent("1-3");
  event = sellOne(event, ids); // 1
  event = L.serveSale(event, event.sales[0].id, new Date("2026-12-06T10:05:00Z")); // 1 を提供
  assert.equal(event.sales[0].servedAt, "2026-12-06T10:05:00.000Z");
  assert.deepEqual(L.waitingSales(event), []);
  // 1 は空いたが、続きの 2 → 3 を先に使い、そのあと最初に戻って 1
  event = sellOne(event, ids);
  assert.equal(lastTicket(event), 2);
  event = sellOne(event, ids);
  assert.equal(lastTicket(event), 3);
  event = sellOne(event, ids);
  assert.equal(lastTicket(event), 1);
});

test("一周したとき、提供待ちの番号は飛ばす", () => {
  const ids = idMaker();
  let event = ticketEvent("1-3");
  event = sellOne(event, ids); // 1
  event = sellOne(event, ids); // 2
  event = sellOne(event, ids); // 3
  event = L.serveSale(event, event.sales[1].id); // 2 だけ提供
  assert.deepEqual(L.waitingSales(event).map((s) => s.ticket), [1, 3]);
  assert.equal(L.nextTicket(event), 2);
});

test("飛び飛びの番号でも、続きから順に付く", () => {
  const ids = idMaker();
  let event = ticketEvent("1-2, 5");
  event = sellOne(event, ids); // 1
  event = sellOne(event, ids); // 2
  event = L.serveSale(event, event.sales[0].id); // 1 を提供
  event = sellOne(event, ids);
  assert.equal(lastTicket(event), 5);
  event = sellOne(event, ids);
  assert.equal(lastTicket(event), 1);
});

test("設定で番号を変えて、最後の番号が入っていなくても続きから付く", () => {
  const ids = idMaker();
  let event = ticketEvent("1-10");
  event = sellOne(event, ids); // 1
  event = sellOne(event, ids); // 2
  event = sellOne(event, ids); // 3
  event = L.serveSale(event, event.sales[0].id);
  event = L.serveSale(event, event.sales[1].id);
  event = L.serveSale(event, event.sales[2].id);
  event = Object.assign({}, event, { tickets: { enabled: true, numbers: [1, 2, 5, 6] } });
  assert.equal(L.nextTicket(event), 5); // 3 より大きい最初の番号
});

test("最後に記録した販売を取り消すと、その番号がまた次に付く", () => {
  const ids = idMaker();
  let event = ticketEvent("1-3");
  event = sellOne(event, ids); // 1
  event = sellOne(event, ids); // 2
  event = L.removeSale(event, event.sales[1].id);
  assert.equal(L.nextTicket(event), 2);
});

test("販売を取り消した番号は、提供待ちではなくなる", () => {
  const ids = idMaker();
  let event = ticketEvent("1-2");
  event = sellOne(event, ids); // 1
  event = sellOne(event, ids); // 2
  assert.equal(L.nextTicket(event), null);
  event = L.removeSale(event, event.sales[0].id); // 1 を取り消し
  assert.equal(L.nextTicket(event), 1); // 2 の次は一周して 1
});

test("番号が全部使われているときは、番号なし（null）で記録する", () => {
  const ids = idMaker();
  let event = ticketEvent("1-2");
  event = sellOne(event, ids);
  event = sellOne(event, ids);
  assert.equal(L.nextTicket(event), null);
  event = sellOne(event, ids);
  assert.equal(lastTicket(event), null);
  // 番号なしの注文も提供待ちに並ぶ
  assert.equal(L.waitingSales(event).length, 3);
});

test("unserveSale は提供待ちに戻す。番号がもう使われていたら null", () => {
  const ids = idMaker();
  let event = ticketEvent("1-2");
  event = sellOne(event, ids); // 1
  const first = event.sales[0].id;
  event = L.serveSale(event, first);
  const back = L.unserveSale(event, first);
  assert.equal(back.sales[0].servedAt, undefined);
  assert.equal(L.waitingSales(back).length, 1);
  // 一周して 1 番が次の注文に使われたあとは、戻せない
  event = sellOne(event, ids); // 2
  event = sellOne(event, ids); // 1
  assert.equal(lastTicket(event), 1);
  assert.equal(L.unserveSale(event, first), null);
});

test("設定を変えて番号札をやめても、番号は覚えておき、提供待ちは残る", () => {
  const ids = idMaker();
  let event = ticketEvent("1-3");
  event = sellOne(event, ids);
  event = L.updateEventSetup(
    event,
    { name: "番号札のテスト", date: "2026-12-06", products: [{ id: event.products[0].id, name: "ラテ", priceText: "500" }], ticketsEnabled: false, ticketText: "1-3" },
    ids,
  );
  assert.deepEqual(event.tickets, { enabled: false, numbers: [1, 2, 3] });
  assert.equal(L.waitingSales(event).length, 1);
  event = sellOne(event, ids);
  assert.equal("ticket" in event.sales[1], false);
});

test("parseTicketNumbers は範囲の記号の前後の空白を受け付ける", () => {
  assert.deepEqual(L.parseTicketNumbers("1 - 3, 5 〜 7").numbers, [1, 2, 3, 5, 6, 7]);
});

test("番号札を使わないとき、番号の入力が読めなければ前の番号を残す", () => {
  const ids = idMaker();
  const event = ticketEvent("1-3, 5");
  const updated = L.updateEventSetup(
    event,
    { name: "番号札のテスト", date: "2026-12-06", products: [{ id: event.products[0].id, name: "ラテ", priceText: "500" }], ticketsEnabled: false, ticketText: "abc" },
    ids,
  );
  assert.deepEqual(updated.tickets, { enabled: false, numbers: [1, 2, 3, 5] });
});

test("最後の販売が番号なしでも、その前の番号の続きから付く", () => {
  const ids = idMaker();
  let event = ticketEvent("1-3");
  event = sellOne(event, ids); // 1
  event = sellOne(event, ids); // 2
  event = sellOne(event, ids); // 3
  event = sellOne(event, ids); // 番号なし
  event = L.serveSale(event, event.sales[0].id); // 1 を提供
  event = L.serveSale(event, event.sales[2].id); // 3 を提供
  assert.equal(L.nextTicket(event), 1); // 最後の番号 3 の次は、一周して 1
});

test("番号が1つだけ・空のとき", () => {
  const ids = idMaker();
  let event = ticketEvent("7");
  event = sellOne(event, ids);
  assert.equal(lastTicket(event), 7);
  assert.equal(L.nextTicket(event), null); // 提供待ち
  event = L.serveSale(event, event.sales[0].id);
  assert.equal(L.nextTicket(event), 7);
  const empty = Object.assign({}, event, { tickets: { enabled: true, numbers: [] } });
  assert.equal(L.nextTicket(empty), null);
});

test("途中で番号札を使い始めても、最初の番号から付く", () => {
  const ids = idMaker();
  let event = sellOne(sampleEvent(), ids); // 番号札なしの販売
  event = Object.assign({}, event, { tickets: { enabled: true, numbers: [1, 2, 3] } });
  assert.equal(L.nextTicket(event), 1);
});

test("最後以外の販売を取り消しても、次の番号は変わらない", () => {
  const ids = idMaker();
  let event = ticketEvent("1-3");
  event = sellOne(event, ids); // 1
  event = sellOne(event, ids); // 2
  event = L.removeSale(event, event.sales[0].id); // 1 を取り消し
  assert.equal(L.nextTicket(event), 3);
});

test("unserveSale は、まだ提供待ちの注文には何もしない", () => {
  const ids = idMaker();
  const event = sellOne(ticketEvent("1-3"), ids);
  assert.equal(L.unserveSale(event, event.sales[0].id), event);
});
