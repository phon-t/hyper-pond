import * as THREE from 'three';
import { PondWaveField, AMBIENT_SWELLS } from './waves.js';
import { createGpuWaveBridge } from './wave-grid.js';
import { ground, emergentRocks } from './terrain.js';
import { createSpraySystem } from './spray.js';
import { shaftsFragmentShader } from './sunshafts.js';

// Floating wooden lotus lantern effective waterline radius
export const BALL_RADIUS = 0.165;
const MAX_MENISCUS_ROCKS = 8;

export function createPond(opaque, ball, key, breeze, renderer, sunDirUniform, shaftTintUniform, solver = 'auto') {
  const gpu = solver !== 'cpu'
    && renderer?.extensions?.has('EXT_color_buffer_float')
    && renderer.capabilities.maxVertexTextures > 0;

  const water = new PondWaveField(ground, gpu ? (w, k) => createGpuWaveBridge(renderer, w, k, solver === 'gpu') : null);

  const layers = {
    bed: { value: 1 },
    depth: { value: 1 },
    reflection: { value: 1 },
    fresnel: { value: 1 },
    waves: { value: 1 },
    refraction: { value: 1 },
    caustics: { value: 1 },
    micro: { value: 1 },
    glints: { value: 1 },
    foam: { value: 1 },
    spray: { value: 1 },
    meniscus: { value: 1 },
  };

  const params = {
    clarity: { value: 0.78 },
    causticStrength: { value: 1.05 },
    waveIntensity: { value: 1.0 },
  };

  const spray = createSpraySystem(water, layers.spray, sunDirUniform);
  const mirrored = new THREE.PerspectiveCamera();
  const reflectionMatrix = new THREE.Matrix4();

  const colorAndDepth = () => new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType,
    depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType),
  });

  const base = colorAndDepth();
  const mirror = colorAndDepth();
  const lake = colorAndDepth();
  const sceneImage = colorAndDepth();
  const full = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const sheet = new THREE.Scene();
  const sprayScene = new THREE.Scene();
  const beneath = new THREE.Scene();
  const post = new THREE.Scene();
  const lights = new THREE.Scene();
  sprayScene.add(spray.group);

  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const passVS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

  function backdrop(src) {
    const copy = new THREE.Mesh(quadGeo, new THREE.ShaderMaterial({
      vertexShader: passVS,
      uniforms: { color: { value: src.texture }, depth: { value: src.depthTexture } },
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D color, depth;
        void main() {
          gl_FragColor = texture2D(color, vUv);
          gl_FragDepth = texture2D(depth, vUv).r;
        }`,
      depthFunc: THREE.AlwaysDepth,
      depthWrite: true,
      depthTest: true,
    }));
    copy.frustumCulled = false;
    copy.renderOrder = -2;
    return copy;
  }

  const rockVecs = Array.from({ length: MAX_MENISCUS_ROCKS }, (_, i) => {
    const r = emergentRocks[i];
    return r ? new THREE.Vector3(r.x, r.z, r.r) : new THREE.Vector3(999, 999, 0.01);
  });

  const vp = new THREE.Matrix4();
  const inv = new THREE.Matrix4();
  const u = {
    swells: { value: new Float32Array(AMBIENT_SWELLS.flat()) },
    pondView: { value: base.texture },
    dep: { value: base.depthTexture },
    reflected: { value: mirror.texture },
    reflectedDepth: { value: mirror.depthTexture },
    pixel: { value: new THREE.Vector2() },
    invertVP: { value: inv },
    mirrorVP: { value: reflectionMatrix },
    viewProj: { value: vp },
    eye: { value: new THREE.Vector3() },
    center: { value: ball.position },
    clock: { value: 0 },
    sunDir: sunDirUniform,
    openingBlue: { value: new THREE.Color(0x0b7088) },
    rockMeniscus: { value: rockVecs },
    bedLayer: layers.bed,
    depthLayer: layers.depth,
    reflectionLayer: layers.reflection,
    fresnelLayer: layers.fresnel,
    waveLayer: layers.waves,
    refractionLayer: layers.refraction,
    causticLayer: layers.caustics,
    microLayer: layers.micro,
    glintLayer: layers.glints,
    foamLayer: layers.foam,
    meniscusLayer: layers.meniscus,
    clarity: params.clarity,
    causticStrength: params.causticStrength,
    waveIntensity: params.waveIntensity,
  };

  const gridGeo = new THREE.PlaneGeometry(water.span, water.span, water.segments, water.segments);
  gridGeo.rotateX(-Math.PI / 2);
  if (gpu) {
    u.waveField = { value: water.field.texture };
  } else {
    gridGeo.setAttribute('shape', new THREE.BufferAttribute(water.shape, 4).setUsage(THREE.DynamicDrawUsage));
  }

  const waterMat = new THREE.ShaderMaterial({
    defines: gpu ? { GPU_WAVES: 1 } : {},
    uniforms: u,
    vertexShader: waterVertexShader,
    fragmentShader: waterFragmentShader,
  });
  const ocean = new THREE.Mesh(gridGeo, waterMat);
  ocean.name = 'Displaced pond surface';
  ocean.frustumCulled = false;
  sheet.add(backdrop(base), ocean);
  beneath.add(backdrop(lake));

  const sunImage = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  const out = {
    sunDepth: { value: null },
    sunMatrix: { value: key.shadow.matrix },
    worldFromClip: { value: inv },
    eye: u.eye,
    sunDir: sunDirUniform,
    shaftTint: shaftTintUniform,
    sceneMap: { value: sceneImage.texture },
    depthMap: { value: sceneImage.depthTexture },
    pixelSize: { value: new THREE.Vector2() },
    focal: { value: 2.8 },
    clip: { value: new THREE.Vector2() },
    blur: { value: 0.45 },
    sunbeams: { value: sunImage.texture },
    glintLayer: layers.glints,
  };

  const shaftsPass = new THREE.Mesh(quadGeo, new THREE.ShaderMaterial({
    uniforms: out,
    vertexShader: passVS,
    fragmentShader: shaftsFragmentShader,
    depthWrite: false,
    depthTest: false,
  }));
  shaftsPass.frustumCulled = false;
  lights.add(shaftsPass);

  const finishMesh = new THREE.Mesh(quadGeo, new THREE.ShaderMaterial({
    uniforms: out,
    vertexShader: passVS,
    fragmentShader: finishFragmentShader,
    depthWrite: false,
    depthTest: false,
  }));
  finishMesh.frustumCulled = false;
  post.add(finishMesh);

  function resize(w, h) {
    sunImage.setSize(Math.max(2, Math.ceil(w * 0.35)), Math.max(2, Math.ceil(h * 0.35)));
    u.pixel.value.set(1 / w, 1 / h);
    lake.setSize(w, h);
    base.setSize(w, h);
    sceneImage.setSize(w, h);
    mirror.setSize(Math.max(2, Math.ceil(w * 0.65)), Math.max(2, Math.ceil(h * 0.65)));
    out.pixelSize.value.set(1 / w, 1 / h);
  }

  function reflect(camera) {
    mirrored.copy(camera);
    mirrored.position.y *= -1;
    mirrored.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    mirrored.up.y *= -1;
    const f = camera.getWorldDirection(new THREE.Vector3());
    f.y *= -1;
    mirrored.lookAt(mirrored.position.clone().add(f));
    mirrored.updateMatrixWorld();
    reflectionMatrix.multiplyMatrices(mirrored.projectionMatrix, mirrored.matrixWorldInverse);

    // Oblique near-plane clipping across y = 0.014
    const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.014).applyMatrix4(mirrored.matrixWorldInverse);
    const p = new THREE.Vector4(clipPlane.normal.x, clipPlane.normal.y, clipPlane.normal.z, clipPlane.constant);
    const e = mirrored.projectionMatrix.elements;
    const q = new THREE.Vector4(Math.sign(p.x) / e[0], Math.sign(p.y) / e[5], -1, (1 + e[10]) / e[14]);
    p.multiplyScalar(2 / p.dot(q));
    e[2] = p.x;
    e[6] = p.y;
    e[10] = p.z + 1;
    e[14] = p.w;
  }

  let waterDirty = true;
  function render(rendererInstance, camera, time, aperture = 0.45) {
    breeze.value = time;
    camera.updateMatrixWorld();
    reflect(camera);
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    inv.copy(vp).invert();
    u.eye.value.copy(camera.position);
    u.clock.value = time;
    out.focal.value = Math.max(0.8, -ball.position.clone().applyMatrix4(camera.matrixWorldInverse).z);
    out.clip.value.set(camera.near, camera.far);
    out.blur.value = aperture;

    if (waterDirty) {
      water.pack();
      if (!gpu) gridGeo.attributes.shape.needsUpdate = true;
      waterDirty = false;
    }

    rendererInstance.setRenderTarget(base);
    rendererInstance.render(opaque, camera);

    rendererInstance.setRenderTarget(mirror);
    rendererInstance.render(opaque, mirrored);

    const airborne = spray.hasActive();
    if (airborne) {
      spray.setBackdrop(base.texture, true);
      rendererInstance.autoClear = false;
      rendererInstance.render(sprayScene, mirrored);
      rendererInstance.autoClear = true;
    }

    rendererInstance.setRenderTarget(lake);
    rendererInstance.render(sheet, camera);

    const composed = airborne ? sceneImage : lake;
    if (airborne) {
      rendererInstance.setRenderTarget(sceneImage);
      rendererInstance.render(beneath, full);
      spray.setBackdrop(lake.texture, false);
      rendererInstance.autoClear = false;
      rendererInstance.render(sprayScene, camera);
      rendererInstance.autoClear = true;
    }

    out.sceneMap.value = composed.texture;
    out.depthMap.value = composed.depthTexture;
    if (key.shadow.map) {
      out.sunDepth.value = key.shadow.map.depthTexture;
      if (layers.glints.value > 0) {
        rendererInstance.setRenderTarget(sunImage);
        rendererInstance.render(lights, full);
      }
    }

    rendererInstance.setRenderTarget(null);
    rendererInstance.render(post, full);
  }

  let elapsed = 0;
  let impactNumber = 0;
  function impact(x, z, p = 1, radius = 0) {
    waterDirty = true;
    const ev = water.triggerSplash(x, z, p, radius, ++impactNumber * 2.39996);
    spray.emitSplash(ev);
  }

  // Gentle ambient droplet ring (no big splash sheet) for dripping leaves
  function drip(x, z, strength = 0.24) {
    waterDirty = true;
    water.addImpulse(x, z, 0.055, -0.75 * strength, 0.04 * strength);
  }

  let tiltX = 0;
  let tiltZ = 0;
  let vertical = -2.0;
  let driftX = 0;
  let driftZ = 0;
  const contact = 0.22;

  function step(x, z, dt) {
    waterDirty = true;
    elapsed += dt;
    const vx = (x - ball.position.x) / dt;
    const vz = (z - ball.position.z) / dt;
    driftX += (vx - driftX) * 0.19;
    driftZ += (vz - driftZ) * 0.19;

    const t = elapsed - contact;
    const entered = t >= -1e-6;
    const sample = (dx, dz) => water.sample(x + dx, z + dz);
    const dx = sample(0.14, 0);
    const mx = sample(-0.14, 0);
    const dz = sample(0, 0.14);
    const mz = sample(0, -0.14);
    const level = 0.25 * (dx + mx + dz + mz);

    let y = 0.02 + 4.905 * (contact * contact - elapsed * elapsed);
    if (entered) {
      if (t < dt - 1e-6) {
        y = 0.02;
        impact(x, z, 0.72, 0.12);
      } else {
        const buoyancy = 0.004 + level * Math.min(1, t * 3) - ball.position.y;
        vertical += (buoyancy * 120 - vertical * 6.5) * dt;
        y = ball.position.y + vertical * dt;
      }
      const r = BALL_RADIUS * 0.92;
      water.applyMovingBody(x, z, r, vx, vz, vertical, t < 0.16);
      if (t > 0.12) spray.emitWakeSpray(x, z, r, vx, vz, vertical);
    }

    water.step(dt);
    ball.position.set(x, y, z);
    spray.step(dt, ball.position, BALL_RADIUS);
    // Gentle lantern cedar-raft pitch/roll riding the ripples
    tiltX += 0.12 * (0.14 * Math.tanh(driftZ) - 0.56 * Math.tanh((dz - mz) * 2.2) - tiltX);
    tiltZ += 0.12 * (-0.16 * Math.tanh(driftX) + 0.56 * Math.tanh((dx - mx) * 2.2) - tiltZ);
    ball.rotation.set(tiltX, 0.35 + Math.sin(elapsed * 0.25) * 0.28 + x * 0.22, tiltZ, 'ZXY');
    return { vx, vz };
  }

  return {
    step,
    render,
    resize,
    impact,
    drip,
    surface: water,
    layers,
    params,
    gpu,
    get waterDirty() { return waterDirty; },
  };
}

const waterVertexShader = `
#ifdef GPU_WAVES
  uniform sampler2D waveField;
#else
  attribute vec4 shape;
#endif
varying vec3 vWorldPos;
varying vec3 vWaveData;
varying float vFoamSeed;
uniform float clock, waveLayer, waveIntensity;
uniform vec4 swells[${AMBIENT_SWELLS.length}];

void main() {
  vec2 xz = position.xz;
  #ifdef GPU_WAVES
    int side = textureSize(waveField, 0).x;
    vec4 shape = texelFetch(waveField, ivec2(gl_VertexID % side, gl_VertexID / side), 0).rbag;
  #endif
  // Combine PDE wave heights/slopes with subtle analytical directional breeze swells
  vec3 wave = shape.xyz;
  for (int i = 0; i < ${AMBIENT_SWELLS.length}; i++) {
    vec4 s = swells[i];
    float ph = dot(xz, s.xy) + clock * s.z;
    // Slight trochoidal crest sharpening for realistic capillary wave silhouettes
    float sn = sin(ph);
    float cs = cos(ph);
    wave.x += s.w * (sn + 0.14 * sn * sn);
    wave.yz += s.w * s.xy * cs * (1.0 + 0.28 * sn);
  }
  wave *= waveLayer * waveIntensity;
  vWorldPos = vec3(xz.x, wave.x, xz.y);
  vWaveData = wave;
  vFoamSeed = shape.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
}`;

const waterFragmentShader = `
varying vec3 vWorldPos, vWaveData;
varying float vFoamSeed;
uniform vec2 pixel;
uniform sampler2D pondView, dep, reflected, reflectedDepth;
uniform vec3 eye, center, sunDir, openingBlue;
uniform vec3 rockMeniscus[${MAX_MENISCUS_ROCKS}];
uniform float bedLayer, depthLayer, reflectionLayer, fresnelLayer, waveLayer, refractionLayer,
              causticLayer, microLayer, glintLayer, foamLayer, meniscusLayer;
uniform float clarity, causticStrength, waveIntensity, clock;
uniform mat4 invertVP, mirrorVP, viewProj;

const float ballRadius = ${BALL_RADIUS};

// Compact hash & smooth value noise for micro-normals, caustics, and cellular foam
vec2 hash22(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453123);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash22(i).x;
  float b = hash22(i + vec2(1.0, 0.0)).x;
  float c = hash22(i + vec2(0.0, 1.0)).x;
  float d = hash22(i + vec2(1.0, 1.0)).x;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// Dual-layer Voronoi ridge distance for sharp optical sunlight caustic filaments
float voronoiCaustic(vec2 p, float speed) {
  vec2 n = floor(p);
  vec2 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      o = 0.5 + 0.42 * sin(clock * speed + 6.2831 * o);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; }
      else if (d < d2) { d2 = d; }
    }
  }
  float edge = sqrt(d2) - sqrt(d1);
  return exp(-24.0 * edge) + 0.36 * exp(-6.0 * edge);
}

vec3 reconstructWorld(vec2 uv, float depthVal) {
  vec4 clip = vec4(uv * 2.0 - 1.0, depthVal * 2.0 - 1.0, 1.0);
  vec4 w = invertVP * clip;
  return w.xyz / w.w;
}

vec2 projectUV(mat4 mat, vec3 wp) {
  vec4 q = mat * vec4(wp, 1.0);
  return q.xy / q.w * 0.5 + 0.5;
}

void main() {
  vec2 uv = gl_FragCoord.xy * pixel;
  vec3 P = vWorldPos;
  vec3 V = normalize(eye - P); // toward camera
  vec3 incident = -V;
  float sceneDepth = texture2D(dep, uv).r;
  vec3 bedHit = reconstructWorld(uv, sceneDepth);
  float rawDist = max(0.0, length(bedHit - P));
  float t = clock;
  vec2 xz = P.xz;
  float h = vWaveData.x;
  vec2 baseGrad = vWaveData.yz;
  float bubbles = clamp(vFoamSeed, 0.0, 1.0);

  // Multi-scale wind capillary slopes (rotated octaves avoid grid axis alignment)
  mat2 rotA = mat2(0.84, 0.54, -0.54, 0.84);
  vec2 c1 = vec2(
    vnoise(xz * 5.2 + vec2(0.19, -0.46) * t),
    vnoise(rotA * xz * 7.4 - vec2(0.31, -0.28) * t)
  ) - 0.5;
  vec2 c2 = vec2(
    vnoise(rotA * xz * 17.5 + vec2(0.68, 0.22) * t),
    vnoise(xz * 26.0 - vec2(0.55, 0.44) * t)
  ) - 0.5;
  vec2 slope = baseGrad + (0.056 * c1 + 0.024 * c2) * waveIntensity;
  if (microLayer < 1.0) slope = mix(baseGrad, slope, microLayer);
  vec2 turb = vec2(vnoise(xz * 58.0 + t * 1.2), vnoise(xz * 44.0 - t * 1.1)) - 0.5;
  slope += turb * 0.34 * bubbles * foamLayer;

  // Screen-space anti-aliased capillary meniscus around floating ceramic orb & emergent rocks
  vec3 fromOrb = P - center;
  float orbGap = length(fromOrb) - ballRadius;
  float orbW = 0.006 + 0.5 * fwidth(orbGap);
  float orbMen = (0.006 / orbW) * exp(-abs(orbGap) / orbW) * meniscusLayer;
  slope -= 0.30 * orbMen * (fromOrb.xz / max(0.04, length(fromOrb.xz)));

  float rockMen = 0.0;
  if (meniscusLayer > 0.0) {
    for (int i = 0; i < ${MAX_MENISCUS_ROCKS}; i++) {
      vec3 rk = rockMeniscus[i];
      vec2 dr = xz - rk.xy;
      float d = length(dr) - rk.z;
      float w = 0.008 + 0.5 * fwidth(d);
      float m = (0.008 / w) * exp(-abs(d) / w) * smoothstep(0.08, 0.0, abs(d)) * meniscusLayer;
      if (m > rockMen) {
        rockMen = m;
        slope -= 0.16 * m * (dr / max(0.04, length(dr)));
      }
    }
  }
  float meniscus = clamp(max(orbMen, rockMen * 0.62), 0.0, 1.0);

  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  if (dot(N, V) < 0.0) N = normalize(mix(N, V, 0.55));
  float NdotV = max(0.0, dot(N, V));
  float slopeMag = length(baseGrad);

  // Physical Schlick Fresnel (crisp grazing mirrors, crystal overhead transmission)
  float fresnel = 0.021 + 0.84 * pow(max(0.0001, 1.0 - NdotV), 4.0) * fresnelLayer;
  vec3 R = reflect(incident, N);
  vec3 bend = R - reflect(incident, vec3(0.0, 1.0, 0.0));

  // Oblique planar reflection lookup with clean edge falloff
  vec2 calmRuv = projectUV(mirrorVP, vec3(P.x, 0.0, P.z));
  float distortScale = length(P - eye) * mix(0.185, 0.095, smoothstep(0.05, 0.45, slopeMag));
  vec2 ruv = projectUV(mirrorVP, vec3(P.x, 0.0, P.z) + bend * distortScale * waveLayer);
  float edge = min(min(ruv.x, ruv.y), min(1.0 - ruv.x, 1.0 - ruv.y));
  ruv = mix(calmRuv, ruv, 0.38 + 0.62 * smoothstep(0.0, 0.06, edge));
  ruv = clamp(mix(calmRuv, ruv, smoothstep(0.012, 0.56, rawDist)), 0.002, 0.998);
  if (rawDist < 1.15 && texture2D(reflectedDepth, ruv).r >= 0.99999) ruv = calmRuv;
  vec3 reflCol = texture2D(reflected, ruv).rgb;

  // Sky-bounce fallback on ultra-steep faces facing beyond mirror camera frustum
  float skyElev = smoothstep(-0.14, 0.56, R.y);
  vec3 skyEnv = mix(vec3(0.02, 0.08, 0.078), vec3(0.42, 0.64, 0.82), skyElev);
  reflCol = mix(reflCol, skyEnv, smoothstep(0.24, 0.86, length(slope)) * 0.68 * waveLayer);

  // Chromatic-dispersion refraction with above-water geometry rejection
  vec3 refG = refract(incident, N, 0.752);
  vec3 refBase = refract(incident, vec3(0.0, 1.0, 0.0), 0.752);
  vec2 uvG = projectUV(viewProj, bedHit + (refG - refBase) * min(1.38, rawDist) * mix(1.22, 0.44, smoothstep(0.055, 0.56, length(slope))));
  if (refractionLayer < 1.0) uvG = mix(uv, uvG, refractionLayer);

  vec3 bottom = reconstructWorld(uvG, texture2D(dep, uvG).r);
  if (bottom.y > P.y + 0.008 || any(lessThan(uvG, vec2(0.001))) || any(greaterThan(uvG, vec2(0.999)))) {
    uvG = uv;
    bottom = bedHit;
  }

  // Subtle R/G/B dispersion fringe when light passes strongly curved crests
  vec2 dispStep = (uvG - uv) * 0.045 * smoothstep(0.02, 0.35, length(slope)) * refractionLayer;
  float rSample = texture2D(pondView, clamp(uvG + dispStep, 0.001, 0.999)).r;
  float gSample = texture2D(pondView, uvG).g;
  float bSample = texture2D(pondView, clamp(uvG - dispStep, 0.001, 0.999)).b;
  vec3 bedCol = vec3(rSample, gSample, bSample);

  float waterLen = min(length(P - bottom), 3.0);
  float shoreRamp = smoothstep(0.0, 0.36, waterLen);
  vec3 L = normalize(sunDir);

  // Sharp dual-octave animated Voronoi caustics projected along actual sunlight direction
  vec2 sunProj = bottom.xz - (L.xz / max(0.35, L.y)) * bottom.y * 0.82;
  sunProj += 0.082 * (vec2(vnoise(3.6 * sunProj - 0.19 * t), vnoise(4.0 * sunProj + 0.12 * t)) - 0.5);
  float litMask = smoothstep(0.02, 0.34, dot(bedCol, vec3(0.24, 0.56, 0.2)));

  bedCol *= mix(vec3(1.0), vec3(1.14, 1.32, 1.30), depthLayer);
  if (causticLayer > 0.0) {
    float cR = voronoiCaustic(sunProj * 2.82 + vec2(0.05, -0.065) * t + vec2(0.015, 0.0), 0.65);
    float cG = voronoiCaustic(sunProj * 2.82 + vec2(0.05, -0.065) * t, 0.65);
    float cB = voronoiCaustic(sunProj * 2.82 + vec2(0.05, -0.065) * t - vec2(0.015, 0.0), 0.65);
    vec3 cPat = vec3(cR, cG, cB) * (0.36 + 0.88 * vnoise(sunProj * 2.0 + t * 0.18));
    bedCol += (bedCol + vec3(0.14, 0.26, 0.23)) * vec3(0.92, 1.78, 1.56) * cPat * (0.32 + 0.68 * litMask) * shoreRamp * causticLayer * causticStrength;
  }

  // Vivid Beer-Lambert optical absorption with adjustable clarity
  float turbScale = mix(1.9, 0.52, clarity);
  vec3 absorb = exp(-waterLen * vec3(2.92, 1.08, 0.82) * turbScale);
  vec3 deepScatter = mix(vec3(0.003, 0.048, 0.058), vec3(0.008, 0.142, 0.152), 0.45 + 0.46 * vnoise(sunProj * 0.68));
  vec3 underCol = bedCol * absorb + deepScatter * (1.0 - absorb);
  if (depthLayer < 1.0) underCol = mix(bedCol, underCol, depthLayer);

  // Soft shadow beneath floating ceramic orb
  float orbShadow = length(P.xz - center.xz - L.xz * 0.12);
  underCol *= mix(0.45 + 0.55 * smoothstep(0.07, 0.28, orbShadow), 1.0, smoothstep(0.08, 0.5, center.y));
  if (bedLayer < 1.0) underCol = mix(openingBlue, underCol, bedLayer);

  // Backlit subsurface scattering glow inside steep wave crests!
  float sss = pow(clamp(dot(V, -L + N * 0.48), 0.0001, 1.0), 3.2) * smoothstep(0.005, 0.055, h + slopeMag * 0.04) * waveLayer;
  underCol += vec3(0.06, 0.42, 0.36) * sss * 0.52;

  // Blend underwater transmission with crisp oblique planar reflections via Fresnel
  float echo = 1.0 - smoothstep(0.12, 0.20, length(cross(center - P, R)));
  echo *= step(0.0, dot(center - P, R));
  float reflWeight = clamp(fresnel + 0.045 + 0.22 * smoothstep(0.10, 0.65, slopeMag) + 0.2 * pow(max(0.0001, 1.0 - NdotV), 1.8) * fresnelLayer + 0.32 * echo, 0.0, 1.0);
  vec3 col = mix(underCol, reflCol, reflWeight * mix(0.54, 1.0, shoreRamp) * reflectionLayer);

  // Subtle dark contact line + sharp capillary highlight at meniscus curve
  float specSun = max(0.0001, dot(R, L));
  col *= 1.0 - 0.38 * meniscus;

  // Specular sun glints & crisp sparkle
  float sparkle = vnoise(xz * 92.0 + t * 0.7);
  if (glintLayer > 0.0) {
    vec3 pre = col;
    col += vec3(0.88, 0.97, 1.0) * 0.36 * meniscus * (1.0 - meniscus) * pow(specSun, 5.0);
    col += vec3(1.0, 0.91, 0.68) * (0.20 * pow(specSun, 150.0) + 2.8 * pow(specSun, 1400.0));
    col += vec3(0.95, 1.0, 0.96) * smoothstep(0.025, 0.38, slopeMag) * pow(specSun, 60.0) * 0.68;
    col += vec3(1.12, 1.0, 0.82) * smoothstep(1.02, 1.13, sparkle + 0.24 * min(1.0, length(slope)) + 0.1 * max(0.0, dot(N, L))) * (0.02 + pow(specSun, 34.0) * 2.4);
    if (glintLayer < 1.0) col = mix(pre, col, glintLayer);
  }

  // Lacy cellular foam islands concentrated on turbulent wakes & breaking crests
  float g1 = vnoise(xz * 58.0 + 0.52 * t + 1.8 * c2);
  float g2 = vnoise(xz * 128.0 - 0.26 * t + 1.4 * turb);
  float wake = (1.0 - smoothstep(0.02, 0.11, orbGap)) * smoothstep(0.04, 0.30, bubbles);
  float steep = smoothstep(0.16, 0.88, slopeMag);
  float crest = steep * smoothstep(0.002, 0.06, h);
  float froth = bubbles * (0.38 + 0.36 * steep) + 0.11 * crest;
  float lace = smoothstep(0.75, 1.16, 0.32 * g1 + 0.55 * g2 + 0.35 * sparkle + c2.x * 0.24 + 0.16 * steep + 0.16 * wake);
  float foam = clamp((froth + 0.18 * wake) * lace, 0.0, 0.88);
  if (foamLayer > 0.0) {
    vec3 preF = col;
    col = mix(col, vec3(0.24, 0.42, 0.39), min(0.18, 0.09 * froth + 0.03 * crest));
    col = mix(col, vec3(0.92, 1.0, 1.0), foam);
    if (foamLayer < 1.0) col = mix(preF, col, foamLayer);
  }

  gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
}`;

const finishFragmentShader = `
varying vec2 vUv;
uniform vec2 pixelSize, clip;
uniform sampler2D sceneMap, depthMap, sunbeams;
uniform float focal, blur, glintLayer;

vec3 airLight(vec2 uv) {
  float z = (1.0 - texture2D(depthMap, uv).r) * 100.0;
  float w = 0.004;
  vec3 sum = vec3(0.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec4 s = texture2D(sunbeams, uv + vec2(float(x), float(y)) * pixelSize * 2.5);
      float k = 1.0 - smoothstep(0.025, 0.24, abs(s.w - z));
      sum += s.rgb * k;
      w += k;
    }
  }
  return sum / w;
}

