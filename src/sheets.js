import * as THREE from 'three';

// Original ballistic splash-crown ribbon system.
// Launches radially expanding rings of water ligaments under gravity, tracks
// local surface stretch to tear lacy perforations, and emits detaching droplets.
const RADIAL_SEGS = 160;
const HEIGHT_SEGS = 15;
const MAX_CROWNS = 5;
const VERTS_PER_CROWN = RADIAL_SEGS * HEIGHT_SEGS;
const FLOATS_PER_VERT = 9; // pos(3) + normal(3) + film(tearMargin, vCoord, stretch)
const GRAVITY = 9.81;

const idx = (r, c) => r * RADIAL_SEGS + ((c + RADIAL_SEGS) % RADIAL_SEGS);

function spawnCrownRecord(ev) {
  const powerSqrt = Math.sqrt(ev.power ?? 1.0);
  const cols = [];
  const duration = powerSqrt * (ev.isEntry ? 0.16 : 0.135);
  for (let i = 0; i < RADIAL_SEGS; i++) {
    const theta = (i / RADIAL_SEGS) * Math.PI * 2 + (ev.angle ?? 0);
    const waveA = 0.42 * Math.sin(3 * theta + (ev.angle ?? 0)) + 0.25 * Math.cos(6 * theta);
    const finger = 0.45 * Math.cos(13 * theta) + 0.28 * Math.sin(21 * theta + (ev.angle ?? 0));
    let lift = powerSqrt * (ev.isEntry ? 2.1 : 1.92) * (1.0 + 0.3 * waveA + 0.14 * finger);
    let spread = (ev.isEntry ? 1.55 : 1.44) + 0.28 * waveA + 0.1 * finger;
    let active = true;
    if (ev.bowDir) {
      const cosA = Math.cos(theta) * ev.bowDir.x + Math.sin(theta) * ev.bowDir.z;
      const lobe = Math.max(0, 1 - ((cosA - 0.5) / 0.52) ** 2);
      lift *= lobe * 0.85;
      spread *= 0.82;
      active = lobe > 0.04;
    }
    const startT = 0.004 + 0.01 * (1 - waveA);
    cols.push({
      dx: Math.cos(theta),
      dz: Math.sin(theta),
      lift,
      spread,
      startT,
      endT: startT + duration * (0.9 + 0.16 * waveA),
      active,
      waveA,
      finger,
      lastBaseY: null,
    });
  }

  const lifetimeMap = new Float32Array(VERTS_PER_CROWN);
  for (let r = 0; r < HEIGHT_SEGS; r++) {
    const u = r / (HEIGHT_SEGS - 1);
    for (let i = 0; i < RADIAL_SEGS; i++) {
      const c = cols[i];
      if (!c.active) continue;
      const th = (i / RADIAL_SEGS) * Math.PI * 2;
      const thinSpots = 0.4 * Math.sin(11 * th + u * 9) + 0.3 * Math.cos(19 * th - u * 13);
      lifetimeMap[idx(r, i)] = powerSqrt * (0.145 + 0.045 * u + 0.05 * thinSpots);
    }
  }

  return {
    ev,
    age: 0,
    cols,
    lifetimeMap,
    margin: new Float32Array(VERTS_PER_CROWN).fill(1),
    kinematics: new Float32Array(VERTS_PER_CROWN * 6),
    released: new Uint8Array(VERTS_PER_CROWN),
  };
}

