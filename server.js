import express from "express";
import fetch from "node-fetch";
import crypto from "node:crypto";

const app = express();
const PORT = Number(process.env.PORT || 3000);
const BILIBILI_COOKIE_ENV = process.env.BILIBILI_COOKIE || "";

const WBI_MIXIN_KEY_ENC_TAB = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35,
  27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13,
  37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4,
  22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52
];

const wbiKeyCache = {
  imgKey: "",
  subKey: "",
  expiresAt: 0
};

app.use(express.json({ limit: "4mb" }));
app.use(express.static("public"));

function parseJsonSafe(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function normalizeCookieString(rawCookie) {
  let cookie = String(rawCookie || "").trim();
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

  return cookie.slice(0, 4096);
}

function resolveBiliCookie(req) {
  const fromHeader = String(req.get("x-bili-cookie") || "").trim();
  const fromEnv = String(BILIBILI_COOKIE_ENV || "").trim();
  const merged = fromHeader || fromEnv;
  if (!merged) {
    return "";
  }
  return normalizeCookieString(merged);
}

function getBilibiliHeaders(cookie = "") {
  const headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    Referer: "https://www.bilibili.com"
  };

  if (cookie) {
    headers.Cookie = cookie;
  }

  return headers;
}

function normalizeSubtitleUrl(rawUrl) {
  const value = String(rawUrl || "").trim();
  if (!value) {
    return "";
  }
  if (value.startsWith("http://") || value.startsWith("https://")) {
    return value;
  }
  if (value.startsWith("//")) {
    return `https:${value}`;
  }
  return "";
}

function isAllowedSubtitleHost(urlString) {
  try {
    const host = new URL(urlString).hostname.toLowerCase();
    return (
      host.endsWith("bilibili.com")
      || host.endsWith("hdslb.com")
      || host.endsWith("bilivideo.com")
    );
  } catch {
    return false;
  }
}

function getMixinKey(imgKey, subKey) {
  const raw = `${imgKey}${subKey}`;
  return WBI_MIXIN_KEY_ENC_TAB.map((index) => raw[index] || "").join("").slice(0, 32);
}

async function getWbiKeys() {
  if (wbiKeyCache.imgKey && wbiKeyCache.subKey && Date.now() < wbiKeyCache.expiresAt) {
    return { imgKey: wbiKeyCache.imgKey, subKey: wbiKeyCache.subKey };
  }

  const navRes = await fetch("https://api.bilibili.com/x/web-interface/nav", {
    headers: {
      "User-Agent": "Mozilla/5.0",
      Referer: "https://www.bilibili.com"
    }
  });

  const navText = await navRes.text();
  const navJson = parseJsonSafe(navText);
  const imgUrl = String(navJson?.data?.wbi_img?.img_url || "");
  const subUrl = String(navJson?.data?.wbi_img?.sub_url || "");

  const imgKey = imgUrl.slice(imgUrl.lastIndexOf("/") + 1, imgUrl.lastIndexOf("."));
  const subKey = subUrl.slice(subUrl.lastIndexOf("/") + 1, subUrl.lastIndexOf("."));

  if (!imgKey || !subKey) {
    throw new Error("无法获取 WBI 签名密钥");
  }

  wbiKeyCache.imgKey = imgKey;
  wbiKeyCache.subKey = subKey;
  wbiKeyCache.expiresAt = Date.now() + 8 * 60 * 1000;

  return { imgKey, subKey };
}

