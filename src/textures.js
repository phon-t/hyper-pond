import * as THREE from 'three';

function createRng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function hash2(ix, iy, seed = 1337) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoiseTileable(x, y, period, seed = 1) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}

function fbmTileable(u, v, baseFreq, octaves, seed = 1) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoiseTileable(u * freq, v * freq, freq, seed + i * 31);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function makeCanvas(w, h = w) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function finalizeTexture(canvas, isSRGB = false, repeat = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 8;
  if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function heightToNormalCanvas(height, w, h = w, strength = 2.5) {
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const at = (x, y) => height[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      data[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/**
 * Generates high-detail natural river pebbles & sand pond bed PBR maps.
 */
export function createRiverBedTextures(size = 512) {
  const rand = createRng(41092);
  const colCanvas = makeCanvas(size);
  const colCtx = colCanvas.getContext('2d');
  const aoCanvas = makeCanvas(size);
  const aoCtx = aoCanvas.getContext('2d');
  const height = new Float32Array(size * size);

  const img = colCtx.createImageData(size, size);
  const aoImg = aoCtx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbmTileable(u, v, 8, 5, 17);
      const sandGrain = hash2(x, y, 55) * 0.14;
      const i = (y * size + x) * 4;
      const base = 0.24 + n * 0.22 + sandGrain;
      img.data[i] = Math.min(255, Math.round(base * 214));
      img.data[i + 1] = Math.min(255, Math.round(base * 204));
      img.data[i + 2] = Math.min(255, Math.round(base * 168));
      img.data[i + 3] = 255;
      height[y * size + x] = n * 0.18 + sandGrain * 0.28;
      const occ = Math.round((0.46 + n * 0.4) * 255);
      aoImg.data[i] = occ;
      aoImg.data[i + 1] = occ;
      aoImg.data[i + 2] = occ;
      aoImg.data[i + 3] = 255;
    }
  }
  colCtx.putImageData(img, 0, 0);
  aoCtx.putImageData(aoImg, 0, 0);

  const palettes = [
    [118, 112, 102], [78, 86, 90], [148, 134, 108],
    [64, 70, 68], [174, 160, 134], [108, 92, 78],
    [128, 122, 114], [92, 104, 98], [136, 106, 84],
  ];
  for (let p = 0; p < 360; p++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const rx = 5 + Math.pow(rand(), 1.75) * 24;
    const ry = rx * (0.62 + rand() * 0.56);
    const angle = rand() * Math.PI * 2;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const baseCol = palettes[Math.floor(rand() * palettes.length)];
    const shade = 0.65 + rand() * 0.55;
    const r = Math.min(255, Math.round(baseCol[0] * shade));
    const g = Math.min(255, Math.round(baseCol[1] * shade));
    const b = Math.min(255, Math.round(baseCol[2] * shade));

    const drawStamp = (ox, oy) => {
      colCtx.save();
      colCtx.translate(ox, oy);
      colCtx.rotate(angle);
      const grad = colCtx.createRadialGradient(-rx * 0.22, -ry * 0.22, rx * 0.08, 0, 0, Math.max(rx, ry));
      grad.addColorStop(0, `rgb(${Math.min(255, r + 30)},${Math.min(255, g + 28)},${Math.min(255, b + 24)})`);
      grad.addColorStop(0.72, `rgb(${r},${g},${b})`);
      grad.addColorStop(1, `rgb(${Math.round(r * 0.42)},${Math.round(g * 0.42)},${Math.round(b * 0.45)})`);
      colCtx.fillStyle = grad;
      colCtx.beginPath();
      colCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      colCtx.fill();
      // Subtle quartz vein / mineral grit
      if (rand() > 0.45) {
        colCtx.strokeStyle = `rgba(255,248,236,${0.12 + rand() * 0.14})`;
        colCtx.lineWidth = 1.2;
        colCtx.beginPath();
        colCtx.moveTo(-rx * 0.55, (rand() - 0.5) * ry * 0.4);
        colCtx.lineTo(rx * 0.55, (rand() - 0.5) * ry * 0.5);
        colCtx.stroke();
      }
      colCtx.restore();

      aoCtx.save();
      aoCtx.translate(ox, oy);
      aoCtx.rotate(angle);
      const aoG = aoCtx.createRadialGradient(0, 0, rx * 0.5, 0, 0, rx * 1.28);
      aoG.addColorStop(0, 'rgba(250,250,250,0.95)');
      aoG.addColorStop(0.72, 'rgba(115,115,115,0.85)');
      aoG.addColorStop(1, 'rgba(55,55,55,0)');
      aoCtx.fillStyle = aoG;
      aoCtx.beginPath();
      aoCtx.ellipse(0, 0, rx * 1.28, ry * 1.28, 0, 0, Math.PI * 2);
      aoCtx.fill();
      aoCtx.restore();
    };

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ox = cx + dx * size;
        const oy = cy + dy * size;
        const maxR = Math.max(rx, ry) * 1.3;
        if (ox + maxR < 0 || ox - maxR > size || oy + maxR < 0 || oy - maxR > size) continue;
        drawStamp(ox, oy);
        const minX = Math.max(0, Math.floor(ox - maxR));
        const maxX = Math.min(size - 1, Math.ceil(ox + maxR));
        const minY = Math.max(0, Math.floor(oy - maxR));
        const maxY = Math.min(size - 1, Math.ceil(oy + maxR));
        for (let py = minY; py <= maxY; py++) {
          const wy = py - oy;
          for (let px = minX; px <= maxX; px++) {
            const wx = px - ox;
            const lx = (wx * ca + wy * sa) / rx;
            const ly = (-wx * sa + wy * ca) / ry;
            const d2 = lx * lx + ly * ly;
            if (d2 < 1) {
              const dome = Math.sqrt(1 - d2) * (0.35 + rx / 48);
              const idx = py * size + px;
              if (dome > height[idx]) height[idx] = dome;
            }
          }
        }
      }
    }
  }

  return {
    map: finalizeTexture(colCanvas, true, 1),
    normalMap: finalizeTexture(heightToNormalCanvas(height, size, size, 6.8), false, 1),
    aoMap: finalizeTexture(aoCanvas, false, 1),
  };
}

