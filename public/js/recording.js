/** Turns a tune into a WAV file, which every phone and computer can play. */
import { capture } from "./audio.js";
import { SOUNDS } from "./sounds.js";

const RATE = 22_050; // half the recorded rate: small enough to email, clear enough for bells
const TAIL = 6; // seconds left for the last sound to ring out

function wav(samples) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at, word) => [...word].forEach((letter, i) => view.setUint8(at + i, letter.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // plain PCM
  view.setUint16(22, 1, true); // one channel
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, i) => view.setInt16(44 + i * 2, sample * 32_767, true));
  return new Blob([view], { type: "audio/wav" });
}

/** Returns the tune as a base64 WAV. A tune is a list of [sound id, milliseconds from the start]. */
export async function tuneToWav(tune) {
  const seconds = Math.max(...tune.map(([, ms]) => ms)) / 1000 + TAIL;
  const full = await capture(seconds, () => tune.forEach(([id, ms]) => SOUNDS[id](0.05 + ms / 1000)));

  let peak = 0;
  let end = 0;
  full.forEach((sample, i) => {
    peak = Math.max(peak, Math.abs(sample));
    if (Math.abs(sample) > 0.002) end = i;
  });
  const samples = new Float32Array(Math.ceil((end + 1) / 2));
  for (let i = 0; i < samples.length; i++) samples[i] = (full[i * 2] / (peak || 1)) * 0.9;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = () => reject(new Error("The sound file couldn't be made. Please try again."));
    reader.readAsDataURL(wav(samples));
  });
}
