const LAYERS = [
  ['bed', 'Transmission', 'Light passes through the surface to reveal pebbles and koi.',
    'M2 7q2.5-2 5 0t5 0t5 0t5 0M2 20h20M3 20a6 6 0 0 1 12 0m0-2q4-7 6 2'],
  ['depth', 'Absorption', 'Red fades faster than green and blue with depth (Beer-Lambert).',
    'M2 4h20M5 8v4m7-4v8m7-8v12M5 15v.4m7 3.6v.4m7 3v.1'],
  ['reflection', 'Planar Reflections', 'Oblique-clipped mirrored camera reflects maples, lantern, and sky.',
    'M2 12h20M4 9l5-6 4 5 3-3 4 4M4 15l5 6 4-5 3 3 4-4'],
  ['fresnel', 'Fresnel Effect', 'Grazing angles mirror the sky; looking straight down shows the bed.',
    'M2 19h20M2 11l10 5 10-5M12 3v2m0 3v2m0 3v2M17 10l5 1-2 4'],
  ['waves', 'Wave Displacement', '9-point Laplacian heightfield solver deforms crests and wakes.',
    'M2 12q4 0 6-6t6 0 8 6M2 18q3 1 6-2t6 0 8 2'],
  ['refraction', 'Refraction', 'Moving slopes bend your view of submerged rocks and swimming koi.',
    'M2 10q5-2 10 0t10 0M4 2l8 8 3 12M12 10l2 2m3 3 1 1m3 3 .5.5'],
  ['caustics', 'Caustics', 'Warped dual Voronoi edges mimic sunlight focused on the pond floor.',
    'M2 5l6 6-5 7m5-7 7-3 5-6m-5 6 3 7 4 2m-4-2-6 7m-4-11 4 11m3-14-5-6'],
  ['micro', 'Surface Normals', 'Fine capillary noise bends light without adding extra triangles.',
    'M2 6q2-2 5 0t5 0t5 0t5 0M5 12q2-2 5 0t5 0t5 0M2 18q2-2 5 0t5 0t5 0t5 0'],
  ['meniscus', 'Meniscus Curve', 'Water curves gently around the floating lotus lantern and stepping stones.',
    'M2 14h4c2 0 3-4 6-4s4 4 6 4h4M12 5v4'],
  ['glints', 'Specular & Shafts', 'Sunlight glints on ripples plus volumetric rays through trees.',
    'M10 3q0 8-8 8 8 0 8 9 0-9 8-9-8 0-8-8zM19 2v5m-2.5-2.5h5'],
  ['foam', 'Foam', 'Cellular air bubble islands linger along wakes and breaking crests.',
    'M2 17q3-2 5 0t5 0t5 0t5 0M3 16a4 4 0 0 1 6-5 5 5 0 0 1 10 0 3 3 0 0 1 2 5'],
  ['spray', 'Sheets & Spray', 'Tearing ballistic water sheets break apart into landing droplets.',
    'M2 19h5Q7 10 3 9q6 0 9 6 3-6 9-6-4 1-4 10h5M7 5v.7M13 2v1M18 5v.7'],
];

const DEFAULT_TITLE = ['Maple & Koi Pond', 'Drag to orbit · Tap water to splash · Drag the lantern'];
const FLAT_STAGE = ['Flat water plane', 'Starting with an unshaded blue surface before adding effects.'];
const INTRO_SECONDS = 1.6;
const STEP_SECONDS = 2.45;
const BLEND_SECONDS = 0.25;
const IMPACTS = { waves: 0.4, refraction: 1.0, foam: 1.0, spray: 0.35 };