/**
 * Generates lush woodland humus, velvet moss, and fallen maple leaves ground textures.
 */
export function createMossGroundTextures(size = 512) {
  const rand = createRng(82411);
  const colCanvas = makeCanvas(size);
  const ctx = colCanvas.getContext('2d');
  const aoCanvas = makeCanvas(size);
  const aoCtx = aoCanvas.getContext('2d');
  const height = new Float32Array(size * size);

  const img = ctx.createImageData(size, size);
  const aoImg = aoCtx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const macro = fbmTileable(u, v, 4, 4, 9);
      const moss = fbmTileable(u, v, 10, 5, 29);
      const micro = hash2(x, y, 101);
      const t = Math.max(0, Math.min(1, (moss - 0.36) * 2.8));
      const r = (0.14 + macro * 0.12) * (1 - t) + (0.09 + moss * 0.13) * t + micro * 0.035;
      const g = (0.11 + macro * 0.09) * (1 - t) + (0.21 + moss * 0.22) * t + micro * 0.045;
      const b = (0.07 + macro * 0.05) * (1 - t) + (0.06 + moss * 0.06) * t + micro * 0.015;
      const i = (y * size + x) * 4;
      img.data[i] = Math.min(255, Math.round(r * 255));
      img.data[i + 1] = Math.min(255, Math.round(g * 255));
      img.data[i + 2] = Math.min(255, Math.round(b * 255));
      img.data[i + 3] = 255;
      height[y * size + x] = macro * 0.3 + moss * 0.45 + micro * 0.25;
      const occ = Math.round((0.48 + moss * 0.42) * 255);
      aoImg.data[i] = occ;
      aoImg.data[i + 1] = occ;
      aoImg.data[i + 2] = occ;
      aoImg.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  aoCtx.putImageData(aoImg, 0, 0);

  // Scatter crisp fallen maple leaves & pine needles
  const leafCols = ['#7e2313', '#a63418', '#b84b1c', '#5e2816', '#c26920', '#693c19'];
  for (let i = 0; i < 340; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 3 + rand() * 7;
    drawMapleLeaf(ctx, x, y, r, rand() * Math.PI * 2, leafCols[Math.floor(rand() * leafCols.length)]);
  }

  return {
    map: finalizeTexture(colCanvas, true, 1),
    normalMap: finalizeTexture(heightToNormalCanvas(height, size, size, 4.5), false, 1),
    aoMap: finalizeTexture(aoCanvas, false, 1),
  };
}

/**
 * Generates deeply textured volcanic basalt & mossy granite rock textures.
 */
