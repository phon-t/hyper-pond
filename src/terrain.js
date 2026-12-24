import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

function createRng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

const s = Math.sin;
const c = Math.cos;

export function shoreRadius(a) {
  return 3.55 + 0.30 * s(3 * a + 1.05) + 0.22 * s(4 * a - 0.55) + 0.14 * c(7 * a) + 0.09 * s(11 * a);
}

export function ground(x, z) {
  const r = Math.hypot(x, z);
  const a = Math.atan2(x, -z);
  const d = r - shoreRadius(a);
  const detail = 0.036 * c(x * 1.85 + z * 4.1)
    + 0.02 * s(x * 5.3 - z * 3.9)
    + 0.014 * s(x * 15.2 + z * 6.4) * c(x * 8.1 - z * 10.7);
  const shelf = 0.11 * s(x * 1.5 + 0.45) * c(z * 1.78) + 0.045 * s(x * 1.2 - z * 2.75);
  if (d < 0) {
    return -0.032 + Math.tanh(d * 0.52) * 0.72 + detail + shelf * Math.min(1, -d);
  }
  const bankLift = 0.18 * d + 0.48 * Math.tanh(d * 0.92);
  const hills = Math.min(1, d * 0.52) * (
    0.34 * s(x * 0.72 - z * 0.56)
    + 0.21 * s(z * 1.08 + x * 0.42)
    + 0.62 * s(a * 3.1 + 1.9) * s(a * 3.1 + 1.9)
  );
  return -0.032 + bankLift + detail + hills;
}

export const emergentRocks = [];

const texLoader = new THREE.TextureLoader();
const gltfLoader = new GLTFLoader();

