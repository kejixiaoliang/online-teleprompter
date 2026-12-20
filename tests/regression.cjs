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
    timers = new Map(),
    serial = 0,
    interval = null,
    exported,
    now = 1000,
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
      const origin = this.id === "prompterText" ? 500 * 0.35 - 48 * 1.7 / 2 : 0;
      x.offsetTop = origin + this.children.length * 300;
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
    performance: { now: () => now },
    Math,
    JSON,
    Intl,
    Number,
    String,
    Blob,
    URL: {
      createObjectURL(blob) {
        exported = blob;
        return "blob:local-test";
      },
      revokeObjectURL() {},
    },
    confirm: () => true,
    requestAnimationFrame: (f) => {
      raf = f;
      return 1;
    },
    cancelAnimationFrame() { raf = null; },
    setInterval: (f) => { interval = f; return 1; },
    clearInterval() { interval = null; },
    setTimeout: (f, delay) => {
      timers.set(++serial, {f,delay});
      return serial;
    },
    clearTimeout(id) { timers.delete(id); },
  };
  vm.runInNewContext(code, ctx);
  return {
    es,
    doc,
    handlers,
    getStored: () => stored,
    getWrites: () => writes,
    getExport: () => exported,
    frame(ms) {
      now += ms;
      if (raf) raf(now);
    },
    flush(delay) {
      for (const [id,timer] of [...timers]) {
        if (timer.delay === delay) {
          timers.delete(id);
          timer.f();
        }
      }
    },
    count() { if (interval) interval(); },
    key(code, extra) {
      handlers.keydown({ code, target: es.readingArea, preventDefault() {}, ...extra });
    },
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
  const cue = ui.readingArea.clientHeight * 0.35 - 48 * 1.7 / 2;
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
  const session = setup();
  const p = session.es;
  const change = (el, value) => el.onchange({target:{ value }});
  p.content.value = "十".repeat(250);
  p.content.listeners.input({target:p.content});
  session.flush(140);
  assert.equal(p.duration.textContent, "00:32");
  change(p.paceMode, "rate");
  assert.equal(p.duration.textContent, "01:00");
  change(p.paceNumber, 500);
  assert.equal(p.duration.textContent, "00:30");
  change(p.paceNumber, 888);
  assert.equal(p.paceNumber.value, 600);
  change(p.paceMode, "target");
  change(p.paceNumber, -2);
  assert.equal(p.paceNumber.value, 5);
  change(p.paceNumber, 3601);
  assert.equal(p.duration.textContent, "60:00");
  change(p.paceNumber, 60);
  change(p.paceMode, "speed");
  assert.equal(p.paceNumber.value, 4);
  change(p.paceMode, "target");
  assert.equal(p.paceNumber.value, 60);
  p.startBtn.click();
  assert.equal(p.countdownNumber.textContent, 3);
  session.key("KeyR");
  assert.equal(p.countdownNumber.textContent, 2);
  session.count();
  assert.equal(p.countdownNumber.textContent, 1);
  session.count();
  assert.equal(p.countdownOverlay.hidden, true);
  session.flush(2500);
  assert.ok(p.prompter.classList.contains("quiet"));
  p.prompter.listeners.pointermove();
  assert.ok(!p.prompter.classList.contains("quiet"));
  session.frame(15000);
  assert.equal(p.readingArea.scrollTop, 375);
  assert.equal(p.remainingTime.textContent, "剩余 00:45");
  session.key("Space");
  session.frame(10000);
  assert.equal(p.elapsedTime.textContent, "· 00:15");
  assert.equal(p.readingArea.scrollTop, 375);
  session.key("ArrowUp");
  assert.equal(p.paceNumber.value,55);
  session.key("ArrowDown");
  session.key("Space");
  session.frame(45000);
  assert.equal(p.playState.textContent, "播放完成");
  assert.equal(p.remainingTime.textContent, "剩余 00:00");
  p.readingArea.scrollTop = 1499.8;
  p.readingArea.onscroll();
  assert.equal(p.remainingTime.textContent, "剩余 00:00");
  assert.equal(p.progressLabel.textContent, "· 100%");
  assert.equal(p.elapsedTime.textContent, "· 01:00");
  assert.ok(!p.prompter.classList.contains("quiet"));
  p.restartBtn.click();
  assert.equal(p.playState.textContent, "已暂停");
  assert.equal(p.elapsedTime.textContent, "· 00:00");
  p.exitBtn.click();
  p.immersive.onchange({target:{checked:false}});
  p.highlight.onchange({target:{checked:false}});
  const restored = setup(session.getStored());
  assert.equal(restored.es.immersive.checked,false);
  assert.equal(restored.es.highlight.checked,false);
  assert.equal(restored.es.paceMode.value,"target");
  take.key("KeyB");
  assert.equal(ui.returnMark.textContent, "回到第 3 段");
  take.key("ArrowLeft");
  assert.equal(ui.readingArea.scrollTop, sections[1].offsetTop - cue);
  take.key("KeyB", {shiftKey:true});
  assert.equal(ui.readingArea.scrollTop, lastTop);
  take.key("KeyR");
  assert.equal(ui.countdownOverlay.hidden,true);
  assert.equal(ui.readingArea.scrollTop,lastTop);
  ui.exitBtn.click();
  const previous = ui.docSelect.value;
  ui.exportBtn.click();
  assert.equal(await take.getExport().text(), ui.content.value);
  ui.backupExport.click();
  const backup = take.getExport();
  const migrated = setup();
  migrated.es.backupFile.files = [backup];
  await migrated.es.backupFile.onchange({ target: migrated.es.backupFile });
  const copy = JSON.parse(migrated.getStored()).docs[0];
  assert.equal(copy.mark, 2);
  assert.equal(copy.anchor.index, 2);
  assert.equal(copy.content, ui.content.value);
  migrated.es.fileInput.files = [{name:"练习稿.md",size:12,text:async () => "开场\n结尾"}];
  await migrated.es.fileInput.onchange({target:migrated.es.fileInput});
  assert.equal(migrated.es.title.value,"练习稿");
  assert.equal(migrated.es.content.value,"开场\n结尾");
  ui.newDoc.click();
  assert.equal(JSON.parse(take.getStored()).docs[0].mark, undefined);
  change(ui.docSelect,previous);
  assert.equal(JSON.parse(take.getStored()).docs[1].mark, 2);
  ui.content.listeners.input({target:ui.content});
  assert.equal(JSON.parse(take.getStored()).docs[1].mark, undefined);
  console.log("PASS: pace modes, clamps, remaining and elapsed time, retakes, bookmarks, immersive controls and persistence");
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
