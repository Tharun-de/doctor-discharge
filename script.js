/* =====================================================================
   CONFIG — everything you might want to change lives here.
   After editing, also update the <meta og:title / twitter:title> tags
   in index.html so link previews show the right name.
   ===================================================================== */
const CONFIG = {
  patientName: "Keerthi",                // her name
  friendName: "Tharun",                  // you
  lastMetDate: "never",                  // YYYY-MM-DD, or "never"
  tone: 5,                               // 1 (soft) … 5 (full chaos)

  // Telegram bot — paste real values here (see README). Leave as-is to disable.
  telegramBotToken: "9028196284:AAFztL1KX68xp4G-Jgi0r6V-mkLQhaRvgu8", // same bot as the Jay site. Revoke in @BotFather after the prank.
  telegramChatId: "6491998565",

  autoBookSeconds: 60,                   // "no reply detected" banner after this many seconds
  defaultSlot: { weekday: 6, time: "17:00", label: "5 PM", plan: "chai" }, // 6 = Saturday
  meetingHours: 2,
  timezone: "Asia/Kolkata",
  monthsAhead: 6,                        // how far ahead the calendar goes
  lastBookableDate: "2026-12-31",        // nothing after this can be picked (YYYY-MM-DD, or "" for no limit)

  times: [
    { id: "morning", label: "Morning", time: "10:00" },
    { id: "1pm", label: "1 PM", time: "13:00" },
    { id: "4pm", label: "4 PM", time: "16:00" },
    { id: "6pm", label: "6 PM", time: "18:00" },
    { id: "8pm", label: "8 PM", time: "20:00" },
  ],
  plans: [
    { id: "chai", label: "Chai catch-up", emoji: "☕" },
    { id: "lunch", label: "Lunch (you're paying)", emoji: "🍛" },
    { id: "gossip", label: "Emergency gossip sync", emoji: "🗣️" },
    { id: "surprise", label: "Surprise me", emoji: "🎁" },
  ],
  fakeBusy: [
    { long: "Surgery", short: "SURG" },
    { long: "OPD", short: "OPD" },
    { long: "On call", short: "CALL" },
  ],
  fakeBusyPerMonth: 3,
  dodgeTaunts: ["Emergency? No.", "Nope, can't", "Too slow!", "Stop chasing me", "Paging… nobody", "Still on duty?", "Try the other one"],
  dodgeLimit: 8,
};

