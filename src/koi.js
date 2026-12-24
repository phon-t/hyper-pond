import * as THREE from 'three';
import { createKoiTextures, createKoiFinTexture } from './textures.js';
import { ground, emergentRocks, shoreRadius } from './terrain.js';

function sampleCurve(pts, t) {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i][0]) {
      const [t0, v0] = pts[i - 1];
      const [t1, v1] = pts[i];
      const u = (t - t0) / Math.max(1e-5, t1 - t0);
      const s = u * u * (3 - 2 * u);
      return v0 + (v1 - v0) * s;
    }
  }
  return pts[pts.length - 1][1];
}

// Refined sleek Nishikigoi anatomy: [t: 0=caudal base -> 1=snout, value]
const WIDTH_PROF = [
  [0.0, 0.008], [0.09, 0.017], [0.22, 0.032], [0.38, 0.056],
  [0.54, 0.074], [0.68, 0.078], [0.78, 0.071], [0.87, 0.052],
  [0.95, 0.029], [1.0, 0.003],
];
const HEIGHT_PROF = [
  [0.0, 0.018], [0.09, 0.028], [0.22, 0.044], [0.40, 0.066],
  [0.58, 0.078], [0.72, 0.072], [0.84, 0.055], [0.94, 0.032],
  [1.0, 0.003],
];
const SPINE_ARCH = [
  [0.0, 0.002], [0.28, 0.006], [0.56, 0.013], [0.80, 0.008], [1.0, -0.008],
];

/**
 * Sleek high-resolution parametric Nishikigoi body (48×28) oriented along +Z.
 */
