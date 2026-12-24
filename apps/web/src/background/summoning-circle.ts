export const VERTEX_SHADER = /* glsl */ `#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

// `q` is in screen heights from the top left.
export const FRAGMENT_SHADER = /* glsl */ `#version 300 es
precision highp float;

uniform vec2 uSize;
uniform float uTime;
uniform float uReveal;
uniform bool uDay;
out vec4 outColor;

const float CELL = 3.0;
const vec3 NIGHT = vec3(10.0, 16.0, 34.0) / 255.0;

vec2 pixel;
vec2 cell;
float threshold;

vec3 rgb(int r, int g, int b) {
  return vec3(r, g, b) / 255.0;
}

float hash(vec2 p) {
  vec3 v = fract(vec3(p.xyx) * 0.1031);
  v += dot(v, v.yzx + 33.33);
  return fract((v.x + v.y) * v.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x),
    f.y
  );
}

// 8x8 ordered dithering.
float bayer(vec2 at) {
  ivec2 p = ivec2(at) & 7;
  int x = p.x ^ p.y;
  int y = p.y;
  int rank = ((x & 1) << 5) | ((y & 1) << 4) | ((x & 2) << 2) | ((y & 2) << 1)
    | ((x & 4) >> 1) | ((y & 4) >> 2);
  return (float(rank) + 0.5) / 64.0;
}

vec3 tones(float light, vec3 a, vec3 b, vec3 c, vec3 d) {
  float level = clamp(light, 0.0, 1.0) * 3.0;
  float tone = floor(level) + step(threshold, fract(level));
  return tone < 0.5 ? a : tone < 1.5 ? b : tone < 2.5 ? c : d;
}

const vec3 PAPER = vec3(240.0, 239.0, 251.0) / 255.0;
const vec3 OCHRE = vec3(214.0, 146.0, 34.0) / 255.0;
const vec3 PERIWINKLE = vec3(122.0, 136.0, 226.0) / 255.0;
const vec3 BRASS = vec3(243.0, 185.0, 77.0) / 255.0;
const vec3 VIOLET = vec3(150.0, 100.0, 214.0) / 255.0;

vec3 shade(float light, vec3 color) {
  return tones(light, mix(NIGHT, color, 0.05), mix(NIGHT, color, 0.2), mix(NIGHT, color, 0.4), mix(NIGHT, color, 0.68));
}

// By day, light is colour on paper.
vec3 wash(float light, vec3 color) {
  return uDay ? tones(light, PAPER, mix(PAPER, color, 0.16), mix(PAPER, color, 0.36), mix(PAPER, color, 0.72)) : shade(light, color);
}

vec3 over(vec3 under, vec3 drawn) {
  return uDay ? min(under, drawn) : max(under, drawn);
}

// Seen from the middle of something that moves whole pixels and takes its dither along.
vec2 from(vec2 center) {
  vec2 at = floor((pixel - floor(center * uSize.y)) / CELL);
  threshold = bayer(at);
  return (at + 0.5) * CELL / uSize.y;
}

// Mudae's crystal between y -1 and 1: how lit it is, or less than 0 beside it.
float crystal(vec2 p) {
  float wide = p.y < -0.35 ? mix(0.05, 0.56, (p.y + 1.0) / 0.65)
    : p.y < 0.3 ? mix(0.56, 0.5, (p.y + 0.35) / 0.65)
    : mix(0.5, 0.03, (p.y - 0.3) / 0.7);
  if (abs(p.y) > 1.0 || abs(p.x) > wide) {
    return -1.0;
  }
  float side = p.x < -0.14 + 0.12 * p.y ? 0.0 : p.x < 0.2 - 0.14 * p.y ? 1.0 : 2.0;
  if (p.y < -0.3 + 0.4 * p.x) {
    return side < 0.5 ? 0.95 : side < 1.5 ? 0.72 : 0.45;
  }
  if (p.y > 0.32 - 0.35 * abs(p.x)) {
    return side < 0.5 ? 0.5 : side < 1.5 ? 0.66 : 0.2;
  }
  return side < 0.5 ? 0.74 : side < 1.5 ? 0.36 : 0.26;
}

// A made-up letter, in 4 by 5 squares.
bool letter(vec2 id, vec2 uv) {
  vec2 square = floor(uv * vec2(4.0, 5.0));
  return uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0 && hash(id * 17.0 + square + 3.0) > 0.45;
}

