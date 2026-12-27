// The village, described as distance functions and lit by tracing rays of light.
// render.swift draws it; build.sh turns the result into the pictures in public/img.
#include <metal_stdlib>
using namespace metal;

struct Settings {
  float4 cam;    // x, height, z, focal length in picture heights
  float4 view;   // horizon row (0 top, 1 bottom), exposure, how far the woods keep from the path, city shift
  float4 at[8];  // x, z, turn, scale: tree, cabin, chapel, snowman, reindeer, Santa, presents, train
  float4 lamp[6];// x, z, 1 if used
  float4 pose;   // stride, turn, action, child number
  int4 size;     // width, height, mode (0 village, 1 child, 2 sleigh), samples
  int4 tile;     // x, y, seed, 0
};
typedef constant Settings& S;

enum { SACK = 28, SNOW = 1, NEEDLE = 2, BARK = 3, COAL = 4, CARROT = 5, REDCLOTH = 6, BLACK = 7, FUR = 8, SKIN = 9, GOLD = 10, HIDE = 11, ANTLER = 12,
  LOG = 13, WINDOW = 14, STONE = 15, DOOR = 16, GIFTA = 17, GIFTB = 18, GIFTC = 19, IRON = 20, TRAINRED = 21, LANTERN = 22, REDNOSE = 23,
  COATA = 24, HATA = 25, TROUSER = 26, GREENPAINT = 27, BULB = 40, STAR = 60 };

/* ---------- Random numbers and noise ---------- */

static float rnd(thread uint& s) {
  s = s * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return float((w >> 22u) ^ w) * 2.3283064e-10f;
}
static float hash1(float p) { p = fract(p * .1031f); p *= p + 33.33f; return fract(p * (p + p)); }
static float hash2(float2 p) { float3 q = fract(p.xyx * .1031f); q += dot(q, q.yzx + 33.33f); return fract((q.x + q.y) * q.z); }
static float hash3(float3 p) { p = fract(p * .1031f); p += dot(p, p.zyx + 31.32f); return fract((p.x + p.y) * p.z); }
static float noise2(float2 p) {
  float2 i = floor(p), f = fract(p); f = f * f * (3 - 2 * f);
  return mix(mix(hash2(i), hash2(i + float2(1, 0)), f.x), mix(hash2(i + float2(0, 1)), hash2(i + 1), f.x), f.y);
}
static float noise3(float3 p) {
  float3 i = floor(p), f = fract(p); f = f * f * (3 - 2 * f);
  float2 e = float2(0, 1);
  return mix(mix(mix(hash3(i), hash3(i + e.yxx), f.x), mix(hash3(i + e.xyx), hash3(i + e.yyx), f.x), f.y),
             mix(mix(hash3(i + e.xxy), hash3(i + e.yxy), f.x), mix(hash3(i + e.xyy), hash3(i + e.yyy), f.x), f.y), f.z);
}
static float fbm2(float2 p, int n) { float a = .5f, v = 0; for (int i = 0; i < n; i++) { v += a * noise2(p); p = float2(p.x * 1.6f - p.y * 1.2f, p.x * 1.2f + p.y * 1.6f) + 7.3f; a *= .5f; } return v; }
static float ripple(float3 p) { return sin(p.x) * sin(p.y) * sin(p.z); }

/* ---------- Shapes ---------- */

static float2 turn(float2 p, float a) { float c = cos(a), s = sin(a); return float2(c * p.x - s * p.y, s * p.x + c * p.y); }
static float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.f) / k; return min(a, b) - h * h * k * .25f; }
static float smax(float a, float b, float k) { return -smin(-a, -b, k); }
static float ball(float3 p, float3 r) { float k = length(p / r); return k < 1 ? (k - 1) * min(r.x, min(r.y, r.z)) : k * (k - 1) / length(p / (r * r)); }
static float limb(float3 p, float3 a, float3 b, float r1, float r2) { float3 q = p - a, v = b - a; float h = saturate(dot(q, v) / dot(v, v)); return length(q - v * h) - mix(r1, r2, h); }
static float box(float3 p, float3 b, float r) { float3 q = abs(p) - b + r; return length(max(q, 0.f)) + min(max(q.x, max(q.y, q.z)), 0.f) - r; }
static float can(float3 p, float r, float h, float e) { float2 q = float2(length(p.xz) - r + e, abs(p.y) - h + e); return length(max(q, 0.f)) + min(max(q.x, q.y), 0.f) - e; }
static float ring(float3 p, float R, float r) { return length(float2(length(p.xz) - R, p.y)) - r; }
static void add(thread float2& s, float d, float m) { if (d < s.x) s = float2(d, m); }

/* ---------- Ground ---------- */

/** The path the children take: x for a given z. The page uses the same formula. */
static float path(float z) { float t = max(z - 6, 0.f); return .3f - 1.5f * sin(t * .07f) * smoothstep(0.f, 14.f, t) + .00045f * t * t; }
static float ground(float2 p) {
  float off = abs(p.x - path(p.y));
  float wide = p.y < 9 ? 3.2f : 1.3f;
  float open = smoothstep(wide, wide + 5, off);
  float h = open * (.75f * noise2(p * .16f + 3) + .16f * noise2(p * .6f)) + .035f * noise2(p * 1.7f);
  float track = 1 - smoothstep(.55f, 1.05f, off + .3f * noise2(p * 1.3f));
  h -= smoothstep(8.f, 11.f, p.y) * track * (.05f + .05f * noise2(p * 4.5f));
  if (p.y < 14) h -= (1 - open) * .035f * smoothstep(.42f, .7f, fbm2(float2(p.x * 2.1f + p.y * .9f, p.y * 1.3f - p.x * .7f) + 9, 3)); // footprints where they play
  return h;
}

/* ---------- Fir tree ---------- */

static float frond(float3 p, float a, float H, float R, float k, float tier) {
  float y = k * tier, up = y / H;
  if (up < .07f || up > .97f) return 1;
  float n = floor(mix(10.f, 5.f, up)), w = 6.2831853f / n;
  float b = a + k * 2.399f;
  float i = floor(b / w), da = b - (i + .5f) * w;
  float j = hash2(float2(i, k));
  float L = R * pow(1 - up, .82f) * (.68f + .46f * j);
  float r = length(p.xz), u = r * cos(da), v = abs(r * sin(da));
  float q = saturate(u / L);
  float dy = p.y - (y - .56f * u + .3f * u * q) - tier * 1.5f * (j - .5f);
  float comb = abs(fract((u * 1.1f - v * .8f) * 19 + 1.5f * sin(p.y * 13 + j * 40)) - .5f) * 2; // side twigs, swept forward
  float wide = L * .36f * pow(q, .6f) * (1.03f - q * q) * (.7f + .3f * comb) + .03f;
  float d = length(float3(max(v - wide, 0.f), max(dy > 0 ? dy - .03f : -dy - (.05f + .05f * comb) * (1.15f - q), 0.f), max(u - L, 0.f))) - .018f;
  return d;
}
static float2 fir(float3 p, float H, bool fine) {
  float R = H * .36f, r = length(p.xz), up = p.y / H;
  float hull = max((r - R * pow(saturate(1.06f - up), .85f)) * .85f - .05f, p.y - H - .05f);
  if (hull > .45f) return float2(hull, NEEDLE);
  float2 s = float2(limb(p, float3(0), float3(0, H * .95f, 0), H * .028f, .01f), BARK);
  float j0 = H;
  float a = atan2(p.z, p.x), tier = H * (fine ? .042f : .07f);
  float k = round((p.y + .4f * r) / tier);
  float d = min(frond(p, a, H, R, k, tier), min(frond(p, a, H, R, k + 1, tier), frond(p, a, H, R, k - 1, tier)));
  if (d < .1f) d += .034f * ripple(p * float3(19, 26, 21) + j0) + (fine ? .02f : .03f) * ripple(p * float3(57, 71, 63)) + .016f * ripple(p.zxy * float3(97, 83, 109));
  add(s, d * .55f, NEEDLE);
  return s;
}

