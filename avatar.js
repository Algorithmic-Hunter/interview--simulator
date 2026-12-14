// 3D talking avatar (TalkingHead, MIT) with a CC0 character. Loaded from a CDN as the library
// expects; it fetches its own lip-sync modules at runtime, so it can't be bundled by Vite.
const LIB = "https://cdn.jsdelivr.net/npm/@met4citizen/talkinghead@1.8.2/modules/talkinghead.mjs";
const MODELS = [
  "https://raw.githubusercontent.com/met4citizen/TalkingHead/main/avatars/mpfb.glb",
  "https://cdn.jsdelivr.net/gh/met4citizen/TalkingHead@main/avatars/mpfb.glb",
  "./avatars/mpfb.glb",
];

export async function createAvatar(node, onProgress) {
  const { TalkingHead } = await import(/* @vite-ignore */ LIB);
  const head = new TalkingHead(node, { lipsyncModules: ["en"], cameraView: "upper", cameraRotateEnable: false, cameraPanEnable: false, cameraZoomEnable: false });
  let lastErr;
  for (const url of MODELS) {
    try {
      await head.showAvatar({ url, body: "F", avatarMood: "neutral", lipsyncLang: "en" }, onProgress);
      return head;
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

// Plays synthesized speech through the avatar with lip-sync. Resolves when the clip ends.
export function playClip(head, samples, rate, text, onSub) {
  return new Promise((resolve) => {
    const buf = head.audioCtx.createBuffer(1, samples.length, rate);
    buf.copyToChannel(samples, 0);
    const ms = buf.duration * 1000;
    const words = text.split(/\s+/).filter(Boolean);
    const weights = words.map((w) => w.length + 2), sum = weights.reduce((a, b) => a + b, 0);
    const wtimes = [], wdurations = [];
    let t = 0;
    weights.forEach((w) => { const d = (ms * w) / sum; wtimes.push(t); wdurations.push(d); t += d; });
    const done = () => resolve();
    head.speakAudio({ audio: buf, words, wtimes, wdurations, markers: [done], mtimes: [Math.max(0, ms - 40)] }, { lipsyncLang: "en" }, onSub);
    setTimeout(done, ms + 5000);
  });
}
