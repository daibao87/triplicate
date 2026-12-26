/*
 * 各年度的扣繳規定。每年 12 月查證後新增一組，不要修改舊年度。
 * 金額單位是元，rate 是百分比。資料來源列在 docs/RULES.md。
 */
const Rules = (() => {
  const YEARS = {
    115: { minimumWage: 29500, salaryStart: 90501, nhiConfirmed: true },
    116: { minimumWage: 30900, salaryStart: 90501, nhiConfirmed: false }, // 補充保費率待正式公告
  };
  const NHI_RATE = 2.11;
  const NHI_FREELANCE_START = 20000; // 9A、9B 單次給付「達」此金額就要扣
  const TAX_FREE_LIMIT = 2000; // 居住者 9A、9B 應扣稅額「不超過」此金額免扣
  const ROYALTY_FREE_LIMIT = 5000; // 非居住者 9B 單次給付「不超過」此金額免扣

  const TYPES = {
    "9A": { name: "執行業務所得", hint: "設計、程式、攝影、翻譯等，憑專業獨立接案" },
    "9B": { name: "稿費、講演鐘點費", hint: "稿費、版稅、專題演講" },
    50: { name: "兼職薪資", hint: "聽從對方指揮監督、固定時間工作，例如工讀" },
    92: { name: "其他所得", hint: "不屬於以上類別的零星收入" },
  };

  // 物件會把 50、92 這種數字鍵排到最前面，所以另外指定常用順序
  const TYPE_ORDER = ["9A", "9B", "50", "92"];

  const INSURANCE = {
    general: "公司、學校、公所或依附家人投保",
    union: "在職業工會投保（以薪資投保）",
    unionFreelance: "在職業工會投保（以執行業務所得投保）",
    exempt: "低收入戶，或沒有健保資格",
  };

  return { YEARS, NHI_RATE, NHI_FREELANCE_START, TAX_FREE_LIMIT, ROYALTY_FREE_LIMIT, TYPES, TYPE_ORDER, INSURANCE };
})();
if (typeof module !== "undefined") module.exports = Rules;
