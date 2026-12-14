// Report screen and downloads. Everything stays in memory; downloads are made in the browser.
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

function radar(ax = {}) {
  const L = [["Technical", "technical"], ["Communication", "communication"], ["STAR structure", "star"], ["Problem solving", "problem"], ["Confidence", "confidence"]];
  const cx = 170, cy = 140, R = 88, pt = (i, r) => { const a = (-90 + i * 72) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  let h = '<svg viewBox="0 0 340 285" width="100%" role="img" aria-label="Skills radar chart">';
  [.25, .5, .75, 1].forEach((f) => { h += `<polygon points="${L.map((_, i) => pt(i, R * f).join(",")).join(" ")}" fill="none" stroke="#1E293B"/>`; });
  L.forEach((_, i) => { const p = pt(i, R); h += `<line x1="${cx}" y1="${cy}" x2="${p[0]}" y2="${p[1]}" stroke="#1E293B"/>`; });
  h += `<polygon points="${L.map((l, i) => pt(i, R * Math.max(0, Math.min(100, +ax[l[1]] || 0)) / 100).join(",")).join(" ")}" fill="rgba(99,102,241,.35)" stroke="#6366F1" stroke-width="2"/>`;
  L.forEach((l, i) => { const p = pt(i, R + 24), v = Math.round(+ax[l[1]] || 0), a = p[0] < cx - 8 ? "end" : p[0] > cx + 8 ? "start" : "middle";
    h += `<text x="${p[0]}" y="${p[1]}" text-anchor="${a}" font-size="11" fill="#94A3B8">${l[0]}<tspan x="${p[0]}" dy="13" fill="#E2E8F0" font-family="JetBrains Mono,monospace">${v}</tspan></text>`; });
  return h + "</svg>";
}

function delivery(turns) {
  const box = $("delivery"); box.innerHTML = "";
  const ys = turns.filter((t) => t.who === "you"), w = ys.filter((t) => t.wpm);
  box.appendChild(el("p", "tag", w.length ? `Average pace ${Math.round(w.reduce((a, t) => a + t.wpm, 0) / w.length)} words per minute (includes thinking pauses). Aim for about 120 to 160.` : "Answer by voice to see your pace here."));
  const bars = el("div", "bars");
  ys.forEach((t) => { const d = el("div"), v = t.wpm || 0; d.style.height = Math.max(4, Math.min(100, v / 200 * 100)) + "%"; d.style.background = v > 160 ? "#F59E0B" : "#06B6D4"; if (!v) d.style.opacity = .25; d.appendChild(el("span", null, v || "–")); bars.appendChild(d); });
  box.appendChild(bars);
  const tot = {}; ys.forEach((t) => Object.entries(t.fillers || {}).forEach(([k, n]) => { tot[k] = (tot[k] || 0) + n; }));
  const ks = Object.keys(tot);
  box.appendChild(el("p", "tag", ks.length ? "Filler words" : "No filler words detected."));
  const chips = el("div", "chips"); ks.forEach((k) => chips.appendChild(el("span", null, `${k} × ${tot[k]}`))); box.appendChild(chips);
}

export function renderReport(j, turns) {
  $("overall").innerHTML = ""; $("overall").appendChild(el("span", null, Math.round(+j.overall || 0))); $("overall").appendChild(el("small", null, " / 100"));
  $("radar").innerHTML = radar(j.axes);
  $("summary").textContent = j.summary || "";
  ["strengths", "improve"].forEach((id) => { $(id).innerHTML = ""; (j[id === "improve" ? "improvements" : "strengths"] || []).forEach((t) => $(id).appendChild(el("li", null, String(t)))); });
  delivery(turns);
  const said = turns.filter((t) => t.who === "you"), box = $("perq"); box.innerHTML = "";
  (j.questions || []).forEach((q, i) => {
    const d = el("details"), s = el("summary", null, `${q.question} (${q.score}/10)`);
    d.style.borderLeft = `4px solid ${q.score >= 7 ? "#10B981" : q.score >= 4 ? "#F59E0B" : "#EF4444"}`;
    d.appendChild(s); d.appendChild(el("p", null, q.feedback || ""));
    const cmp = el("div", "cmp");
    [["What you said", said[i] ? said[i].text : "(no answer)"], ["Top 1% rewrite", q.better || ""]].forEach(([h, t]) => { const c = el("div"); c.appendChild(el("b", null, h)); c.appendChild(document.createTextNode(t)); cmp.appendChild(c); });
    d.appendChild(cmp);
    if (q.missed && q.missed.length) { const m = el("div", "miss"); q.missed.forEach((x) => m.appendChild(el("span", null, "Missed: " + x))); d.appendChild(m); }
    box.appendChild(d);
  });
}

function save(name, type, text) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function downloadJSON(j, turns, cfg) { save("interview-report.json", "application/json", JSON.stringify({ config: { role: cfg.role, level: cfg.level, mode: cfg.mode }, report: j, transcript: turns }, null, 2)); }
export function downloadMarkdown(j, turns, cfg) {
  const L = [`# Interview report: ${cfg.role}`, "", `**Overall: ${Math.round(+j.overall || 0)} / 100**`, "", j.summary || "", "", "## Strengths", ...(j.strengths || []).map((s) => "- " + s), "", "## To work on", ...(j.improvements || []).map((s) => "- " + s), "", "## Question by question"];
  const said = turns.filter((t) => t.who === "you");
  (j.questions || []).forEach((q, i) => L.push("", `### ${q.question} (${q.score}/10)`, q.feedback || "", "", "**What you said:** " + (said[i] ? said[i].text : ""), "", "**Stronger answer:** " + (q.better || "")));
  save("interview-report.md", "text/markdown", L.join("\n"));
}