export function createRockTextures(size = 512) {
  const colCanvas = makeCanvas(size);
  const ctx = colCanvas.getContext('2d');
  const height = new Float32Array(size * size);
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const base = fbmTileable(u, v, 4, 5, 63);
      const ridge = 1.0 - Math.abs(fbmTileable(u, v, 8, 4, 97) - 0.5) * 2.0;
      const cracks = Math.pow(ridge, 3.0);
      const pits = fbmTileable(u, v, 24, 2, 131);
      const speckle = hash2(x, y, 211);
      const h = base * 0.52 + (1 - cracks) * 0.24 + pits * 0.14 + speckle * 0.1;
      height[y * size + x] = h;
      const lum = 0.22 + h * 0.34 - cracks * 0.08;
      const warm = fbmTileable(u, v, 6, 3, 41) * 0.05;
      const i = (y * size + x) * 4;
      img.data[i] = Math.max(0, Math.min(255, Math.round((lum + warm) * 255)));
      img.data[i + 1] = Math.max(0, Math.min(255, Math.round((lum + warm * 0.5) * 255)));
      img.data[i + 2] = Math.max(0, Math.min(255, Math.round((lum - warm * 0.1 + 0.02) * 255)));
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: finalizeTexture(colCanvas, true, 1),
    normalMap: finalizeTexture(heightToNormalCanvas(height, size, size, 8.2), false, 1),
  };
}

/**
 * Generates lush velvety moss overlay for triplanar rock blending.
 */