async function loadPBRMap(path, isSRGB = false, repeat = 1) {
  const tex = await texLoader.loadAsync(path);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 8;
  if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function applyWetShorelineShader(mat, mossDiff, mossNor) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uMossTex: { value: mossDiff }, uMossNor: { value: mossNor } });
    shader.vertexShader = 'varying vec3 vRockWP, vRockWN;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vRockWP = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
        vRockWN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
      #else
        vRockWP = (modelMatrix * vec4(position, 1.0)).xyz;
        vRockWN = normalize(mat3(modelMatrix) * normal);
      #endif`
    );
    shader.fragmentShader = 'varying vec3 vRockWP, vRockWN; uniform sampler2D uMossTex, uMossNor;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `
        #include <map_fragment>
        vec3 wp = vRockWP * 0.72;
        vec3 wn = normalize(vRockWN);
        vec3 w = pow(abs(wn), vec3(4.0));
        w /= max(0.001, dot(w, vec3(1.0)));
        vec3 mossCol = texture2D(uMossTex, wp.xz).rgb * w.y
                     + texture2D(uMossTex, wp.zy).rgb * w.x
                     + texture2D(uMossTex, wp.xy).rgb * w.z;
        float pore = texture2D(uMossNor, wp.xz * 1.4).g - 0.5;
        float wet = 1.0 - smoothstep(0.004, 0.21, vRockWP.y - 0.032 * pore);
        float upMoss = smoothstep(0.26, 0.78, wn.y + pore * 0.35) * (1.0 - 0.94 * wet);
        diffuseColor.rgb = mix(diffuseColor.rgb, mossCol * vec3(0.85, 1.12, 0.76), upMoss * 0.58);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.38, 0.46, 0.48), wet * wet);
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        float wetR = 1.0 - smoothstep(0.004, 0.21, vRockWP.y);
        roughnessFactor = mix(roughnessFactor, 0.16, wetR * 0.95);
      `);
  };
}

function buildOrganicRock(seed, flattenY = 0.65, segW = 24, segH = 18) {
  const geo = new THREE.SphereGeometry(1, segW, segH);
  const pos = geo.attributes.position;
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const strata = 0.068 * s(p.y * 6.2 + seed * 1.7) + 0.025 * c(p.y * 12.8 - seed * 3.1);
    const lump = 0.18 * s(p.x * 2.1 + seed * 3.1) * c(p.z * 2.3 - seed * 1.7)
      + 0.11 * c(p.y * 3.2 + p.x * 2.7 + seed * 5.4);
    p.multiplyScalar(1.0 + lump + strata);
    p.y *= flattenY;
    if (p.y < -0.34) p.y = -0.34 + (p.y + 0.34) * 0.38;
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Loads REAL 1k CC0 Poly Haven PBR textures (river_small_rocks, forest_leaves_02, mossy_rock)
 * and REAL scanned photogrammetry rock models (rock_07.gltf, rock_09.gltf).
 */
export async function buildTerrainAndRocks(scene) {
  const rand = createRng(9045123);
  const range = (lo, hi) => lo + rand() * (hi - lo);

  const [bedDiff, bedNor, bedRough, groundDiff, groundNor, groundRough, rockDiff, rockNor, rockRough, rock07, rock09] = await Promise.all([
    loadPBRMap(`${import.meta.env.BASE_URL}assets/riverbed/diff.jpg`, true),
    loadPBRMap(`${import.meta.env.BASE_URL}assets/riverbed/nor.jpg`),
    loadPBRMap(`${import.meta.env.BASE_URL}assets/riverbed/rough.jpg`),
    loadPBRMap(`${import.meta.env.BASE_URL}assets/forest_ground/diff.jpg`, true),
    loadPBRMap(`${import.meta.env.BASE_URL}assets/forest_ground/nor.jpg`),
    loadPBRMap(`${import.meta.env.BASE_URL}assets/forest_ground/rough.jpg`),
    loadPBRMap(`${import.meta.env.BASE_URL}assets/mossy_rock/diff.jpg`, true),
    loadPBRMap(`${import.meta.env.BASE_URL}assets/mossy_rock/nor.jpg`),
    loadPBRMap(`${import.meta.env.BASE_URL}assets/mossy_rock/rough.jpg`),
    gltfLoader.loadAsync(`${import.meta.env.BASE_URL}assets/rock_07/rock_07.gltf`),
    gltfLoader.loadAsync(`${import.meta.env.BASE_URL}assets/rock_09/rock_09.gltf`),
  ]);

  // High-density pond basin & rolling woodland floor using REAL photographed PBR maps
  const geo = new THREE.PlaneGeometry(2, 2, 136, 136);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const expand = (t) => 5.6 * t + 36 * Math.pow(t, 7);
  for (let i = 0; i < pos.count; i++) {
    const x = expand(pos.getX(i));
    const z = expand(pos.getZ(i));
    pos.setXYZ(i, x, ground(x, z), z);
    uv.setXY(i, x * 0.55, z * 0.55);
  }
  geo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: bedDiff,
    normalMap: bedNor,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: bedRough,
    roughness: 0.92,
    metalness: 0.0,
  });

  terrainMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uForestDiff: { value: groundDiff },
      uForestNor: { value: groundNor },
      uForestRough: { value: groundRough },
    });
    shader.vertexShader = 'varying vec3 vLandPos;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvLandPos = position;'
    );
    shader.fragmentShader = 'varying vec3 vLandPos; uniform sampler2D uForestDiff, uForestNor, uForestRough;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `
        float bankMask = smoothstep(-0.08, 0.22, vLandPos.y);
        float wetBand = 1.0 - smoothstep(-0.02, 0.16, vLandPos.y);
        vec2 fUV1 = vLandPos.xz * 0.42;
        vec2 fUV2 = vLandPos.xz * 0.17 + vec2(2.7, -1.9);
        float macro = 0.5 + 0.5 * sin(vLandPos.x * 0.46 + vLandPos.z * 0.34);
        vec3 pebbleCol = mix(texture2D(map, vMapUv).rgb, texture2D(map, vMapUv * 0.48 + vec2(1.5, 3.3)).rgb, 0.32) * vec3(1.16, 1.22, 1.22);
        vec3 leafCol = mix(texture2D(uForestDiff, fUV1).rgb, texture2D(uForestDiff, fUV2).rgb, macro * 0.48);
        vec3 groundCol = mix(pebbleCol, leafCol, bankMask);
        groundCol *= mix(1.0, 0.52, wetBand * bankMask);
        diffuseColor.rgb *= groundCol;
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        float rFor = texture2D(uForestRough, vLandPos.xz * 0.42).g;
        float wetR = 1.0 - smoothstep(-0.01, 0.15, vLandPos.y);
        roughnessFactor = mix(mix(roughnessFactor, rFor, smoothstep(-0.08, 0.22, vLandPos.y)), 0.19, wetR * 0.9);
      `);
  };

  const terrainMesh = new THREE.Mesh(geo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.name = 'Photorealistic pond basin and woodland floor';
  scene.add(terrainMesh);

  // Extract real scanned rock meshes & apply wet shoreline darkening shader
  const scannedParts = [];
  for (const gltf of [rock07, rock09]) {
    gltf.scene.traverse((obj) => {
      if (!obj.isMesh) return;
      const g = obj.geometry.clone();
      g.computeBoundingBox();
      const box = g.boundingBox;
      const mid = box.getCenter(new THREE.Vector3());
      const dim = box.getSize(new THREE.Vector3());
      g.translate(-mid.x, -box.min.y, -mid.z);
      const mat = obj.material.clone();
      mat.roughness = 0.92;
      applyWetShorelineShader(mat, rockDiff, rockNor);
      scannedParts.push({ g, mat, dim, copies: [] });
    });
  }

  // Real mossy rock PBR material for smooth background & cobble rocks
  const rockPbrMat = new THREE.MeshStandardMaterial({
    map: rockDiff,
    normalMap: rockNor,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: rockRough,
    roughness: 0.9,
  });
  applyWetShorelineShader(rockPbrMat, rockDiff, rockNor);

  const tmp = new THREE.Object3D();
  emergentRocks.length = 0;

  function placeScannedRock(part, x, z, width, yaw, burial = 0.25, sy = 1.0, recordMeniscus = false) {
    const scale = width / Math.max(part.dim.x, part.dim.z);
    const gy = ground(x, z);
    tmp.scale.set(scale, scale * sy, scale * range(0.88, 1.14));
    tmp.position.set(x, gy - scale * sy * part.dim.y * burial, z);
    tmp.rotation.set(range(-0.14, 0.14), yaw, range(-0.14, 0.14), 'YXZ');
    tmp.updateMatrix();
    const tone = range(0.82, 1.14);
    part.copies.push({ matrix: tmp.matrix.clone(), tint: new THREE.Color(tone, tone * range(0.95, 1.04), tone * range(0.92, 1.04)) });
    if (recordMeniscus) emergentRocks.push({ x, z, r: width * 0.4 });
  }

  // Hero shoreline & emergent island boulders using REAL scanned photogrammetry rocks!
  const heroRocks = [
    [-2.78, -2.38, 1.65, 0.92, 0.34, false],
    [-2.05, -3.05, 1.15, 0.85, 0.32, false],
    [-1.42, -3.52, 1.38, 0.95, 0.36, false],
    [0.52, -3.78, 1.48, 0.82, 0.36, false],
    [1.82, -3.22, 1.56, 0.90, 0.35, false],
    [2.88, -2.28, 1.35, 0.80, 0.36, false],
    [-3.42, 0.42, 1.75, 1.02, 0.35, false],
    [3.58, 0.72, 1.72, 0.86, 0.36, false],
    [-2.02, -0.92, 0.82, 0.92, 0.24, true],
    [-1.58, -1.24, 0.58, 0.88, 0.22, true],
    [2.04, -1.48, 0.84, 0.95, 0.24, true],
    [2.38, 0.42, 0.68, 0.88, 0.22, true],
  ];
  heroRocks.forEach(([x, z, w, sy, burial, men], idx) => {
    placeScannedRock(scannedParts[idx % scannedParts.length], x, z, w, rand() * Math.PI * 2, burial, sy, men);
  });

  // Flat basalt stepping stones across the clear shallow northeast cove
  const steppingStones = [
    [1.15, 2.18, 0.30, 0.26],
    [1.72, 1.72, 0.33, 0.28],
    [2.22, 1.18, 0.29, 0.25],
  ];
  const flatGeo = buildOrganicRock(4.3, 0.44, 24, 16);
  const flatCopies = [];
  for (const [x, z, rx, rz] of steppingStones) {
    const gy = ground(x, z);
    const h = Math.max(0.24, -gy + 0.09);
    tmp.position.set(x, 0.032 - h * 0.45, z);
    tmp.scale.set(rx, h, rz);
    tmp.rotation.set(0, rand() * Math.PI, 0);
    tmp.updateMatrix();
    flatCopies.push({ matrix: tmp.matrix.clone(), tint: new THREE.Color(0.84, 0.86, 0.88) });
    emergentRocks.push({ x, z, r: Math.max(rx, rz) * 0.86 });
  }

  // Secondary bank rock scatter & submerged river cobbles (refraction + caustics!)
  const pebbleGeo = buildOrganicRock(7.9, 0.44, 14, 10);
  const pebbleCopies = [];
  for (let i = 0; i < 36; i++) {
    const a = rand() * Math.PI * 2;
    const r = shoreRadius(a) + range(-0.35, 1.15);
    placeScannedRock(scannedParts[i % scannedParts.length], Math.sin(a) * r, -Math.cos(a) * r, range(0.45, 0.92), rand() * Math.PI * 2, range(0.28, 0.46), range(0.75, 1.1));
  }
  for (let i = 0; i < 240; i++) {
    const a = rand() * Math.PI * 2;
    const r = 3.5 * Math.sqrt(rand());
    const x = r * Math.sin(a), z = r * Math.cos(a);
    const gy = ground(x, z);
    if (gy > 0.08) continue;
    const sz = 0.055 + Math.pow(rand(), 2.1) * 0.22;
    tmp.position.set(x, gy - sz * 0.16, z);
    tmp.scale.set(sz * range(0.85, 1.25), sz * range(0.5, 0.9), sz * range(0.75, 1.2));
    tmp.rotation.set(range(-0.3, 0.3), rand() * Math.PI * 2, range(-0.3, 0.3), 'YXZ');
    tmp.updateMatrix();
    const tone = range(0.58, 1.16);
    pebbleCopies.push({ matrix: tmp.matrix.clone(), tint: new THREE.Color(tone, tone * range(0.95, 1.05), tone * range(0.92, 1.04)) });
  }

  // Mount instanced scanned rocks
  for (const part of scannedParts) {
    if (!part.copies.length) continue;
    const m = new THREE.InstancedMesh(part.g, part.mat, part.copies.length);
    part.copies.forEach(({ matrix, tint }, i) => { m.setMatrixAt(i, matrix); m.setColorAt(i, tint); });
    m.castShadow = true;
    m.receiveShadow = true;
    m.computeBoundingSphere();
    scene.add(m);
  }
  if (flatCopies.length) {
    const fm = new THREE.InstancedMesh(flatGeo, rockPbrMat, flatCopies.length);
    flatCopies.forEach(({ matrix, tint }, i) => { fm.setMatrixAt(i, matrix); fm.setColorAt(i, tint); });
    fm.castShadow = true;
    fm.receiveShadow = true;
    scene.add(fm);
  }
  if (pebbleCopies.length) {
    const pm = new THREE.InstancedMesh(pebbleGeo, rockPbrMat, pebbleCopies.length);
    pebbleCopies.forEach(({ matrix, tint }, i) => { pm.setMatrixAt(i, matrix); pm.setColorAt(i, tint); });
    pm.receiveShadow = true;
    pm.computeBoundingSphere();
    scene.add(pm);
  }
}
