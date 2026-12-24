import * as THREE from 'three';

function createRng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/**
 * Generates delicate translucent gossamer dragonfly wing texture with vein lattice.
 */
function createDragonflyWingTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 96);

  // Subtle iridescent membrane wash
  const grad = ctx.createLinearGradient(0, 48, 256, 48);
  grad.addColorStop(0, 'rgba(215, 248, 244, 0.55)');
  grad.addColorStop(0.55, 'rgba(228, 246, 255, 0.28)');
  grad.addColorStop(1, 'rgba(200, 232, 245, 0.16)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(128, 48, 122, 34, -0.04, 0, Math.PI * 2);
  ctx.fill();

  // Leading costal vein + delicate cross-veins
  ctx.strokeStyle = 'rgba(65, 115, 110, 0.72)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(6, 52);
  ctx.quadraticCurveTo(120, 14, 248, 36);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(85, 130, 126, 0.42)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(6, 52);
  ctx.quadraticCurveTo(125, 84, 246, 42);
  ctx.stroke();
  for (let x = 26; x < 236; x += 18) {
    ctx.beginPath();
    ctx.moveTo(x, 22 + (x / 256) * 16);
    ctx.lineTo(x + 8, 72 - (x / 256) * 26);
    ctx.stroke();
  }
  // Tiny dark pterostigma spot near wingtip
  ctx.fillStyle = 'rgba(42, 72, 68, 0.78)';
  ctx.fillRect(198, 28, 20, 8);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates ornate swallowtail or autumn-amber monarch butterfly wing texture.
 */
function createButterflyWingTexture(kind = 'swallowtail') {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 192;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 160, 192);

  if (kind === 'swallowtail') {
    // Upper forewing
    ctx.fillStyle = '#181a24';
    ctx.beginPath();
    ctx.moveTo(6, 92);
    ctx.bezierCurveTo(38, 12, 138, 8, 150, 56);
    ctx.bezierCurveTo(136, 98, 72, 108, 6, 96);
    ctx.closePath();
    ctx.fill();
    // Hindwing with classic tail
    ctx.beginPath();
    ctx.moveTo(6, 96);
    ctx.bezierCurveTo(70, 96, 114, 124, 96, 158);
    ctx.quadraticCurveTo(92, 174, 82, 186);
    ctx.quadraticCurveTo(76, 168, 68, 160);
    ctx.bezierCurveTo(36, 156, 10, 134, 6, 96);
    ctx.closePath();
    ctx.fill();
    // Golden cream band & iridescent blue hindwing accents
    ctx.fillStyle = '#f3d87d';
    ctx.beginPath();
    ctx.ellipse(76, 62, 42, 18, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5ab8d8';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(36 + i * 16, 132 - i * 4, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#e05832';
    ctx.beginPath();
    ctx.arc(28, 142, 4.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Autumn amber monarch
    ctx.fillStyle = '#201510';
    ctx.beginPath();
    ctx.moveTo(6, 92);
    ctx.bezierCurveTo(40, 14, 140, 12, 148, 64);
    ctx.bezierCurveTo(128, 98, 68, 108, 6, 96);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(6, 96);
    ctx.bezierCurveTo(68, 98, 112, 128, 86, 162);
    ctx.bezierCurveTo(44, 172, 10, 142, 6, 96);
    ctx.closePath();
    ctx.fill();
    // Bright orange interior panes
    ctx.fillStyle = '#ee7b1c';
    ctx.beginPath();
    ctx.ellipse(68, 62, 48, 22, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(46, 128, 30, 22, 0.3, 0, Math.PI * 2);
    ctx.fill();
    // Dark veins & white margin dots
    ctx.strokeStyle = '#1f140f';
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(14, 88);
      ctx.lineTo(106 + i * 8, 42 + i * 16);
      ctx.stroke();
    }
    ctx.fillStyle = '#fff4e0';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(132 - i * 8, 42 + i * 12, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a soft glowing radial sprite texture for sunlit dust motes / fireflies.
 */
function createFireflySpriteTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(255, 250, 210, 1.0)');
  g.addColorStop(0.28, 'rgba(255, 218, 112, 0.85)');
  g.addColorStop(0.65, 'rgba(235, 175, 58, 0.22)');
  g.addColorStop(1.0, 'rgba(220, 160, 40, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildDragonfly(wingTex, bodyColor) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: bodyColor,
    metalness: 0.72,
    roughness: 0.22,
    clearcoat: 0.8,
  });
  const thorax = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), bodyMat);
  thorax.scale.set(0.95, 1.0, 1.35);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 10, 8), new THREE.MeshStandardMaterial({ color: 0x162426, roughness: 0.18, metalness: 0.5 }));
  head.position.set(0, 0.002, 0.016);
  const abdomen = new THREE.Mesh(new THREE.CylinderGeometry(0.0026, 0.0046, 0.082, 8), bodyMat);
  abdomen.rotation.x = Math.PI * 0.5;
  abdomen.position.set(0, -0.001, -0.048);

  const wingGeo = new THREE.PlaneGeometry(0.072, 0.020);
  wingGeo.rotateX(-Math.PI / 2);
  wingGeo.translate(0.036, 0, 0);
  const wingMat = new THREE.MeshBasicMaterial({
    map: wingTex,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const wFL = new THREE.Mesh(wingGeo, wingMat);
  const wFR = new THREE.Mesh(wingGeo, wingMat);
  wFR.scale.x = -1;
  const wBL = new THREE.Mesh(wingGeo, wingMat);
  const wBR = new THREE.Mesh(wingGeo, wingMat);
  wBR.scale.x = -1;

  wFL.position.set(0.004, 0.007, 0.005);
  wFR.position.set(-0.004, 0.007, 0.005);
  wBL.position.set(0.004, 0.005, -0.006);
  wBR.position.set(-0.004, 0.005, -0.006);
  wBL.scale.set(0.92, 1, 0.92);
  wBR.scale.set(-0.92, 1, 0.92);

  g.add(thorax, head, abdomen, wFL, wFR, wBL, wBR);
  g.scale.setScalar(1.38);
  return { group: g, wFL, wFR, wBL, wBR };
}

function buildButterfly(wingTex) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.004, 0.004, 0.036, 6),
    new THREE.MeshStandardMaterial({ color: 0x1d1714, roughness: 0.75 })
  );
  body.rotation.x = Math.PI * 0.5;
  const wGeo = new THREE.PlaneGeometry(0.068, 0.082);
  wGeo.rotateX(-Math.PI / 2);
  wGeo.translate(0.034, 0, 0);
  const wMat = new THREE.MeshStandardMaterial({
    map: wingTex,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.65,
  });
  const wL = new THREE.Mesh(wGeo, wMat);
  const wR = new THREE.Mesh(wGeo, wMat);
  wR.scale.x = -1;
  g.add(body, wL, wR);
  g.scale.setScalar(1.18);
  return { group: g, wL, wR };
}