function signWbiParams(params, imgKey, subKey) {
  const chrFilter = /[!'()*]/g;
  const mixinKey = getMixinKey(imgKey, subKey);

  const query = Object.keys(params)
    .sort()
    .map((key) => {
      const value = String(params[key] ?? "").replace(chrFilter, "");
      return `${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
    })
    .join("&");

  const wRid = crypto.createHash("md5").update(`${query}${mixinKey}`).digest("hex");
  return `${query}&w_rid=${wRid}`;
}

async function fetchPlayerInfo({ aid, cid, cookie }) {
  const headers = getBilibiliHeaders(cookie);

  try {
    const { imgKey, subKey } = await getWbiKeys();
    const params = {
      aid,
      cid,
      isGaiaAvoided: false,
      web_location: 1315873,
      wts: Math.floor(Date.now() / 1000)
    };

    const signedQuery = signWbiParams(params, imgKey, subKey);
    const wbiUrl = `https://api.bilibili.com/x/player/wbi/v2?${signedQuery}`;

    const wbiRes = await fetch(wbiUrl, { headers });
    const wbiText = await wbiRes.text();
    const wbiJson = parseJsonSafe(wbiText);

    if (wbiJson && wbiJson.code === 0) {
      return { status: wbiRes.status, data: wbiJson };
    }
  } catch {
    // fall through to v2
  }

  const v2Url = `https://api.bilibili.com/x/player/v2?aid=${encodeURIComponent(aid)}&cid=${encodeURIComponent(cid)}`;
  const v2Res = await fetch(v2Url, { headers });
  const v2Text = await v2Res.text();
  const v2Json = parseJsonSafe(v2Text);

  if (!v2Json) {
    throw new Error("字幕接口响应解析失败");
  }

  return { status: v2Res.status, data: v2Json };
}

function normalizeApiBase(rawUrl) {
  const value = String(rawUrl || "").trim();
  if (!value) {
    return "";
  }

  try {
    const parsed = new URL(value);
    parsed.hash = "";
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return value.replace(/\/+$/, "");
  }
}

function detectApiStyle({ apiUrl, model, apiKey }) {
  const lowerUrl = String(apiUrl || "").toLowerCase();
  const lowerModel = String(model || "").toLowerCase();
  const lowerKey = String(apiKey || "").toLowerCase();

  if (lowerUrl.includes("/messages")) {
    return "anthropic";
  }
  if (lowerUrl.includes("/responses")) {
    return "responses";
  }
  if (lowerUrl.includes("/chat/completions")) {
    return "chat";
  }
  if (lowerModel.includes("claude") || lowerKey.startsWith("sk-ant-")) {
    return "anthropic";
  }
  return "chat";
}

function joinUrlPath(baseUrl, extraPath) {
  const url = new URL(baseUrl);
  const prefix = url.pathname.replace(/\/+$/, "");
  const suffix = String(extraPath).startsWith("/") ? String(extraPath) : `/${String(extraPath)}`;
  url.pathname = `${prefix}${suffix}`;
  return url.toString();
}

function buildApiCandidates({ apiUrl, model, apiKey }) {
  const base = normalizeApiBase(apiUrl);
  if (!base) {
    return [];
  }

  let parsed;
  try {
    parsed = new URL(base);
  } catch {
    return [{ url: base, format: "chat" }];
  }

  const pathname = parsed.pathname.toLowerCase();
  if (pathname.includes("/chat/completions")) {
    return [{ url: base, format: "chat" }];
  }
  if (pathname.includes("/responses")) {
    return [{ url: base, format: "responses" }];
  }
  if (pathname.includes("/messages")) {
    return [{ url: base, format: "anthropic" }];
  }

  const preferred = detectApiStyle({ apiUrl: base, model, apiKey });
  const candidates = [];
  const seen = new Set();

  const pushCandidate = (url, format) => {
    const key = `${format}::${url}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    candidates.push({ url, format });
  };

  if (preferred === "anthropic") {
    pushCandidate(joinUrlPath(base, "/v1/messages"), "anthropic");
    pushCandidate(joinUrlPath(base, "/messages"), "anthropic");
    pushCandidate(base, "anthropic");
    pushCandidate(base, "chat");
    pushCandidate(joinUrlPath(base, "/v1/chat/completions"), "chat");
    pushCandidate(joinUrlPath(base, "/chat/completions"), "chat");
    pushCandidate(joinUrlPath(base, "/v1/responses"), "responses");
  } else {
    pushCandidate(joinUrlPath(base, "/v1/chat/completions"), "chat");
    pushCandidate(joinUrlPath(base, "/chat/completions"), "chat");
    pushCandidate(base, "chat");
    pushCandidate(joinUrlPath(base, "/v1/responses"), "responses");
    pushCandidate(joinUrlPath(base, "/responses"), "responses");
    pushCandidate(base, "anthropic");
    pushCandidate(joinUrlPath(base, "/v1/messages"), "anthropic");
  }

  return candidates;
}

function extractContentFromArray(contentArray) {
  if (!Array.isArray(contentArray)) {
    return "";
  }

  return contentArray
    .map((item) => {
      if (typeof item === "string") {
        return item;
      }
      if (typeof item?.text === "string") {
        return item.text;
      }
      if (typeof item?.content === "string") {
        return item.content;
      }
      return "";
    })
    .join("\n")
    .trim();
}

function extractModelText(payload) {
  if (!payload || typeof payload !== "object") {
    return "";
  }

  if (typeof payload.output_text === "string" && payload.output_text.trim()) {
    return payload.output_text.trim();
  }

  if (Array.isArray(payload.output) && payload.output.length > 0) {
    const responseText = payload.output
      .map((entry) => {
        if (Array.isArray(entry?.content)) {
          return entry.content
            .map((part) => {
              if (typeof part?.text === "string") {
                return part.text;
              }
              if (typeof part?.content === "string") {
                return part.content;
              }
              return "";
            })
            .join("\n");
        }
        return "";
      })
      .join("\n")
      .trim();

    if (responseText) {
      return responseText;
    }
  }

  if (Array.isArray(payload.choices) && payload.choices.length > 0) {
    const first = payload.choices[0];

    if (typeof first?.message?.content === "string") {
      return first.message.content.trim();
    }

    if (Array.isArray(first?.message?.content)) {
      const fromArray = extractContentFromArray(first.message.content);
      if (fromArray) {
        return fromArray;
      }
    }

    if (typeof first?.text === "string") {
      return first.text.trim();
    }

    if (Array.isArray(first?.content)) {
      const fromArray = extractContentFromArray(first.content);
      if (fromArray) {
        return fromArray;
      }
    }
  }

  if (Array.isArray(payload.content) && payload.content.length > 0) {
    const fromArray = extractContentFromArray(payload.content);
    if (fromArray) {
      return fromArray;
    }
  }

  return "";
}

function extractApiError(payload, fallbackText) {
  if (payload && typeof payload === "object") {
    if (typeof payload.error?.message === "string") {
      return payload.error.message;
    }
    if (typeof payload.message === "string") {
      return payload.message;
    }
  }

  return String(fallbackText || "上游接口返回异常").slice(0, 300);
}

function normalizeTranscript(transcript) {
  const lines = String(transcript || "")
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const compact = [];
  for (const line of lines) {
    const content = line.replace(/^\[\d{2}:\d{2}\]\s*/g, "").trim();
    if (!content) {
      continue;
    }
    if (/^(嗯+|啊+|呃+|哈+|哦+|额+|[.,，。！？!?…\s]+)$/i.test(content)) {
      continue;
    }

    const prev = compact[compact.length - 1];
    const isNearDuplicate = prev && prev.content === content;
    if (isNearDuplicate) {
      continue;
    }

    compact.push({ line, content });
  }

  return compact.map((item) => item.line);
}

function chunkTranscriptLines(lines, maxChars = 7000, maxChunks = 4) {
  const chunks = [];
  let current = [];
  let currentLen = 0;

  for (const line of lines) {
    if (line.length > maxChars) {
      const parts = line.match(new RegExp(`.{1,${Math.max(500, maxChars - 200)}}`, "g")) || [line];
      for (const part of parts) {
        if (currentLen + part.length > maxChars && current.length) {
          chunks.push(current.join("\n"));
          current = [];
          currentLen = 0;
        }
        current.push(part);
        currentLen += part.length + 1;
      }
      continue;
    }

    if (currentLen + line.length > maxChars && current.length) {
      chunks.push(current.join("\n"));
      current = [];
      currentLen = 0;
    }

    current.push(line);
    currentLen += line.length + 1;
  }

  if (current.length) {
    chunks.push(current.join("\n"));
  }

  return chunks.slice(0, maxChunks);
}

function resolveLengthGuide(lengthOption) {
  if (lengthOption === "short") {
    return "目标长度约 600-900 字，突出结论。";
  }
  if (lengthOption === "medium") {
    return "目标长度约 1000-1600 字，兼顾细节与可读性。";
  }
  if (lengthOption === "long") {
    return "目标长度约 1800-2800 字，保留关键细节与上下文。";
  }
  return "目标长度按内容自动调整（建议 1000-1800 字）。";
}

function resolveToneGuide(toneOption) {
  const map = {
    auto: "语气自然、清晰、不过度夸张。",
    formal: "语气正式、严谨，少用口语。",
    casual: "语气轻松、口语化，但保持逻辑完整。",
    friendly: "语气友好，便于普通读者理解。",
    humor: "可少量幽默，但不牺牲准确性。",
    objective: "语气客观，中立陈述，少下判断。",
    academic: "语气偏学术，概念和论证更完整。"
  };
  return map[toneOption] || map.auto;
}

function resolveModeGuide(modeOption) {
  const map = {
    rich: "每个核心小节附 1 条【配图建议】（描述画面，不要虚构来源）。",
    lite: "仅在最关键的 2-3 个小节附【配图建议】。",
    plain: "不输出任何配图建议，仅输出文本。"
  };
  return map[modeOption] || map.rich;
}

function buildRequestPayload({ apiFormat, model, messages, maxTokens, temperature }) {
  if (apiFormat === "anthropic") {
    const systemText = messages
      .filter((item) => item.role === "system")
      .map((item) => String(item.content || "").trim())
      .filter(Boolean)
      .join("\n\n");

    const anthropicMessages = messages
      .filter((item) => item.role !== "system")
      .map((item) => ({
        role: item.role === "assistant" ? "assistant" : "user",
        content: String(item.content || "")
      }));

    const safeMessages = anthropicMessages.length
      ? anthropicMessages
      : [{ role: "user", content: messages.map((item) => item.content).join("\n\n") }];

    const payload = {
      model,
      max_tokens: maxTokens,
      temperature,
      messages: safeMessages
    };

    if (systemText) {
      payload.system = systemText;
    }

    return payload;
  }

  if (apiFormat === "responses") {
    return {
      model,
      input: messages
        .map((item) => `${item.role.toUpperCase()}: ${item.content}`)
        .join("\n\n"),
      max_output_tokens: maxTokens,
      temperature
    };
  }

  return {
    model,
    messages,
    max_tokens: maxTokens,
    temperature
  };
}

async function callModelApi({ apiUrl, apiKey, model, messages, maxTokens, temperature }) {
  const candidates = buildApiCandidates({ apiUrl, model, apiKey });
  if (!candidates.length) {
    return {
      ok: false,
      status: 400,
      error: "API URL 无效"
    };
  }

  let lastFailure = {
    ok: false,
    status: 502,
    error: "上游接口未返回可用结果"
  };

  for (const candidate of candidates) {
    const payload = buildRequestPayload({
      apiFormat: candidate.format,
      model,
      messages,
      maxTokens,
      temperature
    });

    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "x-api-key": apiKey
    };

    if (candidate.format === "anthropic") {
      headers["anthropic-version"] = "2023-06-01";
      headers["anthropic-auth-token"] = apiKey;
    }

    let response;
    try {
      response = await fetch(candidate.url, {
        method: "POST",
        headers,
        body: JSON.stringify(payload)
      });
    } catch (error) {
      lastFailure = {
        ok: false,
        status: 502,
        error: `请求失败：${error.message}`
      };
      continue;
    }

    const rawText = await response.text();
    const data = parseJsonSafe(rawText);

    if (!response.ok) {
      const errorMessage = extractApiError(data, rawText);
      lastFailure = {
        ok: false,
        status: response.status,
        error: errorMessage
      };

      if ([401, 403, 429].includes(response.status)) {
        return lastFailure;
      }

      continue;
    }

    const text = extractModelText(data);
    if (!text) {
      lastFailure = {
        ok: false,
        status: 502,
        error: "API 返回成功但未解析到文本内容"
      };
      continue;
    }

    return {
      ok: true,
      status: 200,
      text,
      raw: data,
      resolvedUrl: candidate.url
    };
  }

  return lastFailure;
}

app.get("/api/bilibili/view", async (req, res) => {
  const bvid = String(req.query.bvid || "").trim();
  if (!/^BV[0-9A-Za-z]+$/.test(bvid)) {
    res.status(400).json({ code: -1, message: "无效的 bvid" });
    return;
  }

  const cookie = resolveBiliCookie(req);

  try {
    const response = await fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`, {
      headers: getBilibiliHeaders(cookie)
    });

    const text = await response.text();
    const data = parseJsonSafe(text);

    if (!data) {
      res.status(502).json({ code: -1, message: "Bilibili 响应解析失败" });
      return;
    }

    res.status(response.status).json(data);
  } catch (error) {
    res.status(500).json({ code: -1, message: `拉取视频信息失败：${error.message}` });
  }
});

