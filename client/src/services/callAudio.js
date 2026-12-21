export const ringtones = [
  ["classic", "Classic ring"],
  ["chime", "Soft chimes"],
  ["pulse", "Digital pulse"],
  ["silent", "Silent"],
];

const patterns = {
  classic: { cycle: 3.2, notes: [[0, 620, 0.45], [0, 770, 0.45], [0.6, 620, 0.45], [0.6, 770, 0.45]] },
  chime: { cycle: 3.4, notes: [[0, 523, 0.35], [0.26, 659, 0.35], [0.52, 784, 0.6], [0.92, 659, 0.35]] },
  pulse: { cycle: 2.5, notes: [[0, 880, 0.16], [0.23, 660, 0.16], [0.46, 880, 0.16], [0.69, 660, 0.16]] },
  ringback: { cycle: 3.3, notes: [[0, 440, 0.9], [0, 480, 0.9]] },
  unavailable: { cycle: 2.8, notes: [[0, 740, 0.16], [0.3, 740, 0.16], [0.6, 740, 0.16]] },
  connected: { cycle: 0.6, notes: [[0, 523, 0.15], [0.14, 659, 0.16], [0.28, 784, 0.24]] },
};

let audioContext;
let sinkId = "";

export async function setCallAudioSink(deviceId = "") {
  sinkId = deviceId || "";
  if (audioContext && typeof audioContext.setSinkId === "function") {
    await audioContext.setSinkId(sinkId).catch(() => {});
  }
}

export async function unlockCallAudio() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return false;
  audioContext ||= new AudioContext();
  if (sinkId && typeof audioContext.setSinkId === "function") {
    await audioContext.setSinkId(sinkId).catch(() => {});
  }
  if (audioContext.state === "suspended") await audioContext.resume();
  return audioContext.state === "running";
}

export function playCallTone(kind, preferences = {}, loop = false) {
  const ringtone = preferences.ringtone || "classic";
  const level = (preferences.ringtoneVolume ?? 65) / 100;
  const pattern = patterns[kind === "incoming" ? ringtone : kind];
  if (!pattern || level <= 0 || (kind !== "incoming" && preferences.callTones === false)) return () => {};

  let stopped = false;
  let timer;
  const playing = new Set();
  function stop() {
    stopped = true;
    clearInterval(timer);
    for (const oscillator of playing) {
      try { oscillator.stop(); } catch {}
      oscillator.disconnect();
    }
    playing.clear();
  }
  function cycle() {
    if (stopped || audioContext.state !== "running") return;
    const start = audioContext.currentTime;
    for (const [offset, frequency, duration] of pattern.notes) {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, start + offset);
      gain.gain.linearRampToValueAtTime(level * 0.15, start + offset + 0.025);
      gain.gain.linearRampToValueAtTime(0, start + offset + duration);
      oscillator.connect(gain).connect(audioContext.destination);
      playing.add(oscillator);
      oscillator.onended = () => { playing.delete(oscillator); oscillator.disconnect(); gain.disconnect(); };
      oscillator.start(start + offset);
      oscillator.stop(start + offset + duration);
    }
  }
  unlockCallAudio().then(ready => {
    if (!ready || stopped) return;
    cycle();
    if (loop) timer = setInterval(cycle, pattern.cycle * 1000);
  }).catch(() => {});
  return stop;
}
