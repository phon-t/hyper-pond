// Original first-principles 2D isotropic wave-equation solver (Verlet heightfield).
// Solves: d^2h/dt^2 = c^2 * Laplacian(h) - gamma * dh/dt
// Uses a 9-point isotropic stencil (orthogonal weight 4, diagonal weight 1, center -20) / 6
// so circular ripples propagate evenly in all directions without grid-axis diamond artifacts.

const GRID_SIZE = 225;
const TOTAL_CELLS = GRID_SIZE * GRID_SIZE;
const HALF_INDEX = (GRID_SIZE - 1) / 2;
const CELL_METERS = 0.04; // 8.96m × 8.96m basin simulation domain
const SUBSTEP_DT = 1 / 120;
const WAVE_CELERITY = 1.58; // m/s shallow-pond phase speed
const COURANT_SQ = (WAVE_CELERITY * SUBSTEP_DT / CELL_METERS) ** 2;

const clampNum = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const hermite = (x) => {
  const t = clampNum(x, 0, 1);
  return t * t * (3 - 2 * t);
};
const gaussian = (x, sigma) => Math.exp(-(x * x) / (2 * sigma * sigma));
// Soft crest compression for visual stability without altering underlying PDE momentum
const compressHeight = (h) => h / (1 + Math.abs(h) * 2.6);

// Gentle ambient breeze ripples shared verbatim with the water vertex shader
export const AMBIENT_SWELLS = [
  [3.1, 4.4, -2.35, 0.0052],
  [7.4, -3.8, -3.45, 0.0031],
  [-5.6, 12.9, 4.65, 0.0013],
];

export class PondWaveField {
  #activeCols = new Int32Array(GRID_SIZE * 2);
  time = 0;
  segments = GRID_SIZE - 1;
  span = (GRID_SIZE - 1) * CELL_METERS;
  stepSize = CELL_METERS;

  currHeight = new Float32Array(TOTAL_CELLS);
  prevHeight = new Float32Array(TOTAL_CELLS);
  displayLift = new Float32Array(TOTAL_CELLS);
  aeration = new Float32Array(TOTAL_CELLS);
  baseDecay = new Float32Array(TOTAL_CELLS);
  retention = new Float32Array(TOTAL_CELLS);

  // Kept for GPU bridge compatibility
  impulseMap = null;
  lipBuffer = null;
  shape = null;
  gpuBridge = null;
  field = null;
  #pendingSplashes = [];

  constructor(terrainHeightFn, createGpuBridge = null) {
    // Build spatially varying damping mask: calm deep center rings slowly,
    // shallow beaches & outer simulation margin absorb energy cleanly (no wall bounce).
    for (let z = 0; z < GRID_SIZE; z++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const wx = (x - HALF_INDEX) * CELL_METERS;
        const wz = (z - HALF_INDEX) * CELL_METERS;
        const margin = Math.min(x, z, this.segments - x, this.segments - z);
        const waterDepth = -terrainHeightFn(wx, wz);
        const spongeEdge = hermite(margin / 14);
        const shoreAbsorb = 0.46 + 0.54 * hermite((waterDepth + 0.03) / 0.18);
        const r = 0.9922 * spongeEdge * shoreAbsorb;
        const idx = z * GRID_SIZE + x;
        this.baseDecay[idx] = r;
        this.retention[idx] = r;
      }
    }

    this.#buildActiveSpans(Boolean(createGpuBridge));

