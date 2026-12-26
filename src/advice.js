/* 定價試算與催款訊息。 */
const Advice = (() => {
  const roundUp = (value, unit) => Math.ceil(Math.round(value * 100) / 100 / unit) * unit;

  /** 從想要的月收入回推時薪與專案價格。 */
  function price({ income, expenses, days, hours, estimate, buffer }) {
    const billable = days * hours;
    if (!(billable > 0)) return null;
    const hourly = roundUp((income + expenses) / billable, 10);
    const base = hourly * estimate;
    return { billable, hourly, base, total: roundUp(base * (1 + buffer / 100), 100) };
  }

  /** 依逾期天數調整語氣，越久越正式，但不威脅。 */
  function reminder({ client, contact, title, stage, amount, due, late, me }) {
    const money = `NT$${amount.toLocaleString("en-US")}`;
    const hello = `${contact || client || "您好"}${contact || client ? " 您好" : ""}，`;
    const sign = me ? `\n\n${me}` : "";
    if (late <= 0) {
      return {
        tone: "到期前提醒",
        text: `${hello}\n\n「${title}」的${stage} ${money} 將於 ${due || "近日"} 到期，先跟您提醒一下。需要我提供勞報單或其他請款資料，請跟我說。謝謝！${sign}`,
      };
    }
    if (late <= 7) {
      return {
        tone: "溫和提醒",
        text: `${hello}\n\n想跟您確認「${title}」的${stage} ${money}，原訂 ${due} 付款，目前還沒有收到款項。如果已經匯出，請忽略這則訊息；如果缺少請款資料，我可以馬上補上。謝謝！${sign}`,
      };
    }
    if (late <= 30) {
      return {
        tone: "明確要求日期",
        text: `${hello}\n\n「${title}」的${stage} ${money} 原訂 ${due} 付款，已逾期 ${late} 天。請協助確認付款進度，並告訴我預計的匯款日期。若內部流程有狀況，也請讓我知道，我們一起處理。謝謝！${sign}`,
      };
    }
    return {
      tone: "正式通知",
      text: `${hello}\n\n「${title}」的${stage} ${money}，約定付款日為 ${due}，至今已逾期 ${late} 天。請於收到本訊息後 7 日內完成付款，或以書面回覆具體的付款日期。若屆時仍未收到回覆，我將評估以存證信函等正式方式處理。${sign}`,
    };
  }

  return { price, reminder };
})();
if (typeof module !== "undefined") module.exports = Advice;