export function createMossOverlayTextures(size = 256) {
  const colCanvas = makeCanvas(size);
  const ctx = colCanvas.getContext('2d');
  const height = new Float32Array(size * size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbmTileable(u, v, 6, 4, 307);
      const tuft = fbmTileable(u, v, 18, 3, 419);
      const fine = hash2(x, y, 409);
      height[y * size + x] = n * 0.45 + tuft * 0.35 + fine * 0.2;
      const i = (y * size + x) * 4;
      img.data[i] = Math.min(255, Math.round((0.10 + n * 0.15 + tuft * 0.08) * 255));
      img.data[i + 1] = Math.min(255, Math.round((0.24 + n * 0.28 + tuft * 0.14) * 255));
      img.data[i + 2] = Math.min(255, Math.round((0.05 + n * 0.07) * 255));
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return {
    map: finalizeTexture(colCanvas, true, 1),
    normalMap: finalizeTexture(heightToNormalCanvas(height, size, size, 6.2), false, 1),
  };
}

/**
 * Generates deep furrowed cedar/maple bark with subtle mossy crevices.
 */
export function createBarkTextures(size = 512) {
  const colCanvas = makeCanvas(size);
  const ctx = colCanvas.getContext('2d');
  const height = new Float32Array(size * size);
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const warp = fbmTileable(u * 2.0, v * 0.5, 4, 4, 71);
      const furrow = Math.sin(u * Math.PI * 36 + warp * 7.2) * 0.5 + 0.5;
      const cross = fbmTileable(u, v, 14, 3, 88);
      const moss = Math.max(0, fbmTileable(u, v, 5, 4, 151) - 0.54) * 2.2;
      const h = furrow * 0.62 + warp * 0.22 + cross * 0.16;
      height[y * size + x] = h;
      const i = (y * size + x) * 4;
      const br = 0.12 + h * 0.19;
      const bg = 0.09 + h * 0.13;
      const bb = 0.07 + h * 0.09;
      const m = Math.min(0.62, moss * (1.0 - furrow * 0.5));
      img.data[i] = Math.min(255, Math.round((br * (1 - m) + 0.12 * m) * 255));
      img.data[i + 1] = Math.min(255, Math.round((bg * (1 - m) + 0.26 * m) * 255));
      img.data[i + 2] = Math.min(255, Math.round((bb * (1 - m) + 0.07 * m) * 255));
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return {
    map: finalizeTexture(colCanvas, true, 1),
    normalMap: finalizeTexture(heightToNormalCanvas(height, size, size, 8.5), false, 1),
  };
}

/**
 * Draws a natural slender Japanese maple leaf (Acer palmatum) with delicate stem & vein.
 */
function drawMapleLeaf(ctx, x, y, radius, rotation, color, veinColor = null) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.fillStyle = color;
  ctx.beginPath();
  const lobes = 7;
  for (let i = 0; i < lobes; i++) {
    const a = -Math.PI * 0.86 + (i / (lobes - 1)) * Math.PI * 1.72;
    const len = radius * (i === 3 ? 1.22 : i === 2 || i === 4 ? 1.02 : i === 1 || i === 5 ? 0.78 : 0.48);
    const tipX = Math.cos(a) * len;
    const tipY = Math.sin(a) * len;
    if (i === 0) ctx.moveTo(0, radius * 0.16);
    ctx.quadraticCurveTo(
      Math.cos(a - 0.11) * len * 0.56,
      Math.sin(a - 0.11) * len * 0.56,
      tipX,
      tipY
    );
    const valleyA = a + Math.PI * 0.145;
    ctx.quadraticCurveTo(
      Math.cos(a + 0.09) * len * 0.54,
      Math.sin(a + 0.09) * len * 0.54,
      Math.cos(valleyA) * radius * 0.2,
      Math.sin(valleyA) * radius * 0.2
    );
  }
  ctx.closePath();
  ctx.fill();

  if (veinColor) {
    ctx.strokeStyle = veinColor;
    ctx.lineWidth = Math.max(0.7, radius * 0.045);
    ctx.beginPath();
    for (let i = 0; i < lobes; i++) {
      const a = -Math.PI * 0.86 + (i / (lobes - 1)) * Math.PI * 1.72;
      const len = radius * (i === 3 ? 0.92 : i === 2 || i === 4 ? 0.78 : i === 1 || i === 5 ? 0.58 : 0.36);
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Generates a single crisp Japanese maple leaf texture for drifting on the pond surface!
 */
export function createSingleMapleLeafTexture(size = 128, color = '#c4321a') {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  drawMapleLeaf(ctx, size * 0.5, size * 0.52, size * 0.34, -Math.PI * 0.5, color, 'rgba(60, 14, 6, 0.45)');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates high-resolution botanical Japanese maple foliage branchlet spray (512×512).
 * Dense small overlapping leaves with realistic interior shading & delicate twig forks.
 */
export function createMapleClusterTexture(size = 512, palette = 'crimson') {
  const rand = createRng(palette === 'crimson' ? 3311 : palette === 'amber' ? 7723 : 5501);
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const deepColors = palette === 'crimson'
    ? ['#5c0f0e', '#7a1714', '#922019']
    : palette === 'amber'
      ? ['#783210', '#964415', '#b05619']
      : ['#1c3c1b', '#265222', '#316428'];
  const midColors = palette === 'crimson'
    ? ['#a8261a', '#c2341e', '#d14424']
    : palette === 'amber'
      ? ['#c9671b', '#da7f22', '#e49626']
      : ['#3c7630', '#488835', '#55963a'];
  const tipColors = palette === 'crimson'
    ? ['#de5228', '#ea6932']
    : palette === 'amber'
      ? ['#edb032', '#f4c549']
      : ['#6ca942', '#7db74c'];

  // Organic forked woody twigs
  ctx.strokeStyle = 'rgba(54, 30, 20, 0.92)';
  ctx.lineCap = 'round';
  const drawTwig = (x0, y0, ang, len, width) => {
    const x1 = x0 + Math.cos(ang) * len;
    const y1 = y0 + Math.sin(ang) * len;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    return [x1, y1];
  };
  const [mx, my] = drawTwig(size * 0.5, size * 0.88, -Math.PI * 0.5, size * 0.34, 4.5);
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI * 0.92 + (i / 5) * Math.PI * 0.84;
    drawTwig(mx, my + (i % 2) * 32, a, size * (0.2 + rand() * 0.14), 2.5);
  }

  // Layer 1: deep inner shadow leaves
  for (let i = 0; i < 48; i++) {
    const r = Math.pow(rand(), 0.72) * size * 0.34;
    const theta = rand() * Math.PI * 2;
    const x = size * 0.5 + Math.cos(theta) * r;
    const y = size * 0.48 + Math.sin(theta) * r * 0.88;
    const leafSize = 18 + rand() * 18;
    drawMapleLeaf(ctx, x, y, leafSize, rand() * Math.PI * 2, deepColors[Math.floor(rand() * deepColors.length)]);
  }
  // Layer 2: mid canopy leaves with fine veins
  for (let i = 0; i < 56; i++) {
    const r = Math.pow(rand(), 0.62) * size * 0.4;
    const theta = rand() * Math.PI * 2;
    const x = size * 0.5 + Math.cos(theta) * r;
    const y = size * 0.48 + Math.sin(theta) * r * 0.9;
    const leafSize = 15 + rand() * 19;
    drawMapleLeaf(ctx, x, y, leafSize, rand() * Math.PI * 2, midColors[Math.floor(rand() * midColors.length)], 'rgba(40,12,6,0.28)');
  }
  // Layer 3: smaller sunlit rim leaves
  for (let i = 0; i < 36; i++) {
    const r = (0.14 + rand() * 0.31) * size;
    const theta = rand() * Math.PI * 2;
    const x = size * 0.5 + Math.cos(theta) * r;
    const y = size * 0.45 + Math.sin(theta) * r * 0.9;
    const leafSize = 12 + rand() * 15;
    drawMapleLeaf(ctx, x, y, leafSize, rand() * Math.PI * 2, tipColors[Math.floor(rand() * tipColors.length)], 'rgba(255,220,170,0.22)');
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates dense evergreen mountain cedar needle bough spray (512×512).
 */
export function createCedarSprigTexture(size = 512) {
  const rand = createRng(99173);
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const greens = ['#152c1b', '#1c3b22', '#244a27', '#2d5d2d', '#397034', '#1a3620', '#447d3a'];
  ctx.strokeStyle = '#312116';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.9);
  ctx.lineTo(size * 0.5, size * 0.14);
  ctx.stroke();

  for (let i = 0; i < 420; i++) {
    const t = rand();
    const spread = 0.24 + 0.36 * Math.sin(t * Math.PI);
    const cx = size * 0.5 + (rand() - 0.5) * size * spread;
    const cy = size * (0.12 + t * 0.74);
    const len = 18 + rand() * 34;
    const ang = -Math.PI * 0.5 + (rand() - 0.5) * 2.4;
    ctx.strokeStyle = greens[Math.floor(rand() * greens.length)];
    ctx.lineWidth = 3.2 + rand() * 3.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates radial-veined waxy lotus lily pad albedo + normal maps.
 */
export function createLotusPadTextures(size = 512) {
  const col = makeCanvas(size);
  const ctx = col.getContext('2d');
  const height = new Float32Array(size * size);
  const cx = size * 0.5;
  const cy = size * 0.5;
  const maxR = size * 0.49;

  const grad = ctx.createRadialGradient(cx, cy, size * 0.02, cx, cy, maxR);
  grad.addColorStop(0, '#5a8b42');
  grad.addColorStop(0.28, '#3f7234');
  grad.addColorStop(0.84, '#2f5c2b');
  grad.addColorStop(0.96, '#486032');
  grad.addColorStop(1, '#584426');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle blotches for organic aging
  const rand = createRng(7012);
  for (let i = 0; i < 65; i++) {
    const r = rand() * maxR * 0.92;
    const a = rand() * Math.PI * 2;
    const br = 8 + rand() * 26;
    ctx.fillStyle = rand() > 0.35 ? 'rgba(96, 138, 66, 0.16)' : 'rgba(84, 62, 28, 0.18)';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, br, 0, Math.PI * 2);
    ctx.fill();
  }

  // Radial botanical veins
  ctx.strokeStyle = 'rgba(138, 174, 96, 0.48)';
  ctx.lineCap = 'round';
  const veinCount = 24;
  for (let i = 0; i < veinCount; i++) {
    const a = (i / veinCount) * Math.PI * 2;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    const mx = cx + Math.cos(a + 0.04) * maxR * 0.56;
    const my = cy + Math.sin(a + 0.04) * maxR * 0.56;
    ctx.quadraticCurveTo(mx, my, cx + Math.cos(a) * maxR * 0.96, cy + Math.sin(a) * maxR * 0.96);
    ctx.stroke();

    // Forked outer veinlet
    ctx.lineWidth = 1.4;
    for (const sgn of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.lineTo(cx + Math.cos(a + sgn * 0.12) * maxR * 0.94, cy + Math.sin(a + sgn * 0.12) * maxR * 0.94);
      ctx.stroke();
    }
  }

  // Central stem dimple
  ctx.fillStyle = '#9db466';
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.025, 0, Math.PI * 2);
  ctx.fill();

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - cx) / maxR;
      const dy = (y - cy) / maxR;
      const d = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);
      const rib = Math.pow(Math.abs(Math.cos(a * veinCount * 0.5)), 6.0) * (1 - d * 0.45);
      const ruffle = Math.sin(a * 14.0) * 0.08 * d * d;
      height[y * size + x] = rib * 0.42 + ruffle + hash2(x, y, 71) * 0.06;
    }
  }

  const map = new THREE.CanvasTexture(col);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const normalMap = new THREE.CanvasTexture(heightToNormalCanvas(height, size, size, 3.8));
  return { map, normalMap };
}

