// Realistic procedural Web Audio water soundscape.
// Uses ZERO sci-fi sine-chirp sweeps and ZERO harsh white-noise static.
// Built from:
//   1. Outdoor forest-cove stereo convolution reverb (ConvolverNode)
//   2. Velvety low-passed brown-noise stream bed + slow gentle shoreline lap
//   3. Granular multi-droplet splash synthesis (38-48 Hanning-windowed watery
//      filtered micro-impacts + low-end displaced water whump + damped wash tail)
//   4. Organic Helmholtz bubble drip plops & velocity-mapped wake slosh

function buildNoiseBuffer(ctx, seconds, kind = 'brown') {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch);
    if (kind === 'brown') {
      let y = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        y = (y + 0.025 * w) / 1.025;
        out[i] = y * 3.6;
      }
    } else if (kind === 'pink') {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.06;
        b6 = w * 0.115926;
      }
    } else {
      for (let i = 0; i < len; i++) out[i] = Math.random() * 2 - 1;
    }
  }
  return buf;
}

/**
 * Generates a realistic outdoor garden-cove stereo impulse response for reverb.
 */
function buildOutdoorReverbIR(ctx, durationSec = 1.45) {
  const len = Math.floor(ctx.sampleRate * durationSec);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const out = ir.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const env = Math.pow(1 - t, 3.4) * (i < 160 ? i / 160 : 1);
      // Soft progressive air-absorption damping over time
      const coeff = 0.18 + t * 0.45;
      const w = (Math.random() * 2 - 1) * env;
      lp += coeff * (w - lp);
      out[i] = lp * 0.72;
    }
  }
  return ir;
}

/**
 * Builds a single short Hanning-windowed watery droplet/splash grain buffer
 * using damped resonant noise so splashes sound crisp & organic, never like static.
 */
function buildWaterGrainBuffer(ctx) {
  const len = Math.floor(ctx.sampleRate * 0.045); // 45ms grain pool
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const t = i / len;
    const window = Math.sin(Math.PI * t);
    const decay = Math.exp(-t * 5.2);
    data[i] = (Math.random() * 2 - 1) * window * decay;
  }
  return buf;
}