/** Lights wound around the big tree. The page uses the same formula to make them twinkle. */
constant int BULBS = 96;
constant float TURNS = 8;
static float3 bulbAt(int j, float H) {
  float s = (j + .5f) / BULBS, y = H * mix(.1f, .92f, 1 - pow(1 - s, 1.35f));
  float r = H * .36f * pow(1 - y / H, .84f) * .93f + .03f, a = 6.2831853f * TURNS * s;
  return float3(cos(a) * r, y - .3f * r, sin(a) * r);
}
static float2 bulbs(float3 p, float H) {
  float best = 1; int id = 0;
  // The lights are in order of height, so only those near this height need checking.
  float r = length(p.xz), up = saturate(((p.y + .3f * r) / H - .1f) / .82f), s = 1 - pow(1 - up, 1 / 1.35f);
  int mid = int(s * BULBS);
  for (int j = max(mid - 9, 0); j <= min(mid + 9, BULBS - 1); j++) { float d = length(p - bulbAt(j, H)) - .034f; if (d < best) { best = d; id = j; } }
  return float2(best, BULB + id % 5);
}
static float2 bigTree(float3 p, float H) {
  float2 s = fir(p, H, true);
  if (s.x > .4f && s.y == NEEDLE) return s;
  float2 b = bulbs(p, H); add(s, b.x, b.y);
  float3 q = p - float3(0, H + .12f, 0);
  float a = atan2(q.x, q.y), k = 6.2831853f / 5; a = abs(a - k * round(a / k));
  float2 f = length(q.xy) * float2(sin(a), cos(a));
  add(s, max(dot(f, normalize(float2(.95f, .42f))) - .115f, abs(q.z) - .05f) * .8f, STAR);
  return s;
}

/* ---------- Figures ---------- */

static float2 snowman(float3 p) {
  float d = smin(smin(length(p - float3(0, .42f, 0)) - .5f, length(p - float3(0, 1.04f, 0)) - .36f, .09f), length(p - float3(0, 1.52f, 0)) - .245f, .06f);
  if (d > .7f) return float2(d - .35f, SNOW);
  float2 s = float2(d + .012f * ripple(p * 9) + .006f * ripple(p * 23), SNOW);
  add(s, min(length(float3(abs(p.x) - .085f, p.y - 1.59f, p.z + .222f)) - .026f, length(float3(p.x, p.y - .9f - .17f * clamp(round((p.y - .9f) / .17f), 0.f, 2.f), p.z + .36f - .015f * round((p.y - .9f) / .17f))) - .032f), COAL);
  float mouth = 1; for (int i = -2; i <= 2; i++) mouth = min(mouth, length(p - float3(i * .045f, 1.435f + .011f * i * i, -.226f)) - .015f);
  add(s, mouth, COAL);
  add(s, limb(p, float3(0, 1.525f, -.23f), float3(.03f, 1.5f, -.5f), .036f, .008f), CARROT);
  float3 q = float3(abs(p.x), p.yz);
  add(s, min(limb(q, float3(.3f, 1.12f, 0), float3(.86f, 1.42f, -.06f), .02f, .013f), min(limb(q, float3(.7f, 1.33f, -.04f), float3(.8f, 1.55f, -.02f), .011f, .007f), limb(q, float3(.72f, 1.34f, -.04f), float3(.95f, 1.36f, -.12f), .011f, .007f))), BARK);
  float knit = .005f * sin(p.y * 160) * sin(atan2(p.x, p.z) * 46);
  add(s, ring((p - float3(0, 1.3f, 0)) * float3(1, .8f, 1), .235f, .068f) + knit, REDCLOTH);
  add(s, box(p - float3(.17f, 1.08f, -.33f - .1f * (1.2f - p.y)), float3(.07f, .23f, .025f), .02f) + knit, REDCLOTH);
  float3 h = p - float3(0, 1.74f, 0); h.xy = turn(h.xy, .1f);
  add(s, min(can(h, .32f, .018f, .012f), can(h - float3(0, .19f, 0), .2f + .03f * h.y, .19f, .02f)), BLACK);
  add(s, can(h - float3(0, .055f, 0), .212f, .035f, .008f), REDCLOTH);
  add(s, max(can(h - float3(0, .385f, 0), .2f, .025f, .02f) , -1.f) + .01f * ripple(h * 30), SNOW);
  return s;
}

static float2 santaTop(float3 p, float lift) {
  // Coat, arms, head and hat, measured from the hips.
  float2 s = float2(smin(limb(p, float3(0, .12f, 0), float3(0, .52f, 0), .335f, .2f), ball(p - float3(0, .2f, -.08f), float3(.33f, .3f, .3f)), .12f) + .004f * ripple(p * 24), REDCLOTH);
  float3 q = p;
  float armR = smin(limb(q, float3(.24f, .53f, 0), float3(.47f, .44f, -.03f), .1f, .085f), limb(q, float3(.47f, .44f, -.03f), float3(.55f, .74f, -.12f), .085f, .07f), .05f);
  float armL = smin(limb(q, float3(-.24f, .53f, 0), float3(-.47f, .3f, -.02f), .1f, .085f), limb(q, float3(-.47f, .3f, -.02f), float3(-.3f, .14f, -.27f), .085f, .07f), .05f);
  s.x = smin(s.x, min(armR, armL), .06f);
  float fluff = .012f * ripple(p * 55) + .008f * ripple(p.yzx * 88);
  add(s, min(length((q - float3(.555f, .755f, -.125f)) * float3(1, 1.3f, 1)) - .092f, length((q - float3(-.285f, .13f, -.285f)) * float3(1.2f, 1, 1)) - .09f) + fluff, FUR);
  add(s, min(length(q - float3(.575f, .87f, -.145f)) - .068f, length(q - float3(-.23f, .12f, -.33f)) - .062f), BLACK);
  add(s, max(abs(length(p.xz * float2(1, .97f) - float2(0, -.045f)) - .345f) - .022f, abs(p.y - .15f) - .05f), BLACK);
  add(s, max(box(p - float3(0, .15f, -.405f), float3(.075f, .06f, .02f), .008f), -box(p - float3(0, .15f, -.42f), float3(.042f, .032f, .05f), .004f)), GOLD);
  add(s, max(abs(p.x) - .045f, abs(length(p - float3(0, .2f, -.05f)) - .335f) - .03f) + fluff + (p.z > 0 || p.y < .2f ? 1 : 0), FUR);
  float3 h = p - float3(0, .74f, -.02f);
  add(s, ball(h, float3(.128f, .15f, .135f)), SKIN);
  add(s, length(h - float3(0, -.005f, -.145f)) - .03f, SKIN);
  add(s, length(float3(abs(h.x) - .048f, h.y - .035f, h.z + .122f)) - .0135f, COAL);
  add(s, ball(float3(abs(h.x) - .05f, h.y - .072f, h.z + .125f), float3(.032f, .012f, .016f)), FUR);
  float strands = .01f * sin(h.x * 90 + 5 * sin(h.y * 22)) * sin(h.y * 30 + h.z * 40) + .006f * ripple(h * 70);
  float beard = smin(ball(h - float3(0, -.15f, -.075f), float3(.15f, .185f, .11f)), ball(h - float3(0, -.05f, -.03f), float3(.15f, .1f, .12f)), .07f);
  beard = smax(beard, -ball(h - float3(0, .045f, -.12f), float3(.1f, .075f, .09f)), .03f);
  add(s, beard + strands, FUR);
  add(s, limb(float3(abs(h.x), h.yz), float3(.012f, -.05f, -.15f), float3(.095f, -.075f, -.12f), .026f, .01f) + strands * .4f, FUR);
  add(s, ring((h - float3(0, .095f, 0)) * float3(1, .85f, 1), .122f, .042f) + fluff, FUR);
  add(s, smin(limb(h, float3(0, .1f, 0), float3(.03f, .27f, .02f), .125f, .06f), limb(h, float3(.03f, .27f, .02f), float3(.17f, .2f, .02f), .06f, .025f), .05f), REDCLOTH);
  add(s, length(h - float3(.19f, .17f, .02f)) - .05f + fluff, FUR);
  return s;
}
static float2 santa(float3 p) {
  float hull = limb(p, float3(0, .3f, 0), float3(0, 1.7f, 0), .62f, .5f);
  if (hull > .35f) return float2(hull, REDCLOTH);
  float2 s = santaTop(p - float3(0, .88f, 0), 0);
  float3 q = float3(abs(p.x), p.yz);
  add(s, limb(q, float3(.12f, .8f, 0), float3(.14f, .4f, 0), .15f, .115f), REDCLOTH);
  add(s, smin(limb(q, float3(.14f, .42f, 0), float3(.145f, .1f, .01f), .1f, .085f), ball(q - float3(.15f, .07f, -.07f), float3(.09f, .085f, .17f)), .06f), BLACK);
  float fluff = .012f * ripple(p * 55);
  add(s, ring(q - float3(.14f, .42f, 0), .1f, .04f) + fluff, FUR);
  add(s, ring((p - float3(0, .84f, -.02f)) * float3(1, .75f, 1), .325f, .052f) + fluff, FUR);
  // Sack of toys at his side
  float3 b = p - float3(-.72f, 0, .18f);
  add(s, smin(smin(ball(b - float3(0, .36f, 0), float3(.44f, .42f, .4f)), ball(b - float3(.06f, .62f, 0), float3(.27f, .3f, .25f)), .2f), limb(b, float3(.07f, .86f, 0), float3(.1f, 1.06f, 0), .06f, .16f), .08f) + .014f * sin(atan2(b.x, b.z) * 11 + 3 * b.y) * smoothstep(.15f, .8f, b.y), SACK);
  add(s, ring(b - float3(.075f, .92f, 0), .078f, .022f), GOLD);
  return s;
}

