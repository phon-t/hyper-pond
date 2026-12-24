import * as THREE from 'three';
import { createSplashCrowns } from './sheets.js';

// Original instanced splash droplet & spray mist particle system.
// Droplets obey drag + gravity, elongate along velocity vectors, refract the
// scene behind them, and trigger secondary capillary ripples upon re-entering.
const MAX_DROPS = 1800;
const GRAVITY = 9.81;

export function createSpraySystem(waveField, opacityUniform, sunDirUniform) {
  const group = new THREE.Group();
  const dropGeo = buildTeardropGeo();
  const dropMat = buildDropletMat(opacityUniform, sunDirUniform);
  const instanced = new THREE.InstancedMesh(dropGeo, dropMat, MAX_DROPS);
  instanced.frustumCulled = false;
  instanced.count = 0;
  instanced.renderOrder = 1;
  instanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const crowns = createSplashCrowns(waveField, onCrownTear, opacityUniform, sunDirUniform);
  group.add(crowns.mesh, instanced);

  const particles = [];
  const delayedJets = [];
  const dummy = new THREE.Object3D();
  const velVec = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);
  let seed = 82471;
  let trailAcc = 0;
  let nextBowT = 0;

  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const jitter = () => rand() * 2 - 1;

  function spawn(x, y, z, vx, vy, vz, r, glint) {
    if (particles.length >= MAX_DROPS) return;
    particles.push({ x, y, z, vx, vy, vz, r, glint, age: 0 });
  }

  function onCrownTear(x, y, z, vx, vy, vz, stretch, isRim) {
    if (particles.length >= MAX_DROPS || rand() > (isRim ? 0.78 : 0.12)) return;
    if (y < waveField.sample(x, z) + 0.008) return;
    const r = (0.0048 + 0.0045 * rand()) / (1 + stretch * 0.11);
    spawn(x, y, z, vx + 0.18 * jitter(), vy + 0.25 * jitter(), vz + 0.18 * jitter(), r, 0.74 + 0.26 * rand());
    if (rand() < 0.6) {
      spawn(x, y, z, vx + 0.36 * jitter(), vy + 0.56 * jitter(), vz + 0.36 * jitter(), r * 0.5, 0.88);
    }
  }

  function emitSplash(ev) {
    crowns.trigger(ev);
    const spokes = Math.ceil((ev.isEntry ? 21 : 15) * ev.power);
    for (let i = 0; i < spokes; i++) {
      const th = ((i + 0.42 * jitter()) / spokes) * Math.PI * 2 + (ev.angle ?? 0);
      delayedJets.push({
        ev,
        delay: 0.02 + 0.045 * rand(),
        theta: th,
        lift: 1.88 + rand() * 1.0,
        spread: 1.24 + rand() * 0.72,
        count: 7,
        center: false,
      });
    }
    if (!ev.isEntry) {
      // Secondary central rebound jet plume rising right after cavity collapse!
      for (let i = 0; i < 6; i++) {
        delayedJets.push({
          ev,
          delay: 0.132 + 0.032 * rand(),
          theta: rand() * Math.PI * 2,
          lift: 1.28 + rand() * 0.72,
          spread: 0.24 + rand() * 0.44,
          count: 7,
          center: true,
        });
      }
    }
  }

  function emitWakeSpray(wx, wz, radius, vx, vz, vy) {
    const spd = Math.hypot(vx, vz);
    const drive = Math.min(2.4, Math.max(0, spd - 0.38) + Math.abs(vy) * 0.35);
    if (drive < 0.03) return;
    trailAcc += (6 + drive * 70) / 60;
    const hdg = Math.atan2(vz, vx);
    if (spd > 1.2 && waveField.time >= nextBowT) {
      nextBowT = waveField.time + 0.11;
      crowns.trigger({
        x: wx, z: wz, baseRadius: radius + 0.008, expandSpeed: 0.24, power: 0.13 * spd,
        angle: hdg + rand() * Math.PI * 2,
        bowDir: { x: vx / spd, z: vz / spd },
        bowVel: { x: vx, z: vz },
      });
    }
    while (trailAcc >= 1) {
      trailAcc--;
      const ang = hdg + Math.sign(jitter()) * (0.65 + 0.72 * rand());
      const nx = Math.cos(ang), nz = Math.sin(ang);
      const kick = 0.16 + drive * (0.14 + rand() * 0.28);
      const y = waveField.sample(wx, wz) + 0.008;
      spawn(wx + nx * (radius + 0.01), y, wz + nz * (radius + 0.01), vx * 0.6 + nx * kick, 0.14 + rand() * (0.22 + 0.45 * drive), vz * 0.6 + nz * kick, 0.002 + 0.004 * rand(), 0.85);
    }
  }

  function step(dt, orbPos, orbRadius) {
    crowns.step(dt);

    let remain = 0;
    for (const q of delayedJets) {
      if (q.ev.expired) continue;
      if (q.ev.age >= q.delay) {
        const nx = Math.cos(q.theta), nz = Math.sin(q.theta);
        const rBase = q.center ? 0 : (q.ev.baseRadius ?? 0.06) + (q.ev.expandSpeed ?? 1.0) * q.ev.age;
        const yBase = waveField.sample(q.ev.x + nx * rBase, q.ev.z + nz * rBase);
        const pSqrt = Math.sqrt(q.ev.power);
        for (let k = 0; k < q.count; k++) {
          const rad = (0.0018 + 0.003 * rand()) * pSqrt;
          const spd = q.spread * pSqrt + 0.42 * jitter();
          const vy = Math.max(0.35, Math.min(2.6, q.lift * pSqrt + 0.55 * jitter()));
          spawn(q.ev.x + nx * rBase, Math.max(0.01, yBase + 0.006), q.ev.z + nz * rBase, nx * spd + 0.2 * jitter(), vy, nz * spd + 0.2 * jitter(), rad, 0.72 + 0.28 * rand());
        }
      } else {
        delayedJets[remain++] = q;
      }
    }
    delayedJets.length = remain;

    let live = 0;
    for (const p of particles) {
      p.age += dt;
      const drag = Math.exp((-0.0018 * dt) / p.r);
      const prevY = p.y;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.y += (p.vy - 0.5 * GRAVITY * dt) * dt;
      p.vx *= drag;
      p.vz *= drag;
      p.vy = (p.vy - GRAVITY * dt) * drag;

      // Ignore droplets re-colliding inside the floating lantern body
      if ((p.x - orbPos.x) ** 2 + (p.y - orbPos.y) ** 2 + (p.z - orbPos.z) ** 2 < orbRadius * orbRadius) continue;

      const waterY = waveField.sample(p.x, p.z);
      if ((p.y < waterY && p.age > 0.025) || p.age > 1.35) {
        // Trigger realistic secondary ripple upon landing
        if (p.r > 0.0036 && p.vy < -0.2 && prevY >= waterY - 0.016) {
          const f = Math.max(0.05, Math.min(0.48, ((p.r / 0.009) ** 2) * (-p.vy) * 0.28));
          waveField.addImpulse(p.x, p.z, 0.028 + p.r * 3.5, -f, f * 0.75);
        }
        continue;
      }

      particles[live] = p;
      dummy.position.set(p.x, p.y, p.z);
      velVec.set(p.vx, p.vy, p.vz);
      const spd = velVec.length();
      const stretch = 1 + 0.16 * spd + 1.1 * Math.exp(-26 * p.age);
      const w = p.r / Math.sqrt(stretch);
      dummy.scale.set(w, p.r * stretch, w);
      dummy.quaternion.setFromUnitVectors(upVec, spd > 1e-4 ? velVec.normalize() : upVec);
      dummy.updateMatrix();
      instanced.setMatrixAt(live, dummy.matrix);
      dropGeo.attributes.aGlint.setX(live, p.glint);
      live++;
    }
    particles.length = live;
    instanced.count = live;
    if (live > 0) {
      instanced.instanceMatrix.needsUpdate = true;
      dropGeo.attributes.aGlint.needsUpdate = true;
    }
  }

  function setBackdrop(tex, mirrored) {
    crowns.setBackdrop(tex, mirrored);
    dropMat.uniforms.uBackTex.value = tex;
    dropMat.uniforms.uMirrored.value = mirrored;
  }

  return {
    group,
    emitSplash,
    emitWakeSpray,
    step,
    setBackdrop,
    hasActive: () => opacityUniform.value > 0 && (instanced.count > 0 || crowns.mesh.visible),
  };
}

