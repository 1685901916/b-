const STORAGE_KEYS = {
  videos: "videoseek.videos.v2",
  api: "videoseek.api.v2"
};

const DEFAULT_API_SETTINGS = {
  apiUrl: "https://api.openai.com/v1/chat/completions",
  apiKey: "",
  model: "gpt-4o-mini",
  biliCookie: ""
};

const state = {
  videos: readJsonStorage(STORAGE_KEYS.videos, []),
  filters: {
    search: "",
    sort: "latest",
    source: "all",
    type: "all"
  },
  layout: "grid",
  currentVideoId: "",
  displaySubtitles: [],
  summaryText: "",
  summaryOptions: {
    mode: "rich",
    length: "auto",
    tone: "auto",
    language: "简体中文"
  },
  apiSettings: readJsonStorage(STORAGE_KEYS.api, DEFAULT_API_SETTINGS)
};

const refs = {};

document.addEventListener("DOMContentLoaded", init);
window.addEventListener("hashchange", restoreByHash);

function init() {
  cacheElements();
  bindEvents();
  hydrateUi();
  renderHistory();
  restoreByHash();
}

function cacheElements() {
  refs.body = document.body;
  refs.sidebar = document.getElementById("sidebar");
  refs.crumbText = document.getElementById("crumbText");

  refs.historyView = document.getElementById("historyView");
  refs.detailView = document.getElementById("detailView");
  refs.videoGrid = document.getElementById("videoGrid");
  refs.videoTableWrap = document.getElementById("videoTableWrap");
  refs.videoTableBody = document.getElementById("videoTableBody");
  refs.emptyState = document.getElementById("emptyState");
  refs.folderCount = document.getElementById("folderCount");

  refs.searchInput = document.getElementById("searchInput");
  refs.sortSelect = document.getElementById("sortSelect");
  refs.sourceSelect = document.getElementById("sourceSelect");
  refs.typeSelect = document.getElementById("typeSelect");

  refs.switchTabs = [...document.querySelectorAll(".switch-tab")];

  refs.detailTitle = document.getElementById("detailTitle");
  refs.videoStage = document.getElementById("videoStage");
  refs.subtitleList = document.getElementById("subtitleList");
  refs.subtitleCount = document.getElementById("subtitleCount");
  refs.mergeSubtitleToggle = document.getElementById("mergeSubtitleToggle");
  refs.mergeLevelRange = document.getElementById("mergeLevelRange");
  refs.copySubtitleBtn = document.getElementById("copySubtitleBtn");
  refs.downloadSubtitleBtn = document.getElementById("downloadSubtitleBtn");
  refs.subtitleMenuBtn = document.getElementById("subtitleMenuBtn");
  refs.subtitleDownloadMenu = document.getElementById("subtitleDownloadMenu");
  refs.summaryOutput = document.getElementById("summaryOutput");

  refs.modeCards = [...document.querySelectorAll(".mode-card")];
  refs.chipGroups = [...document.querySelectorAll(".chip-group")];
  refs.outputLanguage = document.getElementById("outputLanguage");

  refs.createModal = document.getElementById("createModal");
  refs.createUrlInput = document.getElementById("createUrlInput");
  refs.confirmCreateBtn = document.getElementById("confirmCreateBtn");

  refs.apiModal = document.getElementById("apiModal");
  refs.apiUrlInput = document.getElementById("apiUrlInput");
  refs.apiKeyInput = document.getElementById("apiKeyInput");
  refs.apiModelInput = document.getElementById("apiModelInput");
  refs.biliCookieInput = document.getElementById("biliCookieInput");
  refs.apiStatus = document.getElementById("apiStatus");

  refs.toast = document.getElementById("toast");
}

