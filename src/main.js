import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { createSky, LIGHTING_PRESETS } from './sky.js';
import { buildTerrainAndRocks, ground } from './terrain.js';
import { buildScenery, buildFloatingLotusLantern } from './scenery.js';
import { createPondFauna } from './fauna.js';
import { createKoiSchool } from './koi.js';
import { createPond } from './pond.js';
import { createBreakdown } from './breakdown.js';
import { createPondAudio } from './audio.js';

const params = new URLSearchParams(location.search);
const app = document.getElementById('app');
const canvas = document.getElementById('pond-canvas');

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.05, 90);
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  powerPreference: 'high-performance',
});
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = LIGHTING_PRESETS.morning.exposure;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;

const gl = renderer.getContext();
const dbg = gl.getExtension('WEBGL_debug_renderer_info');
const glRendererName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
const isSoftwareGL = /swiftshader|llvmpipe|software/i.test(glRendererName);

const controls = new OrbitControls(camera, canvas);
controls.enablePan = false;
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 1.25;
controls.maxDistance = 6.8;
controls.maxPolarAngle = Math.PI * 0.468;
controls.minPolarAngle = 0.06;
controls.rotateSpeed = 0.5;
controls.zoomSpeed = 0.65;

const sky = createSky(renderer, 'morning');
scene.add(sky.mesh);
const shaftTintUniform = { value: LIGHTING_PRESETS.morning.shaftTint.clone() };
const breeze = { value: 0 };

const key = new THREE.DirectionalLight(LIGHTING_PRESETS.morning.sunColor, LIGHTING_PRESETS.morning.sunIntensity);
key.position.copy(LIGHTING_PRESETS.morning.sunDir).multiplyScalar(16);
key.castShadow = true;
Object.assign(key.shadow.camera, { left: -7.5, right: 7.5, top: 7.5, bottom: -7.5, near: 1, far: 40 });
key.shadow.camera.updateProjectionMatrix();
key.shadow.mapSize.set(isSoftwareGL ? 1024 : 2048, isSoftwareGL ? 1024 : 2048);
key.shadow.bias = -0.00055;
key.shadow.normalBias = 0.035;
scene.add(key);

const hemi = new THREE.HemisphereLight(
  LIGHTING_PRESETS.morning.hemiSky,
  LIGHTING_PRESETS.morning.hemiGround,
  LIGHTING_PRESETS.morning.hemiIntensity
);
scene.add(hemi);
scene.fog = new THREE.FogExp2(LIGHTING_PRESETS.morning.fogColor, LIGHTING_PRESETS.morning.fogDensity);

// Handcrafted sculpted floating lotus blossom candle lantern
const lanternFloat = buildFloatingLotusLantern();
lanternFloat.position.set(0.18, 0.25, 0.12);
scene.add(lanternFloat);

const audio = createPondAudio();
const audioBtn = document.getElementById('btn-audio');
const volumeSlider = document.getElementById('sl-volume');
audioBtn.onclick = () => {
  const on = audio.setEnabled(!audio.isEnabled());
  audioBtn.setAttribute('aria-pressed', String(on));
  audioBtn.textContent = on ? 'Sound On' : 'Sound Off';
};
volumeSlider.oninput = () => audio.setVolume(parseFloat(volumeSlider.value));