app.get("/api/bilibili/subtitle", async (req, res) => {
  const aid = String(req.query.aid || "").trim();
  const cid = String(req.query.cid || "").trim();

  if (!aid || !cid) {
    res.status(400).json({ code: -1, message: "缺少 aid 或 cid" });
    return;
  }

  const cookie = resolveBiliCookie(req);

  try {
    const result = await fetchPlayerInfo({ aid, cid, cookie });
    res.status(result.status).json(result.data);
  } catch (error) {
    res.status(500).json({ code: -1, message: `拉取字幕信息失败：${error.message}` });
  }
});

app.get("/api/bilibili/subtitle-content", async (req, res) => {
  const urlParam = String(req.query.url || "").trim();
  const subtitleUrl = normalizeSubtitleUrl(urlParam);

  if (!subtitleUrl || !isAllowedSubtitleHost(subtitleUrl)) {
    res.status(400).json({ code: -1, message: "无效或不允许的字幕地址" });
    return;
  }

  const cookie = resolveBiliCookie(req);

  try {
    const response = await fetch(subtitleUrl, {
      headers: getBilibiliHeaders(cookie)
    });

    const text = await response.text();
    const data = parseJsonSafe(text);

    if (!data) {
      res.status(502).json({ code: -1, message: "字幕内容解析失败" });
      return;
    }

    res.status(response.status).json(data);
  } catch (error) {
    res.status(500).json({ code: -1, message: `拉取字幕内容失败：${error.message}` });
  }
});