(() => {
  "use strict";

  /* ---------- helpers ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const pad = (n) => String(n).padStart(2, "0");
  const params = new URLSearchParams(location.search);
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const reduced = () => motionQuery.matches;
  const autoBookMs = (Number(params.get("autobook")) > 0 ? Number(params.get("autobook")) : CONFIG.autoBookSeconds) * 1000;

  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const today = () => startOfDay(new Date());
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYMD = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
  };
  const fmtLong = (d) => `${d.toLocaleDateString("en-GB", { weekday: "long" })}, ${d.getDate()} ${d.toLocaleDateString("en-GB", { month: "long" })}`;
  const fmtFull = (d) => d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const daysSince = (s) => {
    const d = parseYMD(s);
    return d ? Math.max(0, Math.round((today() - d) / 864e5)) : null;
  };
  const nextSaturday = (from = today()) => {
    const d = new Date(from);
    do { d.setDate(d.getDate() + 1); } while (d.getDay() !== CONFIG.defaultSlot.weekday);
    return d;
  };
  const isPlaceholder = (v) => !v || /PASTE|X{4,}/i.test(String(v));

  const state = {
    screen: "admission",
    date: null,
    autoBooked: false,
    signed: false,
    sent: null,
    booking: null,
    dodges: 0,
  };

  /* ---------- toast ---------- */
  let toastTimer;
  function toast(msg, bad = false) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.toggle("bad", bad);
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2800);
  }

  /* ---------- navigation ---------- */
  const ORDER = ["admission", "vitals", "rx", "discharge", "done"];
  const enterHooks = {};
  const leaveHooks = {};

  function go(name) {
    if (!ORDER.includes(name) || name === state.screen) return;
    leaveHooks[state.screen] && leaveHooks[state.screen]();
    $$(".screen").forEach((s) => {
      const on = s.id === "screen-" + name;
      s.hidden = !on;
      s.classList.toggle("is-active", on);
    });
    state.screen = name;
    const idx = ORDER.indexOf(name);
    $$(".steps li").forEach((li) => {
      const i = ORDER.indexOf(li.dataset.step);
      li.classList.toggle("is-done", i < idx);
      li.classList.toggle("is-current", i === idx);
      if (i === idx) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
    });
    $("#step-now").textContent = Math.min(idx + 1, 4);
    window.scrollTo({ top: 0, behavior: reduced() ? "auto" : "smooth" });
    const h = $(`#screen-${name} [data-focus]`);
    if (h) h.focus({ preventScroll: true });
    enterHooks[name] && enterHooks[name]();
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-go]");
    if (b && !b.disabled) go(b.dataset.go);
  });

  /* ---------- static text ---------- */
  $$(".js-friend").forEach((el) => (el.textContent = CONFIG.friendName));
  $$(".js-patient").forEach((el) => (el.textContent = CONFIG.patientName));
  document.title = `City General Hospital · Patient ${CONFIG.patientName}`;

  /* =====================================================================
     1. ADMISSION
     ===================================================================== */
  const days = daysSince(CONFIG.lastMetDate);
  const daysText = days == null ? "way too many days" : days === 1 ? "1 day" : `${days} days`;

  function initAdmission() {
    $("#f-name").dataset.text = CONFIG.patientName;
    $("#f-admitted").dataset.text = fmtFull(today());
    $("#f-attending").dataset.text = `Dr. ${CONFIG.friendName}, Friendship Dept.`;

    const symptoms = [
      "Replies in 3–5 business days",
      "Ghosting (recurrent, unprovoked)",
      "Says “busy busy” to everything",
      /^never$/i.test(String(CONFIG.lastMetDate)) ? "Last seen with friend: <strong>never</strong>" : `Last seen with friend <strong>${daysText} ago</strong>`,
    ];
    if (CONFIG.tone >= 4) symptoms.push("Leaves messages on “seen” with zero remorse");

    const list = $("#symptom-list");
    list.innerHTML = symptoms
      .map((s) => `<li><label class="check"><input type="checkbox" disabled><span class="box" aria-hidden="true"></span><span>${s}</span></label></li>`)
      .join("");

    // Typewriter-fill the chart fields, then tick the symptoms one by one.
    const fields = $$("[data-fill]");
    fields.forEach((f) => { if (!f.dataset.text) f.dataset.text = f.textContent.trim(); });
    const boxes = $$("#symptom-list input");

    if (reduced()) {
      fields.forEach((f) => (f.textContent = f.dataset.text));
      boxes.forEach((b) => (b.checked = true));
      return;
    }
    fields.forEach((f) => (f.textContent = ""));
    let i = 0;
    const typeNext = () => {
      if (i >= fields.length) { tickNext(0); return; }
      const f = fields[i++];
      const text = f.dataset.text;
      let n = 0;
      f.classList.add("typing");
      const step = () => {
        n += 2;
        f.textContent = text.slice(0, n);
        if (n < text.length) setTimeout(step, 18);
        else { f.classList.remove("typing"); setTimeout(typeNext, 90); }
      };
      step();
    };
    const tickNext = (k) => {
      if (k >= boxes.length) return;
      boxes[k].checked = true;
      setTimeout(() => tickNext(k + 1), 260);
    };
    setTimeout(typeNext, 250);
  }

  /* =====================================================================
     0. INTRO: five missed calls light up, then "code red"
     ===================================================================== */
  const intro = $("#intro");
  const behind = [$(".topbar"), $(".steps"), $("#main"), $(".titleblock")];
  let introDone = false;

  function closeIntro() {
    if (introDone) return;
    introDone = true;
    intro.classList.add("leaving");
    behind.forEach((el) => el && (el.inert = false));
    document.body.classList.remove("intro-on");
    setTimeout(() => { intro.hidden = true; }, reduced() ? 50 : 900);
    initAdmission();
    $("#h-admission").focus({ preventScroll: true });
  }

  function runIntro() {
    const btn = $("#intro-btn");
    const sub = $("#intro-sub");
    btn.disabled = true;
    if (reduced()) { closeIntro(); return; }
    const pods = $$("#intro .pod");
    let n = 0;
    const lightNext = () => {
      pods[n].classList.add("on");
      n++;
      sub.textContent = n === 1 ? "1 missed call…" : `${n} missed calls…`;
      if (n < pods.length) setTimeout(lightNext, 520);
      else setTimeout(() => {
        pods.forEach((p) => p.classList.remove("on"));
        $("#intro-title").classList.add("go");
        sub.textContent = "Patient admitted. Treatment starts now.";
        setTimeout(closeIntro, 1100);
      }, 650 + Math.random() * 500);
    };
    setTimeout(lightNext, 300);
  }

  behind.forEach((el) => el && (el.inert = true));
  document.body.classList.add("intro-on");
  $("#intro-btn").addEventListener("click", runIntro);
  $("#intro-skip").addEventListener("click", closeIntro);

  // Friendship HP bar: fills to 0.5/10 once the card has settled
  requestAnimationFrame(() => setTimeout(() => $("#hp-track").classList.add("is-in"), 60));

  /* =====================================================================
     2. VITALS — ECG monitor
     ===================================================================== */
  const ecg = {
    canvas: $("#ecg"),
    ctx: null, w: 0, h: 0, dpr: 1,
    mode: "dying", // dying -> flat -> normal
    modeTime: 0, phase: 0, x: 0, lastY: null, raf: 0, lastTs: 0, speed: 120, // CSS px per second
    started: false,
  };
  let audio = null;
  let soundOn = false;
  let flatTone = null;

  const ECG_GREEN = "#9fe3c9", ECG_RED = "#ff8fab";
  function sizeECG() {
    const c = ecg.canvas;
    const r = c.getBoundingClientRect();
    if (!r.width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(r.width * dpr);
    c.height = Math.round(r.height * dpr);
    ecg.w = r.width; ecg.h = r.height; ecg.dpr = dpr;
    ecg.ctx = c.getContext("2d");
    ecg.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ecg.ctx.lineWidth = 2.2;
    ecg.ctx.lineJoin = "round";
    ecg.ctx.lineCap = "round";
    ecg.x = 0; ecg.lastY = null;
    if (reduced()) drawStaticECG();
  }
  function traceStyle(ctx, color) {
    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 8;
  }

  const gauss = (p, mu, sig, amp) => amp * Math.exp(-((p - mu) ** 2) / (2 * sig * sig));
  const beatShape = (p) =>
    gauss(p, 0.16, 0.025, 0.12) + gauss(p, 0.27, 0.008, -0.12) + gauss(p, 0.30, 0.010, 1.0) +
    gauss(p, 0.33, 0.010, -0.28) + gauss(p, 0.56, 0.045, 0.26);

  // Advance the model by dt seconds, return value in [-0.4, 1]
  function sample(dt) {
    ecg.modeTime += dt;
    if (ecg.mode === "flat") return (Math.random() - 0.5) * 0.012;
    let period, amp;
    if (ecg.mode === "dying") {
      const t = ecg.modeTime;
      amp = Math.max(0, 1 - t / 4.2);
      period = 0.8 + t * 0.22;
      if (amp <= 0) setMode("flat");
    } else {
      period = 0.83; amp = 1;
    }
    const prev = ecg.phase;
    ecg.phase = (ecg.phase + dt / period) % 1;
    if (ecg.mode === "normal" && prev < 0.3 && ecg.phase >= 0.3) beep();
    return beatShape(ecg.phase) * amp;
  }

  const yFor = (v) => ecg.h * 0.62 - v * ecg.h * 0.5;

  function frame(ts) {
    ecg.raf = requestAnimationFrame(frame);
    if (!ecg.ctx) return;
    const dt = Math.min(0.05, ecg.lastTs ? (ts - ecg.lastTs) / 1000 : 0.016);
    ecg.lastTs = ts;
    const ctx = ecg.ctx;
    const subs = Math.max(1, Math.ceil(dt / 0.002)); // 2 ms samples so sharp R-waves are never skipped
    const dx = (ecg.speed * dt) / subs;
    const startX = ecg.x;
    // erase a gap ahead of the sweep
    ctx.save(); ctx.shadowBlur = 0;
    ctx.clearRect(startX + 1, 0, ecg.speed * dt + 18, ecg.h);
    ctx.restore();
    traceStyle(ctx, ecg.mode === "flat" ? ECG_RED : ECG_GREEN);
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < subs; i++) {
      const v = sample(dt / subs);
      const nx = ecg.x + dx;
      const ny = yFor(v);
      if (!started) { ctx.moveTo(ecg.x, ecg.lastY == null ? ny : ecg.lastY); started = true; }
      ctx.lineTo(nx, ny);
      ecg.x = nx; ecg.lastY = ny;
      if (ecg.x >= ecg.w) {
        ctx.stroke();
        ecg.x = 0; ecg.lastY = null;
        ctx.save(); ctx.shadowBlur = 0; ctx.clearRect(0, 0, 20, ecg.h); ctx.restore();
        ctx.beginPath(); started = false;
      }
    }
    ctx.stroke();
    updateReadout();
  }

  function drawStaticECG() {
    const ctx = ecg.ctx;
    if (!ctx) return;
    ctx.clearRect(0, 0, ecg.w, ecg.h);
    const saveMode = ecg.mode, saveT = ecg.modeTime, savePh = ecg.phase;
    traceStyle(ctx, saveMode === "normal" ? ECG_GREEN : ECG_RED);
    const step = 0.5, dt = step / ecg.speed;
    if (saveMode !== "normal") { ecg.mode = "dying"; ecg.modeTime = 0; ecg.phase = 0; }
    ctx.beginPath();
    for (let x = 0; x <= ecg.w; x += step) {
      const y = yFor(ecg.mode === "flat" ? 0 : sampleStatic(dt));
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ecg.mode = saveMode; ecg.modeTime = saveT; ecg.phase = savePh;
    updateReadout();
  }
  function sampleStatic(dt) {
    // Like sample() but without side effects (no mode switching, no beeps)
    ecg.modeTime += dt;
    if (ecg.mode === "dying") {
      const t = ecg.modeTime;
      const amp = Math.max(0, 1 - t / 3);
      ecg.phase = (ecg.phase + dt / (0.8 + t * 0.22)) % 1;
      if (amp <= 0) { ecg.mode = "flat"; return 0; }
      return beatShape(ecg.phase) * amp;
    }
    ecg.phase = (ecg.phase + dt / 0.83) % 1;
    return beatShape(ecg.phase);
  }

  function updateReadout() {
    const hrBox = $(".readout-hr");
    let hr;
    if (ecg.mode === "flat") hr = "0";
    else if (ecg.mode === "dying") hr = String(Math.max(0, Math.round(72 - ecg.modeTime * 16)));
    else hr = String(70 + Math.round(Math.sin(performance.now() / 900) * 2));
    const el = $("#hr");
    if (el.textContent !== hr) el.textContent = hr;
    hrBox.classList.toggle("flat", ecg.mode === "flat");
  }

  function setMode(mode) {
    ecg.mode = mode;
    ecg.modeTime = 0;
    const m = $(".mascot-vitals");
    if (m) m.dataset.mood = mode === "flat" ? "dead" : mode === "normal" ? "happy" : "worried";
    const alarm = $("#mon-alarm");
    if (mode === "flat") {
      alarm.textContent = "● ASYSTOLE";
      alarm.className = "alarm on";
      $("#vitals-msg").textContent = "No pulse detected. Friendship has flatlined.";
      startFlatTone();
    } else if (mode === "normal") {
      alarm.textContent = "● SINUS RHYTHM";
      alarm.className = "alarm ok";
      stopFlatTone();
    }
    if (reduced()) drawStaticECG();
  }

  // ---- Sound (off by default) ----
  function getAudio() {
    if (!audio) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audio = new AC();
    }
    if (audio.state === "suspended") audio.resume();
    return audio;
  }
  function startFlatTone() {
    if (!soundOn || flatTone || state.screen !== "vitals" || ecg.mode !== "flat") return;
    const ac = getAudio(); if (!ac) return;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = "sine"; o.frequency.value = 1000;
    g.gain.value = 0.0001;
    g.gain.exponentialRampToValueAtTime(0.06, ac.currentTime + 0.05);
    o.connect(g).connect(ac.destination); o.start();
    flatTone = { o, g };
  }
  function stopFlatTone() {
    if (!flatTone || !audio) return;
    const { o, g } = flatTone;
    g.gain.setTargetAtTime(0.0001, audio.currentTime, 0.03);
    o.stop(audio.currentTime + 0.15);
    flatTone = null;
  }
  function beep() {
    if (!soundOn || state.screen !== "vitals") return;
    const ac = getAudio(); if (!ac) return;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = "sine"; o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.08, ac.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.11);
    o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.12);
  }
  $("#sound-toggle").addEventListener("click", (e) => {
    soundOn = !soundOn;
    const b = e.currentTarget;
    b.setAttribute("aria-pressed", String(soundOn));
    $(".sound-icon", b).textContent = soundOn ? "🔊" : "🔇";
    $(".sound-text", b).textContent = soundOn ? "Sound on" : "Sound off";
    if (soundOn) { getAudio(); startFlatTone(); } else stopFlatTone();
  });

  enterHooks.vitals = () => {
    $("#lastseen-days").textContent = days == null ? "∞" : String(days);
    sizeECG();
    if (!ecg.started) { ecg.started = true; setMode("dying"); }
    else if (ecg.mode === "flat") startFlatTone();
    if (reduced()) drawStaticECG();
    else { cancelAnimationFrame(ecg.raf); ecg.lastTs = 0; ecg.raf = requestAnimationFrame(frame); }
  };
  leaveHooks.vitals = () => { cancelAnimationFrame(ecg.raf); stopFlatTone(); };

  $("#resus-btn").addEventListener("click", (e) => {
    const b = e.currentTarget;
    if (ecg.mode === "normal") return;
    b.disabled = true;
    b.textContent = "Charging 200J… CLEAR!";
    setTimeout(() => {
      $("#monitor").classList.add("shock");
      setTimeout(() => $("#monitor").classList.remove("shock"), 400);
      ecg.phase = 0.25; // next sample lands on the R-wave
      setMode("normal");
      const st = $("#vitals-status");
      st.textContent = "STABLE";
      st.className = "status status-stable";
      const msg = $("#vitals-msg");
      msg.textContent = "Patient stable. Treatment required.";
      msg.classList.add("ok");
      b.hidden = true;
      const next = $("#to-rx");
      next.hidden = false;
      next.focus({ preventScroll: true });
    }, reduced() ? 150 : 700);
  });

  window.addEventListener("resize", () => {
    if (state.screen === "vitals") sizeECG();
    if (state.screen === "rx") sizeSig();
    if (state.screen === "discharge") keepDutyOnScreen();
  });

  /* =====================================================================
     3. PRESCRIPTION — signature
     ===================================================================== */
  const sig = { canvas: $("#sig"), ctx: null, w: 0, drawing: false, last: null, length: 0 };

  const inkColor = () => getComputedStyle(document.documentElement).getPropertyValue("--sig-ink").trim() || "#3b5bdb";
  function sizeSig() {
    const c = sig.canvas;
    const r = c.getBoundingClientRect();
    if (!r.width || Math.round(r.width) === sig.w) return;
    // Keep any existing ink when the width changes
    let snapshot = null;
    if (sig.length && c.width) { snapshot = document.createElement("canvas"); snapshot.width = c.width; snapshot.height = c.height; snapshot.getContext("2d").drawImage(c, 0, 0); }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    sig.w = Math.round(r.width);
    c.width = Math.round(r.width * dpr);
    c.height = Math.round(r.height * dpr);
    sig.ctx = c.getContext("2d");
    if (snapshot) sig.ctx.drawImage(snapshot, 0, 0);
    sig.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sig.ctx.strokeStyle = sig.ctx.fillStyle = inkColor();
    sig.ctx.lineWidth = 2.6;
    sig.ctx.lineCap = "round";
    sig.ctx.lineJoin = "round";
  }
  const sigPoint = (e) => {
    const r = sig.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  // Smooth ink: quadratic curves through the midpoints of successive points
  function inkLine(a, b) {
    const ctx = sig.ctx;
    if (a === b) { ctx.beginPath(); ctx.arc(a.x, a.y, 1.3, 0, Math.PI * 2); ctx.fill(); sig.mid = a; return; }
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    ctx.beginPath();
    ctx.moveTo((sig.mid || a).x, (sig.mid || a).y);
    ctx.quadraticCurveTo(a.x, a.y, mid.x, mid.y);
    ctx.stroke();
    sig.mid = mid;
  }
  sig.canvas.addEventListener("pointerdown", (e) => {
    if (!sig.ctx) sizeSig();
    e.preventDefault();
    sig.canvas.setPointerCapture && sig.canvas.setPointerCapture(e.pointerId);
    sig.drawing = true;
    sig.mid = null;
    sig.last = sigPoint(e);
    inkLine(sig.last, sig.last);
    $("#sig-hint").hidden = true;
  });
  sig.canvas.addEventListener("pointermove", (e) => {
    if (!sig.drawing) return;
    const p = sigPoint(e);
    const d = Math.hypot(p.x - sig.last.x, p.y - sig.last.y);
    if (d < 1.5) return;
    inkLine(sig.last, p);
    sig.length += d;
    sig.last = p;
    if (!state.signed && sig.length > 60) setSigned(true);
  });
  const endStroke = () => {
    if (!sig.drawing) return;
    sig.drawing = false;
    // finish the smoothed curve all the way to the last point
    if (sig.mid && sig.last && sig.ctx) {
      sig.ctx.beginPath(); sig.ctx.moveTo(sig.mid.x, sig.mid.y); sig.ctx.lineTo(sig.last.x, sig.last.y); sig.ctx.stroke();
    }
    if (!state.signed && sig.length > 0 && sig.length <= 60) {
      $("#sig-status").textContent = "Bit more… that's not a signature, that's a dot.";
    }
  };
  sig.canvas.addEventListener("pointerup", endStroke);
  sig.canvas.addEventListener("pointercancel", endStroke);
  sig.canvas.addEventListener("pointerleave", endStroke);

  function setSigned(on) {
    state.signed = on;
    $("#to-discharge").disabled = !on;
    $(".sig-box").classList.toggle("signed", on);
    const s = $("#sig-status");
    s.textContent = on ? "Signed ✓ Consent received" : "Unsigned";
    s.classList.toggle("ok", on);
    $("#rx-hint").textContent = on ? "Signature verified. Pharmacy satisfied." : "Signature required. The pharmacy is very strict.";
  }
  $("#sig-clear").addEventListener("click", () => {
    if (sig.ctx) sig.ctx.clearRect(0, 0, sig.w || sig.canvas.width, sig.canvas.height);
    sig.length = 0;
    $("#sig-hint").hidden = false;
    setSigned(false);
  });
  // Accessible fallback: a typed "signature"
  $("#sig-alt").addEventListener("click", () => {
    if (!sig.ctx) sizeSig();
    sig.ctx.clearRect(0, 0, sig.canvas.width, sig.canvas.height);
    sig.ctx.save();
    sig.ctx.font = "40px 'Patrick Hand', 'Comic Sans MS', cursive";
    sig.ctx.fillStyle = inkColor();
    sig.ctx.fillText(CONFIG.patientName, 40, sig.canvas.getBoundingClientRect().height - 38, sig.w - 60);
    sig.ctx.restore();
    sig.length = 999;
    $("#sig-hint").hidden = true;
    setSigned(true);
  });

  enterHooks.rx = () => {
    $("#rx-name").textContent = CONFIG.patientName;
    $("#rx-date").textContent = today().toLocaleDateString("en-GB");
    sizeSig();
  };

  /* =====================================================================
     4. DISCHARGE — calendar, chips, dodge button, auto-book
     ===================================================================== */
  const cal = { view: null, fakeCache: new Map() };
  const minMonth = () => new Date(today().getFullYear(), today().getMonth(), 1);
  const lastBookable = () => {
    if (!CONFIG.lastBookableDate) return null;
    const [y, m, d] = CONFIG.lastBookableDate.split("-").map(Number);
    const end = new Date(y, m - 1, d);
    return end >= today() ? end : null; // limit already passed: ignore it rather than lock her out
  };
  const maxMonth = () => {
    const end = lastBookable();
    if (end) return new Date(end.getFullYear(), end.getMonth(), 1);
    return new Date(today().getFullYear(), today().getMonth() + CONFIG.monthsAhead, 1);
  };

  // Deterministic "busy" dates per month, so they don't jump around on re-render.
  function fakeDates(year, month) {
    const key = `${year}-${month}`;
    if (cal.fakeCache.has(key)) return cal.fakeCache.get(key);
    let seed = (year * 12 + month) * 2654435761 % 4294967296;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    const t = today();
    const sat = ymd(nextSaturday());
    const last = new Date(year, month + 1, 0).getDate();
    const candidates = [];
    for (let d = 1; d <= last; d++) {
      const date = new Date(year, month, d);
      if (date > t && ymd(date) !== sat) candidates.push(ymd(date));
    }
    const out = new Map();
    const n = Math.min(CONFIG.fakeBusyPerMonth, Math.floor(candidates.length / 4));
    while (out.size < n) {
      const pick = candidates[Math.floor(rnd() * candidates.length)];
      if (!out.has(pick)) out.set(pick, CONFIG.fakeBusy[out.size % CONFIG.fakeBusy.length]);
    }
    cal.fakeCache.set(key, out);
    return out;
  }

  function renderCal() {
    const v = cal.view;
    const y = v.getFullYear(), m = v.getMonth();
    $("#cal-title").textContent = v.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
    $("#cal-prev").disabled = v <= minMonth();
    $("#cal-next").disabled = v >= maxMonth();
    const fakes = fakeDates(y, m);
    const t = today();
    const sel = state.date ? ymd(state.date) : null;
    const lead = new Date(y, m, 1).getDay();
    const last = new Date(y, m + 1, 0).getDate();
    let html = "";
    for (let i = 0; i < lead; i++) html += `<span class="day blank" aria-hidden="true"></span>`;
    for (let d = 1; d <= last; d++) {
      const date = new Date(y, m, d);
      const key = ymd(date);
      const end = lastBookable();
      const past = date < t || (end && date > end);
      const fake = !past && fakes.get(key);
      const cls = ["day"];
      if (+date === +t) cls.push("is-today");
      if (fake) cls.push("is-fake");
      if (key === sel) cls.push("is-selected");
      const label = `${fmtFull(date)}${fake ? ", marked " + fake.long : ""}${past ? ", unavailable" : ""}`;
      html += `<button type="button" class="${cls.join(" ")}" data-date="${key}" aria-label="${label}" aria-pressed="${key === sel}"${past ? " disabled" : ""}>` +
        `<span>${d}</span>${fake ? `<span class="tag tag-short" aria-hidden="true">${fake.short}</span><span class="tag tag-long" aria-hidden="true">${fake.long}</span>` : ""}</button>`;
    }
    $("#cal-grid").innerHTML = html;
  }

  $("#cal-prev").addEventListener("click", () => {
    if (cal.view <= minMonth()) return;
    cal.view = new Date(cal.view.getFullYear(), cal.view.getMonth() - 1, 1);
    renderCal();
  });
  $("#cal-next").addEventListener("click", () => {
    if (cal.view >= maxMonth()) return;
    cal.view = new Date(cal.view.getFullYear(), cal.view.getMonth() + 1, 1);
    renderCal();
  });
  $("#cal-grid").addEventListener("click", (e) => {
    const b = e.target.closest(".day[data-date]");
    if (!b || b.disabled) return;
    const fake = b.classList.contains("is-fake");
    selectDate(parseYMD(b.dataset.date), { user: true });
    if (fake) toast("Nice try, those are fake. Booked anyway. 😌");
    const again = $(`.day[data-date="${b.dataset.date}"]`);
    if (again) again.focus({ preventScroll: true });
  });

  function selectDate(d, { user = false } = {}) {
    state.date = d;
    if (user) {
      clearAutoBook();
      if (state.autoBooked) {
        state.autoBooked = false;
        $("#autobook-banner").hidden = true;
      }
    }
    if (d.getMonth() !== cal.view.getMonth() || d.getFullYear() !== cal.view.getFullYear()) {
      cal.view = new Date(d.getFullYear(), d.getMonth(), 1);
    }
    renderCal();
    $("#picked-date").textContent = `Selected: ${fmtLong(d)}`;
    hideError();
  }

  // chips
  function chip(name, opt, extraClass = "") {
    const id = `${name}-${opt.id}`;
    return `<label class="chip ${extraClass}" for="${id}"><input type="radio" name="${name}" id="${id}" value="${opt.id}"><span>${opt.emoji ? `<i aria-hidden="true">${opt.emoji}</i>` : ""}${opt.label}</span></label>`;
  }
  $("#time-chips").innerHTML = CONFIG.times.map((t) => chip("time", t)).join("");
  $("#plan-chips").innerHTML = CONFIG.plans.map((p) => chip("plan", p)).join("");
  $("#booking").addEventListener("change", (e) => {
    if (e.target.name === "time" || e.target.name === "plan") hideError();
  });

  const allTimes = () => CONFIG.times.concat(state.extraTime ? [state.extraTime] : []);
  const selected = (name) => {
    const r = $(`input[name="${name}"]:checked`);
    if (!r) return null;
    return (name === "time" ? allTimes() : CONFIG.plans).find((o) => o.id === r.value) || null;
  };

  // ---- auto-book after N seconds of indecision ----
  let autoTimer = null;
  function clearAutoBook() { clearTimeout(autoTimer); autoTimer = null; }
  function armAutoBook() {
    clearAutoBook();
    if (state.date || state.autoBooked) return;
    autoTimer = setTimeout(applyDefaultSlot, autoBookMs);
  }
  function applyDefaultSlot() {
    if (state.date || state.screen !== "discharge") return;
    const ds = CONFIG.defaultSlot;
    const sat = nextSaturday();
    state.autoBooked = true;
    selectDate(sat);
    if (!selected("time")) {
      if (!state.extraTime) {
        state.extraTime = { id: "auto", label: ds.label, time: ds.time };
        $("#time-chips").insertAdjacentHTML("beforeend", chip("time", state.extraTime, "auto"));
      }
      $("#time-auto").checked = true;
    }
    if (!selected("plan")) {
      const p = $(`#plan-${ds.plan}`);
      if (p) p.checked = true;
    }
    const t = selected("time");
    const banner = $("#autobook-banner");
    banner.innerHTML = `<span aria-hidden="true">⏰</span><div><strong>No reply detected.</strong>Default slot auto-booked: next Saturday (${sat.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}) ${t ? t.label : ds.label}. (Pick a date to change it.)</div>`;
    banner.hidden = false;
  }

  enterHooks.discharge = () => {
    if (!cal.view) cal.view = minMonth();
    renderCal();
    armAutoBook();
  };
  leaveHooks.discharge = () => { clearAutoBook(); resetDuty(); };

  // ---- validation + submit ----
  function hideError() { const e = $("#form-error"); if (!e.hidden) e.hidden = true; }
  function showError(items) {
    const e = $("#form-error");
    e.innerHTML = `Discharge denied. Missing paperwork:<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>`;
    e.hidden = false;
    e.classList.remove("shake");
    void e.offsetWidth;
    e.classList.add("shake");
    e.focus({ preventScroll: true });
    e.scrollIntoView({ block: "center", behavior: reduced() ? "auto" : "smooth" });
  }

  $("#booking").addEventListener("submit", async (e) => {
    e.preventDefault();
    const time = selected("time");
    const plan = selected("plan");
    const missing = [];
    if (!state.date) missing.push("No date. “Sometime” is not a date.");
    if (!time) missing.push("No time. “Whenever I'm free” is a diagnosis, not a time.");
    if (!plan) missing.push("No treatment plan. Even surgery has a plan.");
    if (missing.length) { showError(missing); return; }

    clearAutoBook();
    const booking = {
      name: CONFIG.patientName,
      date: state.date,
      time,
      plan,
      note: $("#note").value.trim(),
      autoBooked: state.autoBooked,
    };
    state.booking = booking;
    const btn = $("#submit-btn");
    btn.disabled = true;
    btn.textContent = "Processing discharge…";

    const honeypot = $("#hp-field").value.trim() !== "";
    const send = honeypot ? Promise.resolve("skipped") : sendTelegram(booking);
    // Never let a slow network hold the prank hostage: move on after 2.5s max.
    const outcome = await Promise.race([send, new Promise((r) => setTimeout(() => r("pending"), 2500))]);
    state.sent = outcome;
    showDone(booking, outcome);
    if (outcome === "pending") send.then((o) => { state.sent = o; setSendStatus(o); });
  });

  /* ---------- Telegram ---------- */
  function telegramText(b) {
    return [
      `🩺 FROM ${String(b.name).toUpperCase()}: she booked the meet!`,
      `(Doctor discharge site · Patient: ${b.name})`,
      `Date: ${fmtFull(b.date)}`,
      `Time: ${b.time.label}`,
      `Plan: ${b.plan.label}`,
      `Note: ${b.note || "(no excuse given)"}`,
      b.autoBooked ? "(She kept the auto-booked default slot 😄)" : "",
    ].filter(Boolean).join("\n");
  }
  async function sendTelegram(b) {
    if (isPlaceholder(CONFIG.telegramBotToken) || isPlaceholder(CONFIG.telegramChatId)) return "not-configured";
    const ctrl = "AbortController" in window ? new AbortController() : null;
    const timer = ctrl && setTimeout(() => ctrl.abort(), 8000);
    try {
      // Form-encoded body = "simple" CORS request, no preflight needed.
      const body = new URLSearchParams({ chat_id: CONFIG.telegramChatId, text: telegramText(b) });
      const res = await fetch(`https://api.telegram.org/bot${CONFIG.telegramBotToken}/sendMessage`, {
        method: "POST", body, signal: ctrl ? ctrl.signal : undefined,
      });
      const json = await res.json().catch(() => ({}));
      return res.ok && json.ok ? "ok" : "failed";
    } catch (_) {
      return "failed";
    } finally {
      timer && clearTimeout(timer);
    }
  }

  /* ---------- dodging "I'm on duty" button ---------- */
  const duty = $("#duty-btn");
  function viewport() {
    const vv = window.visualViewport;
    return vv ? { w: vv.width, h: vv.height, x: vv.offsetLeft, y: vv.offsetTop } : { w: window.innerWidth, h: window.innerHeight, x: 0, y: 0 };
  }
  const overlaps = (a, b, pad = 14) =>
    !(a.right + pad < b.left || a.left - pad > b.right || a.bottom + pad < b.top || a.top - pad > b.bottom);

  function placeDuty(randomise = true) {
    const vp = viewport();
    const r = duty.getBoundingClientRect();
    const margin = 12;
    const maxX = Math.max(margin, vp.w - r.width - margin);
    const maxY = Math.max(margin, vp.h - r.height - margin);
    const primary = $("#submit-btn").getBoundingClientRect();
    let x = parseFloat(duty.style.left) || r.left, y = parseFloat(duty.style.top) || r.top;
    for (let i = 0; i < 40; i++) {
      const cx = randomise ? margin + Math.random() * (maxX - margin) : Math.min(Math.max(x, margin), maxX);
      const cy = randomise ? margin + Math.random() * (maxY - margin) : Math.min(Math.max(y, margin), maxY);
      const cand = { left: cx, top: cy, right: cx + r.width, bottom: cy + r.height };
      const farEnough = !randomise || Math.hypot(cx - r.left, cy - r.top) > 60;
      if (!overlaps(cand, primary) && farEnough) { x = cx; y = cy; break; }
      if (!randomise) { // clamped spot overlaps: fall back to random
        randomise = true;
      }
    }
    duty.style.left = `${Math.round(x)}px`;
    duty.style.top = `${Math.round(y)}px`;
  }

  function dodge(e) {
    if (state.dodges >= CONFIG.dodgeLimit) return;
    if (e && e.type === "touchstart") e.preventDefault();
    if (!duty.classList.contains("dodging")) {
      const r = duty.getBoundingClientRect();
      const slot = $("#duty-slot");
      slot.style.minHeight = `${r.height}px`;
      slot.style.minWidth = `${r.width}px`;
      duty.style.left = `${r.left}px`;
      duty.style.top = `${r.top}px`;
      // Move to <body> so no transformed ancestor can trap position: fixed
      document.body.appendChild(duty);
      duty.classList.add("dodging");
      void duty.offsetWidth;
    }
    state.dodges++;
    if (state.dodges >= CONFIG.dodgeLimit) {
      duty.textContent = "Okay, you win";
      duty.classList.add("won");
    } else {
      duty.textContent = CONFIG.dodgeTaunts[(state.dodges - 1) % CONFIG.dodgeTaunts.length];
    }
    placeDuty(true);
  }
  function keepDutyOnScreen() { if (duty.classList.contains("dodging")) placeDuty(false); }
  function resetDuty() {
    duty.classList.remove("dodging", "won");
    duty.style.left = duty.style.top = "";
    $("#duty-slot").appendChild(duty);
  }

  duty.addEventListener("mouseenter", dodge);
  duty.addEventListener("touchstart", dodge, { passive: false });
  duty.addEventListener("click", () => {
    toast("Excuse rejected. Medically unjustified.", true);
    if (state.dodges < CONFIG.dodgeLimit) dodge();
  });
  window.addEventListener("scroll", () => { if (state.screen === "discharge") keepDutyOnScreen(); }, { passive: true });

  /* =====================================================================
     5. DISCHARGED
     ===================================================================== */
  function setSendStatus(o) {
    const s = $("#send-status");
    s.classList.toggle("ok", o === "ok");
    s.textContent = {
      ok: `📟 ${CONFIG.friendName} has been paged. No take-backs.`,
      pending: "📟 Paging Dr. " + CONFIG.friendName + "…",
      failed: `📟 Pager is down. Screenshot this and send it to ${CONFIG.friendName}.`,
      "not-configured": `Screenshot this and send it to ${CONFIG.friendName} to make it official.`,
      skipped: "",
    }[o] || "";
  }

  function showDone(b, outcome) {
    const when = `${fmtLong(b.date)}, ${b.time.label}`;
    $("#summary").textContent = `${when}, ${b.plan.label}. Report to ${CONFIG.friendName}. No take-backs.`;
    const tl = b.time.label;
    const timePhrase = /^\d/.test(tl) ? `at ${tl}` : `in the ${tl.toLowerCase()}`;
    const seeYou = $("#see-you");
    seeYou.textContent = "";
    seeYou.append("Okay, let's see you on ");
    const hl = document.createElement("span");
    hl.className = "hl";
    hl.textContent = `${fmtLong(b.date)} ${timePhrase}`;
    seeYou.append(hl, " 👋");
    const rows = [
      ["Patient", b.name],
      ["Date", fmtLong(b.date)],
      ["Time", b.time.label],
      ["Plan", `${b.plan.emoji} ${b.plan.label}`],
    ];
    if (b.note) rows.push(["Doctor's excuse", b.note]);
    $("#summary-grid").innerHTML = rows
      .map(([k], i) => `<div class="${i === 4 ? "wide" : ""}"><dt>${k}</dt><dd></dd></div>`).join("");
    $$("#summary-grid dd").forEach((dd, i) => (dd.textContent = rows[i][1])); // textContent = no HTML injection from the note
    setSendStatus(outcome);
    $("#gcal-link").href = googleCalURL(b);
    go("done");
    const stamp = $("#stamp");
    stamp.classList.remove("slam");
    void stamp.offsetWidth;
    stamp.classList.add("slam");
    $("#done-card").classList.add("thud");
    if (!reduced()) confetti();
  }

  /* ---------- calendar export ---------- */
  function wallParts(b) {
    const [hh, mm] = b.time.time.split(":").map(Number);
    const y = b.date.getFullYear(), mo = b.date.getMonth(), d = b.date.getDate();
    const fmt = (t) => {
      const x = new Date(t);
      return `${x.getUTCFullYear()}${pad(x.getUTCMonth() + 1)}${pad(x.getUTCDate())}T${pad(x.getUTCHours())}${pad(x.getUTCMinutes())}00`;
    };
    // Use UTC maths on the wall-clock time so the device's own timezone can't shift it.
    return { start: fmt(Date.UTC(y, mo, d, hh, mm)), end: fmt(Date.UTC(y, mo, d, hh + CONFIG.meetingHours, mm)) };
  }
  const icsEscape = (s) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  function foldLine(line) {
    // RFC 5545: lines max 75 octets, continuation lines start with a space
    const enc = new TextEncoder();
    const out = [];
    let cur = "", bytes = 0;
    for (const ch of line) {
      const n = enc.encode(ch).length;
      if (bytes + n > (out.length ? 74 : 75)) { out.push(cur); cur = ""; bytes = 0; }
      cur += ch; bytes += n;
    }
    out.push(cur);
    return out.join("\r\n ");
  }
  const eventTitle = () => `Discharge follow-up with ${CONFIG.friendName}`;
  const eventDetails = (b) => `Plan: ${b.plan.label}\nPatient: ${b.name}${b.note ? `\nDoctor's excuse: ${b.note}` : ""}\nNo take-backs. Hospital policy: no ghosting.`;

  function buildICS(b) {
    const { start, end } = wallParts(b);
    const now = new Date();
    const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//City General Hospital//Discharge Desk//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "BEGIN:VTIMEZONE",
      `TZID:${CONFIG.timezone}`,
      "BEGIN:STANDARD",
      "DTSTART:19700101T000000",
      "TZOFFSETFROM:+0530",
      "TZOFFSETTO:+0530",
      "TZNAME:IST",
      "END:STANDARD",
      "END:VTIMEZONE",
      "BEGIN:VEVENT",
      `UID:discharge-${start}-${Math.random().toString(36).slice(2, 10)}@city-general-hospital`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=${CONFIG.timezone}:${start}`,
      `DTEND;TZID=${CONFIG.timezone}:${end}`,
      `SUMMARY:${icsEscape(eventTitle())}`,
      `DESCRIPTION:${icsEscape(eventDetails(b))}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "DESCRIPTION:Discharge follow-up in 1 hour. Do not ghost.",
      "TRIGGER:-PT1H",
      "END:VALARM",
      "END:VEVENT",
      "END:VCALENDAR",
    ];
    return lines.map(foldLine).join("\r\n") + "\r\n";
  }
  function googleCalURL(b) {
    const { start, end } = wallParts(b);
    const q = new URLSearchParams({ action: "TEMPLATE", text: eventTitle(), dates: `${start}/${end}`, ctz: CONFIG.timezone, details: eventDetails(b) });
    return `https://calendar.google.com/calendar/render?${q}`;
  }
  $("#ics-btn").addEventListener("click", () => {
    if (!state.booking) return;
    const blob = new Blob([buildICS(state.booking)], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "discharge-follow-up.ics";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast("Appointment saved. The calendar is now your doctor.");
  });

  /* ---------- confetti (no library) ---------- */
  function pillPath(ctx, x, y, w, h) {
    const r = h / 2;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(x + r, y + h);
    ctx.arc(x + r, y + r, r, Math.PI / 2, -Math.PI / 2);
    ctx.closePath();
  }
  function drawBit(ctx, p) {
    const w = p.w, h = p.h;
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = "#2b2d42";
    if (p.k === "cap") {
      ctx.save(); pillPath(ctx, -w / 2, -h / 2, w, h); ctx.clip();
      ctx.fillStyle = p.c; ctx.fillRect(-w / 2, -h / 2, w / 2, h);
      ctx.fillStyle = "#fff"; ctx.fillRect(0, -h / 2, w / 2, h);
      ctx.restore();
      pillPath(ctx, -w / 2, -h / 2, w, h); ctx.stroke();
    } else if (p.k === "aid") {
      pillPath(ctx, -w * 0.6, -h / 2, w * 1.2, h);
      ctx.fillStyle = "#ffd7b5"; ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#ffe9d6"; ctx.fillRect(-w * 0.15, -h / 2 + 1.5, w * 0.3, h - 3);
    } else if (p.k === "tab") {
      ctx.beginPath(); ctx.arc(0, 0, h * 0.75, 0, Math.PI * 2);
      ctx.fillStyle = p.c; ctx.fill(); ctx.stroke();
    } else {
      const a = h * 0.45, b = h * 1.3;
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.rect(-a, -b, a * 2, b * 2); ctx.rect(-b, -a, b * 2, a * 2);
      ctx.fill("nonzero");
      ctx.strokeRect(-a, -b, a * 2, b * 2);
    }
  }

  function confetti() {
    const c = $("#confetti");
    const ctx = c.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth, H = window.innerHeight;
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const colors = ["#ff8fab", "#ff5c86", "#9fe3c9", "#ffe28a", "#b9dcff", "#d9ccff", "#ffd7b5"];
    const kinds = ["cap", "cap", "cap", "tab", "plus", "aid"];
    const count = 90 + CONFIG.tone * 25;
    const parts = Array.from({ length: count }, (_, i) => {
      const left = i % 2 === 0; // two cannons from the bottom corners
      return {
        x: left ? -10 : W + 10,
        y: H * 0.78,
        vx: (left ? 1 : -1) * (4 + Math.random() * 7),
        vy: -(9 + Math.random() * 9),
        w: 16 + Math.random() * 10,
        h: 7 + Math.random() * 3,
        k: kinds[(Math.random() * kinds.length) | 0],
        r: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.35,
        tilt: Math.random() * Math.PI,
        c: colors[(Math.random() * colors.length) | 0],
      };
    });
    const t0 = performance.now();
    let last = t0;
    (function tick(now) {
      const t = now - t0;
      const k = Math.min(2, (now - last) / 16.67); last = now;
      ctx.clearRect(0, 0, W, H);
      const fade = t > 3000 ? Math.max(0, 1 - (t - 3000) / 900) : 1;
      for (const p of parts) {
        p.vy += 0.32 * k; p.vx *= Math.pow(0.985, k); p.vy *= Math.pow(0.99, k);
        p.x += p.vx * k; p.y += p.vy * k; p.r += p.vr * k; p.tilt += 0.12 * k;
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.scale(1, Math.cos(p.tilt)); // flutter
        drawBit(ctx, p);
        ctx.restore();
      }
      if (t < 3900) requestAnimationFrame(tick); else ctx.clearRect(0, 0, W, H);
    })(t0);
  }

  // Start: mark step 1 as current
  $$(".steps li")[0].classList.add("is-current");
  $$(".steps li")[0].setAttribute("aria-current", "step");

  // Small hook for automated tests (harmless in production)
  window.__discharge = { CONFIG, state, go, buildICS, googleCalURL, telegramText, nextSaturday, applyDefaultSlot };
})();