float circleLines(vec2 p) {
  float r = length(p);
  float d = min(abs(r - 1.0), abs(r - 0.95));
  d = min(d, min(abs(r - 0.78), abs(r - 0.36)));
  for (int i = 0; i < 2; i++) {
    vec2 s = i == 0 ? p : -p;
    float triangle = max(s.y, max(dot(s, vec2(0.866, -0.5)), dot(s, vec2(-0.866, -0.5)))) - 0.39;
    d = min(d, abs(triangle));
  }
  for (int i = 0; i < 6; i++) {
    float angle = float(i) * 1.0472 + 0.5236;
    d = min(d, abs(length(p - 0.78 * vec2(cos(angle), sin(angle))) - 0.075));
  }
  return d;
}

vec3 paint(vec2 q) {
  float aspect = uSize.x / uSize.y;
  vec2 center = vec2(aspect * 0.58, 0.8);
  float size = min(0.72, aspect * 0.62);
  vec2 flat_ = vec2(1.0, 0.36) * size;
  vec2 p = (q - center) / flat_;
  float r = length(p);
  float angle = atan(p.y, p.x);

  float light = 0.62 * exp(-r * r * 1.1) + 0.12 * smoothstep(0.2, 1.0, q.y);
  float height = center.y + sqrt(max(0.0, 1.0 - p.x * p.x)) * flat_.y - q.y;
  if (abs(p.x) < 1.0 && height > 0.0) {
    float ray = noise(vec2(q.x * 34.0, 1.0)) * noise(vec2(q.x * 9.0, 7.0 + uTime * 0.05));
    light += 1.1 * ray * exp(-height * 2.6) * smoothstep(1.0, 0.8, abs(p.x));
  }
  vec3 color = wash(light * 0.72, VIOLET);
  vec3 gold = uDay ? OCHRE : BRASS;

  float e = 0.004;
  float d = circleLines(p);
  vec2 slope = vec2(circleLines(p + vec2(e, 0.0)) - d, circleLines(p + vec2(0.0, e)) - d) / e / flat_;
  float away = d / max(length(slope), 0.4);
  float round_ = pow(0.5 + 0.5 * cos(angle - uTime * 0.5), 3.0);
  float glow = exp(-max(away - 0.0016, 0.0) * 110.0) * (0.55 + 0.45 * round_);
  float runes = 46.0;
  float turnAt = (angle / 6.2832 + 0.5) * runes;
  vec2 rune = vec2((fract(turnAt) - 0.2) / 0.6, (0.925 - r) / 0.11);
  if (letter(vec2(floor(turnAt), 1.0), rune)) {
    glow = max(glow, 0.5 + 0.4 * round_);
  }
  if (glow > 0.12 && r < 1.1) {
    color = over(color, wash(glow, r < 0.36 ? gold : PERIWINKLE));
  }

  vec2 lane = vec2(floor(q.x / 0.045), 0.0);
  float rise = fract(hash(lane) + uTime * (0.02 + 0.03 * hash(lane + 5.0)));
  vec2 mote = vec2((lane.x + 0.2 + 0.6 * hash(lane + 9.0)) * 0.045, center.y + 0.15 - rise * 0.8);
  if (abs((mote.x - center.x) / size) < 0.95 && all(lessThan(abs(q - mote), vec2(0.0024 + 0.002 * hash(lane + 2.0))))) {
    color = over(color, wash(1.4 * (1.0 - rise), hash(lane + 4.0) > 0.7 ? gold : PERIWINKLE));
  }

  vec2 gem = from(center - vec2(0.0, 0.31 + 0.008 * sin(uTime * 0.9))) / 0.17;
  float facet = crystal(gem);
  if (facet >= 0.0) {
    color = uDay
      ? tones(facet, rgb(126, 136, 214), rgb(154, 164, 232), rgb(188, 196, 246), rgb(226, 230, 255))
      : shade(facet, PERIWINKLE);
  }
  return color;
}

void main() {
  pixel = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y);
  cell = floor(pixel / CELL);
  threshold = bayer(cell);
  vec2 q = (cell + 0.5) * CELL / uSize.y;
  vec2 middle = vec2(uSize.x / uSize.y, 1.0) * 0.5;
  float order = length(q - middle) / length(middle);
  if (uReveal < 1.0 && uReveal * 1.7 - order < 0.7 * threshold) {
    discard;
  }
  outColor = vec4(paint(q), 1.0);
}`;
