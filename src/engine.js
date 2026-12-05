// ============================================================================
//  The Elk of Bolmsö — WebGL2 3D Engine (src/engine.js)
//  Provides top-level globals: M4, tp, rnd, Geo, ENG
// ============================================================================

// ---------- 4x4 Column-Major Matrix Math ----------
const M4 = {
  id: () => {
    const m = new Float32Array(16);
    m[0] = m[5] = m[10] = m[15] = 1;
    return m;
  },
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      for (let r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b0 + a[4 + r] * b1 + a[8 + r] * b2 + a[12 + r] * b3;
      }
    }
    return o;
  },
  T(x, y, z) {
    const m = M4.id();
    m[12] = x; m[13] = y; m[14] = z;
    return m;
  },
  S(x, y, z) {
    const m = M4.id();
    m[0] = x; m[5] = y; m[10] = z;
    return m;
  },
  RY(a) {
    const m = M4.id(), c = Math.cos(a), s = Math.sin(a);
    m[0] = c; m[2] = -s; m[8] = s; m[10] = c;
    return m;
  },
  RX(a) {
    const m = M4.id(), c = Math.cos(a), s = Math.sin(a);
    m[5] = c; m[6] = s; m[9] = -s; m[10] = c;
    return m;
  },
  RZ(a) {
    const m = M4.id(), c = Math.cos(a), s = Math.sin(a);
    m[0] = c; m[1] = s; m[4] = -s; m[5] = c;
    return m;
  },
  persp(f, asp, n, fa) {
    const t = 1 / Math.tan(f / 2), m = new Float32Array(16);
    m[0] = t / asp;
    m[5] = t;
    m[10] = (fa + n) / (n - fa);
    m[11] = -1;
    m[14] = (2 * fa * n) / (n - fa);
    return m;
  },
  look(e, t, u) {
    let zx = e[0] - t[0], zy = e[1] - t[1], zz = e[2] - t[2];
    const zl = Math.hypot(zx, zy, zz) || 1;
    zx /= zl; zy /= zl; zz /= zl;
    let xx = u[1] * zz - u[2] * zy;
    let xy = u[2] * zx - u[0] * zz;
    let xz = u[0] * zy - u[1] * zx;
    const xl = Math.hypot(xx, xy, xz) || 1;
    xx /= xl; xy /= xl; xz /= xl;
    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;
    const m = M4.id();
    m[0] = xx; m[4] = xy; m[8] = xz;
    m[1] = yx; m[5] = yy; m[9] = yz;
    m[2] = zx; m[6] = zy; m[10] = zz;
    m[12] = -(xx * e[0] + xy * e[1] + xz * e[2]);
    m[13] = -(yx * e[0] + yy * e[1] + yz * e[2]);
    m[14] = -(zx * e[0] + zy * e[1] + zz * e[2]);
    return m;
  },
  ch(...ms) {
    return ms.length ? ms.reduce((a, b) => M4.mul(a, b)) : M4.id();
  }
};

const tp = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]
];

let _seed = 12345;
const rnd = () => (_seed = (_seed * 16807) % 2147483647) / 2147483647;

// ---------- Procedural Geometry Builder ----------
// Vertex stride = 11 floats: px, py, pz, nx, ny, nz, cr, cg, cb, u, v
class Geo {
  constructor() {
    this.d = [];
  }

