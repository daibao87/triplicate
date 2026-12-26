const test = require("node:test");
const assert = require("node:assert/strict");
const Tax = require("../src/tax.js");
const Cases = require("../src/cases.js");
const Advice = require("../src/advice.js");

const D115 = "2026-12-26";
const D116 = "2027-01-05";
const cut = (amount, type, options = {}) => {
  const { tax, nhi, net } = Tax.withhold({ amount, type, date: D116, ...options });
  return [tax, nhi, net];
};

test("居住者 9A：稅與補充保費的門檻差一點點", () => {
  assert.deepEqual(cut(19999, "9A"), [0, 0, 19999]);
  assert.deepEqual(cut(20000, "9A"), [0, 422, 19578]); // 達 2 萬扣補充保費，但稅剛好 2,000 免扣
  assert.deepEqual(cut(20009, "9A"), [0, 422, 19587]);
  assert.deepEqual(cut(20010, "9A"), [2001, 422, 17587]);
  assert.deepEqual(cut(35000, "9A"), [3500, 739, 30761]); // 與網路上設計師分享的實例相同
  assert.deepEqual(cut(30000, "9B"), [3000, 633, 26367]); // 補充保費 633 與健保署稿費案例相同
});

test("居住者兼職薪資：門檻依給付年度", () => {
  assert.deepEqual(cut(29500, "50", { date: D115 }), [0, 622, 28878]);
  assert.deepEqual(cut(29500, "50", { date: D116 }), [0, 0, 29500]);
  assert.deepEqual(cut(30900, "50"), [0, 652, 30248]);
  assert.deepEqual(cut(90500, "50").slice(0, 1), [0]);
  assert.deepEqual(cut(90501, "50").slice(0, 1), [4525]);
});

test("其他所得不扣稅也不扣補充保費", () => {
  assert.deepEqual(cut(50000, "92"), [0, 0, 50000]);
});

test("非居住者", () => {
  const foreign = { resident: false, insurance: "exempt" };
  assert.deepEqual(cut(10000, "9A", foreign), [2000, 0, 8000]);
  assert.deepEqual(cut(5000, "9B", foreign), [0, 0, 5000]);
  assert.deepEqual(cut(5001, "9B", foreign), [1000, 0, 4001]);
  assert.deepEqual(cut(46350, "50", foreign), [2781, 0, 43569]);
  assert.deepEqual(cut(46351, "50", foreign), [8343, 0, 38008]);
  assert.deepEqual(cut(44251, "50", { ...foreign, date: D115 })[0], 7965);
});

test("職業工會的免扣條件不同", () => {
  assert.equal(cut(50000, "9A", { insurance: "union" })[1], 1055);
  assert.equal(cut(50000, "9A", { insurance: "unionFreelance" })[1], 0);
  assert.equal(cut(50000, "50", { insurance: "union" })[1], 0);
  assert.equal(cut(50000, "9A", { insurance: "exempt" })[1], 0);
});

test("沒有收錄的年度會標示出來", () => {
  assert.equal(Tax.rulesFor("2030-01-01").exact, false);
  assert.equal(Tax.rulesFor("2030-01-01").year, 116);
  assert.equal(Tax.rulesFor(D115).exact, true);
});

test("回推報價：結果夠用，而且少一元就不夠", () => {
  for (const type of ["9A", "9B", "50", "92"]) {
    for (const target of [1, 19999, 20000, 30761, 35000, 88000, 90501]) {
      const options = { type, date: D116 };
      const gross = Tax.grossUp(target, options);
      assert.ok(Tax.withhold({ ...options, amount: gross }).net >= target);
      for (let less = target; less < gross; less += 1) {
        assert.ok(Tax.withhold({ ...options, amount: less }).net < target);
      }
    }
  }
  assert.equal(Tax.grossUp(35000, { type: "9A", date: D116 }), 39822); // 同一篇分享的實例
  assert.equal(Tax.grossUp(Tax.MAX_AMOUNT, { type: "9A", date: D116 }), null);
});

const sample = (changes) =>
  Cases.normalize({
    title: "官網", status: "won", client: { name: "海風", kind: "company" },
    items: [{ name: "設計", quantity: 1.5, unit: "頁", price: 3333 }, { name: "程式", quantity: 1, price: 30000 }],
    discount: 1000,
    stages: [
      { name: "一", percent: 33.33, due: "2026-12-01", paid: "2026-12-02" },
      { name: "二", percent: 33.33, due: "2026-12-10" },
      { name: "三", percent: 33.34, due: "2027-01-10" },
    ],
    ...changes,
  });
const me = Cases.normalizeProfile({});

