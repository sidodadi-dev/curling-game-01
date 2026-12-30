// audio-procedural.js — every sound is synthesised with WebAudio.
// No audio files: the rumble of a sliding stone is filtered noise, a
// take-out is a short granite crack, sweeping is a brushed hiss, and
// scoring gets a small two-note chime. A mute toggle silences all of it.

export function createCurlingAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let slideNodes = null;
  let sweepNodes = null;

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return false;
    ctx = new AudioCtor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    return true;
  }

  function noiseBuffer(seconds) {
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function loopedNoise(filterType, frequency, gainValue) {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(2);
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = frequency;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(master);
    source.start();
    return { source, filter, gain, targetGain: gainValue };
  }

  return {
    /** Call from a user gesture so the browser allows sound. */
    unlock() { ensureContext(); },
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },

    /** Stone rumble; call each frame with the sliding stone's speed. */
    setSlideSpeed(speed) {
      if (!ctx) return;
      if (speed > 0.15) {
        if (!slideNodes) slideNodes = loopedNoise('lowpass', 320, 0.16);
        slideNodes.gain.gain.value = Math.min(0.22, 0.03 + speed * 0.016);
        slideNodes.filter.frequency.value = 220 + speed * 55;
      } else if (slideNodes) {
        slideNodes.gain.gain.value = 0;
      }
    },

    /** Brush hiss while sweeping. */
    setSweeping(active) {
      if (!ctx) return;
      if (active && !sweepNodes) sweepNodes = loopedNoise('bandpass', 2600, 0.1);
      if (sweepNodes) sweepNodes.gain.gain.value = active ? 0.1 : 0;
    },

    /** Granite-on-granite crack, loudness from impact speed. */
    collision(impact) {
      if (!ensureContext() || muted) return;
      const now = ctx.currentTime;
      const source = ctx.createBufferSource();
      source.buffer = noiseBuffer(0.12);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1900;
      filter.Q.value = 2.2;
      const gain = ctx.createGain();
      const level = Math.min(0.7, 0.12 + impact * 0.11);
      gain.gain.setValueAtTime(level, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      source.connect(filter).connect(gain).connect(master);
      source.start(now);
      // A low thunk underneath the crack.
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(70, now + 0.12);
      const oscGain = ctx.createGain();
      oscGain.gain.setValueAtTime(level * 0.6, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(oscGain).connect(master);
      osc.start(now);
      osc.stop(now + 0.15);
    },

    /** Release whoosh as the stone leaves the hand. */
    release() {
      if (!ensureContext() || muted) return;
      const now = ctx.currentTime;
      const source = ctx.createBufferSource();
      source.buffer = noiseBuffer(0.35);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 1.1;
      filter.frequency.setValueAtTime(500, now);
      filter.frequency.exponentialRampToValueAtTime(1400, now + 0.3);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      source.connect(filter).connect(gain).connect(master);
      source.start(now);
    },

    /** Two-note chime when points go on the board. */
    scoreChime(bigEnd = false) {
      if (!ensureContext() || muted) return;
      const notes = bigEnd ? [523.25, 659.25, 783.99] : [523.25, 783.99];
      notes.forEach((freq, i) => {
        const now = ctx.currentTime + i * 0.13;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.18, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
        osc.connect(gain).connect(master);
        osc.start(now);
        osc.stop(now + 0.55);
      });
    },

    /** Soft UI click for buttons. */
    click() {
      if (!ensureContext() || muted) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = 880;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(gain).connect(master);
      osc.start(now);
      osc.stop(now + 0.08);
    },
  };
}