export function createBreakdown(pondScene, onStep, disturb) {
  const uniforms = pondScene.layers;
  const panel = document.getElementById('inspector');
  const toggleBtn = document.getElementById('toggle-panel');
  const rowsEl = document.getElementById('layer-rows');
  const allBtn = document.getElementById('btn-all');
  const tourBtn = document.getElementById('btn-tour');
  const tourIcon = document.getElementById('tour-icon');
  const titleEl = document.getElementById('stage-title');
  const descEl = document.getElementById('stage-desc');
  const solverNote = document.getElementById('solver-note');

  solverNote.textContent = pondScene.gpu
    ? 'Wave Solver: GPU Float Ping-Pong (225×225)'
    : 'Wave Solver: CPU 9-Point Stencil (225×225)';

  // Wire tuning sliders
  const slClarity = document.getElementById('sl-clarity');
  const slCaustics = document.getElementById('sl-caustics');
  const slDamping = document.getElementById('sl-damping');

  slClarity.oninput = () => { pondScene.params.clarity.value = parseFloat(slClarity.value); };
  slCaustics.oninput = () => { pondScene.params.causticStrength.value = parseFloat(slCaustics.value); };
  slDamping.oninput = () => { pondScene.surface.setPersistence(parseFloat(slDamping.value)); };
  pondScene.surface.setPersistence(parseFloat(slDamping.value));

  toggleBtn.onclick = () => {
    const open = !panel.classList.contains('open');
    panel.classList.toggle('open', open);
    toggleBtn.setAttribute('aria-expanded', String(open));
  };

  if (window.innerWidth < 720) {
    panel.classList.remove('open');
    toggleBtn.setAttribute('aria-expanded', 'false');
  }

  const controls = new Map();
  let stage = null;
  let running = false;
  let elapsed = 0;
  let replay = false;
  let blending = false;

  for (const [key, label, detail, path] of LAYERS) {
    const row = document.createElement('label');
    row.className = 'layer-row';
    row.title = detail;

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(svg.namespaceURI, 'path');
    p.setAttribute('d', path);
    svg.append(p);

    const span = document.createElement('span');
    span.textContent = label;

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = `layer-${key}`;
    input.checked = true;
    input.setAttribute('aria-description', detail);
    input.onchange = () => {
      if (stage !== null) finish();
      sync();
      if (input.checked && key in IMPACTS) disturb(key);
    };

    row.append(svg, span, input);
    rowsEl.append(row);
    controls.set(key, input);
  }

  function sync() {
    for (const [key, input] of controls) {
      const parent = key === 'fresnel' ? 'reflection'
        : ['depth', 'caustics', 'refraction'].includes(key) ? 'bed' : null;
      input.disabled = !!parent && !controls.get(parent).checked;
      input.parentElement.classList.toggle('current', stage !== null && stage >= 0 && key === LAYERS[stage][0]);
    }
    allBtn.textContent = [...controls.values()].every((i) => i.checked) ? 'Hide all' : 'Show all';
    blending = true;
  }

  function selectThrough(index) {
    LAYERS.forEach(([key], i) => { controls.get(key).checked = i <= index; });
    sync();
  }

  allBtn.onclick = () => {
    const hide = [...controls.values()].every((i) => i.checked);
    finish();
    selectThrough(hide ? -1 : LAYERS.length - 1);
  };

  function caption(title, desc) {
    titleEl.textContent = title;
    descEl.textContent = desc;
  }

  function showStage(index) {
    elapsed = 0;
    stage = index;
    selectThrough(index);
    if (stage < 0) {
      caption(...FLAT_STAGE);
      onStep('flat');
    } else {
      const [key, label, detail] = LAYERS[stage];
      caption(label, detail);
      onStep(key);
    }
  }

  function setPlaying(active) {
    running = active;
    tourBtn.querySelector('span').textContent = running ? 'Pause breakdown'
      : stage !== null ? 'Resume breakdown' : replay ? 'Replay breakdown' : 'Play breakdown';
    tourIcon.setAttribute('d', running
      ? 'M4 3h4v14H4z M12 3h4v14h-4z'
      : 'M5 3.5L16 10 5 16.5Z');
  }

  function finish() {
    stage = null;
    caption(...DEFAULT_TITLE);
    setPlaying(false);
    sync();
  }

  tourBtn.onclick = () => {
    if (stage === null) showStage(-1);
    setPlaying(!running);
  };

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && stage !== null) finish();
  });

  sync();

  return function update(seconds) {
    if (running) {
      const prev = elapsed;
      elapsed += seconds;
      if (stage >= 0) {
        const key = LAYERS[stage][0];
        const hitAt = IMPACTS[key];
        if (hitAt !== undefined && prev < hitAt && elapsed >= hitAt) disturb(key);
      }
      if (elapsed >= (stage < 0 ? INTRO_SECONDS : STEP_SECONDS)) {
        if (stage === LAYERS.length - 1) {
          replay = true;
          finish();
        } else {
          showStage(stage + 1);
        }
      }
    }
    if (!blending) return false;
    blending = false;
    const delta = seconds / BLEND_SECONDS;
    for (const [key, input] of controls) {
      const strength = key === 'bed' && !controls.get('depth').checked ? 0.78 : 1;
      const target = input.checked && !input.disabled ? strength : 0;
      const val = uniforms[key].value;
      if (val === target) continue;
      uniforms[key].value = val < target ? Math.min(target, val + delta) : Math.max(target, val - delta);
      if (uniforms[key].value !== target) blending = true;
    }
    return true;
  };
}
