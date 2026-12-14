// In-browser language model via WebLLM (runs on the user's GPU, no server).
import { CreateMLCEngine, prebuiltAppConfig } from "@mlc-ai/web-llm";

let engine = null;

export function hasWebGPU() { return !!navigator.gpu; }

async function hasF16() {
  try { const a = await navigator.gpu.requestAdapter(); return !!a && a.features.has("shader-f16"); }
  catch { return false; }
}

// Models are looked up in WebLLM's own list so a renamed model never breaks the page.
export async function modelChoices() {
  const f16 = await hasF16();
  const ids = prebuiltAppConfig.model_list.map((m) => m.model_id);
  const wanted = [
    ["Phi-3.5-mini-instruct", "Balanced: Phi-3.5 mini (3.8B, best quality, slower start)"],
    ["Qwen2.5-1.5B-Instruct", "Light: Qwen2.5 (1.5B, faster, simpler answers)"],
    ["Llama-3.2-1B-Instruct", "Very light: Llama 3.2 (1B, for weak laptops)"],
  ];
  const out = [];
  for (const [base, label] of wanted) {
    const id = ids.find((i) => i === `${base}-q4f${f16 ? 16 : 32}_1-MLC`) || ids.find((i) => i.startsWith(`${base}-q4f`));
    if (id) out.push({ id, label });
  }
  return out;
}

export async function loadLLM(modelId, onProgress) {
  engine = await CreateMLCEngine(modelId, { initProgressCallback: (r) => onProgress(r.progress, r.text) });
}

export const llmReady = () => !!engine;

export async function ask(messages, { json = false, max = 160, temp = 0.7 } = {}) {
  const req = { messages, temperature: temp, max_tokens: max };
  if (json) req.response_format = { type: "json_object" };
  const r = await engine.chat.completions.create(req);
  return (r.choices[0].message.content || "").trim();
}