async function init() {
  // Load real CC0 1k autumn forest HDRI, PBR terrain + scanned rocks, and scanned fern/moss scenery in parallel!
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const [hdrTex, , scenery] = await Promise.all([
    new RGBELoader().loadAsync(`${import.meta.env.BASE_URL}assets/autumn_forest_04_1k.hdr').catch(() => null),
    buildTerrainAndRocks(scene),
    buildScenery(scene, breeze, sky.uniforms.sunDir),
  ]);

  let realEnv = null;
  if (hdrTex) {
    hdrTex.mapping = THREE.EquirectangularReflectionMapping;
    realEnv = pmrem.fromEquirectangular(hdrTex).texture;
    scene.environment = realEnv;
    scene.environmentIntensity = 0.68;
    hdrTex.dispose();
  } else {
    scene.environment = sky.bakeEnv();
    scene.environmentIntensity = LIGHTING_PRESETS.morning.envIntensity;
  }

  const fauna = createPondFauna(scene, scenery.lilyPads);
  const koi = createKoiSchool(scene, (panic) => audio.playKoiStartle(panic));
  const pondScene = createPond(scene, lanternFloat, key, breeze, renderer, sky.uniforms.sunDir, shaftTintUniform, params.get('solver') || 'auto');

  function triggerSplashAll(x, z, power = 1.0) {
    pondScene.impact(x, z, power);
    koi.notifySplash(x, z, power);
    audio.playSplash(power);
  }

  const viewButtons = document.querySelectorAll('.camera-bar button');
  const moodButtons = document.querySelectorAll('.mood-bar button[data-mood]');
  let autoCam = true;
  let viewMode = 0;
  let transition = null;
  let aperture = 0.45;
  let time = 0;
  let frame = 0;
  let held = null;
  let drag = null;
  let followingTour = false;
  const dt = 1 / 60;

  function applyMood(moodKey) {
    const p = LIGHTING_PRESETS[moodKey];
    if (!p) return;
    key.color.copy(p.sunColor);
    key.intensity = p.sunIntensity;
    key.position.copy(p.sunDir).multiplyScalar(16);
    hemi.color.copy(p.hemiSky);
    hemi.groundColor.copy(p.hemiGround);
    hemi.intensity = p.hemiIntensity;
    scene.fog.color.copy(p.fogColor);
    scene.fog.density = p.fogDensity;
    sky.applyPreset(moodKey);
    scene.environment = realEnv ?? sky.bakeEnv();
    scene.environmentIntensity = moodKey === 'golden' ? 0.68 : moodKey === 'noon' ? 0.92 : 0.78;
    renderer.toneMappingExposure = p.exposure + 0.03;
    shaftTintUniform.value.copy(p.shaftTint);
    scenery.setLanternGlow(p.lanternGlow);
    fauna.setMood(moodKey);
    if (lanternFloat.userData.candleLight) {
      lanternFloat.userData.candleLight.userData.base = 0.72 + p.lanternGlow * 0.68;
      lanternFloat.userData.innerPetalMat.userData.base = 0.06 + p.lanternGlow * 0.06;
    }
    renderer.shadowMap.needsUpdate = true;
    moodButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mood === moodKey)));
  }
  applyMood('morning');
  moodButtons.forEach((b) => { b.onclick = () => applyMood(b.dataset.mood); });

  function setCamera(theta, r, y, tx, ty, tz, fov) {
    camera.position.set(Math.sin(theta) * r, y, Math.cos(theta) * r);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    controls.target.set(tx, ty, tz);
    camera.lookAt(controls.target);
  }

  function changeView(i, guided = false) {
    if (!guided) followingTour = false;
    transition = {
      start: time,
      from: new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)),
      aim: controls.target.clone(),
      fov: camera.fov,
      blur: aperture,
    };
    viewMode = i;
    held = null;
    autoCam = true;
    viewButtons.forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
  }

  function directCamera(t) {
    const aim = lanternFloat.position;
    if (viewMode === 0) {
      const a = -0.26 + 0.2 * Math.sin(t * 0.22);
      setCamera(a, 3.4 + 0.16 * Math.cos(t * 0.28), 0.92 + 0.08 * Math.sin(t * 0.3), aim.x * 0.18, 0.2, -0.32, 48);
      aperture = 0.44;
    } else if (viewMode === 1) {
      const a = 0.65 + t * 0.16;
      setCamera(a, 2.32 + 0.15 * Math.sin(t * 0.38), 1.45 + 0.18 * Math.cos(t * 0.32), aim.x * 0.35, -0.05, aim.z * 0.35, 44);
      aperture = 0.56;
    } else if (viewMode === 2) {
      setCamera(0.28 + t * 0.07, 0.95 + 0.2 * Math.sin(t * 0.35), 4.25 + 0.2 * Math.sin(t * 0.25), 0, -0.05, 0, 48);
      aperture = 0.28;
    } else {
      setCamera(2.35 + 0.16 * Math.sin(t * 0.2), 3.35, 1.18 + 0.08 * Math.sin(t * 0.26), -0.45, 0.12, -0.55, 44);
      aperture = 0.48;
    }

    if (!transition) return;
    const m = THREE.MathUtils.smootherstep(t - transition.start, 0, 1.15);
    if (m >= 1) { transition = null; return; }
    const s = transition.from;
    const target = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    const delta = target.theta - s.theta;
    target.theta = s.theta + m * Math.atan2(Math.sin(delta), Math.cos(delta));
    target.phi = THREE.MathUtils.lerp(s.phi, target.phi, m);
    target.radius = THREE.MathUtils.lerp(s.radius, target.radius, m);
    controls.target.lerp(transition.aim, 1 - m);
    camera.position.setFromSpherical(target).add(controls.target);
    camera.lookAt(controls.target);
    camera.fov = THREE.MathUtils.lerp(transition.fov, camera.fov, m);
    camera.updateProjectionMatrix();
    aperture = THREE.MathUtils.lerp(transition.blur, aperture, m);
  }

  function stopAutoCamera() {
    followingTour = false;
    if (!autoCam) return;
    autoCam = false;
    transition = null;
    controls.update();
    viewButtons.forEach((b) => b.setAttribute('aria-pressed', 'false'));
  }

  viewButtons.forEach((b) => { b.onclick = () => changeView(Number(b.dataset.view)); });

  const pauseBtn = document.getElementById('btn-pause');
  let paused = false;
  let rafId = null;
  let timeoutId = null;
  let prevNow = 0;
  let lag = 0;

  function renderSingleFrame() {
    if (autoCam) directCamera(time);
    else controls.update();
    pondScene.render(renderer, camera, time, aperture);
  }

  function scheduleNext() {
    if (paused) return;
    if (isSoftwareGL) {
      timeoutId = setTimeout(() => { timeoutId = null; if (!paused) rafId = requestAnimationFrame(animate); }, 60);
    } else {
      rafId = requestAnimationFrame(animate);
    }
  }

  function setPaused(next) {
    paused = next;
    pauseBtn.setAttribute('aria-pressed', String(paused));
    pauseBtn.textContent = paused ? 'Resume' : 'Pause';
    if (paused) {
      if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
      if (timeoutId !== null) { clearTimeout(timeoutId); timeoutId = null; }
      renderSingleFrame();
    } else {
      prevNow = performance.now();
      scheduleNext();
    }
  }

  pauseBtn.onclick = () => setPaused(!paused);
  controls.addEventListener('change', () => { if (paused) renderSingleFrame(); });

  document.getElementById('btn-splash').onclick = () => {
    const angle = Math.random() * Math.PI * 2, r = 0.55 + Math.random() * 0.72;
    triggerSplashAll(Math.cos(angle) * r, Math.sin(angle) * r, 1.08);
    if (paused) { for (let i = 0; i < 6; i++) simStep(); renderSingleFrame(); }
  };

  const raycaster = new THREE.Raycaster();
  function castPointer(e) {
    raycaster.setFromCamera(new THREE.Vector2((2 * e.clientX) / window.innerWidth - 1, 1 - (2 * e.clientY) / window.innerHeight), camera);
    return { hitLantern: raycaster.intersectObject(lanternFloat, true).length > 0 };
  }
  function intersectWater() {
    const ray = raycaster.ray, water = pondScene.surface, pt = new THREE.Vector3();
    const above = (t) => { ray.at(t, pt); return pt.y - water.sample(pt.x, pt.z); };
    const limit = ray.origin.length() + 4.5;
    for (let t = water.stepSize; t <= limit; t += water.stepSize) {
      if (above(t) > 0) continue;
      let lo = t - water.stepSize, hi = t;
      for (let i = 0; i < 7; i++) { const mid = (lo + hi) * 0.5; if (above(mid) > 0) lo = mid; else hi = mid; }
      return ray.at(hi, pt);
    }
    return null;
  }

  controls.addEventListener('start', stopAutoCamera);
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || drag) return;
    const { hitLantern } = castPointer(e);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, lantern: hitLantern, move: false };
    if (hitLantern) {
      stopAutoCamera(); controls.enabled = false; canvas.setPointerCapture(e.pointerId);
      held = lanternFloat.position.clone();
      drag.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -lanternFloat.position.y);
      const hit = raycaster.ray.intersectPlane(drag.plane, new THREE.Vector3());
      drag.offset = hit ? held.clone().sub(hit) : new THREE.Vector3();
    }
  }, true);
  canvas.addEventListener('pointermove', (e) => {
    const { hitLantern } = castPointer(e);
    canvas.style.cursor = drag ? 'grabbing' : hitLantern ? 'grab' : 'move';
    if (!drag || drag.id !== e.pointerId) return;
    drag.move ||= Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4;
    if (drag.lantern && drag.move) {
      const pt = raycaster.ray.intersectPlane(drag.plane, new THREE.Vector3());
      if (pt && pt.distanceTo(camera.position) > 0.5) { pt.add(drag.offset); pt.y = 0; held = pt.clampLength(0, 1.95); }
    }
  });
  function releasePointer(e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (e.type === 'pointerup' && !drag.move && !drag.lantern) {
      castPointer(e);
      const pt = intersectWater();
      if (pt && pt.length() < 3.45 && ground(pt.x, pt.z) < 0) {
        triggerSplashAll(pt.x, pt.z, 1.05);
        if (paused) { for (let i = 0; i < 6; i++) simStep(); renderSingleFrame(); }
      }
    }
    controls.enabled = true; drag = null;
  }
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(ev, releasePointer, true);
  window.addEventListener('blur', () => { controls.enabled = true; drag = null; });
  canvas.addEventListener('keydown', (e) => {
    if (e.code === 'Space') { e.preventDefault(); triggerSplashAll(-0.55 + Math.random() * 0.4, 0.2, 1.08); if (paused) { for (let i = 0; i < 6; i++) simStep(); renderSingleFrame(); } }
    else if (e.key === 'p' || e.key === 'P') setPaused(!paused);
  });

  function resize() {
    const maxDim = isSoftwareGL ? 860 : 1360;
    const maxRatio = isSoftwareGL ? 0.75 : 1.65;
    const ratio = Math.min(window.devicePixelRatio || 1, maxRatio, maxDim / Math.max(window.innerWidth, window.innerHeight));
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(Math.round(window.innerWidth * ratio), Math.round(window.innerHeight * ratio), false);
    pondScene.resize(canvas.width, canvas.height);
    if (paused) renderSingleFrame();
  }
  window.addEventListener('resize', resize);
  resize();

  const advanceTour = createBreakdown(
    pondScene,
    (keyName) => {
      if (keyName === 'flat') followingTour = autoCam;
      if (followingTour) {
        const next = { flat: 1, reflection: 0, refraction: 2, micro: 1, foam: 0 }[keyName];
        if (next !== undefined && next !== viewMode) changeView(next, true);
      }
    },
    (keyName) => {
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      const sign = right.dot(lanternFloat.position) > 0 ? -1 : 1;
      const pt = lanternFloat.position.clone().addScaledVector(right, sign * 0.52);
      triggerSplashAll(pt.x, pt.z, keyName === 'spray' ? 1.15 : 0.94);
    }
  );

  function simStep() {
    time = ++frame / 60;
    sky.uniforms.clock.value = time;
    const phase = time * 0.52;
    let x = 0.54 * Math.sin(phase + 0.35), z = 0.32 * Math.sin(2 * phase);
    if (held) {
      const dx = held.x - lanternFloat.position.x, dz = held.z - lanternFloat.position.z;
      const k = Math.min(0.24, 0.05 / Math.max(0.001, Math.hypot(dx, dz)));
      x = lanternFloat.position.x + dx * k; z = lanternFloat.position.z + dz * k;
    }

    // Animated dancing lotus candle flame & warm inner petal glow
    const flick = 0.9 + 0.1 * Math.sin(time * 8.4) + 0.06 * Math.sin(time * 19.2);
    if (lanternFloat.userData.candleLight) {
      lanternFloat.userData.candleLight.intensity = (lanternFloat.userData.candleLight.userData.base ?? 1.2) * flick;
      lanternFloat.userData.innerPetalMat.emissiveIntensity = (lanternFloat.userData.innerPetalMat.userData.base ?? 0.45) * flick;
      const fg = lanternFloat.userData.flameGroup;
      if (fg) {
        fg.scale.set(0.95 + 0.08 * Math.sin(time * 11.2), 0.92 + 0.16 * flick, 0.95 + 0.08 * Math.cos(time * 9.8));
        fg.rotation.z = Math.sin(time * 6.5) * 0.1;
      }
    }

    if (autoCam && !paused) {
      if (frame % 72 === 20) {
        const a = frame * 1.618;
        pondScene.drip(Math.sin(a) * 1.65, Math.cos(a) * 1.38, 0.32);
        audio.playDrip(0.45);
      }
      for (const [f, sx, sz, p] of [[95, -0.78, 0.25, 0.9], [310, 0.68, -0.22, 0.86], [540, -0.35, 0.62, 0.95]]) {
        if (frame % 720 === f) triggerSplashAll(sx, sz, p);
      }
    }

    const { vx, vz } = pondScene.step(x, z, dt);
    audio.updateWake(Math.hypot(vx, vz));
    if (frame % 12 === 0 && scenery.fountainDropWorld) {
      const fp = scenery.fountainDropWorld;
      pondScene.drip(fp.x, fp.z, 0.22);
    }
    koi.update(dt, time, lanternFloat.position, vx, vz, pondScene.surface);
    scenery.update(time, pondScene.surface);
    fauna.update(dt, time);
  }

  function animate(now) {
    rafId = null;
    if (paused) return;
    const seconds = Math.min(0.05, (now - (prevNow || now)) * 0.001);
    prevNow = now;
    advanceTour(seconds);
    lag += seconds;
    let steps = 0;
    const maxSteps = isSoftwareGL ? 1 : 3;
    while (lag >= dt && steps < maxSteps) { simStep(); lag -= dt; steps++; }
    if (steps === maxSteps) lag = 0;
    renderSingleFrame();
    scheduleNext();
  }

  const initMood = params.get('mood');
  if (initMood && LIGHTING_PRESETS[initMood]) applyMood(initMood);
  const initView = params.get('view');
  if (initView !== null && !Number.isNaN(Number(initView))) {
    viewMode = Math.max(0, Math.min(3, Number(initView)));
    viewButtons.forEach((b, j) => b.setAttribute('aria-pressed', String(j === viewMode)));
  }
  const preSimSteps = params.has('freeze') ? Math.max(0, Math.min(240, Number(params.get('freeze')) || 42)) : 0;
  if (params.get('splash') === '1') triggerSplashAll(-0.55, 0.25, 1.05);
  if (preSimSteps > 0) {
    for (let i = 0; i < preSimSteps; i++) {
      simStep();
      if (params.get('splash') === '1' && i === Math.floor(preSimSteps * 0.68)) triggerSplashAll(-0.52, 0.22, 1.12);
    }
  } else {
    koi.update(dt, 0, lanternFloat.position, 0, 0, pondScene.surface);
    scenery.update(0, pondScene.surface);
    fauna.update(dt, 0);
  }

  renderer.shadowMap.needsUpdate = true;
  renderSingleFrame();
  app.classList.add('ready');
  if (params.has('freeze')) setPaused(true);
  else scheduleNext();
}

init();
