(() => {
  const sources = window.__REVIEW_SOURCES__ || {};
  const labels = { fundamentals: "前端八股", react: "React 生态", handwritten: "手写题", algorithm: "算法题", output: "输出题" };
  const fundamentalModules = ["Vue.js", "React", "JavaScript", "CSS", "浏览器 & 网络", "工程化", "TypeScript", "性能优化", "AI相关"];
  const storageKey = "fe-review-archive-v1";
  const state = loadState();
  const libraries = Object.fromEntries(Object.entries(sources).map(([key, source]) => [key, parseSource(key, source)]));
  if (libraries.react && libraries.fundamentals) {
    libraries.react.questions.forEach(question => {
      question.category = "React";
      question.searchText = normalize(`${question.title} ${question.category} ${question.body}`);
    });
    const reactInsertIndex = libraries.fundamentals.questions.findIndex(question => question.category !== "Vue.js");
    libraries.fundamentals.questions.splice(reactInsertIndex < 0 ? libraries.fundamentals.questions.length : reactInsertIndex, 0, ...libraries.react.questions);
    libraries.fundamentals.subtitle = "Vue · React · JavaScript · CSS · 浏览器 · 工程化 · TypeScript · 性能 · AI";
    delete libraries.react;
  }
  const allQuestions = Object.values(libraries).flatMap(item => item.questions);
  let currentView = "dashboard";
  let currentQuestionId = allQuestions[0]?.id || "";
  let listFilter = "all";
  let moduleFilter = "all";
  let searchQuery = "";
  let toastTimer;
  let searchTimer;
  let searchRedirected = false;

  const dashboardView = document.querySelector("#dashboardView");
  const libraryView = document.querySelector("#libraryView");
  const searchInput = document.querySelector("#globalSearch");
  const sidebar = document.querySelector("#sidebar");
  const appShell = document.querySelector(".app-shell");
  const sidebarCollapse = document.querySelector("#sidebarCollapse");
  const mobileMenu = document.querySelector("#mobileMenu");

  reconcileState();
  initializeVisit();
  applyThemeState();
  applySidebarState();
  bindGlobalEvents();
  renderDashboard();
  updateStreak();

  function loadState() {
    const defaults = { theme: "light", favorites: [], levels: {}, recent: [], quizMode: false, visits: [], sidebarCollapsed: false };
    try { return { ...defaults, ...JSON.parse(localStorage.getItem(storageKey) || "{}"), quizMode: false }; }
    catch { return defaults; }
  }

  function saveState() {
    try { localStorage.setItem(storageKey, JSON.stringify(state)); }
    catch {}
  }

  function reconcileState() {
    const validIds = new Set(allQuestions.map(question => question.id));
    state.favorites = [...new Set(Array.isArray(state.favorites) ? state.favorites.filter(id => validIds.has(id)) : [])];
    state.recent = [...new Set(Array.isArray(state.recent) ? state.recent.filter(id => validIds.has(id)) : [])].slice(0, 20);
    state.levels = Object.fromEntries(Object.entries(state.levels || {}).filter(([id, level]) => validIds.has(id) && [0, 1, 2].includes(Number(level))));
    state.visits = Array.isArray(state.visits) ? [...new Set(state.visits.filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day)))].slice(-120) : [];
    state.theme = state.theme === "dark" ? "dark" : "light";
    state.sidebarCollapsed = Boolean(state.sidebarCollapsed);
    saveState();
  }

  function initializeVisit() {
    const today = localDateKey(new Date());
    state.visits = [...new Set([...(state.visits || []), today])].slice(-120);
    saveState();
  }

  function parseSource(key, source) {
    const lines = source.content.replace(/^---[\s\S]*?---\s*/, "").split(/\r?\n/);
    const targetLevel = Number(source.headingLevel);
    const questions = [];
    let category = source.title;
    let current = null;
    const categoryLevel = key === "algorithm" ? 1 : Math.max(1, targetLevel - 1);

    for (const line of lines) {
      const match = line.match(/^(#{1,6})\s+(.+)$/);
      if (match) {
        const level = match[1].length;
        const title = cleanTitle(match[2]);
        if (level === categoryLevel && level < targetLevel) {
          if (key !== "fundamentals" || fundamentalModules.includes(title)) category = title;
        }
        if (level === targetLevel && isQuestionHeading(key, title)) {
          if (current) questions.push(current);
          current = { id: `${key}-${questions.length + 1}`, source: key, category, title, bodyLines: [] };
          continue;
        }
      }
      if (current) current.bodyLines.push(line);
    }
    if (current) questions.push(current);
    questions.forEach((question, index) => {
      question.index = index + 1;
      question.body = question.bodyLines.join("\n").replace(/\n---\s*$/g, "").trim();
      question.searchText = normalize(`${question.title} ${question.category} ${question.body}`);
      delete question.bodyLines;
    });
    return { ...source, questions };
  }

  function isQuestionHeading(key, title) {
    if (key === "output") return /^典型题\s*\d+/.test(title);
    return /^\d+(?:\.\d+)?[.、\s]/.test(title);
  }

  function cleanTitle(value) { return value.replace(/\s*⭐+|\s*🔥+/g, " ").replace(/\s+/g, " ").trim(); }
  function normalize(value) { return value.toLowerCase().replace(/\s+/g, ""); }
  function escapeHtml(value = "") { return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

  function bindGlobalEvents() {
    document.querySelectorAll(".nav-item").forEach(button => button.addEventListener("click", () => openLibrary(button.dataset.view)));
    document.querySelector("#randomButton").addEventListener("click", openRandomQuestion);
    document.querySelector("#themeButton").addEventListener("click", toggleTheme);
    mobileMenu.addEventListener("click", toggleMobileSidebar);
    sidebarCollapse.addEventListener("click", toggleSidebar);
    searchInput.addEventListener("input", event => {
      const wasSearching = Boolean(searchQuery);
      searchQuery = event.target.value.trim();
      if (!wasSearching && searchQuery) { listFilter = "all"; state.quizMode = false; saveState(); }
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        if (searchQuery && currentView === "dashboard") { searchRedirected = true; switchView("fundamentals", false); }
        else if (!searchQuery && searchRedirected) { searchRedirected = false; switchView("dashboard", true); }
        else if (currentView !== "dashboard") renderLibrary();
      }, 150);
    });
    document.addEventListener("click", event => {
      if (sidebar.classList.contains("open") && !sidebar.contains(event.target) && !mobileMenu.contains(event.target)) closeMobileSidebar();
    });
    document.addEventListener("keydown", event => {
      const interactive = isInteractiveElement(document.activeElement);
      if (event.key === "/" && !interactive) { event.preventDefault(); searchInput.focus(); }
      if (event.key === "Escape") { clearTimeout(searchTimer); searchInput.value = ""; searchQuery = ""; searchInput.blur(); closeMobileSidebar(); if (searchRedirected) { searchRedirected = false; switchView("dashboard", true); } else if (currentView !== "dashboard") renderLibrary(); }
      if (["ArrowDown", "ArrowUp"].includes(event.key) && currentView !== "dashboard" && !interactive) {
        event.preventDefault(); navigateQuestion(event.key === "ArrowDown" ? 1 : -1);
      }
      if (event.code === "Space" && state.quizMode && !interactive) {
        event.preventDefault(); document.querySelector(".answer")?.classList.toggle("blurred");
      }
    });
  }

  function isInteractiveElement(element) { return Boolean(element?.closest?.("input, textarea, button, select, a, [contenteditable='true']")); }

  function openLibrary(view) {
    searchRedirected = false;
    searchQuery = "";
    searchInput.value = "";
    listFilter = "all";
    moduleFilter = "all";
    state.quizMode = false;
    saveState();
    switchView(view, false);
  }

  function toggleMobileSidebar() {
    const isOpen = sidebar.classList.toggle("open");
    mobileMenu.setAttribute("aria-expanded", String(isOpen));
    mobileMenu.setAttribute("aria-label", isOpen ? "关闭菜单" : "打开菜单");
  }

  function closeMobileSidebar() {
    sidebar.classList.remove("open");
    mobileMenu.setAttribute("aria-expanded", "false");
    mobileMenu.setAttribute("aria-label", "打开菜单");
  }

  function toggleSidebar() {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    saveState();
    applySidebarState();
  }

  function applySidebarState() {
    const collapsed = Boolean(state.sidebarCollapsed);
    appShell.classList.toggle("sidebar-collapsed", collapsed);
    sidebarCollapse.textContent = collapsed ? "›" : "‹";
    sidebarCollapse.setAttribute("aria-expanded", String(!collapsed));
    sidebarCollapse.setAttribute("aria-label", collapsed ? "展开侧边栏" : "折叠侧边栏");
    sidebarCollapse.title = collapsed ? "展开侧边栏" : "折叠侧边栏";
  }

  function switchView(view, clearSearch = true) {
    currentView = view;
    if (clearSearch && view === "dashboard") { searchQuery = ""; searchInput.value = ""; }
    document.querySelectorAll(".nav-item").forEach(item => item.classList.toggle("active", item.dataset.view === view));
    dashboardView.classList.toggle("active", view === "dashboard");
    libraryView.classList.toggle("active", view !== "dashboard");
    closeMobileSidebar();
    if (view === "dashboard") renderDashboard(); else renderLibrary();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderDashboard() {
    const mastered = allQuestions.filter(question => getLevel(question.id) === 2).length;
    const inProgress = allQuestions.filter(question => getLevel(question.id) === 1).length;
    const favoriteCount = state.favorites.length;
    const completion = allQuestions.length ? Math.round(mastered / allQuestions.length * 100) : 0;
    const recent = state.recent.map(id => findQuestion(id)).filter(Boolean).slice(0, 6);

    dashboardView.innerHTML = `
      <div class="hero">
        <div class="hero-kicker">PERSONAL REVIEW SYSTEM / 2026</div>
        <h2>把零散知识，整理成<br /><em>随时可调用</em>的答案。</h2>
        <p>面向前端面试的个人复习工作台。覆盖基础八股、React 生态、手写实现、CodeTop 高频算法与事件循环输出题，记录每一道题的掌握状态。</p>
      </div>
      <div class="stat-grid">
        ${statCard("题库总量", allQuestions.length, "道题")}
        ${statCard("已经掌握", mastered, `完成 ${completion}%`)}
        ${statCard("复习进行中", inProgress, "继续保持")}
        ${statCard("重点收藏", favoriteCount, "待强化")}
      </div>
      <div class="section-head"><h3>题库档案</h3><p>SELECT A COLLECTION</p></div>
      <div class="collection-grid">
        ${Object.entries(libraries).map(([key, library], index) => collectionCard(key, library, index + 1)).join("")}
      </div>
      <div class="section-head"><h3>最近复习</h3><p>LOCAL HISTORY / ${recent.length}</p></div>
      ${recent.length ? `<div class="recent-list">${recent.map((question, index) => `
        <button type="button" class="recent-item" data-open="${question.id}"><span class="recent-index">0${index + 1}</span><span class="recent-title">${escapeHtml(question.title)}</span><span class="recent-meta">${labels[question.source]} · ${levelLabel(getLevel(question.id))}</span></button>
      `).join("")}</div>` : `<div class="empty-state"><strong>还没有复习记录</strong><p>从任意题库打开一道题，复习轨迹会出现在这里。</p></div>`}
    `;
    dashboardView.querySelectorAll("[data-library]").forEach(card => card.addEventListener("click", () => openLibrary(card.dataset.library)));
    dashboardView.querySelectorAll("[data-open]").forEach(item => item.addEventListener("click", () => openQuestion(item.dataset.open)));
  }

  function statCard(label, value, suffix) { return `<article class="stat-card"><small>${label}</small><strong>${value}<span> ${suffix}</span></strong></article>`; }
  function collectionCard(key, library, index) {
    const mastered = library.questions.filter(question => getLevel(question.id) === 2).length;
    const percent = library.questions.length ? Math.round(mastered / library.questions.length * 100) : 0;
    return `<button type="button" class="collection-card" data-library="${key}" data-index="0${index}"><span class="tag">${labels[key]}</span><span class="card-title">${escapeHtml(library.title)}</span><span class="card-description">${escapeHtml(library.subtitle)}</span><span class="card-footer">${mastered} / ${library.questions.length} 已掌握<span class="progress-rail"><i style="width:${percent}%"></i></span></span></button>`;
  }

  function renderLibrary() {
    const isFavorites = currentView === "favorites";
    const isSearching = Boolean(searchQuery);
    const library = isSearching
      ? { title: "全局搜索", subtitle: `跨全部题库检索“${searchQuery}”`, questions: allQuestions }
      : isFavorites
        ? { title: "我的收藏", subtitle: "集中复习标记过的重点与薄弱项", questions: allQuestions.filter(q => state.favorites.includes(q.id)) }
        : libraries[currentView];
    if (!library) return;
    const questions = filterQuestions(library.questions);
    if (!questions.some(question => question.id === currentQuestionId)) currentQuestionId = questions[0]?.id || "";
    const activeQuestion = questions.find(question => question.id === currentQuestionId) || questions[0];

    libraryView.innerHTML = `
      <div class="library-header">
        <div><div class="eyebrow">${isSearching ? "GLOBAL SEARCH" : isFavorites ? "FOCUS COLLECTION" : "QUESTION LIBRARY"}</div><h2>${escapeHtml(library.title)}</h2><p>${escapeHtml(library.subtitle)}</p></div>
        <div class="library-count"><strong>${questions.length}</strong><span>当前结果 / 道题</span></div>
      </div>
      <div class="library-layout">
        <aside class="question-panel">
          ${currentView === "fundamentals" && !isSearching ? moduleFilterMarkup(library.questions) : ""}
          <div class="filter-row">
            ${filterButton("all", "全部")}${filterButton("learning", "复习中")}${filterButton("unmastered", "未掌握")}${filterButton("favorite", "已收藏")}
          </div>
          <div class="question-list">${questions.length ? questions.map(questionButton).join("") : `<div class="empty-state"><strong>没有匹配题目</strong><p>尝试清空搜索词或切换筛选条件。</p></div>`}</div>
        </aside>
        <div class="reader-slot">${activeQuestion ? readerMarkup(activeQuestion) : `<div class="empty-state"><strong>暂无内容</strong><p>这里还没有符合条件的题目。</p></div>`}</div>
      </div>
    `;
    bindLibraryEvents();
  }

  function renderReader() {
    const activeQuestion = findQuestion(currentQuestionId);
    const slot = libraryView.querySelector(".reader-slot");
    if (!slot) return;
    slot.innerHTML = activeQuestion ? readerMarkup(activeQuestion) : `<div class="empty-state"><strong>暂无内容</strong><p>这里还没有符合条件的题目。</p></div>`;
    bindReaderEvents();
  }

  function filterQuestions(base) {
    return base.filter(question => {
      const matchesSearch = !searchQuery || question.searchText.includes(normalize(searchQuery));
      const level = getLevel(question.id);
      const matchesFilter = listFilter === "all" || (listFilter === "learning" && level === 1) || (listFilter === "unmastered" && level === 0) || (listFilter === "favorite" && state.favorites.includes(question.id));
      const matchesModule = currentView !== "fundamentals" || searchQuery || moduleFilter === "all" || question.category === moduleFilter;
      return matchesSearch && matchesFilter && matchesModule;
    });
  }

  function filterButton(value, label) { return `<button class="filter-chip ${listFilter === value ? "active" : ""}" data-filter="${value}">${label}</button>`; }
  function moduleFilterMarkup(questions) {
    const modules = [...new Set(questions.map(question => question.category))];
    return `<div class="module-filter"><span>知识模块</span><div class="module-row"><button class="module-chip ${moduleFilter === "all" ? "active" : ""}" data-module="all">全部</button>${modules.map(module => `<button class="module-chip ${moduleFilter === module ? "active" : ""}" data-module="${escapeHtml(module)}">${escapeHtml(module)}</button>`).join("")}</div></div>`;
  }
  function questionButton(question) {
    const favorite = state.favorites.includes(question.id) ? "★" : "";
    return `<button class="question-button ${question.id === currentQuestionId ? "active" : ""}" data-question="${question.id}"><strong>${escapeHtml(question.title)}</strong><span><i>${escapeHtml(question.category)}</i><i>${favorite} ${levelLabel(getLevel(question.id))}</i></span></button>`;
  }

  function readerMarkup(question) {
    const favorite = state.favorites.includes(question.id);
    const level = getLevel(question.id);
    return `<article class="reader">
      <div class="reader-toolbar">
        <button data-action="favorite" class="${favorite ? "active" : ""}">${favorite ? "★ 已收藏" : "☆ 收藏"}</button>
        <div class="spacer"></div>
        <button data-action="quiz" class="${state.quizMode ? "active" : ""}">${state.quizMode ? "退出背题" : "背题模式"}</button>
        <button data-action="copy">复制答案</button>
      </div>
      <div class="reader-content">
        <section class="mastery-panel level-${level}" aria-label="本题掌握度">
          <div class="mastery-copy">
            <span>本题掌握度</span>
            <strong>${levelLabel(level)}</strong>
            <small>${levelDescription(level)}</small>
          </div>
          <div class="mastery-options" role="group" aria-label="选择掌握状态">
            ${masteryButton(0, "○", "未掌握", "还不能独立回答", level)}
            ${masteryButton(1, "◐", "复习中", "能回答但不熟练", level)}
            ${masteryButton(2, "✓", "已掌握", "可以完整讲清楚", level)}
          </div>
        </section>
        <div class="question-no">${labels[question.source]} / ${escapeHtml(question.category)} / NO.${String(question.index).padStart(3, "0")}</div>
        <h1>${escapeHtml(question.title)}</h1>
        <div class="answer ${state.quizMode ? "blurred" : ""}" title="背题模式下按空格显示或隐藏答案">${markdownToHtml(question.body)}</div>
      </div>
    </article>`;
  }

  function bindLibraryEvents() {
    libraryView.querySelectorAll("[data-filter]").forEach(button => button.addEventListener("click", () => { listFilter = button.dataset.filter; renderLibrary(); }));
    libraryView.querySelectorAll("[data-module]").forEach(button => button.addEventListener("click", () => { moduleFilter = button.dataset.module; renderLibrary(); }));
    libraryView.querySelectorAll("[data-question]").forEach(button => button.addEventListener("click", () => selectQuestion(button.dataset.question)));
    bindReaderEvents();
  }

  function bindReaderEvents() {
    libraryView.querySelector('[data-action="favorite"]')?.addEventListener("click", toggleFavorite);
    libraryView.querySelectorAll("[data-level]").forEach(button => button.addEventListener("click", () => setLevel(Number(button.dataset.level))));
    libraryView.querySelector('[data-action="quiz"]')?.addEventListener("click", () => { state.quizMode = !state.quizMode; saveState(); renderReader(); showToast(state.quizMode ? "背题模式：按空格切换答案" : "已退出背题模式"); });
    libraryView.querySelector('[data-action="copy"]')?.addEventListener("click", copyCurrentAnswer);
  }

  function rerenderKeepScroll(questionId) {
    const panel = libraryView.querySelector(".question-panel");
    const panelScrollTop = panel ? panel.scrollTop : 0;
    const reader = libraryView.querySelector(".reader");
    const readerOffset = reader ? reader.getBoundingClientRect().top : null;
    renderLibrary();
    const newPanel = libraryView.querySelector(".question-panel");
    if (newPanel) {
      if (panelScrollTop) newPanel.scrollTop = panelScrollTop;
      const target = newPanel.querySelector(`[data-question="${questionId || currentQuestionId}"]`);
      if (target) {
        const panelRect = newPanel.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();
        if (targetRect.top < panelRect.top || targetRect.bottom > panelRect.bottom) {
          newPanel.scrollTop += targetRect.top - panelRect.top - (panelRect.height - targetRect.height) / 2;
        }
      }
    }
    if (readerOffset !== null) {
      const newReader = libraryView.querySelector(".reader");
      if (newReader) window.scrollBy({ top: newReader.getBoundingClientRect().top - readerOffset });
    }
  }

  function selectQuestion(id) {
    const panel = libraryView.querySelector(".question-panel");
    const singleColumn = panel ? getComputedStyle(panel).position !== "sticky" : false;
    currentQuestionId = id;
    state.quizMode = false;
    saveState();
    rememberRecent(id);
    rerenderKeepScroll(id);
    if (singleColumn) document.querySelector(".reader")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function openQuestion(id, enableQuizMode = false) {
    const question = findQuestion(id);
    if (!question) return;
    currentQuestionId = id;
    state.quizMode = enableQuizMode;
    saveState();
    rememberRecent(id);
    if (question.source === "fundamentals" || question.source === "react") moduleFilter = question.category;
    switchView(question.source === "react" ? "fundamentals" : question.source);
  }
  function findQuestion(id) { return allQuestions.find(question => question.id === id); }
  function rememberRecent(id) { state.recent = [id, ...state.recent.filter(item => item !== id)].slice(0, 20); saveState(); }
  function getLevel(id) { return Number(state.levels[id] || 0); }
  function levelLabel(level) { return ["未掌握", "复习中", "已掌握"][level] || "未掌握"; }
  function levelDescription(level) { return ["建议先阅读答案，再尝试脱稿复述。", "建议开启背题模式，检查遗漏的关键点。", "你已经可以不看答案完整讲清楚这道题。"][level]; }
  function masteryButton(value, icon, label, description, activeLevel) { return `<button class="mastery-option mastery-${value} ${value === activeLevel ? "active" : ""}" data-level="${value}" aria-pressed="${value === activeLevel}"><b>${icon}</b><span><strong>${label}</strong><small>${description}</small></span></button>`; }
  function setLevel(level) { state.levels[currentQuestionId] = level; saveState(); renderReader(); syncListState(); showToast(`已标记为：${levelLabel(level)}`); }
  function toggleFavorite() { state.favorites = state.favorites.includes(currentQuestionId) ? state.favorites.filter(id => id !== currentQuestionId) : [currentQuestionId, ...state.favorites]; saveState(); renderReader(); syncListState(); showToast(state.favorites.includes(currentQuestionId) ? "已加入收藏" : "已取消收藏"); }

  function syncListState() {
    const button = libraryView.querySelector(`[data-question="${currentQuestionId}"]`);
    if (!button) return;
    const favorite = state.favorites.includes(currentQuestionId) ? "★" : "";
    button.querySelector("span").innerHTML = `<i>${escapeHtml(findQuestion(currentQuestionId)?.category || "")}</i><i>${favorite} ${levelLabel(getLevel(currentQuestionId))}</i>`;
  }

  function openRandomQuestion() {
    const pool = allQuestions.filter(question => getLevel(question.id) < 2);
    const source = pool.length ? pool : allQuestions;
    const candidates = source.length > 1 ? source.filter(question => question.id !== currentQuestionId) : source;
    const question = candidates[Math.floor(Math.random() * candidates.length)];
    if (question) {
      openQuestion(question.id, true);
      showToast("已随机抽题，答案已隐藏");
    }
  }

  function navigateQuestion(step) {
    const library = currentView === "favorites" ? { questions: allQuestions.filter(q => state.favorites.includes(q.id)) } : libraries[currentView];
    const questions = filterQuestions(library?.questions || []);
    const index = questions.findIndex(question => question.id === currentQuestionId);
    const next = questions[(index + step + questions.length) % questions.length];
    if (next) selectQuestion(next.id);
  }

  function toggleTheme() { state.theme = state.theme === "dark" ? "light" : "dark"; applyThemeState(); saveState(); }
  function applyThemeState() {
    document.documentElement.dataset.theme = state.theme;
    const themeButton = document.querySelector("#themeButton");
    const nextTheme = state.theme === "dark" ? "浅色" : "深色";
    themeButton.setAttribute("aria-label", `切换为${nextTheme}主题`);
    themeButton.title = `切换为${nextTheme}主题`;
  }
  async function copyCurrentAnswer() {
    const question = findQuestion(currentQuestionId);
    if (!question) return;
    const text = `${question.title}\n\n${question.body}`;
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else fallbackCopy(text);
      ok = true;
    } catch {
      try { fallbackCopy(text); ok = true; }
      catch { showToast("复制失败，请手动选择文本"); }
    }
    if (ok) {
      showToast("答案已复制");
      const button = libraryView.querySelector('[data-action="copy"]');
      if (button) {
        button.classList.add("active");
        button.textContent = "已复制 ✓";
        setTimeout(() => { button.classList.remove("active"); button.textContent = "复制答案"; }, 1200);
      }
    }
  }

  function fallbackCopy(text) {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    try {
      textarea.select();
      if (!document.execCommand?.("copy")) throw new Error("Copy failed");
    } finally {
      textarea.remove();
    }
  }

  function updateStreak() {
    const days = new Set(state.visits);
    let streak = 0;
    const cursor = new Date();
    if (!days.has(localDateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
    while (days.has(localDateKey(cursor))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    document.querySelector("#streakDays").textContent = streak;
  }

  function localDateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function showToast(message) {
    const toast = document.querySelector("#toast");
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 1800);
  }

  function markdownToHtml(markdown) {
    const codeBlocks = [];
    let text = markdown.replace(/```([^\n]*)\n([\s\S]*?)```/g, (_, language, code) => {
      const token = `@@CODEBLOCK_${codeBlocks.length}@@`;
      codeBlocks.push(`<pre data-language="${escapeHtml(language.trim() || "code")}"><code>${escapeHtml(code.replace(/\n$/, ""))}</code></pre>`);
      return token;
    });
    const lines = text.split(/\r?\n/);
    const out = [];
    let listType = "";
    let tableRows = [];

    const closeList = () => { if (listType) { out.push(`</${listType}>`); listType = ""; } };
    const flushTable = () => {
      if (!tableRows.length) return;
      const rows = tableRows.filter(row => !/^\|?\s*:?-+/.test(row.replace(/\|/g, "|")));
      if (rows.length) {
        const cells = rows.map(row => row.replace(/^\||\|$/g, "").split("|").map(cell => inlineMarkdown(cell.trim())));
        out.push(`<table><thead><tr>${cells[0].map(cell => `<th>${cell}</th>`).join("")}</tr></thead><tbody>${cells.slice(1).map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
      }
      tableRows = [];
    };

    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const trimmed = line.trim();
      if (trimmed.includes("|") && lines[index + 1]?.trim().match(/^\|?\s*:?-{3,}/)) { closeList(); tableRows.push(trimmed, lines[index + 1].trim()); index += 1; continue; }
      if (tableRows.length && trimmed.includes("|")) { tableRows.push(trimmed); continue; }
      flushTable();
      if (!trimmed) { closeList(); continue; }
      if (/^@@CODEBLOCK_\d+@@$/.test(trimmed)) { closeList(); out.push(trimmed); continue; }
      if (/^---+$/.test(trimmed)) { closeList(); out.push("<hr>"); continue; }
      const heading = trimmed.match(/^(#{2,6})\s+(.+)$/);
      if (heading) { closeList(); const level = Math.min(4, heading[1].length); out.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`); continue; }
      if (/^>\s?/.test(trimmed)) { closeList(); out.push(`<blockquote>${inlineMarkdown(trimmed.replace(/^>\s?/, ""))}</blockquote>`); continue; }
      const unordered = trimmed.match(/^[-*+]\s+(.+)$/);
      const ordered = trimmed.match(/^\d+[.)]\s+(.+)$/);
      if (unordered || ordered) {
        const wanted = unordered ? "ul" : "ol";
        if (listType !== wanted) { closeList(); out.push(`<${wanted}>`); listType = wanted; }
        out.push(`<li>${inlineMarkdown((unordered || ordered)[1])}</li>`);
        continue;
      }
      closeList(); out.push(`<p>${inlineMarkdown(trimmed)}</p>`);
    }
    closeList(); flushTable();
    return out.join("\n").replace(/@@CODEBLOCK_(\d+)@@/g, (_, index) => codeBlocks[Number(index)]);
  }

  function inlineMarkdown(value) {
    return escapeHtml(value)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  }
})();