/**
 * Sculpted perched Japanese green tree frog resting on a broad lily pad.
 */
function buildLilyPadFrog() {
  const g = new THREE.Group();
  g.name = 'Japanese green tree frog';
  const skinMat = new THREE.MeshPhysicalMaterial({
    color: 0x4b8a2e,
    roughness: 0.28,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18,
  });
  const bellyMat = new THREE.MeshStandardMaterial({ color: 0xc8d89c, roughness: 0.45 });
  const eyeMat = new THREE.MeshPhysicalMaterial({ color: 0xdcb43c, roughness: 0.12, clearcoat: 1.0 });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0b0b0c });

  // Rounded body angled slightly upward at front
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.026, 14, 12), skinMat);
  body.scale.set(0.95, 0.72, 1.38);
  body.position.set(0, 0.017, 0);
  body.rotation.x = -0.22;
  body.castShadow = true;

  // Breathing throat vocal sac
  const throat = new THREE.Mesh(new THREE.SphereGeometry(0.013, 10, 8), bellyMat);
  throat.position.set(0, 0.014, 0.024);

  // Head + prominent glossy golden eyes
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 10), skinMat);
  head.scale.set(1.12, 0.75, 1.15);
  head.position.set(0, 0.026, 0.028);

  for (const sgn of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0068, 10, 8), eyeMat);
    eye.position.set(sgn * 0.013, 0.036, 0.034);
    const pup = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 8, 6), pupilMat);
    pup.position.set(sgn * 0.003, 0.001, 0.003);
    eye.add(pup);
    g.add(eye);

    // Tucked bent hind leg
    const thigh = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), skinMat);
    thigh.scale.set(0.85, 0.65, 1.55);
    thigh.position.set(sgn * 0.022, 0.012, -0.012);
    thigh.rotation.y = sgn * -0.45;
    g.add(thigh);

    // Front webbed forearm
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0045, 0.024, 6), skinMat);
    arm.position.set(sgn * 0.018, 0.011, 0.022);
    arm.rotation.set(0.35, 0, sgn * -0.28);
    g.add(arm);
  }

  g.add(body, throat, head);
  g.scale.setScalar(1.32);
  return { group: g, throat };
}