function bindEvents() {
  document.getElementById("openCreateModal").addEventListener("click", () => openModal(refs.createModal));
  document.getElementById("emptyCreateBtn").addEventListener("click", () => openModal(refs.createModal));
  document.getElementById("goHistoryFromSidebar").addEventListener("click", goHistory);
  document.getElementById("defaultFolderBtn").addEventListener("click", goHistory);
  document.getElementById("createFolderBtn").addEventListener("click", () => showToast("演示版暂不支持文件夹。"));

  document.getElementById("toggleSidebar").addEventListener("click", () => {
    refs.body.classList.toggle("sidebar-open");
  });
  document.getElementById("openSidebarMobile").addEventListener("click", () => {
    refs.body.classList.toggle("sidebar-open");
  });

  document.getElementById("openApiSettings").addEventListener("click", openApiModal);
  document.getElementById("openApiSettingsFromSidebar").addEventListener("click", openApiModal);
  document.getElementById("openApiSettingsInDetail").addEventListener("click", openApiModal);

  document.getElementById("searchBtn").addEventListener("click", () => {
    state.filters.search = refs.searchInput.value.trim();
    renderHistory();
  });

  refs.searchInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      state.filters.search = refs.searchInput.value.trim();
      renderHistory();
    }
  });

  refs.searchInput.addEventListener("input", () => {
    state.filters.search = refs.searchInput.value.trim();
    renderHistory();
  });

  refs.sortSelect.addEventListener("change", () => {
    state.filters.sort = refs.sortSelect.value;
    renderHistory();
  });

  refs.sourceSelect.addEventListener("change", () => {
    state.filters.source = refs.sourceSelect.value;
    renderHistory();
  });

  refs.typeSelect.addEventListener("change", () => {
    state.filters.type = refs.typeSelect.value;
    renderHistory();
  });

  refs.switchTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      refs.switchTabs.forEach((node) => node.classList.remove("switch-tab-active"));
      tab.classList.add("switch-tab-active");
      state.layout = tab.dataset.layout;
      renderHistory();
    });
  });

  document.getElementById("resetFiltersBtn").addEventListener("click", () => {
    state.filters = {
      search: "",
      sort: "latest",
      source: "all",
      type: "all"
    };
    hydrateFilterFields();
    renderHistory();
  });

  document.getElementById("refreshBtn").addEventListener("click", () => {
    renderHistory();
    showToast("列表已刷新");
  });

  refs.videoGrid.addEventListener("click", (event) => {
    const card = event.target.closest("[data-video-id]");
    if (!card) {
      return;
    }
    openDetail(card.dataset.videoId);
  });

  refs.videoTableBody.addEventListener("click", (event) => {
    const row = event.target.closest("[data-video-id]");
    if (!row) {
      return;
    }
    openDetail(row.dataset.videoId);
  });

  document.getElementById("backToHistory").addEventListener("click", goHistory);
  refs.mergeSubtitleToggle.addEventListener("change", () => {
    refs.mergeLevelRange.disabled = !refs.mergeSubtitleToggle.checked;
    const video = getCurrentVideo();
    if (!video) {
      return;
    }
    renderSubtitles(video);
  });
  refs.mergeLevelRange.addEventListener("input", () => {
    const video = getCurrentVideo();
    if (!video) {
      return;
    }
    renderSubtitles(video);
  });
  refs.copySubtitleBtn.addEventListener("click", copyCurrentSubtitles);
  refs.downloadSubtitleBtn.addEventListener("click", () => {
    downloadCurrentSubtitles("txt_timed");
  });
  refs.subtitleMenuBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    refs.subtitleDownloadMenu.classList.toggle("hidden");
  });
  refs.subtitleDownloadMenu.addEventListener("click", (event) => {
    const item = event.target.closest("[data-download-format]");
    if (!item) {
      return;
    }
    downloadCurrentSubtitles(item.dataset.downloadFormat);
    refs.subtitleDownloadMenu.classList.add("hidden");
  });

  refs.modeCards.forEach((card) => {
    card.addEventListener("click", () => {
      state.summaryOptions.mode = card.dataset.mode;
      refs.modeCards.forEach((node) => node.classList.remove("mode-card-active"));
      card.classList.add("mode-card-active");
    });
  });

  refs.chipGroups.forEach((group) => {
    group.addEventListener("click", (event) => {
      const chip = event.target.closest(".chip");
      if (!chip) {
        return;
      }

      const key = group.dataset.group;
      state.summaryOptions[key] = chip.dataset.value;
      [...group.querySelectorAll(".chip")].forEach((item) => item.classList.remove("chip-active"));
      chip.classList.add("chip-active");
    });
  });

  refs.outputLanguage.addEventListener("change", () => {
    state.summaryOptions.language = refs.outputLanguage.value;
  });

  document.getElementById("generateBtn").addEventListener("click", handleGenerateSummary);
  document.getElementById("rewriteBtn").addEventListener("click", handleGenerateSummary);

  document.getElementById("copyBtn").addEventListener("click", async () => {
    const text = state.summaryText || subtitlesToText(state.displaySubtitles);
    if (!text) {
      showToast("没有可复制内容");
      return;
    }
    await copyText(text);
    showToast("已复制到剪贴板");
  });

  document.getElementById("exportBtn").addEventListener("click", () => {
    const video = getCurrentVideo();
    if (!video) {
      showToast("请先选择视频");
      return;
    }

    const text = state.summaryText || subtitlesToText(state.displaySubtitles);
    if (!text) {
      showToast("没有可导出内容");
      return;
    }

    const filename = `${safeFileName(video.title)}_${state.summaryText ? "总结" : "字幕"}.txt`;
    downloadTextFile(text, filename);
    showToast("导出成功");
  });

  document.getElementById("saveMemoBtn").addEventListener("click", () => {
    const video = getCurrentVideo();
    if (!video) {
      showToast("请先选择视频");
      return;
    }
    if (!state.summaryText) {
      showToast("请先生成文章");
      return;
    }

    video.memo = state.summaryText;
    persistVideos();
    showToast("已保存到备忘录");
  });

  document.getElementById("shareBtn").addEventListener("click", async () => {
    const url = buildShareUrl();
    await copyText(url);
    showToast("分享链接已复制");
  });

  refs.confirmCreateBtn.addEventListener("click", handleCreateVideo);
  refs.createUrlInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      handleCreateVideo();
    }
  });

  document.querySelectorAll("[data-close-modal]").forEach((node) => {
    node.addEventListener("click", () => {
      closeModal(document.getElementById(node.dataset.closeModal));
    });
  });

  [refs.createModal, refs.apiModal].forEach((modal) => {
    modal.addEventListener("click", (event) => {
      if (event.target === modal) {
        closeModal(modal);
      }
    });
  });

  document.getElementById("validateApiBtn").addEventListener("click", validateApiSettings);
  document.getElementById("saveApiBtn").addEventListener("click", () => {
    const settings = readApiSettingsFromForm();
    state.apiSettings = settings;
    writeJsonStorage(STORAGE_KEYS.api, settings);
    refs.apiStatus.className = "api-status success";
    refs.apiStatus.textContent = "已保存。后续生成会使用当前配置。";
    showToast("API 设置已保存");

    const current = getCurrentVideo();
    if (current && current.platform === "bilibili") {
      ensureSubtitles(current);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      refs.subtitleDownloadMenu.classList.add("hidden");
      closeModal(refs.createModal);
      closeModal(refs.apiModal);
    }
  });
  document.addEventListener("click", (event) => {
    if (!refs.subtitleDownloadMenu || refs.subtitleDownloadMenu.classList.contains("hidden")) {
      return;
    }
    const insideMenu = refs.subtitleDownloadMenu.contains(event.target);
    const clickBtn = refs.subtitleMenuBtn.contains(event.target);
    if (!insideMenu && !clickBtn) {
      refs.subtitleDownloadMenu.classList.add("hidden");
    }
  });
}

