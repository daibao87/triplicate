/* 建立畫面元素。全部用 textContent，不用 innerHTML，使用者輸入的文字不會被當成 HTML。 */
const Dom = (() => {
  function append(parent, children) {
    for (const child of children.flat(Infinity)) {
      if (child === null || child === undefined || child === false) continue;
      parent.append(child instanceof Node ? child : String(child));
    }
    return parent;
  }

  /** h("a.button", { href: "#/" }, "文字")；on 開頭的屬性是事件。 */
  function h(selector, props, ...children) {
    const [tag, ...classes] = selector.split(".");
    const node = document.createElement(tag || "div");
    if (classes.length) node.className = classes.join(" ");
    if (props instanceof Node || typeof props !== "object" || props === null || Array.isArray(props)) {
      children.unshift(props);
      props = {};
    }
    for (const [key, value] of Object.entries(props)) {
      if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else if (key === "value" || key === "checked" || key === "selected") node[key] = value;
      else if (value === true) node.setAttribute(key, "");
      else if (value !== false && value !== null && value !== undefined) node.setAttribute(key, value);
    }
    return append(node, children);
  }

  const replace = (node, ...children) => {
    node.replaceChildren();
    return append(node, children);
  };

  /** 欄位。直接讀寫 target[key]，變更後呼叫 changed()。choices 可以是物件或 [[值, 名稱]]。 */
  function field(label, target, key, changed, options = {}) {
    const { type = "text", choices, low = 0, high = Tax.MAX_AMOUNT, step = 1, hint, ...rest } = options;
    let input;
    if (choices) {
      input = h(
        "select",
        { onchange: () => ((target[key] = input.value), changed()) },
        (Array.isArray(choices) ? choices : Object.entries(choices)).map(([value, name]) => h("option", { value, selected: value === String(target[key]) }, name)),
      );
    } else if (type === "area") {
      input = h("textarea", { rows: 3, value: target[key], ...rest, oninput: () => ((target[key] = input.value), changed()) });
    } else if (type === "number") {
      input = h("input", {
        type: "number", inputmode: step === 1 ? "numeric" : "decimal", min: low, max: high, step, value: target[key], ...rest,
        oninput: () => {
          target[key] = step === 1 ? Cases.integer(input.value, low, high, 0) : Cases.number(input.value, low, high, 0);
          changed();
        },
        onchange: () => (input.value = target[key]), // 離開欄位時顯示實際採用的數字
      }); // prettier-ignore
    } else {
      input = h("input", { type, value: target[key], ...rest, oninput: () => ((target[key] = input.value), changed()) });
    }
    return h("label.field", h("span", label), input, hint && h("small", hint));
  }

  return { h, replace, field };
})();