    if (createGpuBridge) {
      this.impulseMap = new Float32Array(TOTAL_CELLS);
      this.lipBuffer = new Float32Array(TOTAL_CELLS);
      this.gpuBridge = createGpuBridge(this, COURANT_SQ);
      this.field = this.gpuBridge.outputTarget;
    }
    if (!this.gpuBridge || this.gpuBridge.readback) {
      this.shape = new Float32Array(TOTAL_CELLS * 4);
    }
  }

  #buildActiveSpans(usingGpu) {
    const n = this.segments;
    for (let z = 1; z < n; z++) {
      this.#activeCols[z * 2] = usingGpu ? n : 1;
      this.#activeCols[z * 2 + 1] = n;
    }
  }

  /**
   * Adjusts ripple persistence dynamically (0 = settles quickly, 1 = long glassy rings).
   */
  setPersistence(persistence) {
    const lossFactor = 0.35 + (1 - clampNum(persistence, 0, 1)) * 2.7;
    for (let i = 0; i < TOTAL_CELLS; i++) {
      const baseLoss = 1 - this.baseDecay[i];
      this.retention[i] = Math.max(0.45, 1 - Math.min(0.45, baseLoss * lossFactor));
    }
    if (this.gpuBridge?.syncDamping) this.gpuBridge.syncDamping(this.retention);
  }

  /**
   * Injects a smooth Gaussian velocity impulse (negative = downward depression).
   */
  addImpulse(wx, wz, radiusMeters, velocityMps, foamAmount = 0) {
    const cx = wx / CELL_METERS + HALF_INDEX;
    const cz = wz / CELL_METERS + HALF_INDEX;
    const cellRadius = Math.max(1.6, radiusMeters / CELL_METERS);
    const x0 = Math.max(1, Math.floor(cx - cellRadius));
    const x1 = Math.min(this.segments - 1, Math.ceil(cx + cellRadius));
    const z0 = Math.max(1, Math.floor(cz - cellRadius));
    const z1 = Math.min(this.segments - 1, Math.ceil(cz + cellRadius));

    if (this.gpuBridge) this.gpuBridge.markImpulseRect(x0, z0, x1 + 1, z1 + 1, foamAmount > 0);

    const invR2 = 1 / (cellRadius * cellRadius);
    for (let z = z0; z <= z1; z++) {
      const dz = z - cz;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const falloff = 1 - (dx * dx + dz * dz) * invR2;
        if (falloff <= 0) continue;
        const deltaH = falloff * falloff * SUBSTEP_DT * velocityMps;
        const idx = z * GRID_SIZE + x;
        this.prevHeight[idx] -= deltaH;
        if (this.gpuBridge) this.impulseMap[idx] -= deltaH;
        if (foamAmount > 0) {
          this.aeration[idx] = Math.min(1, this.aeration[idx] + falloff * foamAmount);
        }
      }
    }
  }

  /**
   * Creates a physically paired splash event: initial cavity push + azimuthal rim ring,
   * followed by a central rebound jet so waves leave a trough behind each crest.
   */
  triggerSplash(wx, wz, power = 1.0, entryRadius = 0, seedAngle = 0) {
    const p = clampNum(power, 0.18, 1.35);
    const isEntry = entryRadius > 0;
    const event = {
      x: wx,
      z: wz,
      power: p,
      angle: seedAngle,
      isEntry,
      age: 0,
      rebounded: false,
      baseRadius: isEntry ? 0.145 : 0.056 * p,
      expandSpeed: isEntry ? 1.15 : 1.06,
      duration: isEntry ? 0.27 : 0.23 * Math.sqrt(p),
    };
    if (this.#pendingSplashes.length >= 10) {
      this.#pendingSplashes.shift().expired = true;
    }
    this.#pendingSplashes.push(event);

    this.addImpulse(wx, wz, isEntry ? 0.27 : 0.18 * p, isEntry ? -1.55 : -1.95 * p, 0.34);

    // Azimuthally varied outer rim wave to break perfect geometric symmetry
    const lobes = isEntry ? 20 : 14;
    for (let i = 0; i < lobes; i++) {
      const th = (i / lobes) * Math.PI * 2;
      const organic = th + seedAngle;
      const dist = (isEntry ? 0.22 : 0.12 * p) + 0.015 * Math.sin(organic * 5);
      const gain = (isEntry ? 0.6 : 0.76 * p) * (1 + 0.2 * Math.cos(organic * 3) + 0.16 * Math.sin(organic * 7));
      this.addImpulse(wx + Math.cos(th) * dist, wz + Math.sin(th) * dist, isEntry ? 0.10 : 0.08 * p, gain, 0.15);
    }
    return event;
  }

  /**
   * Displaces water around a moving floating object (bow crest forward, trough aft).
   */
  applyMovingBody(wx, wz, radius, vx, vz, vy, isEntering) {
    if (radius < 0.015) return;
    const speed = Math.hypot(vx, vz);
    const heave = isEntering ? 0 : clampNum(-vy * 0.05, -0.08, 0.08);
    if (speed < 0.008 && Math.abs(heave) < 0.001) return;

    const heading = Math.atan2(vz, vx);
    const clampedV = Math.min(speed, 2.4);
    const samples = 16;
    for (let i = 0; i < samples; i++) {
      const rel = (i / samples) * Math.PI * 2;
      const forwardDot = Math.cos(rel);
      const px = wx + Math.cos(heading + rel) * radius;
      const pz = wz + Math.sin(heading + rel) * radius;
      const pushV = heave + (0.155 - 0.04 * Math.min(1, clampedV / 1.5)) * clampedV * forwardDot;
      const foam = 0.032 * Math.max(0, clampedV - 0.48) * Math.abs(forwardDot);
      this.addImpulse(px, pz, 0.088, pushV, foam);
    }
  }

  /**
   * Subtle wake ripple kick from a startled or fast-swimming koi near the surface.
   */
  applyFishSwirl(wx, wz, headingX, headingZ, strength = 0.35) {
    const s = clampNum(strength, 0.1, 0.85);
    this.addImpulse(wx - headingX * 0.12, wz - headingZ * 0.12, 0.095, -0.58 * s, 0.05 * s);
    this.addImpulse(wx + headingX * 0.08, wz + headingZ * 0.08, 0.075, 0.36 * s, 0.02 * s);
  }

  #stepCpuOnce() {
    const cur = this.currHeight;
    const nxt = this.prevHeight;
    const damp = this.retention;
    for (let z = 1; z < GRID_SIZE - 1; z++) {
      const row = z * GRID_SIZE;
      const start = row + this.#activeCols[z * 2];
      const end = row + this.#activeCols[z * 2 + 1];
      for (let idx = start; idx < end; idx++) {
        const h = cur[idx];
        const ortho = cur[idx - 1] + cur[idx + 1] + cur[idx - GRID_SIZE] + cur[idx + GRID_SIZE];
        const diag = cur[idx - GRID_SIZE - 1] + cur[idx - GRID_SIZE + 1] + cur[idx + GRID_SIZE - 1] + cur[idx + GRID_SIZE + 1];
        const lap = (4 * ortho + diag - 20 * h) / 6;
        nxt[idx] = h + damp[idx] * ((h - nxt[idx]) + COURANT_SQ * lap);
      }
    }
    this.currHeight = nxt;
    this.prevHeight = cur;
  }

  #applySplashCrown(ev) {
    const life = ev.age / ev.duration;
    const envelope = Math.pow(Math.sin(Math.PI * Math.pow(clampNum(life, 0, 1), 0.72)), 1.45);
    const ringR = ev.baseRadius + ev.expandSpeed * ev.age;
    const extent = ringR + 0.21;
    const cx = ev.x / CELL_METERS + HALF_INDEX;
    const cz = ev.z / CELL_METERS + HALF_INDEX;
    const x0 = Math.max(1, Math.floor(cx - extent / CELL_METERS));
    const x1 = Math.min(this.segments - 1, Math.ceil(cx + extent / CELL_METERS));
    const z0 = Math.max(1, Math.floor(cz - extent / CELL_METERS));
    const z1 = Math.min(this.segments - 1, Math.ceil(cz + extent / CELL_METERS));

    if (this.gpuBridge) this.gpuBridge.markCrownRect(x0, z0, x1 + 1, z1 + 1);

    const amp = ev.isEntry ? 0.072 : 0.062;
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const dx = (x - cx) * CELL_METERS;
        const dz = (z - cz) * CELL_METERS;
        const r = Math.hypot(dx, dz);
        if (r > extent) continue;
        const theta = Math.atan2(dz, dx);
        const mod = theta + ev.angle;
        const ridgeVar = 0.34 * Math.cos(3 * mod) + 0.22 * Math.sin(5 * mod) + 0.16 * Math.cos(11 * mod + life * 2.4);
        const d = r - ringR - ridgeVar * 0.032 * Math.min(1, ev.age * 16);
        const w = (d > 0 ? 0.062 : 0.042) * (0.82 + life * 0.42);
        const crest = gaussian(d, w) * Math.max(0.08, 0.85 + ridgeVar);
        const depression = gaussian(r, (ev.baseRadius + 0.42 * ev.age) * 0.72);
        const reboundJet = ev.isEntry ? 0 : 0.088 * gaussian(ev.age - 0.165, 0.034) * gaussian(r, 0.042);
        const lift = envelope * (amp * ev.power * crest - 0.035 * ev.power * depression) + reboundJet;
        const idx = z * GRID_SIZE + x;
        if (this.gpuBridge) this.lipBuffer[idx] = this.#sampleCell(idx) + lift;
        this.displayLift[idx] += lift;
        const froth = envelope * gaussian(d, w) * (0.64 + 0.3 * Math.cos(mod * 17 + ev.age * 9));
        this.aeration[idx] = Math.max(this.aeration[idx], Math.min(0.86, froth));
      }
    }
  }

  step(dt) {
    this.time += dt;
    if (this.gpuBridge) {
      this.gpuBridge.stepSubframes();
      this.impulseMap.fill(0);
    }
    if (!this.gpuBridge?.readback) {
      this.#stepCpuOnce();
      this.#stepCpuOnce();
    }
    for (let i = 0; i < TOTAL_CELLS; i++) {
      this.aeration[i] *= 0.936;
    }
    if (this.gpuBridge) {
      this.displayLift.fill(0);
    } else {
      for (let i = 0; i < TOTAL_CELLS; i++) {
        this.displayLift[i] = compressHeight(this.currHeight[i]);
      }
    }

    let kept = 0;
    for (const ev of this.#pendingSplashes) {
      ev.age += dt;
      const u = ev.age / ev.duration;
      if (!ev.rebounded && u >= 0.48) {
        ev.rebounded = true;
        this.addImpulse(ev.x, ev.z, ev.isEntry ? 0.19 : 0.135 * ev.power, ev.isEntry ? 1.55 : 1.92 * ev.power, 0.24);
      }
      if (u >= 1.0) {
        this.addImpulse(ev.x, ev.z, ev.isEntry ? 0.19 : 0.135 * ev.power, ev.isEntry ? -1.55 : -1.92 * ev.power, 0.08);
        continue;
      }
      this.#applySplashCrown(ev);
      this.#pendingSplashes[kept++] = ev;
    }
    this.#pendingSplashes.length = kept;
  }

  #sampleCell(idx) {
    if (!this.gpuBridge) return this.displayLift[idx];
    if (this.displayLift[idx] !== 0) return this.lipBuffer[idx];
    return Math.fround(compressHeight(this.gpuBridge.readback ? this.shape[idx * 4] : this.currHeight[idx]));
  }

  pack() {
    if (this.gpuBridge) {
      this.gpuBridge.bakeField();
      return;
    }
    const span2 = CELL_METERS * 2;
    const h = this.displayLift;
    const out = this.shape;
    for (let z = 1; z < GRID_SIZE - 1; z++) {
      const row = z * GRID_SIZE;
      for (let x = 1; x < GRID_SIZE - 1; x++) {
        const idx = row + x;
        const o = idx * 4;
        out[o] = h[idx];
        out[o + 1] = (h[idx + 1] - h[idx - 1]) / span2;
        out[o + 2] = (h[idx + GRID_SIZE] - h[idx - GRID_SIZE]) / span2;
        out[o + 3] = this.aeration[idx];
      }
    }
  }

  sample(wx, wz) {
    const u = clampNum(wx / CELL_METERS + HALF_INDEX, 0, this.segments - 0.001);
    const v = clampNum(wz / CELL_METERS + HALF_INDEX, 0, this.segments - 0.001);
    const ix = Math.floor(u);
    const iz = Math.floor(v);
    const fx = u - ix;
    const fz = v - iz;
    const idx = iz * GRID_SIZE + ix;

    let swellH = 0;
    for (const s of AMBIENT_SWELLS) {
      const sn = Math.sin(wx * s[0] + wz * s[1] + this.time * s[2]);
      swellH += s[3] * (sn + 0.14 * sn * sn);
    }

    const a = this.#sampleCell(idx);
    const b = this.#sampleCell(idx + 1);
    const c = this.#sampleCell(idx + GRID_SIZE);
    const d = this.#sampleCell(idx + GRID_SIZE + 1);
    return swellH + (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
  }
}
