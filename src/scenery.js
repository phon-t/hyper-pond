import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  createMapleClusterTexture,
  createCedarSprigTexture,
  createLotusPadTextures,
  createSingleMapleLeafTexture,
  createReedBladeTexture,
} from './textures.js';
import { ground, shoreRadius } from './terrain.js';

function createRng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

const texLoader = new THREE.TextureLoader();
const gltfLoader = new GLTFLoader();

async function loadPBR(path, isSRGB = false, rx = 1, ry = 1) {
  const t = await texLoader.loadAsync(path);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  if (isSRGB) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Generates a delicate botanical sacred-lotus (Nelumbo nucifera) petal texture:
 * warm creamy-gold base -> silky ivory center -> blush-rose rim -> fine forked veins.
 */
function createLotusPetalTexture(variant = 'pink') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 256, 0, 0);
  if (variant === 'ivory') {
    g.addColorStop(0.0, '#f3dfa2');
    g.addColorStop(0.24, '#faf4e6');
    g.addColorStop(0.76, '#f6efe4');
    g.addColorStop(1.0, '#e8d5d0');
  } else {
    g.addColorStop(0.0, '#f2dfa0');
    g.addColorStop(0.22, '#f9f1ec');
    g.addColorStop(0.62, '#efbfd0');
    g.addColorStop(0.90, '#df84a4');
    g.addColorStop(1.0, '#c65d84');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle translucent longitudinal lotus veins converging at base & tip
  const veinCol = variant === 'ivory' ? 'rgba(176, 152, 126, 0.22)' : 'rgba(178, 72, 108, 0.24)';
  ctx.strokeStyle = veinCol;
  ctx.lineWidth = 1.6;
  for (let i = 1; i <= 11; i++) {
    const f = i / 12;
    const midX = 128 + (f - 0.5) * 224;
    ctx.beginPath();
    ctx.moveTo(128 + (f - 0.5) * 56, 256);
    ctx.quadraticCurveTo(midX, 128, 128 + (f - 0.5) * 72, 0);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Broad, spoon-cupped botanical lotus petal (Nelumbo nucifera) with graceful rounded silhouette.
 */
function buildCurvedPetalGeometry(width = 0.095, length = 0.165) {
  const geo = new THREE.PlaneGeometry(width, length, 10, 12);
  geo.translate(0, length * 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = Math.max(0, pos.getY(i));
    const v = Math.max(0, Math.min(1, y / length));
    // Broad oval spoon silhouette tapering gently to a delicate pointed tip
    const broadness = Math.sin(Math.pow(v, 0.58) * Math.PI);
    const nx = x * (0.30 + broadness * 0.96);
    const ux = nx / Math.max(0.001, width * 0.5);
    // Deep organic boat cupping + gentle upper outward curl
    const cup = (ux * ux) * 0.022 * (0.35 + 0.65 * Math.sin(v * Math.PI))
      + Math.sin(v * Math.PI) * 0.024
      - Math.pow(v, 3.2) * 0.016;
    pos.setXYZ(i, nx, y, cup);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a botanical sacred lotus blossom with broad spoon-cupped petals,
 * flat-topped golden seed receptacle (receptaculum), and 18 stamen filaments.
 */
function createSacredLotusBloom(petalGeo, petalMat, scale = 1.0, openAmount = 1.0) {
  const g = new THREE.Group();
  const whorls = [
    { count: 6, r: 0.022, y: 0.010, tilt: 0.34 * openAmount + 0.18, sc: 0.68 },
    { count: 8, r: 0.032, y: 0.006, tilt: 0.68 * openAmount + 0.22, sc: 0.88 },
    { count: 10, r: 0.038, y: 0.002, tilt: 1.04 * openAmount + 0.22, sc: 1.04 },
  ];
  whorls.forEach((w, wi) => {
    for (let i = 0; i < w.count; i++) {
      const a = (i / w.count) * Math.PI * 2 + wi * 0.36;
      const p = new THREE.Mesh(petalGeo, petalMat);
      p.position.set(Math.cos(a) * w.r, w.y, Math.sin(a) * w.r);
      p.rotation.y = -a + Math.PI * 0.5;
      p.rotation.x = w.tilt;
      p.scale.setScalar(w.sc);
      p.castShadow = true;
      p.receiveShadow = true;
      g.add(p);
    }
  });

  // Golden flat-topped seed receptacle
  const podMat = new THREE.MeshStandardMaterial({ color: 0xdfb135, roughness: 0.62 });
  const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.012, 0.028, 12), podMat);
  pod.position.y = 0.026;
  g.add(pod);

  // Subtle dark seed dimples on receptacle top
  const dotMat = new THREE.MeshStandardMaterial({ color: 0x7a5c18, roughness: 0.8 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0038, 6, 6), dotMat);
    dot.position.set(Math.cos(a) * 0.014, 0.04, Math.sin(a) * 0.014);
    g.add(dot);
  }

  // Ring of 18 delicate golden stamen filaments tipped with pollen anthers
  const stemGeo = new THREE.CylinderGeometry(0.0014, 0.0018, 0.036, 5);
  stemGeo.translate(0, 0.018, 0);
  const antherGeo = new THREE.SphereGeometry(0.0032, 6, 5);
  const stamenMat = new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.48 });
  const antherMat = new THREE.MeshStandardMaterial({ color: 0xd98418, roughness: 0.6 });
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const sGroup = new THREE.Group();
    sGroup.position.set(Math.cos(a) * 0.024, 0.018, Math.sin(a) * 0.024);
    sGroup.rotation.y = -a + Math.PI * 0.5;
    sGroup.rotation.x = 0.42;
    const st = new THREE.Mesh(stemGeo, stamenMat);
    const an = new THREE.Mesh(antherGeo, antherMat);
    an.position.y = 0.037;
    sGroup.add(st, an);
    g.add(sGroup);
  }

  g.scale.setScalar(scale);
  return g;
}

/**
 * Handcrafted Sculpted Floating Lotus Blossom Candle Lantern (*tōrō nagashi*).
 * Broad non-clipping spoon-cupped lotus petals frame a clear blown-glass
 * hurricane votive chimney with antique brass rim, curved wire arch, beeswax
 * candle, and crisply legible dancing teardrop flame.
 */
