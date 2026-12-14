(() => {
  const section = document.querySelector(".submission");
  const button = document.getElementById("submit-final");
  const status = document.getElementById("submission-status");
  const fields = ["studentName", "codeInput", "outputInput"].map(id => document.getElementById(id));
  const form = document.getElementById("checker-form");
  const endpoint = section.dataset.submissionUrl;
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(endpoint)) return;

  let submission;
  let saved = false;
  let frame, channel, timer, peer;

  function say(message, state = "") {
    status.textContent = message;
    status.dataset.state = state;
  }

  function settle(message, state) {
    clearTimeout(timer);
    frame.remove();
    frame = null;
    peer = null;
    for (const field of fields) field.readOnly = false;
    saved = state === "saved";
    button.disabled = saved;
    say(message, state);
  }

  window.addEventListener("message", event => {
    if (!frame || !/^https:\/\/(script\.google\.com|(?:[a-z0-9-]+\.)?[a-z0-9-]+-script\.googleusercontent\.com|script\.googleusercontent\.com)$/.test(event.origin)) return;
    const message = event.data;
    if (!message || message.channel !== channel) return;
    if (message.kind === "exam-ready" && !peer) {
      peer = { window: event.source, origin: event.origin };
      event.source.postMessage({ kind: "exam-submit", channel, submission }, event.origin);
    } else if (message.kind === "exam-result" && peer?.window === event.source && peer.origin === event.origin) {
      if (message.receipt === submission.receipt) {
        settle(`Submission saved. Receipt: ${message.receipt}`, "saved");
      } else {
        settle("The server did not confirm the save. Try submitting again.", "error");
      }
    }
  });

  form.addEventListener("input", () => {
    if (!frame) {
      submission = undefined;
      saved = false;
      button.disabled = false;
      say("Ready to submit your current answer.");
    }
  });

  button.addEventListener("click", () => {
    if (frame || saved) return;
    const [name, code, output] = fields.map(field => field.value);
    if (!name.trim() || !code.trim()) {
      const missingName = !name.trim();
      say(missingName ? "Enter your full name before submitting." : "Paste your C++ code before submitting.", "error");
      fields[missingName ? 0 : 1].focus();
      return;
    }
    if (code.length > 40000 || output.length > 40000) {
      say("The code or output is too long to submit. Each field can hold up to 40,000 characters.", "error");
      return;
    }
    submission ??= { name: name.trim(), code, output, receipt: crypto.randomUUID() };
    channel = crypto.randomUUID();
    button.disabled = true;
    for (const field of fields) field.readOnly = true;
    say("Saving your final answer…");
    frame = document.createElement("iframe");
    frame.hidden = true;
    frame.title = "Submission connection";
    frame.referrerPolicy = "no-referrer";
    frame.src = `${endpoint}?channel=${channel}`;
    document.body.append(frame);
    timer = setTimeout(() => {
      settle("The server did not confirm the save. Your answer is still on this page. Try submitting again.", "error");
    }, 45000);
  });

  button.disabled = false;
  say("Ready to submit your current answer.");
})();