function hydrateUi() {
  hydrateFilterFields();
  refs.apiUrlInput.value = state.apiSettings.apiUrl || DEFAULT_API_SETTINGS.apiUrl;
  refs.apiKeyInput.value = state.apiSettings.apiKey || "";
  refs.apiModelInput.value = state.apiSettings.model || DEFAULT_API_SETTINGS.model;
  refs.biliCookieInput.value = state.apiSettings.biliCookie || "";
  refs.outputLanguage.value = state.summaryOptions.language;
}

function hydrateFilterFields() {
  refs.searchInput.value = state.filters.search;
  refs.sortSelect.value = state.filters.sort;
  refs.sourceSelect.value = state.filters.source;
  refs.typeSelect.value = state.filters.type;
}

function renderHistory() {
  const filtered = getFilteredVideos();
  refs.folderCount.textContent = String(state.videos.length);

  const isEmpty = filtered.length === 0;
  refs.emptyState.classList.toggle("hidden", !isEmpty);

  const showGrid = !isEmpty && state.layout === "grid";
  refs.videoGrid.classList.toggle("hidden", !showGrid);

  const showTable = !isEmpty && state.layout === "table";
  refs.videoTableWrap.classList.toggle("hidden", !showTable);

  if (!isEmpty) {
    refs.videoGrid.innerHTML = filtered.map(renderVideoCard).join("");
    refs.videoTableBody.innerHTML = filtered.map(renderTableRow).join("");
  } else {
    refs.videoGrid.innerHTML = "";
    refs.videoTableBody.innerHTML = "";
  }
}

function renderVideoCard(video) {
  const label = video.type === "txt" ? "TXT" : "VIDEO";
  const durationText = video.type === "txt" ? "" : formatDuration(video.duration || 0);

  return `
    <article class="video-card" data-video-id="${video.id}">
      <div class="video-cover-wrap">
        <img class="video-cover" src="${escapeHtml(video.cover)}" alt="${escapeHtml(video.title)}">
        <span class="video-label">${label}</span>
        ${durationText ? `<span class="video-duration">${durationText}</span>` : ""}
      </div>
      <div class="video-body">
        <span class="source-pill">${escapeHtml(video.platformLabel)}</span>
        <div class="video-title">${escapeHtml(video.title)}</div>
        <div class="video-desc">${escapeHtml(video.desc || "暂无描述")}</div>
        <div class="video-meta">
          <span>${formatDateTime(video.createdAt)}</span>
          <span class="video-card-actions">⤴ ⋮</span>
        </div>
      </div>
    </article>
  `;
}

function renderTableRow(video) {
  return `
    <tr data-video-id="${video.id}">
      <td>${escapeHtml(video.title)}</td>
      <td>${escapeHtml(video.platformLabel)}</td>
      <td>${video.type === "txt" ? "-" : formatDuration(video.duration || 0)}</td>
      <td>${formatDateTime(video.createdAt)}</td>
    </tr>
  `;
}