function buildTeardropGeo() {
  const geo = new THREE.SphereGeometry(1, 8, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const taper = 1 + 0.14 * y - 0.08 * y * y;
    pos.setXYZ(i, pos.getX(i) * taper, y, pos.getZ(i) * taper);
  }
  geo.computeVertexNormals();
  geo.setAttribute('aGlint', new THREE.InstancedBufferAttribute(new Float32Array(MAX_DROPS), 1).setUsage(THREE.DynamicDrawUsage));
  return geo;
}

function buildDropletMat(opacityUniform, sunDirUniform) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBackTex: { value: null },
      uMirrored: { value: false },
      uOpacity: opacityUniform,
      uSunDir: sunDirUniform,
    },
    transparent: true,
    depthTest: true,
    depthWrite: true,
    vertexShader: `
      attribute float aGlint;
      varying vec3 vWP, vN;
      varying float vGlint;
      varying vec4 vClip;
      void main() {
        mat3 m = mat3(instanceMatrix);
        vec3 invSq = 1.0 / max(vec3(1e-6), vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2])));
        vN = normalize(m * (normal * invSq));
        vWP = (instanceMatrix * vec4(position, 1.0)).xyz;
        vClip = projectionMatrix * viewMatrix * vec4(vWP, 1.0);
        gl_Position = vClip;
        vGlint = aGlint;
      }`,
    fragmentShader: `
      uniform sampler2D uBackTex;
      uniform bool uMirrored;
      uniform float uOpacity;
      uniform vec3 uSunDir;
      varying vec3 vWP, vN;
      varying float vGlint;
      varying vec4 vClip;
      void main() {
        vec3 V = normalize(cameraPosition - vWP);
        vec3 N = normalize(vN);
        float ndotv = clamp(dot(V, N), 0.0, 1.0);
        vec3 R = reflect(-V, N);
        vec3 L = normalize(uSunDir);
        float sky = smoothstep(0.05, 0.78, R.y);
        vec2 uv = 0.5 + 0.5 * vClip.xy / vClip.w;
        vec2 bend = (mat3(viewMatrix) * N).xy * 0.022;
        vec3 bg = uMirrored ? vec3(0.025, 0.09, 0.085) : texture2D(uBackTex, clamp(uv - bend, 0.002, 0.998)).rgb;
        vec3 env = mix(vec3(0.025, 0.095, 0.088), vec3(0.48, 0.68, 0.8), sky);
        float fres = 0.04 + 0.88 * pow(max(0.0001, 1.0 - ndotv), 4.0);
        float spec = pow(max(0.0001, dot(R, L)), 86.0);
        vec3 col = mix(bg * 0.9 + vec3(0.06, 0.14, 0.16) * sky, env, fres);
        col += vec3(1.0, 0.94, 0.8) * (5.6 * spec);
        float alpha = clamp(vGlint * (0.7 + 0.24 * sky + 0.65 * spec), 0.0, 0.95) * uOpacity;
        gl_FragColor = vec4(col, alpha);
      }`,
  });
}
