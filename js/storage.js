// 出店データの保存と読み込み（ブラウザの localStorage を使う。ネットなしで動く）
// localStorage は、ブラウザごと・端末ごとに別々。ブラウザの「閲覧データの削除」をすると消える。
(function (root) {
  "use strict";

  const KEY = "popup_sales.events.v1";

  // 保存されている出店の一覧を読む。{ events, error } を返す（error は問題がなければ null）
  function loadEvents() {
    let text;
    try {
      text = root.localStorage.getItem(KEY);
    } catch (e) {
      return { events: [], error: "このブラウザでは記録を保存できません（" + e.message + "）。" };
    }
    if (!text) return { events: [], error: null };
    try {
      const data = JSON.parse(text);
      if (!root.PopupLogic.isValidEvents(data)) throw new Error("形が正しくありません");
      return { events: data, error: null };
    } catch (e) {
      // 壊れたデータは消さずに別の名前で残しておく（あとで取り出せるように）
      root.localStorage.setItem(KEY + ".broken." + Date.now(), text);
      return { events: [], error: "保存された記録を読み込めませんでした（" + e.message + "）。元のデータは残してあります。" };
    }
  }

  // 出店の一覧を保存する。失敗したらメッセージを返す（成功なら null）
  function saveEvents(events) {
    try {
      root.localStorage.setItem(KEY, JSON.stringify(events));
      return null;
    } catch (e) {
      return "記録を保存できませんでした（" + e.message + "）。";
    }
  }

  // 重ならない id を作る
  function makeId() {
    if (root.crypto && typeof root.crypto.randomUUID === "function") return root.crypto.randomUUID();
    return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  root.PopupStorage = { loadEvents, saveEvents, makeId };
})(this);
