import * as THREE from 'three';

// Clean GPU ping-pong WebGL2 wave solver using Float32 render targets.
// Mirrors PondWaveField's exact 9-point isotropic Laplacian stencil on the GPU
// and uploads only dirty rectangular patches for impulses, splash crowns, and foam.
export function createGpuWaveBridge(renderer, waveField, courantSq, readback = false) {
  const size = waveField.segments + 1;

  const makeDataTex = (buffer) => {
    const tex = new THREE.DataTexture(buffer, size, size, THREE.RedFormat, THREE.FloatType);
    tex.needsUpdate = true;
    return tex;
  };

  function makeDirtyTracker(array, isPersistent = false) {
    const src = makeDataTex(array);
    const dst = makeDataTex(array);
    renderer.initTexture(dst);
    const current = new THREE.Box2();
    const prev = new THREE.Box2();
    const merged = new THREE.Box2();
    return {
      texture: dst,
      include(x0, z0, x1, z1) {
        if (x0 >= x1 || z0 >= z1) return;
        current.min.x = Math.min(current.min.x, x0);
        current.min.y = Math.min(current.min.y, z0);
        current.max.x = Math.max(current.max.x, x1);
        current.max.y = Math.max(current.max.y, z1);
      },
      flush() {
        merged.copy(prev).union(current);
        if (merged.isEmpty()) return;
        renderer.copyTextureToTexture(src, dst, merged, merged.min);
        if (!isPersistent) {
          prev.copy(current);
          current.makeEmpty();
        }
      },
    };
  }

  const makeFloatRT = (format) => new THREE.WebGLRenderTarget(size, size, {
    format,
    type: THREE.FloatType,
    depthBuffer: false,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
  });

  const rtMid = makeFloatRT(THREE.RGFormat);
  const rtState = makeFloatRT(readback ? THREE.RGBAFormat : THREE.RGFormat);
  const outputTarget = makeFloatRT(THREE.RGBAFormat);

  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.PlaneGeometry(2, 2);

  const impulseTracker = makeDirtyTracker(waveField.impulseMap, false);
  const crownTracker = makeDirtyTracker(waveField.displayLift, false);
  const foamTracker = makeDirtyTracker(waveField.aeration, true);
  const dampingTex = makeDataTex(waveField.retention);

  const uniforms = {
    uState: { value: rtState.texture },
    uDamping: { value: dampingTex },
    uImpulse: { value: impulseTracker.texture },
    uCrown: { value: crownTracker.texture },
    uFoam: { value: foamTracker.texture },
    uInject: { value: true },
    uCourantSq: { value: courantSq },
    uSpan2: { value: waveField.stepSize * 2 },
  };

  const makePass = (label, frag) => {
    const scene = new THREE.Scene();
    const mesh = new THREE.Mesh(quad, new THREE.ShaderMaterial({
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: frag,
      uniforms,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    }));
    mesh.name = label;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return scene;
  };

  const stepScene = makePass('GPU Wave Verlet Step', WAVE_STEP_FRAG);
  const bakeScene = makePass('GPU Wave Field Bake', WAVE_BAKE_FRAG);

  // Zero-clear state buffer cleanly on startup
  const gl = renderer.getContext();
  const prevRT = renderer.getRenderTarget();
  renderer.setRenderTarget(rtState);
  gl.clearBufferfv(gl.COLOR, 0, new Float32Array(4));
  renderer.setRenderTarget(prevRT);

  let crownDirty = false;

  return {
    outputTarget,
    readback,
    stepSubframes() {
      crownDirty = true;
      const saved = renderer.getRenderTarget();
      impulseTracker.flush();

      uniforms.uInject.value = true;
      uniforms.uState.value = rtState.texture;
      renderer.setRenderTarget(rtMid);
      renderer.render(stepScene, ortho);

      uniforms.uInject.value = false;
      uniforms.uState.value = rtMid.texture;
      renderer.setRenderTarget(rtState);
      renderer.render(stepScene, ortho);

      if (readback) renderer.readRenderTargetPixels(rtState, 0, 0, size, size, waveField.shape);
      renderer.setRenderTarget(saved);
    },
    bakeField() {
      const saved = renderer.getRenderTarget();
      uniforms.uState.value = rtState.texture;
      if (crownDirty) {
        crownTracker.flush();
        crownDirty = false;
      }
      foamTracker.flush();
      renderer.setRenderTarget(outputTarget);
      renderer.render(bakeScene, ortho);
      renderer.setRenderTarget(saved);
    },
    syncDamping(data) {
      dampingTex.image.data.set(data);
      dampingTex.needsUpdate = true;
    },
    markImpulseRect(x0, z0, x1, z1, hasFoam) {
      impulseTracker.include(x0, z0, x1, z1);
      if (hasFoam) foamTracker.include(x0, z0, x1, z1);
    },
    markCrownRect(x0, z0, x1, z1) {
      crownTracker.include(x0, z0, x1, z1);
      foamTracker.include(x0, z0, x1, z1);
    },
  };
}

const WAVE_STEP_FRAG = `
uniform sampler2D uState, uDamping, uImpulse;
uniform bool uInject;
uniform float uCourantSq;

float hAt(ivec2 c) { return texelFetch(uState, c, 0).r; }

void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  ivec2 maxC = textureSize(uState, 0) - 1;
  if (c.x == 0 || c.y == 0 || c.x == maxC.x || c.y == maxC.y) {
    gl_FragColor = vec4(0.0);
    return;
  }
  vec2 curPrev = texelFetch(uState, c, 0).rg;
  if (uInject) curPrev.y += texelFetch(uImpulse, c, 0).r;

  float ortho = hAt(c + ivec2(-1, 0)) + hAt(c + ivec2(1, 0))
              + hAt(c + ivec2(0, -1)) + hAt(c + ivec2(0, 1));
  float diag = hAt(c + ivec2(-1, -1)) + hAt(c + ivec2(1, -1))
             + hAt(c + ivec2(-1, 1)) + hAt(c + ivec2(1, 1));
  float lap = (4.0 * ortho + diag - 20.0 * curPrev.x) / 6.0;
  float nextH = curPrev.x + texelFetch(uDamping, c, 0).r * ((curPrev.x - curPrev.y) + uCourantSq * lap);
  gl_FragColor = vec4(nextH, curPrev.x, 0.0, 0.0);
}`;

const WAVE_BAKE_FRAG = `
uniform sampler2D uState, uCrown, uFoam;
uniform float uSpan2;

float visH(ivec2 c) {
  float raw = texelFetch(uState, c, 0).r;
  return raw / (1.0 + abs(raw) * 2.6) + texelFetch(uCrown, c, 0).r;
}

void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  ivec2 maxC = textureSize(uState, 0) - 1;
  if (c.x == 0 || c.y == 0 || c.x == maxC.x || c.y == maxC.y) {
    gl_FragColor = vec4(0.0);
    return;
  }
  float dhdx = (visH(c + ivec2(1, 0)) - visH(c - ivec2(1, 0))) / uSpan2;
  float dhdz = (visH(c + ivec2(0, 1)) - visH(c - ivec2(0, 1))) / uSpan2;
  // Output layout: R=height, G=foam, B=slopeX, A=slopeZ (sampled via .rbag in vertex shader)
  gl_FragColor = vec4(visH(c), texelFetch(uFoam, c, 0).r, dhdx, dhdz);
}`;