  tri(a, b, c, col, n, uv) {
    let n0, n1, n2;
    if (!n) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const x = uy * vz - uz * vy;
      const y = uz * vx - ux * vz;
      const z = ux * vy - uy * vx;
      const l = Math.hypot(x, y, z) || 1;
      n0 = n1 = n2 = [x / l, y / l, z / l];
    } else if (Array.isArray(n[0])) {
      n0 = n[0];
      n1 = n[1] || n[0];
      n2 = n[2] || n[0];
    } else {
      n0 = n1 = n2 = n;
    }
    const P = [a, b, c];
    const N = [n0, n1, n2];
    const cr = col[0], cg = col[1], cb = col[2];
    for (let i = 0; i < 3; i++) {
      const pi = P[i], ni = N[i], ti = uv ? uv[i] : null;
      this.d.push(
        pi[0], pi[1], pi[2],
        ni[0], ni[1], ni[2],
        cr, cg, cb,
        ti ? ti[0] : 0, ti ? ti[1] : 0
      );
    }
  }

  quad(a, b, c, d, col, uv) {
    if (uv) {
      this.tri(a, b, c, col, null, [uv[0], uv[1], uv[2]]);
      this.tri(a, c, d, col, null, [uv[0], uv[2], uv[3]]);
    } else {
      this.tri(a, b, c, col);
      this.tri(a, c, d, col);
    }
  }

  triDouble(a, b, c, col) {
    this.tri(a, b, c, col);
    this.tri(a, c, b, col);
  }

  quadDouble(a, b, c, d, col) {
    this.quad(a, b, c, d, col);
    this.quad(a, d, c, b, col);
  }

  box(m, sx, sy, sz, col) {
    const x = sx * 0.5, y = sy * 0.5, z = sz * 0.5;
    const P = [
      [-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z],
      [-x, -y,  z], [x, -y,  z], [x, y,  z], [-x, y,  z]
    ].map(p => tp(m, p));
    const faces = [
      [4, 5, 6, 7], [1, 0, 3, 2],
      [5, 1, 2, 6], [0, 4, 7, 3],
      [7, 6, 2, 3], [0, 1, 5, 4]
    ];
    for (let i = 0; i < 6; i++) {
      const f = faces[i];
      this.quad(P[f[0]], P[f[1]], P[f[2]], P[f[3]], col);
    }
  }

  cyl(m, r1, r2, h, seg, col, cap = true) {
    const TAU = Math.PI * 2;
    const topCenter = cap && r2 > 0.001 ? tp(m, [0, h, 0]) : null;
    const p = (r, a, y) => tp(m, [Math.cos(a) * r, y, Math.sin(a) * r]);
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * TAU;
      const b = ((i + 1) / seg) * TAU;
      const A = p(r1, a, 0), B = p(r1, b, 0);
      const C = p(r2, b, h), D = p(r2, a, h);
      if (r2 > 0.001) {
        this.quad(A, D, C, B, col);
        if (topCenter) this.tri(topCenter, C, D, col);
      } else {
        this.tri(A, D, B, col);
      }
    }
  }

  cone(m, r, h, seg, col) {
    this.cyl(m, r, 0, h, seg, col, false);
  }

  sph(m, r, seg, ring, col) {
    const TAU = Math.PI * 2;
    const p = (i, j) => {
      const t = (j / ring) * Math.PI;
      const a = (i / seg) * TAU;
      return tp(m, [
        Math.sin(t) * Math.cos(a) * r,
        Math.cos(t) * r,
        Math.sin(t) * Math.sin(a) * r
      ]);
    };
    for (let j = 0; j < ring; j++) {
      for (let i = 0; i < seg; i++) {
        const A = p(i, j), B = p(i + 1, j);
        const C = p(i + 1, j + 1), D = p(i, j + 1);
        if (j > 0) this.tri(A, B, D, col);
        if (j < ring - 1) this.tri(B, C, D, col);
      }
    }
  }

  roof(m, w, d, h, col) {
    const x = w * 0.5, z = d * 0.5;
    const P = [
      [-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z],
      [-x, h,  0], [x, h,  0]
    ].map(p => tp(m, p));
    this.quad(P[3], P[2], P[5], P[4], col);
    this.quad(P[1], P[0], P[4], P[5], col);
    this.tri(P[0], P[3], P[4], col);
    this.tri(P[2], P[1], P[5], col);
    this.quad(P[0], P[1], P[2], P[3], [col[0] * 0.5, col[1] * 0.5, col[2] * 0.5]);
  }
}

