(() => {
  "use strict";

  const STORAGE = {
    transactions: "ruble-wallet:transactions",
    categories: "ruble-wallet:categories"
  };

  const DEFAULT_CATEGORIES = [
    "Еда",
    "Транспорт",
    "Жилье",
    "Здоровье",
    "Развлечения",
    "Покупки",
    "Другое"
  ];

  const CATEGORY_COLORS = [
    "#2d7c58",
    "#bf5148",
    "#d79b32",
    "#52706a",
    "#8b6f47",
    "#7b5874",
    "#536c3f",
    "#b8663d"
  ];

  const state = {
    activeTab: "home",
    transactionType: "expense",
    statsRange: "month",
    transactions: loadTransactions(),
    categories: loadCategories(),
    customStart: startOfMonthIso(),
    customEnd: todayIso()
  };

  const moneyFormatter = new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    maximumFractionDigits: 0
  });

  const els = {
    views: [...document.querySelectorAll("[data-view]")],
    tabButtons: [...document.querySelectorAll("[data-tab]")],
    openAddButtons: [...document.querySelectorAll("[data-open-add]")],
    balanceValue: document.querySelector("#balanceValue"),
    incomeTotal: document.querySelector("#incomeTotal"),
    expenseTotal: document.querySelector("#expenseTotal"),
    transactionList: document.querySelector("#transactionList"),
    form: document.querySelector("#transactionForm"),
    typeButtons: [...document.querySelectorAll("[data-type]")],
    amountInput: document.querySelector("#amountInput"),
    dateInput: document.querySelector("#dateInput"),
    categorySection: document.querySelector("#categorySection"),
    categorySelect: document.querySelector("#categorySelect"),
    categoryInput: document.querySelector("#categoryInput"),
    addCategoryButton: document.querySelector("#addCategoryButton"),
    noteInput: document.querySelector("#noteInput"),
    formMessage: document.querySelector("#formMessage"),
    rangeButtons: [...document.querySelectorAll("[data-range]")],
    customRange: document.querySelector("#customRange"),
    startDateInput: document.querySelector("#startDateInput"),
    endDateInput: document.querySelector("#endDateInput"),
    statsTotal: document.querySelector("#statsTotal"),
    breakdownList: document.querySelector("#breakdownList")
  };

  init();

  function init() {
    els.dateInput.value = todayIso();
    els.startDateInput.value = state.customStart;
    els.endDateInput.value = state.customEnd;

    bindEvents();
    renderAll();
    registerServiceWorker();
  }

  function bindEvents() {
    els.tabButtons.forEach((button) => {
      button.addEventListener("click", () => setTab(button.dataset.tab));
    });

    els.openAddButtons.forEach((button) => {
      button.addEventListener("click", () => setTab("add"));
    });

    els.typeButtons.forEach((button) => {
      button.addEventListener("click", () => setTransactionType(button.dataset.type));
    });

    els.rangeButtons.forEach((button) => {
      button.addEventListener("click", () => {
        state.statsRange = button.dataset.range;
        renderStats();
      });
    });

    els.addCategoryButton.addEventListener("click", addCustomCategory);
    els.categoryInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        addCustomCategory();
      }
    });

    els.form.addEventListener("submit", handleSubmit);

    els.transactionList.addEventListener("click", (event) => {
      const button = event.target.closest("[data-delete-id]");
      if (!button) return;
      deleteTransaction(button.dataset.deleteId);
    });

    els.startDateInput.addEventListener("change", () => {
      state.customStart = els.startDateInput.value;
      renderStats();
    });

    els.endDateInput.addEventListener("change", () => {
      state.customEnd = els.endDateInput.value;
      renderStats();
    });
  }

  function loadTransactions() {
    const saved = readJson(STORAGE.transactions, []);
    if (!Array.isArray(saved)) return [];

    return saved.filter((item) => {
      return item
        && ["income", "expense"].includes(item.type)
        && Number(item.amount) > 0
        && typeof item.date === "string";
    });
  }

  function loadCategories() {
    const saved = readJson(STORAGE.categories, DEFAULT_CATEGORIES);
    const categories = Array.isArray(saved) ? saved : DEFAULT_CATEGORIES;
    const cleaned = categories
      .map((category) => String(category).trim())
      .filter(Boolean);

    return unique([...DEFAULT_CATEGORIES, ...cleaned]);
  }

  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  function renderAll() {
    renderTabs();
    renderCategories();
    renderHome();
    renderFormType();
    renderStats();
  }

  function setTab(tab) {
    state.activeTab = tab;
    renderTabs();
    if (tab === "stats") renderStats();
    if (tab === "add") els.amountInput.focus();
  }

  function renderTabs() {
    els.views.forEach((view) => {
      view.classList.toggle("is-active", view.dataset.view === state.activeTab);
    });

    els.tabButtons.forEach((button) => {
      const active = button.dataset.tab === state.activeTab;
      button.classList.toggle("is-active", active);
      if (active) {
        button.setAttribute("aria-current", "page");
      } else {
        button.removeAttribute("aria-current");
      }
    });
  }

  function renderHome() {
    const totals = getTotals(state.transactions);
    els.balanceValue.textContent = formatMoney(totals.balance);
    els.incomeTotal.textContent = formatMoney(totals.income);
    els.expenseTotal.textContent = formatMoney(totals.expense);

    if (state.transactions.length === 0) {
      els.transactionList.innerHTML = `
        <div class="empty-state">
          <strong>Операций пока нет</strong>
          <span>Добавьте доход или расход.</span>
        </div>
      `;
      return;
    }

    const recent = [...state.transactions]
      .sort((a, b) => {
        const dateDiff = parseDate(b.date) - parseDate(a.date);
        if (dateDiff !== 0) return dateDiff;
        return String(b.createdAt).localeCompare(String(a.createdAt));
      })
      .slice(0, 20);

    els.transactionList.innerHTML = recent.map(renderTransaction).join("");
  }

  function renderTransaction(transaction) {
    const isIncome = transaction.type === "income";
    const sign = isIncome ? "+" : "-";
    const note = transaction.note ? ` · ${escapeHtml(transaction.note)}` : "";
    const title = isIncome ? "Доход" : escapeHtml(transaction.category);
    const date = formatDate(transaction.date);

    return `
      <article class="transaction-row ${isIncome ? "income" : "expense"}">
        <div class="transaction-mark" aria-hidden="true">${sign}</div>
        <div class="transaction-main">
          <p class="transaction-title">${title}</p>
          <p class="transaction-meta">${date}${note}</p>
        </div>
        <div class="transaction-amount">
          <strong>${sign}${formatMoney(transaction.amount)}</strong>
        </div>
        <button class="icon-button" type="button" data-delete-id="${transaction.id}" aria-label="Удалить операцию">×</button>
      </article>
    `;
  }

  function getTotals(transactions) {
    return transactions.reduce(
      (totals, transaction) => {
        if (transaction.type === "income") {
          totals.income += Number(transaction.amount);
        } else {
          totals.expense += Number(transaction.amount);
        }
        totals.balance = totals.income - totals.expense;
        return totals;
      },
      { income: 0, expense: 0, balance: 0 }
    );
  }

  function renderCategories() {
    els.categorySelect.innerHTML = state.categories
      .map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`)
      .join("");
  }

  function setTransactionType(type) {
    state.transactionType = type;
    renderFormType();
  }

  function renderFormType() {
    els.typeButtons.forEach((button) => {
      button.classList.toggle("is-active", button.dataset.type === state.transactionType);
    });

    const isExpense = state.transactionType === "expense";
    els.categorySection.hidden = !isExpense;
    els.categorySelect.required = isExpense;
  }

  function handleSubmit(event) {
    event.preventDefault();
    setMessage("");

    const amount = Math.round(Number(els.amountInput.value));
    const date = els.dateInput.value;
    const isExpense = state.transactionType === "expense";
    const category = isExpense ? els.categorySelect.value : "Доход";
    const note = els.noteInput.value.trim();

    if (!Number.isFinite(amount) || amount <= 0) {
      setMessage("Введите сумму больше нуля.");
      els.amountInput.focus();
      return;
    }

    if (!isValidDate(date)) {
      setMessage("Выберите дату операции.");
      els.dateInput.focus();
      return;
    }

    if (isExpense && !category) {
      setMessage("Выберите категорию расхода.");
      els.categorySelect.focus();
      return;
    }

    const transaction = {
      id: createId(),
      type: state.transactionType,
      amount,
      date,
      category,
      note,
      createdAt: new Date().toISOString()
    };

    state.transactions.push(transaction);
    const saved = writeJson(STORAGE.transactions, state.transactions);
    if (!saved) {
      setMessage("Не удалось сохранить данные в браузере.");
      return;
    }

    els.form.reset();
    els.dateInput.value = todayIso();
    state.transactionType = "expense";
    renderAll();
    setMessage("Операция сохранена.", true);
    setTab("home");
  }

  function addCustomCategory() {
    const value = els.categoryInput.value.trim();
    if (!value) {
      setMessage("Введите название категории.");
      els.categoryInput.focus();
      return;
    }

    const exists = state.categories.some((category) => {
      return category.toLocaleLowerCase("ru-RU") === value.toLocaleLowerCase("ru-RU");
    });

    if (exists) {
      els.categorySelect.value = state.categories.find((category) => {
        return category.toLocaleLowerCase("ru-RU") === value.toLocaleLowerCase("ru-RU");
      });
      els.categoryInput.value = "";
      setMessage("Категория уже есть.", true);
      return;
    }

    state.categories.push(value);
    writeJson(STORAGE.categories, state.categories);
    renderCategories();
    els.categorySelect.value = value;
    els.categoryInput.value = "";
    setMessage("Категория добавлена.", true);
  }

  function deleteTransaction(id) {
    state.transactions = state.transactions.filter((transaction) => transaction.id !== id);
    writeJson(STORAGE.transactions, state.transactions);
    renderHome();
    renderStats();
  }

  function renderStats() {
    els.rangeButtons.forEach((button) => {
      button.classList.toggle("is-active", button.dataset.range === state.statsRange);
    });

    const custom = state.statsRange === "custom";
    els.customRange.hidden = !custom;

    const range = getActiveRange();
    if (!range) {
      els.statsTotal.textContent = formatMoney(0);
      els.breakdownList.innerHTML = `
        <div class="empty-state">
          <strong>Проверьте даты</strong>
          <span>Начало периода должно быть не позже конца.</span>
        </div>
      `;
      return;
    }

    const expenses = state.transactions.filter((transaction) => {
      if (transaction.type !== "expense") return false;
      const date = parseDate(transaction.date);
      return date >= range.start && date <= range.end;
    });

    const total = expenses.reduce((sum, transaction) => sum + Number(transaction.amount), 0);
    els.statsTotal.textContent = formatMoney(total);

    if (expenses.length === 0) {
      els.breakdownList.innerHTML = `
        <div class="empty-state">
          <strong>Расходов нет</strong>
          <span>За выбранный период ничего не найдено.</span>
        </div>
      `;
      return;
    }

    const groups = groupExpenses(expenses, total);
    els.breakdownList.innerHTML = groups.map(renderBreakdownRow).join("");
  }

  function getActiveRange() {
    const today = startOfDay(new Date());
    let start;
    let end = today;

    if (state.statsRange === "week") {
      start = addDays(today, -6);
    } else if (state.statsRange === "month") {
      start = new Date(today.getFullYear(), today.getMonth(), 1);
    } else {
      start = parseDate(els.startDateInput.value);
      end = parseDate(els.endDateInput.value);
    }

    if (!start || !end || start > end) return null;
    return { start, end };
  }

  function groupExpenses(expenses, total) {
    const map = new Map();
    expenses.forEach((transaction) => {
      const category = transaction.category || "Другое";
      map.set(category, (map.get(category) || 0) + Number(transaction.amount));
    });

    return [...map.entries()]
      .map(([category, amount]) => ({
        category,
        amount,
        percent: total > 0 ? Math.round((amount / total) * 100) : 0
      }))
      .sort((a, b) => b.amount - a.amount);
  }

  function renderBreakdownRow(item) {
    const color = getCategoryColor(item.category);
    return `
      <article class="breakdown-row">
        <div class="breakdown-top">
          <div>
            <strong>${escapeHtml(item.category)}</strong>
            <p class="breakdown-meta">${item.percent}% расходов</p>
          </div>
          <strong>${formatMoney(item.amount)}</strong>
        </div>
        <div class="breakdown-bar" aria-hidden="true">
          <div class="breakdown-fill" style="width: ${item.percent}%; background: ${color};"></div>
        </div>
      </article>
    `;
  }

  function setMessage(text, success = false) {
    els.formMessage.textContent = text;
    els.formMessage.classList.toggle("success", success);
  }

  function unique(values) {
    return [...new Set(values)];
  }

  function createId() {
    if (crypto && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }

    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function todayIso() {
    return toIsoDate(new Date());
  }

  function startOfMonthIso() {
    const now = new Date();
    return toIsoDate(new Date(now.getFullYear(), now.getMonth(), 1));
  }

  function toIsoDate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function parseDate(value) {
    if (!value) return null;
    const [year, month, day] = value.split("-").map(Number);
    if (!year || !month || !day) return null;
    const date = new Date(year, month - 1, day);
    return Number.isNaN(date.getTime()) ? null : startOfDay(date);
  }

  function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function addDays(date, amount) {
    const copy = new Date(date);
    copy.setDate(copy.getDate() + amount);
    return copy;
  }

  function isValidDate(value) {
    return Boolean(parseDate(value));
  }

  function formatMoney(value) {
    return moneyFormatter.format(Number(value) || 0).replace(/\s/g, " ");
  }

  function formatDate(value) {
    const date = parseDate(value);
    if (!date) return value;
    return new Intl.DateTimeFormat("ru-RU", {
      day: "numeric",
      month: "short"
    }).format(date);
  }

  function getCategoryColor(category) {
    const index = Math.abs(hashString(category)) % CATEGORY_COLORS.length;
    return CATEGORY_COLORS[index];
  }

  function hashString(value) {
    return [...value].reduce((hash, char) => {
      return ((hash << 5) - hash + char.charCodeAt(0)) | 0;
    }, 0);
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;

    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }
})();