function getFilteredVideos() {
  let list = [...state.videos];

  const keyword = state.filters.search.toLowerCase();
  if (keyword) {
    list = list.filter((video) => {
      const text = `${video.title} ${video.desc || ""}`.toLowerCase();
      return text.includes(keyword);
    });
  }

  if (state.filters.source !== "all") {
    list = list.filter((video) => video.platform === state.filters.source);
  }

  if (state.filters.type !== "all") {
    list = list.filter((video) => video.type === state.filters.type);
  }

  if (state.filters.sort === "latest") {
    list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  if (state.filters.sort === "oldest") {
    list.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }

  if (state.filters.sort === "title") {
    list.sort((a, b) => a.title.localeCompare(b.title, "zh-Hans-CN"));
  }

  return list;
}

async function handleCreateVideo() {
  const input = refs.createUrlInput.value.trim();
  if (!input) {
    showToast("请输入链接或 BV 号");
    return;
  }

  refs.confirmCreateBtn.disabled = true;
  const originalLabel = refs.confirmCreateBtn.textContent;
  refs.confirmCreateBtn.textContent = "解析中...";

  try {
    const bvid = extractBvid(input);
    if (bvid) {
      await addBilibiliVideo(bvid, input);
    } else {
      addGenericVideo(input);
    }

    refs.createUrlInput.value = "";
    closeModal(refs.createModal);
    renderHistory();
    showToast("添加成功");
  } catch (error) {
    showToast(normalizeErrorMessage(error, "添加失败"));
  } finally {
    refs.confirmCreateBtn.disabled = false;
    refs.confirmCreateBtn.textContent = originalLabel;
  }
}

async function addBilibiliVideo(bvid, sourceUrl) {
  const existing = state.videos.find((video) => video.bvid === bvid);
  if (existing) {
    openDetail(existing.id);
    throw new Error("该视频已在列表中，已帮你打开详情。");
  }

  const response = await fetch(`/api/bilibili/view?bvid=${encodeURIComponent(bvid)}`, {
    headers: buildBiliHeaders()
  });
  const payload = await response.json();

  if (!response.ok || payload.code !== 0 || !payload.data) {
    throw new Error(payload.message || "拉取 B 站视频信息失败");
  }

  const info = payload.data;
  const item = {
    id: generateId(),
    platform: "bilibili",
    platformLabel: "Bilibili",
    type: "video",
    title: info.title || bvid,
    desc: info.desc || "",
    cover: info.pic || makePlaceholderCover("Bilibili"),
    duration: Number(info.duration) || 0,
    createdAt: new Date().toISOString(),
    sourceUrl: sourceUrl || `https://www.bilibili.com/video/${bvid}`,
    bvid,
    aid: info.aid || 0,
    cid: info.cid || 0,
    rawSubtitles: []
  };

  state.videos.unshift(item);
  persistVideos();
  openDetail(item.id);
}

function addGenericVideo(source) {
  const parsedUrl = normalizeUrl(source);
  const existing = state.videos.find((video) => video.sourceUrl === parsedUrl);
  if (existing) {
    openDetail(existing.id);
    throw new Error("该链接已在列表中，已帮你打开详情。");
  }

  const platform = detectPlatform(parsedUrl);
  const platformLabel = platform === "youtube" ? "YouTube" : "URL";
  const type = source.toLowerCase().endsWith(".txt") ? "txt" : "video";

  const item = {
    id: generateId(),
    platform,
    platformLabel,
    type,
    title: platform === "youtube" ? "YouTube 链接" : "URL 内容",
    desc: parsedUrl,
    cover: makePlaceholderCover(platformLabel),
    duration: 0,
    createdAt: new Date().toISOString(),
    sourceUrl: parsedUrl,
    rawSubtitles: []
  };

  state.videos.unshift(item);
  persistVideos();
  openDetail(item.id);
}

function openDetail(videoId) {
  const video = state.videos.find((item) => item.id === videoId);
  if (!video) {
    return;
  }

  state.currentVideoId = video.id;
  state.summaryText = video.memo || "";
  switchView("detail");
  refs.detailTitle.textContent = video.title;
  refs.crumbText.textContent = `我的总结 / ${shorten(video.title, 26)}`;
  refs.mergeSubtitleToggle.checked = false;
  refs.mergeLevelRange.value = "30";
  refs.mergeLevelRange.disabled = true;
  refs.subtitleDownloadMenu.classList.add("hidden");

  renderVideoStage(video);
  renderSummaryArea();
  renderSubtitles(video);
  ensureSubtitles(video);

  location.hash = `video=${encodeURIComponent(video.id)}`;
}

function goHistory() {
  switchView("history");
  refs.crumbText.textContent = "我的总结 / 未分类";
  state.currentVideoId = "";
  location.hash = "history";
}

function switchView(name) {
  refs.historyView.classList.toggle("view-active", name === "history");
  refs.detailView.classList.toggle("view-active", name === "detail");
  refs.body.classList.remove("sidebar-open");
}

function renderVideoStage(video) {
  if (video.platform === "bilibili" && video.bvid) {
    const src = `https://player.bilibili.com/player.html?bvid=${encodeURIComponent(video.bvid)}&high_quality=1&danmaku=0`;
    refs.videoStage.innerHTML = `<iframe class="player-frame" src="${src}" allowfullscreen></iframe>`;
    return;
  }

  refs.videoStage.innerHTML = `
    <div class="player-placeholder">
      <div>该来源暂不支持内嵌播放器</div>
      <a href="${escapeHtml(video.sourceUrl || "#")}" target="_blank" rel="noopener noreferrer">打开原始链接</a>
    </div>
  `;
}

async function ensureSubtitles(video) {
  if (!video || video.platform !== "bilibili") {
    return;
  }

  refs.subtitleList.innerHTML = '<div class="subtitle-empty">字幕加载中...</div>';

  try {
    if (!video.aid || !video.cid) {
      const infoRes = await fetch(`/api/bilibili/view?bvid=${encodeURIComponent(video.bvid)}`, {
        headers: buildBiliHeaders()
      });
      const infoPayload = await infoRes.json();
      if (infoPayload.code === 0 && infoPayload.data) {
        video.aid = infoPayload.data.aid;
        video.cid = infoPayload.data.cid;
      }
    }

    if (!video.aid || !video.cid) {
      throw new Error("缺少 aid/cid，无法拉取字幕");
    }

    const subtitleRes = await fetch(`/api/bilibili/subtitle?aid=${video.aid}&cid=${video.cid}`, {
      headers: buildBiliHeaders()
    });
    const subtitlePayload = await subtitleRes.json();
    const needLoginSubtitle = Boolean(subtitlePayload?.data?.need_login_subtitle);

    const tracks = subtitlePayload?.data?.subtitle?.subtitles || [];
    if (!tracks.length) {
      video.rawSubtitles = [];
      video.subtitleSource = "none";
      video.subtitleNeedLogin = needLoginSubtitle;
      persistVideos();
      if (state.currentVideoId !== video.id) {
        return;
      }
      renderSubtitles(video);
      if (needLoginSubtitle && !state.apiSettings.biliCookie) {
        showToast("该视频字幕需登录后可见，请在设置里填写 Bilibili Cookie。");
      }
      return;
    }

    const subtitleUrl = tracks[0].subtitle_url;
    const contentRes = await fetch(`/api/bilibili/subtitle-content?url=${encodeURIComponent(subtitleUrl)}`, {
      headers: buildBiliHeaders()
    });
    const contentPayload = await contentRes.json();

    const body = Array.isArray(contentPayload?.body) ? contentPayload.body : [];
    const parsed = body
      .map((item) => ({
        from: Number(item.from) || 0,
        to: Number(item.to) || 0,
        content: String(item.content || "").trim()
      }))
      .filter((item) => item.content);

    video.rawSubtitles = normalizeSubtitleItems(parsed);
    video.subtitleSource = "official";
    video.subtitleNeedLogin = false;

    persistVideos();
    if (state.currentVideoId !== video.id) {
      return;
    }
    renderSubtitles(video);
  } catch (error) {
    if (state.currentVideoId !== video.id) {
      return;
    }
    refs.subtitleList.innerHTML = `<div class="subtitle-empty">字幕获取失败：${escapeHtml(error.message)}</div>`;
    refs.subtitleCount.textContent = "0 条";
  }
}

function renderSubtitles(video) {
  if (video && state.currentVideoId && video.id !== state.currentVideoId) {
    return;
  }

  if (!video) {
    refs.subtitleList.innerHTML = '<div class="subtitle-empty">暂无字幕</div>';
    refs.subtitleCount.textContent = "0 条";
    state.displaySubtitles = [];
    return;
  }

  const raw = Array.isArray(video.rawSubtitles) ? video.rawSubtitles : [];
  const mergeEnabled = refs.mergeSubtitleToggle.checked;
  const mergeLevel = Number(refs.mergeLevelRange.value) || 0;
  const list = mergeEnabled ? mergeSubtitles(raw, mergeLevel) : raw;
  state.displaySubtitles = list;

  if (!list.length) {
    const needLoginText = video.subtitleNeedLogin
      ? '该视频字幕受登录权限限制，请在“设置”中填写 Bilibili Cookie 后重试。'
      : "该内容暂无可用字幕";
    refs.subtitleList.innerHTML = `<div class="subtitle-empty">${needLoginText}</div>`;
    refs.subtitleCount.textContent = "0 条";
    return;
  }

  refs.subtitleList.innerHTML = list
    .map((item) => {
      return `
        <article class="subtitle-item">
          <div class="subtitle-time">${formatClock(item.from)}</div>
          <div class="subtitle-text">${escapeHtml(item.content)}</div>
        </article>
      `;
    })
    .join("");

  refs.subtitleCount.textContent = `${list.length.toLocaleString("zh-CN")} 条`;
}

function renderSummaryArea() {
  if (!state.summaryText) {
    refs.summaryOutput.innerHTML = '<p class="placeholder">点击“生成文章”后，这里会显示结果。</p>';
    return;
  }
  refs.summaryOutput.textContent = state.summaryText;
}

async function handleGenerateSummary() {
  const video = getCurrentVideo();
  if (!video) {
    showToast("请先在左侧选择视频");
    return;
  }

  if (!state.displaySubtitles.length) {
    showToast("当前没有可用于总结的字幕");
    return;
  }

  const settings = state.apiSettings;
  if (!settings.apiUrl || !settings.apiKey || !settings.model) {
    showToast("请先完成 API 设置并验证");
    openApiModal();
    return;
  }

  refs.summaryOutput.innerHTML = '<div class="loading">AI 生成中，请稍候...</div>';

  const transcript = state.displaySubtitles
    .map((item) => `[${formatClock(item.from)}] ${item.content}`)
    .join("\n");

  try {
    const response = await fetch("/api/generate-summary", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        apiUrl: settings.apiUrl,
        apiKey: settings.apiKey,
        model: settings.model,
        title: video.title,
        transcript,
        options: state.summaryOptions
      })
    });

    const payload = await response.json();
    if (!response.ok || !payload.ok || !payload.summary) {
      throw new Error(payload.error || "生成失败");
    }

    state.summaryText = payload.summary;
    refs.summaryOutput.textContent = state.summaryText;
  } catch (error) {
    refs.summaryOutput.innerHTML = `<div class="placeholder">生成失败：${escapeHtml(normalizeErrorMessage(error, "生成失败"))}</div>`;
  }
}