static float2 deer(float3 p, float run) {
  // Faces +x. run: 0 standing, 1 leaping.
  float hull = min(limb(p, float3(-.6f, 1, 0), float3(.6f, 1.1f, 0), .5f, .5f), min(limb(p, float3(.8f, 1.6f, 0), float3(.75f, 2.2f, 0), .5f, .45f), box(p - float3(run * .1f, .45f, 0), float3(.75f + run * .6f, .5f, .3f), .1f)));
  if (hull > .4f) return float2(hull, HIDE);
  float3 q = float3(p.xy, abs(p.z));
  float side = p.z > 0 ? 1 : -1;
  float d = smin(ball(p - float3(0, 1.05f, 0), float3(.66f, .27f, .235f)), ball(p - float3(.43f, 1.04f, 0), float3(.3f, .33f, .23f)), .16f);
  d = smin(d, ball(p - float3(-.45f, 1.1f, 0), float3(.3f, .28f, .235f)), .14f);
  float3 crown = float3(.93f, 1.72f, 0);
  d = smin(d, limb(p, float3(.5f, 1.12f, 0), float3(.86f, 1.6f, 0), .2f, .115f), .14f);
  d = smin(d, ball(p - float3(.62f, 1.12f, 0), float3(.17f, .27f, .13f)), .12f); // shaggy throat
  d = smin(d, limb(p, crown - float3(.03f, .03f, 0), float3(1.2f, 1.58f, 0), .108f, .06f), .06f);
  d = smin(d, limb(q, crown + float3(-.06f, .06f, .08f), crown + float3(-.12f, .12f, .25f), .045f, .014f), .03f);
  float sw = side * .06f;
  float3 fk = mix(float3(.46f + sw, .56f, .13f), float3(.86f, .86f, .12f), run), ff = mix(float3(.45f + sw * 1.5f, .08f, .13f), float3(1.16f + sw, .72f, .12f), run);
  float3 hk = mix(float3(-.62f + sw, .6f, .13f), float3(-.92f, .72f, .12f), run), hf = mix(float3(-.55f + sw * 1.5f, .08f, .13f), float3(-1.34f + sw, .5f, .12f), run);
  d = smin(d, min(limb(q, float3(.42f, .95f, .12f), fk, .125f, .05f), limb(q, float3(-.5f, 1, .12f), hk, .16f, .055f)), .09f);
  d = min(d, min(limb(q, fk, ff, .047f, .034f), limb(q, hk, hf, .05f, .034f)));
  d = smin(d, limb(p, float3(-.7f, 1.2f, 0), float3(-.82f, 1.08f, 0), .06f, .035f), .05f);
  if (d < .06f) d += .007f * ripple(p * float3(28, 60, 60)) + .004f * ripple(p.yzx * 95);
  float2 s = float2(d, HIDE);
  add(s, min(limb(q, ff, ff + float3(.02f, -.07f, 0), .042f, .05f), limb(q, hf, hf + float3(.02f, -.07f, 0), .042f, .05f)), COAL);
  add(s, length(float3(q.x - 1.04f, q.y - 1.72f, q.z - .082f)) - .02f, COAL);
  add(s, ball(p - float3(1.262f, 1.58f, 0), float3(.04f, .038f, .045f)), REDNOSE);
  float3 a = q - crown;
  float an = min(limb(a, float3(-.03f, .08f, .05f), float3(-.2f, .32f, .22f), .026f, .022f), limb(a, float3(-.2f, .32f, .22f), float3(-.14f, .72f, .36f), .022f, .016f));
  an = min(an, limb(a, float3(-.14f, .72f, .36f), float3(.1f, .9f, .32f), .016f, .008f));
  an = min(an, min(limb(a, float3(-.03f, .1f, .05f), float3(.2f, .24f, .09f), .02f, .008f), limb(a, float3(-.19f, .42f, .25f), float3(.05f, .56f, .3f), .017f, .007f)));
  an = min(an, min(limb(a, float3(-.17f, .55f, .3f), float3(-.36f, .72f, .36f), .015f, .006f), limb(a, float3(-.14f, .72f, .36f), float3(-.22f, .98f, .4f), .014f, .006f)));
  add(s, an, ANTLER);
  float3 c = p - float3(.6f, 1.26f, 0); c.xy = turn(c.xy, .72f);
  add(s, ring(c * float3(1, .7f, 1.12f), .19f, .026f), REDCLOTH);
  add(s, length(p - float3(.76f, 1.06f, 0)) - .042f, GOLD);
  return s;
}

/* ---------- Buildings, train, presents, lamps ---------- */

