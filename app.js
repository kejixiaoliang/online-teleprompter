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
  data.settings.speed = Math.round(clamp(data.settings.speed, 1, 10, 4));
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
  function stats() {
    const n = $("content").value.replace(/\s/g, "").length;
    $("wordCount").textContent = n;
    const seconds = Math.ceil((n / 250) * 60);
    $("duration").textContent =
      seconds < 60
        ? seconds + " 秒"
        : Math.floor(seconds / 60) +
          " 分 " +
          (seconds % 60 ? (seconds % 60) + " 秒" : "");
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
  }
  function render() {
    let d = current();
    $("title").value = d.title;
    $("content").value = d.content;
    $("content").selectionStart = $("content").selectionEnd = 0;
    $("content").scrollTop = 0;
    renderDocs();
    stats();
    ["speed", "fontSize", "lineHeight"].forEach(
      (k) => ($(k).value = data.settings[k]),
    );
    $("mirror").checked = data.settings.mirror;
    $("countdown").checked = data.settings.countdown;
    updateSettings();
  }
  function updateSettings() {
    let s = data.settings;
    $("speedValue").textContent = s.speed + " / 10";
    $("fontValue").textContent = s.fontSize + " px";
    $("lineValue").textContent = Number(s.lineHeight).toFixed(1);
    $("liveSpeed").value = s.speed;
    $("liveSpeedValue").textContent = s.speed;
    $("prompterText").style.fontSize = s.fontSize + "px";
    $("prompterText").style.lineHeight = s.lineHeight;
    $("scrollContent").classList.toggle("mirrored", s.mirror);
    $("mirrorLive").textContent = s.mirror ? "镜像：开" : "镜像";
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
    $("speed").value = s.speed;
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
    area.style.setProperty("--cue-position", s.cue + "%");
    area.style.setProperty("--line", s.fontSize * s.lineHeight + "px");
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
      $("scrollContent").style.paddingTop =
        (area.clientHeight * s.cue) / 100 + "px";
      $("scrollContent").style.paddingBottom =
        area.clientHeight * (1 - s.cue / 100) + "px";
    }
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
    stats();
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
    delete current().position;
    delete current().anchor;
    stats();
    save();
  };
  function setReadingValue(key, value) {
    const anchor = positionReady ? readingAnchor() : null;
    data.settings[key] = Number(value);
    updateSettings();
    if (anchor) restoreAnchor(anchor);
    save();
  }
  [
    ["speed", "speed"],
    ["fontSize", "fontSize"],
    ["lineHeight", "lineHeight"],
    ["liveWidth", "readingWidth"],
    ["liveCue", "cue"],
    ["liveSpeed", "speed"],
  ].forEach(
    ([id, key]) =>
      ($(id).oninput = (e) => setReadingValue(key, e.target.value)),
  );
  ["mirror", "countdown"].forEach(
    (k) =>
      ($(k).onchange = (e) => {
        data.settings[k] = e.target.checked;
        updateSettings();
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
    if (restoreFocus && !$("prompter").hidden) $("settingsLive").focus();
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
    $("settingsLive").setAttribute("aria-expanded", "true");
    $("closePanel").focus();
  };
  $("closePanel").onclick = () => closeSettings();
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

  function updateElapsed() {
    const seconds = Math.floor(
      (elapsedMs + (playingSince ? Date.now() - playingSince : 0)) / 1000,
    );
    $("elapsedTime").textContent =
      "· " +
      String(Math.floor(seconds / 60)).padStart(2, "0") +
      ":" +
      String(seconds % 60).padStart(2, "0");
  }
  function pause() {
    if (playingSince) {
      elapsedMs += Date.now() - playingSince;
      playingSince = 0;
    }
    updateElapsed();
    playing = false;
    cancelAnimationFrame(frame);
    lastTime = 0;
    scrollRemainder = 0;
    $("playBtn").textContent = "▶";
    $("playBtn").setAttribute("aria-label", "播放");
    $("playState").textContent = "已暂停";
  }
  function tick(t) {
    if (!playing) return;
    updateElapsed();
    if (lastTime) {
      let area = $("readingArea");
      scrollRemainder +=
        Math.min(t - lastTime, 100) * data.settings.speed * 0.012;
      let pixels = Math.floor(scrollRemainder);
      if (pixels) {
        area.scrollTop += pixels;
        scrollRemainder -= pixels;
      }
      if (area.scrollTop >= area.scrollHeight - area.clientHeight - 1) {
        pause();
        $("playState").textContent = "播放完成";
        return;
      }
    }
    lastTime = t;
    frame = requestAnimationFrame(tick);
  }
  function play() {
    if (playing) return;
    if (
      $("readingArea").scrollTop >=
      $("readingArea").scrollHeight - $("readingArea").clientHeight - 1
    )
      $("readingArea").scrollTop = 0;
    playing = true;
    playingSince = Date.now();
    lastTime = 0;
    $("playBtn").textContent = "Ⅱ";
    $("playBtn").setAttribute("aria-label", "暂停");
    $("playState").textContent = "正在提词";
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
      (area.clientHeight * data.settings.cue) / 100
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
    const label =
      "第 " + (currentParagraph() + 1) + " / " + paragraphs.length + " 段";
    if ($("sectionLabel").textContent !== label)
      $("sectionLabel").textContent = label;
  }
  function seekParagraph(index) {
    if (index < 0 || index >= paragraphs.length) return;
    $("readingArea").scrollTop += paragraphOffset(index);
    showParagraph();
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
    showParagraph();
  }
  function rememberPosition() {
    if (!positionReady) return;
    const area = $("readingArea"),
      max = area.scrollHeight - area.clientHeight;
    current().position =
      max > 0 ? Math.max(0, Math.min(1, area.scrollTop / max)) : 0;
    current().anchor = readingAnchor();
    save();
  }
  function beginPlayback() {
    if (data.settings.countdown) {
      let n = data.settings.countdownSeconds;
      $("playState").textContent = "倒计时";
      $("playBtn").setAttribute("aria-label", "跳过倒计时");
      $("countdownOverlay").hidden = false;
      $("countdownOverlay").textContent = n;
      countTimer = setInterval(() => {
        n--;
        if (n > 0) $("countdownOverlay").textContent = n;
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
    buildParagraphs($("content").value);
    $("liveTitle").textContent = current().title || "未命名稿件";
    $("prompter").hidden = false;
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
  $("playBtn").onclick = () => {
    if (!$("resumeCard").hidden) return;
    if (countTimer) {
      cancelCountdown();
      play();
    } else playing ? pause() : play();
  };
  $("restartBtn").onclick = () => {
    $("readingArea").scrollTop = 0;
    elapsedMs = 0;
    if (playing) playingSince = Date.now();
    updateElapsed();
  };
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
    let a = $("readingArea"),
      max = a.scrollHeight - a.clientHeight,
      ratio = max > 0 ? a.scrollTop / max : 0;
    $("progress").value = Math.round(ratio * 1000);
    $("progress").style.setProperty("--fill", 100 * ratio + "%");
    $("progressLabel").textContent = "· " + Math.round(ratio * 100) + "%";
    if (positionReady && !positionTimer) {
      positionTimer = setTimeout(() => {
        positionTimer = null;
        rememberPosition();
      }, 1000);
    }
  };
  $("progress").oninput = (e) => {
    let a = $("readingArea");
    a.scrollTop =
      ((a.scrollHeight - a.clientHeight) * Number(e.target.value)) / 1000;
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
    if (!$("resumeCard").hidden && e.code !== "Escape") return;
    if (e.target.matches("input, select, textarea") && e.code !== "Escape")
      return;
    if (e.code === "Escape") {
      exit();
      return;
    }
    if (e.code === "Space") {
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
    if (e.code === "ArrowUp") {
      e.preventDefault();
      data.settings.speed = Math.min(10, data.settings.speed + 1);
      $("speed").value = data.settings.speed;
      updateSettings();
      save();
    }
    if (e.code === "ArrowDown") {
      e.preventDefault();
      data.settings.speed = Math.max(1, data.settings.speed - 1);
      $("speed").value = data.settings.speed;
      updateSettings();
      save();
    }
  });
  let touchStart = null;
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
    if ($("prompter").hidden) return;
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