float distAt(vec2 uv) {
  return clip.x * clip.y / (clip.y - texture2D(depthMap, uv).r * (clip.y - clip.x));
}

void main() {
  vec2 uv = vUv;
  vec3 center = texture2D(sceneMap, uv).rgb;
  float z = distAt(uv);
  float radius = blur * min(4.8, 3.2 * abs(1.0 - focal / max(0.3, z))) * 0.0009;
  vec3 col = center;
  vec3 glow = vec3(0.0);
  float weights = 1.0;
  vec2 k = vec2(1.0, 0.0);
  for (int j = 0; j < 8; j++) {
    k = mat2(-0.73737, 0.67549, -0.67549, -0.73737) * k;
    float len = sqrt((float(j) + 0.5) / 8.0);
    vec2 off = k * len * vec2(pixelSize.x / pixelSize.y, 1.0);
    vec2 loc = uv + off * max(0.56 * pixelSize.y, radius);
    vec3 q = texture2D(sceneMap, loc).rgb;
    float w = smoothstep(0.2, 0.78, distAt(loc) / max(0.01, z));
    col += q * w;
    weights += w;
    vec3 bloom = texture2D(sceneMap, uv + off * 0.014).rgb;
    glow += max(vec3(0.0), min(bloom, vec3(7.0)) - 0.94);
  }
  col = col / weights + glow * 0.0075;
  if (glintLayer > 0.0) col += airLight(uv) * glintLayer;
  col *= 1.02 - 0.42 * dot(uv - 0.5, uv - 0.5);
  col = mix(vec3(dot(col, vec3(0.22, 0.7, 0.08))), col, 1.08);
  col = max(vec3(0.001), col * vec3(1.015, 1.0, 0.98));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
