/* 扣繳試算：付款方會先扣掉多少，實際收到多少。 */
const Tax = (() => {
  const R = typeof module !== "undefined" ? require("./rules.js") : Rules;
  const MAX_AMOUNT = 10000000; // 補充保費單次計費上限，也作為輸入上限

  const money = (value) => value.toLocaleString("en-US");

  /** 民國年。date 是 "YYYY-MM-DD"。 */
  const rocYear = (date) => Number(date.slice(0, 4)) - 1911;

  /** 沒有收錄的年度改用最接近的年度，並由 exact 標示。 */
  function rulesFor(date) {
    const year = rocYear(date);
    if (R.YEARS[year]) return { year, exact: true, ...R.YEARS[year] };
    const known = Object.keys(R.YEARS).map(Number);
    const nearest = known.reduce((a, b) => (Math.abs(b - year) < Math.abs(a - year) ? b : a));
    return { year: nearest, exact: false, ...R.YEARS[nearest] };
  }

  /** 用整數運算，避免 0.1 這類小數誤差。所得稅捨去角分，補充保費四捨五入。 */
  const percentDown = (amount, rate) => Math.floor((amount * Math.round(rate * 100)) / 10000);
  const percentRound = (amount, rate) => Math.floor((amount * Math.round(rate * 100) + 5000) / 10000);

  function incomeTax(amount, type, resident, rules) {
    if (resident) {
      if (type === "50") {
        if (amount < rules.salaryStart) return [0, `未達 ${money(rules.salaryStart)} 元，免扣`];
        return [percentDown(amount, 5), `達 ${money(rules.salaryStart)} 元，扣 5%`];
      }
      if (type === "92") return [0, "免扣，但付款方仍會申報"];
      const tax = percentDown(amount, 10);
      if (tax <= R.TAX_FREE_LIMIT) return [0, `10% 不超過 ${money(R.TAX_FREE_LIMIT)} 元，免扣`];
      return [tax, "扣 10%"];
    }
    if (type === "50") {
      const limit = rules.minimumWage * 1.5;
      if (amount <= limit) return [percentDown(amount, 6), `非居住者，全月不超過 ${money(limit)} 元扣 6%`];
      return [percentDown(amount, 18), `非居住者，全月超過 ${money(limit)} 元扣 18%`];
    }
    if (type === "9B" && amount <= R.ROYALTY_FREE_LIMIT) {
      return [0, `非居住者，不超過 ${money(R.ROYALTY_FREE_LIMIT)} 元免扣`];
    }
    return [percentDown(amount, 20), "非居住者，扣 20%"];
  }

  function healthPremium(amount, type, insurance, rules) {
    if (type === "92") return [0, "其他所得不用扣"];
    if (insurance === "exempt") return [0, "低收入戶或沒有健保資格，免扣"];
    if (type === "50" && insurance !== "general") return [0, "在職業工會投保，兼職薪資免扣"];
    if (type !== "50" && insurance === "unionFreelance") return [0, "已用執行業務所得投保，免扣"];
    const start = type === "50" ? rules.minimumWage : R.NHI_FREELANCE_START;
    if (amount < start) return [0, `未達 ${money(start)} 元，免扣`];
    return [percentRound(amount, R.NHI_RATE), `達 ${money(start)} 元，扣 ${R.NHI_RATE}%`];
  }

  /** 單次給付的扣繳結果。amount 是整數元。 */
  function withhold({ amount, type = "9A", date, resident = true, insurance = "general" }) {
    const rules = rulesFor(date);
    const [tax, taxNote] = incomeTax(amount, type, resident, rules);
    const [nhi, nhiNote] = healthPremium(amount, type, insurance, rules);
    return { amount, tax, nhi, net: amount - tax - nhi, taxNote, nhiNote, rules };
  }

  /** 想實拿 target 元，最少要報多少。門檻會讓實拿突然變少，所以逐元往上找。 */
  function grossUp(target, options) {
    for (let amount = target; amount <= MAX_AMOUNT; amount += 1) {
      if (withhold({ ...options, amount }).net >= target) return amount;
    }
    return null;
  }

  return { withhold, grossUp, rocYear, rulesFor, money, MAX_AMOUNT };
})();
if (typeof module !== "undefined") module.exports = Tax;
