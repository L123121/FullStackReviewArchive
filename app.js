(() => {
  const index = window.__REVIEW_INDEX__ || {};
  const libraryPromises = Object.create(null);
  const loadedKeys = new Set();
  const labels = { fundamentals: "前端八股", backend: "后端八股", handwritten: "手写题", algorithm: "算法题", output: "输出题" };
  const moduleViews = new Set(["fundamentals", "backend"]);
  const storageKey = "fe-review-archive-v1";
  const state = loadState();
  const libraries = Object.fromEntries(Object.entries(index).map(([key, meta]) => [key, {
    ...meta,
    questions: meta.questions.map(question => ({ ...question, body: "", searchText: normalize(`${question.title} ${question.category}`) })),
  }]));
  let allQuestions = Object.values(libraries).flatMap(item => item.questions);
  const questionById = new Map(allQuestions.map(question => [question.id, question]));

  function loadLibrary(key) {
    if (!libraries[key]) return Promise.resolve();
    if (!libraryPromises[key]) {
      libraryPromises[key] = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = `./content-${key}.js`;
        script.onload = () => {
          const data = (window.__REVIEW_BODIES__ || {})[key];
          if (!data) { reject(new Error(`题库数据异常: ${key}`)); return; }
          const byId = new Map(data.questions.map(question => [question.id, question]));
          libraries[key].questions = libraries[key].questions.map(question => {
            const full = byId.get(question.id) || question;
            const merged = { ...full, searchText: normalize(`${full.title} ${full.category} ${full.body}`) };
            questionById.set(merged.id, merged);
            return merged;
          });
          allQuestions = Object.values(libraries).flatMap(item => item.questions);
          if (data.helpers) libraries[key].helpers = data.helpers;
          loadedKeys.add(key);
          resolve();
        };
        script.onerror = () => reject(new Error(`加载题库失败: ${key}`));
        document.head.appendChild(script);
      }).catch(error => { delete libraryPromises[key]; throw error; });
    }
    return libraryPromises[key];
  }

  function loadAllLibraries() {
    return Promise.all(Object.keys(libraries).map(loadLibrary));
  }
  let currentView = "dashboard";
  let viewToken = 0;
  let currentQuestionId = allQuestions[0]?.id || "";
  let listFilter = "all";
  let moduleFilter = "all";
  let searchQuery = "";
  let toastTimer;
  let searchTimer;
  let searchRedirected = false;
  const htmlCache = Object.create(null);

  const dashboardView = document.querySelector("#dashboardView");
  const libraryView = document.querySelector("#libraryView");
  const searchInput = document.querySelector("#globalSearch");
  const sidebar = document.querySelector("#sidebar");
  const appShell = document.querySelector(".app-shell");
  const sidebarCollapse = document.querySelector("#sidebarCollapse");
  const mobileMenu = document.querySelector("#mobileMenu");
  const themeColor = document.querySelector("#themeColor");
  const randomButton = document.querySelector("#randomButton");
  const themeButton = document.querySelector("#themeButton");
  const exportButton = document.querySelector("#exportButton");
  const importButton = document.querySelector("#importButton");
  const importInput = document.querySelector("#importInput");
  const toast = document.querySelector("#toast");

  reconcileState();
  applyThemeState();
  applySidebarState();
  bindGlobalEvents();
  window.addEventListener("popstate", restoreFromHash);
  window.addEventListener("hashchange", restoreFromHash);
  if (parseHash()) {
    restoreFromHash();
  } else if (state.lastView !== "dashboard" && (state.lastView in libraries || state.lastView === "favorites")) {
    currentView = state.lastView;
    if (state.lastQuestionId) currentQuestionId = state.lastQuestionId;
    switchView(currentView);
  } else {
    switchView("dashboard");
  }
  updateStreak();

  function loadState() {
    const defaults = { theme: "light", favorites: [], levels: {}, srs: {}, recent: [], quizMode: false, visits: [], sidebarCollapsed: false, lastView: "dashboard", lastQuestionId: "", idVersion: 3 };
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
      return { ...defaults, ...saved, idVersion: saved.idVersion || 1, quizMode: false };
    } catch { return defaults; }
  }

  function saveState() {
    try { localStorage.setItem(storageKey, JSON.stringify(state)); }
    catch {}
  }

  function legacyIdMap() {
    return window.__REVIEW_LEGACY_IDS__ || {};
  }

  function remapLegacyIds(id, map = legacyIdMap()) { return map[id] || id; }

  function migrateLegacyIds() {
    if (state.idVersion >= 3) return;
    const map = legacyIdMap();
    state.favorites = (Array.isArray(state.favorites) ? state.favorites : []).map(id => remapLegacyIds(id, map));
    state.recent = (Array.isArray(state.recent) ? state.recent : []).map(id => remapLegacyIds(id, map));
    state.levels = Object.fromEntries(Object.entries(state.levels || {}).map(([id, level]) => [remapLegacyIds(id, map), level]));
    state.srs = Object.fromEntries(Object.entries(state.srs && typeof state.srs === "object" ? state.srs : {}).map(([id, item]) => [remapLegacyIds(id, map), item]));
    state.lastQuestionId = remapLegacyIds(state.lastQuestionId || "", map);
    state.idVersion = 3;
  }

  function reconcileState() {
    migrateLegacyIds();
    const validIds = new Set(allQuestions.map(question => question.id));
    state.favorites = [...new Set(Array.isArray(state.favorites) ? state.favorites.filter(id => validIds.has(id)) : [])];
    state.recent = [...new Set(Array.isArray(state.recent) ? state.recent.filter(id => validIds.has(id)) : [])].slice(0, 20);
    state.levels = Object.fromEntries(Object.entries(state.levels || {}).filter(([id, level]) => validIds.has(id) && [0, 1, 2].includes(Number(level))));
    state.srs = Object.fromEntries(Object.entries(state.srs && typeof state.srs === "object" ? state.srs : {})
      .filter(([id, item]) => validIds.has(id) && item && typeof item.due === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.due))
      .map(([id, item]) => [id, { due: item.due, interval: Math.max(0, Number(item.interval) || 0) }]));
    for (const id of Object.keys(state.levels)) {
      if (!state.srs[id]) state.srs[id] = { due: localDateKey(new Date()), interval: 0 };
    }
    state.visits = Array.isArray(state.visits) ? [...new Set(state.visits.filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day)))].slice(-120) : [];
    state.theme = state.theme === "dark" ? "dark" : "light";
    state.sidebarCollapsed = Boolean(state.sidebarCollapsed);
    state.lastView = ["dashboard", "fundamentals", "backend", "handwritten", "algorithm", "output", "favorites"].includes(state.lastView) ? state.lastView : "dashboard";
    state.lastQuestionId = validIds.has(state.lastQuestionId) ? state.lastQuestionId : "";
    saveState();
  }

  function recordVisit() {
    const today = localDateKey(new Date());
    if (state.visits.includes(today)) return;
    state.visits = [...state.visits, today].slice(-120);
    saveState();
    updateStreak();
  }

  function normalize(value) { return value.toLowerCase().replace(/\s+/g, ""); }
  function escapeHtml(value = "") { return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

  function bindGlobalEvents() {
    document.querySelectorAll(".nav-item").forEach(button => button.addEventListener("click", () => openLibrary(button.dataset.view)));
    randomButton.addEventListener("click", openRandomQuestion);
    themeButton.addEventListener("click", toggleTheme);
    mobileMenu.addEventListener("click", toggleMobileSidebar);
    sidebarCollapse.addEventListener("click", toggleSidebar);
    exportButton.addEventListener("click", exportProgress);
    importButton.addEventListener("click", () => importInput.click());
    importInput.addEventListener("change", importProgress);
    searchInput.addEventListener("input", event => {
      const wasSearching = Boolean(searchQuery);
      searchQuery = event.target.value.trim();
      if (!wasSearching && searchQuery) { listFilter = "all"; state.quizMode = false; saveState(); }
      clearTimeout(searchTimer);
      searchTimer = setTimeout(async () => {
        if (searchQuery && currentView === "dashboard") { searchRedirected = true; switchView("fundamentals", false); }
        else if (!searchQuery && searchRedirected) { searchRedirected = false; switchView("dashboard", true); }
        else if (currentView !== "dashboard") {
          try { await ensureLoaded(currentView); }
          catch (error) { showToast(error?.message || "题库加载失败，请刷新重试"); return; }
          renderLibrary();
        }
      }, 150);
    });
    // 事件委托：视图重渲染后无需重新绑定监听器
    dashboardView.addEventListener("click", event => {
      if (!(event.target instanceof Element)) return;
      const card = event.target.closest("[data-library]");
      if (card) { openLibrary(card.dataset.library); return; }
      const moduleLink = event.target.closest("[data-module-source]");
      if (moduleLink) { openModule(moduleLink.dataset.moduleSource, moduleLink.dataset.moduleCategory); return; }
      const recent = event.target.closest("[data-open]");
      if (recent) openQuestion(recent.dataset.open);
    });
    libraryView.addEventListener("click", event => {
      if (!(event.target instanceof Element)) return;
      const target = event.target;
      const copyCode = target.closest("[data-action='copy-code']");
      if (copyCode) { copyCodeBlock(copyCode); return; }
      const filterChip = target.closest("[data-filter]");
      if (filterChip) { listFilter = filterChip.dataset.filter; renderLibrary(); return; }
      const moduleChip = target.closest("[data-module]");
      if (moduleChip) { moduleFilter = moduleChip.dataset.module; renderLibrary(); return; }
      const questionItem = target.closest("[data-question]");
      if (questionItem) { selectQuestion(questionItem.dataset.question); return; }
      const levelOption = target.closest("[data-level]");
      if (levelOption) { setLevel(Number(levelOption.dataset.level)); return; }
      const action = target.closest("[data-action]");
      if (!action) return;
      if (action.dataset.action === "favorite") toggleFavorite();
      else if (action.dataset.action === "quiz") { state.quizMode = !state.quizMode; saveState(); renderReader(); focusReaderTitle(); showToast(state.quizMode ? "背题模式：按空格切换答案" : "已退出背题模式"); }
      else if (action.dataset.action === "copy") copyCurrentAnswer();
    });
    // 悬停预取：鼠标移入导航或题库卡片时提前加载正文分包
    document.addEventListener("pointerover", event => {
      if (!(event.target instanceof Element)) return;
      const hover = event.target;
      const key = hover.closest(".nav-item")?.dataset.view
        || hover.closest("[data-library]")?.dataset.library
        || findQuestion(hover.closest("[data-open]")?.dataset.open || "")?.source;
      if (key && key in libraries) loadLibrary(key).catch(() => {});
    }, { passive: true });
    document.addEventListener("click", event => {
      if (sidebar.classList.contains("open") && !sidebar.contains(event.target) && !mobileMenu.contains(event.target)) closeMobileSidebar();
    });
    document.addEventListener("keydown", event => {
      const interactive = isInteractiveElement(document.activeElement);
      if (event.key === "/" && !interactive) { event.preventDefault(); searchInput.focus(); }
      if (event.key === "Escape") { clearTimeout(searchTimer); searchInput.value = ""; searchQuery = ""; searchInput.blur(); closeMobileSidebar(); if (searchRedirected) { searchRedirected = false; switchView("dashboard", true); } else if (currentView !== "dashboard") { ensureLoaded(currentView).then(renderLibrary).catch(() => showToast("题库加载失败，请刷新重试")); } }
      if (["ArrowDown", "ArrowUp"].includes(event.key) && currentView !== "dashboard" && !interactive) {
        event.preventDefault(); navigateQuestion(event.key === "ArrowDown" ? 1 : -1, true);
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

  function ensureLoaded(view) {
    const needAll = view === "favorites" || Boolean(searchQuery);
    return needAll ? loadAllLibraries() : loadLibrary(view);
  }

  function isViewReady(view) {
    if (view === "favorites") return Object.keys(libraries).every(key => loadedKeys.has(key));
    return loadedKeys.has(view);
  }

  function hashFor(view, questionId) {
    if (view === "dashboard") return "#/dashboard";
    if (questionId) return `#/${view}/${questionId}`;
    return `#/${view}`;
  }

  function syncHash() {
    const target = hashFor(currentView, currentView === "dashboard" ? "" : currentQuestionId);
    if (location.hash !== target) history.pushState(null, "", target);
  }

  function parseHash() {
    const match = location.hash.match(/^#\/([^/]+)(?:\/([^/]+))?/);
    if (!match) return null;
    const view = match[1];
    const id = match[2] || "";
    if (view === "dashboard") return { view: "dashboard", id: "" };
    if (view in libraries || view === "favorites") return { view, id };
    return null;
  }

  async function restoreFromHash() {
    const parsed = parseHash();
    if (!parsed) return;
    if (parsed.view === "dashboard") {
      if (currentView !== "dashboard") switchView("dashboard");
      else renderDashboard();
      return;
    }
    if (currentView !== parsed.view) {
      currentView = parsed.view;
      try {
        await ensureLoaded(parsed.view);
      } catch (error) {
        showToast(error?.message || "题库加载失败，请刷新重试");
        switchView("dashboard");
        return;
      }
      if (parsed.id && findQuestion(parsed.id)) currentQuestionId = parsed.id;
      switchView(parsed.view, false);
    } else if (parsed.id && parsed.id !== currentQuestionId) {
      try {
        await ensureLoaded(parsed.view);
      } catch (error) {
        showToast(error?.message || "题库加载失败，请刷新重试");
        return;
      }
      selectQuestion(parsed.id);
    }
  }

  async function switchView(view, clearSearch = true) {
    const token = ++viewToken;
    currentView = view;
    state.lastView = view;
    saveState();
    if (clearSearch && view === "dashboard") { searchQuery = ""; searchInput.value = ""; }
    document.querySelectorAll(".nav-item").forEach(item => {
      const active = item.dataset.view === view;
      item.classList.toggle("active", active);
      if (active) item.setAttribute("aria-current", "page");
      else item.removeAttribute("aria-current");
    });
    dashboardView.classList.toggle("active", view === "dashboard");
    libraryView.classList.toggle("active", view !== "dashboard");
    closeMobileSidebar();
    if (view === "dashboard") {
      renderDashboard();
    } else {
      if (!isViewReady(view)) libraryView.innerHTML = `<div class="empty-state"><strong>正在加载题库…</strong><p>首次打开需要获取题目正文，请稍候。</p></div>`;
      try {
        await ensureLoaded(view);
      } catch (error) {
        showToast(error?.message || "题库加载失败，请刷新重试");
        switchView("dashboard");
        return;
      }
      if (token !== viewToken) return; // 视图已再次切换,放弃本次渲染
      renderLibrary();
    }
    syncHash();
    window.scrollTo({ top: 0, behavior: preferredScrollBehavior() });
  }

  function renderDashboard() {
    const mastered = allQuestions.filter(question => getLevel(question.id) === 2).length;
    const inProgress = allQuestions.filter(question => getLevel(question.id) === 1).length;
    const favoriteCount = state.favorites.length;
    const due = dueQuestions();
    const duePreview = due.slice(0, 6);
    const weak = weakModules();
    const completion = allQuestions.length ? Math.round(mastered / allQuestions.length * 100) : 0;
    const recent = state.recent.map(id => findQuestion(id)).filter(Boolean).slice(0, 6);
    updateDocumentTitle("");

    dashboardView.innerHTML = `
      <div class="hero">
        <div class="hero-kicker">PERSONAL REVIEW SYSTEM / 2026</div>
        <h2>把零散知识，整理成<br /><em>随时可调用</em>的答案。</h2>
        <p>面向技术面试的个人复习工作台。覆盖前端八股、后端八股、手写实现、CodeTop 高频算法与事件循环输出题，记录每一道题的掌握状态。</p>
      </div>
      <div class="stat-grid">
        ${statCard("题库总量", allQuestions.length, "道题")}
        ${statCard("已经掌握", mastered, `完成 ${completion}%`)}
        ${statCard("今日待复习", due.length, "道到期")}
        ${statCard("复习进行中", inProgress, "继续保持")}
        ${statCard("重点收藏", favoriteCount, "待强化")}
      </div>
      <div class="section-head"><h3>今日待复习</h3><p>DUE TODAY / ${due.length}</p></div>
      ${duePreview.length ? `<div class="recent-list">${duePreview.map((question, index) => `
        <button type="button" class="recent-item" data-open="${question.id}"><span class="recent-index">0${index + 1}</span><span class="recent-title">${titleHtml(question.title)}</span><span class="recent-meta">${labels[question.source]} · ${levelLabel(getLevel(question.id))}</span></button>
      `).join("")}</div>${due.length > duePreview.length ? `<p class="section-note">还有 ${due.length - duePreview.length} 道待复习，可在任意题库中用「待复习」筛选，或点击右上角随机抽题。</p>` : ""}` : `<div class="empty-state"><strong>今日没有待复习题目</strong><p>标记掌握度后，系统会按间隔安排下一次复习。</p></div>`}
      <div class="section-head"><h3>题库档案</h3><p>SELECT A COLLECTION</p></div>
      <div class="collection-grid">
        ${Object.entries(libraries).map(([key, library], index) => collectionCard(key, library, index + 1)).join("")}
      </div>
      <div class="section-head"><h3>薄弱模块</h3><p>LOWEST MASTERY</p></div>
      ${weak.length ? `<div class="weak-list">${weak.map(item => {
        const percent = item.total ? Math.round(item.mastered / item.total * 100) : 0;
        return `<button type="button" class="weak-item" data-module-source="${item.source}" data-module-category="${escapeHtml(item.category)}"><span class="weak-name">${escapeHtml(item.category)}<small>${labels[item.source]}</small></span><span class="weak-progress">${item.mastered} / ${item.total}<span class="progress-rail"><i style="width:${percent}%"></i></span></span></button>`;
      }).join("")}</div>` : `<div class="empty-state"><strong>暂无模块数据</strong></div>`}
      <div class="section-head"><h3>最近复习</h3><p>LOCAL HISTORY / ${recent.length}</p></div>
      ${recent.length ? `<div class="recent-list">${recent.map((question, index) => `
        <button type="button" class="recent-item" data-open="${question.id}"><span class="recent-index">0${index + 1}</span><span class="recent-title">${titleHtml(question.title)}</span><span class="recent-meta">${labels[question.source]} · ${levelLabel(getLevel(question.id))}</span></button>
      `).join("")}</div>` : `<div class="empty-state"><strong>还没有复习记录</strong><p>从任意题库打开一道题，复习轨迹会出现在这里。</p></div>`}
    `;
  }

  function todayKey() { return localDateKey(new Date()); }
  function dateKeyAfter(days) { const date = new Date(); date.setDate(date.getDate() + days); return localDateKey(date); }
  function isDue(id) { const item = state.srs?.[id]; return Boolean(item && item.due <= todayKey()); }
  function dueQuestions() { return allQuestions.filter(question => isDue(question.id)); }
  function scheduleReview(id, level) {
    const prev = state.srs?.[id];
    let interval = 0;
    if (level === 1) interval = 1;
    else if (level === 2) interval = prev && prev.interval >= 1 ? Math.min(prev.interval * 2, 30) : 3;
    state.srs[id] = { due: dateKeyAfter(interval), interval };
  }
  function weakModules() {
    const modules = [];
    for (const source of moduleViews) {
      const library = libraries[source];
      if (!library) continue;
      const byCategory = new Map();
      for (const question of library.questions) {
        if (!byCategory.has(question.category)) byCategory.set(question.category, { source, category: question.category, total: 0, mastered: 0 });
        const item = byCategory.get(question.category);
        item.total += 1;
        if (getLevel(question.id) === 2) item.mastered += 1;
      }
      modules.push(...byCategory.values());
    }
    return modules.sort((a, b) => (a.mastered / a.total) - (b.mastered / b.total) || b.total - a.total).slice(0, 6);
  }
  function openModule(source, category) {
    searchRedirected = false;
    searchQuery = "";
    searchInput.value = "";
    listFilter = "all";
    moduleFilter = category;
    state.quizMode = false;
    saveState();
    switchView(source, false);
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
    if (activeQuestion && state.lastQuestionId !== activeQuestion.id) {
      state.lastQuestionId = activeQuestion.id;
      saveState();
    }
    const pageTitle = isSearching ? `搜索：${searchQuery}` : library.title;
    updateDocumentTitle(activeQuestion ? `${plainTitle(activeQuestion.title)} · ${pageTitle}` : pageTitle);

    libraryView.innerHTML = `
      <div class="library-header">
        <div><div class="eyebrow">${isSearching ? "GLOBAL SEARCH" : isFavorites ? "FOCUS COLLECTION" : "QUESTION LIBRARY"}</div><h2>${escapeHtml(library.title)}</h2><p>${escapeHtml(library.subtitle)}</p></div>
        <div class="library-count"><strong>${questions.length}</strong><span>当前结果 / 道题</span></div>
      </div>
      <div class="library-layout">
        <aside class="question-panel">
          ${library.questions.length && !isSearching ? `
            ${moduleViews.has(currentView) ? moduleFilterMarkup(library.questions) : ""}
            <div class="filter-row">${filterButton("all", "全部")}${filterButton("due", "待复习")}${filterButton("learning", "复习中")}${filterButton("unmastered", "未掌握")}${filterButton("favorite", "已收藏")}</div>
          ` : ""}
          <div class="question-list">${questions.length ? questions.map(question => questionButton(question, isSearching || isFavorites)).join("") : `<div class="empty-state"><strong>没有匹配题目</strong><p>调整上方筛选，或点击左侧导航重置。</p></div>`}</div>
        </aside>
        <div class="reader-slot">${activeQuestion ? readerMarkup(activeQuestion) : `<div class="empty-state"><strong>暂无内容</strong><p>这里还没有符合条件的题目。</p></div>`}</div>
      </div>
    `;
  }

  function renderReader() {
    const activeQuestion = findQuestion(currentQuestionId);
    const slot = libraryView.querySelector(".reader-slot");
    if (!slot) return;
    slot.innerHTML = activeQuestion ? readerMarkup(activeQuestion) : `<div class="empty-state"><strong>暂无内容</strong><p>这里还没有符合条件的题目。</p></div>`;
  }

  function filterQuestions(base) {
    const needle = searchQuery ? normalize(searchQuery) : "";
    return base.filter(question => {
      const matchesSearch = !needle || question.searchText.includes(needle);
      const level = getLevel(question.id);
      const matchesFilter = listFilter === "all" || (listFilter === "due" && isDue(question.id)) || (listFilter === "learning" && level === 1) || (listFilter === "unmastered" && level === 0) || (listFilter === "favorite" && state.favorites.includes(question.id));
      const matchesModule = !moduleViews.has(currentView) || searchQuery || moduleFilter === "all" || question.category === moduleFilter;
      return matchesSearch && matchesFilter && matchesModule;
    });
  }

  function filterButton(value, label) { return `<button type="button" class="filter-chip ${listFilter === value ? "active" : ""}" data-filter="${value}" aria-pressed="${listFilter === value}">${label}</button>`; }
  function moduleFilterMarkup(questions) {
    const modules = [...new Set(questions.map(question => question.category))];
    return `<div class="module-filter"><span>知识模块</span><div class="module-row"><button type="button" class="module-chip ${moduleFilter === "all" ? "active" : ""}" data-module="all" aria-pressed="${moduleFilter === "all"}">全部</button>${modules.map(module => `<button type="button" class="module-chip ${moduleFilter === module ? "active" : ""}" data-module="${escapeHtml(module)}" aria-pressed="${moduleFilter === module}">${escapeHtml(module)}</button>`).join("")}</div></div>`;
  }
  function questionButton(question, showSource = false) {
    const favorite = state.favorites.includes(question.id) ? "★" : "";
    const active = question.id === currentQuestionId;
    const meta = showSource ? `${labels[question.source] || question.source} · ${question.category}` : question.category;
    return `<button type="button" class="question-button ${active ? "active" : ""}" data-question="${question.id}" aria-current="${active}"><strong>${titleHtml(question.title)}</strong><span><i>${escapeHtml(meta)}</i><i>${favorite} ${levelLabel(getLevel(question.id))}</i></span></button>`;
  }

  function displayTitle(title = "") { return title.replace(/^\s*\d+(?:\.\d+)?[.、\s]\s*/, ""); }
  function plainTitle(title = "") { return displayTitle(title).replace(/`/g, ""); }
  function titleHtml(title = "") { return escapeHtml(displayTitle(title)).replace(/`([^`]+)`/g, "<code>$1</code>"); }

  function updateDocumentTitle(title) {
    document.title = title ? `${title} · 全栈复习档案馆` : "全栈复习档案馆";
  }

  function readerMarkup(question) {
    const favorite = state.favorites.includes(question.id);
    const level = getLevel(question.id);
    const titleId = `reader-title-${question.id.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
    return `<article class="reader" aria-labelledby="${titleId}">
      <div class="reader-toolbar">
        <button type="button" data-action="favorite" class="${favorite ? "active" : ""}" aria-pressed="${favorite}">${favorite ? "★ 已收藏" : "☆ 收藏"}</button>
        <div class="spacer"></div>
        <button type="button" data-action="quiz" class="${state.quizMode ? "active" : ""}" aria-pressed="${state.quizMode}">${state.quizMode ? "退出背题" : "背题模式"}</button>
        <button type="button" data-action="copy">复制答案</button>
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
        <h1 id="${titleId}" tabindex="-1">${titleHtml(question.title)}</h1>
        ${helpersMarkup(question)}
        <div class="answer ${state.quizMode ? "blurred" : ""}" title="背题模式下按空格显示或隐藏答案">${cachedBodyHtml(question)}</div>
      </div>
    </article>`;
  }

  function rerenderKeepScroll() {
    const panel = libraryView.querySelector(".question-panel");
    const panelScrollTop = panel ? panel.scrollTop : 0;
    const reader = libraryView.querySelector(".reader");
    const readerOffset = reader ? reader.getBoundingClientRect().top : null;
    renderLibrary();
    const newPanel = libraryView.querySelector(".question-panel");
    if (newPanel) {
      if (panelScrollTop) newPanel.scrollTop = panelScrollTop;
      const target = newPanel.querySelector(`[data-question="${currentQuestionId}"]`);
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

  function selectQuestion(id, focusReader = false) {
    const panel = libraryView.querySelector(".question-panel");
    const singleColumn = panel ? getComputedStyle(panel).position !== "sticky" : false;
    currentQuestionId = id;
    state.lastQuestionId = id;
    state.quizMode = false;
    saveState();
    rememberRecent(id);
    recordVisit();
    rerenderKeepScroll();
    syncHash();
    if (singleColumn) document.querySelector(".reader")?.scrollIntoView({ behavior: preferredScrollBehavior(), block: "start" });
    if (focusReader) requestAnimationFrame(focusReaderTitle);
  }
  function openQuestion(id, enableQuizMode = false) {
    const question = findQuestion(id);
    if (!question) return;
    currentQuestionId = id;
    state.lastQuestionId = id;
    state.quizMode = enableQuizMode;
    saveState();
    rememberRecent(id);
    recordVisit();
    if (moduleViews.has(question.source)) moduleFilter = question.category;
    switchView(question.source);
  }
  function findQuestion(id) { return questionById.get(id); }
  function rememberRecent(id) { state.recent = [id, ...state.recent.filter(item => item !== id)].slice(0, 20); saveState(); }
  function getLevel(id) { return Number(state.levels[id] || 0); }
  function levelLabel(level) { return ["未掌握", "复习中", "已掌握"][level] || "未掌握"; }
  function levelDescription(level) { return ["建议先阅读答案，再尝试脱稿复述。", "建议开启背题模式，检查遗漏的关键点。", "你已经可以不看答案完整讲清楚这道题。"][level]; }
  function masteryButton(value, icon, label, description, activeLevel) { return `<button type="button" class="mastery-option mastery-${value} ${value === activeLevel ? "active" : ""}" data-level="${value}" aria-pressed="${value === activeLevel}"><b>${icon}</b><span><strong>${label}</strong><small>${description}</small></span></button>`; }
  function setLevel(level) { state.levels[currentQuestionId] = level; scheduleReview(currentQuestionId, level); saveState(); recordVisit(); rerenderKeepScroll(); showToast(`已标记为：${levelLabel(level)}`); }
  function toggleFavorite() { state.favorites = state.favorites.includes(currentQuestionId) ? state.favorites.filter(id => id !== currentQuestionId) : [currentQuestionId, ...state.favorites]; saveState(); recordVisit(); rerenderKeepScroll(); showToast(state.favorites.includes(currentQuestionId) ? "已加入收藏" : "已取消收藏"); }

  function openRandomQuestion() {
    const due = dueQuestions();
    const pool = due.length ? due : allQuestions.filter(question => getLevel(question.id) < 2);
    const source = pool.length ? pool : allQuestions;
    const candidates = source.length > 1 ? source.filter(question => question.id !== currentQuestionId) : source;
    const question = candidates[Math.floor(Math.random() * candidates.length)];
    if (question) {
      openQuestion(question.id, true);
      showToast(due.length ? "已随机抽取一道待复习题目，答案已隐藏" : "已随机抽题，答案已隐藏");
    }
  }

  function navigateQuestion(step, focusReader = false) {
    const library = currentView === "favorites" ? { questions: allQuestions.filter(q => state.favorites.includes(q.id)) } : libraries[currentView];
    const questions = filterQuestions(library?.questions || []);
    if (!questions.length) return;
    const index = questions.findIndex(question => question.id === currentQuestionId);
    const nextIndex = index < 0 ? (step > 0 ? 0 : questions.length - 1) : (index + step + questions.length) % questions.length;
    const next = questions[nextIndex];
    if (next) selectQuestion(next.id, focusReader);
  }

  function focusReaderTitle() {
    const title = libraryView.querySelector(".reader-content > h1");
    if (title) title.focus({ preventScroll: true });
  }

  function preferredScrollBehavior() {
    return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  }

  function exportProgress() {
    const payload = {
      app: "review-archive",
      version: 3,
      exportedAt: new Date().toISOString(),
      favorites: state.favorites,
      levels: state.levels,
      srs: state.srs,
      recent: state.recent,
      visits: state.visits,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `review-progress-${localDateKey(new Date())}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast("学习进度已导出");
  }

  async function importProgress(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const source = parsed?.state && typeof parsed.state === "object" ? parsed.state : parsed;
      if (!source || typeof source !== "object" || Array.isArray(source)) throw new Error("invalid");
      const hasData = Array.isArray(source.favorites) || Array.isArray(source.recent) || Array.isArray(source.visits) || (source.levels && typeof source.levels === "object");
      if (!hasData) throw new Error("invalid");
      const map = legacyIdMap();
      const remapList = value => [...new Set((Array.isArray(value) ? value : []).filter(id => typeof id === "string").map(id => remapLegacyIds(id, map)))];
      const importedFavorites = remapList(source.favorites);
      const importedRecent = remapList(source.recent);
      const importedLevels = Object.fromEntries(Object.entries(source.levels && typeof source.levels === "object" ? source.levels : {}).map(([id, level]) => [remapLegacyIds(id, map), Number(level)]));
      const importedSrs = Object.fromEntries(Object.entries(source.srs && typeof source.srs === "object" ? source.srs : {}).map(([id, item]) => [remapLegacyIds(id, map), item]));
      state.favorites = [...new Set([...state.favorites, ...importedFavorites])];
      state.recent = [...new Set([...state.recent, ...importedRecent])].slice(0, 20);
      state.levels = { ...state.levels, ...importedLevels };
      state.srs = { ...state.srs, ...importedSrs };
      state.visits = [...new Set([...state.visits, ...(Array.isArray(source.visits) ? source.visits : [])])].sort().slice(-120);
      reconcileState();
      updateStreak();
      if (currentView === "dashboard") renderDashboard();
      else renderLibrary();
      showToast("学习进度已导入");
    } catch {
      showToast("导入失败：文件格式不正确");
    }
  }

  function toggleTheme() { state.theme = state.theme === "dark" ? "light" : "dark"; applyThemeState(); saveState(); }
  function applyThemeState() {
    document.documentElement.dataset.theme = state.theme;
    if (themeColor) themeColor.content = state.theme === "dark" ? "#181814" : "#f0eee6";
    const nextTheme = state.theme === "dark" ? "浅色" : "深色";
    themeButton.setAttribute("aria-label", `切换为${nextTheme}主题`);
    themeButton.title = `切换为${nextTheme}主题`;
  }
  async function copyCurrentAnswer() {
    const question = findQuestion(currentQuestionId);
    if (!question) return;
    const text = `${plainTitle(question.title)}\n\n${question.body}`;
    const ok = await copyText(text);
    if (!ok) showToast("复制失败，请手动选择文本");
    if (ok) {
      recordVisit();
      showToast("答案已复制");
      const button = libraryView.querySelector('[data-action="copy"]');
      if (button) {
        button.classList.add("active");
        button.textContent = "已复制 ✓";
        setTimeout(() => { button.classList.remove("active"); button.textContent = "复制答案"; }, 1200);
      }
    }
  }

  async function copyCodeBlock(button) {
    const code = button.closest("pre")?.querySelector("code")?.textContent;
    if (code === undefined) return;
    const ok = await copyText(code);
    if (!ok) {
      showToast("复制失败，请手动选择代码");
      return;
    }
    showToast("代码已复制");
    button.classList.add("active");
    button.textContent = "已复制 ✓";
    setTimeout(() => {
      button.classList.remove("active");
      button.textContent = "复制";
    }, 1200);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else fallbackCopy(text);
      return true;
    } catch {
      try {
        fallbackCopy(text);
        return true;
      } catch {
        return false;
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
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 1800);
  }

  function relativeReviewLabel(dateText) {
    const then = new Date(`${dateText}T00:00:00`);
    if (Number.isNaN(then.getTime())) return dateText;
    const days = Math.max(0, Math.floor((Date.now() - then.getTime()) / 86400000));
    if (days < 1) return "今天";
    if (days < 30) return `${days} 天前`;
    const months = Math.floor(days / 30);
    if (months < 12) return `${months} 个月前`;
    return `${Math.floor(days / 365)} 年前`;
  }

  function cachedBodyHtml(question) {
    if (!(question.id in htmlCache)) {
      let body = question.body;
      if (question.source === "algorithm") body = body.replace(/(\*\*最近考察：\*\*\s*)(\d{4}-\d{2}-\d{2})/g, (_, prefix, date) => `${prefix}${relativeReviewLabel(date)}`);
      htmlCache[question.id] = markdownToHtml(body);
    }
    return htmlCache[question.id];
  }

  function helpersMarkup(question) {
    const helpers = libraries[question.source]?.helpers;
    if (!helpers) return "";
    const cacheKey = `helpers:${question.source}`;
    if (!(cacheKey in htmlCache)) htmlCache[cacheKey] = markdownToHtml(helpers);
    return `<details class="helper-panel"><summary>公共辅助代码（本地自测依赖）</summary><div class="answer helper-body">${htmlCache[cacheKey]}</div></details>`;
  }

  function markdownToHtml(markdown) {
    const codeBlocks = [];
    let text = markdown.replace(/```([^\n]*)\n([\s\S]*?)```/g, (_, language, code) => {
      const token = `@@CODEBLOCK_${codeBlocks.length}@@`;
      const languageName = language.trim() || "code";
      const codeText = code.replace(/\n$/, "");
      codeBlocks.push(`<pre data-language="${escapeHtml(languageName)}"><button type="button" class="code-copy" data-action="copy-code" aria-label="复制${escapeHtml(languageName)}代码">复制</button><code>${highlightCode(codeText, languageName)}</code></pre>`);
      return token;
    });
    const lines = text.split(/\r?\n/);
    const out = [];
    let listType = "";
    let tableRows = [];

    const closeList = () => { if (listType) { out.push(`</${listType}>`); listType = ""; } };
    const flushTable = () => {
      if (!tableRows.length) return;
      const rows = tableRows.filter(row => !/^\|?\s*:?-+/.test(row));
      if (rows.length) {
        const cells = rows.map(row => splitTableRow(row).map(cell => inlineMarkdown(cell)));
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
      const callout = trimmed.match(/^>\s*\[!(\w+)\]\s*(.*)$/);
      if (callout) {
        closeList();
        const contentLines = [];
        while (index + 1 < lines.length && /^>\s?/.test(lines[index + 1].trim())) {
          index += 1;
          const text = lines[index].trim().replace(/^>\s?/, "");
          if (text) contentLines.push(`<p>${inlineMarkdown(text)}</p>`);
        }
        const calloutTitle = callout[2].trim() || callout[1];
        out.push(`<blockquote class="callout"><strong class="callout-title">${inlineMarkdown(calloutTitle)}</strong>${contentLines.join("")}</blockquote>`);
        continue;
      }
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
    const codeSpans = [];
    const protectedText = escapeHtml(value).replace(/&lt;br\s*\/?&gt;/gi, "<br>").replace(/`([^`]+)`/g, (_, code) => {
      codeSpans.push(`<code>${code}</code>`);
      return `\u0000${codeSpans.length - 1}\u0000`;
    });
    return protectedText
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, href) => `<a href="${safeHref(href)}" target="_blank" rel="noopener noreferrer">${label}</a>`)
      .replace(/\u0000(\d+)\u0000/g, (_, index) => codeSpans[Number(index)]);
  }

  function splitTableRow(row) {
    const trimmed = row.trim().replace(/^\|/, "").replace(/\|$/, "");
    const cells = [];
    let current = "";
    let inCode = false;
    for (const char of trimmed) {
      if (char === "`") inCode = !inCode;
      if (char === "|" && !inCode) { cells.push(current.trim()); current = ""; }
      else current += char;
    }
    cells.push(current.trim());
    return cells;
  }

  function safeHref(value) {
    const href = value.trim();
    return /^(?:https?:|mailto:|tel:|\/|#|\.{1,2}\/)/i.test(href) || !/^[a-z][\w+.-]*:/i.test(href) ? href : "#";
  }

  const JS_KEYWORDS = "as async await break case catch class const continue debugger default delete do else export extends finally for from function get if import in instanceof let new of return set static super switch this throw try typeof var void while with yield";
  const TS_KEYWORDS = "abstract as async await break case catch class const constructor continue debugger declare default delete do else enum export extends finally for from function implements import in infer instanceof interface keyof let namespace never new null of private protected public readonly return set static super switch this throw try type typeof undefined var void while with yield";
  const SHELL_KEYWORDS = "if then else elif fi for while in do done case esac function select time until";
  const POWERSHELL_KEYWORDS = "begin break catch class continue data do dynamicparam else elseif end exit filter finally for foreach from function if in param process return switch throw trap try until while";
  const PYTHON_KEYWORDS = "and as assert async await break case class continue def del elif else except finally for from global if import in is lambda match nonlocal not or pass raise return try while with yield";
  const CODE_KEYWORDS = Object.fromEntries(Object.entries({
    javascript: JS_KEYWORDS, js: JS_KEYWORDS, jsx: JS_KEYWORDS,
    typescript: TS_KEYWORDS, ts: TS_KEYWORDS, tsx: TS_KEYWORDS,
    css: "important inherit initial unset none block inline flex grid absolute relative fixed sticky",
    bash: SHELL_KEYWORDS, sh: SHELL_KEYWORDS, shell: SHELL_KEYWORDS,
    powershell: POWERSHELL_KEYWORDS, ps1: POWERSHELL_KEYWORDS,
    python: PYTHON_KEYWORDS, py: PYTHON_KEYWORDS,
  }).map(([language, words]) => [language, new Set(words.split(/\s+/).filter(Boolean))]));
  const EMPTY_KEYWORDS = new Set();
  const HASH_COMMENT_LANGUAGES = new Set(["bash", "sh", "shell", "powershell", "ps1", "python", "py", "ruby", "rb", "yaml", "yml"]);
  const TAG_LANGUAGES = new Set(["html", "vue", "xml"]);

  function highlightCode(code, language) {
    const normalizedLanguage = language.toLowerCase().replace(/^language-/, "").split(/\s+/)[0];
    const keywords = CODE_KEYWORDS[normalizedLanguage] || EMPTY_KEYWORDS;
    const tokenPattern = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][\w$-]*\b)/g;
    let output = "";
    let lastIndex = 0;
    let match;
    while ((match = tokenPattern.exec(code))) {
      const token = match[0];
      const index = match.index;
      output += escapeHtml(code.slice(lastIndex, index));
      const tokenClass = codeTokenClass(token, normalizedLanguage, code, index, keywords);
      output += tokenClass ? `<span class="code-token ${tokenClass}">${escapeHtml(token)}</span>` : escapeHtml(token);
      lastIndex = index + token.length;
    }
    return output + escapeHtml(code.slice(lastIndex));
  }

  function codeTokenClass(token, language, code, index, keywords) {
    if (token.startsWith("//") || token.startsWith("/*") || token.startsWith("<!--") || (token.startsWith("#") && HASH_COMMENT_LANGUAGES.has(language))) return "code-token-comment";
    if (/^["'`]/.test(token)) return "code-token-string";
    if (/^\d/.test(token)) return "code-token-number";
    if (["true", "false", "null", "undefined", "NaN", "Infinity"].includes(token)) return "code-token-literal";
    if (keywords.has(token)) return "code-token-keyword";
    if (TAG_LANGUAGES.has(language) && /^[A-Za-z][\w-]*$/.test(token)) {
      if (/<\/?$/.test(code.slice(0, index))) return "code-token-tag";
      if (/^\s*=/.test(code.slice(index + token.length))) return "code-token-property";
    }
    if (language === "json" && /^["']/.test(token) && /:\s*$/.test(code.slice(index + token.length))) return "code-token-property";
    if (/^[A-Za-z_$][\w$-]*$/.test(token) && /^\s*\(/.test(code.slice(index + token.length))) return "code-token-function";
    return "";
  }
})();
