"use strict";
const fs = require("fs"),
  vm = require("vm"),
  assert = require("assert");
const html = fs.readFileSync("index.html", "utf8"),
  code = fs.readFileSync("app.js", "utf8");
function setup(raw = null, failSave = false) {
  let stored = raw,
    writes = 0,
    handlers = {},
    timers = [],
    raf;
  class E {
    constructor(id) {
      this.id = id;
      this.value = "";
      this.checked = false;
      this.hidden = [
        "prompter",
        "resumeCard",
        "backupPanel",
        "countdownOverlay",
      ].includes(id);
      this.dataset = {};
      this.style = {
        setProperty(k, v) {
          this[k] = v;
        },
      };
      this.attrs = {};
      let set = new Set(id === "livePanel" ? ["in-workspace"] : []);
      this.classList = {
        add(x) {
          set.add(x);
        },
        remove(x) {
          set.delete(x);
        },
        contains(x) {
          return set.has(x);
        },
        toggle(x, v) {
          v ? set.add(x) : set.delete(x);
        },
      };
      this.listeners = {};
      this.children = [];
      this.scrollTop = 0;
      this.scrollHeight = 2000;
      this.clientHeight = 500;
      this.files = [];
    }
    addEventListener(k, f) {
      this.listeners[k] = f;
    }
    setAttribute(k, v) {
      this.attrs[k] = v;
    }
    replaceChildren() {
      this.children = [];
    }
    appendChild(x) {
      x.parent = this;
      x.offsetTop = 500 + this.children.length * 300;
      this.children.push(x);
    }
    getBoundingClientRect() {
      return {
        top:
          this.id === "readingArea"
            ? 50
            : 50 + this.offsetTop - es.readingArea.scrollTop,
      };
    }
    focus() {}
    select() {}
    matches() {
      return false;
    }
    click() {
      if (this.onclick) return this.onclick({ target: this });
      if (this.listeners.click) return this.listeners.click({ target: this });
    }
  }
  let es = {};
  for (const m of html.matchAll(/id="([^"]+)"/g)) es[m[1]] = new E(m[1]);
  const themes = ["dark", "light"].map((x) => {
    let e = new E(x);
    e.dataset.theme = x;
    return e;
  });
  const doc = {
    hidden: false,
    querySelector: () => es.app,
    getElementById: (id) => es[id] || null,
    querySelectorAll: (q) =>
      q === ".theme-option"
        ? themes
        : es.prompterText.children.filter(
            (x) => x.className === "script-paragraph",
          ),
    createElement: () => new E(),
    createTextNode: (t) => ({ textContent: t }),
    body: new E("body"),
    addEventListener(n, f) {
      handlers[n] = f;
    },
    fullscreenElement: null,
  };
  es.app = new E("app");
  const ctx = {
    window: { addEventListener() {} },
    document: doc,
    localStorage: {
      getItem() {
        return stored;
      },
      setItem(k, v) {
        writes++;
        if (failSave) throw Error("quota");
        stored = v;
      },
    },
    Date,
    Math,
    JSON,
    Intl,
    Number,
    String,
    Blob,
    URL,
    confirm: () => true,
    requestAnimationFrame: (f) => {
      raf = f;
      return 1;
    },
    cancelAnimationFrame() {},
    setInterval: () => 1,
    clearInterval() {},
    setTimeout: (f) => {
      timers.push(f);
      return timers.length;
    },
    clearTimeout() {},
  };
  vm.runInNewContext(code, ctx);
  return {
    es,
    doc,
    handlers,
    getStored: () => stored,
    getWrites: () => writes,
  };
}
(async () => {
  const take = setup();
  const ui = take.es;
  ui.content.value = "开头\n第二段\n  \n最后一段";
  ui.content.listeners.input({ target: ui.content });
  ui.content.selectionStart = 4;
  ui.countdown.onchange({ target: { checked: false } });
  ui.fromCursor.click();
  assert.equal(ui.prompter.hidden, false);
  const sections = take.doc.querySelectorAll(".script-paragraph");
  assert.equal(sections.length, 3);
  const cue = ui.readingArea.clientHeight * 0.35;
  assert.equal(ui.readingArea.scrollTop, sections[1].offsetTop - cue);
  ui.nextParagraph.click();
  const lastTop = ui.readingArea.scrollTop;
  assert.equal(lastTop, sections[2].offsetTop - cue);
  ui.nextParagraph.click();
  assert.equal(ui.readingArea.scrollTop, lastTop);
  ui.prevParagraph.click();
  assert.equal(ui.readingArea.scrollTop, sections[1].offsetTop - cue);
  ui.exitBtn.click();
  ui.readingArea.scrollHeight = 3000;
  ui.startBtn.click();
  assert.equal(ui.resumeCard.hidden, false);
  ui.resumeBtn.click();
  assert.equal(ui.readingArea.scrollTop, sections[1].offsetTop - cue);
  ui.exitBtn.click();
  ui.content.selectionStart = 7;
  ui.fromCursor.click();
  assert.equal(ui.resumeCard.hidden, true);
  assert.equal(ui.readingArea.scrollTop, lastTop);

  let x = setup(),
    e = x.es;
  assert.equal(e.livePanel.hidden, false);
  e.speed.value = "8";
  e.speed.oninput({ target: e.speed });
  assert.equal(JSON.parse(x.getStored()).settings.speed, 8);
  e.countdown.checked = false;
  e.countdown.onchange({ target: e.countdown });
  e.startBtn.click();
  assert.equal(e.prompter.hidden, false);
  e.readingArea.listeners.pointerdown({
    pointerType: "touch",
    clientX: 10,
    clientY: 10,
  });
  e.readingArea.listeners.pointerup({
    pointerType: "touch",
    clientX: 10,
    clientY: 10,
  });
  assert.equal(e.playState.textContent, "已暂停");
  e.readingArea.listeners.pointerdown({
    pointerType: "touch",
    clientX: 10,
    clientY: 10,
  });
  e.readingArea.listeners.pointerup({
    pointerType: "touch",
    clientX: 10,
    clientY: 45,
  });
  assert.equal(e.playState.textContent, "已暂停");
  e.playBtn.click();
  e.settingsLive.click();
  assert.equal(e.livePanel.parent, e.prompter);
  e.closePanel.click();
  x.doc.hidden = true;
  x.handlers.visibilitychange();
  assert.equal(e.playState.textContent, "切换后台已暂停");
  e.exitBtn.click();
  assert.equal(e.livePanel.parent, e.settingsHome);
  assert.equal(e.livePanel.hidden, false);
  let n = JSON.parse(x.getStored()).docs.length;
  e.backupFile.files = [
    {
      size: 100,
      text: async () =>
        JSON.stringify({
          format: "yingci-backup",
          version: 1,
          docs: [{ title: "测试", content: "稿件" }],
        }),
    },
  ];
  await e.backupFile.onchange({ target: e.backupFile });
  assert.equal(JSON.parse(x.getStored()).docs.length, n + 1);
  let bad = setup("{invalid");
  bad.es.title.value = "新标题";
  bad.es.title.listeners.input({ target: bad.es.title });
  assert.equal(bad.getStored(), "{invalid");
  assert.equal(bad.getWrites(), 0);
  assert.equal(bad.es.saveStatus.textContent, "保存已暂停");
  let quota = setup(null, true);
  quota.es.backupFile.files = [
    {
      size: 100,
      text: async () =>
        JSON.stringify({
          format: "yingci-backup",
          version: 1,
          docs: [{ title: "备份", content: "内容" }],
        }),
    },
  ];
  await quota.es.backupFile.onchange({ target: quota.es.backupFile });
  assert.equal(quota.es.title.value, "我的第一篇口播稿");
  let clamp = setup(
    JSON.stringify({
      docs: [{ id: "a", title: "A", content: "B" }],
      current: "a",
      settings: { speed: 999, cue: -10, readingWidth: "bad" },
    }),
  );
  assert.equal(clamp.es.speed.value, 10);
  assert.equal(clamp.es.liveCue.value, 20);
  assert.equal(clamp.es.liveWidth.value, 80);
  console.log(
    "PASS: cursor start, single line breaks, paragraph navigation and reflow resume",
  );
  console.log(
    "PASS: settings/playback, background pause, backup merge, corrupted storage protection, quota rollback, settings validation",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
