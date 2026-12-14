// Voice out (Kokoro TTS) and voice in (Whisper), both running in the browser.
import { KokoroTTS } from "kokoro-js";
import { pipeline } from "@huggingface/transformers";

let tts = null, asr = null, stream = null, rec = null, chunks = [], t0 = 0;

const pct = (cb) => (e) => { if (e && e.status === "progress" && typeof e.progress === "number") cb(e.progress / 100, e.file || ""); };

export async function loadTTS(onProgress) {
  tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
    dtype: "q8", device: "wasm", progress_callback: pct(onProgress),
  });
}
export const ttsReady = () => !!tts;

export async function synth(text, voice) {
  const a = await tts.generate(text, { voice });
  return { samples: a.audio, rate: a.sampling_rate };
}

export async function loadSTT(onProgress) {
  const model = "onnx-community/whisper-base.en";
  try {
    asr = await pipeline("automatic-speech-recognition", model, {
      device: "webgpu", dtype: { encoder_model: "fp32", decoder_model_merged: "q4" }, progress_callback: pct(onProgress),
    });
  } catch {
    asr = await pipeline("automatic-speech-recognition", model, { progress_callback: pct(onProgress) });
  }
}
export const sttReady = () => !!asr;

export async function startRec() {
  stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  chunks = []; rec = new MediaRecorder(stream);
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.start(); t0 = Date.now();
}

export async function stopRec() {
  await new Promise((r) => { rec.onstop = r; rec.stop(); });
  stream.getTracks().forEach((t) => t.stop());
  const seconds = (Date.now() - t0) / 1000;
  const ctx = new AudioContext({ sampleRate: 16000 });
  const audio = await ctx.decodeAudioData(await new Blob(chunks).arrayBuffer());
  const samples = audio.getChannelData(0).slice();
  ctx.close();
  return { samples, seconds };
}

export async function transcribe(samples) {
  const out = await asr(samples, { chunk_length_s: 30, stride_length_s: 5 });
  return (out.text || "").trim();
}
