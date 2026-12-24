import * as THREE from 'three';

export const LIGHTING_PRESETS = {
  morning: {
    label: 'Morning',
    sunDir: new THREE.Vector3(-4.5, 6.2, -5.8).normalize(),
    sunColor: new THREE.Color(0xffe7c2),
    sunIntensity: 5.2,
    hemiSky: new THREE.Color(0xcde7ff),
    hemiGround: new THREE.Color(0x6c8056),
    hemiIntensity: 0.95,
    zenith: new THREE.Color(0x2a669c),
    horizon: new THREE.Color(0xcce2e8),
    groundTint: new THREE.Color(0x1f3629),
    fogColor: new THREE.Color(0xaecbd1),
    fogDensity: 0.036,
    envIntensity: 0.62,
    exposure: 1.04,
    shaftTint: new THREE.Color(0xffdfa6),
    lanternGlow: 0.65,
  },
  noon: {
    label: 'Midday',
    sunDir: new THREE.Vector3(-2.8, 10.5, -3.5).normalize(),
    sunColor: new THREE.Color(0xfff7ea),
    sunIntensity: 6.4,
    hemiSky: new THREE.Color(0xdcf0ff),
    hemiGround: new THREE.Color(0x7d9266),
    hemiIntensity: 1.08,
    zenith: new THREE.Color(0x1e60a8),
    horizon: new THREE.Color(0xc4e3f5),
    groundTint: new THREE.Color(0x274030),
    fogColor: new THREE.Color(0xa7cddb),
    fogDensity: 0.025,
    envIntensity: 0.68,
    exposure: 1.02,
    shaftTint: new THREE.Color(0xfff2d2),
    lanternGlow: 0.15,
  },
  golden: {
    label: 'Golden',
    sunDir: new THREE.Vector3(-8.0, 2.7, -5.2).normalize(),
    sunColor: new THREE.Color(0xffb56b),
    sunIntensity: 5.8,
    hemiSky: new THREE.Color(0xf6cba8),
    hemiGround: new THREE.Color(0x524b3a),
    hemiIntensity: 0.8,
    zenith: new THREE.Color(0x274372),
    horizon: new THREE.Color(0xf0b284),
    groundTint: new THREE.Color(0x24261c),
    fogColor: new THREE.Color(0xc79e86),
    fogDensity: 0.04,
    envIntensity: 0.56,
    exposure: 1.06,
    shaftTint: new THREE.Color(0xffbe74),
    lanternGlow: 2.2,
  },
};

const skyVertexShader = `
varying vec3 vWorldDir;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldDir = normalize(position);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const skyFragmentShader = `
varying vec3 vWorldDir;
uniform vec3 sunDir;
uniform vec3 zenithColor;
uniform vec3 horizonColor;
uniform vec3 groundColor;
uniform vec3 sunColor;
uniform float clock;

float hash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(0.1031, 0.11369, 0.13787));
  q += dot(q, q.yzx + 19.19);
  return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.07 + vec2(13.1, 7.7);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 dir = normalize(vWorldDir);
  float elev = clamp(dir.y, -1.0, 1.0);
  float h = pow(1.0 - max(elev, 0.0), 3.2);
  vec3 sky = mix(zenithColor, horizonColor, h);

  // Warm Mie forward scattering glow around sun
  float sunCos = max(dot(dir, normalize(sunDir)), 0.0);
  sky += sunColor * (0.28 * pow(sunCos, 6.0) + 0.55 * pow(sunCos, 42.0));

  // Crisp solar disc
  float disc = smoothstep(0.9988, 0.9996, sunCos);
  sky += sunColor * disc * 8.5;

  // Soft sunlit cirrus/cumulus clouds above horizon
  if (elev > 0.02) {
    vec2 cloudUV = dir.xz / (elev + 0.24) * 1.15 + vec2(clock * 0.008, -clock * 0.004);
    float c1 = fbm(cloudUV);
    float c2 = fbm(cloudUV * 2.1 + vec2(4.2, -3.1));
    float cloud = smoothstep(0.46, 0.80, c1 * 0.72 + c2 * 0.34);
    cloud *= smoothstep(0.02, 0.22, elev);
    vec3 cloudShade = mix(horizonColor * 0.95, sunColor * 1.15 + vec3(0.32), 0.45 + 0.55 * pow(sunCos, 2.0));
    sky = mix(sky, cloudShade, cloud * 0.58);
  }

  // Below horizon blend to lush woodland shadow bounce for smooth env reflections
  float under = smoothstep(0.04, -0.22, elev);
  sky = mix(sky, groundColor, under);

  gl_FragColor = vec4(sky, 1.0);
}`;

export function createSky(renderer, presetKey = 'morning') {
  const p = LIGHTING_PRESETS[presetKey];
  const uniforms = {
    sunDir: { value: p.sunDir.clone() },
    zenithColor: { value: p.zenith.clone() },
    horizonColor: { value: p.horizon.clone() },
    groundColor: { value: p.groundTint.clone() },
    sunColor: { value: p.sunColor.clone() },
    clock: { value: 0 },
  };

  const skyGeo = new THREE.SphereGeometry(52, 48, 32);
  const skyMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: skyVertexShader,
    fragmentShader: skyFragmentShader,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(skyGeo, skyMat);
  mesh.name = 'Atmospheric Sky Dome';
  mesh.frustumCulled = false;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const bakeScene = new THREE.Scene();
  const bakeMesh = new THREE.Mesh(skyGeo, skyMat);
  bakeScene.add(bakeMesh);

  let currentEnv = null;
  function bakeEnv() {
    const rt = pmrem.fromScene(bakeScene, 0.025);
    if (currentEnv) currentEnv.dispose();
    currentEnv = rt;
    return rt.texture;
  }

  function applyPreset(key) {
    const preset = LIGHTING_PRESETS[key];
    uniforms.sunDir.value.copy(preset.sunDir);
    uniforms.zenithColor.value.copy(preset.zenith);
    uniforms.horizonColor.value.copy(preset.horizon);
    uniforms.groundColor.value.copy(preset.groundTint);
    uniforms.sunColor.value.copy(preset.sunColor);
    return bakeEnv();
  }

  return {
    mesh,
    uniforms,
    bakeEnv,
    applyPreset,
  };
}
