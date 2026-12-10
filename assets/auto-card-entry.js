(() => {
  "use strict";

  const SYSTEM_ONE_API = "https://kkk.ow800.com/api/cards/verify";
  const SYSTEM_TWO_API = "https://czgpt.plus/api/v1/kami/status";
  const HANDOFF_KEY = "aivip:auto-card-handoff:v1";
  const REQUEST_TIMEOUT = 20_000;
  const REDIRECT_DELAY = 650;
  const SYSTEM_ONE_PRODUCTS = new Map([
    [3, "ChatGPT"],
    [10, "ChatGPT"],
    [13, "Claude 人工代充"],
    [16, "Claude Pro"],
  ]);
  const SYSTEM_TWO_PREFIXES = [
    "G20X",
    "G05X",
    "CP",
    "GK",
    "XP",
    "YC",
    "TM",
    "TK",
    "TH",
    "KM",
  ];

  const elements = {
    form: document.querySelector("#auto-card-form"),
    input: document.querySelector("#auto-card-code"),
    submit: document.querySelector("#auto-card-submit"),
    error: document.querySelector("#auto-card-error"),
    notice: document.querySelector("#auto-card-notice"),
    noticeTitle: document.querySelector("#auto-card-notice-title"),
    noticeDetail: document.querySelector("#auto-card-notice-detail"),
    navRecharge: document.querySelector("#auto-nav-recharge"),
    navQuery: document.querySelector("#auto-nav-query"),
    queryDialog: document.querySelector("#auto-query-dialog"),
    queryClose: document.querySelector("#auto-query-close"),
    queryForm: document.querySelector("#auto-query-form"),
    queryInput: document.querySelector("#auto-query-code"),
    querySubmit: document.querySelector("#auto-query-submit"),
    queryError: document.querySelector("#auto-query-error"),
    queryNotice: document.querySelector("#auto-query-notice"),
    queryNoticeTitle: document.querySelector("#auto-query-notice-title"),
    queryNoticeDetail: document.querySelector("#auto-query-notice-detail"),
  };

  const flows = {
    verify: {
      input: elements.input,
      submit: elements.submit,
      error: elements.error,
      notice: elements.notice,
      noticeTitle: elements.noticeTitle,
      noticeDetail: elements.noticeDetail,
      defaultLabel: "验证卡密",
    },
    query: {
      input: elements.queryInput,
      submit: elements.querySubmit,
      error: elements.queryError,
      notice: elements.queryNotice,
      noticeTitle: elements.queryNoticeTitle,
      noticeDetail: elements.queryNoticeDetail,
      defaultLabel: "查询卡密",
    },
  };

  let activeController = null;

  function normalizeSystemTwoCard(value) {
    return String(value || "")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
  }

  function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function setLoading(action, loading) {
    const flow = flows[action];
    const label = flow.submit.querySelector("span:first-child");
    flow.submit.classList.toggle("is-loading", loading);
    flow.submit.disabled = loading;
    flow.input.disabled = loading;
    label.textContent = loading ? "正在识别" : flow.defaultLabel;
    if (action === "query") {
      elements.queryClose.disabled = loading;
    }
  }

  function setError(action, message) {
    const flow = flows[action];
    flow.input.setAttribute("aria-invalid", message ? "true" : "false");
    flow.error.textContent = message || "";
  }

  function showNotice(action, type, title, detail) {
    const flow = flows[action];
    flow.notice.hidden = false;
    flow.notice.className = `notice${action === "query" ? " auto-query-notice" : ""} is-${type}`;
    flow.noticeTitle.textContent = title;
    flow.noticeDetail.textContent = detail;
  }

  function hideNotice(action) {
    const flow = flows[action];
    flow.notice.hidden = true;
    flow.notice.className = `notice${action === "query" ? " auto-query-notice" : ""}`;
    flow.noticeTitle.textContent = "";
    flow.noticeDetail.textContent = "";
  }

  function unwrapSystemOne(payload) {
    let current = payload;
    for (let depth = 0; depth < 4 && isObject(current); depth += 1) {
      const hasEnvelope =
        Object.prototype.hasOwnProperty.call(current, "data") &&
        ("code" in current || "success" in current || "error" in current);
      if (!hasEnvelope) {
        break;
      }
      current = current.data;
    }
    return isObject(current) ? current : {};
  }

  async function request(url, options, signal) {
    const response = await fetch(url, {
      ...options,
      signal,
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: {
        Accept: "application/json",
        ...options.headers,
      },
    });
    const responseText = await response.text();
    let payload = null;
    try {
      payload = responseText ? JSON.parse(responseText) : null;
    } catch {
      throw new Error("invalid-response");
    }
    if (!response.ok) {
      throw new Error(`http-${response.status}`);
    }
    return payload;
  }

  async function checkSystemOne(card, signal) {
    const payload = await request(
      SYSTEM_ONE_API,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardInfo: card }),
      },
      signal,
    );
    const data = unwrapSystemOne(payload);
    const productId = Number(data.productId ?? data.product_id);
    const knownProduct = SYSTEM_ONE_PRODUCTS.get(productId);
    if (Number.isInteger(productId) && productId > 0 && !knownProduct) {
      return { system: 2 };
    }

    const reason = String(data.message || data.errorCode || "").trim().toUpperCase();
    const status = String(data.cardStatus ?? data.card_status ?? data.status ?? "").trim().toLowerCase();
    const used = reason === "CARD_ALREADY_USED" || ["1", "used"].includes(status);
    const pending = !used && (
      Boolean(data.pendingTaskId) ||
      reason === "CARD_PROCESSING" ||
      ["2", "pending", "processing", "working"].includes(status) ||
      (Boolean(knownProduct) && Number(data.errorCode) === 3001)
    );
    if (!knownProduct && !used && !pending) {
      return null;
    }

    const responseName = typeof data.productName === "string" ? data.productName.trim() : "";
    return {
      system: 1,
      productId: knownProduct ? productId : null,
      productName: knownProduct ? responseName || knownProduct : "",
      available: !used && data.success !== false,
      used,
      pending,
    };
  }

  async function checkSystemTwo(card, signal) {
    if (card.length < 4) {
      return null;
    }

    const payload = await request(
      SYSTEM_TWO_API,
      {
        method: "POST",
        headers: { "Content-Type": "text/plain; charset=UTF-8" },
        body: card,
      },
      signal,
    );
    if (Array.isArray(payload) && payload.length === 0) {
      return null;
    }
    if (!Array.isArray(payload) || payload.length !== 1 || !isObject(payload[0])) {
      throw new Error("invalid-response");
    }
    const result = payload[0];
    const responseCard = normalizeSystemTwoCard(result.code);
    const status = String(result.status || "").trim().toLowerCase();
    const type = String(result.type || "").trim();

    if (responseCard !== card) {
      throw new Error("mismatched-response");
    }
    if (status === "not_found") {
      return null;
    }
    return status && type ? { system: 2 } : null;
  }

  function localTestSystem(card) {
    const localHost = ["localhost", "127.0.0.1"].includes(window.location.hostname);
    if (!localHost) {
      return null;
    }
    if (card.startsWith("LOCALTEST1")) {
      return 1;
    }
    if (card.startsWith("LOCALTEST2")) {
      return 2;
    }
    if (card.startsWith("LOCALTEST0")) {
      return 0;
    }
    return null;
  }

  async function identifySystem(card, signal) {
    const systemTwoCard = normalizeSystemTwoCard(card);
    const testSystem = localTestSystem(systemTwoCard);
    if (testSystem !== null) {
      return testSystem ? { system: testSystem, card: testSystem === 1 ? card : systemTwoCard } : null;
    }

    const prefersSystemTwo = SYSTEM_TWO_PREFIXES.some((prefix) => systemTwoCard.startsWith(prefix));
    const systemOneCheck = [checkSystemOne, card];
    const systemTwoCheck = [checkSystemTwo, systemTwoCard];
    const checks = prefersSystemTwo
      ? [systemTwoCheck, systemOneCheck]
      : [systemOneCheck, systemTwoCheck];
    let connectionFailures = 0;

    for (const [check, value] of checks) {
      try {
        const match = await check(value, signal);
        if (match) {
          return { ...match, card: match.system === 1 ? card : systemTwoCard };
        }
      } catch (error) {
        if (error && error.name === "AbortError") {
          throw error;
        }
        connectionFailures += 1;
      }
    }

    if (connectionFailures > 0) {
      throw new Error("service-unavailable");
    }
    return null;
  }

  function saveHandoff(card, system, action) {
    const handoff = {
      card,
      system,
      action,
      createdAt: Date.now(),
    };
    window.sessionStorage.setItem(HANDOFF_KEY, JSON.stringify(handoff));
  }

  function destinationFor(system) {
    const destination = new URL(
      system === 1 ? "./1/" : "./2/",
      window.location.href,
    );
    destination.searchParams.set("entry", "total");
    if (system === 2) {
      destination.searchParams.set("channel", "2");
    }
    destination.searchParams.set("handoff", "1");
    return destination;
  }

  async function handleSubmit(event, action) {
    event.preventDefault();
    const flow = flows[action];
    const card = flow.input.value.trim();
    let redirecting = false;
    flow.input.value = card;

    if (card.length < 4) {
      setError(action, "请输入完整卡密。");
      flow.input.focus();
      return;
    }

    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
    setError(action, "");
    hideNotice(action);
    setLoading(action, true);
    showNotice(
      action,
      "warning",
      action === "query" ? "正在识别卡密" : "正在验证卡密",
      "请稍候…",
    );

    try {
      const match = await identifySystem(card, controller.signal);
      if (!match) {
        showNotice(
          action,
          "error",
          action === "query" ? "未找到卡密" : "卡密验证未通过",
          "卡密无效或暂无法识别，请检查卡密或切换网络后重试。",
        );
        return;
      }

      const { system, productId, productName, available, used, pending } = match;
      const productLabel = productName ? `${productName}（商品 ${productId}）。` : "";
      if (action === "verify" && !used && productId === 13) {
        showNotice(
          action,
          "warning",
          "已识别 Claude 人工代充卡密",
          `${productLabel}可在卡密查询中查看状态，兑换请联系发卡方。`,
        );
        return;
      }
      if (action === "verify" && available === false && !used && !pending) {
        showNotice(action, "warning", "卡密当前不可兑换", `${productLabel}请使用卡密查询查看状态。`);
        return;
      }

      const querying = action === "query" || used || (pending && !productId);
      try {
        saveHandoff(match.card, system, querying ? "query" : "verify");
      } catch {
        showNotice(action, "error", "暂时无法继续", "请检查浏览器设置后刷新页面重试。");
        return;
      }

      const queryDestination = system === 2 ? "对应的" : "系统 1 的";
      const rechargeDestination = system === 2 ? "充值页面" : "充值系统 1";
      const nextPage = querying ? `正在打开${queryDestination}卡密查询…` : `正在进入${rechargeDestination}…`;
      let title = querying ? "识别成功" : "验证成功";
      if (used) {
        title = "卡密已使用";
      } else if (pending) {
        title = "卡密已有处理中任务";
      }
      showNotice(action, used || pending ? "warning" : "success", title, `${productLabel}${nextPage}`);
      if (system === 1) {
        flow.submit.querySelector("span:first-child").textContent = "正在跳转";
      }
      redirecting = true;
      window.setTimeout(() => {
        window.location.assign(destinationFor(system).href);
      }, REDIRECT_DELAY);
    } catch (error) {
      if (error && error.name === "AbortError") {
        showNotice(action, "warning", "卡密识别超时", "请检查网络后重试。");
      } else {
        showNotice(action, "warning", "暂时无法识别", "请检查网络后重试。");
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (!redirecting) {
        setLoading(action, false);
      }
      if (activeController === controller) {
        activeController = null;
      }
    }
  }

  function handleInput(action) {
    setError(action, "");
    hideNotice(action);
  }

  function openQueryDialog() {
    if (activeController || elements.queryDialog.open) {
      return;
    }
    elements.queryForm.reset();
    setError("query", "");
    hideNotice("query");
    setLoading("query", false);
    elements.queryDialog.showModal();
    window.setTimeout(() => elements.queryInput.focus(), 0);
  }

  function closeQueryDialog() {
    if (!activeController && elements.queryDialog.open) {
      elements.queryDialog.close();
    }
  }

  elements.input.addEventListener("input", () => handleInput("verify"));
  elements.queryInput.addEventListener("input", () => handleInput("query"));
  elements.form.addEventListener("submit", (event) => handleSubmit(event, "verify"));
  elements.queryForm.addEventListener("submit", (event) => handleSubmit(event, "query"));
  elements.navRecharge.addEventListener("click", (event) => {
    if (activeController) {
      event.preventDefault();
    }
  });
  elements.navQuery.addEventListener("click", () => {
    openQueryDialog();
  });
  elements.queryClose.addEventListener("click", closeQueryDialog);
  elements.queryDialog.addEventListener("cancel", (event) => {
    if (activeController) {
      event.preventDefault();
    }
  });
  window.addEventListener("pagehide", () => activeController?.abort(), { once: true });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
      activeController = null;
      setLoading("verify", false);
      setLoading("query", false);
      hideNotice("verify");
      hideNotice("query");
      closeQueryDialog();
    }
  });
  setLoading("verify", false);
  setLoading("query", false);
  setError("verify", "");
  setError("query", "");
  hideNotice("verify");
  hideNotice("query");
})();
