/* 畫面與操作。網址的 # 後面決定顯示哪一頁，例如 #/case/abc/pay。 */
(() => {
  const { h, replace, field } = Dom;
  const { money } = Tax;
  const KEY = "triplicate-v1";
  const main = document.getElementById("main");
  const notice = document.getElementById("notice");

  let state = { profile: Cases.normalizeProfile(), cases: [] };
  // 身分證字號與帳號只放在記憶體，重新整理就消失，不會存檔也不會進備份
  const secret = { idNumber: "", bank: "" };
  const net = { mode: "net", amount: 35000, type: "9A", date: Cases.toDate() };
  const pricing = { income: 40000, expenses: 8000, days: 15, hours: 5, estimate: 30, buffer: 20 };
  let ledgerYear = "";
  let slipStage = 0;

  // ---- 儲存 ----

  let canSave = true;
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) state = Cases.importBackup(saved);
  } catch (error) {
    canSave = false; // 讀取失敗時不覆寫原本的內容，避免把還救得回來的資料蓋掉
    say(`無法讀取這個瀏覽器裡的資料，本次變更不會儲存。${error.message}`, true);
  }

  function save() {
    if (!canSave) return;
    try {
      localStorage.setItem(KEY, Cases.exportBackup(state));
    } catch {
      say("瀏覽器無法儲存資料，可能是無痕模式或空間不足。請到「設定」下載備份。", true);
    }
  }
  // 另一個分頁改了資料時跟著更新，避免互相覆蓋
  window.addEventListener("storage", (event) => {
    if (event.key !== KEY) return;
    try {
      state = event.newValue ? Cases.importBackup(event.newValue) : { profile: Cases.normalizeProfile(), cases: [] };
      render();
    } catch {
      /* 格式不正確就保留目前畫面 */
    }
  });

  let timer;
  function say(message, stay = false) {
    clearTimeout(timer);
    notice.textContent = message;
    notice.classList.toggle("warn", stay);
    notice.hidden = false;
    if (!stay) timer = setTimeout(() => (notice.hidden = true), 4000);
  }

  function download(name, content, type) {
    const link = h("a", { href: URL.createObjectURL(new Blob([content], { type })), download: name });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  async function copy(content) {
    try {
      await navigator.clipboard.writeText(content);
      say("已複製訊息。");
    } catch {
      say("瀏覽器不允許自動複製，請自行選取文字。");
    }
  }

  const go = (path) => (location.hash = path);
  const chip = (item) => h(`span.chip.${item.status}`, Cases.STATUS[item.status]);

  // ---- 案件清單 ----

  function createCase(changes = {}) {
    const today = Cases.toDate();
    const item = Cases.normalize({ number: Cases.nextNumber(state.cases, today), ...changes }, today);
    state.cases.unshift(item);
    save();
    go(`#/case/${item.id}/quote`);
  }

  function homePage() {
    if (!state.cases.length) {
      return h("section.welcome",
        h("div",
          h("h1", "一個案子，三張單據"),
          h("p", "填一次案件資料，就有報價單、收款進度和勞務報酬單。扣繳金額會自動算好。"),
          h("p", "資料只存在這個瀏覽器，不會上傳到任何地方。"),
          h("p.actions", h("button.main", { onclick: () => createCase() }, "開第一張報價單"),
            h("button", { onclick: () => { state = Sample.build(Cases.toDate()); save(); render(); } }, "先看範例"))),
        h("div.stack", { "aria-hidden": "true" },
          h("div.leaf.yellow", h("b", "勞務報酬單")), h("div.leaf.pink", h("b", "收款進度")), h("div.leaf.white", h("b", "報價單")))); // prettier-ignore
    }
    const today = Cases.toDate();
    const sum = Cases.overview(state.cases, state.profile, today);
    return [
      h("div.head", h("h1", "案件"), h("button.main", { onclick: () => createCase() }, "新增案件")),
      h("p.totals",
        h("span", `${today.slice(0, 4)} 年已收 `, h("b", money(sum.received))), h("span", "待收 ", h("b", money(sum.pending))),
        sum.lateCount > 0 && h("span.late", `逾期 ${sum.lateCount} 筆 `, h("b", money(sum.late)))),
      h("ul.cases", state.cases.map((item) => {
        const payments = Cases.payments(item, state.profile, today);
        const late = payments.find((payment) => payment.late);
        const next = payments.find((payment) => !payment.paid);
        const paid = payments.filter((payment) => payment.paid).length;
        let progress = `報價有效至 ${Cases.addDays(item.issued, item.validDays)}`;
        if (item.status === "won") progress = next ? `已收 ${paid} / ${payments.length} 期${next.due ? `，下一期 ${next.due}` : ""}` : "全部收齊";
        if (item.status === "lost") progress = "";
        return h("li", h("a", { href: `#/case/${item.id}/${item.status === "won" ? "pay" : "quote"}` },
          h("span.name", h("b", item.title || "（未填案件名稱）"), h("small", item.client.name || "（未填客戶）")),
          chip(item), h("span.progress", late ? h("span.late", `${late.name}逾期 ${late.late} 天`) : progress),
          h("span.amount", money(Cases.total(item)))));
      })),
    ]; // prettier-ignore
  }

  // ---- 單一案件：三聯 ----

  const LEAVES = { quote: ["報價單", "white"], pay: ["收款", "pink"], slip: ["勞報單", "yellow"] };

  function casePage(id, leaf) {
    const item = state.cases.find((entry) => entry.id === id);
    if (!item) return [h("h1", "找不到這個案件"), h("p", h("a", { href: "#/" }, "回到案件清單"))];
    if (!LEAVES[leaf]) leaf = "quote";
    const pages = { quote: quoteLeaf, pay: payLeaf, slip: slipLeaf };
    return [
      h("div.head.case-head", h("h1", item.title || "未命名案件"),
        h("label.inline", "狀態", h("select", { onchange: (event) => { item.status = event.target.value; save(); render(); } },
          Object.entries(Cases.STATUS).map(([value, name]) => h("option", { value, selected: value === item.status }, name))))),
      h("nav.leaves", { "aria-label": "三聯單據" }, Object.entries(LEAVES).map(([key, [name, color]]) =>
        h(`a.${color}`, { href: `#/case/${id}/${key}`, "aria-current": key === leaf ? "page" : null }, name))),
      h(`div.pad.${LEAVES[leaf][1]}`, pages[leaf](item)),
    ]; // prettier-ignore
  }

  function quoteLeaf(item) {
    const preview = h("div.preview");
    const refresh = () => {
      replace(preview, Papers.quote(item, state.profile));
      document.querySelector(".case-head h1").textContent = item.title || "未命名案件";
      warning.textContent = Cases.percentSum(item) === 100 ? "" : `目前合計 ${Cases.percentSum(item)}%，需要等於 100%。`;
    };
    const changed = () => (save(), refresh());
    const warning = h("p.late", { role: "status" });
    const lines = h("div.rows");
    const stages = h("div.rows");

    const drawLines = () => replace(lines, item.items.map((line, index) =>
      h("div.row.line",
        field("項目", line, "name", changed, { maxlength: 200, placeholder: "例如：首頁設計" }),
        field("數量", line, "quantity", changed, { type: "number", step: 0.5, high: 9999 }),
        field("單位", line, "unit", changed, { maxlength: 10 }),
        field("單價", line, "price", changed, { type: "number" }),
        h("button.remove", { "aria-label": `刪除第 ${index + 1} 個項目`, disabled: item.items.length === 1,
          onclick: () => { item.items.splice(index, 1); drawLines(); changed(); } }, "刪除")))); // prettier-ignore
    const drawStages = () => replace(stages, item.stages.map((stage, index) =>
      h("div.row.stage",
        field("期別", stage, "name", changed, { maxlength: 30 }),
        field("比例 %", stage, "percent", changed, { type: "number", step: 0.01, high: 100 }),
        field("付款期限", stage, "due", changed, { type: "date" }),
        h("button.remove", { "aria-label": `刪除第 ${index + 1} 期`, disabled: item.stages.length === 1 || Boolean(stage.paid),
          onclick: () => { item.stages.splice(index, 1); drawStages(); changed(); } }, "刪除")))); // prettier-ignore
    drawLines();
    drawStages();

    const form = h("form.editor", { onsubmit: (event) => event.preventDefault() },
      h("fieldset", h("legend", "案件與客戶"), h("div.two",
        field("案件名稱", item, "title", changed, { maxlength: 100, placeholder: "例如：民宿官網設計" }),
        field("單號", item, "number", changed, { maxlength: 30 }),
        field("客戶名稱", item.client, "name", changed, { maxlength: 100 }),
        field("客戶身分", item.client, "kind", changed, { choices: { company: "公司、學校或機關", person: "個人" } }),
        field("聯絡人", item.client, "contact", changed, { maxlength: 100 }),
        field("統一編號", item.client, "taxId", changed, { maxlength: 20, inputmode: "numeric" }))),
      h("fieldset", h("legend", "報價項目"), lines,
        h("div.under", h("button", { type: "button", onclick: () => { item.items.push({ name: "", quantity: 1, unit: "式", price: 0 }); drawLines(); changed(); lines.lastChild.querySelector("input").focus(); } }, "新增項目"),
          field("折扣金額", item, "discount", changed, { type: "number" }))),
      h("fieldset", h("legend", "分期付款"), stages, warning,
        h("button", { type: "button", onclick: () => { item.stages.push({ name: "", percent: 0, due: "", paid: "" }); drawStages(); changed(); stages.lastChild.querySelector("input").focus(); } }, "新增一期")),
      h("fieldset", h("legend", "合作條件"), h("div.three",
        field("報價日", item, "issued", () => { if (!item.issued) item.issued = Cases.toDate(); changed(); }, { type: "date", required: true }),
        field("有效天數", item, "validDays", changed, { type: "number", low: 1, high: 365 }),
        field("工作天數", item, "workDays", changed, { type: "number", high: 999, hint: "填 0 則不寫交期" }),
        field("含修改次數", item, "revisions", changed, { type: "number", high: 99 }),
        field("超過後每次加收", item, "revisionFee", changed, { type: "number", hint: "填 0 則寫另行報價" })),
        field("不包含的項目", item, "excludes", changed, { type: "area", maxlength: 1000, placeholder: "例如：攝影、文案、印刷、網域費用", hint: "寫清楚可以避免免費追加" }),
        field("其他備註（一行一條）", item, "notes", changed, { type: "area", maxlength: 1000 })),
      h("p.actions.end", h("button.danger", { type: "button", onclick: () => remove(item) }, "刪除案件"),
        h("button", { type: "button", onclick: () => duplicate(item) }, "複製成新案件"))); // prettier-ignore
    refresh();
    return h("div.desk", form, h("div.side", printBar("列印或存成 PDF", !state.profile.name && "還沒填你的姓名，請先到「設定」填寫。"), preview));
  }

  function printBar(label, warning) {
    return h("div.print-bar", h("button.main", { onclick: () => window.print() }, label), warning && h("p.late", warning));
  }

  function remove(item) {
    if (!window.confirm(`確定要刪除「${item.title || item.number}」嗎？三張單據會一起刪除，無法復原。`)) return;
    state.cases = state.cases.filter((entry) => entry.id !== item.id);
    save();
    go("#/");
  }

  function duplicate(item) {
    const { id, number, issued, status, ...rest } = structuredClone(item);
    rest.stages = rest.stages.map((stage) => ({ ...stage, due: "", paid: "" }));
    createCase(rest);
    say("已複製成新案件，請確認付款期限。");
  }

  function payLeaf(item) {
    const payments = Cases.payments(item, state.profile);
    const changed = () => (save(), render());
    const withheld = item.client.kind !== "person";
    return [
      item.status !== "won" && h("p.tip", "案件還沒標示為「已成交」，所以不會計入待收與逾期。",
        h("button", { onclick: () => { item.status = "won"; changed(); } }, "標示為已成交")),
      h("ol.payments", payments.map((payment) => {
        const stage = item.stages[payment.index];
        const message = Advice.reminder({
          client: item.client.name, contact: item.client.contact, title: item.title || "本案", stage: payment.name || "款項",
          amount: payment.amount, due: payment.due, late: payment.late, me: state.profile.name,
        });
        return h("li", { class: payment.paid ? "paid" : payment.late ? "overdue" : "" },
          h("div.what", h("b", payment.name || `第 ${payment.index + 1} 期`),
            payment.paid ? h("span", `${payment.paid} 已收`) : payment.late ? h("span.late", `逾期 ${payment.late} 天（${payment.due}）`)
              : h("span", payment.due ? `${payment.due} 前` : "未設定期限")),
          h("div.sums", h("b", money(payment.amount)),
            withheld && h("span", payment.net === payment.amount ? "不用代扣" : `代扣 ${money(payment.tax + payment.nhi)}，實收 ${money(payment.net)}`)),
          h("div.do",
            payment.paid
              ? [field("收款日", stage, "paid", changed, { type: "date" }), h("button", { onclick: () => { stage.paid = ""; changed(); } }, "取消收款")]
              : h("button.main", { onclick: () => { stage.paid = Cases.toDate(); changed(); } }, "標示已收款"),
            withheld && h("a.button", { href: `#/case/${item.id}/slip`, onclick: () => (slipStage = payment.index) }, "開勞報單")),
          !payment.paid && item.status === "won" && h("details", { open: payment.late > 0 }, h("summary", `給客戶的訊息：${message.tone}`),
            h("p.message", message.text), h("button", { onclick: () => copy(message.text) }, "複製訊息")));
      })),
    ]; // prettier-ignore
  }

  function typeField(target, changed) {
    return field("所得類別", target, "type", changed, {
      choices: Rules.TYPE_ORDER.map((code) => [code, `${code} ${Rules.TYPES[code].name}`]),
      hint: Rules.TYPES[target.type].hint,
    });
  }

  function yearNote(rules) {
    if (!rules.exact) return h("p.late", `尚未收錄這個年度的規定，暫以民國 ${rules.year} 年試算，請自行確認。`);
    return h("p.fine", `依民國 ${rules.year} 年規定試算。${rules.nhiConfirmed ? "" : "補充保費率 2.11% 為健保會建議值，查證時尚待正式公告。"}實際金額以付款單位計算為準。`);
  }

  function slipLeaf(item) {
    if (item.client.kind === "person") {
      return h("p.tip", "付款人是個人時沒有代扣義務，通常不需要勞報單。如果客戶其實是公司或學校，請到「報價單」修改客戶身分。");
    }
    slipStage = Math.min(slipStage, item.stages.length - 1);
    const preview = h("div.preview");
    const note = h("div");
    const refresh = () => {
      const payment = Cases.payments(item, state.profile)[slipStage];
      replace(preview, Papers.slip(item, state.profile, payment, secret));
      replace(note, yearNote(payment.rules));
    };
    const changed = () => (save(), refresh());
    const pick = { stage: String(slipStage) };
    const form = h("form.editor", { onsubmit: (event) => event.preventDefault() },
      h("fieldset", h("legend", "這次請款"), h("div.two",
        field("期別", pick, "stage", () => { slipStage = Number(pick.stage); refresh(); },
          { choices: Object.fromEntries(item.stages.map((stage, index) => [index, stage.name || `第 ${index + 1} 期`])) }),
        typeField(item, () => (save(), render())),
        field("統一編號", item.client, "taxId", changed, { maxlength: 20 }),
        field("付款單位地址", item.client, "address", changed, { maxlength: 200 }))),
      h("fieldset", h("legend", "敏感資料"), h("p.fine", "這兩項不會儲存，關閉或重新整理網頁就會消失。留白則可列印後手寫。"), h("div.two",
        field("身分證字號", secret, "idNumber", refresh, { maxlength: 20, autocomplete: "off" }),
        field("匯款帳號", secret, "bank", refresh, { maxlength: 60, autocomplete: "off" }))), note); // prettier-ignore
    refresh();
    return h("div.desk", form, h("div.side", printBar("列印或存成 PDF", !state.profile.name && "還沒填你的姓名，請先到「設定」填寫。"), preview));
  }

  // ---- 試算 ----

  function netPage() {
    const output = h("div");
    const changed = () => {
      save();
      const options = { ...net, resident: state.profile.resident, insurance: state.profile.insurance };
      const amount = net.mode === "net" ? net.amount : Tax.grossUp(net.amount, options);
      if (amount === null) return replace(output, h("p.late", "金額超過單次 1,000 萬元，請洽會計師。"));
      const cut = Tax.withhold({ ...options, amount });
      replace(output,
        h("p.answer", net.mode === "net" ? "實際收到" : "至少要報", h("b", money(net.mode === "net" ? cut.net : cut.amount)), "元"),
        h("table.lines", h("tbody",
          h("tr", h("td", "報價（給付總額）"), h("td.num", money(cut.amount))),
          h("tr", h("td", "代扣所得稅", h("small", cut.taxNote)), h("td.num", `-${money(cut.tax)}`)),
          h("tr", h("td", "代扣補充保費", h("small", cut.nhiNote)), h("td.num", `-${money(cut.nhi)}`))),
          h("tfoot", h("tr.sum", h("td", "實收"), h("td.num", money(cut.net))))),
        cut.tax > 0 && h("p.fine", "代扣所得稅是預繳，隔年 5 月報稅時多退少補。補充保費不會退還。"), yearNote(cut.rules)); // prettier-ignore
    };
    const redraw = () => render();
    const page = [
      h("h1", "實拿試算"),
      h("div.desk",
        h("form.editor", { onsubmit: (event) => event.preventDefault() }, h("fieldset", h("legend", "這筆款項"),
          h("div.two",
            field("我想知道", net, "mode", redraw, { choices: { net: "報這個價，實拿多少", gross: "想實拿這個數，要報多少" } }),
            field(net.mode === "net" ? "報價金額" : "想實拿的金額", net, "amount", changed, { type: "number" }),
            typeField(net, redraw), field("付款日期", net, "date", () => { if (!net.date) net.date = Cases.toDate(); changed(); }, { type: "date", required: true })),
          insuranceFields(changed))),
        h("div.side", output)),
    ]; // prettier-ignore
    changed();
    return page;
  }

  function insuranceFields(changed) {
    const profile = state.profile;
    const pick = { resident: profile.resident ? "yes" : "no" };
    return h("div.two",
      field("稅務身分", pick, "resident", () => { profile.resident = pick.resident === "yes"; changed(); },
        { choices: { yes: "居住者", no: "非居住者" }, hint: "外籍人士當年在台未滿 183 天通常是非居住者" }),
      field("健保投保身分", profile, "insurance", changed, { choices: Rules.INSURANCE })); // prettier-ignore
  }

  function pricingPage() {
    const output = h("div");
    const changed = () => {
      const result = Advice.price(pricing);
      if (!result) return replace(output, h("p.late", "可接案天數與每天時數都要大於 0。"));
      replace(output,
        h("p.answer", "這個案子建議報", h("b", money(result.total)), "元"),
        h("table.lines", h("tbody",
          h("tr", h("td", "每月可計費時數"), h("td.num", `${result.billable} 小時`)),
          h("tr", h("td", "最低時薪", h("small", "（想要的月收入 + 每月開銷）÷ 可計費時數")), h("td.num", money(result.hourly))),
          h("tr", h("td", "預估工時的費用"), h("td.num", money(result.base))),
          h("tr", h("td", `緩衝 ${pricing.buffer}%`, h("small", "溝通、修改與估算誤差")), h("td.num", money(result.total - result.base))))),
        h("p.fine", "這是不虧本的底線，不是市場行情。你的經驗、急件與授權範圍都可以往上加。"),
        h("button.main", { onclick: () => createCase({ items: [{ name: "", quantity: 1, unit: "式", price: result.total }] }) }, "用這個價格開報價單")); // prettier-ignore
    };
    const entry = (label, key, options) => field(label, pricing, key, changed, { type: "number", ...options });
    changed();
    return [
      h("h1", "定價試算"),
      h("div.desk",
        h("form.editor", { onsubmit: (event) => event.preventDefault() },
          h("fieldset", h("legend", "你的目標"), h("div.two", entry("想要的月收入", "income"), entry("每月開銷（軟體、設備、保費）", "expenses"),
            entry("每月可接案天數", "days", { high: 31 }), entry("每天實際產出時數", "hours", { high: 24, step: 0.5, hint: "扣掉開會、找客戶與行政時間" }))),
          h("fieldset", h("legend", "這個案子"), h("div.two", entry("預估工時", "estimate", { high: 9999, step: 0.5 }), entry("緩衝 %", "buffer", { high: 300 })))),
        h("div.side", output)),
    ]; // prettier-ignore
  }

  // ---- 年度收入 ----

  function yearPage() {
    const years = Cases.years(state.cases);
    if (!years.includes(ledgerYear)) ledgerYear = years[0];
    const rows = Cases.ledger(state.cases, state.profile, ledgerYear);
    const sum = (key) => rows.reduce((result, row) => result + row[key], 0);
    return [
      h("div.head", h("h1", "年度收入"), h("div.actions",
        h("label.inline", "年度", h("select", { onchange: (event) => { ledgerYear = event.target.value; render(); } },
          years.map((year) => h("option", { value: year, selected: year === ledgerYear }, `${year}（民國 ${year - 1911}）`)))),
        rows.length > 0 && h("button.main", { onclick: () => download(`income-${ledgerYear}.csv`, Cases.ledgerCsv(rows), "text/csv") }, "下載 CSV"))),
      h("p", "報稅時可以拿來核對各單位寄來的扣繳憑單。只列出已標示收款的款項。"),
      rows.length
        ? h("div.scroll", h("table.lines.ledger",
            h("thead", h("tr", ["收款日", "客戶與案件", "類別"].map((name) => h("th", name)), ["給付總額", "所得稅", "補充保費", "實收"].map((name) => h("th.num", name)))),
            h("tbody", rows.map((row) => h("tr", h("td", row.paid), h("td", row.item.client.name || "（未填客戶）", h("small", `${row.item.title}，${row.name}`)),
              h("td", row.item.client.kind === "person" ? "個人" : row.item.type), ["amount", "tax", "nhi", "net"].map((key) => h("td.num", money(row[key])))))),
            h("tfoot", h("tr.sum", h("td", { colspan: 3 }, "合計"), ["amount", "tax", "nhi", "net"].map((key) => h("td.num", money(sum(key))))))))
        : h("p.tip", "這一年還沒有已收款的紀錄。到案件的「收款」頁標示已收款後，就會出現在這裡。"),
    ]; // prettier-ignore
  }

  // ---- 設定 ----

  function settingsPage() {
    const profile = state.profile;
    const file = h("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: async () => {
      if (!file.files[0]) return;
      try {
        const incoming = Cases.importBackup(await file.files[0].text());
        if (state.cases.length && !window.confirm(`備份檔有 ${incoming.cases.length} 個案件，會取代目前的 ${state.cases.length} 個案件。確定要還原嗎？`)) return;
        state = incoming;
        canSave = true;
        save();
        render();
        say(`已還原 ${state.cases.length} 個案件。`);
      } catch (error) {
        say(error.message);
      }
    } }); // prettier-ignore
    return [
      h("h1", "設定"),
      h("form.editor.narrow", { onsubmit: (event) => event.preventDefault() },
        h("fieldset", h("legend", "你的資料"), h("p.fine", "會印在報價單與勞報單上。"), h("div.two",
          field("姓名", profile, "name", save, { maxlength: 50, autocomplete: "name" }), field("專業或服務", profile, "service", save, { maxlength: 50 }),
          field("電話", profile, "phone", save, { type: "tel", maxlength: 30 }), field("電子郵件", profile, "email", save, { type: "email", maxlength: 100 })),
          field("戶籍地址", profile, "address", save, { maxlength: 200, hint: "只會出現在勞報單，也可以留白手寫" })),
        h("fieldset", h("legend", "扣繳身分"), insuranceFields(save)),
        h("fieldset", h("legend", "備份"), h("p", "資料只存在這個瀏覽器。清除瀏覽資料或換電腦前，請先下載備份。備份檔沒有加密，請妥善保管。"),
          h("p.actions", h("button.main", { type: "button", onclick: () => download(`triplicate-${Cases.toDate()}.json`, Cases.exportBackup(state), "application/json") }, "下載備份"),
            h("button", { type: "button", onclick: () => file.click() }, "從備份還原"),
            h("button.danger", { type: "button", onclick: () => {
              if (!window.confirm("確定要清除全部資料嗎？沒有備份就無法復原。")) return;
              state = { profile: Cases.normalizeProfile(), cases: [] };
              canSave = true;
              save();
              go("#/");
              say("已清除全部資料。");
            } }, "清除全部資料"), file))),
    ]; // prettier-ignore
  }

  // ---- 路由 ----

  const PAGES = { "": homePage, case: casePage, net: netPage, pricing: pricingPage, year: yearPage, settings: settingsPage };

  function render() {
    const [, name = "", ...rest] = location.hash.split("/");
    const page = Object.hasOwn(PAGES, name) ? PAGES[name] : homePage;
    // 報價單頁會在建立時更新標題，所以先放進畫面再填內容
    if (name === "case") replace(main, h("div.case-head", h("h1")));
    replace(main, page(...rest));
    document.title = `${main.querySelector("h1")?.textContent || "案件"}｜三聯單`;
    for (const link of document.querySelectorAll("#menu a")) {
      const target = link.getAttribute("href").split("/")[1];
      if (target === (name === "case" ? "" : name)) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
  }

  window.addEventListener("hashchange", () => {
    render();
    window.scrollTo(0, 0);
  });
  render();
})();
