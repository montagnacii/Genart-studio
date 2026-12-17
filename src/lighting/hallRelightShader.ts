export const hallVertexShader = /* glsl */ `
varying vec2 vUv;
varying vec3 vDir;
varying vec2 vNdc;

void main() {
  vUv = uv;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vDir = normalize(worldPos.xyz);
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vNdc = clip.xy / clip.w;
  gl_Position = clip;
}
`

export const hallFragmentShader = /* glsl */ `
varying vec2 vUv;
varying vec3 vDir;
varying vec2 vNdc;

uniform sampler2D uTex;
uniform sampler2D uMapA;
uniform sampler2D uMapB;
uniform float uTime;
uniform vec3 uAmb;
uniform vec3 uSunCol;
uniform float uSunI;
uniform vec3 uSunDir;
uniform vec3 uWinCol;
uniform float uWinI;
uniform float uLampI;
uniform vec3 uLampCol;
uniform float uExposure;
uniform float uSat;
uniform float uShaft;
uniform float uPatchKeep;
uniform float uDust;
uniform vec3 uHaze;
uniform float uHazeI;
uniform float uView;
uniform vec3 uDelight;
uniform float uWrap;
uniform float uDiffPow;
uniform float uNormalK;
uniform float uHaloK;
uniform float uHaloGlow;
uniform float uHaloR;
uniform float uWinEm;
uniform float uLampEm;
uniform float uSpecK;
uniform float uShaftK;
uniform float uVig;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec3 dir = normalize(vDir);
  vec2 uv = vUv;
  float down = 1.0 - vUv.y;
  vec3 orig = texture2D(uTex, uv).rgb;
  vec4 mapA = texture2D(uMapA, uv);
  vec4 mapB = texture2D(uMapB, uv);
  float winMask = mapA.r;
  float lampMask = mapA.g;
  float illum = mapA.a;
  float sunPatch = pow(mapA.b, 0.6);

  vec3 albedo = orig * (uDelight.x / (uDelight.y + illum * uDelight.z));
  albedo *= mix(0.38, 1.0, uPatchKeep * sunPatch + (1.0 - sunPatch));
  albedo *= 1.0 - sunPatch * (1.0 - uPatchKeep) * 0.45;
  albedo = clamp(albedo, 0.0, 1.15);

  if (uView > 0.5) {
    vec3 debugColor = orig;
    if (uView > 8.5) debugColor = vec3(mapB.a);
    else if (uView > 7.5) debugColor = vec3(mapB.b);
    else if (uView > 6.5) debugColor = albedo;
    else if (uView > 5.5) debugColor = vec3(mapB.r, mapB.g, 0.5);
    else if (uView > 4.5) debugColor = vec3(illum);
    else if (uView > 3.5) debugColor = vec3(mapA.b, mapA.b * 0.55, 0.15);
    else if (uView > 2.5) debugColor = vec3(lampMask, lampMask * 0.62, lampMask * 0.2);
    else if (uView > 1.5) debugColor = vec3(winMask * 0.55, winMask * 0.75, winMask);
    gl_FragColor = vec4(clamp(debugColor, 0.0, 1.0), 1.0);
    return;
  }

  float lon = atan(dir.x, -dir.z);
  vec3 east = vec3(cos(lon), 0.0, sin(lon));
  vec3 north = cross(east, dir);
  vec2 nxy = mapB.rg * 2.0 - 1.0;
  vec3 normal = normalize(dir + east * nxy.x * uNormalK + north * nxy.y * uNormalK);

  vec3 hemi = uAmb * (0.78 + 0.34 * max(normal.y, 0.0));
  float diff = clamp((dot(normal, uSunDir) + uWrap) / (1.0 + uWrap), 0.0, 1.0);
  diff = pow(diff, uDiffPow);
  vec3 color = albedo * (hemi + uSunCol * uSunI * diff);

  vec3 winDir = normalize(vec3(0.42, 0.30, -0.86));
  float winFace = pow(max(dot(normal, winDir), 0.0), 1.6);
  color += albedo * uWinCol * uWinI * winFace * 0.38;

  float halo = 0.0;
  vec2 haloRadius = vec2(uHaloR, uHaloR * 2.0);
  halo += texture2D(uMapA, uv + vec2(haloRadius.x, 0.0)).g;
  halo += texture2D(uMapA, uv + vec2(-haloRadius.x, 0.0)).g;
  halo += texture2D(uMapA, uv + vec2(0.0, haloRadius.y)).g;
  halo += texture2D(uMapA, uv + vec2(0.0, -haloRadius.y)).g;
  halo += texture2D(uMapA, uv + vec2(haloRadius.x, haloRadius.y) * 0.7).g;
  halo += texture2D(uMapA, uv + vec2(-haloRadius.x, haloRadius.y) * 0.7).g;
  halo += texture2D(uMapA, uv + vec2(haloRadius.x, -haloRadius.y) * 0.7).g;
  halo += texture2D(uMapA, uv + vec2(-haloRadius.x, -haloRadius.y) * 0.7).g;
  halo *= 0.125;
  color += albedo * uLampCol * uLampI * halo * uHaloK;
  color += uLampCol * uLampI * halo * uHaloGlow;

  float floorMask = smoothstep(0.58, 0.72, down) * (1.0 - sunPatch * 0.4);
  vec3 reflected = reflect(dir, normal);
  float spec = pow(max(dot(reflected, uSunDir), 0.0), 26.0);
  color += uSunCol * uSunI * spec * floorMask * uSpecK;

  color += uWinCol * uWinI * winMask * uWinEm;
  color += uLampCol * uLampI * lampMask * uLampEm;

  float toward = max(dot(dir, normalize(vec3(uSunDir.x, uSunDir.y * 0.55, uSunDir.z))), 0.0);
  float shaft = pow(toward, 5.0) * uShaft;
  shaft *= 0.75 + 0.25 * sin(atan(dir.x, -dir.z) * 14.0 + dir.y * 6.0);
  color += uSunCol * shaft * uShaftK;
  if (uDust > 0.5 && shaft > 0.01) {
    vec2 cell = vec2(uv.x * 220.0, uv.y * 110.0 - uTime * 0.55);
    vec2 id = floor(cell);
    vec2 local = fract(cell) - 0.5;
    vec2 offset = vec2(hash(id), hash(id + 7.3)) - 0.5;
    float mote = smoothstep(0.16, 0.0, length(local - offset * 0.7));
    mote *= step(0.86, hash(id + 3.1));
    mote *= 0.55 + 0.45 * sin(uTime * 1.7 + hash(id) * 40.0);
    color += uSunCol * mote * shaft * 0.85;
  }

  color = mix(color, uHaze, uHazeI * pow(toward, 3.0));
  color *= uExposure;
  float lum = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(vec3(lum), color, uSat);
  color = color / (1.0 + max(color - 0.82, 0.0) * 0.85);
  float vignette = 1.0 - uVig * pow(length(vNdc * vec2(0.72, 1.0)), 2.4);
  color *= vignette;
  gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`