function openApiModal() {
  refs.apiUrlInput.value = state.apiSettings.apiUrl || DEFAULT_API_SETTINGS.apiUrl;
  refs.apiKeyInput.value = state.apiSettings.apiKey || "";
  refs.apiModelInput.value = state.apiSettings.model || DEFAULT_API_SETTINGS.model;
  refs.biliCookieInput.value = state.apiSettings.biliCookie || "";
  refs.apiStatus.className = "api-status";
  refs.apiStatus.textContent = "填写大模型参数后可验证 API。若某些视频字幕受限，请在下方填入 Bilibili Cookie。";
  openModal(refs.apiModal);
}

async function validateApiSettings() {
  const settings = readApiSettingsFromForm();

  if (!settings.apiUrl || !settings.apiKey || !settings.model) {
    refs.apiStatus.className = "api-status error";
    refs.apiStatus.textContent = "请完整填写 API URL、API Key、模型名称。";
    return;
  }

  refs.apiStatus.className = "api-status";
  refs.apiStatus.textContent = "验证中...";

  try {
    const response = await fetch("/api/validate-api", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(settings)
    });

    const payload = await response.json();
    if (!response.ok || !payload.ok) {
      throw new Error(payload.error || "验证失败");
    }

    refs.apiStatus.className = "api-status success";
    refs.apiStatus.textContent = `验证成功：${payload.preview || "已收到模型响应"}`;

    state.apiSettings = settings;
    writeJsonStorage(STORAGE_KEYS.api, settings);
    showToast("API 验证通过");
  } catch (error) {
    refs.apiStatus.className = "api-status error";
    refs.apiStatus.textContent = `验证失败：${normalizeErrorMessage(error, "请求失败")}`;
  }
}