// ---------- WebGL2 Renderer & Particle Engine ----------
const ENG = (() => {
  const I = M4.id();
  const MAX_PARTICLES = 600;
  const DEFAULT_SUN = (() => {
    const x = 0.56, y = 0.64, z = 0.52;
    const l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l];
  })();
  const DEFAULT_FOG = [0.74, 0.85, 0.94];

  let gl = null;
  let canvas = null;
  let prog = null;
  let U = {};
  let biomeTex = null;
  let anisoExt = null;

  // Particle state
  let partMesh = null;
  let partIb = null;
  const partBuf = new Float32Array(MAX_PARTICLES * 8);
  const pool = [];
  let activeCount = 0;

  // ---------- Shaders ----------
  const VS = `#version 300 es
layout(location=0) in vec3 aP;
layout(location=1) in vec3 aN;
layout(location=2) in vec3 aC;
layout(location=3) in vec2 aU;
layout(location=4) in vec4 iP; // xyz = world offset, w = uniform scale
layout(location=5) in vec4 iT; // rgb = tint, w = rotY (radians)

uniform mat4 uVP, uM;
uniform float uT, uSw, uFade;
uniform vec3 uCam, uEl;

out vec3 vC, vN, vW;
out vec2 vU;
out float vCamFade;

void main() {
  vec3 p = aP * iP.w;
  float ang = iT.w;
  float c = cos(ang), s = sin(ang);
  mat2 rot = mat2(c, -s, s, c);
  p.xz = rot * p.xz;
  vec3 n = aN;
  n.xz = rot * n.xz;

  if (uSw > 0.001) {
    float h = max(aP.y - 0.05, 0.0) * iP.w;
    float amt = uSw * h * (0.022 + 0.0022 * h);
    float ph = uT * 1.35 + iP.x * 0.23 + iP.z * 0.19;
    float gust = 0.72 + 0.28 * sin(uT * 0.45 + iP.x * 0.045 - iP.z * 0.038);
    p.x += sin(ph) * amt * gust;
    p.z += cos(ph * 0.87 + iP.z * 0.17) * amt * 0.85 * gust;
  }

  float fade = 1.0;
  if (uFade > 0.5) {
    vec2 cp = iP.xz - uCam.xz;
    vec2 ce = uEl.xz - uCam.xz;
    float dCam = length(cp);
    float ce2 = max(dot(ce, ce), 0.001);
    float t = clamp(dot(cp, ce) / ce2, 0.0, 1.0);
    float dSeg = length(cp - ce * t);

    float fCam = smoothstep(3.0, 7.0, dCam);
    float rad = 1.55 + 1.25 * iP.w;
    float segMask = smoothstep(rad * 0.6, rad * 1.55, dSeg);
    float behindElk = smoothstep(0.88, 1.02, t);
    float fLine = mix(segMask, 1.0, behindElk);
    fade = min(fCam, fLine);
  }
  vCamFade = fade;

  vec4 w = uM * vec4(p + iP.xyz, 1.0);
  vW = w.xyz;
  vN = mat3(uM) * n;
  vC = aC * iT.rgb;
  vU = aU;
  gl_Position = uVP * w;
}
`;

  const FS = `#version 300 es
precision highp float;

in vec3 vC, vN, vW;
in vec2 vU;
in float vCamFade;

uniform sampler2D uTx;
uniform int uMd;
uniform float uA, uT, uSpotOn;
uniform vec3 uL, uFC, uCam, uSpotPos, uSpotDir;
uniform vec2 uF;

out vec4 o;

const float BAYER[16] = float[16](
   0.0,  8.0,  2.0, 10.0,
  12.0,  4.0, 14.0,  6.0,
   3.0, 11.0,  1.0,  9.0,
  15.0,  7.0, 13.0,  5.0
);

float bayer4x4(vec2 fc) {
  int x = int(fc.x) & 3;
  int y = int(fc.y) & 3;
  return (BAYER[y * 4 + x] + 0.5) / 16.0;
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  const mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = m * p * 2.03 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

vec3 evalSpotlight(vec3 wpos, vec3 nrm) {
  if (uSpotOn < 0.01) return vec3(0.0);
  vec3 toFrag = wpos - uSpotPos;
  float dist = length(toFrag);
  vec3 dir = toFrag / max(dist, 0.001);
  float cosAng = dot(dir, normalize(uSpotDir));
  float cone = smoothstep(0.91, 0.975, cosAng);
  float hot = smoothstep(0.965, 0.995, cosAng) * 0.65;
  float atten = 1.0 / (1.0 + 0.0005 * dist * dist);
  float ndl = max(dot(nrm, -dir), 0.18);
  return vec3(1.15, 1.22, 1.32) * (cone * 1.45 + hot) * atten * ndl * uSpotOn;
}

void main() {
  // Smooth Bayer-dithered camera occlusion fade
  if (vCamFade < 0.999) {
    if (vCamFade <= 0.001 || vCamFade < bayer4x4(gl_FragCoord.xy)) discard;
  }

  vec3 L = normalize(uL);
  vec3 toCam = uCam - vW;
  float camDist = length(toCam);
  vec3 V = toCam / max(camDist, 0.0001);

  vec3 col = vC;
  float al = uA;

  if (uMd == 5) {
    // Unlit / emissive (sirens, headlights, searchlight cone, glowing FX)
    o = vec4(vC, uA);
    return;
  }

  if (uMd == 3) {
    // Rich Nordic sky dome with sun disc, halo & drifting procedural clouds
    vec3 dir = -V;
    float elev = max(dir.y, 0.0);
    vec3 horCol = mix(uFC, vec3(0.86, 0.90, 0.92), 0.32);
    vec3 midCol = vec3(0.35, 0.59, 0.86);
    vec3 zenCol = vec3(0.15, 0.35, 0.67);
    col = mix(horCol, midCol, pow(elev, 0.52));
    col = mix(col, zenCol, pow(elev, 1.38));

    float sunDot = max(dot(dir, L), 0.0);
    // Warm horizon sun haze & aureole
    col += vec3(1.0, 0.82, 0.55) * pow(sunDot, 5.0) * 0.34;
    col += vec3(1.0, 0.93, 0.76) * pow(sunDot, 56.0) * 0.62;
    // Crisp glowing sun disc
    col += vec3(1.0, 0.98, 0.90) * smoothstep(0.9984, 0.9993, sunDot) * 1.5;

    // Layered procedural drifting clouds
    if (dir.y > 0.015) {
      vec2 cuv = dir.xz / (dir.y + 0.16);
      float c1 = fbm(cuv * 0.72 + vec2(uT * 0.0075, uT * 0.0038));
      float c2 = fbm(cuv * 1.85 - vec2(uT * 0.0115, -uT * 0.0055));
      float cloud = smoothstep(0.47, 0.78, c1 * 0.72 + c2 * 0.28);
      cloud *= smoothstep(0.015, 0.22, dir.y);
      vec3 cloudLight = mix(vec3(0.75, 0.82, 0.90), vec3(1.0, 0.97, 0.92), 0.52 + 0.48 * pow(sunDot, 2.0));
      cloudLight += vec3(1.0, 0.90, 0.72) * pow(sunDot, 10.0) * 0.28;
      col = mix(col, cloudLight, cloud * 0.84);
    }

    // Blend seamlessly below horizon
    col = mix(uFC, col, smoothstep(-0.04, 0.03, dir.y));
    o = vec4(col, 1.0);
    return;
  }

  if (uMd == 4) {
    // Soft radial contact shadow blob
    float d = length(vU - 0.5) * 2.0;
    float fogF = smoothstep(uF.x, uF.y, camDist);
    col = vec3(0.03, 0.05, 0.04);
    al = uA * (1.0 - smoothstep(0.25, 1.0, d)) * (1.0 - fogF);
    o = vec4(col, al);
    return;
  }

  vec3 n = normalize(vN + vec3(0.0, 1e-5, 0.0));
  if (!gl_FrontFacing && uMd == 0) n = -n;

  float ndl = max(dot(n, L), 0.0);
  vec3 sunCol = vec3(1.12, 1.02, 0.88);
  vec3 hemi = mix(vec3(0.32, 0.38, 0.34), vec3(0.75, 0.84, 0.96), n.y * 0.5 + 0.5);

  if (uMd == 1) {
    // High-Quality Procedural Biome-Splatted Terrain
    vec4 bm = texture(uTx, vU);
    vec2 p = vW.xz;
    float distFade = 1.0 - smoothstep(26.0, 115.0, camDist);

    float nMacro = fbm(p * 0.065);
    float nMed   = fbm(p * 0.31);
    float nFine  = vnoise(p * 4.6);
    float nMicro = vnoise(p * 13.8);

    // Organic breakup of biome weights
    vec3 bw = vec3(bm.r, bm.g, bm.b);
    float wSum = bw.r + bw.g + bw.b;
    vec3 w = wSum > 0.001 ? bw / wSum : vec3(0.72, 0.18, 0.10);
    float perturb = (nMed - 0.5) * 0.24;
    w = max(w + vec3(perturb, -perturb * 0.7, perturb * 0.5), vec3(0.0));
    w /= max(w.r + w.g + w.b, 0.001);

    // 1) Meadow / yard grass
    vec3 grassCol = mix(vec3(0.18, 0.37, 0.12), vec3(0.35, 0.52, 0.18), nMacro * 0.65 + nMed * 0.35);
    // Yard-lawn brightness/neatness from bm.a
    grassCol = mix(grassCol, vec3(0.28, 0.50, 0.17), smoothstep(0.55, 0.95, bm.a) * 0.42);
    grassCol += ((nFine - 0.5) * 0.075 + (nMicro - 0.5) * 0.048) * distFade;
    // Subtle wildflower & clover flecks in open meadows
    float flwH = hash21(floor(p * 3.6));
    float flwMask = smoothstep(0.968, 0.992, flwH) * distFade * smoothstep(0.35, 0.8, nMed) * (1.0 - smoothstep(0.65, 0.95, bm.a));
    vec3 flwCol = mix(vec3(0.95, 0.84, 0.24), vec3(0.96, 0.95, 0.90), fract(flwH * 37.3));
    grassCol = mix(grassCol, flwCol, flwMask * 0.78);

    // 2) Dark conifer forest floor / moss / pine needles
    vec3 mossCol = vec3(0.13, 0.25, 0.10);
    vec3 needleCol = vec3(0.25, 0.19, 0.11);
    vec3 duffCol = vec3(0.15, 0.18, 0.09);
    vec3 forestCol = mix(duffCol, mossCol, smoothstep(0.32, 0.72, nMed));
    forestCol = mix(forestCol, needleCol, smoothstep(0.45, 0.85, nMacro) * 0.6);
    forestCol += ((nFine - 0.5) * 0.06 + (nMicro - 0.5) * 0.065) * distFade;
    // Dappled canopy shadow variation
    float dapple = 0.78 + 0.26 * smoothstep(0.25, 0.75, fbm(p * 0.22 + vec2(4.2, 9.1)));
    forestCol *= dapple;

    // 3) Gravel / dirt / rocky clearing / lakeshore beach
    vec3 gravelCol = mix(vec3(0.43, 0.39, 0.34), vec3(0.59, 0.54, 0.45), nMed * 0.6 + nMacro * 0.4);
    gravelCol += ((nFine - 0.5) * 0.095 + (nMicro - 0.5) * 0.105) * distFade;
    // Wet darkened shoreline pebbles & sand near water level
    float wet = 1.0 - smoothstep(-0.15, 0.36, vW.y);
    gravelCol *= mix(vec3(1.0), vec3(0.55, 0.57, 0.58), wet);

    vec3 surf = grassCol * w.r + forestCol * w.g + gravelCol * w.b;

    // Shoreline pebble/sand transition below y = 0.35
    float shore = 1.0 - smoothstep(0.02, 0.38, vW.y);
    surf = mix(surf, gravelCol, shore * 0.85);

    // Steep Smaland grey granite bedrock on slopes (n.y < 0.88)
    float rockMask = smoothstep(0.88, 0.70, n.y);
    vec3 rockCol = mix(vec3(0.34, 0.35, 0.36), vec3(0.50, 0.49, 0.46), nMed);
    rockCol += ((nFine - 0.5) * 0.08 + (nMicro - 0.5) * 0.05) * distFade;
    surf = mix(surf, rockCol, rockMask * 0.86);

    // Subtle micro-relief shading
    float microShade = 1.0 + (nFine - 0.5) * 0.10 * distFade;
    vec3 light = hemi * 0.58 + sunCol * (ndl * 0.72) + evalSpotlight(vW, n);
    col = surf * vC * light * microShade;
  } else if (uMd == 2) {
    // Lake Bolmen Water: multi-layered animated waves, Fresnel sky reflection, sun sparkles & shore shimmer
    vec2 wp = vW.xz;
    float w1 = sin(wp.x * 0.85 + wp.y * 0.35 + uT * 1.65) * cos(wp.y * 0.95 - uT * 1.25);
    float w2 = sin(wp.x * 2.1 - wp.y * 1.7 + uT * 2.55) * 0.5;
    float w3 = (vnoise(wp * 1.35 + vec2(uT * 0.45, -uT * 0.32)) - 0.5) * 1.1;
    float wx = w1 * 0.055 + w2 * 0.04 + w3 * 0.045;
    float wz = cos(wp.x * 0.75 - wp.y * 1.05 + uT * 1.45) * 0.055 + w2 * 0.035 - w3 * 0.04;
    vec3 nn = normalize(vec3(wx, 1.0, wz));

    float ndv = clamp(dot(V, nn), 0.0, 1.0);
    float fr = pow(1.0 - ndv, 3.8);

    // Sky reflection color along reflected ray
    vec3 refl = reflect(-V, nn);
    float rElev = max(refl.y, 0.0);
    vec3 reflSky = mix(uFC, vec3(0.24, 0.48, 0.78), pow(rElev, 0.65));
    float reflSun = max(dot(refl, L), 0.0);
    reflSky += vec3(1.0, 0.88, 0.66) * pow(reflSun, 8.0) * 0.35;

    // Deep Nordic lake blue-green with subtle ripple depth tint
    float depthVar = fbm(wp * 0.04 + vec2(uT * 0.02, 0.0));
    vec3 lakeCol = mix(vec3(0.05, 0.14, 0.19), vec3(0.10, 0.22, 0.24), depthVar * 0.65 + (1.0 - ndv) * 0.25);

    // Crisp sun specular sparkles + warm sun-path sheen
    vec3 H = normalize(V + L);
    float spSharp = pow(max(dot(nn, H), 0.0), 210.0) * 1.35;
    float spBroad = pow(max(dot(nn, H), 0.0), 24.0) * 0.24;

    // Animated white foam crests / shallow lapping shimmer
    float rippleCrest = sin(wp.x * 1.6 + wp.y * 1.2 + uT * 2.2) * 0.5 + 0.5;
    float foamNoise = vnoise(wp * 0.9 + vec2(uT * 0.38, uT * 0.24));
    float foam = smoothstep(0.76, 0.95, rippleCrest * 0.55 + foamNoise * 0.55) * (1.0 - smoothstep(40.0, 180.0, camDist));

    col = mix(lakeCol, reflSky, clamp(fr * 0.88 + 0.10, 0.0, 1.0));
    col += vec3(1.0, 0.96, 0.86) * (spSharp + spBroad);
    col = mix(col, vec3(0.88, 0.93, 0.95), foam * 0.32);
    col += evalSpotlight(vW, nn) * 0.48;
    al = mix(0.76, 0.96, fr) * uA;
  } else {
    // Mode 0: Opaque geometry (elk, trees, buildings, foliage, cars, police, particles)
    float bounce = max(dot(n, normalize(vec3(-L.x, 0.25, -L.z))), 0.0) * 0.14;
    float rim = pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 3.0) * max(dot(V, -L) * 0.5 + 0.5, 0.0) * 0.22;
    vec3 light = hemi * 0.62
               + sunCol * (ndl * 0.72)
               + vec3(0.36, 0.42, 0.34) * bounce
               + vec3(1.0, 0.92, 0.76) * rim
               + evalSpotlight(vW, n);
    col = vC * light;
  }

  // Atmospheric distance fog with subtle warm sun-side horizon glow (modes 0, 1, 2)
  float fogF = smoothstep(uF.x, uF.y, camDist);
  float sunAmt = pow(max(dot(-V, L), 0.0), 5.0);
  vec3 fogCol = mix(uFC, mix(uFC, vec3(0.96, 0.88, 0.75), 0.42), sunAmt);
  col = mix(col, fogCol, fogF);

  o = vec4(col, al);
}
`;

  function compileShader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      throw new Error('Shader compile error: ' + log);
    }
    return s;
  }

  function norm3(v, fallback) {
    if (!v) return fallback;
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  }

  function mesh(geo) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geo.d), gl.STATIC_DRAW);
    const stride = 44; // 11 floats * 4 bytes
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 2, gl.FLOAT, false, stride, 36);
    gl.bindVertexArray(null);
    return { vao, n: geo.d.length / 11 };
  }

  function buildInstanced(geo, instances, chunkSize = 40) {
    const ms = mesh(geo);
    const chunks = new Map();
    for (let i = 0; i < instances.length; i++) {
      const inst = instances[i];
      const key = Math.floor(inst[0] / chunkSize) + ',' + Math.floor(inst[2] / chunkSize);
      let arr = chunks.get(key);
      if (!arr) {
        arr = [];
        chunks.set(key, arr);
      }
      arr.push(inst);
    }

    const total = instances.length;
    const data = new Float32Array(total * 8);
    const list = [];
    let off = 0;

    for (const arr of chunks.values()) {
      let cx = 0, cz = 0;
      for (let i = 0; i < arr.length; i++) {
        const t = arr[i];
        cx += t[0];
        cz += t[2];
        const base = (off + i) * 8;
        data[base]     = t[0];
        data[base + 1] = t[1];
        data[base + 2] = t[2];
        data[base + 3] = t[3];
        data[base + 4] = t[4];
        data[base + 5] = t[5];
        data[base + 6] = t[6];
        data[base + 7] = t[7] || 0;
      }
      list.push({ cx: cx / arr.length, cz: cz / arr.length, off, n: arr.length });
      off += arr.length;
    }

    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, ib);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);

    gl.bindVertexArray(ms.vao);
    gl.enableVertexAttribArray(4);
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(4, 1);
    gl.vertexAttribDivisor(5, 1);
    gl.bindVertexArray(null);

    return { ms, ib, list };
  }

  function initParticles() {
    const g = new Geo();
    g.box(I, 1, 1, 1, [1, 1, 1]);
    partMesh = mesh(g);

    partIb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, partIb);
    gl.bufferData(gl.ARRAY_BUFFER, partBuf.byteLength, gl.DYNAMIC_DRAW);

    gl.bindVertexArray(partMesh.vao);
    gl.enableVertexAttribArray(4);
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(4, 1);
    gl.vertexAttribDivisor(5, 1);
    gl.bindVertexArray(null);

    pool.length = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      pool.push({
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        r: 1, g: 1, b: 1,
        size: 0.2, age: 0, life: 1, grav: 12,
        rot: 0, vrot: 0
      });
    }
    activeCount = 0;
  }

  function init(cv) {
    canvas = cv;
    gl = cv.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
    if (!gl) return { gl: null, ok: false };

    try {
      const vs = compileShader(gl.VERTEX_SHADER, VS);
      const fs = compileShader(gl.FRAGMENT_SHADER, FS);
      prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error('Program link error: ' + gl.getProgramInfoLog(prog));
      }
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    } catch (err) {
      console.error(err);
      gl = null;
      return { gl: null, ok: false };
    }

    gl.useProgram(prog);
    U = {};
    const names = [
      'uVP', 'uM', 'uT', 'uSw', 'uFade', 'uTx',
      'uMd', 'uA', 'uL', 'uFC', 'uCam', 'uF', 'uEl',
      'uSpotPos', 'uSpotDir', 'uSpotOn'
    ];
    for (let i = 0; i < names.length; i++) {
      U[names[i]] = gl.getUniformLocation(prog, names[i]);
    }

    anisoExt =
      gl.getExtension('EXT_texture_filter_anisotropic') ||
      gl.getExtension('MOZ_EXT_texture_filter_anisotropic') ||
      gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');

    // Default 1x1 white texture on TEXTURE0
    biomeTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, biomeTex);
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0,
      gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255])
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(U.uTx, 0);

    initParticles();

    return { gl, ok: true };
  }

  function setBiomeTexture(img) {
    if (!gl || !biomeTex || !img) return;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, biomeTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (anisoExt) {
      const maxAniso = gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1;
      gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxAniso));
    }
    gl.uniform1i(U.uTx, 0);
  }

  function beginFrame(w, h, eye, tgt, T, opts = {}) {
    if (!gl) return;
    const cw = Math.max(1, w | 0);
    const ch = Math.max(1, h | 0);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    const fogColor = opts.fogColor || DEFAULT_FOG;
    const fogNear = opts.fogNear !== undefined ? opts.fogNear : 110;
    const fogFar = opts.fogFar !== undefined ? opts.fogFar : 310;
    const sunDir = norm3(opts.sunDir, DEFAULT_SUN);
    const elkPos = opts.elkPos || tgt;
    const spotPos = opts.spotPos || [0, 100, 0];
    const spotDir = norm3(opts.spotDir, [0, -1, 0]);
    const spotOn = typeof opts.spotOn === 'number' ? opts.spotOn : (opts.spotOn ? 1 : 0);
    const fov = opts.fov !== undefined ? opts.fov : 1.05;

    gl.viewport(0, 0, cw, ch);
    gl.depthMask(true);
    gl.clearColor(fogColor[0], fogColor[1], fogColor[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.disable(gl.BLEND);

    const vp = M4.mul(M4.persp(fov, cw / ch, 0.3, 1400), M4.look(eye, tgt, [0, 1, 0]));
    gl.uniformMatrix4fv(U.uVP, false, vp);
    gl.uniform3fv(U.uCam, eye);
    gl.uniform3fv(U.uFC, fogColor);
    gl.uniform2f(U.uF, fogNear, fogFar);
    gl.uniform1f(U.uT, T);
    gl.uniform3fv(U.uL, sunDir);
    gl.uniform3fv(U.uEl, elkPos);
    gl.uniform3fv(U.uSpotPos, spotPos);
    gl.uniform3fv(U.uSpotDir, spotDir);
    gl.uniform1f(U.uSpotOn, spotOn);
    gl.uniform1i(U.uTx, 0);
    gl.uniform1f(U.uSw, 0);
    gl.uniform1f(U.uFade, 0);
  }

  function draw(ms, M, md = 0, a = 1, tint = [1, 1, 1]) {
    if (!gl || !ms || !ms.n) return;
    gl.bindVertexArray(ms.vao);
    gl.vertexAttrib4f(4, 0, 0, 0, 1);
    gl.vertexAttrib4f(5, tint[0], tint[1], tint[2], 0);
    gl.uniformMatrix4fv(U.uM, false, M || I);
    gl.uniform1i(U.uMd, md);
    gl.uniform1f(U.uA, a);
    gl.uniform1f(U.uSw, 0);
    gl.uniform1f(U.uFade, 0);
    gl.drawArrays(gl.TRIANGLES, 0, ms.n);
  }

  function drawInstanced(instObj, eye, fwdX, fwdZ, maxDist = 260, sway = 0, fadeCam = false) {
    if (!gl || !instObj || !instObj.list || instObj.list.length === 0) return;
    const ms = instObj.ms;
    gl.bindVertexArray(ms.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, instObj.ib);
    gl.uniformMatrix4fv(U.uM, false, I);
    gl.uniform1i(U.uMd, 0);
    gl.uniform1f(U.uA, 1);
    gl.uniform1f(U.uSw, sway);
    gl.uniform1f(U.uFade, fadeCam ? 1 : 0);

    const list = instObj.list;
    const ex = eye[0], ez = eye[2];
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const dx = c.cx - ex;
      const dz = c.cz - ez;
      const d = Math.hypot(dx, dz);
      if (d > maxDist || (d > 65 && (dx * fwdX + dz * fwdZ) / d < 0.02)) continue;
      gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, c.off * 32);
      gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, c.off * 32 + 16);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, ms.n, c.n);
    }

    gl.bindVertexArray(null);
    gl.uniform1f(U.uSw, 0);
    gl.uniform1f(U.uFade, 0);
  }

  function setBlend(enabled, additive = false, depthWrite = true) {
    if (!gl) return;
    if (enabled) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    } else {
      gl.disable(gl.BLEND);
    }
    gl.depthMask(depthWrite);
  }

  function setCull(enabled) {
    if (!gl) return;
    if (enabled) gl.enable(gl.CULL_FACE);
    else gl.disable(gl.CULL_FACE);
  }

  function setFog(near, far) {
    if (!gl || !U.uF) return;
    gl.uniform2f(U.uF, near, far);
  }

  const particles = {
    spawn(x, y, z, vx, vy, vz, col, size = 0.2, life = 0.7, grav = 12) {
      if (!pool.length) return;
      let idx = activeCount;
      if (idx >= MAX_PARTICLES) {
        idx = Math.floor(Math.random() * MAX_PARTICLES);
      } else {
        activeCount++;
      }
      const p = pool[idx];
      p.x = x; p.y = y; p.z = z;
      p.vx = vx; p.vy = vy; p.vz = vz;
      p.r = col[0]; p.g = col[1]; p.b = col[2];
      p.size = size;
      p.age = 0;
      p.life = Math.max(0.05, life);
      p.grav = grav;
      p.rot = Math.random() * Math.PI * 2;
      p.vrot = (Math.random() - 0.5) * 9;
    },

    burst(x, y, z, count, col, speed = 4, size = 0.22, life = 0.65, grav = 12) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const elev = (Math.random() * 0.75 + 0.15) * Math.PI * 0.5;
        const sp = speed * (0.45 + Math.random() * 0.85);
        const h = Math.cos(elev) * sp;
        const vx = Math.cos(a) * h;
        const vy = Math.sin(elev) * sp;
        const vz = Math.sin(a) * h;
        const jitter = 0.85 + Math.random() * 0.3;
        const c = [
          Math.min(1, col[0] * jitter),
          Math.min(1, col[1] * jitter),
          Math.min(1, col[2] * jitter)
        ];
        particles.spawn(
          x + (Math.random() - 0.5) * 0.25,
          y + Math.random() * 0.2,
          z + (Math.random() - 0.5) * 0.25,
          vx, vy, vz, c,
          size * (0.75 + Math.random() * 0.55),
          life * (0.7 + Math.random() * 0.6),
          grav
        );
      }
    },

    update(dt) {
      const drag = Math.max(0, 1 - dt * 1.4);
      let i = 0;
      while (i < activeCount) {
        const p = pool[i];
        p.age += dt;
        if (p.age >= p.life) {
          activeCount--;
          const tmp = pool[i];
          pool[i] = pool[activeCount];
          pool[activeCount] = tmp;
          continue;
        }
        p.vy -= p.grav * dt;
        p.vx *= drag;
        p.vz *= drag;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.rot += p.vrot * dt;
        i++;
      }
    },

    draw() {
      if (!gl || !partMesh || activeCount === 0) return;
      for (let i = 0; i < activeCount; i++) {
        const p = pool[i];
        const t = p.age / p.life;
        const sc = p.size * (1 - t * t);
        const base = i * 8;
        partBuf[base]     = p.x;
        partBuf[base + 1] = p.y;
        partBuf[base + 2] = p.z;
        partBuf[base + 3] = sc;
        partBuf[base + 4] = p.r;
        partBuf[base + 5] = p.g;
        partBuf[base + 6] = p.b;
        partBuf[base + 7] = p.rot;
      }

      gl.bindVertexArray(partMesh.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, partIb);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, partBuf.subarray(0, activeCount * 8));
      gl.uniformMatrix4fv(U.uM, false, I);
      gl.uniform1i(U.uMd, 0);
      gl.uniform1f(U.uA, 1);
      gl.uniform1f(U.uSw, 0);
      gl.uniform1f(U.uFade, 0);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, partMesh.n, activeCount);
      gl.bindVertexArray(null);
    }
  };

  return {
    init,
    mesh,
    buildInstanced,
    setBiomeTexture,
    beginFrame,
    draw,
    drawInstanced,
    setBlend,
    setCull,
    setFog,
    particles
  };
})();
