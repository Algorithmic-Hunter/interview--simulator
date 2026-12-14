// Prompts and metrics. Kept short and plain so small models follow them.
const wc = (t) => (t.trim().match(/\S+/g) || []).length;

export function system(c, step) {
  const style = c.persona === "Supportive Mentor" ? "warm and encouraging" : c.persona === "Strict Tech Lead" ? "direct, time-conscious, and probing about edge cases and trade-offs" : "professional and neutral";
  const kind = c.mode === "Behavioral (HR)"
    ? "Ask behavioral questions and judge them with the STAR method (Situation, Task, Action, Result); ask for missing results or numbers."
    : c.mode === "Technical"
      ? "Ask technical questions about concepts, debugging, design and trade-offs. There is no code editor, so never ask them to write code."
      : "Mix a few behavioral and technical questions. Never ask them to write code.";
  return `You are ${c.name}, an interviewer at ${c.company || "a tech company"}, interviewing a candidate for a ${c.role} role (${c.level}). Your style is ${style}. ${kind}
You are speaking aloud in a live conversation: use short, natural sentences. No lists, no markdown, no emojis. Never answer for the candidate. Ask exactly one question at a time.${c.resume ? `\nCandidate resume (ask about real projects):\n${c.resume}` : ""}${c.jd ? `\nJob description (probe gaps against the resume):\n${c.jd}` : ""}
${step}`;
}

export function stepFor(c, asked) {
  if (asked === 0) return `Greet the candidate, introduce yourself in one sentence, then ask them to walk you through their background and why this role. Under 55 words.`;
  const n = asked + 1;
  if (n === c.count) return `React to their last answer in one short sentence. Then ask the final question, a realistic on-the-job scenario for this role ("Imagine that..."). Under 55 words.`;
  return `React to their last answer in one short sentence. Then ask question ${n} of ${c.count}. If their answer was vague, ask a specific follow-up; otherwise move to a new topic. Under 55 words.`;
}

export function chatFrom(turns) {
  const m = [{ role: "user", content: "Hello, I'm ready to begin." }];
  turns.forEach((t) => { if (!t.hint) m.push({ role: t.who === "ai" ? "assistant" : "user", content: t.text }); });
  return m;
}

export function mkTurn(text, seconds) {
  const counts = {}; let total = 0; const re = /\b(um+|uh+|er|like|basically|actually|you know|kind of|sort of|i mean)\b/gi; let m;
  while ((m = re.exec(text))) { const k = m[1].toLowerCase(); counts[k] = (counts[k] || 0) + 1; total++; }
  const n = wc(text);
  return { who: "you", text, wpm: seconds > 6 ? Math.round(n / (seconds / 60)) : null, fillers: counts, fillerTotal: total };
}

export function evalPrompt(c, turns, delivery) {
  const tr = turns.filter((t) => !t.hint).map((t) => (t.who === "ai" ? "Interviewer: " : "Candidate: ") + t.text).join("\n");
  return [
    { role: "system", content: "You are a strict, fair hiring manager. Reply with JSON only." },
    { role: "user", content: `Role: ${c.role} (${c.level}). Type: ${c.mode}.\nTranscript:\n${tr}\n\nDelivery data: ${JSON.stringify(delivery)}\n\nEvaluate the candidate. Return JSON exactly like: {"overall":0-100,"axes":{"technical":0-100,"communication":0-100,"star":0-100,"problem":0-100,"confidence":0-100},"summary":"2 sentences","strengths":["..."],"improvements":["..."],"questions":[{"question":"...","score":0-10,"feedback":"1-2 sentences","better":"a strong model answer in 3-4 sentences","missed":["concept"]}]}. Include one entry in "questions" for each interviewer question, in order.` },
  ];
}

export function parseJSON(text) {
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b < 0) return null;
  const s = text.slice(a, b + 1);
  try { return JSON.parse(s); } catch { try { return JSON.parse(s.replace(/,\s*([}\]])/g, "$1")); } catch { return null; } }
}