function readApiSettingsFromForm() {
  return {
    apiUrl: refs.apiUrlInput.value.trim(),
    apiKey: refs.apiKeyInput.value.trim(),
    model: refs.apiModelInput.value.trim(),
    biliCookie: normalizeBiliCookieInput(refs.biliCookieInput.value)
  };
}

function openModal(modal) {
  if (!modal) {
    return;
  }
  modal.classList.remove("hidden");
}

function closeModal(modal) {
  if (!modal) {
    return;
  }
  modal.classList.add("hidden");
}

function restoreByHash() {
  const hash = location.hash.replace(/^#/, "").trim();

  if (!hash || hash === "history") {
    switchView("history");
    refs.crumbText.textContent = "我的总结 / 未分类";
    return;
  }

  if (!hash.startsWith("video=")) {
    switchView("history");
    return;
  }

  const id = decodeURIComponent(hash.slice("video=".length));
  if (!id) {
    switchView("history");
    return;
  }

  const exists = state.videos.some((item) => item.id === id);
  if (exists) {
    openDetail(id);
  } else {
    switchView("history");
  }
}

function getCurrentVideo() {
  return state.videos.find((item) => item.id === state.currentVideoId) || null;
}

function persistVideos() {
  writeJsonStorage(STORAGE_KEYS.videos, state.videos);
  refs.folderCount.textContent = String(state.videos.length);
}

function readJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      return fallback;
    }
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function normalizeSubtitleItems(list) {
  if (!Array.isArray(list) || list.length === 0) {
    return [];
  }

  const normalized = [];

  for (const item of list) {
    const text = String(item.content || "")
      .replace(/\s+/g, " ")
      .replace(/[，,]\s*([，,])+/g, "，")
      .trim();
    if (!text) {
      continue;
    }

    const from = Number(item.from) || 0;
    const to = Math.max(from, Number(item.to) || from);
    const duration = Math.max(0, to - from);

    const looksTooLong = text.length > 46 || /[。！？!?；;：:，,]/.test(text);
    if (!looksTooLong) {
      normalized.push({
        from,
        to: to > from ? to : from + 1.2,
        content: text
      });
      continue;
    }

    const parts = splitSubtitleText(text);
    if (!parts.length) {
      normalized.push({
        from,
        to: to > from ? to : from + 1.2,
        content: text
      });
      continue;
    }

    let cursor = from;
    const baseDuration = duration > 0 ? duration : Math.max(parts.join("").length * 0.26, parts.length * 1.1);
    const totalChars = Math.max(parts.reduce((acc, part) => acc + part.length, 0), 1);

    for (let index = 0; index < parts.length; index += 1) {
      const part = parts[index];
      const ratio = part.length / totalChars;
      const span = Math.max(0.9, baseDuration * ratio);
      const end = index === parts.length - 1 ? Math.max(cursor + span, from + baseDuration) : cursor + span;

      normalized.push({
        from: cursor,
        to: end,
        content: part
      });

      cursor = end;
    }
  }

  normalized.sort((a, b) => a.from - b.from);

  const deduped = [];
  for (const item of normalized) {
    const prev = deduped[deduped.length - 1];
    const sameText = prev && prev.content === item.content;
    const closeTime = prev && Math.abs(item.from - prev.from) < 0.8;
    if (sameText && closeTime) {
      continue;
    }
    deduped.push(item);
  }

  return deduped;
}

