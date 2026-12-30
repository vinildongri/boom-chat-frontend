const SOUND_PREF_KEY = 'roomtalk_sound_enabled';

let audioCtx = null;
let unlockBound = false;

let incomingTimer = null;
let ringbackTimer = null;
let activeNodes = new Set();

export function isSoundEnabled() {
  try {
    const raw = localStorage.getItem(SOUND_PREF_KEY);
    if (raw === null) return true;
    return raw === 'true';
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled) {
  const safe = Boolean(enabled);
  try {
    localStorage.setItem(SOUND_PREF_KEY, String(safe));
  } catch {
    // Ignore storage write errors
  }
  if (!safe) {
    stopAllCallSounds();
  }
  return safe;
}

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function bindAutoplayUnlock() {
  if (unlockBound || typeof window === 'undefined') return;
  unlockBound = true;

  const unlock = () => {
    try {
      getAudioContext();
    } catch {
      // Ignore unlock failures
    }
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
  };

  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
}

bindAutoplayUnlock();

function trackNode(osc, gain) {
  const entry = { osc, gain };
  activeNodes.add(entry);
  osc.onended = () => {
    activeNodes.delete(entry);
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  };
  return entry;
}

function stopTrackedNodes() {
  activeNodes.forEach(({ osc, gain }) => {
    try {
      osc.stop();
      osc.disconnect();
      gain.disconnect();
    } catch {
      // Ignore already-stopped oscillator errors
    }
  });
  activeNodes.clear();
}

function playTone({
  ctx,
  freq,
  startOffset = 0,
  duration = 0.12,
  peakGain = 0.08,
  type = 'sine',
  track = false,
}) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  if (track) {
    trackNode(osc, gain);
  }

  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/**
 * 1. Short, soft, pleasant two-note message chime (587Hz -> 880Hz, ~180ms).
 */
export function playMessageSound({ force = false } = {}) {
  if (!force && !isSoundEnabled()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    playTone({ ctx, freq: 587.33, startOffset: 0, duration: 0.09, peakGain: 0.07 });
    playTone({ ctx, freq: 880.0, startOffset: 0.085, duration: 0.11, peakGain: 0.065 });
  } catch {
    // Ignore audio errors
  }
}

/**
 * 2. Soft distinct chime for DM requests / group join requests.
 */
export function playRequestSound() {
  if (!isSoundEnabled()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    playTone({ ctx, freq: 523.25, startOffset: 0, duration: 0.09, peakGain: 0.06 });
    playTone({ ctx, freq: 659.25, startOffset: 0.09, duration: 0.09, peakGain: 0.06 });
    playTone({ ctx, freq: 783.99, startOffset: 0.18, duration: 0.14, peakGain: 0.065 });
  } catch {
    // Ignore audio errors
  }
}

/**
 * 3. Looping WhatsApp-style melodic incoming ringtone (~2.5s cycle).
 */
export function startIncomingRingtone() {
  stopIncomingRingtone();
  if (!isSoundEnabled()) return;

  const playPattern = () => {
    if (!isSoundEnabled()) {
      stopIncomingRingtone();
      return;
    }
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const notes = [
        { freq: 659.25, offset: 0.0, dur: 0.14 },
        { freq: 783.99, offset: 0.16, dur: 0.14 },
        { freq: 987.77, offset: 0.32, dur: 0.22 },
        { freq: 783.99, offset: 0.62, dur: 0.14 },
        { freq: 987.77, offset: 0.78, dur: 0.32 },
      ];
      notes.forEach(({ freq, offset, dur }) => {
        playTone({
          ctx,
          freq,
          startOffset: offset,
          duration: dur,
          peakGain: 0.075,
          type: 'sine',
          track: true,
        });
      });
    } catch {
      // Ignore audio errors
    }
  };

  playPattern();
  incomingTimer = setInterval(playPattern, 2500);
}

export function stopIncomingRingtone() {
  if (incomingTimer) {
    clearInterval(incomingTimer);
    incomingTimer = null;
  }
  stopTrackedNodes();
}

/**
 * 4. Classic dual-tone outgoing ringback tone (440Hz + 480Hz, 1.5s ON, 2.5s silent).
 */
export function startOutgoingRingback() {
  stopOutgoingRingback();
  if (!isSoundEnabled()) return;

  const playBurst = () => {
    if (!isSoundEnabled()) {
      stopOutgoingRingback();
      return;
    }
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const duration = 1.5;

      [440, 480].forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.035, now + 0.04);
        gain.gain.setValueAtTime(0.035, now + duration - 0.06);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

        osc.connect(gain);
        gain.connect(ctx.destination);
        trackNode(osc, gain);
        osc.start(now);
        osc.stop(now + duration + 0.02);
      });
    } catch {
      // Ignore audio errors
    }
  };

  playBurst();
  ringbackTimer = setInterval(playBurst, 4000);
}

export function stopOutgoingRingback() {
  if (ringbackTimer) {
    clearInterval(ringbackTimer);
    ringbackTimer = null;
  }
  stopTrackedNodes();
}

/**
 * 5. Brief soft descending double-tone when a call ends or is declined.
 */
export function playCallEndSound() {
  if (!isSoundEnabled()) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    playTone({ ctx, freq: 520, startOffset: 0, duration: 0.12, peakGain: 0.065 });
    playTone({ ctx, freq: 370, startOffset: 0.13, duration: 0.18, peakGain: 0.055 });
  } catch {
    // Ignore audio errors
  }
}

/**
 * 6. Immediately stops both incoming ringtone and outgoing ringback.
 */
export function stopAllCallSounds() {
  stopIncomingRingtone();
  stopOutgoingRingback();
}