/**
 * Generates weathered cedar wood grain texture for bridge/pier.
 */
export function createWoodTextures(size = 512) {
  const col = makeCanvas(size);
  const ctx = col.getContext('2d');
  const height = new Float32Array(size * size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const warp = fbmTileable(u, v, 3, 4, 19);
      const grain = Math.sin(v * Math.PI * 28 + warp * 9.0) * 0.5 + 0.5;
      const fine = hash2(x, y, 31) * 0.12;
      const h = grain * 0.62 + warp * 0.26 + fine;
      height[y * size + x] = h;
      const i = (y * size + x) * 4;
      img.data[i] = Math.min(255, Math.round((0.18 + h * 0.22) * 255));
      img.data[i + 1] = Math.min(255, Math.round((0.13 + h * 0.16) * 255));
      img.data[i + 2] = Math.min(255, Math.round((0.09 + h * 0.11) * 255));
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return {
    map: finalizeTexture(col, true, 1),
    normalMap: finalizeTexture(heightToNormalCanvas(height, size, size, 4.6), false, 1),
  };
}

/**
 * Generates handcrafted Japanese sea-glass / lacquered ceramic fishing float texture.
 */
export function createFloatOrbTextures() {
  const sizeW = 1024;
  const sizeH = 512;
  const col = makeCanvas(sizeW, sizeH);
  const g = col.getContext('2d');

  // Rich vermilion-lacquer & cream ceramic bands with antique gold trim
  const bg = g.createLinearGradient(0, 0, 0, sizeH);
  bg.addColorStop(0, '#9c220d');
  bg.addColorStop(0.5, '#c83416');
  bg.addColorStop(1, '#7a1909');
  g.fillStyle = bg;
  g.fillRect(0, 0, sizeW, sizeH);

  // Subtle woven twine diamond sheen
  g.strokeStyle = 'rgba(255, 224, 165, 0.14)';
  g.lineWidth = 2;
  for (let i = -sizeH; i < sizeW + sizeH; i += 48) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + sizeH * 0.5, sizeH);
    g.stroke();
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i - sizeH * 0.5, sizeH);
    g.stroke();
  }

  g.fillStyle = '#f5ead0';
  g.fillRect(0, 206, sizeW, 98);
  g.fillStyle = '#113c40';
  g.fillRect(0, 214, sizeW, 4);
  g.fillRect(0, 292, sizeW, 4);
  g.fillStyle = '#dfa84a';
  g.fillRect(0, 201, sizeW, 5);
  g.fillRect(0, 304, sizeW, 5);
  g.fillRect(0, 0, sizeW, 14);
  g.fillRect(0, sizeH - 14, sizeW, 14);

  const bump = makeCanvas(sizeW, sizeH);
  const b = bump.getContext('2d');
  b.fillStyle = '#808080';
  b.fillRect(0, 0, sizeW, sizeH);
  const rand = createRng(4049);
  for (let i = 0; i < 650; i++) {
    const x = rand() * sizeW;
    const y = rand() * sizeH * 0.72;
    const r = 1.0 + Math.pow(rand(), 2.8) * 4.5;
    const grad = b.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.55, '#d0d0d0');
    grad.addColorStop(1, '#808080');
    b.fillStyle = grad;
    b.beginPath();
    b.ellipse(x, y, r, r * 1.15, 0, 0, Math.PI * 2);
    b.fill();
  }

  const map = new THREE.CanvasTexture(col);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const bumpMap = new THREE.CanvasTexture(bump);
  return { map, bumpMap };
}