export function createPondFauna(scene, lilyPads) {
  const rand = createRng(481516);
  const dragonflyWingTex = createDragonflyWingTexture();
  const swallowtailTex = createButterflyWingTexture('swallowtail');
  const monarchTex = createButterflyWingTexture('monarch');

  // 1. Five iridescent dragonflies darting & hovering gracefully over the water and lotus blooms
  const dragonColors = [0x1c99a8, 0x26b268, 0xd4761e, 0x2a88c8, 0x24aa8a];
  const dragonPerches = [
    new THREE.Vector3(-1.42, 0.24, 1.38),
    new THREE.Vector3(1.30, 0.28, -1.72),
    new THREE.Vector3(-0.62, 0.32, -2.25),
    new THREE.Vector3(0.45, 0.38, 0.15),
    new THREE.Vector3(-1.95, 0.42, -0.85),
  ];
  const dragonflies = dragonColors.map((col, i) => {
    const df = buildDragonfly(dragonflyWingTex, col);
    const start = dragonPerches[i].clone();
    df.group.position.copy(start);
    scene.add(df.group);
    return {
      ...df,
      pos: start.clone(),
      target: start.clone(),
      vel: new THREE.Vector3(),
      timer: 1.5 + rand() * 3.0,
      hovering: true,
      phase: rand() * Math.PI * 2,
      home: start.clone(),
    };
  });

  // 2. Four delicate butterflies drifting softly among the maples, irises & lotus flowers
  const butterflies = [0, 1, 2, 3].map((i) => {
    const bf = buildButterfly(i % 2 === 0 ? swallowtailTex : monarchTex);
    scene.add(bf.group);
    return {
      ...bf,
      cx: (i % 2 === 0 ? -1.4 : 1.5) + (rand() - 0.5) * 0.9,
      cz: (i < 2 ? -1.3 : 1.1) + (rand() - 0.5) * 0.9,
      cy: 0.72 + rand() * 0.65,
      rx: 0.65 + rand() * 0.55,
      rz: 0.52 + rand() * 0.5,
      speed: 0.42 + rand() * 0.26,
      phase: rand() * Math.PI * 2,
    };
  });

  // 3. Two perched green tree frogs riding gently on broad foreground lily pads!
  const frogs = [];
  const candidatePads = [lilyPads[1], lilyPads[3]].filter(Boolean);
  candidatePads.forEach((pad, i) => {
    const frog = buildLilyPadFrog();
    frog.group.position.set(pad.r * 0.16 * (i === 0 ? 1 : -1), 0.012, pad.r * 0.08);
    frog.group.rotation.y = i === 0 ? 1.1 : -2.1;
    pad.group.add(frog.group); // inherits real wave height & tilt!
    frogs.push({ ...frog, phase: i * 2.4 });
  });

  // 4. Floating sunlit pollen motes (Morning/Midday) transforming into blinking fireflies (Golden!)
  const moteCount = 58;
  const motePos = new Float32Array(moteCount * 3);
  const moteBase = [];
  for (let i = 0; i < moteCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = 0.4 + rand() * 3.2;
    const x = Math.cos(a) * r;
    const y = 0.14 + rand() * 1.45;
    const z = Math.sin(a) * r;
    motePos[i * 3] = x;
    motePos[i * 3 + 1] = y;
    motePos[i * 3 + 2] = z;
    moteBase.push({ x, y, z, phase: rand() * Math.PI * 2, spd: 0.35 + rand() * 0.45 });
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    map: createFireflySpriteTexture(),
    size: 0.068,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    color: 0xffe48c,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.name = 'Sun motes and fireflies';
  scene.add(motes);

  let currentMood = 'morning';
  function setMood(moodKey) {
    currentMood = moodKey;
    if (moodKey === 'golden') {
      moteMat.color.setHex(0xffc956);
      moteMat.size = 0.088;
    } else if (moodKey === 'noon') {
      moteMat.color.setHex(0xfff8dc);
      moteMat.size = 0.052;
    } else {
      moteMat.color.setHex(0xffe9a4);
      moteMat.size = 0.064;
    }
  }

  function update(dt, time) {
    // Update dragonflies
    for (const df of dragonflies) {
      df.timer -= dt;
      if (df.timer <= 0) {
        if (df.hovering) {
          df.hovering = false;
          df.timer = 0.9 + rand() * 1.2;
          df.target.set(
            df.home.x + (rand() - 0.5) * 2.2,
            0.22 + rand() * 0.72,
            df.home.z + (rand() - 0.5) * 2.0
          );
        } else {
          df.hovering = true;
          df.timer = 1.6 + rand() * 2.8;
        }
      }
      const dx = df.target.x - df.pos.x;
      const dy = df.target.y - df.pos.y;
      const dz = df.target.z - df.pos.z;
      const dist = Math.hypot(dx, dy, dz);
      const speed = df.hovering ? 0.08 : 1.65;
      if (dist > 0.04) {
        df.vel.x += ((dx / dist) * speed - df.vel.x) * Math.min(1, dt * 6);
        df.vel.y += ((dy / dist) * speed - df.vel.y) * Math.min(1, dt * 6);
        df.vel.z += ((dz / dist) * speed - df.vel.z) * Math.min(1, dt * 6);
      } else {
        df.vel.multiplyScalar(Math.max(0, 1 - dt * 5));
      }
      df.pos.addScaledVector(df.vel, dt);
      df.pos.y += Math.sin(time * 3.8 + df.phase) * 0.002;
      df.group.position.copy(df.pos);
      if (df.vel.lengthSq() > 0.002) {
        const yaw = Math.atan2(df.vel.x, df.vel.z);
        df.group.rotation.y += Math.atan2(Math.sin(yaw - df.group.rotation.y), Math.cos(yaw - df.group.rotation.y)) * Math.min(1, dt * 8);
      }
      const flap = Math.sin(time * 58 + df.phase) * 0.42;
      df.wFL.rotation.z = flap;
      df.wFR.rotation.z = -flap;
      df.wBL.rotation.z = -flap * 0.88;
      df.wBR.rotation.z = flap * 0.88;
    }

    // Update fluttering butterflies
    for (const bf of butterflies) {
      const t = time * bf.speed + bf.phase;
      const x = bf.cx + Math.cos(t) * bf.rx + Math.sin(t * 2.1) * 0.18;
      const z = bf.cz + Math.sin(t * 0.9) * bf.rz;
      const y = bf.cy + Math.sin(t * 2.4) * 0.22;
      const nx = bf.cx + Math.cos(t + 0.05) * bf.rx + Math.sin((t + 0.05) * 2.1) * 0.18;
      const nz = bf.cz + Math.sin((t + 0.05) * 0.9) * bf.rz;
      bf.group.position.set(x, y, z);
      bf.group.rotation.y = Math.atan2(nx - x, nz - z);
      bf.group.rotation.x = Math.sin(t * 3.2) * 0.18;
      const flap = Math.sin(time * 13.5 + bf.phase) * 0.72 + 0.16;
      bf.wL.rotation.z = flap;
      bf.wR.rotation.z = -flap;
    }

    // Gentle frog throat breathing
    for (const fr of frogs) {
      const breath = 1.0 + 0.14 * Math.sin(time * 2.6 + fr.phase);
      fr.throat.scale.set(breath, 1.0 + 0.08 * Math.sin(time * 2.6 + fr.phase), breath);
    }

    // Update floating dust motes / blinking golden fireflies
    const posArr = moteGeo.attributes.position.array;
    for (let i = 0; i < moteCount; i++) {
      const b = moteBase[i];
      posArr[i * 3] = b.x + Math.sin(time * b.spd + b.phase) * 0.24;
      posArr[i * 3 + 1] = b.y + Math.sin(time * b.spd * 0.7 + b.phase * 1.3) * 0.16;
      posArr[i * 3 + 2] = b.z + Math.cos(time * b.spd * 0.8 + b.phase) * 0.24;
    }
    moteGeo.attributes.position.needsUpdate = true;
    const baseOp = currentMood === 'golden' ? 0.68 : currentMood === 'noon' ? 0.28 : 0.42;
    moteMat.opacity = baseOp * (0.78 + 0.22 * Math.sin(time * 2.1));
  }

  return { update, setMood };
}