app.post("/api/validate-api", async (req, res) => {
  const { apiUrl, apiKey, model } = req.body || {};

  if (!apiUrl || !apiKey || !model) {
    res.status(400).json({ ok: false, error: "apiUrl、apiKey、model 均为必填项" });
    return;
  }

  try {
    const result = await callModelApi({
      apiUrl,
      apiKey,
      model,
      messages: [{ role: "user", content: "Reply with exactly: OK" }],
      maxTokens: 30,
      temperature: 0
    });

    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }

    res.json({
      ok: true,
      preview: result.text.slice(0, 120),
      resolvedUrl: result.resolvedUrl
    });
  } catch (error) {
    res.status(500).json({ ok: false, error: `验证异常：${error.message}` });
  }
});

app.post("/api/generate-summary", async (req, res) => {
  const {
    apiUrl,
    apiKey,
    model,
    title,
    transcript,
    options = {}
  } = req.body || {};

  if (!apiUrl || !apiKey || !model) {
    res.status(400).json({ ok: false, error: "请先配置 API 参数" });
    return;
  }

  if (!transcript || String(transcript).trim().length < 20) {
    res.status(400).json({ ok: false, error: "字幕内容过短，无法生成" });
    return;
  }

  const normalizedLines = normalizeTranscript(transcript);
  if (normalizedLines.length < 8) {
    res.status(400).json({ ok: false, error: "可用字幕太少，无法生成高质量文章" });
    return;
  }

  const normalizedTranscript = normalizedLines.join("\n");
  const chunks = chunkTranscriptLines(normalizedLines, 7000, 4);

  const modeOption = String(options.mode || "rich");
  const lengthOption = String(options.length || "auto");
  const toneOption = String(options.tone || "auto");
  const languageOption = String(options.language || "简体中文");

  const lengthGuide = resolveLengthGuide(lengthOption);
  const toneGuide = resolveToneGuide(toneOption);
  const modeGuide = resolveModeGuide(modeOption);

  try {
    let synthesisSource = normalizedTranscript;

    if (chunks.length > 1 || normalizedTranscript.length > 12000) {
      const chunkDigests = [];

      for (let index = 0; index < chunks.length; index += 1) {
        const chunk = chunks[index];
        const digestPrompt = [
          `视频标题：${title || "未命名视频"}`,
          `当前分片：${index + 1}/${chunks.length}`,
          "请从以下字幕分片中提炼“事实与观点”，不要写成散文。",
          "输出格式：",
          "1) 关键事实（3-8 条，尽量保留时间点）",
          "2) 主要观点（2-5 条）",
          "3) 可复用金句（0-3 条）",
          "4) 本片段疑点/不确定信息（如有）",
          "",
          "字幕分片：",
          chunk
        ].join("\n");

        const digestResult = await callModelApi({
          apiUrl,
          apiKey,
          model,
          messages: [
            {
              role: "system",
              content: "你是信息提炼助手，只保留可从字幕直接得到的内容。"
            },
            {
              role: "user",
              content: digestPrompt
            }
          ],
          maxTokens: 900,
          temperature: 0.2
        });

        if (!digestResult.ok) {
          res.status(digestResult.status).json({
            ok: false,
            error: `分片提炼失败（${index + 1}/${chunks.length}）：${digestResult.error}`
          });
          return;
        }

        chunkDigests.push(`### 分片 ${index + 1}\n${digestResult.text}`);
      }

      synthesisSource = chunkDigests.join("\n\n");
    }

    const prompt = [
      `视频标题：${title || "未命名视频"}`,
      `输出语言：${languageOption}`,
      `长度要求：${lengthGuide}`,
      `语气要求：${toneGuide}`,
      `模式要求：${modeGuide}`,
      "",
      "你要写一篇“可发布”的图文稿，严禁空话套话。",
      "写作要求：",
      "1. 必须先给“摘要”（3-5 句）。",
      "2. 然后输出 4-8 个小节，每节要有明确小标题。",
      "3. 每个小节尽量引用字幕中的关键信息（含时间点更好）。",
      "4. 若信息不完整，请明确写“字幕未给出”。不要编造。",
      "5. 结尾给“核心结论 + 可执行启发”。",
      "6. 输出为 Markdown。",
      "",
      "可用素材如下：",
      synthesisSource
    ].join("\n");

    const result = await callModelApi({
      apiUrl,
      apiKey,
      model,
      messages: [
        {
          role: "system",
          content: "你是一个专业的视频内容编辑，擅长从字幕中提炼重点并写成可读文章。"
        },
        {
          role: "user",
          content: prompt
        }
      ],
      maxTokens: lengthOption === "long" ? 2800 : 2200,
      temperature: 0.35
    });

    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }

    res.json({
      ok: true,
      summary: result.text
    });
  } catch (error) {
    res.status(500).json({ ok: false, error: `生成异常：${error.message}` });
  }
});

app.listen(PORT, () => {
  console.log(`VideoSeek clone server running at http://localhost:${PORT}`);
});