static float gable(float3 p, float span, float rise, float depth, float t) {
  // A pitched roof of thickness t. The ridge runs along z.
  float2 n = normalize(float2(rise, span));
  float d = abs(dot(float2(abs(p.x), p.y - rise), n)) - t;
  return max(max(d, abs(p.z) - depth), max(-p.y - .28f, abs(p.x) - span - .32f));
}
static float2 cabin(float3 p) {
  float hull = box(p - float3(0, 1.8f, 0), float3(2.4f, 2.2f, 2.2f), .2f);
  if (hull > .5f) return float2(hull, LOG);
  float y = p.y - .22f * round(p.y / .22f);
  float wall = max(max(abs(p.x) - 1.9f, abs(p.z) - 1.6f), p.y - 2.1f - max(0.f, 1.3f * (1 - abs(p.x) / 2.1f)));
  float2 s = float2(max(wall, -.03f) + .9f * (y * y) * 2.2f - .03f, LOG);
  add(s, gable(p - float3(0, 2.05f, 0), 2.1f, 1.35f, 1.95f, .05f) * .9f, DOOR);
  add(s, (gable(p - float3(0, 2.2f, 0), 2.12f, 1.35f, 2.f, .13f) - .07f) * .85f + .025f * ripple(p * 4), SNOW);
  float3 w = float3(p.x + 1.02f, p.y - 1.2f, p.z + 1.6f);
  add(s, box(w, float3(.42f, .42f, .06f), .02f), DOOR);
  add(s, max(box(w - float3(0, 0, -.045f), float3(.35f, .35f, .03f), .005f), -min(abs(w.x), abs(w.y)) + .025f), WINDOW);
  float3 u = float3(abs(p.x + 1.9f) , p.y - 1.2f, p.z - .1f);
  add(s, box(u, float3(.07f, .4f, .4f), .01f) + (min(abs(u.y), abs(u.z)) < .025f ? .03f : 0.f), WINDOW);
  add(s, box(p - float3(.75f, .92f, -1.62f), float3(.42f, .92f, .06f), .02f), DOOR);
  add(s, box(p - float3(.75f, 1.35f, -1.68f), float3(.17f, .2f, .02f), .01f), WINDOW);
  float3 k = p - float3(.75f, 1.12f, -1.72f); add(s, length(float2(length(k.xy - float2(0, .22f)) - .2f, k.z)) - .055f + .012f * ripple(p * 60), NEEDLE);
  float3 c = p - float3(1.15f, 3.2f, .4f);
  add(s, box(c, float3(.3f, .85f, .3f), .03f) + .012f * ripple(p * 14), STONE);
  add(s, box(c - float3(0, .9f, 0), float3(.36f, .08f, .36f), .07f), SNOW);
  return s;
}
static float2 chapel(float3 p) {
  float hull = min(box(p - float3(0, 3.2f, 0), float3(1, 3.4f, 1), .1f), box(p - float3(1.9f, 1.5f, .4f), float3(2.2f, 1.7f, 1.6f), .1f));
  if (hull > .5f) return float2(hull, STONE);
  float2 s = float2(box(p - float3(0, 1.9f, 0), float3(.72f, 1.95f, .72f), .02f), STONE);
  float3 q = p - float3(0, 3.85f, 0);
  add(s, max(max(abs(q.x), abs(q.z)) * .95f - .86f * (1 - q.y / 2.5f) * .95f, -q.y) * .9f, SNOW);
  add(s, min(box(q - float3(0, 2.8f, 0), float3(.03f, .3f, .03f), .005f), box(q - float3(0, 2.88f, 0), float3(.14f, .03f, .03f), .005f)), GOLD);
  float3 n = p - float3(2.1f, 0, .5f);
  add(s, box(n - float3(0, 1, 0), float3(1.8f, 1.05f, 1.05f), .02f), STONE);
  add(s, (gable(n.zyx - float3(0, 1.95f, 0), 1.1f, 1.05f, 1.9f, .1f) - .05f) * .85f, SNOW);
  add(s, max(abs(n.x) - 1.75f, dot(float2(abs(n.z), n.y - 2.9f), normalize(float2(1.05f, 1.1f)))), STONE);
  float3 w = float3(n.x - .95f * clamp(round(n.x / .95f), -1.f, 1.f), n.y - 1.05f, n.z + 1.05f);
  float arch = min(box(w, float3(.17f, .34f, .04f), .01f), max(length(w.xy - float2(0, .34f)) - .17f, abs(w.z) - .04f));
  add(s, arch, WINDOW);
  float3 t = p - float3(0, 3, -.72f);
  add(s, min(box(t, float3(.2f, .3f, .04f), .01f), max(length(t.xy - float2(0, .3f)) - .2f, abs(t.z) - .04f)), WINDOW);
  add(s, box(p - float3(0, .6f, -.72f), float3(.3f, .62f, .05f), .01f), DOOR);
  return s;
}
static float wheel(float3 p, float r) {
  float3 q = p.xzy; float a = atan2(p.x, p.y), k = 6.2831853f / 8; a -= k * round(a / k);
  float l = length(p.xy);
  return min(max(abs(l - r) - .035f, abs(q.y) - .05f), max(max(l - r, abs(l * sin(a)) - .018f), abs(q.y) - .025f));
}
static float2 train(float3 p) {
  // Faces +x.
  float hull = box(p - float3(-.6f, 1.05f, 0), float3(3.5f, 1.25f, .75f), .1f);
  if (hull > .5f) return float2(hull, IRON);
  float3 b = float3(p.y - 1.15f, p.x - 1.15f, p.z);
  float2 s = float2(can(b, .43f, 1.15f, .04f), GREENPAINT);
  float bx = p.x - .72f * clamp(round((p.x - 1.1f) / .72f), -1.f, 1.f) - 1.1f;
  add(s, can(float3(b.x, bx, b.z), .445f, .03f, .01f), GOLD);
  add(s, can(b - float3(0, 1.17f, 0), .38f, .05f, .02f), IRON);
  add(s, min(can(p - float3(1.95f, 1.85f, 0), .1f + .11f * smoothstep(1.7f, 2.15f, p.y), .33f, .02f), length(p - float3(1.1f, 1.6f, 0)) - .16f), IRON);
  add(s, box(p - float3(1, .62f, 0), float3(1.45f, .1f, .5f), .02f), TRAINRED);
  add(s, box(p - float3(-.45f, 1.25f, 0), float3(.55f, .7f, .56f), .03f), TRAINRED);
  add(s, box(p - float3(-.45f, 1.5f, -.55f), float3(.3f, .25f, .03f), .01f), WINDOW);
  add(s, box(p - float3(-.45f, 2.05f, 0), float3(.68f, .11f, .68f), .09f) + .01f * ripple(p * 7), SNOW);
  float3 v = p - float3(-2.45f, 0, 0);
  add(s, box(v - float3(0, 1.2f, 0), float3(1.25f, .62f, .55f), .03f), TRAINRED);
  add(s, box(v - float3(0, .95f, 0), float3(1.27f, .04f, .57f), .01f), GOLD);
  float3 w = float3(v.x - .56f * clamp(round(v.x / .56f), -1.f, 2.f - 1.f), v.y - 1.38f, v.z + .55f);
  add(s, box(w, float3(.2f, .24f, .03f), .01f), WINDOW);
  add(s, box(v - float3(0, 1.92f, 0), float3(1.36f, .12f, .66f), .1f) + .01f * ripple(p * 7), SNOW);
  add(s, box(p - float3(-1, .48f, 0), float3(3, .08f, .35f), .02f), IRON);
  float3 z = float3(p.xy, abs(p.z) - .5f);
  float d = wheel(z - float3(-.45f, .42f, 0), .4f);
  d = min(d, wheel(float3(z.x - .72f * clamp(round((z.x - 1.05f) / .72f), -1.f, 1.f) - 1.05f, z.y - .3f, z.z), .28f));
  d = min(d, wheel(float3(abs(v.x) - .75f, z.y - .28f, z.z), .26f));
  add(s, d, IRON);
  add(s, length(p - float3(2.4f, 1.5f, 0)) - .13f, LANTERN);
  add(s, box(float3(p.x + .5f, p.y - .02f, abs(p.z) - .5f), float3(6, .03f, .04f), .005f), IRON);
  return s;
}
static float2 parcel(float3 p, float3 b, float m) {
  float2 s = float2(box(p - float3(0, b.y, 0), b, .015f), m);
  float r = min(abs(p.x), abs(p.z)) - .045f;
  add(s, max(box(p - float3(0, b.y, 0), b + .008f, .02f), r), GOLD);
  float3 q = float3(abs(p.x), p.y - 2 * b.y - .07f, p.z);
  add(s, max(length(float2(length((q.xy - float2(.1f, 0)) * float2(.75f, 1.2f)) - .062f, 0)) - .012f, abs(q.z) - .035f) * .8f, GOLD);
  add(s, length(q - float3(0, -.02f, 0)) - .035f, GOLD);
  return s;
}
static float2 presents(float3 p) {
  float hull = length(p - float3(.05f, .3f, 0)) - 1;
  if (hull > .4f) return float2(hull, GIFTA);
  float2 s = parcel(p, float3(.36f, .29f, .32f), GIFTA);
  float3 q = p - float3(.66f, 0, -.14f); q.xz = turn(q.xz, .5f);
  float2 t = parcel(q, float3(.22f, .18f, .22f), GIFTB); add(s, t.x, t.y);
  q = p - float3(.02f, .585f, .02f); q.xz = turn(q.xz, .35f);
  t = parcel(q, float3(.22f, .13f, .2f), GIFTC); add(s, t.x, t.y);
  q = p - float3(-.62f, 0, -.1f); q.xz = turn(q.xz, -.3f);
  t = parcel(q, float3(.17f, .25f, .17f), GIFTC); add(s, t.x, t.y);
  return s;
}
static float2 lampPost(float3 p) {
  float r = length(p.xz);
  if (r > .7f) return float2(r - .4f, IRON);
  float2 s = float2(min(r - .035f - .05f * smoothstep(.5f, 0.f, p.y), can(p - float3(0, 2.3f, 0), .1f, .02f, .01f)), IRON);
  s.x = max(s.x, p.y - 2.32f);
  float3 q = p - float3(0, 2.52f, 0);
  float w = .1f + .1f * q.y;
  add(s, box(q, float3(w, .17f, w), .01f) * .9f, LANTERN);
  float2 e = abs(q.xz) - w; add(s, max(length(e) - .014f, abs(q.y) - .19f), IRON);
  add(s, max(max(abs(q.x), abs(q.z)) - .2f * (1 - (q.y - .19f) / .17f), .19f - q.y) * .7f, IRON);
  add(s, ball(q - float3(0, .3f, 0), float3(.15f, .08f, .15f)), SNOW);
  return s;
}