export function createSplashCrowns(waveField, onTearDroplet, opacityUniform, sunDirUniform) {
  const active = [];
  const geo = new THREE.BufferGeometry();
  const interleaved = new THREE.InterleavedBuffer(
    new Float32Array(MAX_CROWNS * VERTS_PER_CROWN * FLOATS_PER_VERT),
    FLOATS_PER_VERT
  );
  interleaved.setUsage(THREE.StreamDrawUsage);
  const vData = interleaved.array;

  const trisPerCrown = RADIAL_SEGS * (HEIGHT_SEGS - 1) * 6;
  const indices = new Uint16Array(MAX_CROWNS * trisPerCrown);
  let ptr = 0;
  for (let n = 0; n < MAX_CROWNS; n++) {
    const base = n * VERTS_PER_CROWN;
    for (let r = 0; r < HEIGHT_SEGS - 1; r++) {
      for (let i = 0; i < RADIAL_SEGS; i++) {
        const a = base + idx(r, i);
        const b = base + idx(r, i + 1);
        indices[ptr++] = a;
        indices[ptr++] = b;
        indices[ptr++] = a + RADIAL_SEGS;
        indices[ptr++] = a + RADIAL_SEGS;
        indices[ptr++] = b;
        indices[ptr++] = b + RADIAL_SEGS;
      }
    }
  }

  geo.setAttribute('position', new THREE.InterleavedBufferAttribute(interleaved, 3, 0));
  geo.setAttribute('normal', new THREE.InterleavedBufferAttribute(interleaved, 3, 3));
  geo.setAttribute('aFilm', new THREE.InterleavedBufferAttribute(interleaved, 3, 6));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uBackTex: { value: null },
      uMirrored: { value: false },
      uOpacity: opacityUniform,
      uSunDir: sunDirUniform,
    },
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: true,
    vertexShader: `
      attribute vec3 aFilm;
      varying vec3 vWP, vNorm, vFilm;
      varying vec4 vClip;
      void main() {
        vWP = position;
        vNorm = normal;
        vFilm = aFilm;
        vClip = projectionMatrix * viewMatrix * vec4(position, 1.0);
        gl_Position = vClip;
      }`,
    fragmentShader: `
      varying vec3 vWP, vNorm, vFilm;
      varying vec4 vClip;
      uniform sampler2D uBackTex;
      uniform bool uMirrored;
      uniform float uOpacity;
      uniform vec3 uSunDir;
      void main() {
        float lifeEdge = min(vFilm.x, vFilm.y * 10.0);
        if (lifeEdge <= 0.0) discard;
        float fw = max(0.015, fwidth(lifeEdge));
        float lip = 1.0 - smoothstep(0.02, 0.28 + fw, lifeEdge);
        vec3 V = normalize(cameraPosition - vWP);
        vec3 N = normalize(vNorm + vec3(0.0, 0.0001, 0.0));
        if (dot(N, V) < 0.0) N = -N;
        vec3 micro = sin(vWP.yzx * 110.0 + vWP.zxy * 41.0);
        N = normalize(N + 0.14 * micro);
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        vec3 R = reflect(-V, N);
        vec3 L = normalize(uSunDir);
        float sky = smoothstep(-0.1, 0.85, R.y);
        vec2 uv = 0.5 + 0.5 * vClip.xy / vClip.w;
        vec2 bend = (mat3(viewMatrix) * N).xy * (0.032 + 0.04 * lip);
        vec3 bg = uMirrored ? vec3(0.025, 0.085, 0.08) : texture2D(uBackTex, clamp(uv - bend, 0.002, 0.998)).rgb;
        vec3 env = mix(vec3(0.02, 0.06, 0.06), vec3(0.5, 0.68, 0.8), sky);
        float fres = 0.08 + 0.78 * pow(max(0.0001, 1.0 - ndotv), 3.0);
        vec3 col = mix(bg * vec3(0.95, 1.0, 1.0), env, fres + 0.15 * lip);
        float spec = max(0.0001, dot(R, L));
        col += vec3(1.0, 0.94, 0.8) * (0.45 * pow(spec, 38.0) + 4.2 * pow(spec, 360.0));
        col += vec3(0.75, 0.92, 1.0) * (0.25 + 0.55 * sky) * lip * lip;
        float alpha = mix(0.52, 0.92, min(1.0, fres + lip)) * smoothstep(0.0, fw * 0.5, lifeEdge) * uOpacity;
        gl_FragColor = vec4(col, alpha);
      }`,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'Ballistic splash crowns';
  mesh.frustumCulled = false;
  mesh.visible = false;

  function trigger(ev) {
    if (active.length >= MAX_CROWNS) active.shift();
    active.push(spawnCrownRecord(ev));
  }

  function step(dt) {
    if (!active.length && !mesh.visible) return;
    let alive = 0;
    for (const crown of active) {
      crown.age += dt;
      if (crown.age > 0.34 || crown.ev.expired) continue;
      const offset = alive * VERTS_PER_CROWN;
      const vx0 = crown.ev.bowVel?.x ?? 0;
      const vz0 = crown.ev.bowVel?.z ?? 0;

      // Advance positions ballistically
      for (let i = 0; i < RADIAL_SEGS; i++) {
        const col = crown.cols[i];
        const ringR = (crown.ev.baseRadius ?? 0.06) + crown.age * (crown.ev.expandSpeed ?? 1.0);
        const bx = crown.ev.x + col.dx * ringR + vx0 * crown.age;
        const bz = crown.ev.z + col.dz * ringR + vz0 * crown.age;
        const by = waveField.sample(bx, bz);
        col.lastBaseY = col.lastBaseY ?? by;
        for (let r = 0; r < HEIGHT_SEGS; r++) {
          const k = idx(r, i);
          const v = (offset + k) * FLOATS_PER_VERT;
          const u = r / (HEIGHT_SEGS - 1);
          const localAge = crown.age - col.startT - u * (col.endT - col.startT);
          if (localAge <= 0 || r === HEIGHT_SEGS - 1 || !col.active) {
            vData[v] = bx;
            vData[v + 1] = by - 0.015;
            vData[v + 2] = bz;
            continue;
          }
          const kp = k * 6;
          if (!crown.released[k]) {
            crown.released[k] = 1;
            const spread = col.spread * (1 - 0.24 * Math.sin(Math.PI * u)) + 0.18 * Math.exp(-u * 7);
            crown.kinematics[kp] = bx - (col.dx * (crown.ev.expandSpeed ?? 1.0) + vx0) * localAge;
            crown.kinematics[kp + 1] = by - 0.004;
            crown.kinematics[kp + 2] = bz - (col.dz * (crown.ev.expandSpeed ?? 1.0) + vz0) * localAge;
            crown.kinematics[kp + 3] = col.dx * spread + vx0 * 0.7;
            crown.kinematics[kp + 4] = col.lift * (1 - 0.6 * u);
            crown.kinematics[kp + 5] = col.dz * spread + vz0 * 0.7;
          }
          vData[v] = crown.kinematics[kp] + localAge * crown.kinematics[kp + 3];
          vData[v + 1] = crown.kinematics[kp + 1] + localAge * (crown.kinematics[kp + 4] - 0.5 * GRAVITY * localAge);
          vData[v + 2] = crown.kinematics[kp + 2] + localAge * crown.kinematics[kp + 5];
        }
        col.lastBaseY = by;
      }

      // Compute smooth normals, local strain tearing, and droplet shedding
      let visibleVerts = false;
      for (let r = 0; r < HEIGHT_SEGS; r++) {
        const u = r / (HEIGHT_SEGS - 1);
        for (let i = 0; i < RADIAL_SEGS; i++) {
          const k = idx(r, i);
          const v = (offset + k) * FLOATS_PER_VERT;
          const vl = (offset + idx(r, i - 1)) * FLOATS_PER_VERT;
          const vr = (offset + idx(r, i + 1)) * FLOATS_PER_VERT;
          const vu = r === 0 ? v : v - RADIAL_SEGS * FLOATS_PER_VERT;
          const vd = r === HEIGHT_SEGS - 1 ? v : v + RADIAL_SEGS * FLOATS_PER_VERT;
          const ax = vData[vr] - vData[vl], ay = vData[vr + 1] - vData[vl + 1], az = vData[vr + 2] - vData[vl + 2];
          const bx = vData[vd] - vData[vu], by = vData[vd + 1] - vData[vu + 1], bz = vData[vd + 2] - vData[vu + 2];
          const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
          const area = Math.hypot(nx, ny, nz);
          const inv = 1 / Math.max(1e-6, area);
          vData[v + 3] = nx * inv;
          vData[v + 4] = ny * inv;
          vData[v + 5] = nz * inv;

          const stretch = Math.min(4, area / (0.00012 + 0.002 * (crown.ev.baseRadius ?? 0.06)));
          const prevM = crown.margin[k];
          const curM = crown.margin[k] = Math.min(crown.lifetimeMap[k] - crown.age - 0.008 * stretch, prevM - dt * 0.6);
          const localAge = crown.age - crown.cols[i].startT - u * (crown.cols[i].endT - crown.cols[i].startT);
          vData[v + 6] = Math.min(curM / 0.025, localAge / 0.025 + 0.25);
          vData[v + 7] = u;
          vData[v + 8] = stretch;
          if (curM > 0) visibleVerts = true;

          const shedRim = r === 1 && i % 3 === 0 && localAge >= 0.03 && localAge < 0.03 + dt && curM > 0;
          if ((shedRim || (prevM > 0 && curM <= 0)) && crown.released[k] && localAge > 0.006) {
            const kp = k * 6;
            onTearDroplet(
              vData[v], vData[v + 1], vData[v + 2],
              crown.kinematics[kp + 3], crown.kinematics[kp + 4] - GRAVITY * localAge, crown.kinematics[kp + 5],
              stretch, r === 0 || shedRim
            );
          }
        }
      }
      if (visibleVerts) active[alive++] = crown;
    }
    active.length = alive;
    mesh.visible = alive > 0;
    geo.setDrawRange(0, alive * trisPerCrown);
    if (alive > 0) {
      interleaved.clearUpdateRanges();
      interleaved.addUpdateRange(0, alive * VERTS_PER_CROWN * FLOATS_PER_VERT);
      interleaved.needsUpdate = true;
    }
  }

  function setBackdrop(tex, mirrored) {
    mat.uniforms.uBackTex.value = tex;
    mat.uniforms.uMirrored.value = mirrored;
  }

  return { mesh, trigger, step, setBackdrop };
}
