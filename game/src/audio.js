// Synthesized WebAudio: Atlantic waves under everything, build chimes, a
// trader bell, storm rumble and win/lose jingles. The game stays fully
// readable muted; M toggles sound. No audio files, no network.

let audioContext = null;
let masterGain = null;
let waveStarted = false;
let muted = false;

export function setMuted(value) {
  muted = Boolean(value);
  if (masterGain) masterGain.gain.value = muted ? 0 : 0.5;
  return muted;
}

export function isMuted() {
  return muted;
}

function ensureContext() {
  if (audioContext) return audioContext;
  try {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    audioContext = new Ctor();
    masterGain = audioContext.createGain();
    masterGain.gain.value = muted ? 0 : 0.5;
    masterGain.connect(audioContext.destination);
    return audioContext;
  } catch {
    return null;
  }
}

export function startWaveAmbience() {
  const ctx = ensureContext();
  if (!ctx || waveStarted) return;
  waveStarted = true;
  try {
    const bufferSize = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = 0.12;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.05;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    source.start();
    lfo.start();
  } catch {
    // Audio is decoration; silence is always acceptable.
  }
}

function tone(frequency, seconds, type = "sine", volume = 0.16, delay = 0) {
  const ctx = ensureContext();
  if (!ctx || muted) return;
  try {
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(start);
    osc.stop(start + seconds + 0.02);
  } catch {
    // ignore
  }
}

export function playBuildChime() {
  tone(660, 0.14, "triangle", 0.14);
  tone(880, 0.18, "triangle", 0.1, 0.07);
}

export function playClick() {
  tone(440, 0.06, "square", 0.05);
}

export function playTraderBell() {
  tone(1175, 0.3, "sine", 0.14);
  tone(1175, 0.3, "sine", 0.1, 0.22);
}

export function playStormRumble() {
  tone(70, 0.7, "sawtooth", 0.07);
  tone(52, 0.9, "sawtooth", 0.05, 0.12);
}

export function playWinJingle() {
  [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.28, "triangle", 0.14, i * 0.13));
}

export function playLoseJingle() {
  [392, 330, 262, 196].forEach((f, i) => tone(f, 0.3, "triangle", 0.12, i * 0.15));
}