static float2 child(float3 p, float4 pose) {
  // Faces +x, about 1.15 tall. Running: pose.x is the stride. Throwing: pose.x is how far through the throw.
  float f = pose.x, bob = 0, lean = .2f; bool throwing = pose.z > .5f;
  if (throwing) lean = mix(-.18f, .32f, smoothstep(.3f, .75f, f)); else bob = .045f * abs(sin(f));
  float3 o = p - float3(0, bob, 0);
  float2 s = float2(1, TROUSER);
  for (int i = 0; i < 2; i++) {
    float g = i ? 1 : -1, a = f + (i ? M_PI_F : 0);
    float th = throwing ? (i ? .42f : -.38f) : .82f * sin(a), knee = throwing ? .12f : .22f + 1.15f * max(0.f, cos(a - .35f));
    float3 h = float3(0, .47f, g * .068f), k = h + .21f * float3(sin(th), -cos(th), 0), t = k + .2f * float3(sin(th - knee), -cos(th - knee), 0);
    add(s, smin(limb(o, h, k, .088f, .07f), limb(o, k, t, .07f, .058f), .03f), TROUSER);
    float2 toe = float2(cos(th - knee * .7f), sin(th - knee * .7f));
    add(s, limb(o, t + float3(0, .01f, 0), t + float3(toe.x * .08f, toe.y * .08f - .015f, 0), .062f, .046f), BLACK);
  }
  float3 q = o - float3(0, .45f, 0); q.xy = turn(q.xy, lean);
  float coat = smin(limb(q, float3(0, .04f, 0), float3(0, .31f, 0), .162f, .12f), ball(q - float3(0, .16f, 0), float3(.16f, .17f, .165f)), .05f);
  add(s, coat + .007f * cos(q.y * 78), COATA);
  for (int i = 0; i < 2; i++) {
    float g = i ? 1 : -1, a = f + (i ? 0 : M_PI_F);
    float up = 1.05f * sin(a), bend = 1.35f;
    if (throwing) { if (i) { up = mix(-2.7f, .9f, smoothstep(.25f, .7f, f)); bend = mix(1.5f, .15f, smoothstep(.3f, .65f, f)); } else { up = mix(1.2f, -.4f, smoothstep(.3f, .8f, f)); bend = .3f; } }
    float3 h = float3(0, .315f, g * .125f), e = h + .155f * float3(sin(up), -cos(up), g * .22f), w = e + .14f * float3(sin(up + bend), -cos(up + bend), -g * .05f);
    add(s, smin(limb(q, h, e, .062f, .053f), limb(q, e, w, .053f, .043f), .02f) + .004f * cos(length(q - h) * 95), COATA);
    add(s, length(q - w - normalize(w - e) * .03f) - .046f, HATA);
    if (throwing && i && f < .55f) add(s, length(q - w - normalize(w - e) * .09f) - .04f, SNOW);
  }
  float3 h = q - float3(.015f, .51f, 0);
  add(s, ball(h, float3(.108f, .118f, .104f)), SKIN);
  add(s, length(float3(h.x - .1f, h.y + .012f, abs(h.z) - .036f)) - .0105f, COAL);
  add(s, length(h - float3(.112f, -.028f, 0)) - .015f, SKIN);
  float hat = max(ball(h - float3(-.008f, .018f, 0), float3(.124f, .132f, .12f)), -(h.y - .028f + .25f * h.x * 0));
  add(s, max(hat, .0f - h.y + .035f) + .003f * sin(atan2(h.z, h.x) * 40), HATA);
  add(s, ring((h - float3(-.006f, .045f, 0)) * float3(1, .7f, 1), .112f, .021f) + .003f * sin(atan2(h.z, h.x) * 40), COATA);
  add(s, length(h - float3(-.012f, .162f, 0)) - .042f + .008f * ripple(h * 95), FUR);
  add(s, max(length((h - float3(-.06f, -.02f, 0)) * float3(1, .8f, 1)) - .112f, h.x + .02f), DOOR); // hair
  add(s, ring((q - float3(.004f, .392f, 0)) * float3(1, .8f, 1), .092f, .039f) + .003f * sin(q.y * 190), HATA);
  float wag = throwing ? .02f : .05f * sin(f * 2 + 1);
  add(s, limb(q, float3(-.1f, .39f, .05f), float3(-.3f, .33f + wag, .07f), .036f, .03f), HATA);
  return s;
}

static float2 sleigh(float3 p) {
  float2 s = float2(9, IRON);
  for (int i = 0; i < 3; i++) { float2 d = deer(p - float3(1.3f + i * 2.45f, .25f + .12f * i, 0), 1); add(s, d.x, d.y); }
  float3 q = p - float3(-2.1f, .4f, 0);
  float shell = box(q - float3(0, .55f, 0), float3(1.05f, .42f, .5f), .2f);
  shell = max(shell, -box(q - float3(.05f, .95f, 0), float3(.9f, .62f, .42f), .15f));
  shell = min(shell, max(abs(length(q.xy - float2(-.95f, .98f)) - .36f) - .035f, max(abs(q.z) - .48f, q.x + .82f)));
  shell = min(shell, max(abs(length(q.xy - float2(1.1f, .82f)) - .28f) - .035f, max(abs(q.z) - .48f, .98f - q.x)));
  add(s, shell, TRAINRED);
  float3 r = float3(q.xy, abs(q.z) - .42f);
  add(s, min(min(limb(r, float3(-1.2f, .02f, 0), float3(1.15f, .02f, 0), .03f, .03f), limb(r, float3(1.15f, .02f, 0), float3(1.5f, .3f, 0), .03f, .025f)), min(limb(r, float3(-.65f, .02f, 0), float3(-.6f, .25f, 0), .025f, .025f), limb(r, float3(.65f, .02f, 0), float3(.6f, .25f, 0), .025f, .025f))), GOLD);
  add(s, box(q - float3(0, .93f, 0), float3(1.02f, .03f, .52f), .02f), GOLD);
  float3 t = q - float3(.2f, .72f, 0); t.xz = float2(-t.z, -t.x);
  float2 a = santaTop(t, 0); add(s, a.x, a.y);
  add(s, ball(q - float3(-.55f, 1.15f, 0), float3(.42f, .48f, .38f)), SACK);
  add(s, min(limb(p, float3(-1, 1.5f, .1f), float3(.8f, 1.35f, .1f), .012f, .012f), limb(p, float3(.8f, 1.35f, .1f), float3(6, 1.75f, .1f), .012f, .012f)), DOOR);
  return s;
}

/* ---------- The whole scene ---------- */

static float3 place(float3 p, float4 at) { float3 q = p - float3(at.x, ground(at.xy), at.y); q.xz = turn(q.xz, at.z); return q / at.w; }

static float2 map(float3 p, S u) {
  if (u.size.z == 1) { float3 q = p; q.xz = turn(q.xz, u.pose.y); float2 s = child(q, u.pose); s.x *= .8f; return s; }
  if (u.size.z == 2) { float2 s = sleigh(p); s.x *= .85f; return s; }
  float2 s = float2(p.y > 1.3f ? p.y - .85f : (p.y - ground(p.xz)) * .8f, SNOW);
  constant float4* at = u.at;
  // Every figure is skipped cheaply until the ray is close to it.
  #define PLACE(i, R, f) { float g = length(p - float3(at[i].x, R * .55f * at[i].w, at[i].y)) - R * at[i].w; if (g > .6f) add(s, g, IRON); else { float3 q = place(p, at[i]); float2 o = f; add(s, o.x * at[i].w * .85f, o.y); } }
  { float g = length((p - float3(at[0].x, at[0].w * .5f, at[0].y)) * float3(1, .7f, 1)) - at[0].w * .42f; if (g > .6f) add(s, g, NEEDLE); else { float3 q = p - float3(at[0].x, ground(at[0].xy) - .1f, at[0].y); float2 o = bigTree(q, at[0].w); add(s, o.x, o.y); } }
  PLACE(1, 4.3f, cabin(q)) PLACE(2, 5.6f, chapel(q)) PLACE(3, 1.5f, snowman(q)) PLACE(4, 1.9f, deer(q, 0)) PLACE(5, 1.6f, santa(q)) PLACE(6, 1.2f, presents(q)) PLACE(7, 6.8f, train(q))
  for (int i = 0; i < 6; i++) if (u.lamp[i].z > 0) { float3 q = p - float3(u.lamp[i].x, ground(u.lamp[i].xy), u.lamp[i].y); float2 o = lampPost(q); if (p.y > 3.2f) o.x = max(o.x, p.y - 3.1f); add(s, o.x, o.y); }
  // Firs scattered on both sides of the valley, one to a square
  if (p.y < 6.5f && p.z > 4) {
    float2 c = floor(p.xz / 4.4f), f = p.xz - (c + .5f) * 4.4f;
    float2 mid = (c + .5f) * 4.4f;
    float away = abs(mid.x - path(mid.y)), h = hash2(c + 17);
    float clear = min(min(length(mid - at[1].xy) - 5.5f, length(mid - at[2].xy) - 6), min(length((mid - at[7].xy) * float2(.62f, 1)) - 4.4f, length(mid - at[0].xy) - 4.5f));
    float edge = max(2.2f - max(abs(f.x), abs(f.y)), .0f) + .12f;
    if (h > .3f && away > u.view.z + 3.5f * h && clear > 0 && mid.y > 11) {
      float H = 2.6f + 2.9f * hash2(c + 5);
      float2 j = float2(hash2(c + 1), hash2(c + 2)) * .8f - .4f;
      float3 q = float3(p.x - mid.x - j.x, p.y - ground(mid) + .1f, p.z - mid.y - j.y);
      float2 o = fir(q, H, false); add(s, min(o.x, edge), o.y);
    } else add(s, edge, SNOW);
  }
  return s;
}

/* ---------- Sky, mountains and city ---------- */

constant float3 MOON = float3(.4057f, .2381f, .8820f);
constant float3 GLOW = float3(1.f, .52f, .22f);

