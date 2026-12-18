(() => {
  // Address of the Apps Script web app (CSCI 377 Final Exam Server).
  const ENDPOINT = "https://script.google.com/macros/s/AKfycbz-kPU_mfonEdi6Sj_rFdn17TIfqvf2wU-uFOLpNTxmOE37eMWZ4gvmAGdZGrZJs-pD/exec";
  const SAVE_EVERY = 30000;
  const AWAY_LIMIT = 2;    // seconds away that count as a strike; shorter blips are only logged
  const MAX_STRIKES = 5;   // strikes before the exam locks (the server decides too)
  const LOCK_AWAY = 10;    // seconds away at once that lock the exam, whatever the strikes
  const MAX_BLOCKS = 3;    // blocked actions before the exam locks (the server decides too)
  const LETTERS = "ABCDEF";
  const params = new URLSearchParams(location.search);
  // Practice mode works only on this computer (local testing), never on the live site.
  const demo = params.has("demo") && ["localhost", "127.0.0.1"].includes(location.hostname);
  const $ = id => document.getElementById(id);

  let login = null;     // { empl, code, name }
  let session = "";
  let questions = [];   // in the order shown
  let current = 0;      // the question on screen
  let answers = {};     // question number -> text, or original letters such as "A, C"
  let events = [];      // recorded since the last save
  let seq = 0;
  let pending = null;   // a save that the server has not confirmed yet
  let dirty = false;
  let busy = null;
  let submitting = false;
  let finished = false;
  let halted = false;   // saving stopped (another window, closed exam)
  let strikes = 0;
  let blocks = 0;
  let unlocks = 0;      // after any unlock, the next strike or blocked action locks again
  let locked = false;
  let deadline = 0;
  let skew = 0;         // server clock minus this computer's clock
  let timer;
  let saver;

  const now = () => Date.now() + skew;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const running = () => questions.length > 0 && !submitting && !finished && !halted;
  const fieldsOf = () => $("questions").querySelectorAll("input, textarea");

  function hash(text) {
    let h = 2166136261;
    for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return h >>> 0;
  }

  function say(id, message, error) {
    $(id).textContent = message;
    $(id).classList.toggle("error", !!error);
  }

  // ---------------- Server ----------------
  // login:  { empl, code, name, device } -> { session, deadline, savedAt, answers, questions, strikes, locked }
  //         or { wait: true, opens } or { error }
  // save and submit: { empl, session, seq, answers, events } -> { saved, receipt, strikes, locked } or { error }
  // unlock: { empl, session, code } -> { unlocked, strikes } or { error }
  // Every reply has `now`. Saves with a `seq` that was already stored are ignored.

  async function post(body) {
    if (demo) return demoServer(body);
    const response = await fetch(ENDPOINT, {
      method: "POST",
      // text/plain avoids a CORS preflight, which Apps Script cannot answer.
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45000)
    });
    const data = await response.json();
    if (!response.ok || data.error === "server") throw new Error("server");
    if (data.now) skew = data.now - Date.now();
    return data;
  }

  // ---------------- Messages ----------------
  // An in-page box. The browser's own alert and confirm boxes would take focus
  // away from the page and count as leaving it.

  let closeDialog = null;
  function dialog(title, text, buttons = [{ label: "OK", value: true }]) {
    if (closeDialog) closeDialog(undefined);
    // Focus goes back where it was, so keys never stay on a hidden button.
    const before = document.activeElement;
    return new Promise(resolve => {
      $("dialog-title").textContent = title;
      $("dialog-text").textContent = text;
      $("dialog-buttons").textContent = "";
      closeDialog = value => {
        closeDialog = null;
        $("dialog").hidden = true;
        if (before && before !== document.body && before.isConnected && !before.closest("#dialog")) before.focus();
        else document.activeElement?.blur?.();
        resolve(value);
      };
      buttons.forEach(b => {
        const button = make("button", { type: "button", textContent: b.label, className: b.quiet ? "quiet" : "" });
        button.addEventListener("click", () => closeDialog(b.value));
        $("dialog-buttons").append(button);
      });
      $("dialog").hidden = false;
      $("dialog-buttons").lastChild.focus();
    });
  }
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && closeDialog && $("dialog-buttons").children.length === 1) closeDialog(true);
  });

  // ---------------- Recording ----------------

  const questionOf = target => Number(target?.closest?.("[data-no]")?.dataset.no) || 0;
  // The sign-in screen is guarded too, but only the exam is recorded.
  const guarded = () => running() || !$("gate").hidden;
  const recorded = () => running() ? " This was recorded, and your instructor will see it." : "";

  // Each blocked action during the exam counts. MAX_BLOCKS lock the exam, the
  // same way MAX_STRIKES times away do. On the sign-in screen it is only a warning.
  function penalize(text) {
    if (!running() || locked) return dialog("Not allowed", text + recorded());
    save();
    blocks++;
    if (unlocks) return lock("again");
    if (blocks >= MAX_BLOCKS) return lock("blocked");
    dialog("Not allowed", `${text} This was recorded: blocked action ${blocks} of ${MAX_BLOCKS}. ` +
      `At ${MAX_BLOCKS}, the exam locks and you need a code from your instructor to continue.`);
  }

  function record(type, details) {
    if (!running()) return;
    events.push({ type, at: Math.round(now()), ...details });
    dirty = true;
  }

  for (const type of ["copy", "cut", "paste", "drop", "contextmenu", "dragstart"]) {
    document.addEventListener(type, e => {
      if (!guarded() || (!$("dialog").hidden && e.target.closest?.("#dialog"))) return;
      e.preventDefault();
      if (type === "dragstart") return;
      if (type === "contextmenu") return dialog("Not allowed", "Right-click is turned off during the exam.");
      // Only the length is recorded, never the clipboard's contents.
      const data = type === "paste" ? e.clipboardData : type === "drop" ? e.dataTransfer : null;
      record("clip", { what: type, q: questionOf(e.target), n: data ? data.getData("text/plain").length : 0 });
      penalize("Copy, cut and paste are turned off. Type your answers yourself.");
    }, true);
  }
  document.addEventListener("beforeinput", e => {
    if (guarded() && /^insertFrom(Paste|Drop|Yank)/.test(e.inputType)) e.preventDefault();
  }, true);

  function blockedKey(e) {
    const mod = e.ctrlKey || e.metaKey;
    const letter = e.code.replace(/^Key|^Digit/, "");
    if (mod && !e.shiftKey && ["P", "S"].includes(letter)) return ["print or save", "Printing and saving the page are turned off."];
    if (e.key === "F12" || (mod && e.shiftKey && ["I", "J", "C"].includes(letter)) ||
        (e.metaKey && e.altKey && ["I", "J", "C"].includes(letter)) || (mod && letter === "U")) {
      return ["developer tools", "Developer tools are not allowed during the exam."];
    }
    if (e.metaKey && e.shiftKey && ["3", "4", "5", "S"].includes(letter)) return ["screenshot", "Screenshots are not allowed during the exam."];
    return null;
  }
  document.addEventListener("keydown", e => {
    if (!guarded()) return;
    const hit = blockedKey(e);
    if (!hit) return;
    e.preventDefault();
    record("key", { what: hit[0], q: questionOf(e.target) });
    penalize(hit[1]);
  }, true);
  // Print Screen cannot be stopped, only noticed after the picture is taken.
  document.addEventListener("keyup", e => {
    if (!guarded() || e.key !== "PrintScreen") return;
    navigator.clipboard?.writeText("").catch(() => {});
    record("key", { what: "print screen" });
    penalize("Screenshots are not allowed during the exam.");
  }, true);

  // ---------------- Writing tools ----------------
  // Typing changes one character at a time, where the cursor is. Spellcheck,
  // autocorrect, text suggestions, dictation, browser AI rewrite and extensions
  // insert or swap several characters at once, or change text away from the
  // cursor. Those changes are refused (the student's own text stays) and
  // recorded. Same rules as the Spanish exam tool. A determined student can
  // still retype a suggestion by hand: this is a deterrent, not proof.

  const ASSISTED_MIN = 3;
  const isTextField = el => !!el?.matches?.("#questions input[type=text], #questions textarea");
  let cursorAt = null;     // selection just before the latest edit
  let allowBulk = false;   // undo, redo and the page's own Tab indent
  let refuseNext = false;  // a composition that inserted a whole word
  let composing = false;
  const lastRefusal = {};

  // A word or more arriving in one edit is not typing. Two letters at once are
  // refused too; two characters with a non-letter can come from a dead key.
  function assisted(data) {
    if (!data) return false;
    const length = Array.from(data).length;
    return length >= ASSISTED_MIN || (length === 2 && /^\p{L}{2}$/u.test(data));
  }

  // The one changed span between two texts.
  function diffSpan(before, after) {
    let start = 0;
    const limit = Math.min(before.length, after.length);
    while (start < limit && before[start] === after[start]) start++;
    let end = 0;
    while (end < limit - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
    return { start, oldEnd: before.length - end, newEnd: after.length - end };
  }

  // Typing edits at the cursor. One letter typed inside a run of the same
  // letter ("lo|o") diffs to the end of the run, so that gap is allowed.
  function atCursor(before, after, change, cursor) {
    if (change.start <= cursor.end && change.oldEnd >= cursor.start) return true;
    const inserted = after.slice(change.start, change.newEnd);
    const removed = before.slice(change.start, change.oldEnd);
    const letter = inserted.length === 1 && !removed ? inserted : removed.length === 1 && !inserted ? removed : null;
    if (letter === null) return false;
    const gap = change.start > cursor.end ? before.slice(cursor.end, change.start) : before.slice(change.oldEnd, cursor.start);
    return gap.length > 0 && Array.from(gap).every(c => c === letter);
  }

  function putBack(field, text, at) {
    field.value = text;
    if (document.activeElement === field) {
      const place = Math.min(at, text.length);
      field.setSelectionRange(place, place);
    }
  }

  function refuse(field, reason, size) {
    const no = questionOf(field);
    // A tool that keeps trying is reported once every 5 seconds, not 400 times.
    if (Date.now() - (lastRefusal[no] || 0) < 5000) return;
    lastRefusal[no] = Date.now();
    record("insert", { q: no, n: size, what: reason });
    penalize("Text from autocorrect, a writing tool, dictation or another program was blocked. Type your answers yourself.");
  }

  document.addEventListener("beforeinput", e => {
    if (!running() || !isTextField(e.target)) return;
    const type = e.inputType;
    cursorAt = { start: e.target.selectionStart, end: e.target.selectionEnd };
    if ((type === "insertCompositionText" || type === "insertFromComposition") && assisted(e.data)) {
      // Cannot be cancelled here; the change is refused when it lands.
      refuseNext = true;
    } else if (type === "historyUndo" || type === "historyRedo") {
      allowBulk = true;
    } else if (type === "insertReplacementText" || type === "insertFromDictation" || type === "insertFromYank" ||
        (type === "insertText" && assisted(e.data))) {
      e.preventDefault();
      refuse(e.target, type, e.data ? Array.from(e.data).length : 0);
    } else if (e.target.dataset.whole && type === "insertText" && !/^[0-9-]$/.test(e.data || "")) {
      // Whole-number answers take digits only. A wrong key is ignored, not counted.
      e.preventDefault();
      notWhole(e.target);
    }
  }, true);

  function notWhole(field) {
    const hint = field.closest(".question")?.querySelector(".whole-hint");
    if (!hint) return;
    hint.textContent = "Digits only: enter one whole number, such as 12.";
    hint.classList.add("warn");
    clearTimeout(hint.timer);
    hint.timer = setTimeout(() => {
      hint.classList.remove("warn");
      hint.textContent = "Enter one whole number.";
    }, 2500);
  }

  // Called for every edit of a text answer. Returns whether it was kept.
  function acceptEdit(field, no) {
    const previous = answers[no] || "";
    const text = field.value;
    const bulk = allowBulk;
    const refused = refuseNext;
    const cursor = cursorAt;
    allowBulk = refuseNext = false;
    cursorAt = null;
    if (!bulk) {
      const change = diffSpan(previous, text);
      const size = change.newEnd - change.start;
      const reason = refused ? "composition" : size >= ASSISTED_MIN ? "bulk"
        : cursor && !atCursor(previous, text, change, cursor) ? "off-cursor" : "";
      if (reason) {
        putBack(field, previous, change.start);
        refuse(field, reason, size);
        return false;
      }
    }
    if (field.dataset.whole && !/^-?\d*$/.test(text)) {
      putBack(field, previous, diffSpan(previous, text).start);
      notWhole(field);
      return false;
    }
    answers[no] = text;
    return true;
  }

  // Some tools (Grammarly for Mac, accessibility writers, scripts) change the
  // box without any input event. Typing always fires one, so a box that differs
  // from the accepted answer was written from outside: put the answer back.
  function outsideChange(e) {
    if (!running() || composing || e?.isComposing) return;
    for (const q of questions) {
      if (isChoice(q)) continue;
      const field = document.getElementsByName(`q${q.no}`)[0];
      const expected = answers[q.no] || "";
      if (!field || field.value === expected) continue;
      const change = diffSpan(expected, field.value);
      putBack(field, expected, change.start);
      refuse(field, "outside", change.newEnd - change.start);
    }
  }
  document.addEventListener("compositionstart", () => { composing = true; }, true);
  document.addEventListener("compositionend", () => { composing = false; }, true);
  setInterval(outsideChange, 400);
  // Before the next keystroke, so an outside edit never mixes with typing.
  document.addEventListener("keydown", e => { if (isTextField(e.target)) outsideChange(e); }, true);
  document.addEventListener("focusin", e => { if (isTextField(e.target)) outsideChange(); }, true);
  document.addEventListener("focusout", e => { if (isTextField(e.target)) outsideChange(); }, true);

  // ---------------- Leaving the page ----------------
  // The questions blur as soon as the page loses focus. Time away of
  // AWAY_LIMIT seconds or more is a strike, and MAX_STRIKES lock the exam until
  // the instructor gives an unlock code. Shorter blips (a notification, a
  // misclick) are logged for the instructor but are not strikes.

  let awaySince = 0;
  let awayClock;

  function showShield() {
    document.body.classList.add("away");
    $("shield").hidden = false;
    const update = () => {
      const away = Date.now() - awaySince;
      // One long absence locks at once: time enough to look something up.
      if (!locked && away >= LOCK_AWAY * 1000) awayTooLong();
      const left = Math.max(1, Math.ceil(LOCK_AWAY - away / 1000));
      $("shield-text").textContent = locked ? "Your exam is locked. Come back to the exam page."
        : unlocks ? "Come back now. Because your exam was unlocked before, being away 2 seconds or more locks it again."
        : away < AWAY_LIMIT * 1000 ? `Come back now, or this counts as strike ${strikes + 1} of ${MAX_STRIKES}.`
          : `This counts as strike ${strikes + 1} of ${MAX_STRIKES}. Come back now: the exam locks in ${left} second${left === 1 ? "" : "s"}.`;
    };
    clearInterval(awayClock);
    update();
    awayClock = setInterval(update, 250);
  }

  function hideShield() {
    clearInterval(awayClock);
    document.body.classList.remove("away");
    $("shield").hidden = true;
  }

  function checkAway() {
    if (!running()) {
      awaySince = 0;
      return hideShield();
    }
    const away = document.hidden || !document.hasFocus();
    if (away && !awaySince) {
      awaySince = Date.now();
      showShield();
    }
    if (!away && awaySince) {
      const ms = Date.now() - awaySince;
      awaySince = 0;
      hideShield();
      if (ms >= AWAY_LIMIT * 1000) strike(Math.round(ms / 1000));
      else record("blip", { n: Math.round(ms / 100) / 10 });
    }
  }
  for (const type of ["blur", "focus"]) window.addEventListener(type, () => setTimeout(checkAway, 50));
  document.addEventListener("visibilitychange", () => {
    checkAway();
    if (document.hidden) save();
  });
  window.addEventListener("online", () => save());
  window.addEventListener("beforeunload", e => {
    if (questions.length && !finished) e.preventDefault();
  });

  // Away LOCK_AWAY seconds at once: recorded and locked while the student is
  // still away. The server locks too, so a reload does not undo it. The full
  // time away is recorded again when they come back.
  function awayTooLong() {
    record("away", { n: LOCK_AWAY });
    strikes++;
    lock("long");
    save();
  }

  function strike(seconds) {
    record("away", { n: seconds });
    save();
    if (locked) return;
    strikes++;
    if (unlocks) return lock("again");
    if (strikes >= MAX_STRIKES) return lock("away");
    dialog("You left the exam", `You were away for ${seconds} seconds. This is strike ${strikes} of ${MAX_STRIKES}. ` +
      `At ${MAX_STRIKES}, the exam locks and you need a code from your instructor to continue. The clock keeps running.`);
  }

  const lockReason = data => data.reason || (data.blocks >= MAX_BLOCKS ? "blocked" : "away");

  function lock(reason) {
    locked = true;
    $("lock-reason").textContent = {
      blocked: `You had ${MAX_BLOCKS} blocked actions (copy or paste, screenshot, print or developer-tool keys, or writing-tool text).`,
      long: `You were away from the exam page for ${LOCK_AWAY} seconds or more.`,
      again: "You broke an exam rule again after your exam was unlocked."
    }[reason] || `You left the exam page ${MAX_STRIKES} times.`;
    if (closeDialog) closeDialog(undefined);
    document.body.classList.add("locked");
    $("lock").hidden = false;
    $("unlock-code").value = "";
    say("unlock-status", "");
    $("lock").scrollIntoView({ block: "center" });
    $("unlock-code").focus();
  }

  function unlock(data) {
    locked = false;
    strikes = data.strikes || 0;
    blocks = data.blocks || 0;
    unlocks = Math.max(unlocks + 1, data.unlocks || 0);
    document.body.classList.remove("locked");
    $("lock").hidden = true;
    show(current);
    dialog("Exam unlocked", "You can continue. From now on, the next time you leave the exam page for 2 seconds or more, " +
      "or the next blocked action (copy, paste, screenshot or developer-tool keys, writing tools), locks your exam again.");
  }

  async function tryUnlock() {
    const code = $("unlock-code").value.replace(/\D/g, "");
    if (!code) return say("unlock-status", "Enter the code from your instructor.", true);
    $("unlock-button").disabled = true;
    say("unlock-status", "Checking…");
    // Events from before the lock go first, so the server counts them while
    // the exam is still locked and they cannot lock it again after the unlock.
    if (dirty || pending) {
      try {
        await send("save");
      } catch {
        $("unlock-button").disabled = false;
        return say("unlock-status", "Could not reach the server. Try again.", true);
      }
    }
    while (busy) await busy.catch(() => {});
    busy = post({ action: "unlock", empl: login.empl, session, code });
    try {
      const data = await busy;
      if (data.unlocked) unlock(data);
      else say("unlock-status", { wait: "Too many tries. Wait 5 minutes.", session: "This exam was opened in another window." }[data.error]
        || "That code is not right. Check it with your instructor.", true);
    } catch {
      say("unlock-status", "Could not reach the server. Try again.", true);
    } finally {
      busy = null;
      $("unlock-button").disabled = false;
    }
  }
  $("unlock-button").addEventListener("click", tryUnlock);

  // ---------------- Saving ----------------

  // A copy in this browser covers the time between saves and lost connections.
  const backup = {
    key: () => `csci377-fa26-final-${hash(login.empl).toString(36)}`,
    write() {
      if (demo) return;
      try { localStorage.setItem(this.key(), JSON.stringify({ answers, at: now() })); } catch { /* Storage is off. */ }
    },
    read() {
      if (demo) return null;
      try { return JSON.parse(localStorage.getItem(this.key())); } catch { return null; }
    },
    clear() {
      if (demo) return;
      try { localStorage.removeItem(this.key()); } catch { /* Nothing to remove. */ }
    }
  };

  function showSaved(ok) {
    $("save-state").textContent = ok
      ? `Saved ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
      : "Not saved yet. Keep working, trying again";
    $("save-state").classList.toggle("offline", !ok);
  }

  const snapshot = action => {
    const body = { action, seq: ++seq, answers: { ...answers }, events };
    events = [];
    dirty = false;
    return body;
  };

  // Sends one request at a time. An unconfirmed one is repeated unchanged, so
  // the server can tell that it already has it.
  async function send(action, auto) {
    while (busy) await busy.catch(() => {});
    busy = (async () => {
      if (pending?.action === "save" && action === "submit") {
        const earlier = await post({ empl: login.empl, session, ...pending });
        if (!earlier.saved) return earlier;
        pending = null;
      }
      pending ??= { ...snapshot(action), auto };
      const data = await post({ empl: login.empl, session, ...pending });
      if (data.saved) pending = null;
      return data;
    })();
    try {
      return await busy;
    } finally {
      busy = null;
    }
  }

  async function save() {
    if (!running() || busy || (!dirty && !pending)) return;
    try {
      const data = await send("save");
      if (data.saved) {
        showSaved(true);
        // The server keeps the count, so a reload cannot clear it.
        if (data.locked && !locked && running()) lock(lockReason(data));
        else if (!locked) {
          strikes = Math.max(strikes, data.strikes || 0);
          blocks = Math.max(blocks, data.blocks || 0);
          unlocks = Math.max(unlocks, data.unlocks || 0);
        }
      } else if (!submitting) stopped(data.error);
    } catch {
      if (!submitting) showSaved(false);
    }
  }

  function stopped(reason) {
    const messages = {
      session: "This exam was opened again in another window or computer. Continue there, or reload this page to continue here.",
      submitted: "This exam was already submitted.",
      closed: "The exam has closed. Download your answers and email them to your instructor now."
    };
    halted = true;
    hideShield();
    clearInterval(saver);
    $("save-state").textContent = "Not saving";
    $("save-state").classList.add("offline");
    say("submit-status", messages[reason] || "Saving stopped. Download your answers and email them to your instructor.", true);
    $("download").hidden = false;
    $("submit-status").scrollIntoView({ block: "center" });
  }

  async function submit(auto) {
    if (submitting || finished) return;
    collect();
    submitting = true;
    hideShield();
    clearInterval(saver);
    $("submit-exam").disabled = true;
    fieldsOf().forEach(f => { f.disabled = true; });
    say("submit-status", "Submitting. Do not close this page…");
    // When time runs out for the whole class, spread the requests out.
    if (auto && !demo) await sleep(Math.random() * 15000);
    let data;
    for (let attempt = 0; !data && attempt < (auto ? 6 : 3); attempt++) {
      try {
        data = await send("submit", auto);
      } catch {
        await sleep(2000 + attempt * 3000 + Math.random() * 2000);
      }
    }
    if (data?.saved) {
      finished = true;
      clearInterval(timer);
      backup.clear();
      if (closeDialog) closeDialog(undefined);
      document.body.classList.remove("locked");
      $("receipt").textContent = `Your answers were saved. Receipt number: ${data.receipt}`;
      $("questions").textContent = "";
      $("exam").hidden = true;
      $("done").hidden = false;
      scrollTo(0, 0);
      return;
    }
    // Answers stay locked here: the server may already have this submission.
    submitting = false;
    $("submit-exam").disabled = false;
    if (data) return stopped(data.error);
    say("submit-status", "The server did not confirm. Press Submit Exam to try again. If it keeps failing, download your answers and email them to your instructor.", true);
    $("download").hidden = false;
    $("submit-status").scrollIntoView({ block: "center" });
  }

  // ---------------- Showing the exam ----------------

  // The same EMPL ID always gets the same order.
  function shuffled(list, label) {
    let seed = hash(`${login.empl}:${label}`);
    const random = () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function make(tag, properties = {}) {
    return Object.assign(document.createElement(tag), properties);
  }

  // Text that starts with a common HTML tag is shown as HTML. Anything else is
  // plain text, where `code` and ``` blocks become code. C++ such as
  // vector<int> is safe in plain text.
  function fill(element, text) {
    if (/^\s*<(p|div|table|ul|ol|pre|code|strong|b|em|i|span|br)\b[^>]*>/i.test(text)) {
      element.innerHTML = text;
      return;
    }
    element.classList.add("text");
    text.split(/```(?:\w*\n)?([\s\S]*?)```\n?/).forEach((part, i) => {
      if (i % 2) return element.append(make("pre", { textContent: part.replace(/\n$/, "") }));
      part.split(/`([^`\n]+)`/).forEach((piece, j) => {
        element.append(j % 2 ? make("code", { textContent: piece }) : piece);
      });
    });
  }

  const isChoice = q => ["MC", "MS", "TF"].includes(q.type);

  function choiceField(q, saved) {
    const group = make("div");
    group.setAttribute("role", q.type === "MS" ? "group" : "radiogroup");
    const picked = saved.split(", ");
    // Values keep the original letters, so shuffling does not affect grading.
    const options = q.options.map((option, i) => ({ option, letter: LETTERS[i] }));
    (q.type === "TF" ? options : shuffled(options, `q${q.no}`)).forEach(({ option, letter }, place) => {
      const label = make("label", { className: "option" });
      const content = make("span");
      const text = make("span");
      fill(content, option);
      text.append(`${LETTERS[place]}. `, content);
      label.append(make("input", {
        type: q.type === "MS" ? "checkbox" : "radio", name: `q${q.no}`, value: letter, checked: picked.includes(letter)
      }), text);
      group.append(label);
    });
    return group;
  }

  function textField(q, saved) {
    const small = q.type === "NUM" || q.type === "SHORT";
    const field = make(small ? "input" : "textarea", {
      name: `q${q.no}`, value: saved, autocomplete: "off", maxLength: small ? 500 : 20000
    });
    if (small) field.type = "text";
    if (q.type === "NUM") {
      // Digits only (and a leading minus); phones show the number keypad.
      field.inputMode = "numeric";
      field.maxLength = 12;
      field.dataset.whole = "1";
    }
    // Spellcheck, autocorrect and writing suggestions would only offer edits
    // that the writing-tool guard refuses.
    field.spellcheck = false;
    field.setAttribute("autocorrect", "off");
    field.setAttribute("autocapitalize", "off");
    field.setAttribute("writingsuggestions", "false");
    if (q.type === "CODE") {
      field.className = "code";
      field.setAttribute("autocapitalize", "none");
      indentWithTab(field);
    }
    return field;
  }

  function indentWithTab(field) {
    let leaving = false;
    field.addEventListener("keydown", e => {
      if (e.key === "Escape") leaving = true;
      else if (e.key === "Tab" && !e.shiftKey && !leaving) {
        e.preventDefault();
        allowBulk = true;
        field.setRangeText("    ", field.selectionStart, field.selectionEnd, "end");
        field.dispatchEvent(new Event("input", { bubbles: true }));
      } else if (e.key !== "Shift") leaving = false;
    });
    field.addEventListener("blur", () => { leaving = false; });
  }

  function render(list) {
    // Questions stay in the form's order (module by module), so the questions
    // that share one graph or tree sit together. Answer choices are shuffled.
    questions = [...list].sort((a, b) => a.no - b.no);
    $("questions").textContent = "";
    $("nav").textContent = "";
    questions.forEach((q, position) => {
      const card = make("section", { className: "question" });
      card.dataset.no = q.no;
      const head = make("h2", { id: `h${q.no}`, textContent: `Question ${position + 1} of ${questions.length} ` });
      head.append(make("span", { textContent: `(${q.points} point${q.points === 1 ? "" : "s"})` }));
      const body = make("div", { className: "body", id: `b${q.no}` });
      fill(body, q.text);
      const field = (isChoice(q) ? choiceField : textField)(q, answers[q.no] || "");
      field.setAttribute("aria-labelledby", `h${q.no} b${q.no}`);
      card.append(head, body);
      if (q.type === "MS") card.append(make("p", { className: "hint", textContent: "Select all that apply. Each correct choice earns part of the points, and each wrong choice takes the same part away (never below 0)." }));
      if (q.type === "NUM") card.append(make("p", { className: "hint whole-hint", textContent: "Enter one whole number." }));
      if (q.type === "CODE") card.append(make("p", { className: "hint", textContent: "Tab indents. To move to the next question with the keyboard, press Escape, then Tab." }));
      card.append(field);
      $("questions").append(card);
      const go = make("button", { type: "button", textContent: position + 1 });
      go.setAttribute("aria-label", `Question ${position + 1}`);
      go.addEventListener("click", () => show(position));
      $("nav").append(go);
    });
    $("gate").hidden = true;
    $("exam").hidden = false;
    show(0);
  }

  // One question is on screen at a time.
  function show(index) {
    current = Math.max(0, Math.min(questions.length - 1, index));
    [...$("questions").children].forEach((card, i) => { card.hidden = i !== current; });
    $("prev").disabled = current === 0;
    $("next").disabled = current === questions.length - 1;
    $("position").textContent = `${current + 1} of ${questions.length}`;
    mark();
  }

  function mark() {
    [...$("nav").children].forEach((button, i) => {
      button.classList.toggle("done", !!(answers[questions[i].no] || "").trim());
      if (i === current) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    });
  }

  $("prev").addEventListener("click", () => show(current - 1));
  $("next").addEventListener("click", () => show(current + 1));

  function collect() {
    for (const q of questions) {
      const fields = [...document.getElementsByName(`q${q.no}`)];
      // Text answers change only through edits the writing-tool guard accepted.
      answers[q.no] = isChoice(q)
        ? fields.filter(f => f.checked).map(f => f.value).sort().join(", ")
        : answers[q.no] || "";
    }
    $("progress").textContent = `${questions.length - unanswered().length} of ${questions.length} questions answered`;
    mark();
  }

  const unanswered = () => questions.flatMap((q, i) => (answers[q.no] || "").trim() ? [] : [i + 1]);

  $("exam").addEventListener("input", e => {
    const no = questionOf(e.target);
    if (!no) return;
    if (isTextField(e.target) && !acceptEdit(e.target, no)) return;
    collect();
    dirty = true;
    backup.write();
  });

  $("exam").addEventListener("keydown", e => {
    if (e.key !== "Enter" || e.target.tagName !== "INPUT") return;
    // Enter in a one-line answer must not submit the exam.
    e.preventDefault();
    if (e.target.id === "unlock-code") tryUnlock();
  });

  $("exam").addEventListener("submit", async e => {
    e.preventDefault();
    if (submitting || finished || locked) return;
    collect();
    const missing = unanswered();
    const warning = missing.length ? `You have not answered: ${missing.join(", ")}. ` : "";
    const sure = await dialog("Submit your exam?", `${warning}You cannot change your answers after you submit.`,
      [{ label: "Keep working", value: false, quiet: true }, { label: "Submit now", value: true }]);
    if (sure) submit(false);
  });

  $("download").addEventListener("click", () => {
    const text = ["CSCI 377 Final Exam", `Name: ${login.name}`, `EMPL ID: ${login.empl}`, `Downloaded: ${new Date(now())}`,
      ...Object.keys(answers).map(Number).sort((a, b) => a - b).map(n => `\nQ${n}:\n${answers[n]}`)].join("\n");
    const link = make("a", { href: URL.createObjectURL(new Blob([text], { type: "text/plain" })), download: "CSCI377-final-answers.txt" });
    link.click();
  });

  function tick() {
    const left = Math.max(0, Math.ceil((deadline - now()) / 1000));
    const two = n => String(n).padStart(2, "0");
    const hours = Math.floor(left / 3600);
    const minutes = Math.floor(left / 60) % 60;
    $("timer").textContent = left
      ? `Time left: ${hours ? `${hours}:${two(minutes)}` : minutes}:${two(left % 60)}` : "Time is up";
    $("bar").classList.toggle("low", left <= 300);
    if (!left) {
      clearInterval(timer);
      submit(true);
    }
  }

  function begin(data) {
    session = data.session;
    deadline = data.deadline;
    strikes = data.strikes || 0;
    blocks = data.blocks || 0;
    unlocks = data.unlocks || 0;
    answers = data.answers || {};
    const local = backup.read();
    const newer = !!local && local.at > (data.savedAt || 0);
    if (newer) answers = { ...answers, ...local.answers };
    $("who").textContent = login.name;
    $("bar").title = `${login.name}, EMPL ID ${login.empl}`;
    render(data.questions);
    collect();
    dirty = newer;
    showSaved(true);
    timer = setInterval(tick, 1000);
    tick();
    if (data.locked) lock(lockReason(data));
    // Different students save at different moments.
    setTimeout(() => {
      if (!running()) return;
      save();
      saver = setInterval(save, SAVE_EVERY);
    }, demo ? 3000 : 3000 + Math.random() * 20000);
  }

  // ---------------- Signing in ----------------

  // Plain device and browser names for the instructor, such as "Windows computer"
  // and "Chrome 131". An iPad reports itself as a Mac, so touch support tells them apart.
  function describeDevice() {
    const ua = navigator.userAgent;
    const touch = navigator.maxTouchPoints > 1;
    const os = /Windows/.test(ua) ? "Windows" : /CrOS/.test(ua) ? "ChromeOS" : /Android/.test(ua) ? "Android"
      : /iPhone|iPod/.test(ua) ? "iPhone" : /iPad/.test(ua) || (/Macintosh/.test(ua) && touch) ? "iPad"
        : /Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Other";
    const kind = os === "iPhone" ? "iPhone" : os === "iPad" ? "iPad tablet"
      : os === "Android" ? (/Mobile/.test(ua) ? "Android phone" : "Android tablet") : `${os} computer`;
    const browsers = [["Edge", /Edg(?:e|A|iOS)?\/(\d+)/], ["Opera", /OPR\/(\d+)/], ["Samsung Internet", /SamsungBrowser\/(\d+)/],
      ["Firefox", /(?:Firefox|FxiOS)\/(\d+)/], ["Chrome", /(?:Chrome|CriOS)\/(\d+)/], ["Safari", /Version\/(\d+).*Safari/]];
    const found = browsers.find(([, pattern]) => pattern.test(ua));
    return { kind, browser: found ? `${found[0]} ${ua.match(found[1])[1]}` : "Other" };
  }

  // The device's public IP address. Apps Script cannot see it, so the browser
  // asks a free lookup service. Reported by the browser: a hint, not proof (a
  // VPN shows the VPN's address). It never holds up signing in.
  let publicIp = "";
  let ipLookup = null;
  function lookUpIp() {
    if (demo) return Promise.resolve();
    ipLookup ??= fetch("https://api64.ipify.org?format=json", { cache: "no-store", signal: AbortSignal.timeout(4000) })
      .then(response => response.json())
      .then(data => { publicIp = String(data.ip || "").replace(/[^0-9a-fA-F.:]/g, "").slice(0, 45); })
      .catch(() => { ipLookup = null; });
    return ipLookup;
  }

  async function waitForOpening(opens) {
    const when = new Date(opens).toLocaleString([], { weekday: "long", hour: "numeric", minute: "2-digit" });
    while (now() < opens) {
      const left = Math.ceil((opens - now()) / 1000);
      const hours = Math.floor(left / 3600);
      say("gate-status", `You are signed in. The exam opens ${when}, in ${hours ? `${hours} h ` : ""}${Math.floor(left / 60) % 60} min ${left % 60} s. Leave this page open. It will start by itself.`);
      await sleep(1000);
    }
    say("gate-status", "Opening the exam…");
    // Spread the class out so the server is not asked by everyone at once.
    await sleep(Math.random() * 10000);
  }

  const signInErrors = {
    "sign-in": "That EMPL ID and passcode do not match. Check both and try again. Use the EMPL ID your instructor has for this class.",
    wait: "Too many attempts. Wait 5 minutes and try again, or contact your instructor.",
    submitted: "You already submitted this exam.",
    closed: "This exam is closed."
  };

  async function signIn() {
    const device = `${navigator.userAgent} ${screen.width}x${screen.height}`;
    const { kind, browser } = describeDevice();
    for (let failed = 0; failed < 6;) {
      let data;
      try {
        data = await post({ action: "login", ...login, device, kind, browser, ip: publicIp });
      } catch {
        failed++;
        say("gate-status", "Connecting. Please wait…");
        await sleep(1500 * failed + Math.random() * 2000);
        continue;
      }
      if (data.wait) await waitForOpening(data.opens);
      else if (data.error) return say("gate-status", signInErrors[data.error] || "Something went wrong. Contact your instructor.", true);
      else if (!data.questions?.length) return say("gate-status", "The exam is not ready. Contact your instructor.", true);
      else return begin(data);
    }
    say("gate-status", "Could not reach the exam server. Check your connection and press Start again.", true);
  }

  // The name box appears once the student checks the agreement.
  $("agree").addEventListener("change", () => {
    $("name-box").hidden = !$("agree").checked;
    if ($("agree").checked) {
      $("fullname").focus();
      lookUpIp();
    }
  });

  $("gate").addEventListener("submit", async e => {
    e.preventDefault();
    const empl = $("empl").value.replace(/\D/g, "");
    const code = $("code").value.toLowerCase().replace(/[^a-z0-9]/g, "");
    const name = $("fullname").value.replace(/\s+/g, " ").trim();
    if (!demo && !ENDPOINT) return say("gate-status", "The exam is not open yet.", true);
    if (empl.length !== 8) return say("gate-status", "Enter your 8-digit EMPL ID.", true);
    if (!code) return say("gate-status", "Enter the exam passcode.", true);
    if (!$("agree").checked) return say("gate-status", "Check the box to continue.", true);
    if (!name) return say("gate-status", "Type your full name.", true);
    login = { empl, code, name };
    $("start").disabled = true;
    say("gate-status", "Signing in…");
    await Promise.race([lookUpIp(), sleep(2500)]);
    await signIn();
    $("start").disabled = false;
  });

  // ---------------- Demo ----------------
  // ?demo shows sample questions without a server. ?demo&minutes=1 shortens the
  // clock, and ?demo&offline makes every save fail. The demo unlock code is 1234.

  const demoState = { strikes: 0, blocks: 0, unlocks: 0, locked: false };
  async function demoServer(body) {
    await sleep(400);
    if (body.action === "login") {
      return {
        session: "demo", deadline: Date.now() + (Number(params.get("minutes")) || 120) * 60000, ...demoState,
        questions: [
          { no: 1, type: "MC", points: 2, text: "Which algorithm has a worst-case running time of `O(n log n)`?", options: ["Merge sort", "Insertion sort", "Selection sort", "Bubble sort"] },
          { no: 2, type: "MS", points: 3, text: "Which of these use divide and conquer?", options: ["Merge sort", "Quicksort", "Insertion sort", "Binary search"] },
          { no: 3, type: "TF", points: 1, text: "Binary search needs a sorted array.", options: ["True", "False"] },
          { no: 4, type: "NUM", points: 2, text: "How many times does this loop run when `n` is 16?\n```cpp\nfor (int i = 1; i < n; i *= 2) {\n    count++;\n}\n```", options: [] },
          { no: 5, type: "SHORT", points: 2, text: "<p>Fill in the missing running time.</p><table><tr><th>Operation</th><th>Sorted array</th></tr><tr><td>Search</td><td>O(log n)</td></tr><tr><td>Insert</td><td>?</td></tr></table>", options: [] },
          { no: 6, type: "LONG", points: 5, text: "Explain in your own words why quicksort can be slow on an array that is already sorted.", options: [] }
        ]
      };
    }
    if (body.action === "unlock") {
      if (body.code !== "1234") return { error: "unlock" };
      demoState.locked = false;
      demoState.unlocks++;
      return { unlocked: true, ...demoState };
    }
    if (params.has("offline")) throw new Error("offline");
    (body.events || []).forEach(ev => {
      if (demoState.locked) return;
      if (ev.type === "away" && (++demoState.strikes >= MAX_STRIKES || ev.n >= LOCK_AWAY || demoState.unlocks)) demoState.locked = true;
      if (["clip", "key", "insert"].includes(ev.type) && (++demoState.blocks >= MAX_BLOCKS || demoState.unlocks)) demoState.locked = true;
    });
    console.info("Demo save", body);
    return { saved: true, receipt: "DEMO", ...demoState };
  }

  $("demo-note").hidden = !demo;
})();
