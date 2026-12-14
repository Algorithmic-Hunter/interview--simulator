import "./style.css";
import { hasWebGPU, modelChoices, loadLLM, ask } from "./ai.js";
import { loadTTS, ttsReady, synth, loadSTT, sttReady, startRec, stopRec, transcribe } from "./voice.js";
import { createAvatar, playClip } from "./avatar.js";
import { system, stepFor, chatFrom, mkTurn, evalPrompt, parseJSON } from "./interview.js";
import { renderReport, downloadJSON, downloadMarkdown } from "./report.js";

const $ = (id) => document.getElementById(id);
const S = { cfg: null, turns: [], asked: 0, head: null, busy: false, rec: false, recSec: 0, t0: 0, tm: null, report: null, cancelFn: null, cancelled: false };
const pad = (n) => (n < 10 ? "0" : "") + n;
const et = () => { const e = Math.floor((Date.now() - S.t0) / 1000); return pad(Math.floor(e / 60)) + ":" + pad(e % 60); };
const status = (t) => { $("status").textContent = t; };
const err = (id, t) => { $(id).textContent = t || ""; $(id).hidden = !t; };
const lock = (b) => { S.busy = b; ["send", "rec", "hint"].forEach((i) => { $(i).disabled = b; }); };
function show(id) { ["lobby", "room", "report"].forEach((s) => { $(s).hidden = s !== id; }); document.body.classList.toggle("inroom", id === "room"); window.scrollTo(0, 0); }
function bubble(kind, text) { const d = document.createElement("div"); d.className = "msg " + kind; d.dataset.t = et(); d.textContent = text; $("log").appendChild(d); $("log").scrollTo({ top: $("log").scrollHeight }); return d; }
const clean = (t) => t.replace(/^\s*[A-Za-z .]{2,30}:\s*/, "").replace(/[*_#`]/g, "").trim();

/* ---------- Lobby: download and prepare ---------- */
const setBar = (k, p, t) => { $("p_" + k).style.width = Math.round(p * 100) + "%"; $("t_" + k).textContent = t; };
if (!hasWebGPU()) { $("gpuWarn").hidden = false; $("prepare").disabled = true; }
else modelChoices().then((list) => {
  list.forEach((m) => { const o = document.createElement("option"); o.value = m.id; o.textContent = m.label; $("model").appendChild(o); });
  if (!list.length) err("lobbyErr", "No supported AI model was found in this browser build.");
});

$("prepare").onclick = async () => {
  $("prepare").disabled = true; err("lobbyErr", "");
  try {
    await loadLLM($("model").value, (p) => setBar("llm", p, Math.round(p * 100) + "%")); setBar("llm", 1, "Ready");
  } catch (e) { err("lobbyErr", "The AI model couldn’t load. Try the Light model, close other tabs, and check your internet connection."); $("prepare").disabled = false; return; }
  try { await loadTTS((p) => setBar("tts", p, Math.round(p * 100) + "%")); setBar("tts", 1, "Ready"); }
  catch (e) { setBar("tts", 0, "Unavailable"); err("lobbyErr", "The voice model couldn’t load, so your browser’s own voice will be used and the mouth won’t sync."); }
  try { await loadSTT((p) => setBar("stt", p, Math.round(p * 100) + "%")); setBar("stt", 1, "Ready"); }
  catch (e) { setBar("stt", 0, "Unavailable"); err("lobbyErr", "Voice input couldn’t load. You can type your answers instead."); }
  $("start").disabled = false;
};

/* ---------- Speaking ---------- */
function stopSpeech() {
  S.cancelled = true; if (S.cancelFn) S.cancelFn();
  try { S.head && S.head.stopSpeaking && S.head.stopSpeaking(); } catch {}
  if (window.speechSynthesis) speechSynthesis.cancel();
  $("stage").classList.remove("speak");
}
async function say(text, b) {
  S.cancelled = false; $("stage").classList.add("speak");
  const cancelled = new Promise((r) => { S.cancelFn = r; });
  try {
    if (!$("voiceOn").checked) { /* text only */ }
    else if (ttsReady() && S.head) {
      const parts = (text.match(/[^.!?]+[.!?]*/g) || [text]).map((s) => s.trim()).filter(Boolean);
      let acc = "", next = synth(parts[0], S.cfg.voice);
      for (let i = 0; i < parts.length && !S.cancelled; i++) {
        const cur = await next;
        if (S.cancelled) break;
        if (i + 1 < parts.length) next = synth(parts[i + 1], S.cfg.voice);
        await Promise.race([cancelled, playClip(S.head, cur.samples, cur.rate, parts[i], (s) => { acc += s; b.textContent = acc; $("caption").textContent = acc; })]);
        acc += " ";
      }
    } else if (window.speechSynthesis) {
      await Promise.race([cancelled, new Promise((res) => { const u = new SpeechSynthesisUtterance(text); u.onend = res; u.onerror = res; speechSynthesis.speak(u); })]);
    }
  } catch (e) { /* fall through and show the text */ }
  b.textContent = text; $("caption").textContent = ""; $("stage").classList.remove("speak");
}

/* ---------- Interview ---------- */
$("start").onclick = async () => {
  S.cfg = { role: $("role").value.trim() || "Software Engineer", level: $("level").value, mode: $("mode").value, persona: $("persona").value, count: +$("count").value, voice: $("voice").value, name: "Priya Sharma", company: "", resume: $("resume").value.trim().slice(0, 1200), jd: $("jd").value.trim().slice(0, 1200) };
  S.turns = []; S.asked = 0; S.recSec = 0; S.retry = false; S.finishRetry = false; $("log").innerHTML = ""; $("ans").value = "";
  show("room"); $("nameTag").textContent = S.cfg.name + ", Interviewer"; status("Loading the 3D interviewer…");
  S.t0 = Date.now(); clearInterval(S.tm); S.tm = setInterval(() => { $("timer").textContent = et(); }, 1000);
  if (!S.head) {
    try {
      S.head = await createAvatar($("avatar"), (e) => { if (e && e.lengthComputable) $("avMsg").textContent = "Loading the 3D interviewer… " + Math.round((e.loaded / e.total) * 100) + "%"; });
      $("avMsg").hidden = true;
    } catch (e) { $("avMsg").textContent = "The 3D avatar couldn’t load (its first download needs internet). The interview still works by voice and text."; }
  } else $("avMsg").hidden = true;
  try { await S.head.audioCtx.resume(); } catch {}
  nextQuestion();
};

async function nextQuestion() {
  lock(true); err("roomErr", ""); status("The interviewer is thinking…");
  let text;
  try { text = clean(await ask([{ role: "system", content: system(S.cfg, stepFor(S.cfg, S.asked)) }, ...chatFrom(S.turns)], { max: 140 })); }
  catch (e) { err("roomErr", "The AI couldn’t respond. Press Send answer to retry."); S.retry = true; lock(false); return; }
  const b = bubble("ai", "…"); S.turns.push({ who: "ai", text, t: et() }); S.asked++;
  $("progress").textContent = `Question ${Math.min(S.asked, S.cfg.count)} of ${S.cfg.count}`;
  lock(false); status("The interviewer is speaking…");
  await say(text, b);
  status("Your turn. Press Start answering, or type below.");
}

$("rec").onclick = async () => {
  if (S.busy && !S.rec) return;
  if (!sttReady()) { err("roomErr", "Voice input isn’t available. Type your answer instead."); return; }
  err("roomErr", "");
  if (!S.rec) {
    stopSpeech();
    try { await startRec(); S.rec = true; $("rec").classList.add("live"); $("rec").textContent = "Stop"; status("Listening. Pauses are fine. Press Stop when you finish."); }
    catch (e) { err("roomErr", "The microphone is blocked. Allow it in your browser, or type your answer."); }
    return;
  }
  S.rec = false; $("rec").classList.remove("live"); $("rec").textContent = "Start answering"; lock(true); status("Transcribing on your device…");
  try {
    const { samples, seconds } = await stopRec(); S.recSec += seconds;
    const t = await transcribe(samples);
    $("ans").value = ($("ans").value + " " + t).trim();
    const w = (t.match(/\S+/g) || []).length;
    if (seconds > 6 && w / (seconds / 60) > 160) { $("nudge").textContent = `Pace ${Math.round(w / (seconds / 60))} WPM, slow down`; $("nudge").hidden = false; } else $("nudge").hidden = true;
    status("Check the text, then press Send answer. You can record more or edit it.");
  } catch (e) { err("roomErr", "Couldn’t transcribe that. Try again or type your answer."); status("Your turn."); }
  lock(false);
};

$("send").onclick = async () => {
  if (S.busy) return;
  if (S.retry) { S.retry = false; return nextQuestion(); }
  if (S.finishRetry) { S.finishRetry = false; return finish(); }
  if (S.rec) { err("roomErr", "Press Stop first."); return; }
  const t = $("ans").value.trim();
  if (!t) { err("roomErr", "Say or type an answer first."); return; }
  err("roomErr", ""); stopSpeech();
  bubble("you", t); S.turns.push({ ...mkTurn(t, S.recSec), t: et() });
  $("ans").value = ""; S.recSec = 0; $("nudge").hidden = true;
  if (S.asked >= S.cfg.count) return finish();
  nextQuestion();
};

$("hint").onclick = async () => {
  if (S.busy || !S.turns.length || S.turns[S.turns.length - 1].who !== "ai") return;
  lock(true); status("Thinking of a nudge…");
  try {
    const msgs = [{ role: "system", content: system(S.cfg, "The candidate is stuck. Give ONE short sentence that nudges them toward the idea. Do not give the answer and do not ask a new question.") }, ...chatFrom(S.turns), { role: "user", content: "I'm stuck. Can I get a small hint?" }];
    const text = clean(await ask(msgs, { max: 70 }));
    const b = bubble("ai", "…"); S.turns.push({ who: "ai", text, hint: true, t: et() }); lock(false); await say(text, b);
  } catch (e) { err("roomErr", "Couldn’t get a hint just now."); lock(false); }
  status("Your turn.");
};
$("clear").onclick = () => { $("ans").value = ""; S.recSec = 0; };
$("tgl").onclick = () => { const l = $("log"); l.hidden = !l.hidden; $("tgl").textContent = l.hidden ? "Show" : "Hide"; };

async function finish() {
  lock(true); clearInterval(S.tm); status("Preparing your report on your device. This can take a minute…");
  const b = bubble("ai", "…"); await say("Thank you, that was a good conversation. Give me a moment to put together your feedback.", b);
  const you = S.turns.filter((t) => t.who === "you"), w = you.filter((t) => t.wpm);
  const delivery = { avgWpm: w.length ? Math.round(w.reduce((a, t) => a + t.wpm, 0) / w.length) : null, fillerWords: you.reduce((a, t) => a + (t.fillerTotal || 0), 0) };
  let j = null;
  for (let k = 0; k < 2 && !j; k++) { try { j = parseJSON(await ask(evalPrompt(S.cfg, S.turns, delivery), { json: true, max: 1500, temp: 0.3 })); } catch (e) { /* retry */ } }
  if (!j) { err("roomErr", "The report couldn’t be built. Press Send answer to try again."); S.finishRetry = true; lock(false); return; }
  S.report = j; renderReport(j, S.turns); show("report"); lock(false);
}

$("dlMd").onclick = () => downloadMarkdown(S.report, S.turns, S.cfg);
$("dlJson").onclick = () => downloadJSON(S.report, S.turns, S.cfg);
$("print").onclick = () => window.print();
$("again").onclick = () => { stopSpeech(); S.turns = []; S.report = null; $("log").innerHTML = ""; show("lobby"); };