function buildKoiBodyGeo(lenSegs = 48, radSegs = 28) {
  const length = 0.86;
  const pos = [];
  const uvs = [];
  const idx = [];

  for (let i = 0; i <= lenSegs; i++) {
    const t = i / lenSegs;
    const z = (t - 0.5) * length;
    const hw = sampleCurve(WIDTH_PROF, t);
    const hh = sampleCurve(HEIGHT_PROF, t);
    const arch = sampleCurve(SPINE_ARCH, t);
    const operculum = 1.0 + 0.065 * Math.exp(-Math.pow((t - 0.74) / 0.032, 2));
    // Subtle recessed mouth crease at the tip of the snout
    const mouthNotch = t > 0.96 ? (t - 0.96) / 0.04 : 0;

    for (let j = 0; j <= radSegs; j++) {
      const f = j / radSegs;
      const th = -Math.PI * 0.5 + f * Math.PI * 2;
      const sx = Math.cos(th);
      const sy = Math.sin(th);

      const fullness = sy > 0 ? 1.0 - 0.16 * sy * sy : 1.0 + 0.08 * sy * sy;
      const bellyFlat = sy < 0 ? 0.84 : 1.02;
      const ridge = sy > 0.8 ? 0.004 * Math.pow((sy - 0.8) / 0.2, 2) * Math.sin(t * Math.PI) : 0;
      const yMouth = mouthNotch > 0 && sy < 0 ? 0.003 * mouthNotch : 0;

      pos.push(
        sx * hw * fullness * operculum,
        sy * hh * bellyFlat + arch + ridge + yMouth,
        z
      );
      uvs.push(t, 0.5 + 0.5 * sy);
    }
  }

  const ring = radSegs + 1;
  for (let i = 0; i < lenSegs; i++) {
    for (let j = 0; j < radSegs; j++) {
      const a = i * ring + j;
      const b = a + ring;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function buildTailFinGeo() {
  const geo = new THREE.PlaneGeometry(0.24, 0.30, 14, 16);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i) / 0.12;
    const v = Math.max(0, (0.15 - pos.getY(i)) / 0.30);
    const notch = 1.0 - 0.38 * Math.exp(-ux * ux * 4.2);
    const z = -v * 0.29 * notch;
    const y = ux * (0.018 + v * 0.115);
    const ripple = Math.sin(ux * 10.0) * 0.01 * v * v;
    pos.setXYZ(i, ripple, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildPectoralFinGeo() {
  const geo = new THREE.PlaneGeometry(0.19, 0.15, 10, 10);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = Math.max(0, (pos.getX(i) + 0.095) / 0.19);
    const v = pos.getY(i) / 0.075;
    const reach = Math.pow(u, 0.68) * 0.19;
    const fan = Math.sin(Math.pow(u, 0.55) * Math.PI * 0.94);
    const z = -Math.pow(u, 1.3) * 0.115 + v * 0.072 * fan;
    const y = -u * 0.02 + Math.sin(v * 3.0) * 0.005 * u;
    pos.setXYZ(i, reach, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildDorsalFinGeo() {
  const geo = new THREE.PlaneGeometry(0.28, 0.085, 14, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = Math.max(0, (pos.getX(i) + 0.14) / 0.28);
    const v = Math.max(0, (pos.getY(i) + 0.0425) / 0.085);
    const z = (u - 0.5) * 0.29;
    const h = Math.sin(Math.pow(Math.max(0.001, 1 - u), 0.8) * Math.PI * 0.86) * 0.068 + 0.01;
    const wave = Math.sin(u * 11.0) * 0.007 * v;
    pos.setXYZ(i, wave, v * h, z - v * 0.05);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildPelvicFinGeo() {
  const geo = new THREE.PlaneGeometry(0.095, 0.068, 6, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = Math.max(0, (pos.getX(i) + 0.0475) / 0.095);
    const v = pos.getY(i) / 0.034;
    pos.setXYZ(i, u * 0.082, -u * 0.022, -u * 0.064 + v * 0.032 * Math.sin(u * Math.PI * 0.85));
  }
  geo.computeVertexNormals();
  return geo;
}

function buildBarbelGeo(side) {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.018, -0.011, 0.395),
    new THREE.Vector3(side * 0.042, -0.016, 0.415),
    new THREE.Vector3(side * 0.058, -0.024, 0.388),
  ]);
  return new THREE.TubeGeometry(curve, 8, 0.0032, 6, false);
}

/**
 * Traveling S-wave vertex deformation with live dynamic amplitude (spikes when startled!).
 */
function applyDynamicSwimShader(mat, uPhase, uAmp, finScale = 1.0) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSwimPhase = uPhase;
    shader.uniforms.uSwimAmp = uAmp;
    shader.vertexShader = 'uniform float uSwimPhase, uSwimAmp;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float tailFlex = smoothstep(0.32, -0.56, transformed.z);
      float amp = (0.012 + 0.092 * tailFlex * tailFlex) * uSwimAmp * ${finScale.toFixed(2)};
      transformed.x += sin(uSwimPhase - transformed.z * 8.4) * amp;`
    );
  };
}

export function createKoiSchool(scene, onKoiStartle = null) {
  const varieties = ['kohaku', 'sanke', 'ogon', 'showa', 'kohaku', 'ogon', 'sanke', 'kohaku'];
  const bodyGeo = buildKoiBodyGeo(48, 28);
  const tailGeo = buildTailFinGeo();
  const pecGeo = buildPectoralFinGeo();
  const dorsalGeo = buildDorsalFinGeo();
  const pelvicGeo = buildPelvicFinGeo();
  const barbelLGeo = buildBarbelGeo(1);
  const barbelRGeo = buildBarbelGeo(-1);

  // Subtle flush side-mounted eyes (no cartoon bulges!)
  const eyeGeo = new THREE.SphereGeometry(0.0092, 12, 10);
  const irisMat = new THREE.MeshStandardMaterial({ color: 0xb8964e, roughness: 0.3, metalness: 0.28 });
  const pupilGeo = new THREE.SphereGeometry(0.0068, 10, 8);
  const pupilMat = new THREE.MeshPhysicalMaterial({ color: 0x0a090c, roughness: 0.05, clearcoat: 1.0 });

  const texMap = {
    kohaku: createKoiTextures('kohaku'),
    sanke: createKoiTextures('sanke'),
    ogon: createKoiTextures('ogon'),
    showa: createKoiTextures('showa'),
  };
  const finTexWhite = createKoiFinTexture('white');
  const finTexGold = createKoiFinTexture('gold');

  const school = varieties.map((variety, i) => {
    const group = new THREE.Group();
    const uPhase = { value: i * 1.9 };
    const uAmp = { value: 1.0 };

    const bodyMat = new THREE.MeshPhysicalMaterial({
      map: texMap[variety].map,
      normalMap: texMap[variety].normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: variety === 'ogon' ? 0.16 : 0.22,
      metalness: variety === 'ogon' ? 0.28 : 0.04,
      clearcoat: 0.9,
      clearcoatRoughness: 0.10,
    });
    applyDynamicSwimShader(bodyMat, uPhase, uAmp, 1.0);

    const finTint = variety === 'ogon' ? 0xf5b952 : variety === 'showa' ? 0xd2cbc2 : 0xf6efe4;
    const finMat = new THREE.MeshStandardMaterial({
      map: variety === 'ogon' ? finTexGold : finTexWhite,
      color: finTint,
      transparent: true,
      opacity: 0.56, // delicate airy silk translucency!
      roughness: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    applyDynamicSwimShader(finMat, uPhase, uAmp, 1.22);

    const barbelMat = new THREE.MeshStandardMaterial({
      color: variety === 'ogon' ? 0xdc7f14 : variety === 'showa' ? 0x222028 : 0xe4d2ba,
      roughness: 0.4,
    });

    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.castShadow = true;
    body.receiveShadow = true;

    const tail = new THREE.Mesh(tailGeo, finMat);
    tail.position.set(0, 0.002, -0.39);
    const dorsal = new THREE.Mesh(dorsalGeo, finMat);
    dorsal.position.set(0, 0.068, -0.04);

    const pecL = new THREE.Mesh(pecGeo, finMat);
    pecL.position.set(0.060, -0.022, 0.18);
    const pecR = new THREE.Mesh(pecGeo, finMat);
    pecR.position.set(-0.060, -0.022, 0.18);
    pecR.scale.x = -1;

    const pelL = new THREE.Mesh(pelvicGeo, finMat);
    pelL.position.set(0.036, -0.048, -0.02);
    const pelR = new THREE.Mesh(pelvicGeo, finMat);
    pelR.position.set(-0.036, -0.048, -0.02);
    pelR.scale.x = -1;

    // Flush-seated orbital eyes
    const eyeL = new THREE.Mesh(eyeGeo, irisMat);
    eyeL.position.set(0.041, 0.019, 0.338);
    const pL = new THREE.Mesh(pupilGeo, pupilMat);
    pL.position.set(0.004, 0, 0.002);
    eyeL.add(pL);

    const eyeR = new THREE.Mesh(eyeGeo, irisMat);
    eyeR.position.set(-0.041, 0.019, 0.338);
    const pR = new THREE.Mesh(pupilGeo, pupilMat);
    pR.position.set(-0.004, 0, 0.002);
    eyeR.add(pR);

    group.add(body, tail, dorsal, pecL, pecR, pelL, pelR, eyeL, eyeR,
      new THREE.Mesh(barbelLGeo, barbelMat),
      new THREE.Mesh(barbelRGeo, barbelMat));

    const scale = 0.56 + (i % 4) * 0.105; // varied natural colony sizes
    group.scale.setScalar(scale);

    const startA = (i / varieties.length) * Math.PI * 2;
    const startR = 0.9 + (i % 3) * 0.48;
    const x = Math.cos(startA) * startR;
    const z = Math.sin(startA) * startR;
    const heading = startA + Math.PI * 0.5;
    group.position.set(x, -0.15, z);
    group.rotation.y = heading;
    scene.add(group);

    return {
      group,
      pecL,
      pecR,
      uPhase,
      uAmp,
      x,
      z,
      y: -0.14 - (i % 3) * 0.06,
      vx: Math.sin(heading) * 0.25,
      vz: Math.cos(heading) * 0.25,
      heading,
      cruiseSpeed: 0.26 + (i % 4) * 0.045,
      targetDepth: -0.13 - (i % 3) * 0.065,
      panic: 0, // 0 = calm cruising, 1 = fleeing fast!
      turnBias: (i % 2 === 0 ? 1 : -1) * (0.28 + (i % 3) * 0.12),
      swirlCooldown: 0,
      scale,
      phaseSeed: i * 2.17,
    };
  });

  // Track recent splash scares so koi also flee suddenly when you tap the water!
  const recentScares = [];
  function notifySplash(wx, wz, power = 1.0) {
    recentScares.push({ x: wx, z: wz, radius: 0.95 + power * 0.55, age: 0, strength: power });
    if (recentScares.length > 6) recentScares.shift();
  }

  function update(dt, time, threatPos, threatVelX = 0, threatVelZ = 0, waveField = null) {
    // Age out splash scares
    for (let i = recentScares.length - 1; i >= 0; i--) {
      recentScares[i].age += dt;
      if (recentScares[i].age > 1.2) recentScares.splice(i, 1);
    }

    const threatSpeed = Math.hypot(threatVelX, threatVelZ);
    const dynamicScareDist = 0.72 + Math.min(0.85, threatSpeed * 0.42);

    for (const k of school) {
      let ax = 0;
      let az = 0;
      let triggeredPanicNow = false;

      // 1. Flee from the floating lantern / dragged object!
      if (threatPos) {
        const dx = k.x - threatPos.x;
        const dz = k.z - threatPos.z;
        const d = Math.hypot(dx, dz);
        if (d < dynamicScareDist && d > 0.001) {
          const fear = 1 - d / dynamicScareDist;
          const urgency = 2.8 + threatSpeed * 2.4;
          ax += (dx / d) * fear * urgency;
          az += (dz / d) * fear * urgency;
          const prevPanic = k.panic;
          k.panic = Math.max(k.panic, Math.min(1, fear * (0.95 + threatSpeed * 0.6)));
          if (prevPanic < 0.35 && k.panic >= 0.45) triggeredPanicNow = true;
        }
      }

      // 2. Flee from sudden water splashes!
      for (const sc of recentScares) {
        if (sc.age > 0.7) continue;
        const dx = k.x - sc.x;
        const dz = k.z - sc.z;
        const d = Math.hypot(dx, dz);
        if (d < sc.radius && d > 0.001) {
          const fear = (1 - d / sc.radius) * (1 - sc.age / 0.7);
          ax += (dx / d) * fear * 3.8 * sc.strength;
          az += (dz / d) * fear * 3.8 * sc.strength;
          const prevPanic = k.panic;
          k.panic = Math.max(k.panic, Math.min(1, fear * 1.25));
          if (prevPanic < 0.35 && k.panic >= 0.45) triggeredPanicNow = true;
        }
      }

      // Emit startle sound & tail-kick splash ripple!
      if (triggeredPanicNow && k.swirlCooldown <= 0) {
        k.swirlCooldown = 0.55;
        if (onKoiStartle) onKoiStartle(k.panic);
        if (waveField) waveField.applyFishSwirl(k.x, k.z, Math.sin(k.heading), Math.cos(k.heading), 0.42 + k.panic * 0.32);
      }

      // 3. Soft separation + gentle neighbor cohesion so koi swim as a living school without clipping
      let sepX = 0, sepZ = 0, cohX = 0, cohZ = 0, neigh = 0;
      for (const other of school) {
        if (other === k) continue;
        const dx = k.x - other.x;
        const dz = k.z - other.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.52 && d > 0.001) {
          const push = (0.52 - d) / 0.52;
          sepX += (dx / d) * push * 1.5;
          sepZ += (dz / d) * push * 1.5;
        }
        if (d < 1.85) {
          cohX += other.x;
          cohZ += other.z;
          neigh++;
        }
      }
      ax += sepX;
      az += sepZ;
      if (neigh > 0 && k.panic < 0.3) {
        ax += ((cohX / neigh) - k.x) * 0.14;
        az += ((cohZ / neigh) - k.z) * 0.14;
      }

      // 4. Emergent rock obstacle avoidance
      for (const rk of emergentRocks) {
        const dx = k.x - rk.x;
        const dz = k.z - rk.z;
        const avoidR = rk.r + 0.45;
        const d = Math.hypot(dx, dz);
        if (d < avoidR && d > 0.001) {
          const f = (avoidR - d) / avoidR;
          ax += (dx / d) * f * 3.6;
          az += (dz / d) * f * 3.6;
        }
      }

      // 5. Smooth shallow-shoreline containment
      const r = Math.hypot(k.x, k.z);
      const ang = Math.atan2(k.x, -k.z);
      const maxSafeR = shoreRadius(ang) - 0.92;
      if (r > maxSafeR) {
        const pull = (r - maxSafeR) * 3.2;
        ax -= (k.x / Math.max(0.01, r)) * pull;
        az -= (k.z / Math.max(0.01, r)) * pull;
      }

      // 6. Serene organic wandering arc when calm
      if (k.panic < 0.25) {
        const wander = Math.sin(time * 0.42 + k.phaseSeed) * 0.35 + k.turnBias;
        ax += Math.cos(k.heading) * wander * 0.55;
        az -= Math.sin(k.heading) * wander * 0.55;
      }

      // Integrate velocity & smooth turning
      k.vx += ax * dt;
      k.vz += az * dt;
      const desiredSpeed = k.cruiseSpeed + k.panic * 1.18;
      const curSpeed = Math.hypot(k.vx, k.vz);
      if (curSpeed > 0.001) {
        const targetS = THREE.MathUtils.lerp(curSpeed, desiredSpeed, Math.min(1, dt * (k.panic > 0.3 ? 6.5 : 2.2)));
        k.vx = (k.vx / curSpeed) * targetS;
        k.vz = (k.vz / curSpeed) * targetS;
      } else {
        k.vx = Math.sin(k.heading) * desiredSpeed;
        k.vz = Math.cos(k.heading) * desiredSpeed;
      }

      k.x += k.vx * dt;
      k.z += k.vz * dt;

      // Hard safety clamp strictly inside water basin
      const newR = Math.hypot(k.x, k.z);
      const newMax = shoreRadius(Math.atan2(k.x, -k.z)) - 0.65;
      if (newR > newMax) {
        k.x = (k.x / newR) * newMax;
        k.z = (k.z / newR) * newMax;
      }

      const desiredHeading = Math.atan2(k.vx, k.vz);
      let dH = desiredHeading - k.heading;
      dH = Math.atan2(Math.sin(dH), Math.cos(dH));
      const maxTurn = (k.panic > 0.3 ? 8.5 : 2.8) * dt;
      const stepTurn = THREE.MathUtils.clamp(dH, -maxTurn, maxTurn);
      k.heading += stepTurn;

      // Smooth depth control — scared koi briefly dive slightly deeper then surface
      const bedY = ground(k.x, k.z);
      const goalY = k.targetDepth - k.panic * 0.065 + Math.sin(time * 0.68 + k.phaseSeed) * 0.018;
      const clampedGoalY = Math.max(bedY + 0.088, Math.min(-0.085, goalY));
      k.y += (clampedGoalY - k.y) * Math.min(1, dt * 3.5);

      k.group.position.set(k.x, k.y, k.z);
      k.group.rotation.y = k.heading;
      k.group.rotation.z = THREE.MathUtils.clamp(-stepTurn * 4.5, -0.28, 0.28);

      // Dynamic tail-beat frequency & S-wave amplitude spike dramatically when fleeing!
      const speedNorm = Math.hypot(k.vx, k.vz);
      const beatFreq = 4.6 + speedNorm * 8.2 + k.panic * 6.5;
      k.uPhase.value += dt * beatFreq;
      k.uAmp.value = THREE.MathUtils.lerp(k.uAmp.value, 0.78 + k.panic * 1.15 + speedNorm * 0.35, Math.min(1, dt * 8));

      // Leave gentle trailing ripples while fleeing swiftly near surface!
      k.swirlCooldown = Math.max(0, k.swirlCooldown - dt);
      if (waveField && k.panic > 0.42 && k.swirlCooldown <= 0) {
        k.swirlCooldown = 0.22;
        waveField.applyFishSwirl(k.x, k.z, Math.sin(k.heading), Math.cos(k.heading), 0.22 + k.panic * 0.22);
      }

      // Pectoral fins tuck back slightly during fast burst fleeing
      const row = Math.sin(k.uPhase.value * 0.55) * 0.14 * (1 - k.panic * 0.55);
      k.pecL.rotation.z = row;
      k.pecL.rotation.y = -k.panic * 0.38;
      k.pecR.rotation.z = -row;
      k.pecR.rotation.y = k.panic * 0.38;

      // Calm back down smoothly over ~1.8s
      k.panic = Math.max(0, k.panic - dt * 0.55);
    }
  }

  return { update, notifySplash, school };
}
