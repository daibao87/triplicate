/* 案件資料：金額、分期、收款狀態、年度統計與備份。全部是純函式，不碰畫面。 */
const Cases = (() => {
  const T = typeof module !== "undefined" ? require("./tax.js") : Tax;
  const R = typeof module !== "undefined" ? require("./rules.js") : Rules;

  const STATUS = { draft: "草稿", sent: "已送出", won: "已成交", lost: "未成交" };

  // ---- 日期（一律用本地時間的 "YYYY-MM-DD"）----

  function toDate(date = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }
  const utc = (text) => Date.UTC(...text.split("-").map((n, i) => Number(n) - (i === 1 ? 1 : 0)));
  const addDays = (text, days) => new Date(utc(text) + days * 86400000).toISOString().slice(0, 10);
  const daysBetween = (from, to) => Math.round((utc(to) - utc(from)) / 86400000);

  // ---- 整理輸入：新案件與匯入的備份都經過這裡，不合理的值會被換成安全的預設值 ----

  const text = (value, limit = 200) => (typeof value === "string" ? value.slice(0, limit) : "");
  const number = (value, low, high, fallback) => {
    const parsed = typeof value === "number" ? value : parseFloat(value);
    return Number.isFinite(parsed) ? Math.min(high, Math.max(low, parsed)) : fallback;
  };
  const integer = (value, low, high, fallback) => Math.round(number(value, low, high, fallback));
  const choice = (value, options, fallback) => (Object.hasOwn(options, value) ? String(value) : fallback);
  function date(value, fallback = "") {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return fallback;
    const time = utc(value);
    return Number.isFinite(time) && new Date(time).toISOString().startsWith(value) ? value : fallback;
  }
  const list = (value, limit) => (Array.isArray(value) ? value.slice(0, limit) : []);
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  function normalize(raw = {}, today = toDate()) {
    const source = raw && typeof raw === "object" ? raw : {};
    const client = source.client && typeof source.client === "object" ? source.client : {};
    const items = list(source.items, 50).map((item) => ({
      name: text(item?.name),
      quantity: number(item?.quantity, 0, 9999, 1),
      unit: text(item?.unit, 10),
      price: integer(item?.price, 0, T.MAX_AMOUNT, 0),
    }));
    const stages = list(source.stages, 12).map((stage) => ({
      name: text(stage?.name, 30),
      percent: number(stage?.percent, 0, 100, 0),
      due: date(stage?.due),
      paid: date(stage?.paid),
    }));
    return {
      id: typeof source.id === "string" && /^[a-z0-9]{4,40}$/.test(source.id) ? source.id : newId(),
      number: text(source.number, 30),
      title: text(source.title, 100),
      status: choice(source.status, STATUS, "draft"),
      client: {
        kind: client.kind === "person" ? "person" : "company",
        name: text(client.name, 100),
        taxId: text(client.taxId, 20),
        contact: text(client.contact, 100),
        address: text(client.address),
      },
      issued: date(source.issued, today),
      validDays: integer(source.validDays, 1, 365, 14),
      workDays: integer(source.workDays, 0, 999, 14),
      revisions: integer(source.revisions, 0, 99, 2),
      revisionFee: integer(source.revisionFee, 0, T.MAX_AMOUNT, 0),
      excludes: text(source.excludes, 1000),
      notes: text(source.notes, 1000),
      items: items.length ? items : [{ name: "", quantity: 1, unit: "式", price: 0 }],
      discount: integer(source.discount, 0, T.MAX_AMOUNT, 0),
      stages: stages.length
        ? stages
        : [
            { name: "訂金", percent: 30, due: "", paid: "" },
            { name: "尾款", percent: 70, due: "", paid: "" },
          ],
      type: choice(source.type, R.TYPES, "9A"),
    };
  }

  function normalizeProfile(raw = {}) {
    const source = raw && typeof raw === "object" ? raw : {};
    return {
      name: text(source.name, 50),
      service: text(source.service, 50),
      phone: text(source.phone, 30),
      email: text(source.email, 100),
      address: text(source.address),
      resident: source.resident !== false,
      insurance: choice(source.insurance, R.INSURANCE, "general"),
    };
  }

  // ---- 編號 ----

  function nextNumber(cases, today = toDate()) {
    const prefix = today.replaceAll("-", "");
    const used = cases
      .filter((item) => item.number.startsWith(`${prefix}-`))
      .map((item) => parseInt(item.number.slice(9), 10) || 0);
    return `${prefix}-${String(Math.max(0, ...used) + 1).padStart(2, "0")}`;
  }

  // ---- 金額 ----

  const lineTotal = (item) => Math.round(item.quantity * item.price);
  const subtotal = (item) => item.items.reduce((sum, line) => sum + lineTotal(line), 0);
  const total = (item) => Math.max(0, subtotal(item) - item.discount);
  const percentSum = (item) => Math.round(item.stages.reduce((sum, stage) => sum + stage.percent, 0) * 100) / 100;

  /** 各期金額。比例合計 100% 時，除不盡的零頭由最後一期吸收，總和一定等於總價。 */
  function stageAmounts(item) {
    const whole = total(item);
    const amounts = item.stages.map((stage) => Math.round((whole * stage.percent) / 100));
    if (percentSum(item) === 100) {
      amounts[amounts.length - 1] += whole - amounts.reduce((sum, amount) => sum + amount, 0);
    }
    return amounts;
  }

  /** 每一期的金額、狀態與扣繳。付款人是個人時沒有扣繳義務。 */
  function payments(item, profile, today = toDate()) {
    const amounts = stageAmounts(item);
    return item.stages.map((stage, index) => {
      const amount = amounts[index];
      const late = !stage.paid && stage.due && item.status === "won" ? daysBetween(stage.due, today) : 0;
      const cut =
        item.client.kind === "person"
          ? { amount, tax: 0, nhi: 0, net: amount, taxNote: "付款人是個人，不用代扣", nhiNote: "付款人是個人，不用代扣" }
          : T.withhold({
              amount,
              type: item.type,
              date: stage.paid || stage.due || today,
              resident: profile.resident,
              insurance: profile.insurance,
            });
      return { ...stage, index, ...cut, late: Math.max(0, late) };
    });
  }

  function overview(cases, profile, today = toDate()) {
    const year = today.slice(0, 4);
    const result = { received: 0, pending: 0, late: 0, lateCount: 0 };
    for (const item of cases) {
      for (const payment of payments(item, profile, today)) {
        if (payment.paid) {
          if (payment.paid.startsWith(year)) result.received += payment.amount;
        } else if (item.status === "won") {
          result.pending += payment.amount;
          if (payment.late) {
            result.late += payment.amount;
            result.lateCount += 1;
          }
        }
      }
    }
    return result;
  }

  // ---- 年度收入 ----

  function ledger(cases, profile, year) {
    return cases
      .flatMap((item) =>
        payments(item, profile)
          .filter((payment) => payment.paid.startsWith(`${year}-`))
          .map((payment) => ({ ...payment, item })),
      )
      .sort((a, b) => a.paid.localeCompare(b.paid));
  }

  const years = (cases, today = toDate()) =>
    [
      ...new Set([
        today.slice(0, 4),
        ...cases.flatMap((item) => item.stages.map((stage) => stage.paid.slice(0, 4))).filter(Boolean),
      ]),
    ].sort((a, b) => b - a);

  /** 開頭是 = + - @ 的文字會被 Excel 當成公式執行，前面加單引號避免。 */
  function csvCell(value) {
    let content = String(value);
    if (typeof value === "string" && /^[=+\-@\t\r]/.test(content)) content = `'${content}`;
    return /[",\r\n]/.test(content) ? `"${content.replaceAll('"', '""')}"` : content;
  }

  function ledgerCsv(rows) {
    const header = ["收款日", "客戶", "統一編號", "案件", "期別", "所得類別", "給付總額", "代扣所得稅", "代扣補充保費", "實收"];
    const lines = rows.map(({ item, ...row }) => [
      row.paid, item.client.name, item.client.taxId, item.title, row.name, item.client.kind === "person" ? "" : item.type,
      row.amount, row.tax, row.nhi, row.net,
    ]); // prettier-ignore
    return "\ufeff" + [header, ...lines].map((line) => line.map(csvCell).join(",")).join("\r\n") + "\r\n";
  }

  // ---- 備份 ----

  function exportBackup(state) {
    return JSON.stringify({ app: "triplicate", version: 1, ...state }, null, 2);
  }

  function importBackup(content) {
    let data;
    try {
      data = JSON.parse(content);
    } catch {
      throw new Error("這不是有效的備份檔。");
    }
    if (data?.app !== "triplicate" || !Array.isArray(data.cases)) throw new Error("這不是三聯單的備份檔。");
    const seen = new Set();
    const cases = data.cases.slice(0, 5000).map((item) => {
      const clean = normalize(item);
      if (seen.has(clean.id)) clean.id = newId();
      seen.add(clean.id);
      return clean;
    });
    return { profile: normalizeProfile(data.profile), cases };
  }

  return {
    STATUS, toDate, addDays, daysBetween, normalize, normalizeProfile, nextNumber, lineTotal, subtotal, total,
    percentSum, stageAmounts, payments, overview, ledger, years, ledgerCsv, exportBackup, importBackup, integer, number,
  }; // prettier-ignore
})();
if (typeof module !== "undefined") module.exports = Cases;