static float3 dome(float3 d) {
  float e = max(d.y, 0.f), west = exp(-6 * (d.x - .04f) * (d.x - .04f));
  float3 c = mix(float3(.085f, .15f, .19f), float3(.003f, .011f, .018f), 1 - exp(-e * 9));
  return c + GLOW * .34f * exp(-e * 11) * (.35f + .65f * west) + float3(.35f, .16f, .14f) * .14f * exp(-e * 6) * west;
}
static float3 sky(float3 d) {
  float3 c = dome(d);
  // Aurora: soft green curtains with fine vertical rays
  float az = d.x / d.z, el = d.y / d.z;
  for (int i = 0; i < 2; i++) {
    float foot = .26f + .1f * i + .09f * sin(az * 3.1f + i * 2.1f) + .05f * fbm2(float2(az * 4, i * 9.f), 3);
    float up = el - foot, rays = .5f + .8f * noise2(float2(az * 38 + 3 * sin(az * 9), i * 5.f + el * 1.5f)) * noise2(float2(az * 11, 3.f + i));
    float body = up > 0 ? exp(-up * 7.5f) : exp(up * 55);
    c += mix(float3(.06f, .42f, .24f), float3(.16f, .2f, .4f), saturate(up * 2.6f)) * body * rays * (.15f - .05f * i) * smoothstep(.95f, .1f, abs(az + .08f));
  }
  // Stars
  float2 g = float2(az, el) * 330, k = floor(g); float h = hash2(k);
  if (h > .974f) { float2 o = fract(g) - .5f - .6f * (float2(hash2(k + 3), hash2(k + 7)) - .5f); c += (h - .968f) * 44 * mix(float3(.7f, .85f, 1), float3(1, .85f, .7f), hash2(k + 9)) * exp(-dot(o, o) * 60) * saturate(el * 5 - .4f); }
  // Moon
  float m = acos(clamp(dot(d, MOON), -1.f, 1.f)), R = .036f;
  float3 x = normalize(cross(float3(0, 1, 0), MOON)), y = cross(MOON, x);
  float2 q = float2(dot(d, x), dot(d, y)) / R;
  float seas = fbm2(q * 1.7f + 4, 4), marks = fbm2(q * 6 + 2, 3);
  c = mix(c, float3(1.25f, 1.16f, .98f) * (1.2f - .95f * smoothstep(.38f, .66f, seas) * .6f - .25f * marks) * sqrt(saturate(1.12f - dot(q, q))), smoothstep(R * 1.02f, R * .97f, m));
  c += float3(.7f, .66f, .55f) * (.24f * exp(-m * 17) + .045f * exp(-m * 5));
  // Thin cloud
  float2 w = d.xz / (d.y + .1f); float cl = smoothstep(.48f, .85f, fbm2(w * float2(.55f, 1.3f) + 11, 5));
  return mix(c, dome(d) * 1.5f + float3(.55f, .52f, .45f) * .3f * exp(-m * 5), cl * .3f * smoothstep(.02f, .16f, d.y));
}
static float ridge(float x, float s) { return fbm2(float2(x * 3.1f + s, s * 1.7f), 5); }

static float crag(float2 p) { float a = .5f, v = 0; for (int i = 0; i < 6; i++) { v += a * (1 - abs(2 * noise2(p) - 1)); p = float2(p.x * 1.6f - p.y * 1.2f, p.x * 1.2f + p.y * 1.6f) + 3.1f; a *= .5f; } return v; }

static float3 city(float2 v, float3 c) {
  // Three rows of buildings, far to near. v is sideways and upwards slope.
  for (int row = 0; row < 3; row++) {
    float D = 1500.f - row * 330, wide = 25.f + row * 3;
    float x = v.x * D + row * 131, y = v.y * D + 20 - row * 2;
    float i = floor(x / wide), f = fract(x / wide), a = hash1(i * 1.37f + row * 71), b = hash1(i * 2.11f + 9 + row * 31);
    float mid = (i + .5f) * wide - row * 131, core = exp(-pow((mid - D * .035f) / (D * .13f), 2)), all = smoothstep(D * .74f, D * .3f, abs(mid - D * .02f));
    float H = (15 + 32 * a + core * (55 + 120 * b * b)) * all * (row == 2 ? .6f : 1.f);
    float pad = .06f + .13f * b, px = (f - pad) / (1 - 2 * pad);
    float top = H - (b > .55f ? 0.f : step(.3f, abs(px - .5f)) * H * .14f);          // some have a stepped roof
    if (a > .8f && core > .3f) top += 24 * a * smoothstep(.022f, .0f, abs(px - .5f)); // masts
    if (px < 0 || px > 1 || y > top || y < -14) continue;
    float haze = .52f - row * .14f;
    float3 wall = mix(float3(.026f, .036f, .046f), float3(.06f, .055f, .055f), b) * (.7f + .5f * px);
    float2 n = float2(floor(px * floor(4 + 5 * a)), floor(y / 3.3f)), l = float2(fract(px * floor(4 + 5 * a)), fract(y / 3.3f));
    float on = hash2(n + i * 13 + row * 7), pane = step(.18f, l.x) * step(l.x, .82f) * step(.22f, l.y) * step(l.y, .8f);
    if (on > .52f && y < top - 2.5f) wall += pane * mix(float3(1, .62f, .28f), float3(.85f, .9f, 1), step(.93f, on)) * (.45f + 1.3f * hash2(n * 3 + i));
    if (y > top - 1.6f) wall = float3(.2f, .25f, .3f);
    wall += GLOW * .16f * exp(-max(y, 0.f) / 16);
    if (a > .8f && core > .3f && y > top - 2.2f && abs(px - .5f) < .05f) wall = float3(3, .25f, .15f);
    c = mix(wall, float3(.2f, .135f, .1f), haze);
  }
  return c;
}
static float3 far(float3 o, float3 d, float shift) { // shift moves the city sideways
  float2 v = d.xy / d.z; v.x -= shift; v.y += (o.y - 1.9f) * .0006f;
  float3 c = d.y > -.001f ? sky(normalize(float3(d.x, max(d.y, .001f), d.z))) : float3(0);
  // Snowy mountains
  for (int i = 0; i < 2; i++) {
    float top = (i ? .035f : .075f) + (i ? .09f : .17f) * ridge(v.x * (i ? 1.5f : 1), i * 3.f + 2) * smoothstep(-.35f, .5f, abs(v.x - .05f));
    if (v.y < top) {
      float2 q = float2(v.x * 13 + v.y * 9, v.y * 22 - v.x * 5) + i * 5; float g = crag(q + float2(.05f, .03f)) - crag(q), rock = smoothstep(.02f, .16f, -g);
      float3 m = mix(float3(.15f, .2f, .26f), float3(.035f, .05f, .065f), rock * .85f) * (.6f + 3.6f * g);
      float mist = saturate(1 - v.y / top); c = mix(max(m, 0.f), dome(normalize(float3(d.x, .035f, d.z))) * .95f, (i ? .16f : .3f) + .5f * mist * mist * mist);
    }
  }
  c += GLOW * .3f * exp(-pow((v.x - .035f) / .2f, 2)) * exp(-max(v.y, 0.f) * 17); // the city lights the air above it
  c = city(v, c);
  // Dark woods at the city's edge, then the open snow
  float wood = -.0065f + .011f * ridge(v.x * 9, 8) + .004f * noise2(float2(v.x * 420, 1));
  if (v.y < wood) c = mix(float3(.012f, .024f, .026f), float3(.17f, .115f, .085f), .28f);
  float flat = -.0085f + .004f * noise2(float2(v.x * 7, 4));
  if (v.y < flat) {
    float z = min(-1.9f / v.y, 900.f), x = v.x * z;
    float3 snow = float3(.13f, .175f, .22f) * (.8f + .35f * fbm2(float2(x, z) * float2(.05f, .03f), 4)) + GLOW * .13f * exp(-pow((v.x - .035f) / .28f, 2)) * smoothstep(60.f, 420.f, z);
    c = mix(snow, float3(.17f, .125f, .1f), smoothstep(90.f, 900.f, z) * .55f);
  }
  return c;
}

/* ---------- Surfaces ---------- */

struct Look { float3 color, glow; float shine, rough; };