/**
 * Generates high-resolution anatomical koi fish textures (1024×512) with
 * imbricated overlapping diamond scales, normal map, gill shadows, and vivid markings!
 */
export function createKoiTextures(variety = 'kohaku') {
  const w = 1024;
  const h = 512;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const scaleHeight = new Float32Array(w * h);

  // Base pearl-ivory / deep yamabuki gold / charcoal skin
  // UV convention: u = 0 (tail) -> 1 (nose), v = 0 (belly) -> 0.5 (dorsal spine) -> 1 (belly)
  if (variety === 'ogon') {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#c85806');
    grad.addColorStop(0.32, '#eb7b0c');
    grad.addColorStop(0.5, '#f79c18');
    grad.addColorStop(0.68, '#eb7b0c');
    grad.addColorStop(1, '#c85806');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (variety === 'showa') {
    ctx.fillStyle = '#1b1a20';
    ctx.fillRect(0, 0, w, h);
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#e3dac8');
    grad.addColorStop(0.5, '#fbf7ee');
    grad.addColorStop(1, '#e3dac8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  const rand = createRng(variety === 'kohaku' ? 1234 : variety === 'sanke' ? 5678 : variety === 'showa' ? 9101 : 4242);

  // Organic flowing markings centered across the dorsal back (v = 0.5)
  const paintBlotch = (cx, cy, rx, ry, color, soft = false) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((rand() - 0.5) * 0.6);
    if (soft) {
      const g = ctx.createRadialGradient(0, 0, rx * 0.35, 0, 0, Math.max(rx, ry));
      g.addColorStop(0, color);
      g.addColorStop(0.82, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = color;
    }
    ctx.beginPath();
    const pts = 18;
    for (let i = 0; i <= pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const wob = 1.0 + 0.16 * Math.sin(a * 3 + cx) + 0.1 * Math.cos(a * 5 - cy);
      const px = Math.cos(a) * rx * wob;
      const py = Math.sin(a) * ry * wob;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  if (variety === 'showa') {
    paintBlotch(w * 0.25, h * 0.5, 110, 145, '#f4efe2', true);
    paintBlotch(w * 0.58, h * 0.5, 145, 165, '#d63316', true);
    paintBlotch(w * 0.85, h * 0.5, 100, 130, '#e33b18', true);
    paintBlotch(w * 0.43, h * 0.42, 70, 88, '#f4efe2', true);
    paintBlotch(w * 0.72, h * 0.56, 75, 92, '#18171d', true);
  } else if (variety === 'kohaku') {
    paintBlotch(w * 0.86, h * 0.5, 98, 128, '#e33412', false);
    paintBlotch(w * 0.58, h * 0.49, 148, 168, '#d92f12', false);
    paintBlotch(w * 0.30, h * 0.52, 112, 132, '#e63a14', false);
  } else if (variety === 'sanke') {
    paintBlotch(w * 0.84, h * 0.5, 92, 122, '#e33814', false);
    paintBlotch(w * 0.56, h * 0.48, 140, 155, '#da3112', false);
    paintBlotch(w * 0.28, h * 0.5, 95, 115, '#e33b15', false);
    paintBlotch(w * 0.68, h * 0.60, 48, 56, '#1a1920', true);
    paintBlotch(w * 0.44, h * 0.38, 44, 52, '#1a1920', true);
    paintBlotch(w * 0.22, h * 0.55, 42, 48, '#1a1920', true);
  } else if (variety === 'ogon') {
    // Subtle metallic deep amber dorsal highlight & shimmering gold scales
    paintBlotch(w * 0.55, h * 0.5, 290, 95, 'rgba(182, 68, 6, 0.35)', true);
    paintBlotch(w * 0.84, h * 0.5, 95, 100, 'rgba(196, 74, 8, 0.35)', true);
  }

  // Draw crisp overlapping diamond koi scales on body (u < 0.78 keeps head smooth!)
  const cols = 30;
  const rowCount = 16;
  const cellW = (w * 0.76) / cols;
  const cellH = h / rowCount;
  ctx.lineWidth = 1.6;
  for (let r = -1; r <= rowCount; r++) {
    for (let c = 0; c <= cols; c++) {
      const ox = c * cellW + (r % 2) * cellW * 0.5;
      const oy = r * cellH;
      if (ox > w * 0.76) continue;
      // Dark scale pocket edge (fades naturally near head & tail)
      const headFade = Math.min(1, (w * 0.76 - ox) / 90);
      ctx.strokeStyle = variety === 'showa'
        ? `rgba(255,235,200,${0.09 * headFade})`
        : `rgba(45,25,12,${0.14 * headFade})`;
      ctx.beginPath();
      ctx.arc(ox, oy, cellH * 0.56, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();

      // Subtle iridescent pearl edge glint inside scale
      ctx.strokeStyle = `rgba(255,248,225,${(variety === 'ogon' ? 0.28 : 0.14) * headFade})`;
      ctx.beginPath();
      ctx.arc(ox - 2.2, oy, cellH * 0.42, -Math.PI * 0.36, Math.PI * 0.36);
      ctx.stroke();
    }
  }

  // Subtle gill operculum shadow crease around u = 0.78
  ctx.strokeStyle = 'rgba(30, 18, 12, 0.38)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(w * 0.71, h * 0.5, h * 0.38, -0.75, 0.75);
  ctx.stroke();

  // Fill procedural imbricated scale heightfield for crisp wet normal-map glints
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w;
      if (u > 0.76) {
        scaleHeight[y * w + x] = 0.15;
        continue;
      }
      const gy = y / cellH;
      const row = Math.floor(gy);
      const gx = x / cellW - (row % 2) * 0.5;
      const fx = gx - Math.floor(gx) - 0.5;
      const fy = gy - row - 0.5;
      const d = Math.hypot(fx * 1.15, fy);
      const fade = Math.min(1, (0.76 - u) * 6.0);
      scaleHeight[y * w + x] = Math.max(0, 1.0 - d * 1.65) * 0.65 * fade;
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const normalMap = new THREE.CanvasTexture(heightToNormalCanvas(scaleHeight, w, h, 3.8));
  return { map, normalMap };
}

/**
 * Generates delicate semi-transparent striated koi fin texture (rays + ruffled edge).
 */
export function createKoiFinTexture(tint = 'white') {
  const size = 256;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const baseColor = tint === 'gold' ? 'rgba(248, 178, 56,' : 'rgba(252, 245, 232,';
  const rayColor = tint === 'gold' ? 'rgba(195, 112, 18,' : 'rgba(205, 188, 165,';

  const grad = ctx.createRadialGradient(size * 0.5, size * 0.9, 6, size * 0.5, size * 0.45, size * 0.6);
  grad.addColorStop(0, `${baseColor} 0.92)`);
  grad.addColorStop(0.65, `${baseColor} 0.62)`);
  grad.addColorStop(1, `${baseColor} 0.08)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Delicate fan rays radiating from fin root
  ctx.lineCap = 'round';
  for (let i = 0; i < 24; i++) {
    const f = i / 23;
    const ang = -Math.PI * 0.88 + f * Math.PI * 0.76;
    ctx.strokeStyle = `${rayColor} ${0.42 + (i % 2) * 0.16})`;
    ctx.lineWidth = i % 3 === 0 ? 2.4 : 1.3;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.94);
    ctx.quadraticCurveTo(
      size * 0.5 + Math.cos(ang) * size * 0.42,
      size * 0.94 + Math.sin(ang) * size * 0.42,
      size * 0.5 + Math.cos(ang + (f - 0.5) * 0.06) * size * 0.88,
      size * 0.94 + Math.sin(ang) * size * 0.88
    );
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates an organic vertical-veined reed/sedge blade texture (dark earthy root -> sunlit tip).
 */
export function createReedBladeTexture() {
  const w = 64;
  const h = 256;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, h, 0, 0);
  grad.addColorStop(0, '#1e2c14');
  grad.addColorStop(0.28, '#365622');
  grad.addColorStop(0.72, '#5a8132');
  grad.addColorStop(0.92, '#8da046');
  grad.addColorStop(1, '#a99d56');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Fine parallel longitudinal leaf veins
  ctx.strokeStyle = 'rgba(20, 36, 12, 0.25)';
  ctx.lineWidth = 1.5;
  for (let x = 6; x < w; x += 6) {
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.lineTo(x, 0);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(215, 232, 140, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h);
  ctx.lineTo(w * 0.5, 0);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a delicate botanical Japanese forest fern frond alpha texture.
 */
export function createFernFrondTexture(size = 256) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // Central rachis stem
  ctx.strokeStyle = '#334f20';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.96);
  ctx.lineTo(size * 0.5, size * 0.06);
  ctx.stroke();

  // Paired pinnae leaflets tapering gracefully toward tip & base
  const pairs = 15;
  for (let i = 0; i < pairs; i++) {
    const f = i / (pairs - 1);
    const y = size * (0.9 - f * 0.8);
    const env = Math.sin(Math.pow(Math.max(0.02, f), 0.72) * Math.PI * 0.94);
    const len = size * (0.06 + 0.36 * env);
    const hueShift = Math.round(f * 26);
    const col = `rgb(${44 + hueShift}, ${86 + hueShift}, ${28 + Math.round(f * 10)})`;
    for (const sgn of [-1, 1]) {
      ctx.save();
      ctx.translate(size * 0.5, y);
      ctx.rotate(sgn * (-0.32 + f * 0.14));
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(sgn * len * 0.45, -10 * env, sgn * len, -2 * env);
      ctx.quadraticCurveTo(sgn * len * 0.5, 9 * env, 0, 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates warm handmade Japanese washi fiber paper texture for the floating lantern.
 */
export function createWashiPaperTexture(size = 256) {
  const rand = createRng(2027);
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0, '#fff2cf');
  g.addColorStop(0.55, '#ffe0a2');
  g.addColorStop(1, '#f4c078');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Organic kozo paper fibers
  for (let i = 0; i < 220; i++) {
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(255,250,235,0.28)' : 'rgba(180,120,60,0.12)';
    ctx.lineWidth = 0.8 + rand() * 1.4;
    const x = rand() * size;
    const y = rand() * size;
    const a = rand() * Math.PI * 2;
    const l = 10 + rand() * 26;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }

  // Subtle cedar kumiko lattice trim lines
  ctx.strokeStyle = 'rgba(72, 42, 22, 0.55)';
  ctx.lineWidth = 5;
  ctx.strokeRect(2, 2, size - 4, size - 4);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, 0);
  ctx.lineTo(size * 0.5, size);
  ctx.moveTo(0, size * 0.5);
  ctx.lineTo(size, size * 0.5);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
