(() => {
  // Address of the Apps Script web app (CSCI 377 Final Exam Server).
  const ENDPOINT = "https://script.google.com/macros/s/AKfycbz-kPU_mfonEdi6Sj_rFdn17TIfqvf2wU-uFOLpNTxmOE37eMWZ4gvmAGdZGrZJs-pD/exec";
  const SAVE_EVERY = 30000;
  const LETTERS = "ABCDEF";
  const params = new URLSearchParams(location.search);
  const demo = params.has("demo");
  const $ = id => document.getElementById(id);

  let login = null;     // { empl, code }
  let session = "";
  let questions = [];   // in the order shown
  let answers = {};     // question number -> text, or original letters such as "A, C"
  let events = [];      // recorded since the last save
  let seq = 0;
  let pending = null;   // a save that the server has not confirmed yet
  let dirty = false;
  let busy = null;
  let submitting = false;
  let finished = false;
  let deadline = 0;
  let skew = 0;         // server clock minus this computer's clock
  let timer;
  let saver;

  const now = () => Date.now() + skew;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const running = () => questions.length > 0 && !submitting && !finished;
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
  // login:  { empl, code, device } -> { session, deadline, savedAt, answers, questions }
  //         or { wait: true, opens } or { error }
  // save and submit: { empl, session, seq, answers, events } -> { saved, receipt } or { error }
  // Every reply has `now`. Saves with a `seq` that was already stored must be ignored.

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

  // ---------------- Recording ----------------

  const questionOf = target => Number(target?.closest?.("[data-no]")?.dataset.no) || 0;

  function record(type, details) {
    if (!running()) return;
    events.push({ type, at: Math.round(now()), ...details });
    dirty = true;
  }

  for (const type of ["copy", "cut", "paste", "drop", "contextmenu", "dragstart"]) {
    document.addEventListener(type, e => {
      if (!running()) return;
      e.preventDefault();
      if (type === "contextmenu" || type === "dragstart") return;
      // Only the length is recorded, never the clipboard's contents.
      const data = type === "paste" ? e.clipboardData : type === "drop" ? e.dataTransfer : null;
      record("clip", { what: type, q: questionOf(e.target), n: data ? data.getData("text/plain").length : 0 });
    }, true);
  }
  document.addEventListener("beforeinput", e => {
    if (running() && /^insertFrom(Paste|Drop|Yank)/.test(e.inputType)) e.preventDefault();
  }, true);
  document.addEventListener("keydown", e => {
    if (running() && (e.ctrlKey || e.metaKey) && ["p", "s"].includes(e.key.toLowerCase())) e.preventDefault();
  }, true);

  let awaySince = 0;
  function checkAway() {
    const away = document.hidden || !document.hasFocus();
    if (away && !awaySince) awaySince = Date.now();
    if (!away && awaySince) {
      const seconds = Math.round((Date.now() - awaySince) / 1000);
      awaySince = 0;
      // Shorter blips (a notification, a misclick) are not recorded.
      if (seconds >= 5) {
        record("away", { n: seconds });
        save();
      }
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
      if (data.saved) showSaved(true);
      else if (!submitting) stopped(data.error);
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
      name: `q${q.no}`, value: saved, autocomplete: "off", spellcheck: q.type === "LONG", maxLength: small ? 500 : 20000
    });
    if (small) field.type = "text";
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
        field.setRangeText("    ", field.selectionStart, field.selectionEnd, "end");
        field.dispatchEvent(new Event("input", { bubbles: true }));
      } else if (e.key !== "Shift") leaving = false;
    });
    field.addEventListener("blur", () => { leaving = false; });
  }

  function render(list) {
    // Choice and number questions are shuffled. Written ones follow in order.
    const quick = list.filter(q => isChoice(q) || q.type === "NUM");
    questions = [...shuffled(quick, "questions"), ...list.filter(q => !quick.includes(q))];
    $("questions").textContent = "";
    questions.forEach((q, position) => {
      const card = make("section", { className: "question" });
      card.dataset.no = q.no;
      const head = make("h2", { id: `h${q.no}`, textContent: `Question ${position + 1} ` });
      head.append(make("span", { textContent: `(${q.points} point${q.points === 1 ? "" : "s"})` }));
      const body = make("div", { className: "body", id: `b${q.no}` });
      fill(body, q.text);
      const field = (isChoice(q) ? choiceField : textField)(q, answers[q.no] || "");
      field.setAttribute("aria-labelledby", `h${q.no} b${q.no}`);
      card.append(head, body);
      if (q.type === "MS") card.append(make("p", { className: "hint", textContent: "Select all that apply. Each correct choice earns part of the points, and each wrong choice takes the same part away (never below 0)." }));
      if (q.type === "CODE") card.append(make("p", { className: "hint", textContent: "Tab indents. To move to the next question with the keyboard, press Escape, then Tab." }));
      card.append(field);
      $("questions").append(card);
    });
    $("gate").hidden = true;
    $("exam").hidden = false;
  }

  function collect() {
    for (const q of questions) {
      const fields = [...document.getElementsByName(`q${q.no}`)];
      answers[q.no] = isChoice(q)
        ? fields.filter(f => f.checked).map(f => f.value).sort().join(", ")
        : fields[0].value;
    }
    $("progress").textContent = `${questions.length - unanswered().length} of ${questions.length} questions answered`;
  }

  const unanswered = () => questions.flatMap((q, i) => (answers[q.no] || "").trim() ? [] : [i + 1]);

  $("exam").addEventListener("input", e => {
    const no = questionOf(e.target);
    const typed = e.target.matches("textarea, input[type=text]");
    const grown = typed ? e.target.value.length - (answers[no] || "").length : 0;
    collect();
    dirty = true;
    if (grown >= 40) record("insert", { q: no, n: grown });
    backup.write();
  });

  // Enter in a one-line answer must not submit the exam.
  $("exam").addEventListener("keydown", e => {
    if (e.key === "Enter" && e.target.tagName === "INPUT") e.preventDefault();
  });

  $("exam").addEventListener("submit", e => {
    e.preventDefault();
    if (submitting || finished) return;
    collect();
    const missing = unanswered();
    const warning = missing.length ? `You have not answered: ${missing.join(", ")}.\n\n` : "";
    if (confirm(`${warning}Submit your exam now? You cannot change it afterward.`)) submit(false);
  });

  $("download").addEventListener("click", () => {
    const text = ["CSCI 377 Final Exam", `EMPL ID: ${login.empl}`, `Downloaded: ${new Date(now())}`,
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
    answers = data.answers || {};
    const local = backup.read();
    const newer = !!local && local.at > (data.savedAt || 0);
    if (newer) answers = { ...answers, ...local.answers };
    render(data.questions);
    collect();
    dirty = newer;
    showSaved(true);
    timer = setInterval(tick, 1000);
    tick();
    // Different students save at different moments.
    setTimeout(() => {
      if (!running()) return;
      save();
      saver = setInterval(save, SAVE_EVERY);
    }, demo ? 3000 : 3000 + Math.random() * 20000);
  }

  // ---------------- Signing in ----------------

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
    for (let failed = 0; failed < 6;) {
      let data;
      try {
        data = await post({ action: "login", ...login, device });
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

  $("gate").addEventListener("submit", async e => {
    e.preventDefault();
    const empl = $("empl").value.replace(/\D/g, "");
    const code = $("code").value.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!demo && !ENDPOINT) return say("gate-status", "The exam is not open yet.", true);
    if (empl.length !== 8) return say("gate-status", "Enter your 8-digit EMPL ID.", true);
    if (!code) return say("gate-status", "Enter the exam passcode.", true);
    if (!$("agree").checked) return say("gate-status", "Check the box to continue.", true);
    login = { empl, code };
    $("start").disabled = true;
    say("gate-status", "Signing in…");
    await signIn();
    $("start").disabled = false;
  });

  // ---------------- Demo ----------------
  // ?demo shows sample questions without a server. ?demo&minutes=1 shortens the
  // clock, and ?demo&offline makes every save fail.

  async function demoServer(body) {
    await sleep(400);
    if (body.action === "login") {
      return {
        session: "demo", deadline: Date.now() + (Number(params.get("minutes")) || 120) * 60000,
        questions: [
          { no: 1, type: "MC", points: 2, text: "Which algorithm has a worst-case running time of `O(n log n)`?", options: ["Merge sort", "Insertion sort", "Selection sort", "Bubble sort"] },
          { no: 2, type: "MS", points: 3, text: "Which of these use divide and conquer?", options: ["Merge sort", "Quicksort", "Insertion sort", "Binary search"] },
          { no: 3, type: "TF", points: 1, text: "Binary search needs a sorted array.", options: ["True", "False"] },
          { no: 4, type: "NUM", points: 2, text: "How many times does this loop run when `n` is 16?\n```cpp\nfor (int i = 1; i < n; i *= 2) {\n    count++;\n}\n```\nEnter one whole number.", options: [] },
          { no: 5, type: "SHORT", points: 2, text: "<p>Fill in the missing running time.</p><table><tr><th>Operation</th><th>Sorted array</th></tr><tr><td>Search</td><td>O(log n)</td></tr><tr><td>Insert</td><td>?</td></tr></table>", options: [] },
          { no: 6, type: "LONG", points: 5, text: "Explain in your own words why quicksort can be slow on an array that is already sorted.", options: [] },
          { no: 7, type: "CODE", points: 10, text: "Write a function that returns the index of `target` in a sorted `vector<int>`, or -1 if it is missing. Use binary search.", options: [] }
        ]
      };
    }
    if (params.has("offline")) throw new Error("offline");
    console.info("Demo save", body);
    return { saved: true, receipt: "DEMO" };
  }

  $("demo-note").hidden = !demo;
})();