export function buildFloatingLotusLantern() {
  const group = new THREE.Group();
  group.name = 'Floating Lotus Blossom Candle Lantern';

  // Turned dark walnut/lacquered cedar floating saucer base
  const dishPts = [
    new THREE.Vector2(0.001, -0.028),
    new THREE.Vector2(0.115, -0.028),
    new THREE.Vector2(0.168, -0.014),
    new THREE.Vector2(0.194, 0.014),
    new THREE.Vector2(0.178, 0.022),
    new THREE.Vector2(0.138, 0.008),
    new THREE.Vector2(0.001, 0.006),
  ];
  const dishMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b2416,
    roughness: 0.42,
    clearcoat: 0.55,
    clearcoatRoughness: 0.24,
  });
  const dish = new THREE.Mesh(new THREE.LatheGeometry(dishPts, 16), dishMat);
  dish.castShadow = true;
  dish.receiveShadow = true;
  group.add(dish);

  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc99c4a, roughness: 0.28, metalness: 0.88 });
  const baseCollar = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.0055, 10, 32), brassMat);
  baseCollar.rotation.x = Math.PI / 2;
  baseCollar.position.y = 0.016;
  group.add(baseCollar);

  // 3 staggered whorls (24 petals) of broad spoon-cupped lotus petals kept low enough to reveal glass & flame!
  const petalTex = createLotusPetalTexture('pink');
  const innerPetalGeo = buildCurvedPetalGeometry(0.082, 0.112);
  const midPetalGeo = buildCurvedPetalGeometry(0.095, 0.138);
  const outerPetalGeo = buildCurvedPetalGeometry(0.105, 0.162);

  const innerPetalMat = new THREE.MeshPhysicalMaterial({
    map: petalTex,
    emissive: 0xc85c2e,
    emissiveIntensity: 0.10,
    roughness: 0.44,
    side: THREE.DoubleSide,
    sheen: 0.42,
    sheenColor: new THREE.Color(0xffccd8),
  });
  const outerPetalMat = new THREE.MeshPhysicalMaterial({
    map: petalTex,
    emissive: 0x7a3026,
    emissiveIntensity: 0.04,
    roughness: 0.48,
    side: THREE.DoubleSide,
    sheen: 0.38,
    sheenColor: new THREE.Color(0xffc0d0),
  });

  const whorls = [
    { count: 6, r: 0.070, y: 0.015, tilt: 0.78, geo: innerPetalGeo, mat: innerPetalMat, off: 0.0 },
    { count: 8, r: 0.094, y: 0.012, tilt: 1.12, geo: midPetalGeo, mat: outerPetalMat, off: 0.39 },
    { count: 10, r: 0.114, y: 0.008, tilt: 1.40, geo: outerPetalGeo, mat: outerPetalMat, off: 0.21 },
  ];
  for (const w of whorls) {
    for (let i = 0; i < w.count; i++) {
      const a = (i / w.count) * Math.PI * 2 + w.off;
      const p = new THREE.Mesh(w.geo, w.mat);
      p.position.set(Math.cos(a) * w.r, w.y, Math.sin(a) * w.r);
      p.rotation.y = -a + Math.PI * 0.5;
      p.rotation.x = w.tilt;
      p.castShadow = true;
      p.receiveShadow = true;
      group.add(p);
    }
  }

  // Taller crystal-clear blown-glass hurricane chimney with antique brass top rim & delicate arch handle
  const glassPts = [
    new THREE.Vector2(0.056, 0.016),
    new THREE.Vector2(0.068, 0.088),
    new THREE.Vector2(0.062, 0.175),
    new THREE.Vector2(0.050, 0.228),
  ];
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xf7fbff,
    transparent: true,
    opacity: 0.22,
    roughness: 0.05,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  group.add(new THREE.Mesh(new THREE.LatheGeometry(glassPts, 28), glassMat));

  const topRim = new THREE.Mesh(new THREE.TorusGeometry(0.0505, 0.0038, 10, 28), brassMat);
  topRim.rotation.x = Math.PI / 2;
  topRim.position.y = 0.228;
  group.add(topRim);

  // Subtle decorative brass handle arch spanning over chimney
  const handleGeo = new THREE.TorusGeometry(0.068, 0.0022, 8, 28, Math.PI);
  const handle = new THREE.Mesh(handleGeo, brassMat);
  handle.position.y = 0.228;
  group.add(handle);

  // Sculpted beeswax candle sitting clearly inside chimney
  const wax = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.038, 0.082, 22),
    new THREE.MeshStandardMaterial({ color: 0xeed4a0, emissive: 0xc27222, emissiveIntensity: 0.18, roughness: 0.56 })
  );
  wax.position.y = 0.058;
  group.add(wax);

  // Dark wick stem
  const wick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0018, 0.0022, 0.014, 6),
    new THREE.MeshStandardMaterial({ color: 0x1b1510, roughness: 0.9 })
  );
  wick.position.y = 0.104;
  group.add(wick);

  // Warm sculpted teardrop flame clearly legible inside glass chimney!
  const flamePts = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.014, 0.016),
    new THREE.Vector2(0.0115, 0.042),
    new THREE.Vector2(0.0045, 0.066),
    new THREE.Vector2(0.0005, 0.086),
  ];
  const flameGroup = new THREE.Group();
  flameGroup.position.set(0, 0.105, 0);
  const outer = new THREE.Mesh(new THREE.LatheGeometry(flamePts, 14), new THREE.MeshBasicMaterial({ color: 0xff8c1c, transparent: true, opacity: 0.88 }));
  const core = new THREE.Mesh(new THREE.LatheGeometry(flamePts, 12), new THREE.MeshBasicMaterial({ color: 0xfff6d2 }));
  core.scale.set(0.52, 0.60, 0.52);
  flameGroup.add(outer, core);
  group.add(flameGroup);

  const candleLight = new THREE.PointLight(0xffa03c, 1.35, 3.8, 2.0);
  candleLight.position.set(0, 0.14, 0);
  group.add(candleLight);

  group.userData.candleLight = candleLight;
  group.userData.innerPetalMat = innerPetalMat;
  group.userData.flameGroup = flameGroup;
  return group;
}

function createBranchMesh(points, rStart, rEnd, radialSegs, tubularSegs, material, rootFlare = 0) {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, tubularSegs, 1, radialSegs, false);
  const pos = geo.attributes.position;
  const ringCount = radialSegs + 1;
  const p = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const flare = rootFlare * Math.exp(-t * 6.0);
    const radius = rStart * Math.pow(1 - t, 0.72) + rEnd * t + flare;
    curve.getPointAt(t, c);
    for (let j = 0; j < ringCount; j++) {
      const idx = i * ringCount + j;
      p.fromBufferAttribute(pos, idx).sub(c);
      const ang = (j / radialSegs) * Math.PI * 2;
      const buttress = flare > 0.004 ? 1.0 + 0.25 * Math.sin(ang * 5.0 + t * 2.2) * Math.exp(-t * 5.2) : 1.0;
      p.multiplyScalar(radius * buttress).add(c);
      pos.setXYZ(idx, p.x, p.y, p.z);
    }
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { mesh, curve };
}

