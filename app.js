(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const demo = `你好，欢迎来到映词。

这是你的第一篇口播稿。你可以直接在这里编辑文字，调整上方的滚动速度和文字大小，找到最适合自己的节奏。

准备好了，就点击「开始提词」。看着镜头，放轻松，像平时聊天一样表达。

你的故事，值得被听见。`;
  const key = "yingci.teleprompter.v1";
  let data,
    storageBlocked = false;
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      data = JSON.parse(raw);
      if (
        !data ||
        !Array.isArray(data.docs) ||
        !data.docs.length ||
        data.docs.some(
          (d) =>
            !d ||
            typeof d.id !== "string" ||
            typeof d.title !== "string" ||
            typeof d.content !== "string",
        )
      )
        throw new Error("invalid data");
    }
  } catch (e) {
    storageBlocked = true;
  }
  if (!data || storageBlocked)
    data = {
      docs: [
        { id: Date.now().toString(), title: "我的第一篇口播稿", content: demo },
      ],
      current: null,
      settings: {},
    };
  const defaults = {
    speed: 4,
    paceMode: "speed",
    rate: 250,
    target: 90,
    highlight: true,
    immersive: true,
    fontSize: 48,
    lineHeight: 1.7,
    mirror: false,
    countdown: true,
    theme: "dark",
    readingWidth: 80,
    cue: 35,
    countdownSeconds: 3,
  };
  data.settings = {
    ...defaults,
    ...(data.settings && typeof data.settings === "object"
      ? data.settings
      : {}),
  };
  function clamp(value, min, max, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  }
  const modes = {
    speed: { min: 1, max: 10, step: 1, label: "滚动速度", unit: "档" },
    rate: { min: 60, max: 600, step: 10, label: "口播语速", unit: "字/分" },
    target: { min: 5, max: 3600, step: -5, label: "目标时长", unit: "秒" },
  };
  if (typeof data.settings.paceMode !== "string" || !Object.hasOwn(modes, data.settings.paceMode))
    data.settings.paceMode = "speed";
  for (const [key, mode] of Object.entries(modes)) {
    data.settings[key] = Math.round(clamp(data.settings[key], mode.min, mode.max, defaults[key]));
  }
  for (const key of ["highlight", "immersive"])
    data.settings[key] = data.settings[key] !== false;
  data.settings.fontSize = clamp(data.settings.fontSize, 24, 96, 48);
  data.settings.lineHeight = clamp(data.settings.lineHeight, 1.2, 2.4, 1.7);
  data.settings.readingWidth = clamp(data.settings.readingWidth, 40, 100, 80);
  data.settings.cue = clamp(data.settings.cue, 20, 60, 35);
  data.settings.mirror = data.settings.mirror === true;
  data.settings.countdown = data.settings.countdown !== false;
  data.settings.countdownSeconds = Number(data.settings.countdownSeconds);
  if (![3, 5, 10].includes(data.settings.countdownSeconds))
    data.settings.countdownSeconds = 3;
  if (!["dark", "light"].includes(data.settings.theme))
    data.settings.theme = "dark";
  if (!data.docs.some((d) => d.id === data.current))
    data.current = data.docs[0].id;
  let playing = false,
    frame = 0,
    lastTime = 0,
    scrollRemainder = 0,
    wordCount = 0,
    measureTimer = null,
    hideTimer = null,
    countTimer = null,
    toastTimer = null,
    positionTimer = null,
    positionReady = false,
    elapsedMs = 0,
    playingSince = 0;
  const current = () => data.docs.find((d) => d.id === data.current);
  function save() {
    if (storageBlocked) {
      $("saveStatus").textContent = "保存已暂停";
      toast("本地数据无法读取，已暂停保存以免覆盖原数据");
      return false;
    }
    try {
      localStorage.setItem(key, JSON.stringify(data));
      $("saveStatus").innerHTML = "<i></i> 已保存";
      return true;
    } catch (e) {
      $("saveStatus").textContent = "保存失败";
      toast("本地存储不可用，请及时导出稿件");
      return false;
    }
  }
  function toast(s) {
    $("toast").textContent = s;
    $("toast").classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("toast").classList.remove("show"), 2400);
  }
  function clock(value) {
    const seconds = Math.max(0, Math.floor(value));
    return [Math.floor(seconds / 60), seconds % 60]
      .map(n => String(n).padStart(2, "0")).join(":");
  }
  function distance() {
    const area = $("readingArea");
    return Math.max(0, area.scrollHeight - area.clientHeight);
  }
  function progressRatio() {
    const max = distance();
    if (!max) return 0;
    // scrollHeight is rounded to whole CSS pixels, scrollTop may be fractional.
    const position = $("readingArea").scrollTop + scrollRemainder;
    if (!playing && max - position < 1 && scrollRemainder === 0) return 1;
    return clamp(position / max, 0, 1, 0);
  }
  function totalSeconds(pixels) {
    const s = data.settings;
    if (!wordCount) return 0;
    if (s.paceMode === "rate") return wordCount * 60 / s.rate;
    if (s.paceMode === "target") return s.target;
    return pixels / (12 * s.speed);
  }
  function updateDuration() {
    const max = distance();
    const seconds = totalSeconds(max);
    const left = 1 - progressRatio();
    const remaining = "剩余 " + clock(Math.ceil(seconds * left));
    if ($("remainingTime").textContent !== remaining)
      $("remainingTime").textContent = remaining;
    const duration = clock(Math.ceil(seconds));
    if ($("duration").textContent !== duration) $("duration").textContent = duration;
  }
  // The hidden prompter keeps its layout so estimates use the actual line breaks.
  function measureScript() {
    clearTimeout(measureTimer);
    measureTimer = null;
    buildParagraphs($("content").value);
    updateDuration();
  }
  function stats(defer = false) {
    wordCount = $("content").value.replace(/\s/g, "").length;
    $("wordCount").textContent = wordCount;
    clearTimeout(measureTimer);
    if (defer && wordCount) measureTimer = setTimeout(measureScript, 140);
    else measureScript();
  }
  function renderDocs() {
    const sel = $("docSelect");
    sel.replaceChildren();
    data.docs.forEach((d) => {
      let o = document.createElement("option");
      o.value = d.id;
      o.textContent = d.title || "未命名稿件";
      sel.appendChild(o);
    });
    sel.value = data.current;
    $("docCount").textContent = data.docs.length;
  }
  function render() {
    let d = current();
    $("title").value = d.title;
    $("content").value = d.content;
    $("content").selectionStart = $("content").selectionEnd = 0;
    $("content").scrollTop = 0;
    renderDocs();
    stats();
    updateSettings();
  }
  // A logarithmic scale keeps short clips easy to select on a one-hour slider.
  function syncPace() {
    const s = data.settings, key = s.paceMode;
    const {min, max, unit, label} = modes[key];
    const value = s[key], timed = key === "target";
    $("paceMode").value = key;
    const input = $("paceNumber");
    input.min = min;
    input.max = max;
    input.value = value;
    input.setAttribute("aria-label", label + "，" + unit);
    input.title = min + " – " + max + " " + unit;
    $("paceUnit").textContent = unit;
    $("liveMode").textContent = label;
    $("liveSpeedValue").textContent = timed ? clock(value) : value + unit;
    for (const slider of [$("speed"), $("liveSpeed")]) {
      slider.min = timed ? 0 : min;
      slider.max = timed ? 1000 : max;
      slider.value = timed ? Math.round(1000 * Math.log(value/min) / Math.log(max/min)) : value;
      slider.setAttribute("aria-label", label);
      slider.setAttribute("aria-valuetext", value + unit);
    }
  }
  function updateSettings() {
    let s = data.settings;
    syncPace();
    $("fontValue").textContent = s.fontSize + " px";
    $("lineValue").textContent = Number(s.lineHeight).toFixed(1);
    $("prompterText").style.fontSize = s.fontSize + "px";
    $("prompterText").style.lineHeight = s.lineHeight;
    $("scrollContent").classList.toggle("mirrored", s.mirror);
    $("mirrorLive").setAttribute("aria-pressed", String(s.mirror));
    $("highlight").checked = s.highlight;
    $("immersive").checked = s.immersive;
    $("readingArea").classList.toggle("highlight", s.highlight);
    $("mirror").checked = s.mirror;
    $("prompter").dataset.theme = s.theme;
    document
      .querySelectorAll(".theme-option")
      .forEach((button) =>
        button.setAttribute(
          "aria-pressed",
          String(button.dataset.theme === s.theme),
        ),
      );
    $("themeLive").setAttribute(
      "aria-label",
      s.theme === "dark" ? "切换至白底黑字" : "切换至黑底白字",
    );
    $("themeLive").title =
      s.theme === "dark" ? "切换至白底黑字" : "切换至黑底白字";
    $("fontSize").value = s.fontSize;
    $("lineHeight").value = s.lineHeight;
    $("countdown").checked = s.countdown;
    $("livePanel").dataset.theme = $("prompter").hidden ? "light" : s.theme;
    $("liveWidth").value = s.readingWidth;
    $("liveWidthValue").textContent = s.readingWidth + "%";
    $("liveCue").value = s.cue;
    $("liveCueValue").textContent = s.cue + "%";
    $("countdownSeconds").value = s.countdownSeconds;
    $("countdownSeconds").disabled = !s.countdown;
    let area = $("readingArea");
    const line = s.fontSize * s.lineHeight;
    const cue = Math.max(line / 2, Math.min(area.clientHeight - line / 2,
      Math.max(60 + s.fontSize / 2, area.clientHeight * s.cue / 100)));
    $("prompter").style.setProperty("--cue-position", cue + "px");
    $("prompter").style.setProperty("--line", line + "px");
    for (const id of [
      "speed",
      "fontSize",
      "lineHeight",
      "liveWidth",
      "liveCue",
      "liveSpeed",
    ]) {
      const slider = $(id);
      slider.style.setProperty(
        "--fill",
        (100 * (slider.value - slider.min)) / (slider.max - slider.min) + "%",
      );
    }
    $("scrollContent").style.width = s.readingWidth + "%";
    if (area.clientHeight) {
      $("scrollContent").style.paddingTop = (cue - line / 2) + "px";
      $("scrollContent").style.paddingBottom = (area.clientHeight - cue + line / 2) + "px";
    }
    updateDuration();
  }
  $("title").addEventListener("input", (e) => {
    current().title = e.target.value;
    renderDocs();
    save();
  });
  $("content").addEventListener("input", (e) => {
    current().content = e.target.value;
    delete current().position;
    delete current().anchor;
    delete current().mark;
    stats(true);
    save();
  });
  $("docSelect").onchange = (e) => {
    data.current = e.target.value;
    render();
    save();
  };
  $("newDoc").onclick = () => {
    let d = {
      id: Date.now().toString() + Math.random().toString(36).slice(2, 6),
      title: "未命名稿件",
      content: "",
    };
    data.docs.unshift(d);
    data.current = d.id;
    render();
    save();
    $("title").focus();
    $("title").select();
  };
  $("deleteDoc").onclick = () => {
    if (!confirm("确定删除当前稿件？此操作无法撤销。")) return;
    data.docs = data.docs.filter((d) => d.id !== data.current);
    if (!data.docs.length)
      data.docs.push({
        id: Date.now().toString(),
        title: "未命名稿件",
        content: "",
      });
    data.current = data.docs[0].id;
    render();
    save();
    toast("稿件已删除");
  };
  $("clearBtn").onclick = () => {
    if (!$("content").value || !confirm("确定清空当前稿件内容？")) return;
    $("content").value = "";
    current().content = "";
    delete current().mark;
    delete current().position;
    delete current().anchor;
    stats();
    save();
  };
  function setReadingValue(key, value) {
    const anchor = positionReady ? readingAnchor() : null;
    scrollRemainder = 0;
    data.settings[key] = Number(value);
    updateSettings();
    if (anchor) restoreAnchor(anchor);
    save();
  }
  [
    ["fontSize", "fontSize"],
    ["lineHeight", "lineHeight"],
    ["liveWidth", "readingWidth"],
    ["liveCue", "cue"],
  ].forEach(
    ([id, key]) =>
      ($(id).oninput = (e) => setReadingValue(key, e.target.value)),
  );
  function changePace(value) {
    const key = data.settings.paceMode, { min, max } = modes[key];
    data.settings[key] = Math.round(clamp(value, min, max, data.settings[key]));
    updateSettings();
    save();
  }
  $("paceMode").onchange = (e) => {
    data.settings.paceMode = e.target.value;
    updateSettings();
    save();
  };
  $("paceNumber").onchange = (e) => {
    if (e.target.value === "") syncPace();
    else changePace(e.target.value);
  };
  $("paceNumber").addEventListener("focus", (e) => e.target.select());
  $("paceNumber").addEventListener("keydown", (e) => {
    if (e.key === "Enter") e.target.blur();
  });
  for (const slider of [$("speed"), $("liveSpeed")]) {
    slider.oninput = (e) => {
      const n = Number(e.target.value);
      const { min, max } = modes.target;
      changePace(data.settings.paceMode === "target" ? min * (max/min) ** (n/1000) : n);
    };
    slider.addEventListener("keydown", (e) => {
      if (data.settings.paceMode !== "target" || !e.code.startsWith("Arrow")) return;
      e.preventDefault();
      changePace(data.settings.target + (["ArrowUp","ArrowRight"].includes(e.code) ? 1 : -1));
    });
  }
  ["mirror", "countdown", "highlight", "immersive"].forEach(
    (k) =>
      ($(k).onchange = (e) => {
        data.settings[k] = e.target.checked;
        updateSettings();
        showControls();
        save();
      }),
  );
  document.querySelectorAll(".theme-option").forEach((button) =>
    button.addEventListener("click", () => {
      data.settings.theme = button.dataset.theme;
      updateSettings();
      save();
    }),
  );
  $("themeLive").onclick = () => {
    data.settings.theme = data.settings.theme === "dark" ? "light" : "dark";
    updateSettings();
    save();
  };
  $("mirrorLive").onclick = () => {
    data.settings.mirror = !data.settings.mirror;
    updateSettings();
    save();
  };
  function closeSettings(restoreFocus = true) {
    const panel = $("livePanel");
    if ($("prompter").hidden) {
      $("settingsHome").appendChild(panel);
      panel.classList.add("in-workspace");
      panel.setAttribute("role", "group");
      panel.hidden = false;
      updateSettings();
    } else {
      panel.hidden = true;
    }
    $("settingsLive").setAttribute("aria-expanded", "false");
    if (restoreFocus && !$("prompter").hidden) $("readingArea").focus();
    showControls();
  }
  $("settingsLive").onclick = () => {
    const panel = $("livePanel");
    if (!panel.hidden && !panel.classList.contains("in-workspace")) {
      closeSettings();
      return;
    }
    $("prompter").appendChild(panel);
    panel.classList.remove("in-workspace");
    panel.setAttribute("role", "dialog");
    updateSettings();
    panel.hidden = false;
    showControls();
    $("settingsLive").setAttribute("aria-expanded", "true");
    $("closePanel").focus();
  };
  $("closePanel").onclick = () => closeSettings();
  $("shortcuts").onclick = () => $("keyHelp").showModal();
  $("countdownSeconds").onchange = (e) => {
    data.settings.countdownSeconds = Number(e.target.value);
    updateSettings();
    save();
  };
  $("importBtn").onclick = () => $("fileInput").click();
  $("fileInput").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("文件超过 10 MB");
      const text = await file.text();
      if (!text.trim()) throw new Error("文件没有文本内容");
      const previous = data.current,
        d = {
          id: Date.now().toString() + Math.random().toString(36).slice(2, 6),
          title: file.name.replace(/\.(txt|md)$/i, "").slice(0, 60),
          content: text,
        };
      data.docs.unshift(d);
      data.current = d.id;
      if (!save()) {
        data.docs.shift();
        data.current = previous;
        render();
        return;
      }
      render();
      toast("稿件导入成功");
      $("backupPanel").hidden = true;
      $("backupToggle").setAttribute("aria-expanded", "false");
    } catch (err) {
      toast("导入失败：" + (err.message || "请重试"));
    } finally {
      e.target.value = "";
    }
  };
  $("exportBtn").onclick = () => {
    let d = current(),
      a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([d.content], { type: "text/plain;charset=utf-8" }),
    );
    a.download =
      (d.title || "未命名稿件").replace(/[\\/:*?"<>|]/g, "_") + ".txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  $("backupToggle").onclick = () => {
    const open = $("backupPanel").hidden;
    $("backupPanel").hidden = !open;
    $("backupToggle").setAttribute("aria-expanded", String(open));
  };
  $("backupExport").onclick = () => {
    const payload = {
      format: "yingci-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      docs: data.docs,
    };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json;charset=utf-8",
      }),
    );
    a.download =
      "映词稿件备份-" + new Date().toISOString().slice(0, 10) + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    $("backupPanel").hidden = true;
    $("backupToggle").setAttribute("aria-expanded", "false");
  };
  $("backupImport").onclick = () => $("backupFile").click();
  $("backupFile").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("文件过大");
      const backup = JSON.parse(await file.text());
      if (
        backup.format !== "yingci-backup" ||
        backup.version !== 1 ||
        !Array.isArray(backup.docs) ||
        !backup.docs.length ||
        backup.docs.length > 1000 ||
        backup.docs.some(
          (d) =>
            !d || typeof d.title !== "string" || typeof d.content !== "string",
        )
      )
        throw new Error("格式不正确");
      const imported = backup.docs.map((d, i) => ({
        id:
          Date.now().toString(36) +
          "-" +
          i +
          "-" +
          Math.random().toString(36).slice(2, 8),
        title: d.title.slice(0, 60),
        content: d.content,
        position: Number.isFinite(d.position)
          ? Math.max(0, Math.min(1, d.position))
          : 0,
        anchor: d.anchor && Number.isInteger(d.anchor.index) && Number.isFinite(d.anchor.fraction)
          ? {index: d.anchor.index, fraction: d.anchor.fraction} : undefined,
        mark: Number.isInteger(d.mark) && d.mark >= 0 ? d.mark : undefined,
      }));
      const previous = data.current;
      data.docs.unshift(...imported);
      data.current = imported[0].id;
      if (!save()) {
        data.docs.splice(0, imported.length);
        data.current = previous;
        render();
        return;
      }
      render();
      toast("已导入 " + imported.length + " 篇稿件，原有稿件已保留");
      $("backupPanel").hidden = true;
      $("backupToggle").setAttribute("aria-expanded", "false");
    } catch (err) {
      toast("无法导入：备份文件无效或过大");
    } finally {
      e.target.value = "";
    }
  };

  let wakeLock = null;
  let requestingWake = false;
  async function keepAwake() {
    if (wakeLock || requestingWake || !window.navigator?.wakeLock || document.hidden) return;
    requestingWake = true;
    try {
      const lock = await window.navigator.wakeLock.request("screen");
      if (!playing || document.hidden) await lock.release();
      else {
        wakeLock = lock;
        lock.addEventListener("release", () => {
          if (wakeLock === lock) wakeLock = null;
        });
      }
    } catch {
      // Browsers can decline a wake lock in power saving or embedded contexts.
    } finally {
      requestingWake = false;
    }
  }
  function showControls() {
    clearTimeout(hideTimer);
    $("prompter").classList.remove("quiet");
    if (!playing || !data.settings.immersive || !$("livePanel").hidden) return;
    hideTimer = setTimeout(() => {
      if (!playing || !$("livePanel").hidden || !data.settings.immersive) return;
      if (document.activeElement?.closest(".chrome") &&
          document.activeElement.matches(":focus-visible")) return;
      $("prompter").classList.add("quiet");
    }, 2500);
  }
  $("prompter").addEventListener("pointermove", showControls);
  $("prompter").addEventListener("pointerdown", showControls);
  $("prompter").addEventListener("focusin", showControls);
  $("prompter").addEventListener("wheel", showControls);

  function updateElapsed() {
    const seconds = Math.floor(
      (elapsedMs + (playing ? performance.now() - playingSince : 0)) / 1000,
    );
    const value = "· " + clock(seconds);
    if ($("elapsedTime").textContent !== value) $("elapsedTime").textContent = value;
  }
  function pause() {
    if (playing) {
      elapsedMs += performance.now() - playingSince;
      playingSince = 0;
    }
    playing = false;
    updateElapsed();
    if (wakeLock) {
      wakeLock.release().catch(() => {});
      wakeLock = null;
    }
    showControls();
    cancelAnimationFrame(frame);
    lastTime = 0;
    $("playBtn").classList.remove("playing");
    $("playBtn").setAttribute("aria-label", "播放");
    $("playState").textContent = "已暂停";
  }
  function tick(t) {
    if (!playing) return;
    updateElapsed();
    if (lastTime) {
      const area = $("readingArea"), max = distance();
      const seconds = totalSeconds(max);
      const next = area.scrollTop + scrollRemainder +
        (seconds ? Math.max(0, t - lastTime) * max / (1000 * seconds) : max);
      area.scrollTop = Math.min(next, max);
      // Preserve fractional CSS pixels even at non-integer display scaling.
      scrollRemainder = next - area.scrollTop;
      if (next >= max - 1e-7) {
        scrollRemainder = 0;
        pause();
        $("playState").textContent = "播放完成";
        $("readingArea").onscroll();
        return;
      }
      updateDuration();
    }
    lastTime = t;
    frame = requestAnimationFrame(tick);
  }
  function play() {
    if (playing) return;
    if (progressRatio() === 1) {
      $("readingArea").scrollTop = 0;
      scrollRemainder = 0;
      elapsedMs = 0;
    }
    playing = true;
    playingSince = lastTime = performance.now();
    $("playBtn").classList.add("playing");
    $("playBtn").setAttribute("aria-label", "暂停");
    $("playState").textContent = "正在提词";
    keepAwake();
    showControls();
    frame = requestAnimationFrame(tick);
  }
  function cancelCountdown() {
    clearInterval(countTimer);
    countTimer = null;
    $("countdownOverlay").hidden = true;
  }
  let paragraphs = [];
  function buildParagraphs(text) {
    const container = $("prompterText");
    container.replaceChildren();
    paragraphs = [];
    // Use textarea offsets, which normalize CRLF to LF.
    let offset = 0;
    for (const line of text.split("\n")) {
      if (line.trim()) {
        const node = document.createElement("div");
        node.className = "script-paragraph";
        node.dataset.index = String(paragraphs.length);
        node.textContent = line;
        node.style.marginTop =
          paragraphs.length && offset > paragraphs.at(-1).end + 1
            ? "0.65em"
            : "0";
        container.appendChild(node);
        paragraphs.push({ node, end: offset + line.length });
      }
      offset += line.length + 1;
    }
  }
  function paragraphOffset(index) {
    const area = $("readingArea");
    const top = paragraphs[index].node.getBoundingClientRect().top;
    return (
      top -
      area.getBoundingClientRect().top -
      parseFloat($("scrollContent").style.paddingTop)
    );
  }
  function currentParagraph() {
    let lo = 0,
      hi = paragraphs.length;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (paragraphOffset(mid) <= 1) lo = mid;
      else hi = mid;
    }
    return lo;
  }
  function showParagraph() {
    const index = currentParagraph();
    const label = "第 " + (index + 1) + " / " + paragraphs.length + " 段";
    if ($("sectionLabel").textContent !== label)
      $("sectionLabel").textContent = label;
    const mark = current().mark;
    const marked = mark === index;
    const button = $("markBtn");
    const action = marked ? "取消标记" : "标记当前段";
    if (button.title !== action + " (B)") {
      button.title = action + " (B)";
      button.setAttribute("aria-label", action);
      button.setAttribute("aria-pressed", String(marked));
    }
    const back = $("returnMark");
    back.hidden = !Number.isInteger(mark) || !paragraphs[mark];
    if (!back.hidden && back.textContent !== "回到第 " + (mark + 1) + " 段")
      back.textContent = "回到第 " + (mark + 1) + " 段";
  }
  function seekParagraph(index) {
    if (index < 0 || index >= paragraphs.length) return;
    scrollRemainder = 0;
    $("readingArea").scrollTop += paragraphOffset(index);
    if (positionReady) $("readingArea").onscroll();
  }
  // Keep a paragraph and a fraction of the distance to its successor.
  // Absolute pixels and total scroll percentages change when text wraps.
  function paragraphLength(index, top) {
    const area = $("readingArea");
    const end =
      index + 1 < paragraphs.length
        ? paragraphOffset(index + 1)
        : area.scrollHeight - area.clientHeight - area.scrollTop;
    return Math.max(1, end - top);
  }
  let lastAnchor = null;
  function readingAnchor() {
    const index = currentParagraph();
    const top = paragraphOffset(index);
    return {
      index,
      fraction: clamp(-top / paragraphLength(index, top), 0, 1, 0),
    };
  }
  function restoreAnchor(anchor) {
    if (
      !anchor ||
      !Number.isInteger(anchor.index) ||
      !paragraphs[anchor.index] ||
      !Number.isFinite(anchor.fraction) ||
      anchor.fraction < 0 ||
      anchor.fraction > 1
    )
      return;
    const top = paragraphOffset(anchor.index);
    $("readingArea").scrollTop +=
      top + paragraphLength(anchor.index, top) * anchor.fraction;
    if (positionReady) $("readingArea").onscroll();
  }
  function rememberPosition() {
    if (!positionReady) return;
    current().position = progressRatio();
    current().anchor = readingAnchor();
    save();
  }
  function beginPlayback(retake = false) {
    if (data.settings.countdown) {
      let n = retake ? 2 : data.settings.countdownSeconds;
      $("playState").textContent = "倒计时";
      $("playBtn").setAttribute("aria-label", "跳过倒计时");
      $("countdownOverlay").hidden = false;
      $("countdownNumber").textContent = n;
      countTimer = setInterval(() => {
        n--;
        if (n > 0) $("countdownNumber").textContent = n;
        else {
          cancelCountdown();
          play();
        }
      }, 1000);
    } else play();
  }
  function choosePosition(resume, cursor) {
    $("resumeCard").hidden = true;
    const area = $("readingArea");
    area.scrollTop = resume
      ? (current().position || 0) * (area.scrollHeight - area.clientHeight)
      : 0;
    if (resume) restoreAnchor(current().anchor);
    if (cursor != null) {
      const index = paragraphs.findIndex((p) => p.end >= cursor);
      seekParagraph(index < 0 ? paragraphs.length - 1 : index);
    }
    positionReady = true;
    area.onscroll();
    $("readingArea").focus();
    beginPlayback();
  }
  function start(cursor) {
    if (!current().content.trim()) {
      toast("先写下你的口播稿吧");
      $("content").focus();
      return;
    }
    positionReady = false;
    $("livePanel").hidden = true;
    scrollRemainder = 0;
    if (measureTimer) measureScript();
    $("liveTitle").textContent = current().title || "未命名稿件";
    $("prompter").hidden = false;
    $("prompter").appendChild($("toast"));
    document.querySelector(".app").inert = true;
    document.body.style.overflow = "hidden";
    $("readingArea").scrollTop = 0;
    updateSettings();
    pause();
    elapsedMs = 0;
    updateElapsed();
    $("livePanel").hidden = true;
    $("settingsLive").setAttribute("aria-expanded", "false");
    const position = Number(current().position) || 0;
    if (cursor == null && position > 0.01 && position < 0.99) {
      $("resumeInfo").textContent =
        "已阅读约 " + Math.round(position * 100) + "%，选择从哪里开始。";
      $("resumeCard").hidden = false;
      $("resumeBtn").focus();
    } else {
      $("resumeCard").hidden = true;
      choosePosition(false, cursor);
    }
  }
  function exit() {
    cancelCountdown();
    pause();
    clearTimeout(positionTimer);
    positionTimer = null;
    rememberPosition();
    positionReady = false;
    $("resumeCard").hidden = true;
    $("prompter").hidden = true;
    document.body.appendChild($("toast"));
    $("toast").classList.remove("show");
    document.querySelector(".app").inert = false;
    closeSettings(false);
    document.body.style.overflow = "";
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    $("startBtn").focus();
  }
  $("startOver").onclick = () => choosePosition(false);
  $("resumeBtn").onclick = () => choosePosition(true);
  function jumpParagraph(direction) {
    if (!positionReady) return;
    seekParagraph(currentParagraph() + direction);
    $("readingArea").focus();
  }
  $("prevParagraph").onclick = () => jumpParagraph(-1);
  $("nextParagraph").onclick = () => jumpParagraph(1);
  $("retake").onclick = () => {
    if (!positionReady) return;
    cancelCountdown();
    pause();
    seekParagraph(currentParagraph());
    $("readingArea").focus();
    beginPlayback(true);
  };
  $("markBtn").onclick = () => {
    if (!positionReady) return;
    const index = currentParagraph();
    if (current().mark === index) delete current().mark;
    else current().mark = index;
    showParagraph();
    if (save()) toast(current().mark === index ? "已标记第 " + (index + 1) + " 段" : "已取消标记");
    $("readingArea").focus();
  };
  $("returnMark").onclick = () => {
    if (!positionReady) return;
    if (!paragraphs[current().mark]) return toast("按 B 标记当前段");
    seekParagraph(current().mark);
    $("readingArea").focus();
  };
  $("startBtn").onclick = () => start();
  $("fromCursor").onclick = () => start($("content").selectionStart);
  $("content").addEventListener("keydown", (event) => {
    if (
      !event.isComposing &&
      (event.ctrlKey || event.metaKey) &&
      event.key === "Enter"
    ) {
      event.preventDefault();
      $("fromCursor").click();
    }
  });
  $("exitBtn").onclick = exit;
  $("countdownOverlay").onclick = () => $("playBtn").click();
  $("playBtn").onclick = () => {
    if (!$("resumeCard").hidden) return;
    if (countTimer) {
      cancelCountdown();
      play();
    } else playing ? pause() : play();
  };
  $("restartBtn").onclick = () => {
    if (!positionReady) return;
    $("readingArea").scrollTop = 0;
    scrollRemainder = 0;
    elapsedMs = 0;
    if (playing) playingSince = lastTime = performance.now();
    updateElapsed();
    $("readingArea").onscroll();
  };
  document.addEventListener("fullscreenchange", () => {
    const text = document.fullscreenElement ? "退出全屏" : "全屏";
    $("fullLabel").textContent = text;
    $("fullBtn").title = text;
    $("fullBtn").setAttribute("aria-label", text);
  });
  $("fullBtn").onclick = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => toast("无法退出全屏"));
      return;
    }
    if (typeof $("prompter").requestFullscreen !== "function") {
      toast("当前浏览器不支持全屏");
      return;
    }
    $("prompter")
      .requestFullscreen()
      .catch(() => toast("无法进入全屏"));
  };
  $("readingArea").onscroll = () => {
    if (!positionReady) return;
    lastAnchor = readingAnchor();
    showParagraph();
    updateDuration();
    const ratio = progressRatio();
    if (!playing && ratio < 1 && $("playState").textContent === "播放完成")
      $("playState").textContent = "已暂停";
    $("progress").value = Math.round(ratio * 1000);
    $("progress").style.setProperty("--fill", 100 * ratio + "%");
    const percent = "· " + Math.round(ratio * 100) + "%";
    if ($("progressLabel").textContent !== percent) $("progressLabel").textContent = percent;
    if (positionReady && !positionTimer) {
      positionTimer = setTimeout(() => {
        positionTimer = null;
        rememberPosition();
      }, 1000);
    }
  };
  $("progress").oninput = (e) => {
    let a = $("readingArea");
    scrollRemainder = 0;
    a.scrollTop =
      ((a.scrollHeight - a.clientHeight) * Number(e.target.value)) / 1000;
    a.onscroll();
  };
  document.addEventListener("keydown", (e) => {
    if (e.code === "Escape" && !$("backupPanel").hidden) {
      $("backupPanel").hidden = true;
      $("backupToggle").setAttribute("aria-expanded", "false");
      $("backupToggle").focus();
      return;
    }
    if (
      e.code === "Escape" &&
      !$("prompter").hidden &&
      !$("livePanel").hidden
    ) {
      e.preventDefault();
      closeSettings();
      return;
    }
    if ($("prompter").hidden) return;
    showControls();
    if (!$("resumeCard").hidden && e.code !== "Escape") return;
    if (e.target.matches("input, select, textarea") && e.code !== "Escape" &&
        !(e.target.matches('input[type="range"]') && ["Space", "KeyB", "KeyR"].includes(e.code)))
      return;
    if (e.code === "Escape") {
      exit();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (e.code === "KeyR" || e.code === "KeyB") {
      e.preventDefault();
      if (!e.repeat) $(e.code === "KeyR" ? "retake" : e.shiftKey ? "returnMark" : "markBtn").click();
      return;
    }
    if (e.code === "Space") {
      if (e.target.matches("button:focus-visible") && e.target !== $("playBtn")) return;
      e.preventDefault();
      if (!e.repeat) $("playBtn").click();
    }
    if (e.code === "ArrowLeft") {
      e.preventDefault();
      jumpParagraph(-1);
    }
    if (e.code === "ArrowRight") {
      e.preventDefault();
      jumpParagraph(1);
    }
    if (e.code === "ArrowUp" || e.code === "ArrowDown") {
      e.preventDefault();
      const mode = data.settings.paceMode;
      changePace(data.settings[mode] + modes[mode].step * (e.code === "ArrowUp" ? 1 : -1));
    }
  });
  let touchStart = null;
  $("readingArea").addEventListener("click", (event) => {
    if (event.pointerType === "touch" || !positionReady || playing || countTimer) return;
    if (!$("livePanel").hidden) return;
    const node = event.target.closest(".script-paragraph");
    if (node && !window.getSelection()?.toString()) seekParagraph(Number(node.dataset.index));
  });
  $("readingArea").addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch")
      touchStart = {
        x: e.clientX,
        y: e.clientY,
      };
  });
  $("readingArea").addEventListener("pointercancel", () => {
    touchStart = null;
  });
  $("readingArea").addEventListener("pointerup", (e) => {
    if (!touchStart || e.pointerType !== "touch") return;
    const moved =
      Math.hypot(e.clientX - touchStart.x, e.clientY - touchStart.y) > 12;
    touchStart = null;
    if (!moved && $("resumeCard").hidden && $("livePanel").hidden)
      $("playBtn").click();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && !$("prompter").hidden && (playing || countTimer)) {
      cancelCountdown();
      pause();
      $("playState").textContent = "切换后台已暂停";
    }
  });
  document.addEventListener("click", (e) => {
    if (!$("backupPanel").hidden && !e.target.closest(".backup-menu")) {
      $("backupPanel").hidden = true;
      $("backupToggle").setAttribute("aria-expanded", "false");
    }
  });
  window.addEventListener("resize", () => {
    if (positionReady) scrollRemainder = 0;
    updateSettings();
    if (positionReady) restoreAnchor(lastAnchor);
  });
  window.addEventListener("pagehide", () => {
    if (positionReady) rememberPosition();
  });
  render();
  if (storageBlocked) {
    $("saveStatus").textContent = "保存已暂停";
    toast("本地数据无法读取，已暂停保存以免覆盖原数据");
  }
})();