static Look look(float m, float3 p, thread float3& n, float t, S u) {
  Look s = { float3(.5f), float3(0), 0, 1 };
  float fine = saturate(1.6f - t * .035f);
  if (m >= STAR) { s.color = float3(1, .8f, .4f); s.glow = float3(9, 5.6f, 2.1f); return s; }
  if (m >= BULB) {
    float3 k[5] = { float3(1, .62f, .24f), float3(1, .1f, .06f), float3(1, .62f, .24f), float3(.15f, .85f, .3f), float3(1, .5f, .14f) };
    s.color = k[int(m) - BULB]; s.glow = s.color * 4.2f; return s;
  }
  int id = int(m + .5f), who = int(u.pose.w + .5f);
  float grain = noise3(p * 38);
  float snowOn = 0;
  switch (id) {
    case SNOW: s.color = float3(.86f, .9f, .95f); n = normalize(n + fine * .13f * (float3(noise3(p * 21), .5f, noise3(p * 21 + 40)) - .5f) + fine * .1f * (float3(grain, .5f, noise3(p * 38 + 9)) - .5f)); s.shine = .05f; s.rough = .6f; break;
    case NEEDLE: s.color = mix(float3(.012f, .045f, .026f), float3(.04f, .11f, .052f), grain); snowOn = smoothstep(.2f, .55f, n.y + .8f * (noise3(p * 2.7f) - .5f)); s.shine = .04f; s.rough = .5f; break;
    case BARK: s.color = mix(float3(.055f, .033f, .02f), float3(.15f, .095f, .06f), noise3(p * float3(30, 7, 30))); snowOn = smoothstep(.75f, .95f, n.y); break;
    case COAL: s.color = float3(.012f); s.shine = .3f; s.rough = .25f; break;
    case CARROT: s.color = float3(.85f, .25f, .035f) * (.75f + .35f * noise3(p * float3(60, 60, 12))); s.shine = .08f; s.rough = .4f; break;
    case REDCLOTH: s.color = float3(.52f, .022f, .026f) * (.72f + .5f * grain); s.shine = .02f; break;
    case BLACK: s.color = float3(.018f, .017f, .017f); s.shine = .22f; s.rough = .32f; break;
    case FUR: s.color = float3(.84f, .81f, .75f) * (.68f + .42f * noise3(p * 75)); break;
    case SKIN: s.color = float3(.74f, .39f, .27f); s.shine = .05f; s.rough = .45f; break;
    case GOLD: s.color = float3(.86f, .55f, .16f); s.shine = .65f; s.rough = .2f; break;
    case HIDE: { float h = p.y - ground(u.at[4].xy) ; if (u.size.z == 2) h = 1.2f; float pale = smoothstep(.55f, .8f, noise3(p * 3)) * .3f;
      s.color = mix(float3(.33f, .19f, .105f), float3(.6f, .46f, .33f), pale) * (.62f + .75f * noise3(p * float3(48, 30, 48))); if (h < .62f) s.color *= .62f; break; }
    case ANTLER: s.color = float3(.42f, .3f, .19f) * (.7f + .5f * noise3(p * 28)); s.shine = .08f; s.rough = .4f; break;
    case LOG: s.color = mix(float3(.13f, .062f, .028f), float3(.31f, .165f, .078f), noise3(p * float3(2.6f, 34, 2.6f))) * (.75f + .4f * grain); break;
    case WINDOW: { float dim = .75f + .5f * noise3(p * 2.3f); s.color = float3(.9f, .6f, .3f); s.glow = float3(3.4f, 1.72f, .58f) * dim; break; }
    case STONE: s.color = mix(float3(.17f, .155f, .14f), float3(.36f, .33f, .29f), noise3(floor(p * float3(3.6f, 6, 3.6f)) + .5f)) * (.7f + .5f * grain); snowOn = smoothstep(.75f, .95f, n.y); break;
    case DOOR: s.color = float3(.2f, .095f, .045f) * (.65f + .6f * noise3(p * float3(24, 3, 24))); snowOn = smoothstep(.8f, .95f, n.y) * step(1.5f, p.y); break;
    case GIFTA: s.color = float3(.5f, .018f, .03f); s.shine = .25f; s.rough = .25f; break;
    case GIFTB: s.color = float3(.022f, .2f, .1f); s.shine = .25f; s.rough = .25f; break;
    case GIFTC: s.color = float3(.72f, .68f, .58f); s.shine = .2f; s.rough = .3f; break;
    case IRON: s.color = float3(.022f, .025f, .027f); s.shine = .3f; s.rough = .35f; snowOn = smoothstep(.85f, .97f, n.y) * .8f; break;
    case TRAINRED: s.color = float3(.38f, .02f, .022f); s.shine = .3f; s.rough = .22f; break;
    case GREENPAINT: s.color = float3(.02f, .12f, .065f); s.shine = .32f; s.rough = .22f; snowOn = smoothstep(.82f, .97f, n.y); break;
    case LANTERN: s.color = float3(1, .7f, .35f); s.glow = float3(15, 8.6f, 3.4f); break;
    case SACK: s.color = float3(.4f, .27f, .15f) * (.7f + .35f * grain + .12f * sin(p.y * 170) * sin((p.x + p.z) * 170)); break;
    case REDNOSE: s.color = float3(.75f, .03f, .025f); s.glow = float3(.5f, .015f, .01f); s.shine = .4f; s.rough = .15f; break;
    case COATA: s.color = who == 0 ? float3(.6f, .028f, .03f) : who == 1 ? float3(.8f, .44f, .06f) : float3(.03f, .27f, .22f); s.shine = .07f; s.rough = .4f; break;
    case HATA: s.color = who == 0 ? float3(.72f, .66f, .54f) : who == 1 ? float3(.05f, .24f, .13f) : float3(.68f, .06f, .05f); break;
    case TROUSER: s.color = who == 0 ? float3(.05f, .07f, .13f) : who == 1 ? float3(.12f, .07f, .045f) : float3(.07f, .075f, .085f); break;
  }
  if (snowOn > 0) { s.color = mix(s.color, float3(.85f, .89f, .94f), snowOn); s.shine *= 1 - snowOn; }
  return s;
}

/* ---------- Light ---------- */

static float3 cone(float3 n, thread uint& r) {
  float a = 6.2831853f * rnd(r), z = 2 * rnd(r) - 1; float q = sqrt(max(0.f, 1 - z * z));
  return normalize(n + .999f * float3(q * cos(a), z, q * sin(a)));
}
static void lightAt(int i, S u, thread float3& p, thread float3& c, thread float& size) {
  constant float4* at = u.at; float H = at[0].w;
  if (i < 6) { p = float3(u.lamp[i].x, ground(u.lamp[i].xy) + 2.52f, u.lamp[i].y); c = float3(1, .56f, .23f) * 8.5f * u.lamp[i].z; size = .12f; }
  else if (i < 12) { // the lights on the big tree, gathered into six
    float a = (i - 6) * 1.0472f + .5f, y = i % 2 ? .22f : .5f, r = H * .36f * pow(1 - y, .8f) + .16f;
    p = float3(at[0].x + cos(a) * r, H * y, at[0].y + sin(a) * r); c = float3(1, .52f, .2f) * 2.9f; size = .5f;
  }
  else if (i == 12) { p = float3(at[0].x, H + .3f, at[0].y - .3f); c = float3(1, .7f, .32f) * 2.6f; size = .15f; }
  else if (i == 13) { float2 q = turn(float2(-1.02f, -2.f) * at[1].w, -at[1].z); p = float3(at[1].x + q.x, 1.35f, at[1].y + q.y); c = float3(1, .53f, .2f) * 5; size = .35f; }
  else { p = float3(-5.5f, 4.6f, -10); c = float3(1, .72f, .5f) * 21; size = 1.1f; } // a window behind the camera
}
static float3 air(float3 o, float3 d, float t, S u) {
  // Lamps glow in the frosty air between here and what is behind them
  float3 c = 0;
  if (u.size.z) return c;
  for (int i = 0; i < 13; i++) {
    if (i > 5 && i < 12) continue;
    float3 p, k; float z; lightAt(i, u, p, k, z); if (k.x <= 0) continue;
    float3 q = p - o; float b = dot(q, d), h = sqrt(max(dot(q, q) - b * b, .0025f)); if (t < b - .3f) continue;
    c += k * .0021f * (atan((t - b) / h) + atan(b / h)) / h * exp(-.8f * h);
  }
  return c;
}

/* ---------- Drawing, in small stages so that older graphics chips can compile it ---------- */

struct Path {
  float4 from;      // where the ray starts, distance to what it hit (-1 for nothing)
  float4 way;       // its direction, material hit
  float4 normal;    // surface direction, 1 while the path is alive
  float4 weight;    // how much light found from here on counts
  float4 toLight[3];// shadow rays: direction, distance (0 for none)
  float4 light[3];  // what each adds if nothing is in the way
  float4 sum;       // light gathered so far, coverage
  uint4 seed;
};
static uint2 cell(uint2 g, S u) { return uint2(int2(g) + u.tile.xy); }
constant uint SIDE = 128;

