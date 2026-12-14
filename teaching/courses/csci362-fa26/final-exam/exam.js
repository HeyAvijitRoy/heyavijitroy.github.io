(() => {
  const ENDPOINT = "https://script.google.com/macros/s/AKfycbzwQiHCPpQ5D_Zmp7MRQlsA_n3TyTsZXen8reO5UlDK-NF1Myh_yhduS5DCHY1BMBGP/exec";
  const STORE = "csci362-fa26-final";
  const LETTERS = "ABCDEFGH";
  const $ = id => document.getElementById(id);
  const MINUTES = 70;
  let questions = [];
  let order = []; // display position -> original question index
  let state = JSON.parse(sessionStorage.getItem(STORE) || "null") || { name: "", emplid: "", pass: "", answers: {}, receipt: "" };
  let sending = false;
  let finished = false;
  let testing = false;
  let record = {};
  let clock;
  const save = () => sessionStorage.setItem(STORE, JSON.stringify(state));

  // Copy, paste and related shortcuts are disabled during the exam.
  for (const type of ["copy", "cut", "paste", "contextmenu", "dragstart", "drop"]) {
    document.addEventListener(type, e => e.preventDefault(), true);
  }
  document.addEventListener("beforeinput", e => {
    if (/^insertFrom(Paste|Drop|Yank)/.test(e.inputType)) e.preventDefault();
  }, true);
  document.addEventListener("keydown", e => {
    const key = e.key.toLowerCase();
    if (((e.ctrlKey || e.metaKey) && ["c", "x", "v", "a", "p", "s", "u"].includes(key)) ||
        (e.shiftKey && key === "insert") || (e.ctrlKey && key === "insert")) e.preventDefault();
  }, true);
  window.addEventListener("beforeunload", e => {
    if (questions.length && !finished) e.preventDefault();
  });

  const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

  // The passcode and EMPL ID together unlock the exam key. No IDs are stored in the file.
  async function unlock(pass, emplid) {
    const response = await fetch("exam.json?v=3", { cache: "no-store" });
    if (!response.ok) throw new Error("network");
    const box = await response.json();
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(`${pass}:${emplid}`), "PBKDF2", false, ["deriveBits"]);
    const bits = new Uint8Array(await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-512", salt: bytes(box.salt), iterations: 1000000 }, base, 512));
    const entry = box.keys[btoa(String.fromCharCode(...bits.slice(0, 16)))];
    if (!entry) return null;
    testing = entry.length > 2;
    const open = async (key, iv, data) => crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(iv) },
      await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["decrypt"]), bytes(data));
    const examKey = await open(bits.slice(32), entry[0], entry[1]);
    return JSON.parse(new TextDecoder().decode(await open(examKey, box.iv, box.data)));
  }

  // Each EMPL ID gives its own fixed order, so a refresh shows the same exam.
  function shuffled(length, label) {
    let seed = 2166136261;
    for (const ch of `${state.emplid}:${label}`) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
    const random = () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const list = Array.from({ length }, (_, i) => i);
    for (let i = length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  // Inputs keep the original question numbers and letters, so saved answers match the key.
  function render() {
    order = shuffled(questions.length, "questions");
    order.forEach((index, position) => {
      const q = questions[index];
      const n = index + 1;
      const saved = state.answers[n] || [];
      const card = document.createElement("section");
      card.className = "question";
      card.innerHTML = `<h2 id="h${n}">Question ${position + 1} <span>(${q.p} point${q.p === 1 ? "" : "s"})</span></h2><div class="body">${q.q}</div>`;
      if (q.t === "SA") {
        const input = document.createElement("input");
        input.type = "text";
        input.name = `q${n}`;
        input.maxLength = 40;
        input.autocomplete = "off";
        input.setAttribute("aria-labelledby", `h${n}`);
        input.value = saved[0] || "";
        card.append(input);
      } else {
        const group = document.createElement("div");
        group.setAttribute("role", q.t === "MS" ? "group" : "radiogroup");
        group.setAttribute("aria-labelledby", `h${n}`);
        const choices = q.t === "TF" ? [0, 1] : shuffled(q.o.length, `q${n}`);
        choices.forEach((j, place) => {
          const option = q.o[j];
          const label = document.createElement("label");
          label.className = "option";
          const input = document.createElement("input");
          input.type = q.t === "MS" ? "checkbox" : "radio";
          input.name = `q${n}`;
          input.value = LETTERS[j];
          input.checked = saved.includes(LETTERS[j]);
          const text = document.createElement("span");
          text.innerHTML = `${LETTERS[place]}. ${option}`;
          label.append(input, text);
          group.append(label);
        });
        card.append(group);
      }
      $("questions").append(card);
    });
    // A refresh during submission keeps the answers locked to what was already sent.
    if (state.receipt) $("questions").querySelectorAll("input").forEach(f => { f.disabled = true; });
    $("gate").hidden = true;
    $("exam").hidden = false;
    updateProgress();
  }

  const unanswered = () => order.flatMap((index, position) => (state.answers[index + 1] || []).length ? [] : [position + 1]);

  function updateProgress() {
    $("progress").textContent = `${questions.length - unanswered().length} of ${questions.length} questions answered`;
  }

  function collect() {
    questions.forEach((q, i) => {
      const fields = [...document.getElementsByName(`q${i + 1}`)];
      state.answers[i + 1] = q.t === "SA"
        ? fields.map(f => f.value.trim()).filter(Boolean)
        : fields.filter(f => f.checked).map(f => f.value);
    });
    save();
    updateProgress();
  }

  const answerText = () => ["CSCI 362 FINAL EXAM", `Name: ${state.name}`, `EMPL ID: ${state.emplid}`, `Started: ${new Date(state.started).toLocaleString("en-US")}`,
    ...questions.map((_, i) => `Q${i + 1}: ${(state.answers[i + 1] || []).join(",")}`)].join("\n");

  function say(id, message, error) {
    $(id).textContent = message;
    $(id).classList.toggle("error", !!error);
  }

  // Sends through the existing exam submission service, which answers by postMessage.
  function send(submission) {
    return new Promise((resolve, reject) => {
      const channel = crypto.randomUUID();
      const frame = document.createElement("iframe");
      let peer;
      const finish = (done, value) => {
        clearTimeout(timer);
        window.removeEventListener("message", listen);
        frame.remove();
        done(value);
      };
      const listen = event => {
        if (!/^https:\/\/(script\.google\.com|(?:[a-z0-9-]+\.)?[a-z0-9-]+-script\.googleusercontent\.com|script\.googleusercontent\.com)$/.test(event.origin)) return;
        const message = event.data;
        if (!message || message.channel !== channel) return;
        if (message.kind === "exam-ready" && !peer) {
          peer = event.source;
          peer.postMessage({ kind: "exam-submit", channel, submission }, event.origin);
        } else if (message.kind === "exam-result" && event.source === peer) {
          if (message.receipt === submission.receipt) finish(resolve);
          else finish(reject, new Error("not saved"));
        }
      };
      const timer = setTimeout(() => finish(reject, new Error("timeout")), 45000);
      window.addEventListener("message", listen);
      frame.hidden = true;
      frame.title = "Submission connection";
      frame.referrerPolicy = "no-referrer";
      frame.src = `${ENDPOINT}?channel=${channel}`;
      document.body.append(frame);
    });
  }

  $("gate").addEventListener("submit", async e => {
    e.preventDefault();
    const name = $("studentName").value.trim();
    const pass = $("passcode").value.toLowerCase().replace(/[^a-z0-9]/g, "");
    const emplid = $("emplid").value.replace(/\D/g, "");
    if (!name) return say("gate-status", "Enter your full name.", true);
    if (emplid.length !== 8) return say("gate-status", "Enter your 8-digit EMPL ID.", true);
    if (!pass) return say("gate-status", "Enter the exam passcode.", true);
    $("start").disabled = true;
    say("gate-status", "Opening the exam…");
    try {
      const loaded = await unlock(pass, emplid);
      if (!loaded) {
        say("gate-status", "That EMPL ID and passcode do not match. Check both and try again.", true);
        $("start").disabled = false;
        return;
      }
      state.name = name;
      state.emplid = emplid;
      state.pass = pass;
      record = testing ? {} : JSON.parse(localStorage.getItem(recordKey()) || "{}");
      if (record.done) {
        state.pass = "";
        sessionStorage.removeItem(STORE);
        say("gate-status", "This exam was already submitted for that EMPL ID. See your instructor.", true);
        $("start").disabled = false;
        return;
      }
      save();
      questions = loaded;
      render();
      startClock();
    } catch {
      say("gate-status", "The exam could not load. Check your connection and try again.", true);
    }
    $("start").disabled = false;
  });

  $("exam").addEventListener("input", collect);
  $("exam").addEventListener("change", collect);
  // Enter in an answer box must not submit the exam.
  $("exam").addEventListener("keydown", e => {
    if (e.key === "Enter" && e.target.tagName === "INPUT") e.preventDefault();
  });

  async function submitExam(attempts) {
    if (sending || finished) return;
    collect();
    sending = true;
    state.receipt ||= crypto.randomUUID();
    save();
    $("submit-exam").disabled = true;
    $("questions").querySelectorAll("input").forEach(f => { f.disabled = true; });
    say("submit-status", "Saving your exam. Do not close this tab…");
    const submission = { name: `CSCI 362 | ${state.name} | ${state.emplid}`, code: answerText(), output: "", receipt: state.receipt };
    let saved = false;
    while (!saved && attempts-- > 0) {
      try {
        await send(submission);
        saved = true;
      } catch { /* The same receipt and locked answers are sent again. */ }
    }
    if (saved) {
      finished = true;
      clearInterval(clock);
      if (!testing) localStorage.setItem(recordKey(), JSON.stringify({ ...record, done: true }));
      sessionStorage.removeItem(STORE);
      $("receipt").textContent = `${state.name}, your answers were saved. Receipt: ${state.receipt}`;
      $("questions").textContent = "";
      $("exam").hidden = true;
      $("done").hidden = false;
      scrollTo(0, 0);
    } else {
      say("submit-status", "The server did not confirm the save. Press Submit Exam to try again. If it keeps failing, download your answers and tell your instructor.", true);
      $("submit-exam").disabled = false;
      $("download").hidden = false;
      $("submit-status").scrollIntoView({ block: "center" });
    }
    sending = false;
  }

  $("exam").addEventListener("submit", e => {
    e.preventDefault();
    if (sending || finished) return;
    collect();
    const missing = unanswered();
    const warning = missing.length ? `You have not answered: ${missing.join(", ")}.\n\n` : "";
    if (confirm(`${warning}Submit your exam now? You cannot change it afterward.`)) submitExam(1);
  });

  // The start time is kept per EMPL ID, so a refresh or a new tab does not add time.
  function recordKey() {
    let hash = 2166136261;
    for (const ch of state.emplid) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
    return `${STORE}-${(hash >>> 0).toString(36)}`;
  }

  function startClock() {
    const minutes = testing && Number(new URLSearchParams(location.search).get("minutes")) || MINUTES;
    const started = testing ? state.started : record.started;
    const deadline = (started || Date.now()) + minutes * 60000;
    state.started = deadline - minutes * 60000;
    record.started = state.started;
    if (!testing) localStorage.setItem(recordKey(), JSON.stringify(record));
    save();
    const tick = () => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      $("timer").textContent = left ? `Time left: ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "Time is up";
      $("timer").classList.toggle("low", left <= 300);
      if (!left) {
        clearInterval(clock);
        submitExam(3);
      }
    };
    clock = setInterval(tick, 1000);
    tick();
  }

  $("download").addEventListener("click", () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([answerText()], { type: "text/plain" }));
    link.download = `CSCI362-Final-${state.name.replace(/[^\w-]+/g, "_")}.txt`;
    link.click();
  });

  // After an accidental refresh, reopen the exam with the saved answers.
  if (state.pass) {
    $("studentName").value = state.name;
    $("emplid").value = state.emplid;
    $("passcode").value = state.pass;
    $("gate").requestSubmit();
  }
})();
