// Volumetric in-scattered sunlight rays marched against the directional shadow map.
export const shaftsFragmentShader = `
varying vec2 vUv;
uniform sampler2D depthMap;
uniform highp sampler2DShadow sunDepth;
uniform mat4 worldFromClip, sunMatrix;
uniform vec3 eye, sunDir, shaftTint;

vec3 airLight(vec2 uv) {
  vec4 endPoint = worldFromClip * vec4(uv * 2.0 - 1.0, texture2D(depthMap, uv).r * 2.0 - 1.0, 1.0);
  vec3 ray = endPoint.xyz / endPoint.w - eye;
  float path = length(ray);
  if (path < 2.2) return vec3(0.0);
  ray /= path;
  float reach = min(path, 12.5) - 1.4;
  vec3 nearPoint = (sunMatrix * vec4(eye + ray * 1.4, 1.0)).xyz;
  vec3 stride = (sunMatrix * vec4(ray * reach / 18.0, 0.0)).xyz;
  float jitter = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00583))));
  float sum = 0.0;
  for (int j = 0; j < 18; j++) {
    float k = float(j) + jitter;
    vec3 l = nearPoint + stride * k;
    float envelope = 1.0 - smoothstep(0.38, 0.5, max(abs(l.x - 0.5), abs(l.y - 0.5)));
    float shaft = texture(sunDepth, l) * envelope * mix(0.18, 1.0, smoothstep(0.05, 0.85, eye.y + ray.y * (1.4 + k * reach / 18.0)));
    sum += shaft * smoothstep(0.0, 2.2, k * reach / 18.0);
  }
  float toward = dot(ray, normalize(sunDir));
  float luminous = (0.006 + 0.028 * pow(max(0.0, toward), 2.2)) * reach / 18.0;
  return sum * luminous * shaftTint * smoothstep(2.2, 3.8, path);
}

void main() {
  float depth = texture2D(depthMap, vUv).r;
  gl_FragColor = vec4(airLight(vUv), max(0.0, 1.0 - depth) * 100.0);
}`;