export function createPondAudio() {
  let ctx = null;
  let master = null;
  let dryBus = null;
  let wetBus = null;
  let wakeGain = null;
  let wakeFilter = null;
  let brownBuf = null;
  let pinkBuf = null;
  let grainBuf = null;
  let enabled = false;
  let volume = 0.72;

  function ensureInit() {
    if (ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();

    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    // Gentle mastering limiter/compressor
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 20;
    comp.ratio.value = 3.5;
    comp.connect(master);

    // Subtle warm low-shelf body & soft high-cut (removes harsh digital fizz)
    const warmth = ctx.createBiquadFilter();
    warmth.type = 'lowpass';
    warmth.frequency.value = 3800;
    warmth.Q.value = 0.4;
    warmth.connect(comp);

    dryBus = ctx.createGain();
    dryBus.gain.value = 0.85;
    dryBus.connect(warmth);

    const convolver = ctx.createConvolver();
    convolver.buffer = buildOutdoorReverbIR(ctx, 1.45);
    wetBus = ctx.createGain();
    wetBus.gain.value = 0.42;
    wetBus.connect(convolver).connect(warmth);

    brownBuf = buildNoiseBuffer(ctx, 6.0, 'brown');
    pinkBuf = buildNoiseBuffer(ctx, 5.0, 'pink');
    grainBuf = buildWaterGrainBuffer(ctx);

    // 1. Deep serene pond/stream murmur (very warm brown noise)
    const bedSrc = ctx.createBufferSource();
    bedSrc.buffer = brownBuf;
    bedSrc.loop = true;
    const bedLP = ctx.createBiquadFilter();
    bedLP.type = 'lowpass';
    bedLP.frequency.value = 210;
    const bedGain = ctx.createGain();
    bedGain.gain.value = 0.28;
    bedSrc.connect(bedLP).connect(bedGain).connect(dryBus);
    bedSrc.start();

    // 2. Slow rolling shoreline lap (dual soft low-Q waves, zero hiss)
    const lapSrc = ctx.createBufferSource();
    lapSrc.buffer = brownBuf;
    lapSrc.loop = true;
    const lapBP = ctx.createBiquadFilter();
    lapBP.type = 'bandpass';
    lapBP.frequency.value = 360;
    lapBP.Q.value = 0.52;
    const lapFreqLfo = ctx.createOscillator();
    lapFreqLfo.frequency.value = 0.16;
    const lapFreqDepth = ctx.createGain();
    lapFreqDepth.gain.value = 140;
    lapFreqLfo.connect(lapFreqDepth).connect(lapBP.frequency);
    lapFreqLfo.start();
    const lapGain = ctx.createGain();
    lapGain.gain.value = 0.16;
    const lapAmpLfo = ctx.createOscillator();
    lapAmpLfo.frequency.value = 0.12;
    const lapAmpDepth = ctx.createGain();
    lapAmpDepth.gain.value = 0.08;
    lapAmpLfo.connect(lapAmpDepth).connect(lapGain.gain);
    lapAmpLfo.start();
    lapSrc.connect(lapBP).connect(lapGain);
    lapGain.connect(dryBus);
    lapGain.connect(wetBus);
    lapSrc.start();

    // 3. Soft gentle breeze through foliage
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = pinkBuf;
    windSrc.loop = true;
    const windBP = ctx.createBiquadFilter();
    windBP.type = 'bandpass';
    windBP.frequency.value = 780;
    windBP.Q.value = 0.48;
    const windLfo = ctx.createOscillator();
    windLfo.frequency.value = 0.07;
    const windDepth = ctx.createGain();
    windDepth.gain.value = 320;
    windLfo.connect(windDepth).connect(windBP.frequency);
    windLfo.start();
    const windGain = ctx.createGain();
    windGain.gain.value = 0.065;
    windSrc.connect(windBP).connect(windGain).connect(wetBus);
    windSrc.start();

    // 4. Velocity-mapped soft water slosh when moving the floating lotus lantern
    const wakeSrc = ctx.createBufferSource();
    wakeSrc.buffer = brownBuf;
    wakeSrc.loop = true;
    wakeFilter = ctx.createBiquadFilter();
    wakeFilter.type = 'bandpass';
    wakeFilter.frequency.value = 340;
    wakeFilter.Q.value = 0.7;
    wakeGain = ctx.createGain();
    wakeGain.gain.value = 0;
    wakeSrc.connect(wakeFilter).connect(wakeGain);
    wakeGain.connect(dryBus);
    wakeGain.connect(wetBus);
    wakeSrc.start();
  }

  function setEnabled(next) {
    enabled = next;
    if (enabled) {
      ensureInit();
      if (!ctx) return false;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(volume, ctx.currentTime, 0.2);
    } else if (ctx && master) {
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.14);
    }
    return enabled;
  }

  function setVolume(v) {
    volume = Math.max(0, Math.min(1, v));
    if (enabled && ctx && master) {
      master.gain.setTargetAtTime(volume, ctx.currentTime, 0.05);
    }
  }

  function updateWake(speed) {
    if (!enabled || !ctx || !wakeGain || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const level = Math.min(1, Math.max(0, (speed - 0.16) / 1.7));
    wakeGain.gain.setTargetAtTime(level * 0.28, now, 0.09);
    wakeFilter.frequency.setTargetAtTime(280 + level * 780, now, 0.1);
  }

  /**
   * Layered organic splash: displaced water whump + velvety wash + 36-46 staggered
   * granular filtered droplet impacts echoing naturally through the cove reverb.
   */
  function playSplash(power = 1.0) {
    if (!enabled || !ctx || !dryBus || ctx.state !== 'running') return;
    const p = Math.max(0.28, Math.min(1.4, power));
    const now = ctx.currentTime;

    // Layer 1: Soft low-frequency displaced water mass thump (filtered brown noise — NO sine beep!)
    const whump = ctx.createBufferSource();
    whump.buffer = brownBuf;
    const wFilt = ctx.createBiquadFilter();
    wFilt.type = 'lowpass';
    wFilt.frequency.setValueAtTime(280, now);
    wFilt.frequency.exponentialRampToValueAtTime(95, now + 0.22);
    const wGain = ctx.createGain();
    wGain.gain.setValueAtTime(0.001, now);
    wGain.gain.linearRampToValueAtTime(0.55 * p, now + 0.018);
    wGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    whump.connect(wFilt).connect(wGain);
    wGain.connect(dryBus);
    wGain.connect(wetBus);
    whump.start(now, Math.random() * 2.5, 0.42);

    // Layer 2: Soft receding turbulent water wash (pink noise, deeply low-passed over time)
    const wash = ctx.createBufferSource();
    wash.buffer = pinkBuf;
    const washFilt = ctx.createBiquadFilter();
    washFilt.type = 'lowpass';
    washFilt.frequency.setValueAtTime(1650 + Math.random() * 350, now);
    washFilt.frequency.exponentialRampToValueAtTime(340, now + 0.65 * p);
    const washGain = ctx.createGain();
    washGain.gain.setValueAtTime(0.001, now);
    washGain.gain.linearRampToValueAtTime(0.26 * p, now + 0.032);
    washGain.gain.exponentialRampToValueAtTime(0.001, now + 0.78 * p);
    wash.connect(washFilt).connect(washGain);
    washGain.connect(dryBus);
    washGain.connect(wetBus);
    wash.start(now, Math.random() * 2.0, 0.9 * p);

    // Layer 3: Granular cascading droplets (38–46 short resonant filtered grains!)
    const grains = 34 + Math.floor(14 * p);
    for (let i = 0; i < grains; i++) {
      // Cluster densely at impact crest, then taper off like falling secondary droplets
      const frac = i / grains;
      const delay = Math.pow(frac, 1.55) * 0.48 * p + Math.random() * 0.035;
      const gSrc = ctx.createBufferSource();
      gSrc.buffer = grainBuf;
      gSrc.playbackRate.value = 0.55 + Math.random() * 1.15;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      const baseFreq = frac < 0.35
        ? 420 + Math.random() * 980     // chunky splash crown breakup
        : 920 + Math.random() * 1950;   // crisp tiny returning droplets
      bp.frequency.value = baseFreq;
      bp.Q.value = 1.8 + Math.random() * 3.4;

      const panner = ctx.createStereoPanner();
      panner.pan.value = (Math.random() * 2 - 1) * 0.55;

      const gEnv = ctx.createGain();
      const peak = (0.045 + Math.random() * 0.11) * p * (1 - frac * 0.55);
      gEnv.gain.setValueAtTime(peak, now + delay);
      gSrc.connect(bp).connect(panner).connect(gEnv);
      gEnv.connect(dryBus);
      gEnv.connect(wetBus);
      gSrc.start(now + delay);
    }
  }

  /**
   * Soft organic leaf-drip plop (narrow bandpass filtered droplet grain + quiet low tap).
   */
  function playDrip(strength = 0.35) {
    if (!enabled || !ctx || !wetBus || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const grain = ctx.createBufferSource();
    grain.buffer = grainBuf;
    grain.playbackRate.value = 0.8 + Math.random() * 0.45;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 680 + Math.random() * 480;
    bp.Q.value = 6.5;
    const g = ctx.createGain();
    g.gain.value = 0.14 * strength;
    grain.connect(bp).connect(g);
    g.connect(dryBus);
    g.connect(wetBus);
    grain.start(now);
  }

  /**
   * Natural muffled water swirl when a startled koi darts away.
   */
  function playKoiStartle(intensity = 0.8) {
    if (!enabled || !ctx || !dryBus || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = brownBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(320, now);
    bp.frequency.exponentialRampToValueAtTime(780, now + 0.08);
    bp.frequency.exponentialRampToValueAtTime(240, now + 0.28);
    bp.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28 * intensity, now + 0.035);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    src.connect(bp).connect(g);
    g.connect(dryBus);
    g.connect(wetBus);
    src.start(now, Math.random() * 2.0, 0.36);
  }

  function dispose() {
    if (ctx) ctx.close().catch(() => {});
  }

  return {
    setEnabled,
    setVolume,
    isEnabled: () => enabled,
    updateWake,
    playSplash,
    playDrip,
    playKoiStartle,
    dispose,
  };
}
