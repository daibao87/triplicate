/* 範例資料，讓第一次使用的人馬上看到成品。內容皆為虛構，日期依當天推算。 */
const Sample = {
  build(today) {
    const day = (offset) => Cases.addDays(today, offset);
    const profile = { name: "林小滿", service: "網頁設計與開發", phone: "0900-000-000", email: "hello@example.com" };
    const cases = [
      {
        number: `${day(-52).replaceAll("-", "")}-01`, title: "民宿官網設計與開發", status: "won", issued: day(-52),
        client: { kind: "company", name: "海風旅宿有限公司", taxId: "00000000", contact: "陳經理" },
        items: [
          { name: "網站規劃與首頁設計", quantity: 1, unit: "式", price: 18000 },
          { name: "內頁設計與製作", quantity: 5, unit: "頁", price: 4500 },
          { name: "訂房表單與寄信通知", quantity: 1, unit: "式", price: 12000 },
        ],
        discount: 2500, workDays: 30, revisions: 2, revisionFee: 1500, excludes: "照片拍攝、文案撰寫、網域與主機費用",
        stages: [
          { name: "訂金", percent: 40, due: day(-45), paid: day(-44) },
          { name: "設計定稿", percent: 30, due: day(-12), paid: "" },
          { name: "上線驗收", percent: 30, due: day(16), paid: "" },
        ],
      },
      {
        number: `${day(-6).replaceAll("-", "")}-01`, title: "社團招生海報", status: "sent", issued: day(-6),
        client: { kind: "person", name: "王同學" },
        items: [{ name: "A2 海報設計", quantity: 1, unit: "張", price: 3500 }], workDays: 7,
        stages: [{ name: "全額", percent: 100, due: day(8), paid: "" }],
      },
      {
        number: `${day(-70).replaceAll("-", "")}-01`, title: "校園講座：第一次接案就上手", status: "won", issued: day(-70), type: "9B",
        client: { kind: "company", name: "示範大學", contact: "學務處" },
        items: [{ name: "講演鐘點費", quantity: 2, unit: "小時", price: 2000 }], workDays: 0, revisions: 0,
        stages: [{ name: "全額", percent: 100, due: day(-30), paid: day(-28) }],
      },
    ]; // prettier-ignore
    return { profile: Cases.normalizeProfile(profile), cases: cases.map((item) => Cases.normalize(item, today)) };
  },
};