/** Starts one ray for each pixel of the tile. */
kernel void aim(device Path* paths [[buffer(0)]], S u [[buffer(1)]], uint2 g [[thread_position_in_grid]]) {
  device Path& w = paths[g.y * SIDE + g.x]; uint2 px = cell(g, u);
  uint r = (px.y * uint(u.size.x) + px.x) * 9277u + uint(u.tile.z) * 26699u + 1u; rnd(r); rnd(r);
  float H = float(u.size.y);
  float2 q = (float2(px) + .5f + 1.15f * (float2(rnd(r) + rnd(r), rnd(r) + rnd(r)) * .5f - .5f)) / H;
  float3 d = normalize(float3(q.x - .5f * u.size.x / H, u.view.x - q.y, u.cam.w)), o = u.cam.xyz;
  if (u.size.z == 0) { // a real lens: sharpest around the figures
    float a = 6.2831853f * rnd(r), k = .011f * sqrt(rnd(r)); float3 e = float3(cos(a) * k, sin(a) * k, 0);
    d = normalize(d * (14 / d.z) - e); o += e;
  }
  w.from = float4(o, -1); w.way = float4(d, 0); w.normal = float4(0, 1, 0, 1); w.weight = 1; w.sum = 0; w.seed = uint4(r);
}

/** Follows each ray to the first surface, then measures which way that surface faces. */
kernel void hit(device Path* paths [[buffer(0)]], S u [[buffer(1)]], uint2 g [[thread_position_in_grid]]) {
  device Path& w = paths[g.y * SIDE + g.x]; if (w.normal.w == 0) return;
  bool first = u.tile.w == 0; float3 o = w.from.xyz, d = w.way.xyz, n = 0, p = o;
  float reach = first ? (u.size.z ? 40 : 84) : 14, eps = first ? .0009f : .004f, t = .01f, e = 0; int steps = first ? 230 : 46, side = -1;
  float2 k = float2(1, -1); float3 way = 0;
  w.from.w = -1;
  for (int i = 0; i < steps + 4; i++) {
    float2 h = map(side < 0 ? o + d * t : p + way * e, u);
    if (side < 0) {
      if (h.x < eps * (1 + t * .35f)) { side = 0; p = o + d * t; e = first ? max(.0012f, t * .0007f) : .004f; way = k.xyy; w.from.w = t; w.way.w = h.y; continue; }
      t += h.x; if (t > reach || i >= steps) break;
    } else {
      n += way * h.x; if (++side > 3) break;
      way = side == 1 ? k.yyx : side == 2 ? k.yxy : k.xxx;
    }
  }
  if (w.from.w >= 0) w.normal.xyz = normalize(n + 1e-9f);
}

/** Works out the surface's colour, picks lights to check, and sends the ray on for one bounce. */
kernel void shade(device Path* paths [[buffer(0)]], S u [[buffer(1)]], uint2 g [[thread_position_in_grid]]) {
  device Path& w = paths[g.y * SIDE + g.x];
  for (int i = 0; i < 3; i++) w.toLight[i] = 0;
  if (w.normal.w == 0) return;
  bool first = u.tile.w == 0, alone = u.size.z != 0; uint r = w.seed.x; float t = w.from.w; float3 o = w.from.xyz, d = w.way.xyz;
  if (t < 0) {
    w.normal.w = 0;
    if (!first) w.sum.xyz += w.weight.xyz * (dome(normalize(float3(d.x, max(d.y, .01f), d.z))) * 1.7f + (d.y < 0 ? float3(.05f, .065f, .085f) : float3(0)));
    else if (!alone) w.sum = float4(min(far(o, d, u.view.w) + air(o, d, 200, u), 14.f), 1);
    return;
  }
  float3 p = o + d * t, n = w.normal.xyz, v = -d; Look s = look(w.way.w, p, n, first ? t : 30, u);
  float3 weight = w.weight.xyz;
  if (first) {
    w.sum.w = 1;
    if (alone) w.sum.xyz += s.color * float3(.05f, .06f, .075f) * (1 - .5f * n.y);
    else {
      float a = (1 - exp(-t * t * .00012f)) * .72f; weight = 1 - a;
      w.sum.xyz += a * (float3(.115f, .125f, .14f) + GLOW * .06f * exp(-pow(d.x / d.z - .035f, 2) * 14)) + air(o, d, t, u);
    }
    if (n.y > .55f && t < 26) { float k = hash3(floor(p * 150)); if (k > .9965f) s.color *= 1 + (k - .9965f) * 700; } // glints
    if (s.shine > .15f) { float3 m = reflect(d, n); w.sum.xyz += weight * dome(normalize(float3(m.x, abs(m.y), m.z))) * s.shine * (.25f + .75f * pow(1 - saturate(dot(v, n)), 4)); }
    w.sum.xyz += weight * s.glow;
  } else w.sum.xyz += weight * min(s.glow, 1.6f);

  float gloss = 2 / (s.rough * s.rough * s.rough);
  float3 l = normalize(MOON + .022f * cone(float3(0, 1, 0), r)); float c = dot(n, l);
  if (c > 0) { w.toLight[0] = float4(l, 26); w.light[0].xyz = weight * float3(.38f, .49f, .65f) * c * (s.color + s.shine * pow(saturate(dot(n, normalize(l + v))), gloss) * 2.2f); }
  if (alone) { // figures drawn on their own: lamplight from the front left and the right
    l = normalize(float3(-.55f, .5f, -.75f)); c = dot(n, l);
    if (c > 0) { w.toLight[1] = float4(l, 3); w.light[1].xyz = weight * float3(1, .72f, .5f) * .62f * c * s.color; }
    l = normalize(float3(.85f, .32f, -.25f)); c = dot(n, l);
    if (c > 0) { w.toLight[2] = float4(l, 3); w.light[2].xyz = weight * float3(1, .56f, .24f) * .72f * c * (s.color + s.shine * pow(saturate(dot(n, normalize(l + v))), gloss)); }
  } else { // pick one lamp, more often a strong and near one
    float total = 0, pickW = 0; float3 pickP = 0, pickC = 0;
    for (int i = 0; i < 15; i++) {
      float3 q, k; float size; lightAt(i, u, q, k, size); if (k.x <= 0) continue;
      float3 to = q - p; float d2 = dot(to, to) + .05f, chance = k.x * max(dot(n, to) / sqrt(d2) + .15f, .02f) / d2; total += chance;
      if (rnd(r) * total < chance) { pickW = chance; pickP = q + size * cone(float3(0, -1, 0), r) * rnd(r); pickC = k; }
    }
    if (pickW > 0) {
      l = pickP - p; float far = length(l); l /= far; c = dot(n, l);
      if (c > 0) { w.toLight[1] = float4(l, far - .22f); w.light[1].xyz = min(weight * pickC / (far * far + .05f) * total / pickW * c * (s.color + s.shine * pow(saturate(dot(n, normalize(l + v))), gloss) * 1.6f), 9.f); }
    }
  }
  if (first) { w.weight.xyz = weight * s.color; w.way.xyz = cone(n, r); } else w.normal.w = 0;
  w.from.xyz = p + n * .015f; w.seed.x = r;
}

/** Adds each light that nothing stands in front of. */
kernel void reach(device Path* paths [[buffer(0)]], S u [[buffer(1)]], uint2 g [[thread_position_in_grid]]) {
  device Path& w = paths[g.y * SIDE + g.x]; float3 o = w.from.xyz;
  int i = 0, step = 0; float t = .02f;
  for (int n = 0; n < 150 && i < 3; n++) {
    float4 to = w.toLight[i];
    if (to.w <= 0) { i++; continue; }
    if (t >= to.w || step >= 48) { w.sum.xyz += w.light[i].xyz; i++; t = .02f; step = 0; continue; }
    float2 h = map(o + to.xyz * t, u); step++;
    if (h.x < .003f) { if (h.y >= BULB || h.y == LANTERN || h.y == WINDOW) w.sum.xyz += w.light[i].xyz; i++; t = .02f; step = 0; continue; }
    t += max(h.x, .012f);
  }
}

/** Adds the finished rays to the picture. */
kernel void keep(device Path* paths [[buffer(0)]], S u [[buffer(1)]], device float4* out [[buffer(2)]], uint2 g [[thread_position_in_grid]]) {
  uint2 px = cell(g, u); if (int(px.x) >= u.size.x || int(px.y) >= u.size.y) return;
  device Path& w = paths[g.y * SIDE + g.x]; out[px.y * uint(u.size.x) + px.x] += float4(min(w.sum.xyz, 14.f), w.sum.w);
}