test("分期金額加總一定等於總價", () => {
  assert.equal(Cases.total(sample()), 34000);
  for (let price = 1; price < 3000; price += 7) {
    const item = sample({ items: [{ price, quantity: 1 }], discount: 0 });
    assert.equal(Cases.stageAmounts(item).reduce((a, b) => a + b), price);
  }
  assert.equal(Cases.percentSum(sample()), 100);
});

test("折扣大於小計時總價是 0", () => assert.equal(Cases.total(sample({ discount: 999999 })), 0));

test("逾期、待收與已收", () => {
  const result = Cases.overview([sample()], me, D115);
  const [a, b, c] = Cases.stageAmounts(sample());
  assert.deepEqual(result, { received: a, pending: b + c, late: b, lateCount: 1 });
  assert.equal(Cases.payments(sample(), me, D115)[1].late, 16);
  assert.equal(Cases.overview([sample({ status: "sent" })], me, D115).pending, 0); // 還沒成交不算待收
});

test("付款人是個人時不代扣", () => {
  const item = sample({ client: { kind: "person" }, items: [{ price: 90000, quantity: 1 }] });
  assert.ok(Cases.payments(item, me, D115).every((p) => p.tax === 0 && p.nhi === 0));
});

test("扣繳依實際收款日的年度計算", () => {
  const base = { type: "50", items: [{ price: 30000, quantity: 1 }], discount: 0 };
  const pay = (paid) => Cases.payments(sample({ ...base, stages: [{ name: "全", percent: 100, paid }] }), me)[0].nhi;
  assert.equal(pay("2026-12-31"), 633);
  assert.equal(pay("2027-01-01"), 0);
});

test("每個新案件都有自己的識別碼", () => {
  const ids = Array.from({ length: 50 }, () => Cases.normalize({}).id);
  assert.equal(new Set(ids).size, 50);
  assert.ok(!ids.includes("undefined"));
});

test("編號不重複", () => {
  assert.equal(Cases.nextNumber([], D115), "20261226-01");
  assert.equal(Cases.nextNumber([{ number: "20261226-09" }, { number: "20261225-20" }], D115), "20261226-10");
});

test("日期計算不受時區與閏年影響", () => {
  assert.equal(Cases.addDays("2028-02-28", 2), "2028-03-01");
  assert.equal(Cases.daysBetween("2026-12-31", "2027-01-01"), 1);
  assert.equal(Cases.normalize({ issued: "2026-02-31" }, D115).issued, D115);
});

test("年度帳與 CSV", () => {
  const item = sample({ client: { name: '=HYPERLINK("x")', taxId: "12345675" }, title: '含,逗號"引號' });
  const rows = Cases.ledger([item], me, "2026");
  assert.equal(rows.length, 1);
  const csv = Cases.ledgerCsv(rows);
  assert.ok(csv.startsWith("\ufeff收款日"));
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
  assert.ok(csv.includes('"含,逗號""引號"'));
  assert.deepEqual(Cases.years([item], "2027-01-01"), ["2027", "2026"]);
});

test("備份可以還原", () => {
  const state = { profile: Cases.normalizeProfile({ name: "小明" }), cases: [sample()] };
  assert.deepEqual(Cases.importBackup(Cases.exportBackup(state)), state);
});

test("匯入時擋下錯誤或惡意的資料", () => {
  assert.throws(() => Cases.importBackup("oops"), /有效/);
  assert.throws(() => Cases.importBackup("{}"), /三聯單/);
  assert.throws(() => Cases.importBackup("null"), /三聯單/);
  const nasty = {
    app: "triplicate",
    cases: [null, { id: "<img>", status: "__proto__", type: "toString", items: "x", stages: [null], discount: "1e999" }, { id: "same1" }, { id: "same1" }],
  };
  const { cases } = Cases.importBackup(JSON.stringify(nasty));
  assert.equal(cases[1].status, "draft");
  assert.equal(cases[1].type, "9A");
  assert.match(cases[1].id, /^[a-z0-9]+$/);
  assert.notEqual(cases[2].id, cases[3].id);
  for (const item of cases) assert.ok(Number.isFinite(Cases.total(item)));
});

test("定價試算", () => {
  const result = Advice.price({ income: 40000, expenses: 8000, days: 15, hours: 5, estimate: 30, buffer: 20 });
  assert.deepEqual(result, { billable: 75, hourly: 640, base: 19200, total: 23100 });
  assert.equal(Advice.price({ income: 1, expenses: 0, days: 0, hours: 5, estimate: 1, buffer: 0 }), null);
});

test("催款語氣隨逾期天數改變", () => {
  const tone = (late) => Advice.reminder({ client: "海風", title: "官網", stage: "尾款", amount: 7000, due: "2026-12-01", late }).tone;
  assert.deepEqual([0, 7, 8, 30, 31].map(tone), ["到期前提醒", "溫和提醒", "明確要求日期", "明確要求日期", "正式通知"]);
});