function splitSubtitleText(text) {
  const parts = String(text)
    .split(/(?<=[。！？!?；;])\s*|(?<=，|,)\s{1,}|(?<=\])\s+/)
    .map((item) => item.trim())
    .filter(Boolean);

  if (!parts.length) {
    return [text];
  }

  const flatten = [];
  for (const part of parts) {
    if (part.length <= 34) {
      flatten.push(part);
      continue;
    }

    const pieces = part.match(/.{1,28}/g) || [part];
    flatten.push(...pieces.map((piece) => piece.trim()).filter(Boolean));
  }

  return flatten;
}

function mergeSubtitles(list, mergeLevel = 30) {
  if (!Array.isArray(list) || list.length === 0) {
    return [];
  }

  const level = Math.max(0, Math.min(100, Number(mergeLevel) || 0));
  if (list.length <= 1) {
    return list.slice();
  }

  // 目标条数：0 -> 原始条数，100 -> 1 条，保证连续梯度
  const rawCount = list.length;
  const targetCount = Math.max(1, Math.round(rawCount - ((rawCount - 1) * level / 100)));
  const breakCount = targetCount - 1;

  const boundaries = [];
  for (let i = 0; i < rawCount - 1; i += 1) {
    const left = list[i];
    const right = list[i + 1];
    const gap = Math.max(0, Number(right.from || 0) - Number(left.to || left.from || 0));
    const leftText = String(left.content || "");
    const rightText = String(right.content || "");

    let score = gap;
    if (/[。！？.!?]$/.test(leftText)) {
      score += 1.8;
    } else if (/[；;：:]$/.test(leftText)) {
      score += 1.1;
    } else if (/[，,]$/.test(leftText)) {
      score += 0.45;
    }

    const combinedLen = leftText.length + rightText.length;
    if (combinedLen > 120) {
      score += 0.9;
    } else if (combinedLen > 90) {
      score += 0.45;
    }

    const jumpTopic = /^(但是|不过|然而|此外|另外|总结|最后|所以|然后|接着)/.test(rightText);
    if (jumpTopic) {
      score += 0.55;
    }

    boundaries.push({ index: i, score });
  }

  // 分数越高越应该保留断点；其余断点被合并
  boundaries.sort((a, b) => b.score - a.score);
  const keepBreakIndexes = new Set(
    boundaries.slice(0, Math.max(0, Math.min(boundaries.length, breakCount))).map((item) => item.index)
  );

  const merged = [];
  let current = {
    from: Number(list[0].from) || 0,
    to: Number(list[0].to) || Number(list[0].from) || 0,
    content: String(list[0].content || "")
  };

  for (let i = 0; i < rawCount - 1; i += 1) {
    const next = list[i + 1];
    const shouldBreak = keepBreakIndexes.has(i);

    if (shouldBreak) {
      merged.push(current);
      current = {
        from: Number(next.from) || 0,
        to: Number(next.to) || Number(next.from) || 0,
        content: String(next.content || "")
      };
      continue;
    }

    current.to = Number(next.to) || Number(next.from) || current.to;
    current.content = `${current.content} ${String(next.content || "")}`.trim();
  }

  merged.push(current);
  return merged;
}

function extractBvid(input) {
  const match = String(input).match(/BV[0-9A-Za-z]{10,}/);
  return match ? match[0] : "";
}

function detectPlatform(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.includes("youtube.com") || host.includes("youtu.be")) {
      return "youtube";
    }
    return "url";
  } catch {
    return "url";
  }
}

function normalizeUrl(source) {
  try {
    return new URL(source).toString();
  } catch {
    return source;
  }
}

