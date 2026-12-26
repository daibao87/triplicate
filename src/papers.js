/* 三聯單據的內容：報價單（白）與勞務報酬單（黃）。 */
const Papers = (() => {
  const { h } = Dom;
  const { money } = Tax;
  const blank = (text, width = "") => (text ? h("span", text) : h(`span.blank${width && `.${width}`}`));
  const roc = (date) => {
    const [year, month, day] = date.split("-").map(Number);
    return `民國 ${year - 1911} 年 ${month} 月 ${day} 日`;
  };

  const pair = (label, ...content) => h("div.pair", h("dt", label), h("dd", ...content));

  function sheet(color, title, number, ...content) {
    return h(
      `article.sheet.${color}`,
      h("header", h("h2", title), number && h("p.serial", "No. ", h("b", number))),
      ...content,
    );
  }

  function quote(item, profile) {
    const amounts = Cases.stageAmounts(item);
    const terms = [
      item.workDays > 0 && `自收到訂金與完整素材起 ${item.workDays} 個工作天交付；素材延遲時，交期順延。`,
      `含 ${item.revisions} 次修改。${item.revisionFee ? `超過後每次 NT$${money(item.revisionFee)}。` : "超過後另行報價。"}`,
      item.excludes.trim() && `不包含：${item.excludes.trim()}。需要時另行報價。`,
      item.client.kind === "company" && "本報價為個人接案的給付總額，依法應代扣的所得稅與補充保費已包含在內。",
      ...item.notes.split("\n").map((line) => line.trim()).filter(Boolean),
    ].filter(Boolean);

    return sheet(
      "white", "報價單", item.number,
      h("div.parties",
        h("dl", pair("客戶", blank(item.client.name)), item.client.taxId && pair("統編", item.client.taxId),
          item.client.contact && pair("聯絡人", item.client.contact)),
        h("dl", pair("報價人", blank(profile.name), profile.service && `（${profile.service}）`),
          profile.phone && pair("電話", profile.phone), profile.email && pair("電子郵件", profile.email))),
      h("p.subject", h("b", item.title || "（未填案件名稱）")),
      h("p.dates", `報價日 ${item.issued}，有效至 ${Cases.addDays(item.issued, item.validDays)}`),
      h("table.lines",
        h("thead", h("tr", h("th", "項目"), h("th.num", "數量"), h("th.num", "單價"), h("th.num", "金額"))),
        h("tbody", item.items.map((line) =>
          h("tr", h("td", line.name || "（未填項目）"), h("td.num", `${line.quantity} ${line.unit}`),
            h("td.num", money(line.price)), h("td.num", money(Cases.lineTotal(line)))))),
        h("tfoot",
          item.discount > 0 && h("tr", h("td", { colspan: 3 }, "折扣"), h("td.num", `-${money(item.discount)}`)),
          h("tr.sum", h("td", { colspan: 3 }, "總計（新台幣）"), h("td.num", money(Cases.total(item)))))),
      h("h3", "付款方式"),
      h("ul.stages", item.stages.map((stage, index) =>
        h("li", h("span", `${stage.name || `第 ${index + 1} 期`} ${stage.percent}%`), h("b", money(amounts[index])),
          stage.due && h("span", `${stage.due} 前`)))),
      h("h3", "合作條件"),
      h("ol.terms", terms.map((term) => h("li", term))),
      h("div.sign", h("p", "客戶確認簽章", h("span.blank.wide")), h("p", "日期", h("span.blank"))),
    ); // prettier-ignore
  }

  function slip(item, profile, payment, secret) {
    const date = payment.paid || payment.due || Cases.toDate();
    return sheet(
      "yellow", "勞務報酬單", `${item.number}-${payment.index + 1}`,
      h("p.dates", `給付日期 ${roc(date)}`),
      h("h3", "付款單位"),
      h("dl", pair("名稱", blank(item.client.name, "wide")), pair("統一編號", blank(item.client.taxId)),
        pair("地址", blank(item.client.address, "wide"))),
      h("h3", "所得人"),
      h("dl", pair("姓名", blank(profile.name)), pair(profile.resident ? "身分證字號" : "居留證或護照號碼", blank(secret.idNumber.trim())),
        pair("戶籍地址", blank(profile.address, "wide")), pair("電話", blank(profile.phone)),
        pair("匯款帳號", blank(secret.bank.trim(), "wide"))),
      h("h3", "勞務內容"),
      h("p", `${item.title || "（未填案件名稱）"}，${payment.name}`),
      h("p.types", Rules.TYPE_ORDER.map((code) =>
        h("span", { class: code === item.type ? "picked" : "" }, code === item.type ? "☑ " : "☐ ", `${code} ${Rules.TYPES[code].name}`))),
      h("table.lines", h("tbody",
        h("tr", h("td", "給付總額"), h("td.num", money(payment.amount))),
        h("tr", h("td", "代扣所得稅", h("small", payment.taxNote)), h("td.num", money(payment.tax))),
        h("tr", h("td", "代扣補充保費", h("small", payment.nhiNote)), h("td.num", money(payment.nhi)))),
        h("tfoot", h("tr.sum", h("td", "實付金額"), h("td.num", money(payment.net))))),
      h("div.sign", h("p", "所得人簽章", h("span.blank.wide")), h("p", "日期", h("span.blank"))),
    ); // prettier-ignore
  }

  return { quote, slip, sheet };
})();