function applyFoliageWindShader(mat, breezeUniform, sunDirUniform, swayStrength = 0.025, backlightTint = new THREE.Color(1.0, 0.5, 0.2)) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = breezeUniform;
    shader.uniforms.sunDir = sunDirUniform;
    shader.uniforms.backlightTint = { value: backlightTint };
    shader.vertexShader = 'uniform float breeze;\nvarying vec3 vLeafWorld;\n' + shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec3 lw = (modelMatrix * vec4(transformed, 1.0)).xyz;
      #ifdef USE_INSTANCING
        lw = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
      #endif
      vLeafWorld = lw;
      float rootLock = smoothstep(0.02, 0.45, transformed.y);
      float w = sin(lw.x * 1.45 + lw.z * 0.65 + breeze * 1.25) + 0.42 * sin(lw.z * 2.1 - breeze * 0.85 + lw.y * 0.75);
      mvPosition.xyz += mat3(viewMatrix) * vec3(w * ${swayStrength.toFixed(4)} * rootLock, 0.0, w * ${(swayStrength * 0.4).toFixed(4)} * rootLock);
      gl_Position = projectionMatrix * mvPosition;`
    );
    shader.fragmentShader = 'uniform vec3 sunDir, backlightTint;\nvarying vec3 vLeafWorld;\n' + shader.fragmentShader.replace(
      '#include <aomap_fragment>',
      `#include <aomap_fragment>
      float through = pow(max(0.0, dot(normalize(vLeafWorld - cameraPosition), normalize(sunDir))), 2.2);
      totalEmissiveRadiance += diffuseColor.rgb * backlightTint * (0.06 + through * 0.42);`
    );
  };
}

function buildToroLantern(stoneMat, flameMat) {
  const g = new THREE.Group();
  g.name = 'Carved Granite Toro Lantern';
  const foundation = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.34, 8), stoneMat);
  foundation.position.y = -0.11;
  const kiso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.15, 6), stoneMat);
  kiso.position.y = 0.085;
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.23, 0.06, 6), stoneMat);
  plinth.position.y = 0.19;
  const sao = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.118, 0.48, 12), stoneMat);
  sao.position.y = 0.45;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.022, 8, 12), stoneMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.68;
  const chudai = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.125, 0.11, 6), stoneMat);
  chudai.position.y = 0.75;
  const fireY = 0.91;
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.20, 12), flameMat);
  core.position.y = fireY;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.22, 0.032), stoneMat);
    pillar.position.set(Math.cos(a) * 0.135, fireY, Math.sin(a) * 0.135);
    pillar.rotation.y = -a;
    g.add(pillar);
  }
  const topRim = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.165, 0.04, 6), stoneMat);
  topRim.position.y = 1.03;
  const roof = new THREE.Mesh(new THREE.LatheGeometry([
    new THREE.Vector2(0.001, 0.24),
    new THREE.Vector2(0.09, 0.20),
    new THREE.Vector2(0.24, 0.11),
    new THREE.Vector2(0.39, 0.04),
    new THREE.Vector2(0.45, 0.065),
    new THREE.Vector2(0.43, 0.015),
    new THREE.Vector2(0.17, 0.0),
  ], 6), stoneMat);
  roof.position.y = 1.045;
  const hojuBase = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.045, 10), stoneMat);
  hojuBase.position.y = 1.29;
  const hoju = new THREE.Mesh(new THREE.LatheGeometry([
    new THREE.Vector2(0.001, 0.12),
    new THREE.Vector2(0.045, 0.06),
    new THREE.Vector2(0.062, 0.025),
    new THREE.Vector2(0.045, 0.0),
  ], 12), stoneMat);
  hoju.position.y = 1.31;
  g.add(foundation, kiso, plinth, sao, collar, chudai, core, topRim, roof, hojuBase, hoju);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

export async function buildScenery(scene, breezeUniform, sunDirUniform) {
  const rand = createRng(618231);
  const range = (lo, hi) => lo + rand() * (hi - lo);

  // Load REAL CC0 1k Poly Haven PBR bark, wood, rock, plus REAL scanned fern, moss & woodland shrub GLTFs!
  const [barkDiff, barkNor, barkRough, woodDiff, woodNor, woodRough, stoneDiff, stoneNor, fernGltf, mossGltf, sorrelGltf] = await Promise.all([
    loadPBR(`${import.meta.env.BASE_URL}assets/bark/diff.jpg`, true, 1, 3),
    loadPBR(`${import.meta.env.BASE_URL}assets/bark/nor.jpg`, false, 1, 3),
    loadPBR(`${import.meta.env.BASE_URL}assets/bark/rough.jpg`, false, 1, 3),
    loadPBR(`${import.meta.env.BASE_URL}assets/wood/diff.jpg`, true, 1, 1),
    loadPBR(`${import.meta.env.BASE_URL}assets/wood/nor.jpg`, false, 1, 1),
    loadPBR(`${import.meta.env.BASE_URL}assets/wood/rough.jpg`, false, 1, 1),
    loadPBR(`${import.meta.env.BASE_URL}assets/mossy_rock/diff.jpg`, true, 1, 1),
    loadPBR(`${import.meta.env.BASE_URL}assets/mossy_rock/nor.jpg`, false, 1, 1),
    gltfLoader.loadAsync(`${import.meta.env.BASE_URL}assets/fern_02/fern_02.gltf`),
    gltfLoader.loadAsync(`${import.meta.env.BASE_URL}assets/moss_01/moss_01.gltf`),
    gltfLoader.loadAsync(`${import.meta.env.BASE_URL}assets/shrub_sorrel_01/shrub_sorrel_01.gltf`),
  ]);

  const barkMat = new THREE.MeshStandardMaterial({
    map: barkDiff,
    normalMap: barkNor,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: barkRough,
    roughness: 0.96,
  });

  const crimsonMat = new THREE.MeshStandardMaterial({ map: createMapleClusterTexture(512, 'crimson'), alphaTest: 0.34, side: THREE.DoubleSide, roughness: 0.82 });
  const amberMat = new THREE.MeshStandardMaterial({ map: createMapleClusterTexture(512, 'amber'), alphaTest: 0.34, side: THREE.DoubleSide, roughness: 0.82 });
  const greenMat = new THREE.MeshStandardMaterial({ map: createMapleClusterTexture(512, 'green'), alphaTest: 0.34, side: THREE.DoubleSide, roughness: 0.82 });
  const cedarMat = new THREE.MeshStandardMaterial({ map: createCedarSprigTexture(512), alphaTest: 0.34, side: THREE.DoubleSide, roughness: 0.82 });

  applyFoliageWindShader(crimsonMat, breezeUniform, sunDirUniform, 0.024, new THREE.Color(1.25, 0.34, 0.14));
  applyFoliageWindShader(amberMat, breezeUniform, sunDirUniform, 0.024, new THREE.Color(1.25, 0.72, 0.22));
  applyFoliageWindShader(greenMat, breezeUniform, sunDirUniform, 0.02, new THREE.Color(0.66, 1.12, 0.32));
  applyFoliageWindShader(cedarMat, breezeUniform, sunDirUniform, 0.015, new THREE.Color(0.38, 0.82, 0.26));

  const cardGeo = new THREE.PlaneGeometry(0.92, 0.92, 3, 3);
  const cp = cardGeo.attributes.position;
  for (let i = 0; i < cp.count; i++) cp.setZ(i, -(cp.getX(i) ** 2 + cp.getY(i) ** 2) * 0.36);
  cardGeo.computeVertexNormals();

  const foliageBuckets = new Map([[crimsonMat, []], [amberMat, []], [greenMat, []], [cedarMat, []]]);
  const tmp = new THREE.Object3D();

  function addJapaneseMaple(baseX, baseZ, leanX, leanZ, height, leafMat) {
    const gy = ground(baseX, baseZ) - 0.36;
    const { mesh: trunk, curve } = createBranchMesh([
      new THREE.Vector3(baseX, gy, baseZ),
      new THREE.Vector3(baseX + leanX * 0.25, gy + height * 0.42, baseZ + leanZ * 0.25),
      new THREE.Vector3(baseX + leanX * 0.65, gy + height * 0.78, baseZ + leanZ * 0.65),
      new THREE.Vector3(baseX + leanX, gy + height, baseZ + leanZ),
    ], 0.15, 0.052, 10, 16, barkMat, 0.11);
    scene.add(trunk);

    for (let r = 0; r < 3; r++) {
      const a = (r / 3) * Math.PI * 2 + rand() * 0.8;
      const rx = baseX + Math.cos(a) * 0.55, rz = baseZ + Math.sin(a) * 0.55;
      scene.add(createBranchMesh([
        new THREE.Vector3(baseX, gy + 0.42, baseZ),
        new THREE.Vector3(baseX + Math.cos(a) * 0.32, ground(baseX + Math.cos(a) * 0.32, baseZ + Math.sin(a) * 0.32) + 0.05, baseZ + Math.sin(a) * 0.32),
        new THREE.Vector3(rx, ground(rx, rz) - 0.18, rz),
      ], 0.072, 0.022, 6, 6, barkMat).mesh);
    }

    const bucket = foliageBuckets.get(leafMat);
    for (let b = 0; b < 6; b++) {
      const t = 0.5 + (b / 6) * 0.48;
      const anchor = curve.getPointAt(t);
      const ang = b * 2.39996 + rand() * 0.35;
      const reach = 1.15 + rand() * 0.82, rise = 0.18 + rand() * 0.46;
      const mid = anchor.clone().add(new THREE.Vector3(Math.cos(ang) * reach * 0.5 + leanX * 0.16, rise * 0.72, Math.sin(ang) * reach * 0.5 + leanZ * 0.16));
      const tip = anchor.clone().add(new THREE.Vector3(Math.cos(ang) * reach + leanX * 0.24, rise * 0.3 + range(-0.18, 0.26), Math.sin(ang) * reach + leanZ * 0.24));
      scene.add(createBranchMesh([anchor, mid, tip], 0.064, 0.014, 7, 10, barkMat).mesh);
      const subAng = ang + (b % 2 === 0 ? 0.65 : -0.65);
      const subTip = mid.clone().add(new THREE.Vector3(Math.cos(subAng) * 0.6, range(-0.08, 0.22), Math.sin(subAng) * 0.6));
      scene.add(createBranchMesh([mid, subTip], 0.026, 0.008, 5, 6, barkMat).mesh);
      for (let k = 0; k < 24; k++) {
        const p = k > 17 ? new THREE.Vector3().lerpVectors(mid, subTip, 0.3 + rand() * 0.7) : new THREE.Vector3().lerpVectors(mid, tip, 0.22 + rand() * 0.82);
        p.x += range(-0.48, 0.48); p.y += range(-0.18, 0.28); p.z += range(-0.48, 0.48);
        tmp.position.copy(p);
        tmp.rotation.set(-Math.PI * 0.42 + range(-0.42, 0.42), rand() * Math.PI * 2, range(-0.42, 0.42));
        const sc = range(0.68, 1.24); tmp.scale.set(sc, sc, sc); tmp.updateMatrix();
        const shade = range(0.76, 1.16);
        bucket.push({ matrix: tmp.matrix.clone(), tint: new THREE.Color(shade, shade * range(0.88, 1.06), shade * range(0.84, 1.04)) });
      }
    }
  }

  function addCedar(baseX, baseZ, height, radius) {
    const gy = ground(baseX, baseZ) - 0.38;
    scene.add(createBranchMesh([
      new THREE.Vector3(baseX, gy, baseZ),
      new THREE.Vector3(baseX + range(-0.14, 0.14), gy + height * 0.5, baseZ + range(-0.14, 0.14)),
      new THREE.Vector3(baseX + range(-0.18, 0.18), gy + height, baseZ + range(-0.18, 0.18)),
    ], radius * 0.11, 0.026, 8, 10, barkMat, 0.11).mesh);

    const bucket = foliageBuckets.get(cedarMat);
    const tiers = 10;
    for (let t = 0; t < tiers; t++) {
      const f = t / (tiers - 1);
      const y = gy + height * (0.14 + f * 0.84);
      const tierR = radius * (1.22 - f * 0.82);
      const sprays = Math.round(12 - f * 4);
      for (let s = 0; s < sprays; s++) {
        const a = (s / sprays) * Math.PI * 2 + t * 0.65 + rand() * 0.3;
        tmp.position.set(baseX + Math.cos(a) * tierR * range(0.32, 0.9), y + range(-0.22, 0.18), baseZ + Math.sin(a) * tierR * range(0.32, 0.9));
        tmp.rotation.set(-Math.PI * 0.28 + range(-0.32, 0.32), -a + Math.PI * 0.5, range(-0.22, 0.22));
        const sc = range(1.05, 1.75) * (1.0 - f * 0.28);
        tmp.scale.set(sc * 1.18, sc, sc); tmp.updateMatrix();
        const shade = range(0.68, 1.10);
        bucket.push({ matrix: tmp.matrix.clone(), tint: new THREE.Color(shade, shade * 1.04, shade * 0.96) });
      }
    }
  }

  addJapaneseMaple(-3.88, -2.55, 1.62, 0.95, 2.15, crimsonMat);
  addJapaneseMaple(3.84, -2.42, -1.55, 0.88, 2.25, amberMat);
  addJapaneseMaple(-4.15, 2.35, 1.12, -0.75, 2.35, greenMat);

  for (const [x, z, h, r] of [
    [-6.0, -5.6, 7.6, 2.1], [-3.1, -6.9, 8.6, 2.35], [0.5, -7.2, 9.0, 2.45],
    [3.8, -6.6, 8.0, 2.15], [6.4, -4.7, 7.5, 2.0], [7.0, -1.2, 8.4, 2.2],
    [-6.8, -1.6, 8.2, 2.15], [-6.7, 2.8, 7.6, 2.05], [6.3, 3.1, 7.9, 2.15],
    [-3.5, 6.8, 8.0, 2.2], [2.4, 6.6, 8.4, 2.2], [0.2, 7.8, 7.9, 2.1],
    [-8.4, -7.6, 9.6, 2.5], [8.5, -7.0, 9.2, 2.4], [0.6, -10.2, 10.0, 2.6],
  ]) addCedar(x, z, h, r);

  addJapaneseMaple(-4.8, -4.4, 0.85, 0.65, 2.45, amberMat);
  addJapaneseMaple(4.7, -4.2, -0.85, 0.55, 2.38, crimsonMat);
  addJapaneseMaple(0.35, -5.1, 0.25, 0.72, 2.42, crimsonMat);
  addJapaneseMaple(5.0, 1.8, -0.8, -0.4, 2.7, greenMat);

  for (const [mat, copies] of foliageBuckets.entries()) {
    if (!copies.length) continue;
    const mesh = new THREE.InstancedMesh(cardGeo, mat, copies.length);
    copies.forEach(({ matrix, tint }, i) => { mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, tint); });
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.computeBoundingSphere(); scene.add(mesh);
  }

  // Mount REAL scanned photogrammetry fern_02.gltf across the mossy shoreline & bank!
  fernGltf.scene.traverse((obj) => {
    if (!obj.isMesh) return;
    const g = obj.geometry.clone();
    g.computeBoundingBox();
    g.translate(0, -g.boundingBox.min.y, 0);
    const mat = obj.material.clone();
    mat.alphaTest = 0.36;
    mat.side = THREE.DoubleSide;
    mat.transparent = false;
    mat.depthWrite = true;
    applyFoliageWindShader(mat, breezeUniform, sunDirUniform, 0.018, new THREE.Color(0.65, 1.1, 0.3));
    const copies = [];
    for (let i = 0; i < 62; i++) {
      const a = rand() * Math.PI * 2;
      const r = shoreRadius(a) + range(0.14, 2.15);
      const fx = Math.sin(a) * r, fz = -Math.cos(a) * r;
      const gy = ground(fx, fz);
      if (gy < 0.03) continue;
      tmp.position.set(fx, gy - 0.075, fz);
      tmp.rotation.set(range(-0.1, 0.1), rand() * Math.PI * 2, range(-0.1, 0.1));
      const sc = range(0.55, 1.18);
      tmp.scale.set(sc, sc, sc); tmp.updateMatrix();
      copies.push({ matrix: tmp.matrix.clone(), tint: new THREE.Color(range(0.75, 1.08), range(0.84, 1.12), range(0.72, 0.98)) });
    }
    if (copies.length) {
      const mesh = new THREE.InstancedMesh(g, mat, copies.length);
      copies.forEach(({ matrix, tint }, i) => { mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, tint); });
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.computeBoundingSphere(); scene.add(mesh);
    }
  });

  // Mount REAL scanned photogrammetry moss_01.gltf tufts carpeting rocks & banks!
  mossGltf.scene.traverse((obj) => {
    if (!obj.isMesh) return;
    const g = obj.geometry.clone();
    g.computeBoundingBox();
    g.translate(0, -g.boundingBox.min.y, 0);
    const mat = obj.material.clone();
    mat.roughness = 0.92;
    const copies = [];
    for (let i = 0; i < 95; i++) {
      const a = rand() * Math.PI * 2;
      const r = shoreRadius(a) + range(0.08, 1.85);
      const mx = Math.sin(a) * r, mz = -Math.cos(a) * r;
      const gy = ground(mx, mz);
      if (gy < 0.035) continue;
      tmp.position.set(mx, gy - 0.04, mz);
      tmp.rotation.set(range(-0.15, 0.15), rand() * Math.PI * 2, range(-0.15, 0.15));
      const sc = range(0.85, 2.2);
      tmp.scale.set(sc, sc * range(0.65, 1.15), sc); tmp.updateMatrix();
      copies.push({ matrix: tmp.matrix.clone(), tint: new THREE.Color(range(0.75, 1.12), range(0.86, 1.15), range(0.68, 0.96)) });
    }
    if (copies.length) {
      const mesh = new THREE.InstancedMesh(g, mat, copies.length);
      copies.forEach(({ matrix, tint }, i) => { mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, tint); });
      mesh.receiveShadow = true; mesh.computeBoundingSphere(); scene.add(mesh);
    }
  });

  // Grounded shoreline reed tufts + fuzzy cattails
  const bladeGeo = new THREE.PlaneGeometry(0.048, 0.72, 1, 6);
  bladeGeo.translate(0, 0.36, 0);
  const bp = bladeGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const t = bp.getY(i) / 0.72;
    bp.setX(i, bp.getX(i) * (1 - t * 0.9));
    bp.setZ(i, t * t * 0.24);
  }
  bladeGeo.computeVertexNormals();
  const reedMat = new THREE.MeshStandardMaterial({ map: createReedBladeTexture(), roughness: 0.74, side: THREE.DoubleSide });
  applyFoliageWindShader(reedMat, breezeUniform, sunDirUniform, 0.036, new THREE.Color(0.78, 0.96, 0.32));

  const stalkGeo = new THREE.CylinderGeometry(0.008, 0.011, 1.05, 6);
  stalkGeo.translate(0, 0.525, 0);
  const cattailHeadGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.16, 8);
  const stalkMat = new THREE.MeshStandardMaterial({ color: 0x4b682c, roughness: 0.8 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0x4e2d1b, roughness: 0.96 });

  const reedCopies = [];
  for (let i = 0; i < 58; i++) {
    const a = rand() * Math.PI * 2;
    if (Math.cos(a) < -0.78 && Math.abs(Math.sin(a)) < 0.35) continue;
    const r = shoreRadius(a) + range(-0.12, 0.65);
    const cx = Math.sin(a) * r, cz = -Math.cos(a) * r;
    const baseGy = ground(cx, cz);
    if (baseGy < -0.06 || baseGy > 0.65) continue;
    for (let j = 0; j < 12; j++) {
      const bx = cx + range(-0.15, 0.15), bz = cz + range(-0.15, 0.15);
      tmp.position.set(bx, ground(bx, bz) - 0.14, bz);
      tmp.rotation.set(range(-0.16, 0.16), rand() * Math.PI * 2, range(-0.16, 0.16));
      tmp.scale.set(range(0.85, 1.3), range(0.62, 1.35), 1); tmp.updateMatrix();
      reedCopies.push({ matrix: tmp.matrix.clone(), tint: new THREE.Color(range(0.76, 1.08), range(0.82, 1.12), range(0.7, 0.98)) });
    }
    if (rand() > 0.58) {
      const stem = new THREE.Mesh(stalkGeo, stalkMat);
      stem.position.set(cx + range(-0.08, 0.08), baseGy - 0.14, cz + range(-0.08, 0.08));
      stem.scale.y = range(0.82, 1.18);
      stem.rotation.set(range(-0.08, 0.08), 0, range(-0.08, 0.08));
      const head = new THREE.Mesh(cattailHeadGeo, headMat);
      head.position.set(0, 0.86, 0); stem.add(head); scene.add(stem);
    }
  }
  if (reedCopies.length) {
    const reeds = new THREE.InstancedMesh(bladeGeo, reedMat, reedCopies.length);
    reedCopies.forEach(({ matrix, tint }, i) => { reeds.setMatrixAt(i, matrix); reeds.setColorAt(i, tint); });
    reeds.castShadow = true; reeds.receiveShadow = true; scene.add(reeds);
  }

  // Granite Toro lantern with REAL mossy_rock PBR texture
  const stoneMat = new THREE.MeshStandardMaterial({ map: stoneDiff, normalMap: stoneNor, color: 0xadb1a9, roughness: 0.92 });
  const flameMat = new THREE.MeshStandardMaterial({ color: 0xffd592, emissive: 0xff9b38, emissiveIntensity: 1.0, roughness: 0.4 });
  const lantern = buildToroLantern(stoneMat, flameMat);
  const lx = -1.02, lz = -3.48;
  lantern.position.set(lx, ground(lx, lz) - 0.02, lz);
  lantern.rotation.y = 0.45;
  scene.add(lantern);

  const lanternLight = new THREE.PointLight(0xffa448, 0.85, 5.2, 2.0);
  lanternLight.position.set(lx, lantern.position.y + 0.92, lz);
  scene.add(lanternLight);

  // Cedar viewing pier with REAL weathered_planks PBR maps
  const woodMat = new THREE.MeshStandardMaterial({ map: woodDiff, normalMap: woodNor, roughnessMap: woodRough, color: 0x9b8064, roughness: 0.9 });
  const pier = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.048, 0.175), woodMat);
    plank.position.set(0, 0.28 + (i % 2) * 0.004, -i * 0.195);
    plank.castShadow = true; plank.receiveShadow = true; pier.add(plank);
  }
  for (const px of [-0.58, 0.58]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.09, 1.62), woodMat);
    beam.position.set(px, 0.22, -0.72); pier.add(beam);
    for (const pz of [-0.14, -1.28]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.072, 1.75, 12), woodMat);
      post.position.set(px, -0.52, pz); post.castShadow = true; pier.add(post);
      if (pz === -0.14) {
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.18, 12), woodMat);
        cap.position.set(px, 0.39, pz); pier.add(cap);
      }
    }
  }
  const abutment = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.55, 0.42), stoneMat);
  abutment.position.set(0, 0.02, -1.48); pier.add(abutment);
  pier.position.set(2.35, 0.02, -2.55); pier.rotation.y = -0.78; scene.add(pier);

  // Mount REAL scanned photogrammetry shrub_sorrel_01.gltf across bare woodland banks!
  sorrelGltf.scene.traverse((obj) => {
    if (!obj.isMesh) return;
    const g = obj.geometry.clone();
    g.computeBoundingBox();
    g.translate(0, -g.boundingBox.min.y, 0);
    const mat = obj.material.clone();
    mat.alphaTest = 0.34;
    mat.side = THREE.DoubleSide;
    mat.transparent = false;
    mat.depthWrite = true;
    applyFoliageWindShader(mat, breezeUniform, sunDirUniform, 0.014, new THREE.Color(0.68, 1.08, 0.34));
    const copies = [];
    for (let i = 0; i < 42; i++) {
      const a = rand() * Math.PI * 2;
      const r = shoreRadius(a) + range(0.28, 2.75);
      const sx = Math.sin(a) * r, sz = -Math.cos(a) * r;
      const gy = ground(sx, sz);
      if (gy < 0.05) continue;
      tmp.position.set(sx, gy - 0.08, sz);
      tmp.rotation.set(range(-0.1, 0.1), rand() * Math.PI * 2, range(-0.1, 0.1));
      const sc = range(0.75, 1.65);
      tmp.scale.set(sc, sc * range(0.85, 1.25), sc); tmp.updateMatrix();
      copies.push({ matrix: tmp.matrix.clone(), tint: new THREE.Color(range(0.76, 1.08), range(0.82, 1.12), range(0.68, 0.96)) });
    }
    if (copies.length) {
      const mesh = new THREE.InstancedMesh(g, mat, copies.length);
      copies.forEach(({ matrix, tint }, i) => { mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, tint); });
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.computeBoundingSphere(); scene.add(mesh);
    }
  });

  // Flowering Japanese Water Irises (Iris ensata) along the wet rocky shoreline
  const irisBladeGeo = new THREE.PlaneGeometry(0.036, 0.62, 1, 5);
  irisBladeGeo.translate(0, 0.31, 0);
  const ibp = irisBladeGeo.attributes.position;
  for (let i = 0; i < ibp.count; i++) {
    const t = ibp.getY(i) / 0.62;
    ibp.setX(i, ibp.getX(i) * (1 - t * 0.88));
    ibp.setZ(i, t * t * 0.14);
  }
  irisBladeGeo.computeVertexNormals();
  const irisLeafMat = new THREE.MeshStandardMaterial({ color: 0x3f6b30, roughness: 0.65, side: THREE.DoubleSide });
  applyFoliageWindShader(irisLeafMat, breezeUniform, sunDirUniform, 0.025, new THREE.Color(0.65, 1.05, 0.3));
  const irisPetalGeo = buildCurvedPetalGeometry(0.044, 0.095);
  const irisPurpleMat = new THREE.MeshStandardMaterial({ color: 0x5c3698, emissive: 0x1d0e38, emissiveIntensity: 0.12, roughness: 0.48, side: THREE.DoubleSide });
  const irisIvoryMat = new THREE.MeshStandardMaterial({ color: 0xf4eff8, emissive: 0x241d2e, emissiveIntensity: 0.08, roughness: 0.48, side: THREE.DoubleSide });

  function addIrisClump(cx, cz, mat) {
    const gy = ground(cx, cz);
    const group = new THREE.Group();
    group.position.set(cx, gy - 0.10, cz);
    for (let i = 0; i < 8; i++) {
      const b = new THREE.Mesh(irisBladeGeo, irisLeafMat);
      const a = (i / 8) * Math.PI * 2 + rand() * 0.3;
      b.rotation.set(0.22 + rand() * 0.18, a, 0, 'YXZ');
      b.scale.setScalar(range(0.75, 1.15));
      b.castShadow = true;
      group.add(b);
    }
    for (let f = 0; f < 3; f++) {
      const fx = (rand() - 0.5) * 0.14, fz = (rand() - 0.5) * 0.14;
      const h = 0.46 + rand() * 0.22;
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.007, h, 5), irisLeafMat);
      st.position.set(fx, h * 0.5, fz);
      const bloom = new THREE.Group();
      bloom.position.set(fx, h, fz);
      // 3 drooping outer falls + 3 upright standards
      for (let p = 0; p < 3; p++) {
        const fall = new THREE.Mesh(irisPetalGeo, mat);
        fall.rotation.y = (p / 3) * Math.PI * 2;
        fall.rotation.x = 1.28;
        bloom.add(fall);
        const std = new THREE.Mesh(irisPetalGeo, mat);
        std.rotation.y = (p / 3) * Math.PI * 2 + Math.PI / 3;
        std.rotation.x = 0.38;
        std.scale.set(0.68, 0.78, 0.68);
        bloom.add(std);
      }
      const center = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 5), new THREE.MeshStandardMaterial({ color: 0xf4c83c, roughness: 0.6 }));
      bloom.add(center);
      group.add(st, bloom);
    }
    scene.add(group);
  }
  [
    [-2.68, -1.25, irisPurpleMat], [-2.18, -2.52, irisIvoryMat],
    [-0.45, -3.55, irisPurpleMat], [1.45, -3.18, irisPurpleMat],
    [2.65, -1.65, irisIvoryMat], [2.95, 1.35, irisPurpleMat],
    [-2.62, 1.65, irisIvoryMat], [0.65, -3.62, irisIvoryMat],
  ].forEach(([x, z, m]) => addIrisClump(x, z, m));

  // Decorative autumn azalea bushes built from layered alpha-tested leaf-sprig cards & 5-petal blossoms
  function createAzaleaSprigTexture(bloomHex = null) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);
    const sRng = createRng(bloomHex ? bloomHex.charCodeAt(1) * 997 : 4242);
    // Fine dark woody twig branches fanning upward
    ctx.strokeStyle = '#3b2b1d';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (let b = 0; b < 5; b++) {
      const ang = -1.25 + (b / 4) * 2.5 + (sRng() - 0.5) * 0.2;
      ctx.beginPath();
      ctx.moveTo(128, 240);
      ctx.quadraticCurveTo(128 + Math.sin(ang) * 48, 170, 128 + Math.sin(ang) * 96, 128 - Math.cos(ang) * 82);
      ctx.stroke();
    }
    // Dense glossy oval evergreen azalea leaves with midrib highlight
    const leafColors = ['#1f3e1d', '#284d23', '#315c29', '#3b682c', '#234420'];
    for (let i = 0; i < 68; i++) {
      const a = -1.42 + sRng() * 2.84;
      const dist = 26 + Math.pow(sRng(), 0.72) * 102;
      const lx = 128 + Math.sin(a) * dist;
      const ly = 212 - Math.cos(a) * dist * 0.96;
      const lw = 14 + sRng() * 11;
      const lh = 7 + sRng() * 5;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(a + (sRng() - 0.5) * 1.1);
      ctx.fillStyle = leafColors[Math.floor(sRng() * leafColors.length)];
      ctx.beginPath();
      ctx.ellipse(0, 0, lw, lh, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(130, 175, 92, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-lw * 0.75, 0);
      ctx.lineTo(lw * 0.75, 0);
      ctx.stroke();
      ctx.restore();
    }
    // Optional clustered 5-petal ruffled azalea blossoms nestled in foliage tips
    if (bloomHex) {
      const nBlooms = 6 + Math.floor(sRng() * 3);
      for (let i = 0; i < nBlooms; i++) {
        const bx = 56 + sRng() * 144;
        const by = 48 + sRng() * 112;
        const r = 10 + sRng() * 5;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(sRng() * Math.PI * 2);
        for (let p = 0; p < 5; p++) {
          ctx.save();
          ctx.rotate((p / 5) * Math.PI * 2);
          ctx.fillStyle = bloomHex;
          ctx.beginPath();
          ctx.ellipse(r * 0.78, 0, r * 0.72, r * 0.46, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(255, 224, 214, 0.42)';
          ctx.beginPath();
          ctx.ellipse(r * 0.56, 0, r * 0.38, r * 0.24, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#f8e094';
        ctx.beginPath();
        ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  const azaleaBaseMat = new THREE.MeshStandardMaterial({
    map: createAzaleaSprigTexture(null),
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.74,
  });
  const azaleaPinkMat = new THREE.MeshStandardMaterial({
    map: createAzaleaSprigTexture('#d6496e'),
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.66,
  });
  const azaleaCoralMat = new THREE.MeshStandardMaterial({
    map: createAzaleaSprigTexture('#df633d'),
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.66,
  });
  applyFoliageWindShader(azaleaBaseMat, breezeUniform, sunDirUniform, 0.015, new THREE.Color(0.58, 0.96, 0.28));
  applyFoliageWindShader(azaleaPinkMat, breezeUniform, sunDirUniform, 0.016, new THREE.Color(0.95, 0.55, 0.62));
  applyFoliageWindShader(azaleaCoralMat, breezeUniform, sunDirUniform, 0.016, new THREE.Color(0.98, 0.62, 0.38));

  const azaleaCardGeo = new THREE.PlaneGeometry(0.46, 0.42, 2, 2);
  azaleaCardGeo.translate(0, 0.20, 0);
  const acp = azaleaCardGeo.attributes.position;
  for (let i = 0; i < acp.count; i++) {
    const x = acp.getX(i), y = acp.getY(i);
    acp.setZ(i, -0.055 * (x * x * 4.0) + 0.04 * (y * y));
  }
  azaleaCardGeo.computeVertexNormals();

  function addAzaleaBush(cx, cz, radius, bloomMat) {
    const gy = ground(cx, cz);
    const bush = new THREE.Group();
    bush.position.set(cx, gy - 0.10, cz);
    const cards = 26;
    for (let i = 0; i < cards; i++) {
      const a = (i / cards) * Math.PI * 2 + range(-0.22, 0.22);
      const ring = i < 8 ? 0.18 : i < 18 ? 0.48 : 0.78;
      const dist = radius * ring * range(0.78, 1.12);
      const mat = i % 3 === 0 ? azaleaBaseMat : bloomMat;
      const card = new THREE.Mesh(azaleaCardGeo, mat);
      card.position.set(Math.cos(a) * dist, (1 - ring) * radius * 0.26, Math.sin(a) * dist);
      card.rotation.order = 'YXZ';
      card.rotation.y = -a + Math.PI * 0.5 + range(-0.65, 0.65);
      card.rotation.x = 0.28 + ring * 0.52 + range(-0.18, 0.18);
      const sc = radius * range(1.32, 1.95) * (1.0 - ring * 0.22);
      card.scale.set(sc, sc * range(0.82, 1.12), sc);
      card.castShadow = true;
      card.receiveShadow = true;
      bush.add(card);
    }
    scene.add(bush);
  }
  addAzaleaBush(-2.15, -3.55, 0.52, azaleaCoralMat);
  addAzaleaBush(0.15, -4.15, 0.62, azaleaPinkMat);
  addAzaleaBush(3.25, -3.15, 0.56, azaleaCoralMat);
  addAzaleaBush(-3.65, -0.75, 0.48, azaleaPinkMat);
  addAzaleaBush(3.95, 1.85, 0.58, azaleaCoralMat);

  // Rustic split-bamboo Japanese garden fence (takegaki) softly framing the rear ridge
  const bambooMat = new THREE.MeshStandardMaterial({ color: 0x8e7c4c, roughness: 0.68 });
  const bambooGreenMat = new THREE.MeshStandardMaterial({ color: 0x61733b, roughness: 0.52 });
  const twineMat = new THREE.MeshStandardMaterial({ color: 0x2a231c, roughness: 0.95 });
  const fencePts = [];
  for (let i = 0; i <= 10; i++) {
    const a = -0.95 + (i / 10) * 1.9; // curved arc across far rear bank behind lantern & pier
    const r = shoreRadius(a) + 1.85;
    fencePts.push(new THREE.Vector3(Math.sin(a) * r, ground(Math.sin(a) * r, -Math.cos(a) * r), -Math.cos(a) * r));
  }
  const postGeoF = new THREE.CylinderGeometry(0.036, 0.042, 1.35, 8);
  for (let i = 0; i < fencePts.length; i++) {
    const p = fencePts[i];
    const post = new THREE.Mesh(postGeoF, bambooMat);
    post.position.set(p.x, p.y + 0.38, p.z);
    post.castShadow = true; post.receiveShadow = true;
    scene.add(post);
    if (i < fencePts.length - 1) {
      const q = fencePts[i + 1];
      const len = p.distanceTo(q);
      for (const railY of [0.35, 0.68, 0.92]) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, len, 6), bambooMat);
        const mid = p.clone().lerp(q, 0.5);
        rail.position.set(mid.x, mid.y + railY, mid.z);
        rail.lookAt(q.x, q.y + railY, q.z);
        rail.rotateX(Math.PI / 2);
        rail.castShadow = true;
        scene.add(rail);
      }
      // Subtle dark palm-twine lashing knots
      const knot = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.008, 6, 12), twineMat);
      knot.rotation.x = Math.PI / 2;
      knot.position.set(p.x, p.y + 0.68, p.z);
      scene.add(knot);
    }
  }

  // Mossy fallen cedar log nestled beside the rear-right shoreline with tiny shelf fungi
  const log = createBranchMesh([
    new THREE.Vector3(2.85, ground(2.85, -0.35) - 0.06, -0.35),
    new THREE.Vector3(3.38, ground(3.38, 0.38) + 0.02, 0.38),
    new THREE.Vector3(3.75, ground(3.75, 1.05) - 0.08, 1.05),
  ], 0.19, 0.13, 12, 14, barkMat).mesh;
  scene.add(log);
  const fungiMat = new THREE.MeshStandardMaterial({ color: 0xdecbb0, roughness: 0.72 });
  for (let i = 0; i < 6; i++) {
    const fg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.02, 0.014, 10, 1, false, 0, Math.PI), fungiMat);
    fg.position.set(3.22 + i * 0.08, ground(3.22 + i * 0.08, 0.18 + i * 0.08) + 0.11, 0.18 + i * 0.08);
    fg.rotation.y = rand() * Math.PI * 2;
    scene.add(fg);
  }

  // Authentic Shishi-Odoshi (Japanese bamboo deer-scarer fountain) pouring live rippling stream!
  const fountain = new THREE.Group();
  const fx = -2.42, fz = -1.68;
  const fBaseY = Math.max(0.06, ground(fx, fz));
  fountain.position.set(fx, fBaseY, fz);
  fountain.rotation.y = 0.68; // aims gracefully toward center pond

  // Cradle stone resting deeply into bank
  const fStone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 1), stoneMat);
  fStone.scale.set(1.25, 0.65, 1.15);
  fStone.position.set(0, -0.02, -0.08);
  fountain.add(fStone);

  // Two vertical bamboo support forks
  for (const sx of [-0.11, 0.11]) {
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.56, 8), bambooGreenMat);
    fork.position.set(sx, 0.18, 0.0);
    fork.castShadow = true;
    fountain.add(fork);
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 8), bambooMat);
  axle.rotation.z = Math.PI / 2;
  axle.position.set(0, 0.36, 0.0);
  fountain.add(axle);

  // Slanted bamboo supply spout
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.58, 10), bambooGreenMat);
  spout.position.set(0, 0.54, -0.18);
  spout.rotation.x = 1.24;
  spout.castShadow = true;
  fountain.add(spout);

  // Pivoting tipping bamboo clapper tube
  const clapperPivot = new THREE.Group();
  clapperPivot.position.set(0, 0.36, 0.0);
  const clapper = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.56, 12), bambooGreenMat);
  clapper.rotation.x = Math.PI / 2 - 0.18;
  clapper.position.set(0, 0.01, 0.04);
  clapper.castShadow = true;
  clapperPivot.add(clapper);
  fountain.add(clapperPivot);

  // Continuous sparkling translucent water arc from spout into pond
  const streamCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.44, 0.09),
    new THREE.Vector3(0, 0.32, 0.28),
    new THREE.Vector3(0, 0.14, 0.46),
    new THREE.Vector3(0, -fBaseY - 0.02, 0.62),
  ]);
  const streamMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff8ff,
    transparent: true,
    opacity: 0.62,
    roughness: 0.05,
    metalness: 0.05,
    clearcoat: 1.0,
  });
  const streamMesh = new THREE.Mesh(new THREE.TubeGeometry(streamCurve, 14, 0.012, 8, false), streamMat);
  fountain.add(streamMesh);
  scene.add(fountain);

  // Compute world-space landing point of the fountain stream for live pond ripples!
  fountain.updateMatrixWorld(true);
  const fountainDropWorld = new THREE.Vector3(0, -fBaseY, 0.62).applyMatrix4(fountain.matrixWorld);

  // Upgraded Botanical Sacred Lotus (Nelumbo nucifera) pads, blossoms, buds & submerged curved stems!
  const padTex = createLotusPadTextures(512);
  const padGeo = new THREE.CircleGeometry(1, 36, 0.16, Math.PI * 2 - 0.32);
  padGeo.rotateX(-Math.PI / 2);
  const pp = padGeo.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    const rx = pp.getX(i), rz = pp.getZ(i);
    const d = Math.hypot(rx, rz), a = Math.atan2(rz, rx);
    pp.setY(i, Math.pow(d, 2.8) * 0.075 + 0.026 * Math.sin(a * 11.0) * d * d);
  }
  padGeo.computeVertexNormals();
  const padMat = new THREE.MeshPhysicalMaterial({
    map: padTex.map,
    normalMap: padTex.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.36,
    clearcoat: 0.35,
    clearcoatRoughness: 0.28,
    side: THREE.DoubleSide,
  });

  const stemMat = new THREE.MeshStandardMaterial({ color: 0x3b5828, roughness: 0.72 });
  const petalPinkTex = createLotusPetalTexture('pink');
  const petalIvoryTex = createLotusPetalTexture('ivory');
  const bloomPetalGeo = buildCurvedPetalGeometry(0.088, 0.155);
  const lotusMatPink = new THREE.MeshPhysicalMaterial({
    map: petalPinkTex,
    roughness: 0.38,
    side: THREE.DoubleSide,
    sheen: 0.48,
    sheenColor: new THREE.Color(0xffd2de),
  });
  const lotusMatIvory = new THREE.MeshPhysicalMaterial({
    map: petalIvoryTex,
    roughness: 0.38,
    side: THREE.DoubleSide,
    sheen: 0.42,
    sheenColor: new THREE.Color(0xfff6e8),
  });

  const lilyPads = [];
  for (const [x, z, r, yaw, bloomKind] of [
    [-1.48, 1.42, 0.25, 0.8, 'pink'], [-1.82, 1.05, 0.20, 2.2, null],
    [-1.16, 1.72, 0.18, 3.6, 'bud'], [-2.02, 1.62, 0.22, 1.3, null],
    [1.35, -1.78, 0.25, 2.8, 'ivory'], [1.76, -1.48, 0.18, 0.4, 'bud'],
    [1.02, -2.02, 0.20, 4.1, null], [-0.95, -2.08, 0.19, 1.9, null],
    [-0.62, -2.35, 0.18, 3.1, 'pink'],
  ]) {
    const group = new THREE.Group();
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.scale.setScalar(r); pad.rotation.y = yaw;
    pad.castShadow = true; pad.receiveShadow = true;
    group.add(pad);

    // Submerged curved dark-olive stem reaching down to pond bed
    const stem = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.005, 0),
        new THREE.Vector3(0.03, -0.18, -0.02),
        new THREE.Vector3(-0.02, -0.45, 0.04),
      ]), 8, 0.009, 6, false),
      stemMat
    );
    group.add(stem);

    if (bloomKind === 'pink' || bloomKind === 'ivory') {
      const f = createSacredLotusBloom(bloomPetalGeo, bloomKind === 'pink' ? lotusMatPink : lotusMatIvory, 0.92, 1.0);
      f.position.y = 0.016;
      group.add(f);
    } else if (bloomKind === 'bud') {
      // Unopened pointed rose-pink lotus bud rising above the pad
      const budStem = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.14, 6), stemMat);
      budStem.position.set(r * 0.22, 0.07, -r * 0.12);
      const bud = createSacredLotusBloom(bloomPetalGeo, lotusMatPink, 0.48, 0.12);
      bud.position.set(r * 0.22, 0.135, -r * 0.12);
      group.add(budStem, bud);
    }

    group.position.set(x, 0.008, z); scene.add(group);
    lilyPads.push({ group, x, z, r, yaw });
  }

  // Drifting fallen Japanese maple leaves
  const floatingLeaves = [];
  const singleLeafGeo = new THREE.PlaneGeometry(0.11, 0.11, 2, 2);
  singleLeafGeo.rotateX(-Math.PI / 2);
  const lp = singleLeafGeo.attributes.position;
  for (let i = 0; i < lp.count; i++) lp.setY(i, (lp.getX(i) ** 2 + lp.getZ(i) ** 2) * 1.6);
  singleLeafGeo.computeVertexNormals();
  const leafMats = ['#b82714', '#d4421d', '#dc7620', '#9c2015'].map((c) => new THREE.MeshStandardMaterial({
    map: createSingleMapleLeafTexture(128, c), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.35,
  }));
  for (let i = 0; i < 28; i++) {
    const a = rand() * Math.PI * 2, rad = 0.72 + rand() * 2.18;
    const mesh = new THREE.Mesh(singleLeafGeo, leafMats[i % leafMats.length]);
    mesh.scale.setScalar(0.65 + rand() * 0.62); mesh.rotation.y = rand() * Math.PI * 2;
    mesh.receiveShadow = true; scene.add(mesh);
    floatingLeaves.push({ mesh, baseX: Math.cos(a) * rad, baseZ: Math.sin(a) * rad, yaw: mesh.rotation.y, phase: rand() * Math.PI * 2, driftR: 0.08 + rand() * 0.14, driftSpeed: 0.15 + rand() * 0.15 });
  }

  function update(time, water) {
    for (const pad of lilyPads) {
      const h = water.sample(pad.x, pad.z);
      const hx = water.sample(pad.x + pad.r * 0.65, pad.z) - water.sample(pad.x - pad.r * 0.65, pad.z);
      const hz = water.sample(pad.x, pad.z + pad.r * 0.65) - water.sample(pad.x, pad.z - pad.r * 0.65);
      pad.group.position.y = h + 0.008;
      pad.group.rotation.z = THREE.MathUtils.clamp(-hx * 1.4, -0.35, 0.35);
      pad.group.rotation.x = THREE.MathUtils.clamp(hz * 1.4, -0.35, 0.35);
    }
    for (const lf of floatingLeaves) {
      const x = lf.baseX + Math.sin(time * lf.driftSpeed + lf.phase) * lf.driftR;
      const z = lf.baseZ + Math.cos(time * lf.driftSpeed * 0.8 + lf.phase) * lf.driftR;
      const h = water.sample(x, z);
      const hx = water.sample(x + 0.06, z) - water.sample(x - 0.06, z);
      const hz = water.sample(x, z + 0.06) - water.sample(x, z - 0.06);
      lf.mesh.position.set(x, h + 0.005, z);
      lf.mesh.rotation.set(hz * 3.2, lf.yaw + Math.sin(time * 0.3 + lf.phase) * 0.25, -hx * 3.2);
    }
    // Gentle periodic shishi-odoshi bamboo clapper rocking cycle (fills -> tips -> rebounds)
    const cycle = (time % 6.5) / 6.5;
    let tipAngle = 0;
    if (cycle > 0.72 && cycle < 0.84) {
      const u = (cycle - 0.72) / 0.12;
      tipAngle = Math.sin(u * Math.PI * 0.5) * 0.65;
    } else if (cycle >= 0.84) {
      const u = (cycle - 0.84) / 0.16;
      tipAngle = (1 - u) * 0.65 * Math.cos(u * Math.PI * 2.5) * (1 - u * 0.4);
    }
    clapperPivot.rotation.x = tipAngle;
    // Shimmering stream pulse
    streamMat.opacity = 0.52 + 0.14 * Math.sin(time * 18.0);

    const flick = 0.92 + 0.08 * Math.sin(time * 8.3) + 0.05 * Math.sin(time * 19.7);
    lanternLight.intensity = (lanternLight.userData.baseIntensity ?? 0.65) * flick;
    flameMat.emissiveIntensity = (lanternLight.userData.baseGlow ?? 1.0) * flick;
  }

  function setLanternGlow(glow) {
    lanternLight.userData.baseIntensity = glow;
    lanternLight.userData.baseGlow = glow * 1.25;
  }
  setLanternGlow(0.65);

  return { update, setLanternGlow, lilyPads, fountainDropWorld };
}