function formatClock(seconds) {
  const safe = Number.isFinite(Number(seconds)) ? Math.max(0, Number(seconds)) : 0;
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatDuration(seconds) {
  const safe = Math.max(0, Number(seconds) || 0);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function formatDateTime(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "-";
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  const second = String(date.getSeconds()).padStart(2, "0");

  return `${year}-${month}-${day} ${hour}:${minute}:${second}`;
}

function buildShareUrl() {
  const url = new URL(window.location.href);
  if (state.currentVideoId) {
    url.hash = `video=${encodeURIComponent(state.currentVideoId)}`;
  } else {
    url.hash = "history";
  }
  return url.toString();
}

function subtitlesToText(list) {
  if (!Array.isArray(list) || list.length === 0) {
    return "";
  }
  return list.map((item) => `[${formatClock(item.from)}] ${item.content}`).join("\n");
}

function subtitlesToPlainText(list) {
  if (!Array.isArray(list) || list.length === 0) {
    return "";
  }
  return list.map((item) => item.content).join("\n");
}

function subtitlesToSrt(list) {
  if (!Array.isArray(list) || list.length === 0) {
    return "";
  }

  return list.map((item, index) => {
    const start = formatSrtClock(item.from);
    const endSec = Math.max(Number(item.to) || 0, Number(item.from) + 1.1);
    const end = formatSrtClock(endSec);
    return `${index + 1}\n${start} --> ${end}\n${item.content}\n`;
  }).join("\n");
}

function formatSrtClock(seconds) {
  const safe = Number.isFinite(Number(seconds)) ? Math.max(0, Number(seconds)) : 0;
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.floor((safe - Math.floor(safe)) * 1000);
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

async function copyCurrentSubtitles() {
  const list = state.displaySubtitles;
  if (!Array.isArray(list) || list.length === 0) {
    showToast("当前没有可复制的字幕");
    return;
  }

  await copyText(subtitlesToText(list));
  showToast("复制字幕成功");
}

function downloadCurrentSubtitles(format) {
  const video = getCurrentVideo();
  const list = state.displaySubtitles;

  if (!video || !Array.isArray(list) || list.length === 0) {
    showToast("当前没有可下载的字幕");
    return;
  }

  let content = "";
  let ext = "txt";
  let suffix = "字幕_时间戳";

  if (format === "srt") {
    content = subtitlesToSrt(list);
    ext = "srt";
    suffix = "字幕";
  } else if (format === "txt_plain") {
    content = subtitlesToPlainText(list);
    ext = "txt";
    suffix = "字幕_纯文本";
  } else {
    content = subtitlesToText(list);
    ext = "txt";
    suffix = "字幕_时间戳";
  }

  if (!content) {
    showToast("字幕内容为空");
    return;
  }

  const filename = `${safeFileName(video.title)}_${suffix}.${ext}`;
  downloadTextFile(content, filename);
  showToast("字幕下载成功");
}

function buildBiliHeaders() {
  const cookie = normalizeBiliCookieInput(state.apiSettings?.biliCookie || "");
  if (!cookie) {
    return {};
  }
  return {
    "x-bili-cookie": cookie
  };
}

function normalizeBiliCookieInput(input) {
  let cookie = String(input || "").trim();
  if (!cookie) {
    return "";
  }

  cookie = cookie.replace(/^cookie:\s*/i, "");
  cookie = cookie.replace(/[\r\n]+/g, "; ");
  cookie = cookie.replace(/\s*;\s*/g, "; ");
  cookie = cookie.replace(/\s{2,}/g, " ").trim();

  const hasPair = cookie.includes("=");
  const hasSessData = /(^|;\s*)SESSDATA=/i.test(cookie);
  const looksLikeSessDataValue = /^[A-Za-z0-9%._~-]{20,}$/.test(cookie);

  if (!hasPair && looksLikeSessDataValue) {
    cookie = `SESSDATA=${cookie}`;
  } else if (hasPair && !hasSessData) {
    const maybeSingleValue = cookie.replace(/;\s*/g, "");
    if (/^[A-Za-z0-9%._~-]{20,}$/.test(maybeSingleValue)) {
      cookie = `SESSDATA=${maybeSingleValue}`;
    }
  }

  return cookie;
}

async function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const input = document.createElement("textarea");
  input.value = text;
  document.body.appendChild(input);
  input.select();
  document.execCommand("copy");
  document.body.removeChild(input);
}

function downloadTextFile(content, filename) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

function makePlaceholderCover(label) {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="640" height="360">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#efe9ff"/>
          <stop offset="100%" stop-color="#d8dff8"/>
        </linearGradient>
      </defs>
      <rect width="640" height="360" fill="url(#bg)"/>
      <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#7a57ef" font-size="44" font-family="Microsoft YaHei">${escapeXml(label)}</text>
    </svg>
  `;

  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function showToast(message) {
  refs.toast.textContent = message;
  refs.toast.classList.remove("hidden");

  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    refs.toast.classList.add("hidden");
  }, 1800);
}

function normalizeErrorMessage(error, fallback = "请求失败") {
  const message = String(error?.message || "").trim();

  if (!message) {
    return fallback;
  }

  if (message === "Failed to fetch") {
    return "无法连接后端接口。请确认使用 http://localhost:3000 打开页面，并保持 npm run dev 正在运行。";
  }

  return message;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function shorten(text, maxLength) {
  if (!text || text.length <= maxLength) {
    return text;
  }
  return `${text.slice(0, maxLength)}...`;
}

function safeFileName(text) {
  return String(text || "video")
    .replace(/[\\/:*?"<>|]/g, "_")
    .slice(0, 80);
}

function generateId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `v_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
