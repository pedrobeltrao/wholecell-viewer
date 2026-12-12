(function(){const e=document.createElement("link").relList;if(e&&e.supports&&e.supports("modulepreload"))return;for(const n of document.querySelectorAll('link[rel="modulepreload"]'))i(n);new MutationObserver(n=>{for(const r of n)if(r.type==="childList")for(const o of r.addedNodes)o.tagName==="LINK"&&o.rel==="modulepreload"&&i(o)}).observe(document,{childList:!0,subtree:!0});function t(n){const r={};return n.integrity&&(r.integrity=n.integrity),n.referrerPolicy&&(r.referrerPolicy=n.referrerPolicy),n.crossOrigin==="use-credentials"?r.credentials="include":n.crossOrigin==="anonymous"?r.credentials="omit":r.credentials="same-origin",r}function i(n){if(n.ep)return;n.ep=!0;const r=t(n);fetch(n.href,r)}})();const X=256,te=4096,Re=`
const PAGE: u32 = ${X}u;
const SPAGE: u32 = ${te}u;
const INV_SQRT2: f32 = 0.70710678;
// draw-list items (list01 .y): bead / sphere-tree offset in the low OFF_BITS bits, (count - 1) above (count <= 64 beads
// per L0 cluster, <= 16 spheres per L1 item: 6 bits). Jurkat: 26-bit offsets (67 M) instead of the yeast 22 bits (4.2 M).
const OFF_BITS: u32 = 26u;
const OFF_MASK: u32 = 0x3FFFFFFu;
struct U {
  proj: mat4x4f,
  view: mat4x4f,          // rotation only (camera-relative)
  invViewProj: mat4x4f,   // camera-relative clip -> world-relative
  eye: vec4f,             // world eye, w = px per nm at unit view depth
  plane: vec4f,           // world n.xyz, d
  planeV: vec4f,          // view-space n.xyz, sEye = dot(n,eye)-d
  cut: vec4f,             // x enabled, y slab thickness, z fog range, w time
  lod: vec4f,             // x L0 bead px, y L1 instance px, z min px for free spheres/lipids, w protein bead radius
  vp: vec4f,              // width, height, 1/w, 1/h
  frustum: array<vec4f, 6>,  // camera-relative planes, inside: dot(n,p)+w >= 0
  modes: vec4u,           // x colorMode, y exterior cull (skip instances with flag bit 5, or 4 while motion is on; tiles.ts markHidden),
                          // z hidden free-sphere kinds,
                          // w highlight (0 off, 1 module, 2 one type)
  sel: vec4u,             // x selected id, y selected type+1, z shaded(1), w organelle mode
  misc: vec4f,            // x QSTEP, y nucleic bead radius, z outline strength, w dpr
  cell: vec4f,            // x unused, y outer membrane code (membranes view), z unused, w near
  caps: vec4u,            // x capL0 (offset of L1 items in list01), y motion amount x 1000, z motion cap nm x 1000,
                          // w membranes-only view (whole-cell surfaces, palette 66 + membrane, no cut)
};
@group(0) @binding(0) var<uniform> u: U;
// palette (data.ts): 0..63 fixed, 64 + membrane (organelle mode), 128 + membrane (membranes view), 192 + label (fill),
// 256 + region (instance region colour; w = flags: 1 visible, 2 membrane-embedded)
@group(0) @binding(5) var<storage, read> palette: array<vec4f>;
const PAL_SURF: u32 = 60u; const PAL_FACE: u32 = 61u; const PAL_BG: u32 = 62u;
const PAL_MEM: u32 = 64u; const PAL_MEMONLY: u32 = 128u; const PAL_LABEL: u32 = 192u; const PAL_REGION: u32 = 256u;
fn regionFlags(r: u32) -> u32 { return u32(palette[PAL_REGION + r].w + 0.5); }

fn sPlaneW(p: vec3f) -> f32 { return dot(u.plane.xyz, p + u.eye.xyz) - u.plane.w; }   // p camera-relative

fn hash32(x0: u32) -> u32 {
  var x = x0; x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u; return x;
}
fn unpackColor(c: u32) -> vec3f {
  return vec3f(f32(c & 255u), f32((c >> 8u) & 255u), f32((c >> 16u) & 255u)) / 255.0;
}
fn qrot(q: vec4f, v: vec3f) -> vec3f {   // q = (x,y,z,w)
  let t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}
fn sphereInFrustum(c: vec3f, r: f32) -> bool {
  for (var k = 0; k < 6; k++) { if (dot(u.frustum[k].xyz, c) + u.frustum[k].w < -r) { return false; } }
  return true;
}
fn i16f(x: u32) -> f32 { return f32(bitcast<i32>(x << 16u) >> 16u) / 32767.0 * INV_SQRT2; }
`,bi=`
struct TypeInfo {
  beadOff: u32, beadCount: u32, clusterOff: u32, clusterCount: u32,
  stOff: u32, stCount: u32, br: f32, req: f32,
  color0: u32, color1: u32, flags: u32, plddt: f32,
  modeOff: u32, coefOff: u32, nConf: u32,             // pool-ensemble motion modes (nConf 0: none)
  modColor: u32,                                       // packed colour of the STRING interaction module (0: none)
};
struct Inst { t: u32, region: u32, flags: u32, p: vec3f, q: vec4f, seed: u32 };
@group(0) @binding(1) var<storage, read> inst: array<vec4u>;
@group(0) @binding(2) var<storage, read> pageOrg: array<vec4f>;       // xyz origin (camera-relative is computed), w = bitcast count
@group(0) @binding(3) var<storage, read> types: array<TypeInfo>;
@group(0) @binding(4) var<storage, read> typeFlags: array<u32>;       // bit0 highlight, bit1 hidden, bit2 own class, bit3 no motion, bit4 hidden by 'only this molecule'

fn decodeInst(i: u32) -> Inst {
  let w = inst[i];
  let org = pageOrg[i / PAGE].xyz;
  var o: Inst;
  o.t = w.x & 0xFFFFu;                     // app word (worker.ts): species 16 | region 8 | flags 6 | qidx 2
  let qi = w.x >> 30u;
  o.region = (w.x >> 16u) & 255u;
  o.flags = (w.x >> 24u) & 63u;
  o.p = org + vec3f(f32(w.y & 0xFFFFu), f32(w.y >> 16u), f32(w.z & 0xFFFFu)) * u.misc.x - u.eye.xyz;
  let a = i16f(w.z >> 16u); let b = i16f(w.w & 0xFFFFu); let c = i16f(w.w >> 16u);
  let big = sqrt(max(0.0, 1.0 - a * a - b * b - c * c));
  // stored order (w,x,y,z) with component qi replaced by 'big'
  var q4: vec4f;
  if (qi == 0u) { q4 = vec4f(big, a, b, c); }
  else if (qi == 1u) { q4 = vec4f(a, big, b, c); }
  else if (qi == 2u) { q4 = vec4f(a, b, big, c); }
  else { q4 = vec4f(a, b, c, big); }
  o.q = vec4f(q4.y, q4.z, q4.w, q4.x);    // -> (x,y,z,w)
  o.seed = hash32(w.y ^ hash32(w.z ^ hash32(w.w)));   // stable per instance (tile-relative pose bits)
  return o;
}

// ---- illustrative motion (u.caps.y = amount x 1000; time u.cut.w in s). Not physics: smooth pseudo-random
// rigid-body wobble per instance plus flexing of low-confidence regions, slowed to about 1 Hz.
fn rnd(s: u32, k: u32) -> f32 { return f32(hash32(s ^ (k * 0x9E3779B9u)) & 0xFFFFu) / 65535.0; }
fn wob(s: u32, k: u32, t: f32) -> f32 {          // smooth signal in [-1, 1]
  return 0.6 * sin(t * (0.5 + rnd(s, k)) + 6.2832 * rnd(s, k + 101u))
       + 0.4 * sin(t * (1.1 + 1.3 * rnd(s, k + 211u)) + 6.2832 * rnd(s, k + 307u));
}
fn qmulq(a: vec4f, b: vec4f) -> vec4f {
  return vec4f(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz));
}
fn animInst(I: Inst, br: f32) -> Inst {
  if (u.caps.y == 0u || (typeFlags[I.t] & 8u) != 0u) { return I; }
  var o = I;
  let a = f32(u.caps.y) / 1000.0; let t = u.cut.w; let s = I.seed;
  let sz = max(br, 2.0);
  var dp = a * 0.35 * sqrt(2.0 / sz) * vec3f(wob(s, 1u, t), wob(s, 2u, t), wob(s, 3u, t));   // nm; larger = slower
  var ax = normalize(vec3f(wob(s, 4u, 0.3 * t), wob(s, 5u, 0.3 * t), wob(s, 6u, 0.3 * t)) + vec3f(1e-3));
  if ((regionFlags(I.region) & 2u) != 0u) {     // membrane-embedded region (regions.json kind membrane): stay in the bilayer
    let nrm = qrot(I.q, vec3f(0.0, 0.0, 1.0));
    dp -= nrm * dot(dp, nrm); ax = nrm;
  }
  let h = 0.5 * a * 0.35 / sz * wob(s, 7u, 0.8 * t);  // half-angle: the rim moves about 0.35 nm
  o.p = I.p + dp;
  o.q = qmulq(vec4f(ax * sin(h), cos(h)), I.q);
  return o;
}
// per-bead flexing in the molecule frame, spatially coherent (~5 nm wavelength); amplitude from pLDDT
fn flexBead(b: vec3f, plddt: f32, s: u32) -> vec3f {
  if (u.caps.y == 0u) { return b; }
  var amp = 0.04;
  if (plddt < 254.5) { amp = mix(0.45, 0.04, clamp((plddt - 50.0) / 40.0, 0.0, 1.0)); }
  let t = u.cut.w * 0.9; let k = 1.25;
  let d = vec3f(sin(dot(b, vec3f(k, 0.4, -0.3)) + t * (0.8 + rnd(s, 11u)) + 6.2832 * rnd(s, 12u)),
                sin(dot(b, vec3f(-0.3, k, 0.5)) + t * (0.7 + rnd(s, 13u)) + 6.2832 * rnd(s, 14u)),
                sin(dot(b, vec3f(0.5, -0.2, k)) + t * (0.9 + rnd(s, 15u)) + 6.2832 * rnd(s, 16u)));
  return b + (f32(u.caps.y) / 1000.0) * amp * d;
}
`,Qi=Re+bi+`
struct Counters { l0: atomic<u32>, l1: atomic<u32>, l2: atomic<u32>, lip: atomic<u32>, fre: atomic<u32>, ninst: atomic<u32>, p0: u32, p1: u32 };
struct CullParams { numPages: u32, strideX: u32, capL0: u32, capL1: u32, capL2: u32, capLip: u32, capFree: u32, numSPages: u32 };
struct Cluster { c: vec4f, info: vec4u };   // centre xyz, radius; bead offset, count
@group(1) @binding(0) var<storage, read_write> counters: Counters;
@group(1) @binding(1) var<storage, read_write> list01: array<vec2u>;   // [0,capL0) L0 items, [capL0, capL0+capL1) L1 items
@group(1) @binding(2) var<storage, read_write> listL2: array<u32>;
@group(1) @binding(3) var<uniform> cp: CullParams;
@group(1) @binding(4) var<storage, read> clusters: array<Cluster>;

fn visibleClass(t: TypeInfo, region: u32, tf: u32) -> bool {
  if ((tf & 18u) != 0u) { return false; }
  // bit2: molecule classes with their own Show switch (ribosomes, cytoskeleton, ...) ignore the compartment filter
  if ((tf & 4u) == 0u && (regionFlags(region) & 1u) == 0u) { return false; }
  return true;
}

@compute @workgroup_size(64)
fn cullInstances(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x + gid.y * cp.strideX;
  let page = i / PAGE;
  if (page >= cp.numPages) { return; }
  let cnt = bitcast<u32>(pageOrg[page].w);
  if ((i % PAGE) >= cnt) { return; }
  let I = decodeInst(i);
  let T = types[I.t];
  if (!visibleClass(T, I.region, typeFlags[I.t])) { return; }
  // exterior view without a cut, eye outside the cell: an instance wholly below the cell surface is hidden by the
  // surface drawn in fsFill (flag bits set at upload, tiles.ts markHidden; opt-in cells only). With illustrative motion
  // only those more than 3 nm below it (bit 4), as the motion moves them by up to ~2 nm
  if (u.modes.y == 1u && (I.flags & select(32u, 16u, u.caps.y > 0u)) != 0u) { return; }
  let br = T.br;
  if (u.cut.x > 0.5) {
    let s = sPlaneW(I.p);
    if (s < -br || s - br > u.cut.y) { return; }
  }
  if (!sphereInFrustum(I.p, br)) { return; }
  atomicAdd(&counters.ninst, 1u);
  let dist = max(length(I.p), 0.01);
  let pxPerNm = u.eye.w / dist;
  let beadPx = 2.0 * u.lod.w * pxPerNm;
  if (beadPx >= u.lod.x && T.beadCount > 0u) {
    for (var c = 0u; c < T.clusterCount; c++) {
      let CL = clusters[T.clusterOff + c];
      let cs = CL.c;
      let cc = I.p + qrot(I.q, cs.xyz);
      let r = cs.w;
      if (u.cut.x > 0.5) {
        let s = sPlaneW(cc);
        if (s < -r || s - r > u.cut.y) { continue; }
      }
      if (!sphereInFrustum(cc, r)) { continue; }
      let ci = CL.info;
      let k = atomicAdd(&counters.l0, 1u);
      if (k < cp.capL0) { list01[k] = vec2u(i, ci.x | ((ci.y - 1u) << OFF_BITS)); }
    }
  } else if (br * pxPerNm >= u.lod.y && T.stCount > 0u) {
    let n = T.stCount;
    var o = 0u;
    loop {
      if (o >= n) { break; }
      let m = min(16u, n - o);
      let k = atomicAdd(&counters.l1, 1u);
      if (k < cp.capL1) { list01[cp.capL0 + k] = vec2u(i, (T.stOff + o) | ((m - 1u) << OFF_BITS)); }
      o += 16u;
    }
  } else {
    let k = atomicAdd(&counters.l2, 1u);
    if (k < cp.capL2) { listL2[k] = i; }
  }
}
`,Zi=Re+`
struct Counters { l0: atomic<u32>, l1: atomic<u32>, l2: atomic<u32>, lip: atomic<u32>, fre: atomic<u32>, ninst: atomic<u32>, p0: u32, p1: u32 };
struct SParams { numPages: u32, strideX: u32, cap: u32, isLipid: u32 };
@group(1) @binding(0) var<storage, read_write> counters: Counters;
@group(1) @binding(1) var<storage, read> spool: array<vec4f>;
@group(1) @binding(2) var<storage, read> spages: array<vec4u>;      // x count, y tile slot, z visible flag
@group(1) @binding(3) var<storage, read_write> slist: array<u32>;
@group(1) @binding(4) var<uniform> sp: SParams;

fn freeRadius(kind: u32, w: u32) -> f32 {
  if (kind == 7u) { return f32((w >> 9u) & 1023u) * 0.1; }   // whole-cell overview stand-in: radius in the record
  if (kind == 0u) { return 0.6; }   // mRNA nucleotide
  if (kind == 1u) { return 1.0; }   // linker DNA (2 bp per bead)
  if (kind == 5u) { return 0.45; }  // disordered protein residue (FG repeats)
  return 0.6;                        // mannan, pre-rRNA
}

@compute @workgroup_size(64)
fn cullSpheres(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x + gid.y * sp.strideX;
  let page = i / SPAGE;
  if (page >= sp.numPages) { return; }
  let pg = spages[page];
  if (pg.z == 0u || (i % SPAGE) >= pg.x) { return; }
  let rec = spool[i];
  let p = rec.xyz - u.eye.xyz;
  var r = 2.6;
  if (sp.isLipid == 0u) {
    let kind = bitcast<u32>(rec.w) & 15u;
    if (kind == 15u) { return; }                 // stand-in hidden: its tile's molecules are loaded (tiles.ts Overview)
    if (((u.modes.z >> kind) & 1u) != 0u) { return; }
    r = freeRadius(kind, bitcast<u32>(rec.w));
  }
  if (u.cut.x > 0.5) {
    let s = sPlaneW(p);
    if (s < -r || s - r > u.cut.y) { return; }
  }
  if (!sphereInFrustum(p, r)) { return; }
  let px = r * u.eye.w / max(length(p), 0.01);
  if (px < u.lod.z) { return; }
  if (sp.isLipid == 1u) {
    let k = atomicAdd(&counters.lip, 1u);
    if (k < sp.cap) { slist[k] = i; }
  } else {
    let k = atomicAdd(&counters.fre, 1u);
    if (k < sp.cap) { slist[k] = i; }
  }
}
`,Ji=`
struct Counters { l0: u32, l1: u32, l2: u32, lip: u32, fre: u32, ninst: u32, p0: u32, p1: u32 };
struct Caps { capL0: u32, capL1: u32, capL2: u32, capLip: u32, capFree: u32, a: u32, b: u32, c: u32 };
@group(0) @binding(0) var<storage, read> counters: Counters;
@group(0) @binding(1) var<storage, read_write> args: array<u32>;
@group(0) @binding(2) var<uniform> caps: Caps;
@compute @workgroup_size(1)
fn main() {
  // drawIndirect args: vertexCount, instanceCount, firstVertex, firstInstance
  args[0] = 384u; args[1] = min(counters.l0, caps.capL0); args[2] = 0u; args[3] = 0u;
  args[4] = 96u;  args[5] = min(counters.l1, caps.capL1); args[6] = 0u; args[7] = 0u;
  args[8] = 6u;   args[9] = min(counters.l2, caps.capL2); args[10] = 0u; args[11] = 0u;
  args[12] = 18u; args[13] = min(counters.lip, caps.capLip); args[14] = 0u; args[15] = 0u;
  args[16] = 6u;  args[17] = min(counters.fre, caps.capFree); args[18] = 0u; args[19] = 0u;
}
`,Ut=`
struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) vpos: vec3f,
  @location(1) @interpolate(flat) center: vec3f,
  @location(2) @interpolate(flat) radius: f32,
  @location(3) @interpolate(flat) color: vec3f,
  @location(4) @interpolate(flat) id: u32,
};
struct FOut {
  @location(0) color: vec4f,
  @location(1) id: u32,
  @builtin(frag_depth) depth: f32,
};
const ID_INST: u32 = 0x40000000u;
const ID_LIPID: u32 = 0x80000000u;
const ID_FREE: u32 = 0xC0000000u;

fn emitQuad(cw: vec3f, r: f32, corner: u32, color: vec3f, id: u32) -> VOut {
  var o: VOut;
  let cv = (u.view * vec4f(cw, 1.0)).xyz;
  let d = length(cv);
  o.center = cv; o.radius = r; o.color = color; o.id = id;
  if (r <= 0.0 || d <= r * 1.02 || cv.z > -u.cell.w) {
    o.pos = vec4f(2.0, 2.0, 2.0, 1.0); o.vpos = vec3f(0.0); return o;
  }
  let k = d / sqrt(d * d - r * r);
  var off = vec2f(-1.0, -1.0);
  if (corner == 1u || corner == 4u) { off = vec2f(1.0, -1.0); }
  else if (corner == 2u || corner == 3u) { off = vec2f(-1.0, 1.0); }
  else if (corner == 5u) { off = vec2f(1.0, 1.0); }
  // billboard perpendicular to the view ray through the centre
  let fwd = cv / d;
  var up0 = vec3f(0.0, 1.0, 0.0);
  if (abs(fwd.y) > 0.99) { up0 = vec3f(1.0, 0.0, 0.0); }
  let right = normalize(cross(fwd, up0));
  let up = cross(right, fwd);
  let vp = cv + (right * off.x + up * off.y) * r * k * 1.05;
  o.vpos = vp;
  o.pos = u.proj * vec4f(vp, 1.0);
  return o;
}

fn shadeFrag(in: VOut) -> FOut {
  var o: FOut;
  let rd = normalize(in.vpos);
  let b = dot(rd, in.center);
  let c = dot(in.center, in.center) - in.radius * in.radius;
  var h = b * b - c;
  if (h < 0.0) { discard; }
  h = sqrt(h);
  var t = b - h;
  let t1 = b + h;
  var nrm = (rd * t - in.center) / in.radius;
  var cap = false;
  if (u.cut.x > 0.5) {
    let dn = dot(u.planeV.xyz, rd);
    let s0 = u.planeV.w + t * dn;
    if (s0 < 0.0) {
      if (dn <= 0.0) { discard; }
      let tp = -u.planeV.w / dn;
      if (tp > t1) { discard; }
      t = tp; nrm = -u.planeV.xyz; cap = true;
    }
    if (u.planeV.w + t * dn > u.cut.y) { discard; }
  }
  if (t < u.cell.w) { discard; }
  let p = rd * t;
  let clip = u.proj * vec4f(p, 1.0);
  o.depth = clip.z / clip.w;
  var shade = 1.0;
  // spheres a few pixels wide show only their bright, front-facing centre: fade to the sphere's mean shade there,
  // so residue beads (L0) are not lighter than the larger spheres of the coarser levels at the LOD boundary
  let rpx = in.radius * u.eye.w / max(length(in.center), 1e-3);
  let sharp = smoothstep(0.75, 3.0, rpx);
  if (u.sel.z == 1u) {
    let l = normalize(vec3f(0.35, 0.45, 1.0));
    shade = 0.45 + 0.55 * max(dot(nrm, l), 0.0) + 0.12 * pow(max(nrm.z, 0.0), 8.0);
    shade = mix(0.80, shade, sharp);       // mean over the projected disc: n.l ~ 2/3 l.z, pow(n.z, 8) ~ 1/5
  } else {
    shade = mix(0.977, 0.93 + 0.07 * max(nrm.z, 0.0), sharp);
  }
  if (cap) { shade = 0.9; }
  o.color = vec4f(in.color * shade, 1.0);
  o.id = in.id;
  return o;
}
`,es=`

fn hsv2rgb(h: f32, s: f32, v: f32) -> vec3f {
  let k = vec3f(1.0, 2.0 / 3.0, 1.0 / 3.0);
  let p = abs(fract(vec3f(h) + k) * 6.0 - 3.0);
  return v * mix(vec3f(1.0), clamp(p - 1.0, vec3f(0.0), vec3f(1.0)), s);
}
fn viridis(t0: f32) -> vec3f {
  let t = clamp(t0, 0.0, 1.0);
  let c0 = vec3f(0.2777, 0.0054, 0.3340); let c1 = vec3f(0.1050, 1.4046, 1.3846);
  let c2 = vec3f(-0.3308, 0.2148, 0.0950); let c3 = vec3f(-4.6342, -5.7991, -19.3324);
  let c4 = vec3f(6.2282, 14.1799, 56.6906); let c5 = vec3f(4.7763, -13.7451, -65.3530);
  let c6 = vec3f(-5.4355, 4.6459, 26.3124);
  return c0 + t * (c1 + t * (c2 + t * (c3 + t * (c4 + t * (c5 + t * c6)))));
}
fn plddtColor(p: f32) -> vec3f {
  if (p > 90.0) { return vec3f(0.0, 0.325, 0.839); }
  if (p > 70.0) { return vec3f(0.396, 0.796, 0.953); }
  if (p > 50.0) { return vec3f(1.0, 0.859, 0.075); }
  return vec3f(1.0, 0.490, 0.271);
}
// kind: 0 protein bead, 1 nucleic-acid bead, 2 coarse (sphere tree / single sphere), 3 coarse nucleic-acid sphere
fn instColor(I: Inst, T: TypeInfo, kind: u32, plddt: f32, id: u32) -> vec3f {
  let mode = u.modes.x;
  let hj = f32(hash32(I.t * 2654435761u + 17u) & 1023u) / 1023.0;
  var c: vec3f;
  if (mode == 0u) {          // Goodsell compartment palette with per-type lightness jitter
    if (T.color0 != 0u) {
      c = unpackColor(T.color0);
      if ((kind == 1u || kind == 3u) && T.color1 != 0u) { c = unpackColor(T.color1); }
    } else { c = palette[PAL_REGION + I.region].xyz; }
    c = c * (0.93 + 0.14 * hj);
  } else if (mode == 1u) {   // structure source
    if ((T.flags & 1u) != 0u) { c = vec3f(0.30, 0.55, 0.85); } else { c = vec3f(0.96, 0.66, 0.30); }
    if (kind == 1u || kind == 3u) { c = c * 0.8; }
  } else if (mode == 2u) {   // pLDDT
    var p = plddt;
    if (kind >= 2u) { p = T.plddt; }
    if (p > 100.5 || p < 0.0) { c = vec3f(0.72, 0.72, 0.72); } else { c = plddtColor(p); }
  } else if (mode == 3u) {   // abundance (log10 copies, 1 .. 1e6)
    c = viridis(log(max(f32(T.flags >> 8u), 1.0)) / log(10.0) / 6.0);
  } else if (mode == 4u) {   // random per type
    c = hsv2rgb(hj, 0.55, 0.92);
  } else if (mode == 6u) {   // STRING interaction module
    if (T.modColor != 0u) { c = unpackColor(T.modColor); } else { c = vec3f(0.82, 0.82, 0.80); }
    if (kind == 1u || kind == 3u) { c = c * 0.8; }
  } else {                    // compartment only
    c = palette[PAL_REGION + I.region].xyz;
  }
  if (u.modes.w != 0u && (typeFlags[I.t] & 1u) == 0u) {
    let g = dot(c, vec3f(0.3, 0.59, 0.11));
    c = mix(vec3f(g), vec3f(0.93), 0.72);
  } else if (u.modes.w == 2u && mode == 0u) {
    // one highlighted type in the compartment palette: a saturated magenta, as many palette colours are pale
    // yellows/greys that vanish against the faded cell (data colourings keep their colour)
    c = mix(vec3f(0.92, 0.10, 0.45), c, 0.12);
  }
  if (u.sel.x == id && id != 0u) { c = mix(c, vec3f(1.0, 0.92, 0.2), 0.55); }
  return c;
}
`,Nt=Re+bi+Ut+es,ts=Nt+`
@group(1) @binding(0) var<storage, read> beads: array<vec4f>;     // xyz, w = bitcast(kind | plddt<<8)
@group(1) @binding(1) var<storage, read> list01: array<vec2u>;
@group(1) @binding(2) var<storage, read> modes: array<u32>;      // per bead 4 x (int8 xyz), then f32 conformer paths
const N_MODES: u32 = 4u;
fn i8x(w: u32, sh: u32) -> f32 { return f32(bitcast<i32>(w << (24u - sh)) >> 24u); }
fn coefAt(T: TypeInfo, k: u32, j: u32) -> f32 { return bitcast<f32>(modes[T.coefOff + (k % T.nConf) * N_MODES + j]); }
// displacement of bead 'local' along the protein's pool-ensemble path: Catmull-Rom through the sampled conformers'
// mode coefficients, about 2 s per conformer, each instance at its own phase
fn modeDisp(T: TypeInfo, local: u32, s: u32) -> vec3f {
  let n = T.nConf;
  let ph = u.cut.w * 0.5 + rnd(s, 21u) * f32(n);
  let k = u32(floor(ph)) % n; let f = fract(ph);
  let f2 = f * f; let f3 = f2 * f;
  var d = vec3f(0.0);
  for (var j = 0u; j < N_MODES; j++) {
    let p0 = coefAt(T, k + n - 1u, j); let p1 = coefAt(T, k, j); let p2 = coefAt(T, k + 1u, j); let p3 = coefAt(T, k + 2u, j);
    let c = 0.5 * (2.0 * p1 + (p2 - p0) * f + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * f2 + (3.0 * p1 - p0 - 3.0 * p2 + p3) * f3);
    let w = modes[T.modeOff + local * N_MODES + j];
    d += c * vec3f(i8x(w, 0u), i8x(w, 8u), i8x(w, 16u));
  }
  let cap = f32(u.caps.z) / 1000.0;     // nm, largest excursion of one bead (modes.json "cap"; 0 = none)
  let L = length(d);
  if (cap > 0.0 && L > cap) { d *= cap / L; }
  return d * f32(u.caps.y) / 1000.0;
}
@vertex
fn vsL0(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  let item = list01[ii];
  let j = vi / 6u; let corner = vi % 6u;
  let cnt = (item.y >> OFF_BITS) + 1u;
  if (j >= cnt) { var o: VOut; o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
  let I0 = decodeInst(item.x); let T = types[I0.t];
  let I = animInst(I0, T.br);
  let b = beads[(item.y & OFF_MASK) + j];
  let bw = bitcast<u32>(b.w);
  let kind = bw & 255u;
  var r = u.lod.w;
  if (kind == 1u) { r = u.misc.y; }
  let id = ID_INST | item.x;
  let pl = f32((bw >> 8u) & 255u);
  let col = instColor(I, T, kind, pl, id);
  var bp = b.xyz;
  if (u.caps.y > 0u && T.nConf > 0u) { bp = b.xyz + modeDisp(T, (item.y & OFF_MASK) + j - T.beadOff, I.seed); }
  else if ((typeFlags[I.t] & 8u) == 0u) { bp = flexBead(b.xyz, select(255.0, pl, kind == 0u), I.seed); }
  return emitQuad(I.p + qrot(I.q, bp), r, corner, col, id);
}
@fragment
fn fsMain(in: VOut) -> FOut { return shadeFrag(in); }
`,is=Nt+`
@group(1) @binding(0) var<storage, read> stSpheres: array<vec4f>; // xyz r
@group(1) @binding(1) var<storage, read> list01: array<vec2u>;
@vertex
fn vsL1(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  let item = list01[u.caps.x + ii];
  let j = vi / 6u; let corner = vi % 6u;
  let cnt = (item.y >> OFF_BITS) + 1u;
  if (j >= cnt) { var o: VOut; o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
  let I0 = decodeInst(item.x); let T = types[I0.t];
  let I = animInst(I0, T.br);
  let s = stSpheres[(item.y & OFF_MASK) + j];
  let id = ID_INST | item.x;
  // negative radius: a sphere of nucleic-acid beads (data.ts markNucleicSpheres), drawn in the nucleic colour (kind 3)
  let sk = select(2u, 3u, s.w < 0.0);
  // sphere-tree spheres are padded for collision; shrink slightly for display
  return emitQuad(I.p + qrot(I.q, s.xyz), abs(s.w) * 0.9, corner, instColor(I, T, sk, -1.0, id), id);
}
@fragment
fn fsMain(in: VOut) -> FOut { return shadeFrag(in); }
`,ss=Nt+`
@group(1) @binding(0) var<storage, read> listL2: array<u32>;
@vertex
fn vsL2(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  let i = listL2[ii];
  let I0 = decodeInst(i); let T = types[I0.t];
  let I = animInst(I0, T.br);
  let id = ID_INST | i;
  return emitQuad(I.p, T.req, vi, instColor(I, T, 2u, -1.0, id), id);
}
@fragment
fn fsMain(in: VOut) -> FOut { return shadeFrag(in); }
`,ns=Re+Ut+`
@group(1) @binding(0) var<storage, read> spool: array<vec4f>;
@group(1) @binding(1) var<storage, read> spages: array<vec4u>;
@group(1) @binding(2) var<storage, read> slist: array<u32>;

fn octDecode(e: vec2f) -> vec3f {
  var v = vec3f(e.x, e.y, 1.0 - abs(e.x) - abs(e.y));
  if (v.z < 0.0) { let xy = (1.0 - abs(v.yx)) * select(vec2f(-1.0), vec2f(1.0), v.xy >= vec2f(0.0)); v = vec3f(xy, v.z); }
  return normalize(v);
}

// lipid record: xyz = midsurface point, w = bits: oct normal (8+8), class (3) <<16, leaflet sign <<19, membrane (4) <<20
@vertex
fn vsLipid(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  let i = slist[ii];
  let rec = spool[i];
  let w = bitcast<u32>(rec.w);
  let n0 = octDecode(vec2f(f32(w & 255u), f32((w >> 8u) & 255u)) / 127.5 - 1.0);
  let cls = (w >> 16u) & 7u;
  let sgn = select(-1.0, 1.0, ((w >> 19u) & 1u) == 1u);
  let mem = (w >> 20u) & 15u;
  let j = vi / 6u; let corner = vi % 6u;
  var off = 1.95; var r = 0.55;
  var col = palette[40u].xyz;                  // head
  if (cls == 5u) {                              // ergosterol: two beads, rigid ring system
    col = palette[42u].xyz;
    if (j == 0u) { off = 1.55; r = 0.45; } else if (j == 1u) { off = 0.75; r = 0.45; } else { r = 0.0; }
  } else {
    col = palette[32u + cls].xyz;
    if (j == 1u) { off = 1.25; r = 0.45; col = palette[41u].xyz; }
    else if (j == 2u) { off = 0.55; r = 0.45; col = palette[41u].xyz; }
  }
  let slot = spages[i / SPAGE].y;
  let id = ID_LIPID | (slot << 5u) | (mem << 1u) | select(0u, 1u, sgn > 0.0);
  let p = rec.xyz - u.eye.xyz + n0 * sgn * off;
  return emitQuad(p, r, corner, col, id);
}

// free sphere record: xyz, w = bits: kind (4) | chain (15) << 4
@vertex
fn vsFree(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  let i = slist[ii];
  let rec = spool[i];
  let w = bitcast<u32>(rec.w);
  let kind = w & 15u;
  let chain = (w >> 4u) & 0x7FFFu;
  var r = 0.6;
  if (kind == 1u) { r = 1.0; } else if (kind == 2u) { r = 0.75; } else if (kind == 5u) { r = 0.45; }
  let hj = f32(hash32(chain * 747796405u + kind) & 255u) / 255.0;
  var col = palette[48u + min(kind, 6u)].xyz * (0.94 + 0.12 * hj);
  if (kind == 7u) {                              // overview stand-in: radius and instance region in the record
    r = f32((w >> 9u) & 1023u) * 0.1;
    let h2 = f32(hash32(bitcast<u32>(rec.x) ^ hash32(bitcast<u32>(rec.z))) & 255u) / 255.0;
    col = palette[PAL_REGION + ((w >> 4u) & 31u)].xyz * (0.9 + 0.2 * h2);
  }
  let slot = spages[i / SPAGE].y;
  let id = ID_FREE | ((slot & 0xFFFu) << 18u) | ((kind & 7u) << 15u) | chain;
  var p = rec.xyz;
  if (u.caps.y > 0u && kind != 7u) {     // illustrative motion: FG repeats and mRNA most, wall polysaccharides and DNA little
    var amps = array<f32, 6>(0.25, 0.08, 0.06, 0.25, 0.25, 0.5);
    let amp = amps[min(kind, 5u)] * f32(u.caps.y) / 1000.0;
    let t = u.cut.w; let ph = 6.2832 * f32(hash32(chain * 2654435761u + kind) & 1023u) / 1023.0;
    p += amp * vec3f(sin(dot(p, vec3f(0.9, 0.3, -0.2)) + 1.1 * t + ph), sin(dot(p, vec3f(-0.2, 0.9, 0.4)) + 0.9 * t + 2.0 * ph),
                     sin(dot(p, vec3f(0.3, -0.3, 0.9)) + 1.3 * t + 3.0 * ph));
  }
  return emitQuad(p - u.eye.xyz, r, vi, col, id);
}

@fragment
fn fsMain(in: VOut) -> FOut { return shadeFrag(in); }
`,rs=Re+Ut+`
@group(1) @binding(0) var<storage, read> tsph: array<vec4f>;
@vertex
fn vsTracer(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  let a = tsph[2u * ii]; let b = tsph[2u * ii + 1u];
  return emitQuad(a.xyz - u.eye.xyz, a.w, vi, b.xyz, bitcast<u32>(b.w));
}
@fragment
fn fsMain(in: VOut) -> FOut { return shadeFrag(in); }
`,os=Re+`
@group(1) @binding(0) var<storage, read> tseg: array<vec4f>;
struct LOut { @builtin(position) pos: vec4f, @location(0) color: vec3f, @location(1) pv: vec3f, @location(2) @interpolate(flat) clip: f32 };
struct LF { @location(0) color: vec4f, @location(1) id: u32 };
@vertex
fn vsLine(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> LOut {
  let A = tseg[3u * ii]; let B = tseg[3u * ii + 1u];
  var o: LOut; o.color = tseg[3u * ii + 2u].xyz; o.clip = B.w;
  var a = (u.view * vec4f(A.xyz - u.eye.xyz, 1.0)).xyz;
  var b = (u.view * vec4f(B.xyz - u.eye.xyz, 1.0)).xyz;
  let zn = -u.cell.w * 1.01;
  if (a.z > zn && b.z > zn) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
  if (a.z > zn) { a = mix(b, a, (zn - b.z) / (a.z - b.z)); }
  if (b.z > zn) { b = mix(a, b, (zn - a.z) / (b.z - a.z)); }
  let pa = u.proj * vec4f(a, 1.0); let pb = u.proj * vec4f(b, 1.0);
  var dir = (pb.xy / pb.w - pa.xy / pa.w) * u.vp.xy;
  if (dot(dir, dir) < 1e-8) { dir = vec2f(1.0, 0.0); }
  let nrm = normalize(vec2f(-dir.y, dir.x)) * A.w * u.misc.w * u.vp.zw;   // half width in NDC
  let c = vi % 6u;
  let useB = c == 1u || c == 4u || c == 5u;
  let side = select(-1.0, 1.0, c == 2u || c == 3u || c == 5u);
  let p = select(pa, pb, useB);
  o.pv = select(a, b, useB);
  o.pos = vec4f(p.xy + nrm * side * p.w, p.z, p.w);
  return o;
}
@fragment
fn fsLine(in: LOut) -> LF {
  if (in.clip > 0.5 && u.cut.x > 0.5) {
    let s = u.planeV.w + dot(u.planeV.xyz, in.pv);
    if (s < 0.0 || s > u.cut.y) { discard; }
  }
  var o: LF; o.color = vec4f(in.color, 1.0); o.id = 0u;
  return o;
}
`,as=Re+`
struct MP { slot: u32, organelle: u32, offset0: f32, offset1: f32 };   // organelle: 0 tile, 1 organelle mode, 2 under lipids, 3 membranes only
@group(1) @binding(0) var<uniform> mp: MP;
struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) prel: vec3f,
  @location(1) nrm: vec3f,
  @location(2) @interpolate(flat) mem: u32,
  @location(3) @interpolate(flat) leaf: u32,
};
@vertex
fn vsMesh(@location(0) p: vec4f, @location(1) n: vec4f, @builtin(instance_index) ii: u32) -> VOut {
  var o: VOut;
  let mem = bitcast<u32>(p.w);
  let off = select(mp.offset0, mp.offset1, ii == 1u);    // two leaflets (Jurkat: no lipid-droplet monolayer)
  let pr = p.xyz + n.xyz * off - u.eye.xyz;
  o.prel = pr; o.nrm = n.xyz; o.mem = mem; o.leaf = ii;
  o.pos = u.proj * (u.view * vec4f(pr, 1.0));
  return o;
}
struct FOut { @location(0) color: vec4f, @location(1) id: u32 };
@fragment
fn fsMesh(in: VOut, @builtin(front_facing) ff: bool) -> FOut {
  var o: FOut;
  let outside = !ff;      // membrane triangles are wound inward (tiles3d marching cubes): the outside is the back face
  // membranes only: the plasma membrane is seen from inside (its outside dropped) so the organelles show through it
  if (mp.organelle == 3u && in.mem == u32(u.cell.y) && outside) { discard; }
  if (u.cut.x > 0.5) {
    let s = sPlaneW(in.prel);
    if (s < 0.0 || (mp.organelle != 1u && s > u.cut.y)) { discard; }
  }
  let vn = normalize((u.view * vec4f(in.nrm, 0.0)).xyz);
  var c = palette[41u].xyz;
  if (mp.organelle == 1u) { c = palette[PAL_MEM + in.mem].xyz; } else if (mp.organelle == 3u) { c = palette[PAL_MEMONLY + in.mem].xyz; }
  let l = abs(vn.z);
  var shade = 0.82 + 0.18 * l;
  if (mp.organelle == 1u || mp.organelle == 3u) { shade = 0.55 + 0.45 * l; if (!outside) { shade *= 0.8; } }
  o.color = vec4f(c * shade, 1.0);
  o.id = 0x80000000u | (mp.slot << 5u) | (in.mem << 1u) | in.leaf;
  return o;
}
`,ls=["G_N","G_CRISTAE","G_FACE","G_ZFACE","G_SPECKLE","G_GOLGI_CIS","S_CR_W","S_CR_GAP","S_CR_JW","S_CIS_CLR","S_CR_RIM","TH","MROW","RROW","FBROW","K_FIELD","K_WALL","K_SHELL_PORES","K_INNER_CRISTAE","K_GOLGI_CIS","K_PRIMS","K_PRIMS_DIFF","K_SMOOTH_UNION","T_MEM","T_FIELD","T_FACE","T_PORE","T_SPECKLE","T_SHAPE","OP_LT","A_SPHERE","P_SPHERE","P_CAPSULE","P_PILL","P_CERPATCH","P_SLOT","P_TORUS"];function cs(s){return`
${ls.map(t=>{if(s[t]===void 0)throw new Error(`geometry constant ${t} missing`);return`const ${t}: u32 = ${s[t]|0}u;`}).join(`
`)}
struct Prim { q0: vec4f, q1: vec4f, tc: vec4u };      // 8 params, type, class
struct Geo {
  bboxLo: vec4f, bboxHi: vec4f,       // cell bounding box (rays are clipped to it)
  gridLo: vec4f, gridCs: vec4f,       // acceleration grid origin (w = cells per axis), cell size
  tg0: vec4f, tg1: vec4f, tg2: vec4f, // tile-state grid: origin xyz + tile nm; min ijk; dims
  info: vec4u,                        // n membranes, domain membrane (0xFFFFFFFF none), domain row mask, membrane rows
  info2: vec4u,                       // label rows, exterior code, outside-imaged-volume code (0xFFFFFFFF none), band mask
  tabs: vec4u,                        // tables offset, label rows offset, data offset, fallback rows offset
};
@group(1) @binding(0) var<storage, read> prims: array<Prim>;
@group(1) @binding(1) var<storage, read> pores: array<vec4f>;      // per pore: centre, unit axis
@group(1) @binding(2) var<storage, read> gridOff: array<u32>;      // prim list offsets (n^3+1), then pore list offsets
@group(1) @binding(3) var<storage, read> gridIdx: array<u32>;
@group(1) @binding(4) var<uniform> geo: Geo;
@group(1) @binding(5) var<storage, read> tileState: array<u32>;    // bit0 molecules loaded, bit1 stand-ins
@group(1) @binding(6) var<storage, read> G: array<f32>;            // cellgeom_eval_v1 vector (geometry_G.bin)

const NONE: u32 = 0xFFFFFFFFu;
fn gu(k: u32) -> u32 { return u32(G[k]); }
fn gi(k: u32) -> i32 { return i32(round(G[k])); }
fn gofs(k: u32) -> u32 { return bitcast<u32>(G[k]); }   // offset slots (geometry.ts offsetSlots): u32 bit patterns
fn fieldO(p: vec3f, o: u32) -> f32 {
  let h = G[o + 3u]; let B = gu(o + 7u);
  let f = (p - vec3f(G[o], G[o + 1u], G[o + 2u])) / h;
  let nb = vec3u(gu(o + 4u), gu(o + 5u), gu(o + 6u));
  if (any(f < vec3f(0.0)) || any(f >= vec3f(nb * B))) { return G[o + 9u]; }
  let ii = vec3u(floor(f)); let bb = ii / B;
  let bi = gi(gofs(o + 10u) + (bb.x * nb.y + bb.y) * nb.z + bb.z);
  if (bi == -1) { return -G[o + 8u]; }
  if (bi == -2) { return G[o + 9u]; }
  let n1 = B + 1u; let sx = n1 * n1; let sy = n1;
  let t = f - vec3f(ii); let l = ii - bb * B;
  let b = gofs(o + 11u) + u32(bi) * n1 * n1 * n1 + (l.x * n1 + l.y) * n1 + l.z;
  let c00 = mix(G[b], G[b + sx], t.x); let c01 = mix(G[b + 1u], G[b + sx + 1u], t.x);
  let c10 = mix(G[b + sy], G[b + sx + sy], t.x); let c11 = mix(G[b + sy + 1u], G[b + sx + sy + 1u], t.x);
  return mix(mix(c00, c10, t.y), mix(c01, c11, t.y), t.z);
}
fn analytic(p: vec3f, kind: u32, o: u32) -> f32 {
  let d = p - vec3f(G[o], G[o + 1u], G[o + 2u]);
  if (kind == A_SPHERE) { return length(d) - G[o + 3u]; }
  let ax = vec3f(G[o + 3u], G[o + 4u], G[o + 5u]);
  let l = vec3f(dot(vec3f(G[o + 6u], G[o + 7u], G[o + 8u]), d), dot(vec3f(G[o + 9u], G[o + 10u], G[o + 11u]), d),
                dot(vec3f(G[o + 12u], G[o + 13u], G[o + 14u]), d)) / ax;
  let k0 = length(l); let k1 = length(l / ax);
  if (k1 < 1e-12) { return -min(ax.x, min(ax.y, ax.z)); }
  return k0 * (k0 - 1.0) / k1;
}
fn fval(p: vec3f, k: u32) -> f32 {
  let nfb = gu(geo.tabs.x + 3u);
  for (var j = 0u; j < nfb; j++) {
    let q = geo.tabs.w + FBROW * j;
    if (gu(q) == k) { return analytic(p, gu(q + 1u), geo.tabs.z + gu(q + 2u)); }
  }
  return fieldO(p, G_N + 1u + 12u * k);
}
fn faceDist(p: vec3f) -> f32 { if (G[G_FACE] > 0.0) { return p.z - G[G_ZFACE]; } return 1e9; }
fn gridCell(p: vec3f) -> u32 {
  let n = u32(geo.gridLo.w);
  let g = clamp(vec3i(floor((p - geo.gridLo.xyz) / geo.gridCs.xyz)), vec3i(0), vec3i(i32(n) - 1));
  return (u32(g.x) * n + u32(g.y)) * n + u32(g.z);
}
fn inPore(p: vec3f, rc: f32, zwin: f32, cell: u32) -> i32 {
  let n = u32(geo.gridLo.w); let n3 = n * n * n;
  let a = gridOff[n3 + 1u + cell]; let b = gridOff[n3 + 1u + cell + 1u];
  for (var k = a; k < b; k++) {
    let i = gridIdx[k];
    let v = p - pores[2u * i].xyz; let nn = pores[2u * i + 1u].xyz;
    let z = dot(v, nn);
    if (z < -zwin || z > zwin) { continue; }
    let r = v - z * nn;
    if (dot(r, r) < rc * rc) { return i32(i); }
  }
  return -1;
}
fn inSpeckle(p: vec3f) -> bool {
  let o = gofs(G_SPECKLE); let n = gu(o);
  for (var k = 0u; k < n; k++) {
    let q = o + 1u + 4u * k; let v = p - vec3f(G[q], G[q + 1u], G[q + 2u]);
    if (dot(v, v) < G[q + 3u] * G[q + 3u]) { return true; }
  }
  return false;
}
fn cristaLumen(p: vec3f, b: f32) -> f32 {
  let o = gofs(G_CRISTAE); let n = gu(o); let h = G[o + 4u];
  let dims = vec3i(gi(o + 5u), gi(o + 6u), gi(o + 7u));
  let c = vec3i(floor((p - vec3f(G[o + 1u], G[o + 2u], G[o + 3u])) / h));
  if (any(c < vec3i(0)) || any(c >= dims)) { return 1e9; }
  let k = gi(o + 8u + 12u * n + u32((c.x * dims.y + c.y) * dims.z + c.z));
  if (k < 0) { return 1e9; }
  let q = o + 8u + 12u * u32(k);
  if (G[q + 11u] == 0.0) { return 1e9; }
  let S = G[q + 4u];
  let t = dot(vec3f(G[q], G[q + 1u], G[q + 2u]), p) - G[q + 3u];
  let uu = t - S * floor(t / S + 0.5);
  let slab = abs(uu) - G[S_CR_W];
  var lam = max(slab, b + G[S_CR_GAP]);
  if (G[S_CR_RIM] > 0.0) {
    let r = min(G[S_CR_RIM], G[S_CR_W]); let e = b + G[S_CR_GAP];
    let ra = max(slab + r, 0.0); let rb = max(e + r, 0.0);
    lam = min(-r, lam) + sqrt(ra * ra + rb * rb);
  }
  let w = abs(dot(vec3f(G[q + 5u], G[q + 6u], G[q + 7u]), p - vec3f(G[q + 8u], G[q + 9u], G[q + 10u]))) - G[S_CR_JW];
  return min(lam, max(slab, w));
}
fn golgi(p: vec3f, k: u32, other: f32) -> f32 {
  var g = fieldO(p, G_N + 1u + 12u * k);
  if (gofs(G_GOLGI_CIS) > 0u && g < 0.0 && other > G[S_CIS_CLR]) {
    let o = gofs(G_GOLGI_CIS); let W = G[o]; let S = G[o + 1u];
    let v = -fieldO(p, o + 2u) - W;
    let w = v - S * floor(v / S + 0.5);
    g = max(g, abs(w) - W);
  }
  return g;
}
fn shellPores(p: vec3f, k: u32, pw: f32, pr: f32, zwin: f32, foff: f32, cell: u32) -> f32 {
  let hp = fval(p, k) + foff;
  var d = abs(hp) - 0.5 * pw;
  let rc = pr + 0.5 * pw;
  if (abs(hp) < rc + pw) {
    let j = inPore(p, rc, zwin, cell);
    if (j >= 0) {
      let v = p - pores[2u * u32(j)].xyz; let z = dot(v, pores[2u * u32(j) + 1u].xyz);
      let rho = sqrt(max(dot(v, v) - z * z, 0.0));
      d = sqrt((rho - rc) * (rho - rc) + hp * hp) - 0.5 * pw;
    }
  }
  return d;
}
fn sdfCer(p: vec3f, P: Prim, pm: f32, Rp: f32) -> f32 {
  let r = length(p);
  let c = clamp(dot(p, P.q0.xyz) / max(r, 1e-9), -1.0, 1.0);
  let s = max(acos(c) - P.q1.x, 0.0) * r;
  let dr = (Rp - P.q1.y) - pm;
  return sqrt(s * s + dr * dr) - P.q1.z;
}
fn sdfPrim(p: vec3f, P: Prim) -> f32 {
  let t = P.tc.x; let a = P.q0.xyz;
  if (t == P_SPHERE) { return length(p - a) - P.q0.w; }
  if (t == P_CAPSULE) {
    let b = vec3f(P.q0.w, P.q1.x, P.q1.y) - a; let v = p - a;
    let h = clamp(dot(v, b) / dot(b, b), 0.0, 1.0);
    return length(v - b * h) - P.q1.z;
  }
  if (t == P_PILL) {
    let nn = vec3f(P.q0.w, P.q1.x, P.q1.y); let v = p - a; let z = dot(v, nn);
    let s = max(length(v - z * nn) - P.q1.z, 0.0);
    return sqrt(s * s + z * z) - P.q1.w;
  }
  if (t == P_TORUS) {
    let nn = vec3f(P.q0.w, P.q1.x, P.q1.y); let v = p - a; let h = dot(v, nn);
    let rho = sqrt(max(dot(v, v) - h * h, 0.0));
    return sqrt((rho - P.q1.z) * (rho - P.q1.z) + h * h) - P.q1.w;
  }
  if (t == P_SLOT) {
    let b = vec3f(P.q0.w, P.q1.x, P.q1.y);
    let uu = normalize(0.5 * (a + b));
    let L = length(b - a); let e = (b - a) / L;
    let v = p - a;
    let s = clamp(dot(v, e), 0.0, L); let h = clamp(dot(v, uu), 0.0, P.q1.w);
    return length(v - s * e - h * uu) - P.q1.z;
  }
  let r = length(p);                                    // P_CERPATCH as a plain shell patch
  let c = clamp(dot(p, a) / max(r, 1e-9), -1.0, 1.0);
  let s = max(acos(c) - P.q1.x, 0.0) * r; let dr = r - P.q1.y;
  return sqrt(s * s + dr * dr) - P.q1.z;
}
fn primsMin(p: vec3f, cls: u32, refv: f32, refR: f32, cell: u32) -> f32 {
  var d = 1e9;
  let a = gridOff[cell]; let b = gridOff[cell + 1u];
  for (var k = a; k < b; k++) {
    let P = prims[gridIdx[k]];
    if (P.tc.y != cls) { continue; }
    if (P.tc.x == P_CERPATCH && refR >= 0.0) { d = min(d, sdfCer(p, P, refv, refR)); } else { d = min(d, sdfPrim(p, P)); }
  }
  return d;
}
fn sminC(a: f32, b: f32, k: f32, c: f32) -> f32 { let t = max(k - abs(a - b), 0.0); return min(a, b) - t * t * c; }
struct MemOut { d: array<f32, 16>, aux: f32, cell: u32 };
// membrane table (rows: bit mask of the rows to evaluate; the others keep 1e9)
fn memEval(p: vec3f, rows: u32) -> MemOut {
  var m: MemOut;
  for (var k = 0u; k < 16u; k++) { m.d[k] = 1e9; }
  m.aux = 0.0;
  let cell = gridCell(p); m.cell = cell;
  var i = 0u;
  for (var r = 0u; r < geo.info.w; r++) {
    let q = geo.tabs.x + TH + MROW * r; let kind = gu(q); let a = gu(q + 1u);
    if (r < 32u && ((rows >> r) & 1u) == 0u) { if (kind != K_SMOOTH_UNION) { i++; } continue; }
    if (kind == K_SMOOTH_UNION) {
      let d = primsMin(p, gu(q + 2u), 0.0, -1.0, cell); let k = G[q + 3u];
      var x = m.d[a]; if (G[q + 4u] < 0.0) { x = -x; }
      if (d < x + k) { let s = sminC(x, d, k, G[q + 5u]); m.d[a] = select(s, -s, G[q + 4u] < 0.0); }
      continue;
    }
    var v = 1e9;
    if (kind == K_FIELD) {
      v = fval(p, a); if (G[q + 2u] < 0.0) { v = -v; }
      if (G[q + 3u] != 0.0 || G[q + 4u] != 0.0) { v = v - (G[q + 3u] - G[q + 4u]); }
    } else if (kind == K_WALL) { v = min(m.d[a], faceDist(p)); }
    else if (kind == K_SHELL_PORES) { v = shellPores(p, a, G[q + 3u], G[q + 4u], G[q + 5u], G[q + 6u], cell); }
    else if (kind == K_INNER_CRISTAE) {
      var mx = m.d[a] + G[q + 3u];
      if (gofs(G_CRISTAE) > 0u && mx < G[S_CR_W]) { mx = max(mx, -cristaLumen(p, mx)); }
      v = -mx; m.aux = mx;
    } else if (kind == K_GOLGI_CIS) { v = golgi(p, a, min(m.d[gu(q + 3u)], m.d[gu(q + 4u)])); }
    else if (kind == K_PRIMS) {
      let b = gi(q + 2u); var base = 1e9; if (b >= 0) { base = fval(p, u32(b)); }
      let j = gi(q + 3u);
      if (j >= 0) { v = min(base, primsMin(p, a, m.d[u32(j)], G[q + 4u], cell)); } else { v = min(base, primsMin(p, a, 0.0, -1.0, cell)); }
    } else if (kind == K_PRIMS_DIFF) {
      let mm = max(primsMin(p, a, 0.0, -1.0, cell), -primsMin(p, gu(q + 2u), 0.0, -1.0, cell));
      v = select(mm, -mm, G[q + 3u] < 0.0); m.aux = mm;
    }
    m.d[i] = v; i++;
  }
  return m;
}
fn labelOf(p: vec3f, m: MemOut) -> u32 {
  var fk = NONE; var fv = 0.0;
  for (var r = 0u; r < geo.info2.x; r++) {
    let q = geo.tabs.y + RROW * r;
    var ok = true;
    let nc = gu(q + 1u);
    for (var c = 0u; c < nc; c++) {
      let t = gu(q + 2u + 4u * c); let a = gu(q + 3u + 4u * c);
      var x = 0.0;
      if (t == T_MEM) { x = m.d[a]; }
      else if (t == T_FIELD) {
        if (a != fk) { fk = a; fv = 1e9; if (G[G_N] > f32(a) + 0.5) { fv = fval(p, a); } }
        x = fv;
      } else if (t == T_FACE) { x = faceDist(p); }
      else if (t == T_PORE) {
        let mq = geo.tabs.x + TH + MROW * a;
        x = select(1.0, -1.0, inPore(p, G[mq + 4u] + 0.5 * G[mq + 3u], G[mq + 5u], m.cell) >= 0);
      } else if (t == T_SPECKLE) { x = select(1.0, -1.0, gofs(G_SPECKLE) > 0u && inSpeckle(p)); }
      else {
        let o = geo.tabs.z + a; let w = p - vec3f(G[o + 1u], G[o + 2u], G[o + 3u]);
        x = select(1.0, -1.0, dot(w, w) < G[o + 4u] * G[o + 4u]);
      }
      if (gu(q + 4u + 4u * c) == OP_LT) { ok = x < G[q + 5u + 4u * c]; } else { ok = x > G[q + 5u + 4u * c]; }
      if (!ok) { break; }
    }
    if (ok) { return gu(q); }
  }
  return NONE;
}
fn domainDepth(p: vec3f) -> f32 {
  if (geo.info.y == NONE) { return 1e9; }
  let m = memEval(p, geo.info.z);
  return m.d[geo.info.y];
}
`}function us(s){return Re+cs(s)+`
fn tileLoaded(p: vec3f) -> bool {
  let g = vec3i(floor((p - geo.tg0.xyz) / geo.tg0.w)) - vec3i(geo.tg1.xyz);
  let dims = vec3i(geo.tg2.xyz);
  if (any(g < vec3i(0)) || any(g >= dims)) { return false; }
  return (tileState[(u32(g.x) * u32(dims.y) + u32(g.y)) * u32(dims.z) + u32(g.z)] & 3u) != 0u;
}
struct VO { @builtin(position) pos: vec4f, @location(0) ndc: vec2f };
@vertex
fn vsFill(@builtin(vertex_index) vi: u32) -> VO {
  var o: VO;
  let xy = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u)) * 2.0 - 1.0;
  o.pos = vec4f(xy, 0.0, 1.0); o.ndc = xy;
  return o;
}
struct FOut { @location(0) color: vec4f, @location(1) id: u32, @builtin(frag_depth) depth: f32 };
fn bg() -> vec4f { return vec4f(palette[PAL_BG].xyz, 1.0); }
fn shadeLabel(p: vec3f, o: ptr<function, FOut>, bands: bool) {
  let m = memEval(p, 0xFFFFFFFFu);
  let lab = labelOf(p, m);
  if (lab == NONE || lab >= 64u || lab == geo.info2.z) { (*o).color = bg(); (*o).id = 0x100u + (lab & 63u); return; }
  let f = palette[PAL_LABEL + lab];
  var c = f.xyz;
  if (f.w < 0.5) { c = palette[PAL_BG].xyz; }
  var id = 0x100u + lab;
  if (bands) {
    for (var k = 0u; k < geo.info.x; k++) {
      if (((geo.info2.w >> k) & 1u) != 0u && abs(m.d[k]) < 2.5) { c = palette[41u].xyz; id = 0x200u + k; }
    }
    // open face (clip plane of an EM crop): a grey line where the section meets the edge of the imaged volume
    if (G[G_FACE] > 0.0) {
      let wf = max(4.0, 2.0 * length(p - u.eye.xyz) / u.eye.w);
      if (faceDist(p) < wf && lab != geo.info2.y) { c = palette[PAL_FACE].xyz; id = 0x100u + (geo.info2.z & 63u); }
    }
  }
  (*o).color = vec4f(c, 1.0);
  (*o).id = id;
}
fn fillDepth(pv0: vec3f) -> f32 {
  let clip = u.proj * vec4f((u.view * vec4f(pv0, 1.0)).xyz, 1.0);
  return clamp(clip.z / clip.w, 0.0, 1.0);
}
@fragment
fn fsFill(in: VO) -> FOut {
  var o: FOut;
  let pw = u.invViewProj * vec4f(in.ndc, 1.0, 1.0);
  let rd = normalize(pw.xyz / pw.w);
  let eye = u.eye.xyz;
  o.color = bg(); o.id = 0u; o.depth = 0.0;
  if (u.caps.w == 1u) { return o; }                   // membranes-only view (meshes only)
  let rs = select(rd, vec3f(1e-9), abs(rd) < vec3f(1e-9));
  let ta = (geo.bboxLo.xyz - eye) / rs; let tb = (geo.bboxHi.xyz - eye) / rs;
  let tmn = min(ta, tb); let tmx = max(ta, tb);
  let tn = max(max(tmn.x, tmn.y), tmn.z); let t1 = min(min(tmx.x, tmx.y), tmx.z);
  if (t1 <= max(tn, 0.0)) { return o; }
  var t0 = max(tn, 0.0);
  var onCut = false;
  var tEnd = t1;
  if (u.cut.x > 0.5) {
    let dn = dot(u.plane.xyz, rd);
    let sE = u.planeV.w;
    if (abs(dn) < 1e-6) { if (sE < 0.0) { return o; } }
    else {
      let tp = -sE / dn;
      if (dn > 0.0) { if (tp > t1) { return o; } if (tp > t0) { t0 = tp; onCut = true; } }
      else { if (tp < t0) { return o; } tEnd = min(t1, tp); }
    }
  }
  if (u.sel.w == 1u && !onCut) { return o; }          // organelle mode: cut face only (meshes provide the rest)
  var t = t0;
  var p = eye + rd * t;
  if (onCut && domainDepth(p) >= 0.0) {
    let inSlab = u.cut.x < 0.5 || dot(u.plane.xyz, p) - u.plane.w < u.cut.y;
    if (u.sel.w == 0u && tileLoaded(p) && inSlab) {
      t = t + u.cut.y / max(dot(u.plane.xyz, rd), 0.05);   // molecules drawn here: compartment backdrop behind the slab
      if (t >= tEnd) { return o; }
      p = eye + rd * t;
    }
    shadeLabel(p, &o, true);
    o.depth = fillDepth(rd * t);
    return o;
  }
  // outside the domain: trace the domain boundary (cell surface, or the flat open face of an EM crop)
  if (!onCut && domainDepth(eye) > 0.0) { return o; }
  var hit = false;
  for (var k = 0; k < 160; k++) {
    let d = -domainDepth(p);
    if (d < 0.25) { hit = true; break; }
    t = t + max(d, 0.5);
    if (t >= tEnd) { return o; }
    p = eye + rd * t;
  }
  if (!hit) { return o; }
  let ps = p;
  let e = 10.0;
  let g = vec3f(domainDepth(ps + vec3f(e, 0.0, 0.0)) - domainDepth(ps - vec3f(e, 0.0, 0.0)),
                domainDepth(ps + vec3f(0.0, e, 0.0)) - domainDepth(ps - vec3f(0.0, e, 0.0)),
                domainDepth(ps + vec3f(0.0, 0.0, e)) - domainDepth(ps - vec3f(0.0, 0.0, e)));
  var nn = -rd;
  if (dot(g, g) > 1e-6) { nn = -normalize(g); }
  let vn = (u.view * vec4f(nn, 0.0)).xyz;
  var shade = 0.93 + 0.07 * max(vn.z, 0.0);
  if (u.sel.z == 1u) {
    let l = normalize(vec3f(0.35, 0.45, 1.0));
    shade = 0.5 + 0.5 * max(dot(vn, l), 0.0) + 0.06 * pow(max(vn.z, 0.0), 8.0);
  }
  o.color = vec4f(palette[PAL_SURF].xyz * shade, 1.0);
  o.id = 0x200u + geo.info.y;
  if (G[G_FACE] > 0.0 && faceDist(ps) < 0.75) {        // the open face (edge of the imaged volume, no membrane)
    o.color = vec4f(palette[PAL_FACE].xyz * (0.9 + 0.1 * max(vn.z, 0.0)), 1.0);
    o.id = 0x100u + (geo.info2.z & 63u);
  }
  o.depth = fillDepth(rd * t);
  return o;
}
`}const ds=`
@group(0) @binding(0) var idTex: texture_2d<u32>;
@group(0) @binding(1) var depthTex: texture_depth_2d;
@group(0) @binding(2) var<uniform> px: vec4u;
@group(0) @binding(3) var<storage, read_write> outp: array<u32, 4>;
@compute @workgroup_size(1)
fn main() {
  let p = vec2i(px.xy);
  outp[0] = textureLoad(idTex, p, 0).x;
  outp[1] = bitcast<u32>(textureLoad(depthTex, p, 0));
}
`,fs=Re+`
@group(1) @binding(0) var colorTex: texture_2d<f32>;
@group(1) @binding(1) var idTex: texture_2d<u32>;
@group(1) @binding(2) var depthTex: texture_depth_2d;
struct VO { @builtin(position) pos: vec4f };
@vertex
fn vsFull(@builtin(vertex_index) vi: u32) -> VO {
  var o: VO;
  let xy = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u)) * 2.0 - 1.0;
  o.pos = vec4f(xy, 0.0, 1.0);
  return o;
}
fn viewPos(px: vec2i, d: f32) -> vec3f {
  let ndc = vec2f((f32(px.x) + 0.5) * u.vp.z * 2.0 - 1.0, 1.0 - (f32(px.y) + 0.5) * u.vp.w * 2.0);
  let w = u.invViewProj * vec4f(ndc, max(d, 1e-7), 1.0);
  return w.xyz / w.w;
}
@fragment
fn fsComposite(in: VO) -> @location(0) vec4f {
  let px = vec2i(in.pos.xy);
  let dims = vec2i(textureDimensions(colorTex));
  var c = textureLoad(colorTex, px, 0).xyz;
  let id = textureLoad(idTex, px, 0).x;
  let d = textureLoad(depthTex, px, 0);
  let cat = id >> 30u;
  if (d <= 0.0) { return vec4f(c, 1.0); }
  let prel = viewPos(px, d);
  let dist = length(prel);
  let pxPerNm = u.eye.w / max(dist, 1e-3);
  // depth cue behind the cut face (Goodsell-style darkening with depth)
  if (u.cut.x > 0.5 && cat != 0u && u.sel.w == 0u) {
    let s = sPlaneW(prel);
    let f = smoothstep(0.0, u.cut.z, s);
    c = mix(c, c * vec3f(0.55, 0.56, 0.62), f * 0.8);
  }
  // outlines at molecule (id) boundaries; strength fades when molecules are only a few pixels wide
  let rad = i32(max(1.0, round(u.misc.w)));
  var edge = 0.0;
  var selEdge = 0.0;
  let offs = array<vec2i, 4>(vec2i(rad, 0), vec2i(-rad, 0), vec2i(0, rad), vec2i(0, -rad));
  for (var k = 0; k < 4; k++) {
    let q = clamp(px + offs[k], vec2i(0), dims - vec2i(1));
    let id2 = textureLoad(idTex, q, 0).x;
    if (id2 != id) {
      let d2 = textureLoad(depthTex, q, 0);
      if (cat == 0u) { if ((id2 >> 30u) == 0u) { edge = 1.0; } }
      else if (d2 <= d * 1.0005 || (id2 >> 30u) == 0u) { edge = 1.0; }
      if (u.sel.x != 0u && (id2 == u.sel.x || id == u.sel.x)) { selEdge = 1.0; }
    }
  }
  var strength = u.misc.z;
  if (cat == 1u) { strength *= smoothstep(0.6, 2.5, pxPerNm); }
  else if (cat == 2u) { strength *= 0.55 * smoothstep(1.5, 6.0, pxPerNm); }
  else if (cat == 3u) { strength *= 0.7 * smoothstep(1.5, 5.0, pxPerNm); }
  else { strength *= 0.35; }
  c = mix(c, c * 0.18, edge * strength);
  if (selEdge > 0.0) { c = vec3f(1.0, 0.85, 0.1); }
  return vec4f(c, 1.0);
}
`,N=(s,e)=>[s[0]+e[0],s[1]+e[1],s[2]+e[2]],be=(s,e)=>[s[0]-e[0],s[1]-e[1],s[2]-e[2]],B=(s,e)=>[s[0]*e,s[1]*e,s[2]*e],V=(s,e)=>s[0]*e[0]+s[1]*e[1]+s[2]*e[2],Ee=(s,e)=>[s[1]*e[2]-s[2]*e[1],s[2]*e[0]-s[0]*e[2],s[0]*e[1]-s[1]*e[0]],Ce=s=>Math.hypot(s[0],s[1],s[2]),J=s=>{const e=Ce(s)||1;return[s[0]/e,s[1]/e,s[2]/e]},Ot=(s,e,t)=>[s[0]+(e[0]-s[0])*t,s[1]+(e[1]-s[1])*t,s[2]+(e[2]-s[2])*t];function at(s,e,t){const i=Math.cos(t),n=Math.sin(t),r=Ee(e,s),o=V(e,s)*(1-i);return[s[0]*i+r[0]*n+e[0]*o,s[1]*i+r[1]*n+e[1]*o,s[2]*i+r[2]*n+e[2]*o]}function hs(s,e){const t=new Float32Array(16);for(let i=0;i<4;i++)for(let n=0;n<4;n++){let r=0;for(let o=0;o<4;o++)r+=s[o*4+n]*e[i*4+o];t[i*4+n]=r}return t}function ps(s){const e=Array.from(s),t=new Float32Array(16),[i,n,r,o,a,c,l,u,p,f,b,m,g,d,y,x]=e,T=i*c-n*a,P=i*l-r*a,E=i*u-o*a,k=n*l-r*c,w=n*u-o*c,C=r*u-o*l,h=p*d-f*g,M=p*y-b*g,A=p*x-m*g,S=f*y-b*d,F=f*x-m*d,I=b*x-m*y;let G=T*I-P*F+E*S+k*A-w*M+C*h;return G&&(G=1/G,t[0]=(c*I-l*F+u*S)*G,t[1]=(r*F-n*I-o*S)*G,t[2]=(d*C-y*w+x*k)*G,t[3]=(b*w-f*C-m*k)*G,t[4]=(l*A-a*I-u*M)*G,t[5]=(i*I-r*A+o*M)*G,t[6]=(y*E-g*C-x*P)*G,t[7]=(p*C-b*E+m*P)*G,t[8]=(a*F-c*A+u*h)*G,t[9]=(n*A-i*F-o*h)*G,t[10]=(g*w-d*E+x*T)*G,t[11]=(f*E-p*w-m*T)*G,t[12]=(c*M-a*S-l*h)*G,t[13]=(i*S-n*M+r*h)*G,t[14]=(d*P-g*k-y*T)*G,t[15]=(p*k-f*P+b*T)*G),t}function _t(s){const e=parseInt(s.replace("#",""),16);return(e>>16&255|(e>>8&255)<<8|(e&255)<<16|4278190080)>>>0}function ms(s){return s<.5?4*s*s*s:1-Math.pow(-2*s+2,3)/2}const de={base:"",ver:"",split:{},absent:new Set},yi=s=>s?`?v=${encodeURIComponent(s)}`:"";async function gs(s,e){de.base=s.endsWith("/")?s:s+"/",de.ver=e;try{const t=await fetch(de.base+"split.json"+yi(e));de.split=t.ok?await t.json():{}}catch{de.split={}}}function bs(s){de.absent=new Set(s??[])}const De=s=>de.absent.has(s);function ys(s){const e=atob(s),t=new Uint8Array(e.length);for(let i=0;i<e.length;i++)t[i]=e.charCodeAt(i);return t}async function ht(s){const e=new Uint8Array(s,0,Math.min(2,s.byteLength));if(e[0]===31&&e[1]===139){const t=new DecompressionStream("gzip"),i=new Blob([s]).stream().pipeThrough(t);return await new Response(i).arrayBuffer()}return s}async function Xt(s,e){for(let t=0;;t++){const i=await fetch(s,e);if(i.status!==429&&i.status!==503||t>=4)return i;const n=Number(i.headers.get("retry-after"));await new Promise(r=>setTimeout(r,n>0?Math.min(n,30)*1e3:1e3*2**t))}}async function $e(s,e){const t=window.__YC_EMBED__;if(t&&t[s]!==void 0)return ht(ys(t[s]).buffer);const i=de.split[s],n=f=>de.base+f+yi(de.ver);if(i){const f=[];let b=0;for(let d=0;d<i;d++){const y=await Xt(n(`${s}.${String(d).padStart(3,"0")}`));if(!y.ok)throw new Error(`HTTP ${y.status} for ${s}.${d}`);const x=await y.arrayBuffer();f.push(x),b+=x.byteLength,e?.(d+1,i)}const m=new Uint8Array(b);let g=0;for(const d of f)m.set(new Uint8Array(d),g),g+=d.byteLength;return ht(m.buffer)}const r=await Xt(n(s));if(!r.ok)throw new Error(`HTTP ${r.status} for ${de.base}${s}`);if(!e||!r.body)return ht(await r.arrayBuffer());const o=Number(r.headers.get("content-length")||0),a=r.body.getReader(),c=[];let l=0;for(;;){const{done:f,value:b}=await a.read();if(f)break;c.push(b),l+=b.length,e(l,o)}const u=new Uint8Array(l);let p=0;for(const f of c)u.set(f,p),p+=f.length;return ht(u.buffer)}async function Fe(s){const e=await $e(s);return JSON.parse(new TextDecoder().decode(e))}async function vs(s){return new TextDecoder().decode(await $e(s))}const ws=60,vi=62,xs=64,Ms=128,Ps=192,ks=256,wi=512,je={32:"#F3C643",33:"#F0BC3C",34:"#F6D15E",35:"#EAB542",36:"#EFA83A",37:"#E7A93C",38:"#F2CA55",39:"#E8873A",40:"#F3C643",41:"#F8E3A0",42:"#E7A93C",48:"#B0437A",49:"#F1E6C8",50:"#CDA866",51:"#C3C27A",52:"#C9558F",53:"#7CC6C2",54:"#E2D6A8",55:"#9B8BC4",60:"#D3DFEE",61:"#8D939C",62:"#F6F1E7"},xi=je[vi];function Mi(s){if(!s||s[0]!=="#")return[.85,.85,.85];const e=parseInt(s.slice(1,7),16);return[(e>>16&255)/255,(e>>8&255)/255,(e&255)/255]}function Pi(s,e,t,i){const n=new Float32Array(wi*4),r=(a,c,l=1)=>{const u=Mi(c);n.set([u[0],u[1],u[2],l],4*a)};for(const[a,c]of Object.entries(je))r(Number(a),c);const o=i?.special_colours??{};o.cell_surface&&r(ws,o.cell_surface),o.membrane_band&&r(41,o.membrane_band),o.backdrop&&r(vi,o.backdrop),o.dna&&r(49,o.dna);for(const a of e.membranes)a.code<0||a.code>=64||(r(xs+a.code,a.colour??"#B5653F"),r(Ms+a.code,a.colour_only??a.colour_membranes_view??a.colour??"#B5653F"));for(const a of e.labels)a.code>=0&&a.code<64&&r(Ps+a.code,a.fill??xi,a.fill?1:0);for(const a of s)a.id>=0&&a.id<256&&r(ks+a.id,a.colour,t[a.id]);return n}function ki(s,e){return e.some(t=>t.endsWith("*")?s.startsWith(t.slice(0,-1)):s===t)}function Ls(s,e){let t,i=-1;const n=(r,o,a)=>{const c=r.endsWith("*")?e.startsWith(r.slice(0,-1)):e===r,l=(r.endsWith("*")?r.length-1:1e6)+a;c&&l>i&&(t=o,i=l)};for(const r of s.type_colours??[])n(r.pattern,r,.5);for(const r of s.classes??[])for(const o of r.patterns)n(o,r,0);return t}function Li(s){const e=s*137.508%360,t=.62,i=[.58,.44,.7][s%3],n=r=>{const o=(r+e/30)%12;return i-t*Math.min(i,1-i)*Math.max(-1,Math.min(o-3,9-o,1))};return"#"+[n(0),n(8),n(4)].map(r=>Math.round(r*255).toString(16).padStart(2,"0")).join("")}function _s(s,e,t,i){const n=new Int16Array(e),r=new Uint8Array(e);let o=0;for(const a of s){if(!(a.nnt>0)||!(a.sn>0)||!(a.nb>0))continue;const c=new Int32Array(a.sn);for(let l=0;l<a.nb;l++){const u=a.bo+l,p=n[4*u]*t,f=n[4*u+1]*t,b=n[4*u+2]*t;let m=-1,g=1e9;for(let d=0;d<a.sn;d++){const y=4*(a.so+d),x=p-i[y],T=f-i[y+1],P=b-i[y+2],E=x*x+T*T+P*P-i[y+3]*i[y+3];E<g&&(g=E,m=d)}m>=0&&(c[m]+=r[8*u+6]===1?1:-1)}for(let l=0;l<a.sn;l++)if(c[l]>0){const u=4*(a.so+l)+3;i[u]=-Math.abs(i[u]),o++}}return o}async function Ss(s,e){e("Loading structure index",.12);const t=await Fe("library/types.json"),i=t.types;if(!Array.isArray(i)||!i.length||i[0].nb===void 0)throw new Error("library/types.json has no bead offsets: the cell needs the viewer library (tools/export_viewer_extras.py, step library)");if(i.length>65535)throw new Error(`${i.length} species: the viewer's instance word holds 65,535`);const n=t.bead_q;e("Loading residue coordinates",.15);const r=await $e("library/beads.bin",(S,F)=>e("Loading residue coordinates",.15+.4*(F?S/F:0))),o=new Float32Array(await $e("library/spheretree.bin")),a=_s(i,r,n,o);let c=new Uint32Array(4),l={},u=0;if(!De("library/modes.json"))try{const S=await Fe("library/modes.json");c=new Uint32Array(await $e("library/modes.bin")),l=S.types,u=S.cap??1.5}catch{}let p=[],f={};if(!De("library/organisation.json"))try{const S=await Fe("library/organisation.json");p=S.modules,f=S.types}catch{}e("Building level-of-detail clusters",.58);const b=r.byteLength/8,m=new Int16Array(r),g=new Uint8Array(r),d=new Float32Array(b*4),y=new Uint32Array(d.buffer);for(let S=0;S<b;S++)d[4*S]=m[4*S]*n,d[4*S+1]=m[4*S+1]*n,d[4*S+2]=m[4*S+2]*n,y[4*S+3]=g[8*S+6]|g[8*S+7]<<8;let x=0;for(const S of i)x+=Math.ceil(S.nb/64);const T=new ArrayBuffer(Math.max(1,x)*32),P=new Float32Array(T),E=new Uint32Array(T),k=new ArrayBuffer(i.length*64),w=new Uint32Array(k),C=new Float32Array(k);let h=0;i.forEach((S,F)=>{const I=h;for(let le=0;le<S.nb;le+=64){const Te=Math.min(64,S.nb-le),qe=S.bo+le;let Be=1e9,Ue=1e9,Ze=1e9,Je=-1e9,et=-1e9,tt=-1e9;for(let D=0;D<Te;D++){const Z=4*(qe+D),ae=d[Z],ve=d[Z+1],ne=d[Z+2];ae<Be&&(Be=ae),ae>Je&&(Je=ae),ve<Ue&&(Ue=ve),ve>et&&(et=ve),ne<Ze&&(Ze=ne),ne>tt&&(tt=ne)}const dt=(Be+Je)/2,ft=(Ue+et)/2,ce=(Ze+tt)/2;let Me=0;for(let D=0;D<Te;D++){const Z=4*(qe+D);Me=Math.max(Me,Math.hypot(d[Z]-dt,d[Z+1]-ft,d[Z+2]-ce))}P[8*h]=dt,P[8*h+1]=ft,P[8*h+2]=ce,P[8*h+3]=Me+.85+(l[F]?.[3]??0),E[8*h+4]=qe,E[8*h+5]=Te,h++}const G=Ls(s,S.id),W=S.src==="PDB";w[16*F+0]=S.bo,w[16*F+1]=S.nb,w[16*F+2]=I,w[16*F+3]=h-I,w[16*F+4]=S.so,w[16*F+5]=S.sn,C[16*F+6]=S.br,C[16*F+7]=Math.sqrt(5/3)*(S.rg||S.br/1.6),w[16*F+8]=G?_t(G.colour):0,w[16*F+9]=G&&G.colour2?_t(G.colour2):0,w[16*F+10]=((W?1:0)|Math.min(S.copies||0,16777215)<<8)>>>0,C[16*F+11]=W?255:S.plddt_mean??255;const Y=l[F];Y&&(w[16*F+12]=Y[0],w[16*F+13]=Y[1],w[16*F+14]=Y[2]),w[16*F+15]=f[F]!==void 0?_t(Li(f[F])):0});const M=new Map;i.forEach((S,F)=>M.set(S.id,F));const A=new Int32Array(i.length).fill(-1);for(const[S,F]of Object.entries(f))A[Number(S)]=F;return a&&console.info(`sphere tree: ${a} nucleic-acid spheres (drawn in the type's nucleic colour)`),{types:i,beads:d,st:o,clusters:T,typeInfo:k,modes:c,modeCap:u,modules:p,moduleOf:A,nClusters:x,byId:M,libTag:t.lib_tag??null}}async function Ts(){const s=await Fe("tiles/index.json");if(s.format!=="YCT2")throw new Error(`tiles/index.json format ${s.format??"(none)"}: this viewer reads YCT2 (convert YCT1 exports, tile_format_v2.md §8)`);const e=s.tile_columns,t=s.tiles,i=t.length,n=f=>e.indexOf(f),r=(f,b)=>{const m=new f(i),g=n(b);if(g<0)return m;for(let d=0;d<i;d++)m[d]=t[d][g];return m},o=s.grid,a=[o.min_ijk[0],o.min_ijk[1],o.min_ijk[2]],c=[o.max_ijk[0]-a[0]+1,o.max_ijk[1]-a[1]+1,o.max_ijk[2]-a[2]+1],l={n:i,ix:r(Int32Array,"ix"),iy:r(Int32Array,"iy"),iz:r(Int32Array,"iz"),nInst:r(Uint32Array,"n_inst"),nGhost:r(Uint32Array,"n_ghost"),nPoly:r(Uint32Array,"n_poly_beads"),nVert:r(Uint32Array,"n_vert"),nTri:r(Uint32Array,"n_tri"),gz:r(Uint32Array,"gz_bytes"),labelMask:r(Uint32Array,"label_mask"),off:new Float64Array(i),shard:new Array(i),key:new Map,tileNm:s.tile_nm,qOrg:s.q_org,qRange:s.q_range,origin:o.origin_nm,min:a,dims:c,blockTiles:s.block_tiles??5,libTag:s.lib_tag??null,buildTag:s.build_tag??null,flagBits:s.flag_bits??[],polyQ:{},lipidMask:Array.isArray(s.lipid_mask_regions)?s.lipid_mask_regions:null,sections:s.sections_written??[]};for(const[f,b]of Object.entries(s.polyline_kinds??{})){const m=Number(b?.poly_q);m>0&&(l.polyQ[Number(f)]=m)}const u=n("off"),p=n("shard");for(let f=0;f<i;f++)l.off[f]=t[f][u],l.shard[f]="tiles/"+t[f][p];for(let f=0;f<i;f++)l.key.set(_i(l,l.ix[f],l.iy[f],l.iz[f]),f);return l}function _i(s,e,t,i){const n=e-s.min[0],r=t-s.min[1],o=i-s.min[2];return n<0||r<0||o<0||n>=s.dims[0]||r>=s.dims[1]||o>=s.dims[2]?-1:(n*s.dims[1]+r)*s.dims[2]+o}const As=1073741824,Es=3221225472,Qt=new Set((new URLSearchParams(location.search).get("debug")??"").split(",")),U=typeof GPUShaderStage<"u"?GPUShaderStage:{},R=typeof GPUBufferUsage<"u"?GPUBufferUsage:{};class Cs{device;ctx;format;canvas;limits={};adapterInfo="";detail="auto";detailUsed="medium";instPages=0;lipPages=0;freePages=0;capL0=0;capL1=0;capL2=0;capLip=0;capFree=0;maxSlots=4096;uni;inst;pageOrg;typesBuf;typeFlags;palette;beads;st;clusters;modes;modeCap=0;counters;list01;listL2;args;cullParams;caps;lipPool;lipPagesBuf;lipList;lipParams;freePool;freePagesBuf;freeList;freeParams;meshUni;tileState;fillBufs=[];pickBuf;pickParams;pickOut;statsBuf;trSph;trSeg;nTrSph=0;nTrSeg=0;pipes={};bg={};bgl={};colorTex;idTex;depthTex;width=0;height=0;usedInstPages=0;usedLipPages=0;usedFreePages=0;pickQueue=[];pickBusy=!1;statsBusy=!1;stats={l0:0,l1:0,l2:0,lip:0,fre:0,ninst:0};lastStatsT=0;organelleMeshes=[];onLost=()=>{};offscreen=new URLSearchParams(location.search).get("offscreen")==="1";offTex=null;constructor(e){this.canvas=e}async snapshot(){if(!this.offTex)throw new Error("snapshot() needs ?offscreen=1");const e=this.width,t=this.height,i=Math.ceil(e*4/256)*256,n=this.device.createBuffer({size:i*t,usage:R.COPY_DST|R.MAP_READ}),r=this.device.createCommandEncoder();r.copyTextureToBuffer({texture:this.offTex},{buffer:n,bytesPerRow:i},[e,t]),this.device.queue.submit([r.finish()]),await n.mapAsync(GPUMapMode.READ);const o=new Uint8Array(n.getMappedRange()),a=new ImageData(e,t);for(let l=0;l<t;l++)a.data.set(o.subarray(l*i,l*i+4*e),4*e*l);n.unmap(),n.destroy();const c=document.createElement("canvas");return c.width=e,c.height=t,c.getContext("2d").putImageData(a,0,0),c.toDataURL("image/png")}qstep=360/65535;outerMem=0;async init(e,t,i,n){if(this.qstep=i.qRange/65535,!("gpu"in navigator))throw new Error("WebGPU is not available in this browser.");const r=new URLSearchParams(location.search).get("gpu")==="compat",o=await navigator.gpu.requestAdapter({powerPreference:"high-performance",...r?{featureLevel:"compatibility"}:{}});if(!o)throw new Error("No WebGPU adapter found (GPU blocked or unsupported).");try{const x=o.info||{};this.adapterInfo=[x.vendor,x.architecture,x.device,x.description].filter(Boolean).join(" ")}catch{}const a=o.limits,c={maxStorageBufferBindingSize:Math.min(a.maxStorageBufferBindingSize,2**31-4),maxBufferSize:Math.min(a.maxBufferSize,2**31-4),maxComputeWorkgroupsPerDimension:a.maxComputeWorkgroupsPerDimension};for(const x of["maxStorageBuffersPerShaderStage","maxStorageBuffersInVertexStage","maxStorageBuffersInFragmentStage","maxStorageTexturesInFragmentStage"])typeof a[x]=="number"&&(c[x]=a[x]);this.device=await o.requestDevice({requiredLimits:c}),this.device.lost.then(x=>this.onLost(`GPU device lost: ${x.message}`)),this.device.addEventListener("uncapturederror",x=>console.error("WebGPU error:",x.error?.message)),this.limits={...c};const l=this.device.limits.maxStorageBufferBindingSize,u=e.beads.byteLength/16,p=e.st.byteLength/16;if(e.beads.byteLength>l||e.st.byteLength>l)throw new Error(`The structure library (${(e.beads.byteLength/1048576).toFixed(0)} MB) exceeds this GPU's storage buffer limit (${(l/1048576).toFixed(0)} MB).`);if(u>=2**26||p>=2**26)throw new Error(`Too many library beads (${u}) or spheres (${p}) for 26-bit draw-list offsets.`);if(t.G.length*4>l)throw new Error(`The cell geometry (${(t.G.length*4/1048576).toFixed(0)} MB) exceeds this GPU's storage buffer limit (${(l/1048576).toFixed(0)} MB).`);const f=x=>Math.min(x,Math.floor(l/16));let b=this.detail;b==="auto"&&(b=!!o.isFallbackAdapter||!!o.info?.isFallbackAdapter||/swiftshader|llvmpipe|software/i.test(this.adapterInfo)?"low":"medium");const m={low:4,medium:8,high:16}[b]??8;this.instPages=Math.floor(f(m*1024*1024)/X),this.detailUsed=`${b} (${(this.instPages*X/1048576).toFixed(0)} M)`,this.lipPages=Math.floor(f(8*1024*1024)/te),this.freePages=Math.floor(f(10*1024*1024)/te),this.capL0=Math.min(4*1024*1024,Math.floor(l/8)-2*1024*1024),this.capL1=2*1024*1024,this.capL2=Math.min(8*1024*1024,Math.floor(l/4)),this.capLip=this.lipPages*te,this.capFree=this.freePages*te,this.offscreen?this.format="rgba8unorm":(this.ctx=this.canvas.getContext("webgpu"),this.format=navigator.gpu.getPreferredCanvasFormat(),this.ctx.configure({device:this.device,format:this.format,alphaMode:"opaque",usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC}));const g=this.device,d=(x,T,P)=>g.createBuffer({size:Math.max(16,Math.ceil(x/16)*16),usage:T,label:P}),y=R.STORAGE|R.COPY_DST;this.uni=d(512,R.UNIFORM|R.COPY_DST,"uniforms"),this.inst=d(this.instPages*X*16,y,"instances"),this.pageOrg=d(this.instPages*16,y,"pageOrg"),this.typesBuf=d(e.typeInfo.byteLength,y,"types"),this.typeFlags=d(e.types.length*4,y,"typeFlags"),this.palette=d(wi*16,y,"palette"),this.beads=d(e.beads.byteLength,y,"beads"),this.modes=d(Math.max(16,e.modes.byteLength),y,"modes"),this.modeCap=e.modeCap,this.st=d(e.st.byteLength,y,"spheretree"),this.clusters=d(e.clusters.byteLength,y,"clusters"),g.queue.writeBuffer(this.typesBuf,0,e.typeInfo),g.queue.writeBuffer(this.palette,0,n),g.queue.writeBuffer(this.beads,0,e.beads),g.queue.writeBuffer(this.modes,0,e.modes),g.queue.writeBuffer(this.st,0,e.st),g.queue.writeBuffer(this.clusters,0,e.clusters),this.counters=d(32,R.STORAGE|R.COPY_DST|R.COPY_SRC,"counters"),this.list01=d((this.capL0+this.capL1)*8,R.STORAGE,"list01"),this.listL2=d(this.capL2*4,R.STORAGE,"listL2"),this.args=d(80,R.STORAGE|R.INDIRECT,"args"),this.cullParams=d(32,R.UNIFORM|R.COPY_DST,"cullParams"),this.caps=d(32,R.UNIFORM|R.COPY_DST,"caps"),g.queue.writeBuffer(this.caps,0,new Uint32Array([this.capL0,this.capL1,this.capL2,this.capLip,this.capFree,0,0,0])),this.lipPool=d(this.lipPages*te*16,y,"lipidPool"),this.lipPagesBuf=d(this.lipPages*16,y,"lipidPages"),this.lipList=d(this.capLip*4,R.STORAGE,"lipidList"),this.lipParams=d(16,R.UNIFORM|R.COPY_DST,"lipParams"),this.freePool=d(this.freePages*te*16,y,"freePool"),this.freePagesBuf=d(this.freePages*16,y,"freePages"),this.freeList=d(this.capFree*4,R.STORAGE,"freeList"),this.freeParams=d(16,R.UNIFORM|R.COPY_DST,"freeParams"),this.meshUni=d(256*(this.maxSlots+16),R.UNIFORM|R.COPY_DST,"meshUniforms"),this.tileState=d(i.dims[0]*i.dims[1]*i.dims[2]*4,y,"tileState"),this.pickBuf=g.createBuffer({size:16,usage:R.MAP_READ|R.COPY_DST}),this.pickParams=d(16,R.UNIFORM|R.COPY_DST,"pickParams"),this.pickOut=d(16,R.STORAGE|R.COPY_SRC,"pickOut"),this.statsBuf=g.createBuffer({size:32,usage:R.MAP_READ|R.COPY_DST}),this.trSph=d(32*1024,y,"tracers"),this.trSeg=d(48*4096,y,"tracerLines"),this.initFill(t,i),await this.initPipelines(t),this.resize()}setPalette(e){this.device.queue.writeBuffer(this.palette,0,e)}initFill(e,t){const i=this.device,n=e.K,r=e.G,o=e.PT.length,a=new ArrayBuffer(Math.max(1,o)*48),c=new Float32Array(a),l=new Uint32Array(a);for(let k=0;k<o;k++){for(let w=0;w<8;w++)c[12*k+w]=e.PQ[8*k+w];l[12*k+8]=e.PT[k],l[12*k+9]=e.PC[k]}const u=new Float32Array(Math.max(1,e.nPores)*8);for(let k=0;k<e.nPores;k++)for(let w=0;w<3;w++)u[8*k+w]=e.pores[6*k+w],u[8*k+4+w]=e.pores[6*k+3+w];const p=e.grid,f=p.primIdx.length,b=new Uint32Array(p.primOff.length+p.poreOff.length);b.set(p.primOff,0);for(let k=0;k<p.poreOff.length;k++)b[p.primOff.length+k]=p.poreOff[k]+f;const m=new Uint32Array(f+p.poreIdx.length+1);m.set(p.primIdx,0),m.set(p.poreIdx,f);let g=0,d=0;for(let k=0;k<e.nRow;k++){const w=r[e.tab+n.TH+n.MROW*k];w!==n.K_SMOOTH_UNION&&(w!==n.K_WALL&&d<32&&(g|=1<<d),d++)}const y=new ArrayBuffer(160),x=new Float32Array(y),T=new Uint32Array(y);x.set([...e.bbox.lo,0,...e.bbox.hi,0,...p.lo,p.n,...p.cs,e.nPores,...t.origin,t.tileNm,...t.min,0,...t.dims,0],0);const P=4294967295;T.set([e.nMem,e.domainMem>=0?e.domainMem:P,e.domainRows>>>0,e.nRow],28),T.set([e.nLab,e.exteriorCode>=0?e.exteriorCode:P,e.outsideCode>=0?e.outsideCode:P,g>>>0],32),T.set([e.tab,e.r0,e.data0,e.r0+n.RROW*e.nLab],36);const E=(k,w)=>{const C=i.createBuffer({size:Math.ceil(k.byteLength/16)*16+16,usage:w|R.COPY_DST});return i.queue.writeBuffer(C,0,k),C};this.fillBufs=[E(a,R.STORAGE),E(u,R.STORAGE),E(b,R.STORAGE),E(m,R.STORAGE),E(y,R.UNIFORM),E(e.gpuG(),R.STORAGE)]}async initPipelines(e){const t=this.device,i=(D,Z)=>({binding:D,visibility:Z,buffer:{type:"read-only-storage"}}),n=D=>({binding:D,visibility:U.COMPUTE,buffer:{type:"storage"}}),r=(D,Z,ae=!1)=>({binding:D,visibility:Z,buffer:{type:"uniform",hasDynamicOffset:ae}}),o=U.COMPUTE|U.VERTEX|U.FRAGMENT,a=U.COMPUTE|U.VERTEX,c=U.VERTEX|U.FRAGMENT,l=D=>t.createBindGroupLayout({entries:D});this.bgl.g0=l([r(0,o),i(1,a),i(2,a),i(3,a),i(4,a),i(5,o)]),this.bgl.cull=l([n(0),n(1),n(2),r(3,U.COMPUTE),i(4,U.COMPUTE)]),this.bgl.cullS=l([n(0),i(1,U.COMPUTE),i(2,U.COMPUTE),n(3),r(4,U.COMPUTE)]),this.bgl.fin=l([i(0,U.COMPUTE),n(1),r(2,U.COMPUTE)]),this.bgl.l0=l([i(0,U.VERTEX),i(1,U.VERTEX),i(2,U.VERTEX)]),this.bgl.l2=l([i(0,U.VERTEX)]),this.bgl.sph=l([i(0,U.VERTEX),i(1,U.VERTEX),i(2,U.VERTEX)]),this.bgl.mesh=l([r(0,c,!0)]),this.bgl.tr=l([i(0,U.VERTEX)]),this.bgl.fill=l([i(0,U.FRAGMENT),i(1,U.FRAGMENT),i(2,U.FRAGMENT),i(3,U.FRAGMENT),r(4,U.FRAGMENT),i(5,U.FRAGMENT),i(6,U.FRAGMENT)]),this.bgl.comp=l([{binding:0,visibility:U.FRAGMENT,texture:{sampleType:"unfilterable-float"}},{binding:1,visibility:U.FRAGMENT,texture:{sampleType:"uint"}},{binding:2,visibility:U.FRAGMENT,texture:{sampleType:"depth"}}]),this.bgl.pick=l([{binding:0,visibility:U.COMPUTE,texture:{sampleType:"uint"}},{binding:1,visibility:U.COMPUTE,texture:{sampleType:"depth"}},r(2,U.COMPUTE),n(3)]);const u=(...D)=>t.createPipelineLayout({bindGroupLayouts:D}),p=new URLSearchParams(location.search).get("gpu")==="compat",f=async(D,Z)=>{p&&(D=D.replace(/@interpolate\(flat\)/g,"@interpolate(flat, either)").replace(/textureLoad\(depthTex, ([a-z0-9]+), 0\)/g,"select(0.5, 0.5, $1.x == 0)").replace("var strength = u.misc.z;","var strength = 0.0;").replace("if (u.cut.x > 0.5 && cat != 0u && u.sel.w == 0u) {","if (false) {"));const ae=t.createShaderModule({code:D,label:Z}),ve=await ae.getCompilationInfo(),ne=ve.messages.filter(Ke=>Ke.type==="error");for(const Ke of ve.messages)(Ke.type==="error"?console.error:console.warn)(`[${Z}] ${Ke.lineNum}:${Ke.linePos} ${Ke.message}`);if(ne.length)throw new Error(`WGSL compile error in ${Z}: ${ne[0].lineNum}:${ne[0].linePos} ${ne[0].message}`);return ae},b=await f(Qi,"cull"),m=await f(Zi,"cullSpheres"),g=await f(Ji,"finalize"),d=await f(ts,"drawL0"),y=await f(is,"drawL1"),x=await f(ss,"drawL2"),T=await f(ns,"drawSpheres"),P=await f(as,"mesh"),E=await f(us(e.K),"fill"),k=await f(fs,"composite"),w=await f(ds,"pick"),C=await f(rs,"tracers"),h=await f(os,"lines"),M=(D,Z,ae)=>t.createComputePipelineAsync({layout:ae,compute:{module:D,entryPoint:Z}}),A=[{format:"rgba8unorm"},{format:"r32uint"}],S=(D="greater")=>({format:"depth32float",depthWriteEnabled:!0,depthCompare:D}),F=(D,Z,ae,ve,ne={})=>t.createRenderPipelineAsync({layout:ve,vertex:{module:D,entryPoint:Z,...ne.vertex?{buffers:ne.vertex.buffers}:{}},fragment:{module:D,entryPoint:ae,targets:A},primitive:{topology:"triangle-list",cullMode:"none"},depthStencil:ne.depthStencil??S()}),I=this.bgl.g0,[G,W,Y,le,Te,qe,Be,Ue,Ze,Je,et,tt,dt,ft]=await Promise.all([M(b,"cullInstances",u(I,this.bgl.cull)),M(m,"cullSpheres",u(I,this.bgl.cullS)),M(g,"main",u(this.bgl.fin)),F(d,"vsL0","fsMain",u(I,this.bgl.l0)),F(y,"vsL1","fsMain",u(I,this.bgl.l0)),F(x,"vsL2","fsMain",u(I,this.bgl.l2)),F(T,"vsLipid","fsMain",u(I,this.bgl.sph)),F(T,"vsFree","fsMain",u(I,this.bgl.sph)),F(P,"vsMesh","fsMesh",u(I,this.bgl.mesh),{vertex:{buffers:[{arrayStride:32,attributes:[{shaderLocation:0,offset:0,format:"float32x4"},{shaderLocation:1,offset:16,format:"float32x4"}]}]}}),F(E,"vsFill","fsFill",u(I,this.bgl.fill),{depthStencil:S("always")}),t.createRenderPipelineAsync({layout:u(I,this.bgl.comp),vertex:{module:k,entryPoint:"vsFull"},fragment:{module:k,entryPoint:"fsComposite",targets:[{format:this.format}]},primitive:{topology:"triangle-list"}}),M(w,"main",u(this.bgl.pick)),F(C,"vsTracer","fsMain",u(I,this.bgl.tr)),t.createRenderPipelineAsync({layout:u(I,this.bgl.tr),vertex:{module:h,entryPoint:"vsLine"},fragment:{module:h,entryPoint:"fsLine",targets:[{format:"rgba8unorm"},{format:"r32uint",writeMask:p?GPUColorWrite.ALL:0}]},primitive:{topology:"triangle-list",cullMode:"none"},depthStencil:{format:"depth32float",depthWriteEnabled:!1,depthCompare:"greater"}})]);Object.assign(this.pipes,{cull:G,cullS:W,fin:Y,l0:le,l1:Te,l2:qe,lip:Be,fre:Ue,mesh:Ze,fill:Je,comp:et,pick:tt,tr:dt,line:ft});const ce=(D,Z,ae=[])=>t.createBindGroup({layout:D,entries:Z.map((ve,ne)=>({binding:ne,resource:{buffer:ve,size:ae[ne]}}))});this.bg.g0=ce(I,[this.uni,this.inst,this.pageOrg,this.typesBuf,this.typeFlags,this.palette]),this.bg.cull=ce(this.bgl.cull,[this.counters,this.list01,this.listL2,this.cullParams,this.clusters]),this.bg.cullLip=ce(this.bgl.cullS,[this.counters,this.lipPool,this.lipPagesBuf,this.lipList,this.lipParams]),this.bg.cullFree=ce(this.bgl.cullS,[this.counters,this.freePool,this.freePagesBuf,this.freeList,this.freeParams]),this.bg.fin=ce(this.bgl.fin,[this.counters,this.args,this.caps]),this.bg.l0=ce(this.bgl.l0,[this.beads,this.list01,this.modes]),this.bg.l1=ce(this.bgl.l0,[this.st,this.list01,this.modes]),this.bg.l2=ce(this.bgl.l2,[this.listL2]),this.bg.lip=ce(this.bgl.sph,[this.lipPool,this.lipPagesBuf,this.lipList]),this.bg.fre=ce(this.bgl.sph,[this.freePool,this.freePagesBuf,this.freeList]),this.bg.mesh=t.createBindGroup({layout:this.bgl.mesh,entries:[{binding:0,resource:{buffer:this.meshUni,size:16}}]});const Me=this.fillBufs;this.bg.fill=ce(this.bgl.fill,[Me[0],Me[1],Me[2],Me[3],Me[4],this.tileState,Me[5]]),this.trBindGroups()}trBindGroups(){this.bg.tr=this.device.createBindGroup({layout:this.bgl.tr,entries:[{binding:0,resource:{buffer:this.trSph}}]}),this.bg.line=this.device.createBindGroup({layout:this.bgl.tr,entries:[{binding:0,resource:{buffer:this.trSeg}}]})}setTracers(e,t,i,n){const r=this.device,o=(l,u)=>l.size>=u?l:(l.destroy(),r.createBuffer({size:Math.ceil(u*1.5/16)*16,usage:R.STORAGE|R.COPY_DST,label:l.label})),a=this.trSph,c=this.trSeg;this.trSph=o(a,t*32),this.trSeg=o(c,n*48),(a!==this.trSph||c!==this.trSeg)&&this.trBindGroups(),t&&r.queue.writeBuffer(this.trSph,0,e,0,t*8),n&&r.queue.writeBuffer(this.trSeg,0,i,0,n*12),this.nTrSph=t,this.nTrSeg=n}resize(e=1){const t=Math.min(window.devicePixelRatio||1,2)*e,i=Math.max(1,Math.floor(this.canvas.clientWidth*t)),n=Math.max(1,Math.floor(this.canvas.clientHeight*t));if(i===this.width&&n===this.height&&this.colorTex)return;this.canvas.width=i,this.canvas.height=n,this.width=i,this.height=n,this.colorTex?.destroy(),this.idTex?.destroy(),this.depthTex?.destroy(),this.offTex?.destroy();const r=GPUTextureUsage;this.offscreen&&(this.offTex=this.device.createTexture({size:[i,n],format:"rgba8unorm",usage:r.RENDER_ATTACHMENT|r.COPY_SRC})),this.colorTex=this.device.createTexture({size:[i,n],format:"rgba8unorm",usage:r.RENDER_ATTACHMENT|r.TEXTURE_BINDING}),this.idTex=this.device.createTexture({size:[i,n],format:"r32uint",usage:r.RENDER_ATTACHMENT|r.TEXTURE_BINDING|r.COPY_SRC}),this.depthTex=this.device.createTexture({size:[i,n],format:"depth32float",usage:r.RENDER_ATTACHMENT|r.TEXTURE_BINDING|r.COPY_SRC}),this.bg.comp=this.device.createBindGroup({layout:this.bgl.comp,entries:[{binding:0,resource:this.colorTex.createView()},{binding:1,resource:this.idTex.createView()},{binding:2,resource:this.depthTex.createView()}]}),this.bg.pick=this.device.createBindGroup({layout:this.bgl.pick,entries:[{binding:0,resource:this.idTex.createView()},{binding:1,resource:this.depthTex.createView()},{binding:2,resource:{buffer:this.pickParams}},{binding:3,resource:{buffer:this.pickOut}}]})}writeUniforms(e,t){const i=this.width/this.height,n=e.viewRot(),r=e.proj(i),o=hs(r,n),a=ps(o),c=e.eye,l=new ArrayBuffer(512),u=new Float32Array(l),p=new Uint32Array(l),f=t.memColors&&!t.organelle;u.set(r,0),u.set(n,16),u.set(a,32);const b=e.pxPerNmAtUnit(this.height);u.set([c[0],c[1],c[2],b],48);const m=[t.plane[0],t.plane[1],t.plane[2]];u.set([m[0],m[1],m[2],t.plane[3]],52);const g=[n[0]*m[0]+n[4]*m[1]+n[8]*m[2],n[1]*m[0]+n[5]*m[1]+n[9]*m[2],n[2]*m[0]+n[6]*m[1]+n[10]*m[2]];u.set([g[0],g[1],g[2],V(m,c)-t.plane[3]],56),u.set([t.cutOn&&!f?1:0,t.slab,Math.min(400,Math.max(20,t.slab)),performance.now()/1e3],60),u.set([t.l0px,t.l1px,t.minpx,.6],64),u.set([this.width,this.height,1/this.width,1/this.height],68),u.set(e.frustum(i),72),p.set([t.colorMode,t.extCull?1:0,t.freeHide,t.highlight],96),p.set([t.selId>>>0,0,t.shaded?1:0,t.organelle?1:0],100),u.set([this.qstep,.8,t.outline,Math.min(window.devicePixelRatio||1,2)*t.renderScale],104),u.set([0,this.outerMem,0,e.near()],108),p.set([this.capL0,Math.round(t.motion*1e3),Math.round(this.modeCap*1e3),f?1:0],112),this.device.queue.writeBuffer(this.uni,0,l,0,464)}frame(e,t,i,n){const r=this.device;this.writeUniforms(e,t);const o=r.createCommandEncoder();o.clearBuffer(this.counters);const a=t.memColors&&!t.organelle,c=!t.organelle&&!a&&!Qt.has("nomol");if(c){const m=o.beginComputePass();m.setBindGroup(0,this.bg.g0);const g=(d,y,x)=>{const T=Math.ceil(d/64),P=Math.min(T,65535),E=Math.ceil(T/P);return r.queue.writeBuffer(y,0,x(P*64)),[P,E]};if(this.usedInstPages>0){const[d,y]=g(this.usedInstPages*X,this.cullParams,x=>new Uint32Array([this.usedInstPages,x,this.capL0,this.capL1,this.capL2,this.capLip,this.capFree,0]).buffer);m.setPipeline(this.pipes.cull),m.setBindGroup(1,this.bg.cull),m.dispatchWorkgroups(d,y)}if(this.usedLipPages>0&&t.showLipids){const[d,y]=g(this.usedLipPages*te,this.lipParams,x=>new Uint32Array([this.usedLipPages,x,this.capLip,1]).buffer);m.setPipeline(this.pipes.cullS),m.setBindGroup(1,this.bg.cullLip),m.dispatchWorkgroups(d,y)}if(this.usedFreePages>0){const[d,y]=g(this.usedFreePages*te,this.freeParams,x=>new Uint32Array([this.usedFreePages,x,this.capFree,0]).buffer);m.setPipeline(this.pipes.cullS),m.setBindGroup(1,this.bg.cullFree),m.dispatchWorkgroups(d,y)}m.setPipeline(this.pipes.fin),m.setBindGroup(0,this.bg.fin),m.dispatchWorkgroups(1),m.end()}const l=o.beginRenderPass({colorAttachments:[{view:this.colorTex.createView(),loadOp:"clear",storeOp:"store",clearValue:{r:.965,g:.945,b:.906,a:1}},{view:this.idTex.createView(),loadOp:"clear",storeOp:"store",clearValue:{r:0,g:0,b:0,a:0}}],depthStencilAttachment:{view:this.depthTex.createView(),depthLoadOp:"clear",depthStoreOp:"store",depthClearValue:0}});if(l.setBindGroup(0,this.bg.g0),Qt.has("nofill")||(l.setPipeline(this.pipes.fill),l.setBindGroup(1,this.bg.fill),l.draw(3)),t.organelle||a){l.setPipeline(this.pipes.mesh);const m=this.maxSlots;r.queue.writeBuffer(this.meshUni,m*256,new Uint32Array([0,t.organelle?1:3,0,0]));for(const g of this.organelleMeshes)l.setBindGroup(1,this.bg.mesh,[m*256]),l.setVertexBuffer(0,g.vb),l.setIndexBuffer(g.ib,"uint32"),l.drawIndexed(g.nIdx,1)}else if(t.showMeshes&&i.length){l.setPipeline(this.pipes.mesh);for(const m of i)l.setBindGroup(1,this.bg.mesh,[m.slot*256]),l.setVertexBuffer(0,m.vb),l.setIndexBuffer(m.ib,"uint32"),l.drawIndexed(m.nIdx,2)}c&&(l.setPipeline(this.pipes.l2),l.setBindGroup(1,this.bg.l2),l.drawIndirect(this.args,32),l.setPipeline(this.pipes.l1),l.setBindGroup(1,this.bg.l1),l.drawIndirect(this.args,16),l.setPipeline(this.pipes.l0),l.setBindGroup(1,this.bg.l0),l.drawIndirect(this.args,0),t.showLipids&&(l.setPipeline(this.pipes.lip),l.setBindGroup(1,this.bg.lip),l.drawIndirect(this.args,48)),l.setPipeline(this.pipes.fre),l.setBindGroup(1,this.bg.fre),l.drawIndirect(this.args,64),this.nTrSph&&(l.setPipeline(this.pipes.tr),l.setBindGroup(1,this.bg.tr),l.draw(6,this.nTrSph)),this.nTrSeg&&(l.setPipeline(this.pipes.line),l.setBindGroup(1,this.bg.line),l.draw(6,this.nTrSeg))),l.end();const u=this.offscreen?this.offTex:this.ctx.getCurrentTexture(),p=o.beginRenderPass({colorAttachments:[{view:u.createView(),loadOp:"clear",storeOp:"store",clearValue:{r:1,g:1,b:1,a:1}}]});p.setPipeline(this.pipes.comp),p.setBindGroup(0,this.bg.g0),p.setBindGroup(1,this.bg.comp),p.draw(3),p.end();let f=null;if(this.pickQueue.length&&!this.pickBusy){f=this.pickQueue.shift();const m=Math.max(0,Math.min(this.width-1,Math.floor(f.x))),g=Math.max(0,Math.min(this.height-1,Math.floor(f.y)));r.queue.writeBuffer(this.pickParams,0,new Uint32Array([m,g,0,0]));const d=o.beginComputePass();d.setPipeline(this.pipes.pick),d.setBindGroup(0,this.bg.pick),d.dispatchWorkgroups(1),d.end(),o.copyBufferToBuffer(this.pickOut,0,this.pickBuf,0,16)}let b=!1;if(n&&!this.statsBusy&&c&&(o.copyBufferToBuffer(this.counters,0,this.statsBuf,0,32),b=!0),r.queue.submit([o.finish()]),f){this.pickBusy=!0;const m=f;this.pickBuf.mapAsync(GPUMapMode.READ).then(()=>{const g=this.pickBuf.getMappedRange(0,8),d=new Uint32Array(g)[0],y=new Float32Array(g)[1];this.pickBuf.unmap(),this.pickBusy=!1,m.resolve({id:d>>>0,depth:y})}).catch(()=>{this.pickBusy=!1})}b&&(this.statsBusy=!0,this.statsBuf.mapAsync(GPUMapMode.READ).then(()=>{const m=new Uint32Array(this.statsBuf.getMappedRange());this.stats={l0:m[0],l1:m[1],l2:m[2],lip:m[3],fre:m[4],ninst:m[5]},this.statsBuf.unmap(),this.statsBusy=!1}).catch(()=>{this.statsBusy=!1}))}pick(e,t,i=!0){return new Promise(n=>{const r={x:e,y:t,resolve:n};i?this.pickQueue.unshift(r):this.pickQueue.push(r)})}setMeshSlot(e,t){const i=new ArrayBuffer(16),n=new Uint32Array(i),r=new Float32Array(i);n[0]=e,n[1]=t?2:0,r[2]=t?-1:-1.9,r[3]=t?1:1.9,this.device.queue.writeBuffer(this.meshUni,e*256,i)}uploadOrganelleMeshes(e){const t=this.device,i=new Uint32Array(e,0,1)[0],n=new Uint32Array(e,4,i*3);let r=4+i*12;for(const a of this.organelleMeshes)a.vb.destroy(),a.ib.destroy();this.organelleMeshes=[];let o=-1;for(let a=0;a<i;a++){const c=n[3*a],l=n[3*a+1],u=n[3*a+2],p=new Float32Array(e.slice(r,r+l*12));r+=l*12;const f=new Uint32Array(e.slice(r,r+u*12));r+=u*12;const b=new Float32Array(l*3);let m=1/0,g=-1/0;for(let P=0;P<l;P++)m=Math.min(m,p[3*P]),g=Math.max(g,p[3*P]);g-m>o&&(o=g-m,this.outerMem=c);for(let P=0;P<u;P++){const E=f[3*P],k=f[3*P+1],w=f[3*P+2],C=p[3*k]-p[3*E],h=p[3*k+1]-p[3*E+1],M=p[3*k+2]-p[3*E+2],A=p[3*w]-p[3*E],S=p[3*w+1]-p[3*E+1],F=p[3*w+2]-p[3*E+2],I=h*F-M*S,G=M*A-C*F,W=C*S-h*A;for(const Y of[E,k,w])b[3*Y]+=I,b[3*Y+1]+=G,b[3*Y+2]+=W}const d=new Float32Array(l*8),y=new Uint32Array(d.buffer);for(let P=0;P<l;P++){const E=Math.hypot(b[3*P],b[3*P+1],b[3*P+2])||1;d[8*P]=p[3*P],d[8*P+1]=p[3*P+1],d[8*P+2]=p[3*P+2],y[8*P+3]=c,d[8*P+4]=b[3*P]/E,d[8*P+5]=b[3*P+1]/E,d[8*P+6]=b[3*P+2]/E}const x=t.createBuffer({size:d.byteLength,usage:R.VERTEX|R.COPY_DST});t.queue.writeBuffer(x,0,d);const T=t.createBuffer({size:Math.ceil(f.byteLength/4)*4,usage:R.INDEX|R.COPY_DST});t.queue.writeBuffer(T,0,f),this.organelleMeshes.push({vb:x,ib:T,nIdx:u*3,mem:c})}}gpuMemoryMB(){return[this.inst,this.pageOrg,this.beads,this.st,this.clusters,this.list01,this.listL2,this.lipPool,this.lipList,this.freePool,this.freeList,this.meshUni].reduce((t,i)=>t+i.size,0)/1048576+this.width*this.height*12/1048576}}class Fs{target=[0,0,0];dist=3e3;fwd=[0,0,-1];up=[0,1,0];fovy=35*Math.PI/180;minDist=1.5;maxDist=25e3;anim=null;get right(){return J(Ee(this.fwd,this.up))}get eye(){return be(this.target,B(this.fwd,this.dist))}orthonormalize(){this.fwd=J(this.fwd);const e=J(Ee(this.fwd,this.up));this.up=J(Ee(e,this.fwd))}orbit(e,t){const i=this.right;this.fwd=at(this.fwd,this.up,-e),this.fwd=at(this.fwd,i,-t),this.up=at(this.up,i,-t),this.orthonormalize()}roll(e){this.up=at(this.up,this.fwd,e),this.orthonormalize()}pan(e,t,i){const n=1/i;this.target=N(this.target,N(B(this.right,-e*n),B(this.up,t*n)))}zoom(e){this.dist=Math.min(this.maxDist,Math.max(this.minDist,this.dist*e))}fly(e){this.target=N(this.target,e)}pxPerNmAtUnit(e){return e/(2*Math.tan(this.fovy/2))}distForWidth(e,t){return e/(2*Math.tan(this.fovy/2)*Math.min(t,1))}near(){return Math.min(5,Math.max(.02,this.dist*.004))}viewRot(){const e=this.right,t=this.up,i=this.fwd,n=new Float32Array(16);return n[0]=e[0],n[4]=e[1],n[8]=e[2],n[1]=t[0],n[5]=t[1],n[9]=t[2],n[2]=-i[0],n[6]=-i[1],n[10]=-i[2],n[15]=1,n}proj(e){const t=1/Math.tan(this.fovy/2),i=new Float32Array(16);return i[0]=t/e,i[5]=t,i[11]=-1,i[14]=this.near(),i}frustum(e){const t=Math.tan(this.fovy/2),i=t*e,n=this.right,r=this.up,o=this.fwd,a=(l,u=0)=>{const p=J(l);return[p[0],p[1],p[2],u]},c=[...a(N(n,B(o,i))),...a(N(B(n,-1),B(o,i))),...a(N(r,B(o,t))),...a(N(B(r,-1),B(o,t))),o[0],o[1],o[2],-this.near(),0,0,0,1];return new Float32Array(c)}ray(e,t,i){const n=Math.tan(this.fovy/2),r=n*i,o=(e*2-1)*r,a=(1-t*2)*n;return J(N(this.fwd,N(B(this.right,o),B(this.up,a))))}state(){return{target:[...this.target],dist:this.dist,fwd:[...this.fwd],up:[...this.up]}}set(e){this.target=[...e.target],this.dist=e.dist,this.fwd=[...e.fwd],this.up=[...e.up],this.orthonormalize()}flyTo(e,t=1800,i,n){this.anim={t0:performance.now(),dur:t,a:this.state(),b:e,onDone:i,onStep:n}}step(e){if(!this.anim)return!1;const t=this.anim;let i=Math.min(1,(e-t.t0)/t.dur);const n=ms(i),r=Math.log(t.a.dist),o=Math.log(t.b.dist),a=Math.hypot(...be(t.b.target,t.a.target)),c=Math.log(Math.max(t.a.dist,t.b.dist,a*1.2)),l=Math.max(0,c-Math.max(r,o)),u=r+(o-r)*n+l*Math.sin(Math.PI*n);this.target=Ot(t.a.target,t.b.target,n),this.dist=Math.exp(u),this.fwd=Is(t.a.fwd,t.b.fwd,n);let p=t.a.up;return this.up=J(Ot(p,t.b.up,n)),Math.abs(V(this.up,this.fwd))>.98&&(this.up=J(Ee(Ee(this.fwd,t.b.up),this.fwd))),this.orthonormalize(),t.onStep?.(n),i>=1&&(this.anim=null,t.onDone?.()),!0}}function Is(s,e,t){const i=Math.max(-1,Math.min(1,V(s,e))),n=Math.acos(i);if(n<1e-4)return J(Ot(s,e,t));if(n>Math.PI-.001){const o=J(Ee(s,Math.abs(s[0])<.9?[1,0,0]:[0,1,0]));return at(s,o,Math.PI*t)}const r=Math.sin(n);return J(N(B(s,Math.sin((1-t)*n)/r),B(e,Math.sin(t*n)/r)))}const Si='let et="",Nt="",ne={},wt=200,O=80,q=360/65535,yt=[0,0,0],Mt={4:.005,5:.01,6:.005},Pt,At,Qt,Y=null,Ct=null,Ot=null,dt=null,gt=[],Vt=[],Yt=new Uint8Array(256);const he=48,ue=.70710678,P=new Map,_=new Map;let ct=0,re=400*1048576;function we(e,t){const n=_.get(e);for(n&&(ct-=n.byteLength,_.delete(e)),_.set(e,t),ct+=t.byteLength;ct>re&&_.size>1;){const r=_.keys().next().value;ct-=_.get(r).byteLength,_.delete(r)}}const bt=()=>Nt?`?v=${encodeURIComponent(Nt)}`:"";async function ye(e){const t=ne[e];if(!t){const a=await nt(et+e+bt());if(!a.ok)throw new Error(`HTTP ${a.status} ${e}`);return jt(await a.arrayBuffer())}const n=[];let r=0;for(let a=0;a<t;a++){const i=await nt(`${et}${e}.${String(a).padStart(3,"0")}${bt()}`);if(!i.ok)throw new Error(`HTTP ${i.status} ${e}.${a}`);const l=await i.arrayBuffer();n.push(l),r+=l.byteLength}const s=new Uint8Array(r);let o=0;for(const a of n)s.set(new Uint8Array(a),o),o+=a.byteLength;return jt(s.buffer)}const B=new Map,se=3;let Wt=!0;function de(e){let t=B.get(e);if(!t)for(t=nt(et+e+bt()).then(n=>{if(!n.ok)throw new Error(`HTTP ${n.status} ${e}`);return n.arrayBuffer()}),t.catch(()=>B.delete(e)),B.set(e,t);B.size>se;)B.delete(B.keys().next().value);return t}const ft=new Map,pe=1200*1e3,Me=e=>new Promise(t=>setTimeout(t,e));async function nt(e,t){for(let n=0;;n++){const r=await fetch(e,t);if(r.status!==429&&r.status!==503||n>=4)return r;const s=Number(r.headers.get("retry-after"));await Me(s>0?Math.min(s,30)*1e3:1e3*2**n)}}const ht=new Map;async function Ae(e,t,n){const r={headers:{Range:`bytes=${t}-${t+n-1}`}},s=ht.get(e);s&&!ft.has(e)&&await s.catch(()=>null);const o=ft.get(e);if(o&&performance.now()-o.t<pe){const l=await nt(o.url,r);if(l.ok)return l;ft.delete(e)}const a=nt(et+e+bt(),r);ht.has(e)||(ht.set(e,a),a.finally(()=>ht.delete(e)).catch(()=>null));const i=await a;return i.status===206&&i.redirected&&i.url&&ft.set(e,{url:i.url,t:performance.now()}),i}async function ge(e){const{path:t,off:n,n:r}=e.shard,s=B.get(t);if(s)return(await s).slice(n,n+r);if(Wt){let o=null;try{o=await Ae(t,n,r)}catch(a){console.warn("ranged fetch failed, using whole shards",a),Wt=!1}if(o){if(o.status===206)return await o.arrayBuffer();if(!o.ok)throw new Error(`HTTP ${o.status} ${t}`);const a=o.arrayBuffer();for(B.set(t,a);B.size>se;)B.delete(B.keys().next().value);return(await a).slice(n,n+r)}}return(await de(t)).slice(n,n+r)}async function jt(e){const t=new Uint8Array(e,0,Math.min(2,e.byteLength));return t[0]===31&&t[1]===139?await new Response(new Blob([e]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer():e}async function Zt(e,t){let n=P.get(e.idx);if(n)return P.delete(e.idx),P.set(e.idx,n),n;let r=_.get(e.idx);for(r?(_.delete(e.idx),_.set(e.idx,r)):(r=await ge(e),t&&(t.fetched=r.byteLength),we(e.idx,r)),n=Le(await jt(r),e),P.set(e.idx,n);P.size>he;)P.delete(P.keys().next().value);return n}const be=e=>(Math.imul(e+1,2654435761)>>>0)/4294967296;function me(e,t,n=1){if(!t&&n>=1)return{inst:e.inst.slice(),free:e.free.slice(),ib:e.tris.slice()};const[r,s,o]=t?t.n:[0,0,0],a=t?t.lo:-1/0,i=t?t.hi:1/0,l=e.lo,c=e.inst,g=c.length/4,f=new Uint32Array(c.length);let y=0;const b=l[0]-O,p=l[1]-O,d=l[2]-O;for(let w=0;w<g;w++){if(n<1&&be(w)>=n)continue;const x=c[4*w+1],m=c[4*w+2];if(t){const I=r*(b+(x&65535)*q)+s*(p+(x>>>16)*q)+o*(d+(m&65535)*q),L=Qt[c[4*w]&65535];if(I+L<a||I-L>i)continue}f[4*y]=c[4*w],f[4*y+1]=x,f[4*y+2]=m,f[4*y+3]=c[4*w+3],y++}if(!t)return{inst:f.slice(0,4*y),free:e.free.slice(),ib:e.tris.slice()};const h=e.free,A=h.length/4,k=new Float32Array(h.length);let U=0;for(let w=0;w<A;w++){const x=r*h[4*w]+s*h[4*w+1]+o*h[4*w+2];x>=t.lo-1.5&&x<=t.hi+1.5&&(k.set(h.subarray(4*w,4*w+4),4*U),U++)}const T=e.verts,S=e.tris,u=S.length/3,M=new Uint32Array(S.length);let E=0;const v=w=>r*T[3*w]+s*T[3*w+1]+o*T[3*w+2];for(let w=0;w<u;w++){const x=v(S[3*w]),m=v(S[3*w+1]),I=v(S[3*w+2]);Math.max(x,m,I)>=t.lo-1&&Math.min(x,m,I)<=t.hi+1&&(M[3*E]=S[3*w],M[3*E+1]=S[3*w+1],M[3*E+2]=S[3*w+2],E++)}return{inst:f.slice(0,4*y),free:k.slice(0,4*U),ib:M.slice(0,3*E)}}const Jt=["PI","PE","PC","SM","PS","sterol","other"];function oe(e){const t=Jt.map(()=>0);if(e)for(const[s,o]of Object.entries(e)){if(typeof o!="number")continue;const a=Jt.indexOf(s);t[a>=0?a:6]+=o}t[5]=0;const n=t.reduce((s,o)=>s+o,0)||1;let r=0;return t.map(s=>r+=s/n)}async function xe(e){et=e.base,Nt=e.ver??"",ne=e.split??{},wt=e.tileNm,O=e.qOrg,q=e.qRange/65535,yt=e.origin,e.polyQ&&(Mt={...Mt,...e.polyQ}),e.rawBudgetMB&&(re=e.rawBudgetMB*1048576),dt=e.libTag??null;const t=e.types,n=t.length;Pt=new Uint32Array(n),At=new Uint32Array(n),Qt=new Float32Array(n);for(let s=0;s<n;s++)Pt[s]=t[s].bo,At[s]=t[s].nb,Qt[s]=t[s].br;const r=e.lipids??{};gt=[],Vt=[];for(const s of e.membranes??[]){gt[s.code]=oe(r[s.name]??r.default);const o=String(s.leaflets??"bilayer").toLowerCase();Vt[s.code]=o==="none"?[]:o.startsWith("mono")||o==="1"?[1]:[-1,1]}e.beadQ!==void 0&&(pt=e.beadQ),Yt=new Uint8Array(256);for(const s of e.maskRegions??[])s>=0&&s<256&&(Yt[s]=1)}let pt=.005;function ke(){return Ct||(Ct=(async()=>{const e=await ye("library/beads.bin"),t=new Int16Array(e),n=e.byteLength/8;Y=new Float32Array(n*3);for(let r=0;r<n;r++)Y[3*r]=t[4*r]*pt,Y[3*r+1]=t[4*r+1]*pt,Y[3*r+2]=t[4*r+2]*pt})()),Ct}const Ue=844383065,Te=1,ve=2,Se=3,Dt=4,$e=5,Ee=6,Ie=7,qt=e=>e+3&-4;function te(e,t,n,r,s,o,a){const i=new Uint32Array(e.slice(t,t+4*n));t+=4*n;let l=0;for(let d=0;d<n;d++)l+=i[d];const c=new Int32Array(e.slice(t,t+12*n));t+=12*n;const g=new Int8Array(e,t,Math.max(0,3*(l-n))),f=new Float32Array(4*l),y=new Uint32Array(f.buffer);let b=0,p=0;for(let d=0;d<n;d++){let h=c[3*d],A=c[3*d+1],k=c[3*d+2];for(let U=0;U<i[d];U++)U>0&&(h+=g[3*b],A+=g[3*b+1],k+=g[3*b+2],b++),f[4*p]=r[0]+h*s,f[4*p+1]=r[1]+A*s,f[4*p+2]=r[2]+k*s,y[4*p+3]=((a?a[d]&15:o)|(d&32767)<<4)>>>0,p++}return f}function ee(e,t){const n=new Uint32Array(e.length),r=e.length/4,s=t.length/2;for(let o=0;o<r;o++){const a=e[4*o],i=a&65535,l=i<s?t[2*i]:0,c=i<s?t[2*i+1]&65535:0;n[4*o]=(l&65535|Math.min(c,255)<<16|(a>>>16&63)<<24|a>>>30<<30)>>>0,n[4*o+1]=e[4*o+1],n[4*o+2]=e[4*o+2],n[4*o+3]=e[4*o+3]}return n}function Le(e,t){const n=new Uint32Array(e,0,32);if(n[0]!==Ue)throw new Error(`tile ${t.ix},${t.iy},${t.iz}: not YCT2 (magic ${n[0].toString(16)})`);if(n[1]>>>16!==2)throw new Error(`tile format major ${n[1]>>>16}: this viewer reads YCT2 2.x`);if(dt!==null&&n[14]!==0&&n[14]!==dt)throw new Error(`tile ${t.ix},${t.iy},${t.iz}: library tag ${n[14]} != ${dt} (tile and library of different builds)`);const r=new Int32Array(e,8,3),s=[yt[0]+r[0]*wt,yt[1]+r[1]*wt,yt[2]+r[2]*wt],o=n[12],a=n[13];let i=new Uint32Array(0),l=new Uint32Array(0),c=new Uint32Array(0);const g=[];let f=new Float32Array(0),y=new Uint32Array(0),b=new Uint16Array(0);const p=new Uint32Array(e,128,4*o),d=[];for(let u=0;u<o;u++)d.push([p[4*u],p[4*u+1],p[4*u+2],p[4*u+3]]);for(const[u,M,E,v]of d)if(u===Te)i=new Uint32Array(e.slice(M,M+8*v));else if(u===ve)l=new Uint32Array(e.slice(M,M+16*v));else if(u===Se)c=new Uint32Array(e.slice(M,M+16*v));else if(u===Dt||u===$e)g.push(te(e,M,v,s,Mt[u],u===Dt?0:1,null));else if(u===Ee){const w=new Uint16Array(e.slice(M,M+2*v));g.push(te(e,M+qt(2*v),v,s,Mt[u],0,w))}else if(u===Ie){const w=t.nVert,x=t.nTri;let m=M;const I=new Uint16Array(e.slice(m,m+6*w));m+=qt(6*w),f=new Float32Array(3*w);for(let L=0;L<w;L++)for(let z=0;z<3;z++)f[3*L+z]=s[z]-O+I[3*L+z]*q;a&1?(y=new Uint32Array(e.slice(m,m+12*x)),m+=12*x):(y=Uint32Array.from(new Uint16Array(e.slice(m,m+6*x))),m+=qt(6*x)),b=new Uint16Array(e.slice(m,m+2*x))}l=ee(l,i),c=ee(c,i);let h=0;for(const u of g)h+=u.length;const A=new Float32Array(h);{let u=0;for(const M of g)A.set(M,u),u+=M.length}const k=f.length/3,U=y.length/3,T=new Float32Array(k*3),S=new Uint16Array(k);for(let u=0;u<U;u++){const M=y[3*u],E=y[3*u+1],v=y[3*u+2],w=f[3*E]-f[3*M],x=f[3*E+1]-f[3*M+1],m=f[3*E+2]-f[3*M+2],I=f[3*v]-f[3*M],L=f[3*v+1]-f[3*M+1],z=f[3*v+2]-f[3*M+2],j=x*z-m*L,R=m*I-w*z,G=w*L-x*I;for(const C of[M,E,v])T[3*C]+=j,T[3*C+1]+=R,T[3*C+2]+=G,S[C]=b[u]}for(let u=0;u<k;u++){const M=Math.hypot(T[3*u],T[3*u+1],T[3*u+2])||1;T[3*u]/=M,T[3*u+1]/=M,T[3*u+2]/=M}return{lo:s,inst:l,ghost:c,free:A,verts:f,normals:T,tris:y,fmem:b,vmem:S}}const Ht=e=>(e<<16>>16)/32767*ue;function ze(e,t,n,r){const s=e[4*t],o=e[4*t+1],a=e[4*t+2],i=e[4*t+3];r[0]=n[0]-O+(o&65535)*q,r[1]=n[1]-O+(o>>>16)*q,r[2]=n[2]-O+(a&65535)*q;const l=Ht(a>>>16),c=Ht(i&65535),g=Ht(i>>>16),f=Math.sqrt(Math.max(0,1-l*l-c*c-g*g)),y=s>>>30,b=y===0?[f,l,c,g]:y===1?[l,f,c,g]:y===2?[l,c,f,g]:[l,c,g,f],[p,d,h,A]=b;return r[3]=p*p+d*d-h*h-A*A,r[4]=2*(d*h-p*A),r[5]=2*(d*A+p*h),r[6]=2*(d*h+p*A),r[7]=p*p-d*d+h*h-A*A,r[8]=2*(h*A-p*d),r[9]=2*(d*A-p*h),r[10]=2*(h*A+p*d),r[11]=p*p-d*d-h*h+A*A,{type:s&65535,region:s>>>16&255,flags:s>>>24&63}}class Be{h;tbl;mask;start;pts;inst;constructor(t,n,r,s){this.h=s;let o=1;for(;o<r*2;)o<<=1;o=Math.max(o,1024),this.tbl=o,this.mask=o-1;const a=new Uint32Array(r),i=new Uint32Array(o+1);for(let c=0;c<r;c++)a[c]=this.k(Math.floor(t[3*c]/s),Math.floor(t[3*c+1]/s),Math.floor(t[3*c+2]/s)),i[a[c]+1]++;for(let c=0;c<o;c++)i[c+1]+=i[c];this.start=i.slice(),this.pts=new Float32Array(r*3),this.inst=new Int32Array(r);const l=i.slice(0,o);for(let c=0;c<r;c++){const g=l[a[c]]++;this.pts[3*g]=t[3*c],this.pts[3*g+1]=t[3*c+1],this.pts[3*g+2]=t[3*c+2],this.inst[g]=n[c]}}k(t,n,r){return(Math.imul(t,73856093)^Math.imul(n,19349663)^Math.imul(r,83492791))&this.mask}near(t,n,r,s,o=-1){const a=this.h,i=Math.floor(t/a),l=Math.floor(n/a),c=Math.floor(r/a),g=s*s;for(let f=-1;f<=1;f++)for(let y=-1;y<=1;y++)for(let b=-1;b<=1;b++){const p=this.k(i+f,l+y,c+b);for(let d=this.start[p],h=this.start[p+1];d<h;d++){const A=this.pts[3*d]-t,k=this.pts[3*d+1]-n,U=this.pts[3*d+2]-r;if(A*A+k*k+U*U<g&&this.inst[d]!==o)return!0}}return!1}}function Fe(e){let t=0;const n=new Float64Array(12),r=Y;for(const i of e)t+=At[i.w[4*i.i]&65535];const s=new Float32Array(t*3),o=new Int32Array(t);let a=0;for(const i of e){const{type:l}=ze(i.w,i.i,i.lo,n),c=Pt[l],g=At[l];for(let f=0;f<g;f++){const y=r[3*(c+f)],b=r[3*(c+f)+1],p=r[3*(c+f)+2];s[3*a]=n[0]+n[3]*y+n[4]*b+n[5]*p,s[3*a+1]=n[1]+n[6]*y+n[7]*b+n[8]*p,s[3*a+2]=n[2]+n[9]*y+n[10]*b+n[11]*p,o[a]=i.id,a++}}return{xyz:s,owner:o,n:t}}function _e(e){let t=e>>>0;return()=>{t=t+1831565813>>>0;let n=t;return n=Math.imul(n^n>>>15,n|1),n^=n+Math.imul(n^n>>>7,n|61),((n^n>>>14)>>>0)/4294967296}}const Ce=(e,t,n)=>{let r=Math.imul(e^2654435769,2246822507)^Math.imul(t+1663821227,3266489909)^Math.imul(n+668265263,374761393);return r^=r>>>16,r=Math.imul(r,2146121005),r^=r>>>15,r=Math.imul(r,2221713035),r^=r>>>16,r>>>0};function Oe(e,t,n){const r=Math.abs(e)+Math.abs(t)+Math.abs(n)||1;let s=e/r,o=t/r;if(n<0){const l=s;s=(1-Math.abs(o))*(l>=0?1:-1),o=(1-Math.abs(l))*(o>=0?1:-1)}const a=Math.max(0,Math.min(255,Math.round((s+1)*127.5))),i=Math.max(0,Math.min(255,Math.round((o+1)*127.5)));return a|i<<8}const qe=.65,He=.95;function ut(e,t,n,r){return e.n[0]*t+e.n[1]*n+e.n[2]*r-e.d}function Ne(e,t,n){const r=[],s={lipCand:0,lipMasked:0};if(t.tris.length&&n.mode==="slab"&&Y){const i=[],l=t.inst.length/4,c=t.ghost.length/4;for(let h=0;h<l;h++){const A=t.inst[4*h];(A>>>24&1||Yt[A>>>16&255])&&i.push({w:t.inst,i:h,lo:t.lo,id:h})}for(let h=0;h<c;h++)i.push({w:t.ghost,i:h,lo:t.lo,id:l+h});const g=Fe(i),f=new Be(g.xyz,g.owner,g.n,1),y=t.verts,b=t.normals,p=t.tris,d=p.length/3;for(let h=0;h<d;h++){const A=p[3*h],k=p[3*h+1],U=p[3*h+2],T=y[3*A],S=y[3*A+1],u=y[3*A+2],M=y[3*k],E=y[3*k+1],v=y[3*k+2],w=y[3*U],x=y[3*U+1],m=y[3*U+2],I=ut(n,T,S,u),L=ut(n,M,E,v),z=ut(n,w,x,m);if(Math.max(I,L,z)<n.lo-3||Math.min(I,L,z)>n.hi+3)continue;const j=M-T,R=E-S,G=v-u,C=w-T,mt=x-S,xt=m-u,ie=.5*Math.hypot(R*xt-G*mt,G*C-j*xt,j*mt-R*C),kt=t.fmem[h],ae=gt[kt]??gt[0]??oe(void 0);for(const X of Vt[kt]??[-1,1]){const K=_e(Ce(e,h,X+7)),Ut=ie/qe,rt=Math.floor(Ut)+(K()<Ut-Math.floor(Ut)?1:0);if(!rt)continue;const st=Math.ceil(Math.sqrt(rt)),Tt=st*st,Q=new Uint16Array(Tt);for(let $=0;$<Tt;$++)Q[$]=$;for(let $=0;$<rt;$++){const W=$+Math.floor(K()*(Tt-$)),F=Q[$];Q[$]=Q[W],Q[W]=F}for(let $=0;$<rt;$++){const W=Q[$],F=Math.floor(Math.sqrt(W)),Rt=W-F*F,V=Rt>>1,le=(Rt&1)===0;let Z,J,vt,St,$t,Et;le?(Z=F,J=V,vt=F+1,St=V,$t=F+1,Et=V+1):(Z=F,J=V,vt=F+1,St=V+1,$t=F,Et=V+1);let D=K(),tt=K();D+tt>1&&(D=1-D,tt=1-tt);const ce=Z+D*(vt-Z)+tt*($t-Z),Gt=J+D*(St-J)+tt*(Et-J),H=(ce-Gt)/st,N=Gt/st,It=1-H-N,Lt=T+H*j+N*C,zt=S+H*R+N*mt,Bt=u+H*G+N*xt;let ot=It*b[3*A]+H*b[3*k]+N*b[3*U],it=It*b[3*A+1]+H*b[3*k+1]+N*b[3*U+1],at=It*b[3*A+2]+H*b[3*k+2]+N*b[3*U+2];const Ft=Math.hypot(ot,it,at)||1;ot/=Ft,it/=Ft,at/=Ft;const fe=K();let lt=0;for(;lt<6&&fe>ae[lt];)lt++;s.lipCand++;const Xt=ut(n,Lt,zt,Bt);if(Xt<n.lo-2.5||Xt>n.hi+2.5)continue;let Kt=!1;for(const _t of[1.95,1.25,.55])if(f.near(Lt+ot*X*_t,zt+it*X*_t,Bt+at*X*_t,He)){Kt=!0;break}if(Kt){s.lipMasked++;continue}r.push(Lt,zt,Bt,(Oe(ot,it,at)|lt<<16|(X>0?1:0)<<19|(kt&15)<<20)>>>0)}}}}const o=new Float32Array(r.length),a=new Uint32Array(o.buffer);for(let i=0;i<r.length;i+=4)o[i]=r[i],o[i+1]=r[i+1],o[i+2]=r[i+2],a[i+3]=r[i+3];return{lipids:o,free:new Float32Array(0),stats:s}}self.onmessage=async e=>{const t=e.data;try{if(t.cmd==="init"){Ot=xe(t),await Ot,self.postMessage({cmd:"ready"});return}if(await Ot,t.cmd==="load"){const n={fetched:0},r=await Zt(t,n),s=r.verts.length/3,o=new Float32Array(s*8),a=new Uint32Array(o.buffer);for(let l=0;l<s;l++)o[8*l]=r.verts[3*l],o[8*l+1]=r.verts[3*l+1],o[8*l+2]=r.verts[3*l+2],a[8*l+3]=r.vmem[l],o[8*l+4]=r.normals[3*l],o[8*l+5]=r.normals[3*l+1],o[8*l+6]=r.normals[3*l+2];const i=me(r,t.clip??null,t.thin??1);self.postMessage({cmd:"loaded",idx:t.idx,inst:i.inst,free:i.free,vb:o,ib:i.ib,lo:r.lo,clip:t.clip??null,thin:t.thin??1,nFull:r.inst.length/4,fetched:n.fetched},[i.inst.buffer,i.free.buffer,o.buffer,i.ib.buffer])}else if(t.cmd==="detail"){const n=await Zt(t);n.tris.length&&await ke();const r=performance.now(),s=Ne(t.idx,n,t.range);self.postMessage({cmd:"detail",idx:t.idx,key:t.key,lipids:s.lipids,free:s.free,stats:s.stats,ms:performance.now()-r},[s.lipids.buffer,s.free.buffer])}}catch(n){self.postMessage({cmd:"error",idx:t.idx,key:t.key,req:t.cmd,error:String(n&&n.stack||n)})}};\n',Zt=typeof self<"u"&&self.Blob&&new Blob(["URL.revokeObjectURL(import.meta.url);",Si],{type:"text/javascript;charset=utf-8"});function Os(s){let e;try{if(e=Zt&&(self.URL||self.webkitURL).createObjectURL(Zt),!e)throw"";const t=new Worker(e,{type:"module",name:s?.name});return t.addEventListener("error",()=>{(self.URL||self.webkitURL).revokeObjectURL(e)}),t}catch{return new Worker("data:text/javascript;charset=utf-8,"+encodeURIComponent(Si),{type:"module",name:s?.name})}}const it=70,Jt=60,ei=[100,60,30,15,6],$s=250,St=[1,.75,.55,.4,.3,.22,.16,.12];class Tt{used;n;count=0;high=0;first=0;constructor(e){this.n=e,this.used=new Uint8Array(e)}alloc(e){if(e<=0)return[];if(this.n-this.count<e)return null;const t=[];let i=this.first;for(;i<this.n&&t.length<e;i++)this.used[i]||(this.used[i]=1,t.push(i));return this.first=i,this.count+=e,this.high=Math.max(this.high,t[t.length-1]+1),t}free(e){for(const t of e)this.used[t]&&(this.used[t]=0,this.count--,t<this.first&&(this.first=t));for(;this.high>0&&!this.used[this.high-1];)this.high--}get freeCount(){return this.n-this.count}}class Gs{idx;r;lib;ev;TILE;HALF_DIAG;workers=[];state;loaded=new Map;instA;lipA;freeA;slots=[];pageTile;pageLocal;tileState;desired=[];desiredSet=new Set;inflight=0;maxInflight=12;clipNow=null;planeKey="";planeT=0;thinNow=1;secWant=0;secHave=0;detInflight=0;maxDetInflight=3;frameNo=0;onChange=()=>{};onTileLoaded=[];bytesLoaded=0;tilesLoadedTotal=0;starved=!1;detailStats={lipids:0};detailEnabled=!0;lastLoadErr="";shellRange=null;deepAt=Jt;outAt=-it;whole=!0;keepOutside=!1;extCull=!1;constructor(e,t,i,n,r,o){this.idx=e,this.r=t,this.lib=i,this.ev=n,this.TILE=e.tileNm,this.HALF_DIAG=e.tileNm*Math.sqrt(3)/2,this.state=new Uint8Array(e.n),this.tileState=new Uint32Array(e.dims[0]*e.dims[1]*e.dims[2]),this.instA=new Tt(t.instPages),this.lipA=new Tt(t.lipPages),this.freeA=new Tt(t.freePages);for(let a=t.maxSlots-1;a>=0;a--)this.slots.push(a);this.pageTile=new Int32Array(t.instPages).fill(-1),this.pageLocal=new Uint32Array(t.instPages);for(let a=0;a<r;a++){const c=new Os;c.onmessage=l=>this.onMessage(l.data),c.postMessage({cmd:"init",base:de.base,ver:de.ver,split:de.split,tileNm:e.tileNm,qOrg:e.qOrg,qRange:e.qRange,origin:e.origin,libTag:e.libTag,rawBudgetMB:Math.round(Rs()/r),polyQ:e.polyQ,types:i.types.map(l=>({bo:l.bo,nb:l.nb,br:l.br})),...o}),this.workers.push(c)}this.maxInflight=16}tileMsg(e){const t={idx:e,ix:this.idx.ix[e],iy:this.idx.iy[e],iz:this.idx.iz[e],nVert:this.idx.nVert[e],nTri:this.idx.nTri[e],shard:{path:this.idx.shard[e],off:this.idx.off[e],n:this.idx.gz[e]}};return this.clipNow&&(t.clip=this.clipNow),this.thinNow<1&&(t.thin=this.thinNow),t}workerFor(e){const t=this.idx.shard[e];let i=0;for(let n=0;n<t.length;n++)i=Math.imul(i,31)+t.charCodeAt(n)>>>0;return this.workers[i%this.workers.length]}covered(e){if(Math.abs(e.thin-this.thinNow)>1e-6)return!1;const t=this.clipNow;if(!t)return e.clip===null;if(!e.clip)return!0;const i=e.clip.n,n=t.d,r=t.d+t.slab;return i[0]*t.n[0]+i[1]*t.n[1]+i[2]*t.n[2]>.99995&&e.clip.lo<=n+.5&&e.clip.hi>=r-.5}cost(e,t=this.clipNow,i=this.thinNow){const n=this.loaded.get(e);if(n&&i===this.thinNow&&this.covered(n))return n.nInst;const r=this.idx.nInst[e]*i;if(!t)return Math.ceil(r);const o=this.tileCenter(e),a=V(t.n,o),c=this.TILE/2*(Math.abs(t.n[0])+Math.abs(t.n[1])+Math.abs(t.n[2])),l=Math.min(t.hi+10,a+c)-Math.max(t.lo-10,a-c);return Math.ceil(r*Math.max(0,Math.min(1,l/(2*c))))}setTileBits(e,t,i,n,r){const o=_i(this.idx,e,t,i);if(o<0)return;const a=this.tileState[o]&~r|n;a!==this.tileState[o]&&(this.tileState[o]=a,this.r.device.queue.writeBuffer(this.r.tileState,o*4,this.tileState,o,1))}tileCenter(e){const t=this.idx.origin,i=this.TILE;return[t[0]+(this.idx.ix[e]+.5)*i,t[1]+(this.idx.iy[e]+.5)*i,t[2]+(this.idx.iz[e]+.5)*i]}update(e,t,i,n,r,o,a){if(this.frameNo++,o){this.desired=[],this.desiredSet.clear();return}const c=e.eye,l=e.frustum(t),u=this.idx.n,p=[n[0],n[1],n[2]],f=w=>({n:p,lo:n[3]-w,hi:n[3]+r+w,d:n[3],slab:r});this.clipNow=this.whole&&i?f(ei[0]):null;const b=i?`${n.join(",")},${r}`:"off",m=performance.now();b!==this.planeKey&&(this.planeKey=b,this.planeT=m);const g=this.TILE/2*(Math.abs(p[0])+Math.abs(p[1])+Math.abs(p[2])),d=[];for(let w=0;w<u;w++){const C=this.tileCenter(w),h=be(C,c),M=this.HALF_DIAG+it;let A=!0;for(let S=0;S<5;S++)if(l[4*S]*h[0]+l[4*S+1]*h[1]+l[4*S+2]*h[2]+l[4*S+3]<-M){A=!1;break}if(A){if(i){const S=V(p,C)-n[3];if(S+g+it<0||S-g-it>r)continue}else{const S=this.tileShellRange();if(S[5*w+1]<this.outAt){if(!this.keepOutside)continue}else{if(S[5*w]>this.deepAt)continue;const F=be(c,C),I=5*w+2;if(S[I]*F[0]+S[I+1]*F[1]+S[I+2]*F[2]<-300)continue}}d.push({i:w,d:this.whole&&i?Ce(be(C,e.target))+.1*Ce(h):Ce(h)})}}d.sort((w,C)=>w.d-C.d);let y=this.r.instPages*X*.94,x=this.r.maxSlots-8;if(this.clipNow)for(const w of ei){const C=f(w);let h=0;for(const M of d)h+=this.cost(M.i,C,1)+X/2;if(this.clipNow=C,h<=.9*y)break}const T=w=>{let C=0;for(const h of d)C+=Math.ceil(this.cost(h.i,this.clipNow,w)/X);return C*X};let P=1;if(d.length<=x&&T(1)>y){P=St[St.length-1];for(const w of St)if(T(w)<=y){P=w;break}}P>this.thinNow&&T(P)>.95*y&&(P=this.thinNow),P!==this.thinNow&&(this.thinNow=P,this.planeT=m);const E=m-this.planeT>$s,k=[];for(const w of d){const C=this.cost(w.i);if(C>y||x<=0){this.starved=!0;break}y-=Math.ceil(C/X)*X,x--,k.push(w.i)}k.length===d.length&&(this.starved=!1),this.desired=k,this.desiredSet=new Set(k),this.secWant=d.length,this.secHave=0;for(const w of d){const C=this.loaded.get(w.i);C&&this.covered(C)&&this.secHave++}for(const w of k){const C=this.loaded.get(w);C&&(C.lastUsed=this.frameNo)}for(const w of k){if(this.inflight>=this.maxInflight)break;if(this.state[w]===0)this.state[w]=1,this.inflight++,this.workerFor(w).postMessage({cmd:"load",...this.tileMsg(w)});else if(this.state[w]===2){const C=this.loaded.get(w);if(C.reclip||this.covered(C))continue;const h=this.clipNow;if(!E&&!(h&&C.clip&&(C.clip.hi<h.d||C.clip.lo>h.d+h.slab)))continue;C.reclip=!0,this.inflight++,this.workerFor(w).postMessage({cmd:"load",...this.tileMsg(w)})}}this.updateDetail(e,i,n,r,a)}tileShellRange(){if(this.shellRange)return this.shellRange;const e=this.idx.n,t=new Float32Array(5*e),i=this.TILE,n=this.idx.origin,r=this.ev;for(let l=0;l<e;l++){const u=n[0]+this.idx.ix[l]*i,p=n[1]+this.idx.iy[l]*i,f=n[2]+this.idx.iz[l]*i;let b=1/0,m=-1/0;for(let d=0;d<=2;d++)for(let y=0;y<=2;y++)for(let x=0;x<=2;x++){const T=r.domainDepth(u+i/2*d,p+i/2*y,f+i/2*x);b=Math.min(b,T),m=Math.max(m,T)}const g=r.domainNormal(u+i/2,p+i/2,f+i/2,60);t[5*l]=b,t[5*l+1]=m,t.set(g,5*l+2)}let o=-1/0,a=1/0;for(let l=0;l<e;l++)o=Math.max(o,t[5*l+1]),a=Math.min(a,t[5*l]);const c=this.HALF_DIAG/2;return this.deepAt=Math.min(Jt+c,o-.5),this.outAt=Math.max(-c-it,a+.5),this.shellRange=t}updateDetail(e,t,i,n,r){if(!this.detailEnabled)return;const o=e.eye,a=e.pxPerNmAtUnit(r),c=[i[0],i[1],i[2]],l=Math.min(n,250),u=[];for(const f of this.desired){const b=this.loaded.get(f);if(!b||this.idx.nTri[f]===0)continue;const m=this.tileCenter(f),g=Math.max(1,Ce(be(m,o))-this.HALF_DIAG);a/g*.55<.8||t&&u.push({t:b,d:g})}u.sort((f,b)=>f.d-b.d);const p=new Set(u.slice(0,40).map(f=>f.t.idx));for(const f of this.loaded.values())f.det&&!p.has(f.idx)&&!f.detPending&&this.dropDetail(f);for(const{t:f}of u.slice(0,40)){if(this.detInflight>=this.maxDetInflight)break;if(f.detPending)continue;const b=f.det;let m=!1;if(b&&(t?m=!b.shell&&V(b.n,c)>.99985&&b.a<=i[3]+.5&&b.b>=i[3]+l-.5:m=b.shell),m)continue;const g=Math.max(10,.35*l),d=t?{n:c,d:i[3],lo:-g,hi:l+g,mode:"slab"}:{n:c,d:i[3],lo:0,hi:0,mode:"shell"};f.detPending=!0,this.detInflight++;const y=t?`${i[3]-g}|${i[3]+l+g}`:"shell";f._req={n:c,a:i[3]-g,b:i[3]+l+g,shell:!t},this.workerFor(f.idx).postMessage({cmd:"detail",...this.tileMsg(f.idx),key:y,range:d})}}dropDetail(e){this.lipA.free(e.lipPages),this.freeA.free(e.detPages),this.clearSPages(this.r.lipPagesBuf,e.lipPages),this.clearSPages(this.r.freePagesBuf,e.detPages),e.lipPages=[],e.detPages=[],e.nLip=0,e.nDet=0,e.det=null,e.underMesh&&(e.underMesh=!1,this.r.setMeshSlot(e.slot,!1)),this.syncHigh()}clearSPages(e,t){const i=new Uint32Array(4);for(const n of t)this.r.device.queue.writeBuffer(e,n*16,i)}syncHigh(){this.r.usedInstPages=this.instA.high,this.r.usedLipPages=this.lipA.high,this.r.usedFreePages=this.freeA.high}evictOne(e){let t=null;for(const i of this.loaded.values())i.idx===e||this.desiredSet.has(i.idx)||(!t||i.lastUsed<t.lastUsed)&&(t=i);return t?(this.evict(t),!0):!1}evict(e){const t=this.r.device.queue,i=new Float32Array(4);for(const n of e.pages)t.writeBuffer(this.r.pageOrg,n*16,i),this.pageTile[n]=-1;this.instA.free(e.pages),this.freeA.free(e.basePages),this.clearSPages(this.r.freePagesBuf,e.basePages),this.lipA.free(e.lipPages),this.clearSPages(this.r.lipPagesBuf,e.lipPages),this.freeA.free(e.detPages),this.clearSPages(this.r.freePagesBuf,e.detPages),e.vb?.destroy(),e.ib?.destroy(),this.slots.push(e.slot),this.loaded.delete(e.idx),this.state[e.idx]=0,this.setTileBits(this.idx.ix[e.idx],this.idx.iy[e.idx],this.idx.iz[e.idx],0,1),this.syncHigh()}allocWithEvict(e,t,i){let n=e.alloc(t);for(;!n&&this.evictOne(i);)n=e.alloc(t);return n}onMessage(e){if(e.cmd!=="ready"){if(e.cmd==="error"){if(console.warn("worker error",e.req,e.idx,e.error),this.lastLoadErr=String(e.error).split(`
`)[0],e.req==="load"){this.inflight--;const t=this.loaded.get(e.idx);t?t.reclip=!1:this.state[e.idx]=0}if(e.req==="detail"){this.detInflight--;const t=this.loaded.get(e.idx);t&&(t.detPending=!1)}return}e.cmd==="loaded"&&(this.inflight--,this.onLoaded(e)),e.cmd==="detail"&&(this.detInflight--,this.onDetail(e))}}onLoaded(e){const t=e.idx,i=this.loaded.get(t);if(!this.desiredSet.has(t)){i?i.reclip=!1:this.state[t]=0,this.onChange();return}i&&this.evict(i);const n=e.inst,r=n.length/4;this.extCull&&this.markHidden(n,e.lo);const o=this.r.device.queue;this.slots.length||this.evictOne(t);const a=this.allocWithEvict(this.instA,Math.ceil(r/X),t);if(!a||!this.slots.length){this.state[t]=0,this.starved=!0,a&&this.instA.free(a);return}const c=this.slots.pop(),l=e.lo,u=new ArrayBuffer(16),p=new Float32Array(u),f=new Uint32Array(u),b=this.idx.qOrg;p[0]=l[0]-b,p[1]=l[1]-b,p[2]=l[2]-b,a.forEach((k,w)=>{const C=Math.min(X,r-w*X);o.writeBuffer(this.r.inst,k*X*16,n.buffer,w*X*16,C*16),f[3]=C,o.writeBuffer(this.r.pageOrg,k*16,u),this.pageTile[k]=t,this.pageLocal[k]=w*X});const m=e.free,g=m.length/4;let d=[],y=!1;if(g){const k=this.allocWithEvict(this.freeA,Math.ceil(g/te),t);k?(d=k,this.writeSpheres(this.r.freePool,this.r.freePagesBuf,k,m,c)):y=!0}let x=null,T=null;const P=e.ib.length;P&&(x=this.r.device.createBuffer({size:e.vb.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST}),o.writeBuffer(x,0,e.vb),T=this.r.device.createBuffer({size:Math.ceil(e.ib.byteLength/4)*4,usage:GPUBufferUsage.INDEX|GPUBufferUsage.COPY_DST}),o.writeBuffer(T,0,e.ib),this.r.setMeshSlot(c,!1));const E={idx:t,slot:c,lo:l,inst:n,nInst:r,pages:a,basePages:d,nBase:g,lipPages:[],detPages:[],nLip:0,nDet:0,vb:x,ib:T,nIdx:P,lastUsed:this.frameNo,det:null,detPending:!1,underMesh:!1,baseFreeMissing:y,clip:e.clip??null,reclip:!1,nFull:e.nFull??r,thin:e.thin??1};this.loaded.set(t,E),this.state[t]=2,this.setTileBits(this.idx.ix[t],this.idx.iy[t],this.idx.iz[t],1,0),this.bytesLoaded+=e.fetched??this.idx.gz[t],this.tilesLoadedTotal++,this.syncHigh();for(const k of this.onTileLoaded.slice())k(E);this.onChange()}markHidden(e,t){const i=this.idx.qRange/65535,n=this.idx.qOrg,r=this.lib.types,o=this.ev,a=1<<29,c=1<<28,l=t[0]-n,u=t[1]-n,p=t[2]-n;for(let f=0;f<e.length;f+=4){const b=e[f],m=e[f+1],g=e[f+2],d=o.domainDepth(l+(m&65535)*i,u+(m>>>16)*i,p+(g&65535)*i)-r[b&65535].br;e[f]=(b&-805306369|(d>0?a:0)|(d>3?c:0))>>>0}}writeSpheres(e,t,i,n,r){const o=this.r.device.queue,a=n.length/4;i.forEach((c,l)=>{const u=Math.min(te,a-l*te);o.writeBuffer(e,c*te*16,n.buffer,n.byteOffset+l*te*16,u*16),o.writeBuffer(t,c*16,new Uint32Array([u,r,1,0]))})}onDetail(e){const t=this.loaded.get(e.idx),i=t&&t._req;if(!t||!i)return;t.detPending=!1,this.lipA.free(t.lipPages),this.clearSPages(this.r.lipPagesBuf,t.lipPages),this.freeA.free(t.detPages),this.clearSPages(this.r.freePagesBuf,t.detPages),t.lipPages=[],t.detPages=[];const n=e.lipids,r=e.free,o=n.length/4,a=r.length/4;if(o){const l=this.lipA.alloc(Math.ceil(o/te))??this.freeDetailSpace(this.lipA,Math.ceil(o/te),t.idx);l&&(t.lipPages=l,this.writeSpheres(this.r.lipPool,this.r.lipPagesBuf,l,n,t.slot))}if(a){const l=this.freeA.alloc(Math.ceil(a/te))??this.freeDetailSpace(this.freeA,Math.ceil(a/te),t.idx);l&&(t.detPages=l,this.writeSpheres(this.r.freePool,this.r.freePagesBuf,l,r,t.slot))}t.nLip=t.lipPages.length?o:0,t.nDet=t.detPages.length?a:0,t.det={n:i.n,a:i.a,b:i.b,shell:i.shell};const c=t.nLip>0;c!==t.underMesh&&t.nIdx&&(t.underMesh=c,this.r.setMeshSlot(t.slot,c)),this.detailStats.lipids+=e.stats.lipCand,this.syncHigh(),this.onChange()}freeDetailSpace(e,t,i){const n=[...this.loaded.values()].filter(r=>r.idx!==i&&(r.lipPages.length||r.detPages.length)&&!this.desiredSet.has(r.idx));for(const r of n){this.dropDetail(r);const o=e.alloc(t);if(o)return o}return null}meshDraws(){const e=[];for(const t of this.loaded.values())t.nIdx&&t.vb&&t.ib&&e.push({slot:t.slot,vb:t.vb,ib:t.ib,nIdx:t.nIdx,under:t.underMesh});return e}instanceAt(e){const t=Math.floor(e/X),i=this.pageTile[t];if(i<0)return null;const n=this.loaded.get(i);if(!n)return null;const r=this.pageLocal[t]+e%X;return{t:n,local:r,...this.decode(n,r)}}decode(e,t){const i=e.inst,n=i[4*t],r=i[4*t+1],o=i[4*t+2],a=this.idx.qRange/65535,c=this.idx.qOrg,l=[e.lo[0]-c+(r&65535)*a,e.lo[1]-c+(r>>>16)*a,e.lo[2]-c+(o&65535)*a];return{type:n&65535,region:n>>>16&255,flags:n>>>24&63,p:l}}poolIndex(e,t){return e.pages[Math.floor(t/X)]*X+t%X}tileBySlot(e){for(const t of this.loaded.values())if(t.slot===e)return t;return null}countLoaded(e){let t=0;for(const i of this.loaded.values()){const n=i.inst;for(let r=0;r<i.nInst;r++)(n[4*r]&65535)===e&&t++}return t}nearestInTile(e,t,i){let n=-1,r=1e18;for(let o=0;o<e.nInst;o++){if((e.inst[4*o]&65535)!==t)continue;const a=this.decode(e,o),c=(a.p[0]-i[0])**2+(a.p[1]-i[1])**2+(a.p[2]-i[2])**2;c<r&&(r=c,n=o)}return n}totals(){let e=0,t=0,i=0,n=0;for(const r of this.loaded.values())e+=r.nInst,t+=r.nLip,i+=r.nBase+r.nDet,n+=r.nIdx/3;return{tiles:this.loaded.size,inst:e,lip:t,free:i,mesh:n,inflight:this.inflight+this.detInflight,desired:this.desired.length,ovBlocks:0,ovSpheres:0,secWant:this.secWant,secHave:this.secHave,clipMargin:this.clipNow?this.clipNow.d-this.clipNow.lo:null,instCap:Math.floor(this.r.instPages*X*.94),thin:this.thinNow}}pendingForView(){let e=0;for(const i of this.desired)(this.state[i]!==2||this.clipNow&&!this.covered(this.loaded.get(i)))&&e++;let t=0;for(const i of this.loaded.values())i.detPending&&t++;return e+t}}function Rs(){const s=navigator.deviceMemory;return Math.max(200,Math.min(500,Math.round((s??8)*64)))}function Bs(s,e){const t=s.slots?.[e]??s.constants?.[e];if(t==null)throw new Error(`geometry.json lacks evaluator constant ${e}`);return Number(t)}class bt{G;geo;pores;nPores;PT;PQ;PC;K={};grid;nMem;nRow;nLab;tab;r0;data0;domainMem=-1;domainRows=0;exteriorCode=-1;outsideCode=-1;bbox;margin=60;out=new Float64Array(32);constructor(e,t){this.geo=e,this.G=t;const i=["G_N","G_R","G_CRISTAE","G_FACE","G_ZFACE","G_SPECKLE","G_GOLGI_CIS","G_TABLES","S_PERI_W","S_CR_W","S_CR_GAP","S_CR_JW","S_CIS_CLR","S_CR_RIM","TH","MROW","RROW","FBROW","K_FIELD","K_WALL","K_SHELL_PORES","K_INNER_CRISTAE","K_GOLGI_CIS","K_PRIMS","K_PRIMS_DIFF","K_SMOOTH_UNION","T_MEM","T_FIELD","T_FACE","T_PORE","T_SPECKLE","T_SHAPE","OP_LT","A_SPHERE","A_ELLIPSOID","P_SPHERE","P_CAPSULE","P_PILL","P_CERPATCH","P_SLOT","P_TORUS"];for(const l of i)this.K[l]=Bs(e,l);const n=this.K;this.pores=Float64Array.from(e.pores??[]),this.nPores=this.pores.length/6;const r=e.prims??{type:[],params:[],cls:[]};this.PT=Int32Array.from(r.type??[]),this.PQ=Float64Array.from(r.params??[]),this.PC=Int32Array.from(r.cls??[]),this.tab=t[n.G_TABLES],this.nMem=t[this.tab],this.nRow=t[this.tab+1],this.nLab=t[this.tab+2],this.r0=this.tab+n.TH+n.MROW*this.nRow,this.data0=this.r0+n.RROW*this.nLab+n.FBROW*t[this.tab+3];const o=e.domain.bbox_nm;this.bbox={lo:[o[0][0],o[0][1],o[0][2]],hi:[o[1][0],o[1][1],o[1][2]]};const a=l=>e.labels.find(u=>u.name===l)?.code??-1;this.exteriorCode=a("exterior"),this.outsideCode=a("outside_imaged_volume"),this.findDomain();let c=0;for(let l=0;l<this.nRow;l++){const u=this.tab+n.TH+n.MROW*l;t[u]===n.K_SMOOTH_UNION&&(c=Math.max(c,t[u+3]))}this.margin=Math.max(60,2*c+10),this.buildGrid()}findDomain(){const e=this.G,t=this.K;for(let a=0;a<this.nLab;a++){const c=this.r0+t.RROW*a;if(e[c]===this.exteriorCode&&e[c+1]===1&&e[c+2]===t.T_MEM&&e[c+4]===t.OP_LT&&e[c+5]===0){this.domainMem=e[c+3];break}}if(this.domainMem<0)return;const i=[];let n=0;for(let a=0;a<this.nRow;a++){const c=this.tab+t.TH+t.MROW*a;e[c]!==t.K_SMOOTH_UNION&&(i[n++]=a)}let r=0;const o=a=>{const c=i[a];if(c===void 0||r>>c&1)return;r|=1<<c;const l=this.tab+t.TH+t.MROW*c,u=e[l];(u===t.K_WALL||u===t.K_INNER_CRISTAE)&&o(e[l+1]),u===t.K_GOLGI_CIS&&(o(e[l+3]),o(e[l+4])),u===t.K_PRIMS&&e[l+3]>=0&&o(e[l+3]);for(let p=0;p<this.nRow;p++){const f=this.tab+t.TH+t.MROW*p;e[f]===t.K_SMOOTH_UNION&&e[f+1]===a&&(r|=1<<p)}};o(this.domainMem),this.domainRows=r>>>0}primBound(e){const t=this.K,i=this.PQ,n=8*e,r=this.PT[e];if(r===t.P_SPHERE)return[i[n],i[n+1],i[n+2],i[n+3]];if(r===t.P_CAPSULE){const a=Math.hypot(i[n+3]-i[n],i[n+4]-i[n+1],i[n+5]-i[n+2]);return[(i[n]+i[n+3])/2,(i[n+1]+i[n+4])/2,(i[n+2]+i[n+5])/2,a/2+i[n+6]]}if(r===t.P_PILL||r===t.P_TORUS)return[i[n],i[n+1],i[n+2],i[n+6]+i[n+7]];if(r===t.P_SLOT){const a=Math.hypot(i[n+3]-i[n],i[n+4]-i[n+1],i[n+5]-i[n+2]);return[(i[n]+i[n+3])/2,(i[n+1]+i[n+4])/2,(i[n+2]+i[n+5])/2,a/2+i[n+7]+i[n+6]]}const o=Math.min(i[n+4],Math.PI);return[i[n]*i[n+5],i[n+1]*i[n+5],i[n+2]*i[n+5],2*i[n+5]*Math.sin(o/2)+i[n+6]+400]}buildGrid(){const e=this.K,t=this.G,i=[0,0,0],n=[0,0,0],r=Math.max(...[0,1,2].map(g=>this.bbox.hi[g]-this.bbox.lo[g])),o=Math.max(8,Math.min(64,Math.round(r/250)));for(let g=0;g<3;g++)i[g]=this.bbox.lo[g]-100,n[g]=(this.bbox.hi[g]-this.bbox.lo[g]+200)/o;const a=o*o*o,c=(g,d,y)=>[Math.max(0,Math.floor((g-d-i[y])/n[y])),Math.min(o-1,Math.floor((g+d-i[y])/n[y]))],l=g=>{const d=Array.from({length:a},()=>[]);g.forEach(([E,k,w,C],h)=>{const[M,A]=c(E,C,0),[S,F]=c(k,C,1),[I,G]=c(w,C,2);for(let W=M;W<=A;W++)for(let Y=S;Y<=F;Y++)for(let le=I;le<=G;le++)d[(W*o+Y)*o+le].push(h)});const y=new Uint32Array(a+1);let x=0;for(let E=0;E<a;E++)y[E]=x,x+=d[E].length;y[a]=x;const T=new Uint32Array(Math.max(1,x));let P=0;for(let E=0;E<a;E++)for(const k of d[E])T[P++]=k;return{off:y,idx:T}},u=[];for(let g=0;g<this.PT.length;g++){const d=this.primBound(g);u.push([d[0],d[1],d[2],d[3]+this.margin])}let p=0;for(let g=0;g<this.nRow;g++){const d=this.tab+e.TH+e.MROW*g;t[d]===e.K_SHELL_PORES&&(p=Math.max(p,Math.hypot(t[d+5],t[d+4]+.5*t[d+3])+2))}const f=[];for(let g=0;g<this.nPores;g++)f.push([this.pores[6*g],this.pores[6*g+1],this.pores[6*g+2],p]);const b=l(u),m=l(f);this.grid={n:o,lo:i,cs:n,primOff:b.off,primIdx:b.idx,poreOff:m.off,poreIdx:m.idx}}cellOf(e,t,i){const n=this.grid,r=n.n,o=(a,c)=>Math.min(r-1,Math.max(0,Math.floor((a-n.lo[c])/n.cs[c])));return(o(e,0)*r+o(t,1))*r+o(i,2)}fieldO(e,t,i,n){const r=this.G,o=r[n+3],a=r[n+7],c=(e-r[n])/o,l=(t-r[n+1])/o,u=(i-r[n+2])/o,p=r[n+4],f=r[n+5],b=r[n+6];if(c<0||l<0||u<0||c>=p*a||l>=f*a||u>=b*a)return r[n+9];const m=Math.floor(c),g=Math.floor(l),d=Math.floor(u),y=Math.floor(m/a),x=Math.floor(g/a),T=Math.floor(d/a),P=r[r[n+10]+(y*f+x)*b+T];if(P===-1)return-r[n+8];if(P===-2)return r[n+9];const E=a+1,k=E*E,w=E,C=c-m,h=l-g,M=u-d,A=r[n+11]+P*E*E*E+((m-y*a)*E+(g-x*a))*E+(d-T*a),S=r[A]+(r[A+k]-r[A])*C,F=r[A+1]+(r[A+k+1]-r[A+1])*C,I=r[A+w]+(r[A+k+w]-r[A+w])*C,G=r[A+w+1]+(r[A+k+w+1]-r[A+w+1])*C,W=S+(I-S)*h,Y=F+(G-F)*h;return W+(Y-W)*M}nFields(){return this.G[this.K.G_N]}fieldSdf(e,t,i,n){return this.fieldO(e,t,i,this.K.G_N+1+12*n)}analytic(e,t,i,n,r){const o=this.G,a=e-o[r],c=t-o[r+1],l=i-o[r+2];if(n===this.K.A_SPHERE)return Math.sqrt(a*a+c*c+l*l)-o[r+3];const u=(o[r+6]*a+o[r+7]*c+o[r+8]*l)/o[r+3],p=(o[r+9]*a+o[r+10]*c+o[r+11]*l)/o[r+4],f=(o[r+12]*a+o[r+13]*c+o[r+14]*l)/o[r+5],b=Math.sqrt(u*u+p*p+f*f),m=Math.sqrt((u/o[r+3])**2+(p/o[r+4])**2+(f/o[r+5])**2);return m<1e-12?-Math.min(o[r+3],o[r+4],o[r+5]):b*(b-1)/m}fval(e,t,i,n){const r=this.G,o=this.K,a=r[this.tab+3];if(a>0){const c=this.r0+o.RROW*this.nLab;for(let l=0;l<a;l++){const u=c+o.FBROW*l;if(r[u]===n)return this.analytic(e,t,i,r[u+1],this.data0+r[u+2])}}return this.fieldSdf(e,t,i,n)}faceDist(e){const t=this.G;return t[this.K.G_FACE]>0?e-t[this.K.G_ZFACE]:1e9}inPore(e,t,i,n,r,o){const a=this.grid,c=this.pores;for(let l=a.poreOff[o];l<a.poreOff[o+1];l++){const u=a.poreIdx[l],p=6*u,f=e-c[p],b=t-c[p+1],m=i-c[p+2],g=f*c[p+3]+b*c[p+4]+m*c[p+5];if(g<-r||g>r)continue;const d=f-g*c[p+3],y=b-g*c[p+4],x=m-g*c[p+5];if(d*d+y*y+x*x<n*n)return u}return-1}inSpeckle(e,t,i){const n=this.G,r=n[this.K.G_SPECKLE],o=n[r];for(let a=0;a<o;a++){const c=r+1+4*a,l=e-n[c],u=t-n[c+1],p=i-n[c+2];if(l*l+u*u+p*p<n[c+3]*n[c+3])return a}return-1}cristaLumen(e,t,i,n){const r=this.G,o=this.K,a=r[o.G_CRISTAE],c=r[a],l=r[a+4],u=r[a+5],p=r[a+6],f=r[a+7],b=Math.floor((e-r[a+1])/l),m=Math.floor((t-r[a+2])/l),g=Math.floor((i-r[a+3])/l);if(b<0||m<0||g<0||b>=u||m>=p||g>=f)return 1e9;const d=r[a+8+12*c+(b*p+m)*f+g];if(d<0)return 1e9;const y=a+8+12*d;if(r[y+11]===0)return 1e9;const x=r[y+4],T=r[y]*e+r[y+1]*t+r[y+2]*i-r[y+3],P=T-x*Math.floor(T/x+.5),E=Math.abs(P)-r[o.S_CR_W];let k=Math.max(E,n+r[o.S_CR_GAP]);if(r[o.S_CR_RIM]>0){const C=Math.min(r[o.S_CR_RIM],r[o.S_CR_W]),h=n+r[o.S_CR_GAP],M=Math.max(E+C,0),A=Math.max(h+C,0);k=Math.min(-C,k)+Math.sqrt(M*M+A*A)}const w=Math.abs(r[y+5]*(e-r[y+8])+r[y+6]*(t-r[y+9])+r[y+7]*(i-r[y+10]))-r[o.S_CR_JW];return Math.min(k,Math.max(E,w))}golgi(e,t,i,n,r){const o=this.G,a=this.K;let c=this.fieldSdf(e,t,i,n);if(o[a.G_GOLGI_CIS]>0&&c<0&&r>o[a.S_CIS_CLR]){const l=o[a.G_GOLGI_CIS],u=o[l],p=o[l+1],b=-this.fieldO(e,t,i,l+2)-u,m=b-p*Math.floor(b/p+.5);c=Math.max(c,Math.abs(m)-u)}return c}shellPores(e,t,i,n,r,o,a,c,l){let u=this.fval(e,t,i,n);c!==0&&(u=u+c);let p=Math.abs(u)-.5*r;const f=o+.5*r;if(Math.abs(u)<f+r){const b=this.inPore(e,t,i,f,a,l);if(b>=0){const m=this.pores,g=6*b,d=e-m[g],y=t-m[g+1],x=i-m[g+2],T=d*m[g+3]+y*m[g+4]+x*m[g+5],P=Math.sqrt(Math.max(d*d+y*y+x*x-T*T,0));p=Math.sqrt((P-f)**2+u*u)-.5*r}}return p}sdfCer(e,t,i,n,r,o){const a=this.PQ,c=Math.sqrt(e*e+t*t+i*i);let l=(e*a[n]+t*a[n+1]+i*a[n+2])/Math.max(c,1e-9);l=Math.min(1,Math.max(-1,l));const u=Math.max(Math.acos(l)-a[n+4],0)*c,p=o-a[n+5]-r;return Math.sqrt(u*u+p*p)-a[n+6]}sdfPrim(e,t,i,n,r){const o=this.K,a=this.PQ;if(n===o.P_SPHERE){const f=e-a[r],b=t-a[r+1],m=i-a[r+2];return Math.sqrt(f*f+b*b+m*m)-a[r+3]}if(n===o.P_CAPSULE){const f=e-a[r],b=t-a[r+1],m=i-a[r+2],g=a[r+3]-a[r],d=a[r+4]-a[r+1],y=a[r+5]-a[r+2],x=Math.min(Math.max((f*g+b*d+m*y)/(g*g+d*d+y*y),0),1),T=f-g*x,P=b-d*x,E=m-y*x;return Math.sqrt(T*T+P*P+E*E)-a[r+6]}if(n===o.P_PILL){const f=e-a[r],b=t-a[r+1],m=i-a[r+2],g=f*a[r+3]+b*a[r+4]+m*a[r+5],d=f-g*a[r+3],y=b-g*a[r+4],x=m-g*a[r+5],T=Math.max(Math.sqrt(d*d+y*y+x*x)-a[r+6],0);return Math.sqrt(T*T+g*g)-a[r+7]}if(n===o.P_TORUS){const f=e-a[r],b=t-a[r+1],m=i-a[r+2],g=f*a[r+3]+b*a[r+4]+m*a[r+5],d=Math.sqrt(Math.max(f*f+b*b+m*m-g*g,0));return Math.sqrt((d-a[r+6])**2+g*g)-a[r+7]}if(n===o.P_SLOT){const f=.5*(a[r]+a[r+3]),b=.5*(a[r+1]+a[r+4]),m=.5*(a[r+2]+a[r+5]),g=Math.sqrt(f*f+b*b+m*m),d=f/g,y=b/g,x=m/g;let T=a[r+3]-a[r],P=a[r+4]-a[r+1],E=a[r+5]-a[r+2];const k=Math.sqrt(T*T+P*P+E*E);T/=k,P/=k,E/=k;const w=e-a[r],C=t-a[r+1],h=i-a[r+2],M=Math.min(Math.max(w*T+C*P+h*E,0),k),A=Math.min(Math.max(w*d+C*y+h*x,0),a[r+7]),S=w-M*T-A*d,F=C-M*P-A*y,I=h-M*E-A*x;return Math.sqrt(S*S+F*F+I*I)-a[r+6]}const c=Math.sqrt(e*e+t*t+i*i),l=Math.min(Math.max((e*a[r]+t*a[r+1]+i*a[r+2])/Math.max(c,1e-9),-1),1),u=Math.max(Math.acos(l)-a[r+4],0)*c,p=c-a[r+5];return Math.sqrt(u*u+p*p)-a[r+6]}primsMin(e,t,i,n,r,o,a){const c=this.grid,l=this.K;let u=1e9;for(let p=c.primOff[a];p<c.primOff[a+1];p++){const f=c.primIdx[p];if(this.PC[f]!==n)continue;const b=this.PT[f]===l.P_CERPATCH&&o>=0?this.sdfCer(e,t,i,8*f,r,o):this.sdfPrim(e,t,i,this.PT[f],8*f);u=Math.min(u,b)}return u}static sminC(e,t,i,n){const r=Math.max(i-Math.abs(e-t),0);return Math.min(e,t)-r*r*n}memSdfs(e,t,i,n=this.out,r=4294967295){const o=this.G,a=this.K,c=this.cellOf(e,t,i);let l=0,u=0;for(let p=0;p<this.nRow;p++){const f=this.tab+a.TH+a.MROW*p,b=o[f],m=o[f+1];if(!(p>=32||(r>>>p&1)===1)){b!==a.K_SMOOTH_UNION&&u++;continue}if(b===a.K_FIELD){let d=this.fval(e,t,i,m);d=o[f+2]<0?-d:d,(o[f+3]!==0||o[f+4]!==0)&&(d=d-(o[f+3]-o[f+4])),n[u]=d}else if(b===a.K_WALL)n[u]=Math.min(n[m],this.faceDist(i));else if(b===a.K_SHELL_PORES)n[u]=this.shellPores(e,t,i,m,o[f+3],o[f+4],o[f+5],o[f+6],c);else if(b===a.K_INNER_CRISTAE){let d=n[m]+o[f+3];o[a.G_CRISTAE]>0&&d<o[a.S_CR_W]&&(d=Math.max(d,-this.cristaLumen(e,t,i,d))),n[u]=-d,l=d}else if(b===a.K_GOLGI_CIS)n[u]=this.golgi(e,t,i,m,Math.min(n[o[f+3]],n[o[f+4]]));else if(b===a.K_PRIMS){const d=o[f+2],y=d>=0?this.fval(e,t,i,d):1e9,x=o[f+3],T=x>=0?n[x]:0;n[u]=Math.min(y,this.primsMin(e,t,i,m,T,x>=0?o[f+4]:-1,c))}else if(b===a.K_PRIMS_DIFF){const d=Math.max(this.primsMin(e,t,i,m,0,-1,c),-this.primsMin(e,t,i,o[f+2],0,-1,c));n[u]=o[f+3]<0?-d:d,l=d}if(b===a.K_SMOOTH_UNION){const d=this.primsMin(e,t,i,o[f+2],0,-1,c),y=o[f+3],x=o[f+4]<0?-n[m]:n[m];d<x+y&&(n[m]=o[f+4]<0?-bt.sminC(x,d,y,o[f+5]):bt.sminC(x,d,y,o[f+5]))}else u++}return l}labelFrom(e,t,i,n=this.out){const r=this.G,o=this.K;let a=-1,c=0;const l=this.cellOf(e,t,i);for(let u=0;u<this.nLab;u++){const p=this.r0+o.RROW*u;let f=!0;for(let b=0;b<r[p+1];b++){const m=r[p+2+4*b],g=r[p+3+4*b];let d;if(m===o.T_MEM)d=n[g];else if(m===o.T_FIELD)g!==a&&(a=g,c=this.nFields()>g?this.fval(e,t,i,g):1e9),d=c;else if(m===o.T_FACE)d=this.faceDist(i);else if(m===o.T_PORE){const y=this.tab+o.TH+o.MROW*g;d=this.inPore(e,t,i,r[y+4]+.5*r[y+3],r[y+5],l)>=0?-1:1}else if(m===o.T_SPECKLE)d=r[o.G_SPECKLE]>0&&this.inSpeckle(e,t,i)>=0?-1:1;else{const y=this.data0+g,x=e-r[y+1],T=t-r[y+2],P=i-r[y+3];d=x*x+T*T+P*P<r[y+4]*r[y+4]?-1:1}if(f=r[p+4+4*b]===o.OP_LT?d<r[p+5+4*b]:d>r[p+5+4*b],!f)break}if(f)return r[p]}return-1}label(e,t,i){return this.memSdfs(e,t,i,this.out),this.labelFrom(e,t,i,this.out)}domainDepth(e,t,i){return this.domainMem<0?1e9:(this.memSdfs(e,t,i,this.out,this.domainRows),this.out[this.domainMem])}domainNormal(e,t,i,n=2){const r=(u,p,f)=>this.domainDepth(u,p,f),o=r(e-n,t,i)-r(e+n,t,i),a=r(e,t-n,i)-r(e,t+n,i),c=r(e,t,i-n)-r(e,t,i+n),l=Math.hypot(o,a,c);return l>1e-9?[o/l,a/l,c/l]:[0,0,0]}offsetSlots(){const e=this.G,t=this.K,i=[t.G_CRISTAE,t.G_SPECKLE,t.G_GOLGI_CIS,t.G_TABLES];for(let n=0;n<e[t.G_N];n++){const r=t.G_N+1+12*n;i.push(r+10,r+11)}if(e[t.G_GOLGI_CIS]>0){const n=e[t.G_GOLGI_CIS]+2;i.push(n+10,n+11)}return i}gpuG(){const e=Float32Array.from(this.G),t=new Uint32Array(e.buffer);for(const i of this.offsetSlots())t[i]=this.G[i]>>>0;return e}}async function zs(s,e,t="geometry.json"){const i=await s(t);if(!i.G?.file)throw new Error(`${t} has no G (schema ${i.schema}); this viewer reads wholecell.viewer_geometry/1`);const n=await e(i.G.file),r=i.G.dtype==="f64"?new Float64Array(n):Float64Array.from(new Float32Array(n));if(i.G.n&&r.length!==i.G.n)throw new Error(`${i.G.file}: ${r.length} values, geometry.json says ${i.G.n}`);for(const[o,a]of i.G.patches??[])r[o]=a;return{geo:i,ev:new bt(i,r)}}const pe=s=>String(s??"").replace(/[&<>"']/g,e=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[e]),ti=s=>s===void 0?"?":s>=1e6?`${(s/1e6).toFixed(s>=1e8?0:1)} million`:s.toLocaleString("en-US");function qs(s,e,t,i){const n=s.stats??{},r=!!e.features?.open_face,o=s.licence??{};return`
<h2>About this model</h2>
<p><b>${pe(s.name)}</b> (<i>${pe(s.organism?.name)}</i>${s.organism?.strain?` ${pe(s.organism.strain)}`:""}; ${pe(s.cell_type)}; ${pe(s.state)}):
a molecular model of the whole cell with ${ti(n.instances??i.nInst)} macromolecules of ${(n.species??i.nTypes).toLocaleString("en-US")} species${n.volume_um3?` in ${n.volume_um3} µm³`:""},
streamed at residue resolution around the part you look at.</p>
<p>Every macromolecule is drawn from its experimental (PDB) or predicted (AlphaFold DB) coordinates, at one bead per
amino-acid residue or nucleotide when it is large enough on screen; further away, molecules switch to a sphere-tree
stand-in and then to one sphere each. Click a molecule to inspect it and to load its full-atom model in Mol*.</p>
<h3>Colours and controls</h3>
<ul>
<li>Cut faces are coloured by compartment (the cell's geometry: ${pe(t.length)} placement regions, compartments evaluated
exactly from the cell's distance fields and rule table), with membranes as light bands.</li>
${r?`<li><b>Flat face = edge of the imaged volume.</b> The EM data end there and truncate the cell; the face has no membrane
and is drawn in flat grey (a grey line on cut faces).</li>`:""}
<li>Molecules are coloured by the compartment they were placed in; named assemblies (${pe(e.classes.map(a=>a.name.toLowerCase()).join(", ")||"none")})
have their own colours and Show switches; Colour by: Compartment lists every region.</li>
${i.hasLipids?"<li>Lipids are generated in the browser near the camera on each membrane, with the composition given by the cell data.</li>":"<li>Membranes are drawn as surfaces and cut-face bands (this export has no per-tile membrane meshes, so no procedural lipids).</li>"}
</ul>
<h3>Build and licence</h3>
<div class="kvs">
<div>Build</div><div><code>${pe(s.build?.build_id)}</code>${(s.build?.aliases??[]).length?` (alias ${pe(s.build.aliases.join(", "))})`:""}</div>
${s.build?.stamp_sha256?`<div>Build stamp</div><div><code>${pe(s.build.stamp_sha256.slice(0,16))}…</code></div>`:""}
<div>Data licence</div><div>${pe(o.data??"not stated")}${o.attribution?' · <a href="#" id="aboutAttribution" style="color:#8fc3ff">attribution</a>':""}</div>
<div>Status</div><div>${pe(s.status??"published")}</div>
${i.resample?`<div>Geometry</div><div>viewer fields resampled; compartment labels agree with the build geometry at ${(100*(i.resample.agreement??0)).toFixed(2)}% of ${ti(i.resample.n)} test points</div>`:""}
</div>
<p>More detail is under <a href="#" id="aboutToModel" style="color:#8fc3ff">Model details</a>. <a href="#" id="aboutSwitch" style="color:#8fc3ff">Switch cell</a>.</p>
`}const ii=s=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");function pt(s){const e=[];return s=s.replace(/`([^`]+)`/g,(t,i)=>`\0${e.push(ii(i))-1}\0`),s=ii(s).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g,(t,i,n)=>`<a href="${n}" target="_blank" rel="noopener">${i}</a>`).replace(/\*\*([^*]+)\*\*/g,"<b>$1</b>").replace(/\*([^*\s][^*]*)\*/g,"<i>$1</i>"),s.replace(/\u0000(\d+)\u0000/g,(t,i)=>`<code>${e[+i]}</code>`)}const At=/^([-*]|\d+\.)\s+/,Et=s=>s.length-s.trimStart().length,si=s=>s.trim().replace(/^\||\|$/g,"").split("|").map(e=>e.trim());function Ti(s){let e="",t=0;for(;t<s.length;){const i=s[t],n=i.trim();if(!n){t++;continue}let r;if(r=n.match(/^(#{1,6})\s+(.*)$/)){e+=`<h${r[1].length}>${pt(r[2])}</h${r[1].length}>`,t++;continue}if(/^-{3,}$/.test(n)){e+="<hr>",t++;continue}if(n.startsWith("|")&&t+1<s.length&&/^\|[\s|:-]+\|$/.test(s[t+1].trim())){const a=si(n);t+=2;let c="";for(;t<s.length&&s[t].trim().startsWith("|");)c+=`<tr>${si(s[t]).map(l=>`<td>${pt(l)}</td>`).join("")}</tr>`,t++;e+=`<table><thead><tr>${a.map(l=>`<th>${pt(l)}</th>`).join("")}</tr></thead><tbody>${c}</tbody></table>`;continue}if(r=n.match(At)){const a=/\d/.test(r[1]),c=Et(i);let l="";for(;t<s.length;){const u=s[t],p=u.trim().match(At);if(!p||Et(u)!==c||/\d/.test(p[1])!==a)break;const f=c+p[0].length,b=[u.slice(f)];for(t++;t<s.length&&(!s[t].trim()||Et(s[t])>=f);)b.push(s[t].slice(f)),t++;for(;b.length&&!b[b.length-1].trim();)b.pop();const m=Ti(b),g=m.match(/^<p>((?:(?!<p>)[\s\S])*)<\/p>$/);l+=`<li>${g?g[1]:m}</li>`}e+=a?`<ol>${l}</ol>`:`<ul>${l}</ul>`;continue}const o=[];for(;t<s.length&&s[t].trim()&&!/^(#{1,6}\s|\||-{3,}$)/.test(s[t].trim())&&!At.test(s[t].trim());)o.push(s[t++].trim());e+=`<p>${pt(o.join(" "))}</p>`}return e}function Us(s){return Ti(s.replace(/\r\n/g,`
`).split(`
`))}const mt=[[.22,.9,.16],[.93,.16,.8],[.15,.7,1],[1,.72,.08]],Ns=[.965,.945,.906],Ds=[.95,.5,0],js=[5,15,30,60,150],Hs=s=>"#"+s.map(e=>Math.round(e*255).toString(16).padStart(2,"0")).join(""),st=s=>s<1e3?`${s.toFixed(0)} ns`:`${(s/1e3).toFixed(s<1e4?2:1)} µs`,Pe=s=>document.getElementById(s),Ws=(Es|6<<15)>>>0;class Ks{constructor(e,t,i){this.R=e,this.onChange=t,this.toast=i}data=null;loading=null;set=0;f=0;playing=!1;visible=!1;speed=30;which=-1;trail=50;token=0;el=Pe("dynPanel");onRegion=e=>{this.show(e)};load(){return this.loading??=Promise.resolve(De("dynamics.json")).then(e=>e?null:Fe("dynamics.json")).then(e=>this.data=e?.sets?.length?e:null).catch(()=>null)}get cur(){return this.data.sets[this.set]}nFrames(e=this.cur){return Math.min(...e.tracers.map(t=>t.q?Math.floor(t.q.length/(3*t.n)):t.frames))}async show(e){const t=++this.token,i=await this.load();if(t!==this.token)return;if(!i){this.toast("No dynamics data in this build");return}let n=i.sets.findIndex(r=>r.region===e);n<0&&(n=Math.min(this.set,i.sets.length-1));try{await Promise.all(i.sets[n].tracers.filter(r=>!r.q).map(async r=>{r.q=new Uint16Array(await $e(r.file))}))}catch(r){t===this.token&&this.toast(`Could not load the tracer trajectories: ${r?.message||r}`);return}t===this.token&&((n!==this.set||!this.visible)&&(this.f=0,n!==this.set&&(this.which=-1)),this.set=n,this.visible=!0,this.playing=!0,this.renderPanel(),this.upload(),this.onChange())}hide(){this.token++,this.visible&&(this.visible=!1,this.playing=!1,this.el.style.display="none",this.R.setTracers(new Float32Array(0),0,new Float32Array(0),0),this.onChange())}toggle(e){this.visible?this.hide():this.show(e)}setPlaying(e){this.visible&&(this.playing=e,this.syncPanel(),this.onChange())}tick(e){return!this.visible||!this.playing?!1:(this.f+=Math.min(e,100)/1e3*this.speed,this.f>this.nFrames()-1&&(this.f=0),this.upload(),this.syncPanel(),!0)}describe(e){const t=this.data?.sets[this.set]?.tracers[e>>12];return t?{title:`${t.name} tracer`,sub:`inert probe, r = ${t.radius_nm} nm, diffusing in the frozen ${this.cur.region} crowd${t.D_over_D0!=null?` (D/D₀ ${t.D_over_D0.toFixed(2)})`:""}`}:{title:"Tracer",sub:""}}upload(){const e=this.data,t=this.cur,i=e.box_nm/e.quant,n=t.box_lo,r=this.nFrames(),o=Math.min(Math.floor(this.f),r-1),a=this.f-o,c=Math.min(o+1,r-1),l=t.tracers.map((T,P)=>[T,P]).filter(([T,P])=>T.q&&(this.which<0||this.which===P)),u=Math.min(this.trail,o),p=l.reduce((T,[P])=>T+P.n,0),f=new Float32Array(p*8),b=new Uint32Array(f.buffer),m=new Float32Array((12+p*(u+1))*12);let g=0,d=0;const y=(T,P,E,k,w,C,h,M,A)=>{m.set([T,P,E,h,k,w,C,M,A[0],A[1],A[2],0],12*d++)};for(const[T,P]of l){const E=T.q,k=T.n,w=mt[P%mt.length],C=(h,M,A)=>n[A]+E[(h*k+M)*3+A]*i;for(let h=0;h<k;h++){const M=C(o,h,0)*(1-a)+C(c,h,0)*a,A=C(o,h,1)*(1-a)+C(c,h,1)*a,S=C(o,h,2)*(1-a)+C(c,h,2)*a;f.set([M,A,S,T.radius_nm,w[0],w[1],w[2]],8*g),b[8*g+7]=(Ws|P<<12|h)>>>0,g++;let F=M,I=A,G=S;for(let W=o;W>=o-u;W--){const Y=C(W,h,0),le=C(W,h,1),Te=C(W,h,2),qe=Math.min(1,(this.f-W)/Math.max(1,this.trail))*.8;(F!==Y||I!==le||G!==Te)&&y(F,I,G,Y,le,Te,1.6,1,w.map((Be,Ue)=>Be+(Ns[Ue]-Be)*qe)),F=Y,I=le,G=Te}}}const x=e.box_nm;for(let T=0;T<8;T++)for(const P of[1,2,4])if(!(T&P)){const E=C=>[0,1,2].map(h=>n[h]+(C>>h&1)*x),[k,w]=[E(T),E(T|P)];y(k[0],k[1],k[2],w[0],w[1],w[2],1.5,0,Ds)}this.R.setTracers(f,g,m,d)}renderPanel(){const e=this.data,t=this.cur,i=this.el,n=this.nFrames();i.innerHTML=`<button class="close" id="dynClose" title="Hide (G)">×</button>
      <div class="dh">Tracer dynamics <span>· ${t.region}, ${e.box_nm} nm box${t.phi!=null?`, crowding φ ${t.phi.toFixed(2)}`:""}</span></div>
      <div class="row"><button class="small" id="dynPlay" title="Play / pause (K)"></button><input type="range" id="dynFrame" min="0" max="${n-1}" step="1"><span class="val" id="dynT"></span></div>
      <div class="row"><label>Speed</label><select id="dynSpeed">${js.map(l=>`<option value="${l}">${l} frames/s · ${st(l*e.frame_ns)} per s</option>`).join("")}</select></div>
      <div class="row"><label>Tracers</label><div class="seg" id="dynWhich" style="flex:1">${t.tracers.map((l,u)=>`<button data-w="${u}">${l.name}</button>`).join("")}<button data-w="-1">${t.tracers.length>2?"All":"Both"}</button></div></div>
      ${e.sets.length>1?`<div class="row"><label>Region</label><select id="dynSet">${e.sets.map((l,u)=>`<option value="${u}">${l.region}</option>`).join("")}</select></div>`:""}
      <div class="row"><label>Trails</label><select id="dynTrail"><option value="0">Off</option><option value="10">10 frames (${st(10*e.frame_ns)})</option><option value="50">50 frames (${st(50*e.frame_ns)})</option><option value="200">200 frames (${st(200*e.frame_ns)})</option></select></div>
      <div class="dl">${t.tracers.map((l,u)=>`<div><span class="sw" style="background:${Hs(mt[u%mt.length])}"></span>${l.name}</div><div>r ${l.radius_nm} nm</div><div>${l.n} tracers</div><div>D/D₀ ${l.D_over_D0!=null?l.D_over_D0.toFixed(2):"–"}</div>`).join("")}</div>
      <div class="sub">Brownian dynamics among frozen crowders, ${e.frame_ns} ns per frame. D/D₀: long-time diffusion relative to water. Spheres at the probe radius; orange: simulation box.</div>`,i.style.display="block",Pe("dynClose").onclick=()=>this.hide(),Pe("dynPlay").onclick=()=>this.setPlaying(!this.playing);const r=Pe("dynFrame");r.oninput=()=>{this.f=Number(r.value),this.playing=!1,this.upload(),this.syncPanel(),this.onChange()},r.onchange=()=>r.blur();const o=Pe("dynSpeed");o.value=String(this.speed),o.onchange=()=>{this.speed=Number(o.value),o.blur()},i.querySelectorAll("#dynWhich button").forEach(l=>l.onclick=()=>{this.which=Number(l.dataset.w),this.upload(),this.syncPanel(),this.onChange()});const a=Pe("dynTrail");a.value=String(this.trail),a.onchange=()=>{this.trail=Number(a.value),a.blur(),this.upload(),this.onChange()};const c=document.getElementById("dynSet");c&&(c.value=String(this.set),c.onchange=()=>{c.blur(),this.onRegion(e.sets[Number(c.value)].region)}),this.syncPanel()}syncPanel(){if(!this.visible)return;const e=this.data,t=Math.floor(this.f);Pe("dynPlay").textContent=this.playing?"❚❚":"▶",Pe("dynFrame").value=String(t),Pe("dynT").textContent=`${t} · ${st(this.f*e.frame_ns)}`,Pe("dynT").title=`frame ${t} of ${this.nFrames()-1} (${e.frame_ns} ns per frame)`,this.el.querySelectorAll("#dynWhich button").forEach(i=>i.classList.toggle("on",Number(i.dataset.w)===this.which))}}const Vs={index:"tiles/index.json",regions:"regions.json",geometry:"geometry.json",fields:"geometry_G.bin",meshes:"organelle_meshes.bin.gz",bookmarks:"bookmarks.json",model_doc:"MODEL.md",features:"features.json",library:"library/types.json",types_tiles:"types_tiles.bin",attribution:"attribution.md"},Ai=()=>new URLSearchParams(location.search),Dt=s=>s.endsWith("/")?s:s+"/",ee=s=>String(s??"").replace(/[&<>"']/g,e=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[e]);function Ys(){const s=Ai().get("cells");return new URL(s||"cells.json",document.baseURI).href}async function Xs(s=Ys()){const e=await fetch(s,{cache:"no-store"});if(!e.ok)throw new Error(`HTTP ${e.status} for the cell registry ${s}`);const t=await e.json();if(t.schema!=="wholecell.cells/1"||!Array.isArray(t.cells))throw new Error(`${s} is not a wholecell.cells/1 registry`);for(const i of t.cells)if(!i.id||!i.data_base)throw new Error(`registry entry without id / data_base in ${s}`);for(const i of t.cells)i.data_base=Dt(new URL(i.data_base,s).href);return t}async function Qs(s){const e=Dt(new URL(s,document.baseURI).href),t=await fetch(e+"cell.json",{cache:"no-store"});if(!t.ok)throw new Error(`HTTP ${t.status} for ${e}cell.json (?data= needs a viewer data folder with cell.json)`);const i=await t.json(),n=i.entry??i;return n.data_base=e,n}async function Zs(){const s=Ai(),e=s.get("cell"),t=s.get("data"),i=s.get("build");let n=null;if(!t||e)try{n=await Xs()}catch(o){if(!t)throw o}if(!e&&!t)return{opened:null,registry:n};let r;if(e&&n){const o=n.cells.filter(a=>a.id===e);if(!o.length&&!t)throw new Error(`No cell "${ee(e)}" in the registry (${n.cells.map(a=>ee(a.id)).join(", ")}).`);if(r=i?o.find(a=>a.build.build_id===i||(a.build.aliases??[]).includes(i)):o.find(a=>a.status!=="archived")??o[0],o.length&&!r)throw new Error(`Cell "${ee(e)}" has no build "${ee(i)}" in the registry.`)}if(t){const o=await Qs(t);r=r?{...r,data_base:o.data_base,build:o.build??r.build}:o}if(!r)throw new Error("No cell selected.");return{opened:{entry:r,base:Dt(r.data_base),files:{...Vs,...r.files??{}},registry:n},registry:n}}const Js=s=>s===void 0?"":s>=1e6?`${(s/1e6).toFixed(s>=1e8?0:1)} M`:s>=1e3?`${(s/1e3).toFixed(0)} k`:String(s);function en(s,e){const t=new URL(location.href),i=t.searchParams.get("cells");return t.search="",i&&t.searchParams.set("cells",i),t.searchParams.set("cell",s),e&&t.searchParams.set("build",e),t.href}function $t(){const s=new URL(location.href),e=s.searchParams.get("cells");return s.search="",e&&s.searchParams.set("cells",e),s.href}function ni(s,e){const t=document.getElementById("start");document.getElementById("loading").style.display="none",t.style.display="flex",document.title=s?.title??"Whole-cell models";const i=(s?.cells??[]).filter(n=>n.status!=="hidden").map(n=>{const r=n.thumbnail?`<img src="${ee(n.data_base+n.thumbnail)}" alt="" onerror="this.style.display='none'">`:"",o=n.stats??{},a=n.licence?.data?`<span class="lic">data ${ee(n.licence.data)}</span>`:"",c=n.status&&n.status!=="published"?`<span class="status">${ee(n.status)}</span>`:"";return`<a class="card" href="${ee(en(n.id,n.build.build_id))}" data-cell="${ee(n.id)}">
      <div class="thumb">${r}</div>
      <div class="body"><h2>${ee(n.name)}</h2>
        <div class="org"><i>${ee(n.organism?.name)}</i>${n.organism?.strain?` ${ee(n.organism.strain)}`:""} · ${ee(n.cell_type)}</div>
        <div class="state">${ee(n.state)}</div>
        <div class="stats">${o.instances?`${Js(o.instances)} macromolecules`:""}${o.species?` · ${o.species.toLocaleString("en-US")} species`:""}${o.volume_um3?` · ${o.volume_um3} µm³`:""}</div>
        <div class="meta">build ${ee(n.build.build_id)}${(n.build.aliases??[]).length?` (${ee(n.build.aliases.join(", "))})`:""} ${c} ${a}</div>
      </div></a>`}).join("");t.innerHTML=`<div class="inner">
    <h1>${ee(s?.title??"Whole-cell models")}</h1>
    <div class="lead">Choose a cell. Every macromolecule is drawn from its PDB or AlphaFold structure; the view streams the molecules around a cut through the cell.</div>
    ${e?`<div class="err">${e}</div>`:""}
    <div class="cards">${i||(e?"":'<div class="err">The registry lists no cells.</div>')}</div>
    ${s?.note?`<div class="note">${ee(s.note)}</div>`:""}
    <div class="note">Needs a browser with WebGPU (current Chrome or Edge; Safari 26+). Deep link: <code>?cell=&lt;id&gt;</code>, <code>&amp;view=&lt;bookmark&gt;</code>.</div>
  </div>`}const v=s=>document.getElementById(s),me=s=>s>=1e6?(s/1e6).toFixed(s>=1e7?1:2)+" M":s>=1e4?(s/1e3).toFixed(0)+" k":s.toLocaleString("en-US"),Ei=s=>s>=1e3?(s/1e3).toFixed(s>=1e4?0:2).replace(/\.?0+$/,"")+" µm":(s>=10?s.toFixed(0):s.toFixed(1))+" nm";let K,re,Le,ue,ie,Ne=null,Ie,oe,he=[],H={features:{},classes:[]},Ye=new Uint32Array(256);const ri=s=>{const e=Le?.membranes.find(t=>t.code===s);return e?e.display_name??e.name:"membrane"},tn=s=>Le?.labels.find(e=>e.code===s),lt=s=>{const e=he[s];return e?e.display_as||e.name:`region ${s}`},Ci=()=>"in the cell";let $,z,se;const _=new Fs,q=v("gpu"),L={cutOn:!0,plane:[0,0,1,0],slab:60,colorMode:0,freeHide:0,highlight:0,selId:0,shaded:!0,organelle:!1,motion:0,l0px:1.6,l1px:2.5,minpx:.3,outline:1,showMeshes:!0,showLipids:!0,renderScale:1,memColors:!1};let ze=!1,He=!1,O=!0,jt=0,Ct=0,Fi="auto",Q;function Ht(s){const e=[];return K.types.forEach((t,i)=>{ki(t.id,s)&&e.push(i)}),e}let fe=-1,Ii=null,j=null,we=null;const ge=[];function sn(){const s=["auto","low","medium","high"],e=new URLSearchParams(location.search).get("detail");if(e&&s.includes(e))return e;try{const t=localStorage.getItem("yc.detail");if(t&&s.includes(t))return t}catch{}return"auto"}function nt(s,e){v("loading").querySelector(".m").textContent=s,v("loading").querySelector(".pb div").style.width=`${Math.round(e*100)}%`}function oi(s){const e=v("loading").querySelector(".err");e.style.display="block",e.innerHTML=s,v("loading").querySelector(".t").textContent="Could not start the viewer"}function Se(s,e=2200){const t=v("toast");t.textContent=s,t.style.display="block",clearTimeout(Se._t),Se._t=setTimeout(()=>t.style.display="none",e)}async function nn(){let s;try{s=await Zs()}catch(t){ni(null,String(t?.message||t));return}if(!s.opened){ni(s.registry);return}Ie=s.opened,oe=Ie.entry;const e=Ie.files;if(v("loading").querySelector(".t").textContent=`Loading ${oe.name}…`,document.title=`${oe.name} · whole-cell model`,!("gpu"in navigator)){oi(`This browser does not expose <b>WebGPU</b>. Use a current Chrome or Edge (version 113 or later), or Safari 26 or later.
      On Linux Chrome, enable <code>chrome://flags/#enable-unsafe-webgpu</code> and <code>#enable-vulkan</code>.
      Firefox supports WebGPU on Windows (version 141 or later) and on Apple Silicon Macs (145 or later), not yet by default on Linux.<br><br>Also check that the page is served over <code>http://localhost</code>
      (for example <code>python tools/serve.py</code>). Opening the file directly with <code>file://</code> does not work.`);return}try{await gs(Ie.base,oe.build?.build_id??""),nt("Loading cell data",.02);try{H=await Fe(e.features)}catch{H={features:{},classes:[]}}H.classes??=[],H.features??={},bs(H.absent);const t=await Fe(e.regions);if(he=t.regions??t,he.some(l=>l.id>255))throw new Error("more than 256 regions: the viewer instance word holds 8 region bits");for(const l of he)Ye[l.id]=1|(l.kind==="membrane"?2:0);nt("Loading cell geometry",.05);const i=await zs(Fe,$e,e.geometry);Le=i.geo,ue=i.ev;try{ie=await Fe(e.bookmarks)}catch{ie=[]}ie.length||(ie=[rn()]);const n=ue.bbox,r=Math.max(...[0,1,2].map(l=>n.hi[l]-n.lo[l]));if(_.maxDist=Math.max(_.maxDist,3*r),re=await Ts(),K=await Ss(H,nt),K.libTag!==null&&re.libTag!==null&&K.libTag!==re.libTag)throw new Error(`library/types.json (lib_tag ${K.libTag}) and tiles (lib_tag ${re.libTag}) come from different builds`);const o=K.types.length;if(!De(e.types_tiles))try{const l=await $e(e.types_tiles);Ne={off:new Uint32Array(l,0,o+1),tiles:new Uint32Array(l,(o+1)*4)}}catch{Ne=null}nt("Starting WebGPU",.7),$=new Cs(q),$.detail=sn(),$.onLost=l=>{Se(l,1e4)},await $.init(K,ue,re,Pi(he,Le,Ye,H)),Q=new Uint32Array(o);for(const l of H.classes){const u=Ht(l.patterns);if(l.own_switch!==!1)for(const p of u)Q[p]|=4;if(l.no_motion)for(const p of u)Q[p]|=8}$.device.queue.writeBuffer($.typeFlags,0,Q),nt("Compiling shaders and starting tile streaming",.9);const a=Math.max(2,Math.min(4,(navigator.hardwareConcurrency||4)-1)),c=re.lipidMask??he.filter(l=>l.kind==="membrane").map(l=>l.id);z=new Gs(re,$,K,ue,a,{lipids:H.lipids??{},membranes:Le.membranes,beadQ:.005,maskRegions:c}),z.keepOutside=!!H.features?.outside_molecules,z.extCull=z.keepOutside&&ue.domainMem>=0,z.onChange=()=>{O=!0},se=new Ks($,()=>{O=!0},Se),se.onRegion=l=>{const u=ie.findIndex(p=>p.dynamics===l);u>=0?(Oe(),Ge(u)):se.show(l)},He=!!await se.load(),He||(ie=ie.filter(l=>!l.dynamics)),mn(),on(),v("loading").style.display="none",requestAnimationFrame(Xi),window.yc={R:$,T:z,cam:_,fs:L,lib:K,idx:re,ev:ue,geo:Le,regions:he,feat:H,entry:oe,applyBookmark:Ge,setType:Qe,setModule:kt,pickAt:xt,dyn:se,bookmarks:ie,setQuality:Ui,describe:Kt,viewLink:Oi,ready:!0,state:()=>({pending:z.pendingForView(),detailPending:z.detInflight,loaded:z.loaded.size,totals:z.totals(),stats:$.stats,cam:{t:_.target,d:_.dist},plane:L.plane,gpuMs:Ki,gpuBusy:Pt,dirty:O}),render:()=>{O=!0}}}catch(t){console.error(t),oi(`${String(t?.message||t)}<br><br>See the browser console for details. <a href="${$t()}">Back to the cell list</a>`)}}function rn(){const s=ue.bbox,e=[(s.lo[0]+s.hi[0])/2,(s.lo[1]+s.hi[1])/2,(s.lo[2]+s.hi[2])/2];return{name:"Whole cell",caption:`Section through ${oe.name}.`,target:e,normal:[0,0,1],up:[0,1,0],width:.8*(s.hi[0]-s.lo[0]),slab:60}}function on(){const s=new URLSearchParams(location.search),e=o=>(s.get(o)??"").split(",").map(Number),t=e("t"),i=e("n");if(t.length===3&&t.every(isFinite)&&i.length===3&&i.every(isFinite)&&s.get("t")){const o=e("u"),a=Number(s.get("w")??1e3),c=Number(s.get("s")??60),l={name:"Link",caption:"",target:t,normal:i,up:o.length===3&&o.every(isFinite)?o:[0,1,0],width:a>0?a:1e3,slab:c>0?c:60};Math.abs(V(J(l.normal),J(l.up)))>.99&&(l.up=Math.abs(l.normal[2])<.9?[0,0,1]:[0,1,0]),ie.push(l),Ge(ie.length-1,!1),ie.pop();return}const n=s.get("view")??oe.default_bookmark??null;let r=0;if(n!==null)if(!isNaN(Number(n))&&n.trim()!=="")r=Math.min(ie.length-1,Math.max(0,Number(n)));else{const o=ie.findIndex(a=>a.name.toLowerCase().startsWith(n.toLowerCase()));r=Math.max(0,o)}Ge(r,!1)}function Oi(){const s=new URL(location.href);for(const n of["view","t","n","w","s","u"])s.searchParams.delete(n);const e=n=>n.map(r=>Number(r.toFixed(3))).join(","),t=L.cutOn?ye():_.fwd;s.searchParams.set("t",e(_.target)),s.searchParams.set("n",e(t)),s.searchParams.set("u",e(_.up));const i=q.clientWidth/q.clientHeight;return s.searchParams.set("w",String(Math.round(2*_.dist*Math.tan(_.fovy/2)*i))),s.searchParams.set("s",String(Math.round(L.slab))),s.href}function ye(){return[L.plane[0],L.plane[1],L.plane[2]]}function xe(s,e){s=J(s),L.plane=[s[0],s[1],s[2],e],_e(),O=!0}function Xe(){const s=_.fwd;xe(s,V(s,_.target))}let ke=.5;try{const s=Number(localStorage.getItem("yc.nudgeStep"));s>0&&(ke=s)}catch{}function yt(s){const e=ye();_.target=N(_.target,B(e,s)),xe(e,L.plane[3]+s)}function an(s){const e=q.clientWidth/q.clientHeight,t=J(s.normal);let i=J(be(s.up,B(t,V(s.up,t))));return{target:[...s.target],dist:_.distForWidth(s.width,e),fwd:t,up:i}}function Ge(s,e=!0,t){const i=ie[s];if(!i)return;(L.organelle||L.memColors)&&s!==0&&We("molecules"),i.dynamics?se.show(i.dynamics):se.hide();const n=an(i),r=J(i.normal),o=V(r,i.target),a=ye(),c=L.plane[3],l=L.slab;if(L.cutOn=i.cut!==!1,v("cutOn").checked=L.cutOn,ze=!1,v("followView").classList.remove("on"),!e){_.set(n),xe(r,o),L.slab=i.slab,_e(),O=!0,t?.();return}_.flyTo(n,2600,()=>{xe(r,o),L.slab=i.slab,_e(),t?.()},u=>{let p=J(N(B(a,1-u),B(r,u)));Ce(N(B(a,1-u),B(r,u)))<.001&&(p=r),L.plane=[p[0],p[1],p[2],c+(o-c)*u],L.slab=Math.exp(Math.log(l)+(Math.log(i.slab)-Math.log(l))*u),_e()}),vt(i),O=!0}function vt(s){const e=v("caption");if(!s){e.style.display="none";return}e.innerHTML=`<b>${s.name}</b>${s.caption}`,e.style.display="block",clearTimeout(vt._t),j||(vt._t=setTimeout(()=>e.style.display="none",9e3))}function $i(){j={i:0,phase:"fly",t:performance.now()},v("tourBtn").textContent="■ Stop",v("tourBtn").classList.add("on"),Ge(0,!0,()=>{j&&(j.phase="wait",j.t=performance.now())})}function Oe(){j=null,v("tourBtn").textContent="▶ Tour",v("tourBtn").classList.remove("on"),vt(null)}function ln(s){if(j){if(j.phase==="wait"&&(z.pendingForView()===0||s-j.t>14e3))j.phase="hold",j.t=s;else if(j.phase==="hold"&&s-j.t>6500){j.i=(j.i+1)%ie.length,j.phase="fly";const e=j.i;Ge(e,!0,()=>{j&&j.i===e&&(j.phase="wait",j.t=performance.now())})}}}let ct=-1;function kt(s){fe>=0&&(Wt(!1),Q[fe]&=-2,fe=-1,Lt()),ct=s;for(let e=0;e<Q.length;e++)s>=0&&K.moduleOf[e]===s?Q[e]|=1:Q[e]&=-2;L.highlight=s>=0?1:0,$.device.queue.writeBuffer($.typeFlags,0,Q),Rt(),O=!0}function Qe(s){ct>=0&&kt(-1),s!==fe&&Wt(!1),fe>=0&&(Q[fe]&=-2),fe=s,s>=0&&(Q[s]|=1),L.highlight=s>=0?2:0,$.device.queue.writeBuffer($.typeFlags,0,Q),Lt(),O=!0}let wt=!1;function Wt(s){if(s=s&&fe>=0,s!==wt){wt=s;for(let e=0;e<Q.length;e++)s&&e!==fe?Q[e]|=16:Q[e]&=-17;$.device.queue.writeBuffer($.typeFlags,0,Q),Lt(),O=!0}}function Lt(){const s=v("selType");if(fe<0){s.style.display="none";return}const e=K.types[fe],t=z.countLoaded(fe);s.style.display="block",s.innerHTML=`<div><b>${e.gene}</b> ${e.name}</div>
    <div class="sub" style="margin:3px 0 6px">${me(e.copies)} copies ${Ci()} · ${me(t)} in loaded tiles · ${Ri(e)}</div>
    <div class="grid2"><button class="small" id="flyNearest">Fly to nearest</button><button class="small" id="clearType">Clear highlight</button></div>
    <button class="small" id="soloType" style="width:100%;margin-top:5px">${wt?"Show all molecules":"Only this molecule"}</button>`,v("flyNearest").onclick=()=>Gi(fe),v("clearType").onclick=()=>Qe(-1),v("soloType").onclick=()=>Wt(!wt)}function cn(s){if(s=s.trim().toLowerCase(),!s)return[];const e=[];return K.types.forEach((t,i)=>{const n=t.gene.toLowerCase(),r=t.id.toLowerCase(),o=(t.uniprot||"").toLowerCase(),a=(t.name||"").toLowerCase(),c=(t.genes||"").toLowerCase();let l=0;n===s||r===s||o===s?l=100:n.startsWith(s)||r.startsWith(s)?l=60:c.split(/[;,\s]+/).includes(s)?l=55:a.includes(s)?l=30+(a.startsWith(s)?10:0):(c.includes(s)||o.startsWith(s)||(t.pdb||"").toLowerCase()===s)&&(l=20),l&&e.push({i,s:l+Math.log10(t.copies+1)})}),e.sort((t,i)=>i.s-t.s),e.slice(0,14).map(t=>t.i)}function Gi(s){let e=[];if(Ne)for(let u=Ne.off[s];u<Ne.off[s+1];u++)e.push(Ne.tiles[u]);else e=[...z.loaded.values()].filter(u=>z.nearestInTile(u,s,_.target)>=0).map(u=>u.idx);if(!e.length){Se(Ne?"No copies of this molecule were placed.":"No copy in the loaded tiles (this cell has no types_tiles.bin).");return}let t=-1,i=1e18;for(const u of e){const p=z.tileCenter(u),f=Ce(be(p,_.target));f<i&&(i=f,t=u)}const n=z.tileCenter(t),r=K.types[s],o=Math.max(90,r.br*9),a=u=>{const p=z.nearestInTile(u,s,n);if(p<0)return;const f=z.decode(u,p),b=ye(),m=_.state();m.target=f.p,m.dist=_.distForWidth(o,q.clientWidth/q.clientHeight),_.flyTo(m,900,()=>{xe(b,V(b,f.p)-r.br*.4)}),L.plane[3]=V(b,f.p)-r.br*.4;const g=z.poolIndex(u,p);Mt({kind:"inst",id:(As|g)>>>0,info:z.instanceAt(g)})};z.loaded.get(t);const c=ye(),l=_.state();l.target=n,l.dist=_.distForWidth(o*2.5,q.clientWidth/q.clientHeight),L.cutOn=!0,v("cutOn").checked=!0,(L.organelle||L.memColors)&&We("molecules"),_.flyTo(l,2200,()=>{xe(c,V(c,n)-20);const u=z.loaded.get(t);if(u)a(u);else{const p=f=>{f.idx===t&&(z.onTileLoaded.splice(z.onTileLoaded.indexOf(p),1),a(f))};z.onTileLoaded.push(p)}}),xe(c,V(c,n)-20)}async function xt(s,e,t=!0){const i=$.width/q.clientWidth;return O=!0,$.pick(s*i,e*i,t)}function Ri(s){return s.src==="PDB"?"PDB "+s.pdb:s.src==="AF-multimer"?"AlphaFold complex":s.src==="AF"?s.genes&&s.genes.includes(";")?"AlphaFold complex":"AlphaFold":"assembly unit"}function ai(s){return s.src==="PDB"&&!!s.pdb||!!s.model||s.src==="AF"&&!!s.uniprot&&!(s.genes||"").includes(";")}function Kt(s){const e=s>>>30;if(s===0)return{kind:"none",title:"Outside the cell"};if(e===1){const t=z.instanceAt(s&1073741823);return t?{kind:"inst",id:s,info:t,title:K.types[t.type].gene,sub:lt(t.region)}:{kind:"none",title:""}}if(e===2){const t=s>>>1&15,i=s&1,n=ri(t),r=i?"cytoplasmic leaflet":t===$.outerMem?"exoplasmic (outer) leaflet":"lumenal leaflet";return{kind:"lipid",id:s,mem:t,leaf:i,title:"Lipid bilayer",sub:`${n} · ${r}`}}if(e===3){const t=s>>>15&7,i=s&32767;if(t===6)return{kind:"free",id:s,fk:t,chain:i,...se.describe(i)};if(t===7)return{kind:"free",id:s,fk:t,chain:i,title:"Overview stand-in",sub:`${lt(i&31)} · one sampled molecule standing for its neighbourhood; zoom in or wait for the molecules to load`};const n=["mRNA","Linker DNA","β-1,3-glucan fibril","Mannan chain","pre-rRNA","FG repeats"][t]??"polymer",r=["nucleotide-resolution thread (schematic path)","between consecutive nucleosomes, 2 bp per bead","procedural, 36 glucose per bead","procedural α-mannan on a cell-wall mannoprotein","nascent ribosomal RNA","disordered domain of an FG nucleoporin (NSP1, NUP49, NUP57, NUP159), one bead per residue"][t]??"";return{kind:"free",id:s,fk:t,chain:i,title:n,sub:r}}if(s>=512&&s<528)return{kind:"band",id:s,title:"Membrane (cut face)",sub:ri(s-512)};if(s>=256&&s<320){const t=tn(s-256);return t&&t.code===ue.outsideCode?{kind:"label",id:s,title:t.display_name??"Edge of the imaged volume",sub:t.description??"the imaged volume ends here and truncates the cell; this flat face is not a cell surface and has no membrane"}:{kind:"label",id:s,title:t?t.display_name??t.name:"compartment",sub:"compartment (not loaded at this distance, or beyond the slab)"}}return{kind:"none",title:""}}function Mt(s){Ii=s,L.selId=s&&s.kind==="inst"?s.id>>>0:0,Bi(),O=!0}function Bi(){const s=v("inspect"),e=Ii;if(!e||e.kind==="none"){s.style.display="none";return}s.style.display="block";let t='<button class="close" id="inspClose">×</button>';if(e.kind==="inst"){const i=K.types[e.info.type],n=i.src==="PDB",r=i.nb,o=i.nnt;t+=`<h2>${i.gene}</h2><div>${i.name}</div><div style="margin-top:6px"><span class="badge ${n?"pdb":"af"}">${Ri(i)}</span>
      ${i.oligomer>1?`<span class="badge" style="background:#666">${i.oligomer}-mer</span>`:""}</div>
      <div class="kv">
      ${i.genes&&i.genes!==i.gene?`<div>Subunits</div><div style="word-break:break-word">${i.genes.split(/;\s*/).slice(0,40).join(", ")}${i.genes.split(";").length>40?" …":""}</div>`:""}
      ${i.uniprot?`<div>UniProt</div><div>${i.uniprot}</div>`:""}
      <div>Location</div><div>${lt(e.info.region)}</div>
      <div>Copies here</div><div>${i.copies.toLocaleString("en-US")} ${Ci()}</div>
      <div>Mass</div><div>${(i.mass/1e3).toFixed(1)} kDa</div>
      <div>Residues drawn</div><div>${(r-o).toLocaleString("en-US")} aa${o?` + ${o.toLocaleString("en-US")} nt`:""}</div>
      <div>Radius</div><div>${i.br.toFixed(1)} nm (Rg ${i.rg.toFixed(1)} nm)</div>
      ${!n&&i.plddt_mean!=null?`<div>Mean pLDDT</div><div>${i.plddt_mean.toFixed(1)} (${i.blob_res?`of the explicit residues; ${Math.round((i.plddt_frac_kept??1)*100)}% of residues explicit, the rest drawn as disorder blobs`:`${Math.round((i.plddt_frac_kept??1)*100)}% of residues kept, pLDDT ≥ 50`})</div>`:""}
      <div>Position</div><div>${e.info.p.map(a=>a.toFixed(1)).join(", ")} nm</div>
      </div>
      <div class="grid2"><button class="small" id="loadAtoms"${ai(i)?"":' disabled title="No single PDB or AlphaFold DB entry for this building block"'}>Load atomic model</button><button class="small" id="hlType">Highlight all</button>
      <button class="small" id="centerOn">Center view</button><button class="small" id="hideType">${Q[e.info.type]&2?"Show":"Hide"} this type</button></div>
      <div style="margin-top:9px">${i.uniprot?`<a href="https://www.uniprot.org/uniprotkb/${i.uniprot}" target="_blank">UniProt</a>`:""}
      ${n?`<a href="https://www.rcsb.org/structure/${i.pdb}" target="_blank">RCSB ${i.pdb}</a>`:""}
      ${ai(i)&&!n?`<a href="https://alphafold.ebi.ac.uk/entry/${i.model||i.uniprot}" target="_blank">AlphaFold DB</a>`:""}
      ${!i.uniprot&&i.genes&&!i.genes.includes(";")&&/^[A-Z0-9-]+$/.test(i.gene)&&!pn(i.id)&&oe.organism?.taxon?`<a href="https://www.uniprot.org/uniprotkb?query=gene_exact:${encodeURIComponent(i.gene)}+AND+organism_id:${oe.organism.taxon}" target="_blank">UniProt search</a>`:""}</div>`}else if(t+=`<h2>${e.title}</h2><div class="sub" style="font-size:12.5px">${e.sub||""}</div>`,e.kind==="lipid"){const i=H.lipids??{},n=Le.membranes.find(a=>a.code===e.mem),r=n&&i[n.name]||i.default||{},o=Object.entries(r).filter(([,a])=>typeof a=="number"&&a>0).map(([a,c])=>`${a} ${c}%`).join(", ");t+=`<p class="sub">Lipids are generated in your browser on the mesh of this membrane (${o||"composition not given"}${i.source?`; ${i.source}`:""}). They sit at 0.65 nm² per lipid and are removed where they would overlap protein.</p>`}s.innerHTML=t,v("inspClose").onclick=()=>Mt(null),e.kind==="inst"&&(v("loadAtoms").onclick=()=>dn(e.info.type),v("hlType").onclick=()=>Qe(e.info.type),v("centerOn").onclick=()=>{const i=_.state();i.target=e.info.p,_.flyTo(i,700)},v("hideType").onclick=()=>{Q[e.info.type]^=2,$.device.queue.writeBuffer($.typeFlags,0,Q),Bi(),O=!0})}let gt=null,rt=null;function un(){if(rt)return rt;const s="https://cdn.jsdelivr.net/npm/molstar@4.18.0/build/viewer/",e=t=>new Promise((i,n)=>{const r=document.createElement("link");r.rel="stylesheet",r.href=t+"molstar.css",document.head.appendChild(r);const o=document.createElement("script");o.src=t+"molstar.js",o.onload=()=>i(),o.onerror=()=>{r.remove(),o.remove(),n(new Error("Mol* failed to load"))},document.head.appendChild(o)});return rt=(window.__YC_EMBED__?e(s):e("molstar/").catch(()=>e(s))).catch(t=>{throw rt=null,t}),rt}async function dn(s){const e=K.types[s];v("molModal").style.display="flex",v("molTitle").textContent=`${e.gene} · ${e.name} · loading…`;try{await un();const t=window.molstar;gt?await gt.plugin.clear():gt=await t.Viewer.create("molHost",{layoutIsExpanded:!1,layoutShowControls:!1,layoutShowRemoteState:!1,layoutShowSequence:!0,layoutShowLog:!1,layoutShowLeftPanel:!1,viewportShowExpand:!1,viewportShowSelectionMode:!1,viewportShowAnimation:!1,collapseLeftPanel:!0,pdbProvider:"rcsb",emdbProvider:"rcsb"});let i="",n="";if(e.src==="PDB"&&e.pdb){i=`https://files.rcsb.org/download/${e.pdb}-assembly1.cif`,n=`https://www.rcsb.org/structure/${e.pdb}`;try{(await fetch(i,{method:"HEAD"})).ok||(i=`https://files.rcsb.org/download/${e.pdb}.cif`)}catch{i=`https://files.rcsb.org/download/${e.pdb}.cif`}}else{const o=e.model||e.uniprot;n=`https://alphafold.ebi.ac.uk/entry/${o}`;try{const c=await(await fetch(`https://alphafold.ebi.ac.uk/api/prediction/${o}`)).json();i=(Array.isArray(c)?c[0]:c)?.cifUrl}catch{}i||(i=e.model?`https://alphafold.ebi.ac.uk/files/${e.model}-model_v1.cif`:`https://alphafold.ebi.ac.uk/files/AF-${e.uniprot}-F1-model_v6.cif`)}await gt.loadStructureFromUrl(i,"mmcif",!1),v("molTitle").textContent=`${e.gene} · ${e.name} · ${e.src==="PDB"?"PDB "+e.pdb+" (biological assembly)":e.model?`AlphaFold DB predicted ${e.oligomer}-mer (full length, incl. low-pLDDT regions)`:"AlphaFold DB model (full length, incl. low-pLDDT regions)"}`;const r=v("molLink");r.href=n,r.textContent="Open source page"}catch(t){v("molTitle").textContent=`Could not load the atomic model: ${t?.message||t}. Internet access to RCSB/AlphaFold DB is needed.`}}let li=!1;function zi(){li||(li=!0,Se("Loading whole-cell organelle surfaces…"),$e(Ie.files.meshes).then(s=>{$.uploadOrganelleMeshes(s),O=!0}).catch(s=>Se(`No organelle surfaces: ${s?.message||s}`)))}let Gt=()=>{};function qi(){const s=L.memColors&&!L.organelle;v("modeSection").classList.toggle("on",!L.organelle&&!s),v("modeOrg").classList.toggle("on",L.organelle),v("modeMem").classList.toggle("on",s)}function fn(s){L.organelle=s,s&&zi(),qi(),O=!0}function We(s){s!=="membranes"&&L.memColors&&Gt(!1),fn(s==="organelles"),s==="membranes"&&Gt(!0)}function Ui(s){Fi=s;const e={low:[2.6,.75],med:[1.6,1],high:[1,1],ultra:[.6,1],auto:[1.6,1]},[t,i]=e[s];L.l0px=t,L.renderScale=i,$.resize(i),O=!0}function Rt(){const s=v("legend"),e=(i,n)=>`<div><span class="sw" style="background:${i}"></span>${n}</div>`,t=L.colorMode;if(t===0){const i=H.legend?.length?H.legend.map(n=>e(n.colour,n.label)):[...H.classes.map(n=>e(n.colour,n.name)),...Ni().map(n=>e(n.colour,n.label))];(H.polylines||H.classes.some(n=>n.key==="nucleosomes"))&&i.push(e(Hi(),"DNA (nucleosomal and linker)")),Bt()&&i.push(e(je[40],"lipid head"),e(je[41],"lipid tail")),H.features?.open_face&&i.push(e(je[61],"flat face: edge of the imaged volume")),s.innerHTML=i.join("")}else t===1?s.innerHTML=e("#4C8CD9","experimental (PDB)")+e("#F5A84C","AlphaFold model"):t===2?s.innerHTML=e("#0053D6","pLDDT > 90")+e("#65CBF3","70–90")+e("#FFDB13","50–70")+(K.types.some(i=>i.blob_res)?e("#FF7D45","< 50 (disorder blobs)"):"")+e("#B8B8B8","experimental (PDB)"):t===3?s.innerHTML='<div style="grid-column: 1 / 3"><div style="height:8px;border-radius:3px;background:linear-gradient(90deg,#440154,#3b528b,#21918c,#5ec962,#fde725)"></div><div style="display:flex;justify-content:space-between"><span>1</span><span>10³</span><span>10⁶ copies</span></div></div>':t===6?(s.innerHTML=K.modules.length?'<div class="sub" style="grid-column: 1 / 3">Click a module to highlight it</div>'+K.modules.map((i,n)=>`<div class="modsw${ct===n?" on":""}" data-m="${n}" title="${i.n} proteins"><span class="sw" style="background:${Li(n)}"></span>${i.label}</div>`).join("")+e("#D1D1CC","no module"):'<div style="grid-column: 1 / 3">No interaction modules in this build</div>',s.querySelectorAll(".modsw").forEach(i=>i.onclick=()=>{const n=Number(i.dataset.m);kt(ct===n?-1:n)})):t===5?s.innerHTML=he.filter(i=>ut(i.id)).map(i=>e(i.colour,lt(i.id))).join(""):s.innerHTML=""}const hn={soluble:"Soluble proteins",membrane:"Membrane proteins",shell:"Anchored, cortex, lamina",prepass:"Pre-placed assemblies"};function Ni(){const s=new Map;for(const e of he){if(!ut(e.id))continue;const t=e.group||e.kind||"other";s.has(t)||s.set(t,{key:t,label:hn[t]??t[0].toUpperCase()+t.slice(1),colour:e.colour,ids:[]}),s.get(t).ids.push(e.id)}return[...s.values()]}const Bt=()=>!!H.lipid_meshes||re&&re.nTri.some(s=>s>0),pn=s=>H.classes.find(e=>ki(s,e.patterns));function Vt(){return{lo:[...ue.bbox.lo],hi:[...ue.bbox.hi]}}function Di(s){const e=Vt(),t=H.features?.outside_molecules?.bbox_nm;if(t)for(let r=0;r<3;r++)e.lo[r]=Math.min(e.lo[r],t[0][r]),e.hi[r]=Math.max(e.hi[r],t[1][r]);let i=1/0,n=-1/0;for(let r=0;r<8;r++){const o=[r&1?e.hi[0]:e.lo[0],r&2?e.hi[1]:e.lo[1],r&4?e.hi[2]:e.lo[2]],a=V(s,o);i=Math.min(i,a),n=Math.max(n,a)}return[Math.floor(i-100),Math.ceil(n+100)]}function _e(){const s=L.plane[3],[e,t]=Di(ye()),i=v("planeD");i.min=String(e),i.max=String(t),i.value=String(Math.round(s)),v("planeDv").textContent=`${Number(s.toFixed(ke<.5?2:1))} nm`;const n=L.slab;v("slab").value=String(Math.round(Math.log(n/5)/Math.log(4400/5)*1e3)),v("slabv").textContent=Ei(n),["axX","axY","axZ"].forEach((r,o)=>v(r).classList.toggle("on",Math.abs(L.plane[o])>.999)),zt=!0}function mn(){const s=K.types.length;let e=0;for(const h of K.types)e+=h.copies;let t=0;for(let h=0;h<re.n;h++)t+=re.nInst[h];e||(e=t),v("cellTitle").textContent=oe.name,v("cellSub").innerHTML=`<i>${oe.organism?.name??""}</i> · ${oe.cell_type??""} · ${oe.state??""}`,v("subCount").textContent=`${(t/1e6).toFixed(t>1e8?0:1)} M macromolecules of ${s.toLocaleString("en-US")} species in the whole cell (${re.n.toLocaleString("en-US")} tiles, streamed around the view), each a PDB or AlphaFold structure`,v("switchCell").onclick=()=>{location.href=$t()},v("copyLink").onclick=()=>{const h=Oi();history.replaceState(null,"",h),navigator.clipboard?.writeText(h).then(()=>Se("Link to this view copied"),()=>Se("Link in the address bar"))};const i=v("colorMode"),n=h=>{const M=i.querySelector(`option[value="${h}"]`);M&&M.remove()};if(K.types.every(h=>h.plddt_mean==null)&&n("2"),K.modules.length||n("6"),De(Ie.files.meshes)&&(v("modeOrg").disabled=!0,v("modeOrg").title="This cell has no organelle surfaces",v("modeMem").disabled=!0,v("modeMem").title="This cell has no organelle surfaces"),!Bt()){const h=v("detailOn").parentElement;h.style.display="none"}H.features?.organelle_view_label&&(v("modeOrg").textContent=String(H.features.organelle_view_label));const r=v("views");if(ie.forEach((h,M)=>{const A=document.createElement("button");A.textContent=`${(M+1)%10===0&&M<10?0:M<9?M+1:""}${M<10?" · ":""}${h.name}`,A.title=h.caption,A.onclick=()=>{Oe(),Ge(M)},r.appendChild(A)}),v("tourBtn").onclick=()=>j?Oe():$i(),document.querySelectorAll(".dynHelp").forEach(h=>h.style.display=He?"":"none"),He){const h=document.createElement("button");h.className="small",h.textContent="Dynamics",h.title="Show / hide the tracer diffusion example (G)",h.onclick=()=>ji(),v("tourBtn").parentElement.prepend(h," ")}const o=v("search"),a=v("results");let c=0,l=[];const u=()=>{a.innerHTML=l.map((h,M)=>{const A=K.types[h];return`<div data-i="${h}" class="${M===c?"act":""}"><span class="nm"><b>${A.gene}</b> ${A.name}</span><span class="n">${me(A.copies)}</span></div>`}).join(""),a.querySelectorAll("div").forEach(h=>h.addEventListener("click",()=>{Qe(Number(h.dataset.i)),l=[],u(),o.value=""}))};o.addEventListener("input",()=>{l=cn(o.value),c=0,u()}),o.addEventListener("keydown",h=>{h.key==="ArrowDown"?(c=Math.min(l.length-1,c+1),u(),h.preventDefault()):h.key==="ArrowUp"?(c=Math.max(0,c-1),u(),h.preventDefault()):h.key==="Enter"&&l.length?(Qe(l[c]),Gi(l[c]),l=[],u(),o.value="",o.blur()):h.key==="Escape"&&(l=[],u(),o.blur()),h.stopPropagation()}),v("cutOn").onchange=h=>{L.cutOn=h.target.checked,O=!0};const p=h=>()=>{const M=[0,0,0];M[h]=V(_.fwd,[h===0?1:0,h===1?1:0,h===2?1:0])>=0?1:-1,L.cutOn=!0,v("cutOn").checked=!0,xe(M,V(M,_.target))};v("axX").onclick=p(0),v("axY").onclick=p(1),v("axZ").onclick=p(2),v("alignView").onclick=()=>{L.cutOn=!0,v("cutOn").checked=!0,Xe()},v("followView").onclick=()=>{ze=!ze,v("followView").classList.toggle("on",ze),ze&&Xe()},v("planeD").oninput=h=>{const M=Number(h.target.value),A=ye(),S=M-L.plane[3];_.target=N(_.target,B(A,S)),xe(A,M)};const f=v("nudgeStep");[...f.options].some(h=>Number(h.value)===ke)&&(f.value=String(ke)),f.onchange=()=>{ke=Number(f.value),_e(),f.blur();try{localStorage.setItem("yc.nudgeStep",String(ke))}catch{}};for(const[h,M]of[["nudgeBack",-1],["nudgeFwd",1]]){const A=v(h);let S=0,F=0;const I=()=>{clearTimeout(S),clearInterval(F)};A.addEventListener("pointerdown",G=>{G.preventDefault(),I(),we=null,v("sweepBtn").classList.remove("on"),yt(M*ke),S=window.setTimeout(()=>{F=window.setInterval(()=>yt(M*ke),60)},400)});for(const G of["pointerup","pointerleave","pointercancel"])A.addEventListener(G,I)}v("slab").oninput=h=>{const M=Number(h.target.value)/1e3;L.slab=5*Math.pow(4400/5,M),_e(),O=!0},v("sweepBtn").onclick=()=>{if(we){we=null,v("sweepBtn").classList.remove("on");return}const h=ye();L.cutOn=!0,v("cutOn").checked=!0;const[M,A]=Di(h);we={t0:performance.now(),d0:M,d1:A,dur:Math.max(3e4,(A-M)/4400*3e4/2)},_.target=N(_.target,B(h,M-L.plane[3])),v("sweepBtn").classList.add("on")},v("flipBtn").onclick=()=>{const h=ye(),M=_.state(),A=_.target,S=B(h,-1);xe(S,-L.plane[3]),M.fwd=B(M.fwd,-1),M.target=A,_.flyTo(M,1200)},v("modeSection").onclick=()=>We("molecules"),v("modeOrg").onclick=()=>We("organelles"),v("modeMem").onclick=()=>We("membranes"),v("colorMode").onchange=h=>{L.colorMode=Number(h.target.value),L.colorMode!==6&&ct>=0&&kt(-1),Rt(),O=!0},v("shaded").onchange=h=>{L.shaded=h.target.checked,O=!0},v("motion").onchange=h=>{L.motion=Number(h.target.value),h.target.blur(),O=!0},v("outlines").onchange=h=>{L.outline=h.target.checked?1:0,O=!0},Rt();const b=v("showList"),m=h=>h.reduce((M,A)=>M+A,0),g=m(re.nTri)>0,d=[...H.classes.filter(h=>h.own_switch!==!1&&Ht(h.patterns).length>0).map(h=>[h.name,h.colour,M=>gn(h.patterns,!M)]),m(re.nPoly)>0&&["RNA threads",je[48],h=>ci(0,h)],m(re.nPoly)>0&&["DNA",Hi(),h=>ci(1,h)],g&&["Lipids","#F3C643",h=>{L.showLipids=h,O=!0}],["Membranes","#F8E3A0",h=>{L.showMeshes=h,O=!0}],...Ni().map(h=>[h.label,h.colour,M=>Ft(h.ids,M)])].filter(Boolean),y=[],x=he.map(h=>h.id),T=d.findIndex(([h])=>h==="Membranes"),P=()=>{L.memColors=y.every((h,M)=>h.checked===(M===T))&&!De(Ie.files.meshes),L.memColors&&zi(),qi(),O=!0},E=h=>{d.forEach(([,,A],S)=>{y[S].checked=h(S),A(h(S))});const M=d.every((A,S)=>h(S));Ft(x,M),P()};d.forEach(([h,M,A],S)=>{const F=document.createElement("label");F.className="chk",F.innerHTML=`<input type="checkbox" checked><span class="sw" style="background:${M}"></span><span class="nm">${h}</span><a class="only" title="Show only ${h.toLowerCase()}">only</a>`;const I=F.querySelector("input");y.push(I),I.onchange=()=>{A(I.checked),P()},F.querySelector(".only").onclick=G=>{G.preventDefault(),G.stopPropagation(),E(W=>W===S)},b.appendChild(F)}),Gt=h=>E(h?(M=>M===T):(()=>!0)),v("showAll").onclick=()=>E(()=>!0),v("hideAll").onclick=()=>E(()=>!1);const k=v("regionList");he.forEach(h=>{if(!ut(h.id))return;const M=document.createElement("label");M.className="chk",M.innerHTML=`<input type="checkbox" checked data-r="${h.id}"><span class="sw" style="background:${h.colour}"></span>${lt(h.id)}`,M.querySelector("input").onchange=A=>Ft([h.id],A.target.checked),k.appendChild(M)}),v("quality").onchange=h=>Ui(h.target.value);const w=v("detailBudget");w.value=$.detail,w.title=`Molecules kept on the GPU at once (now ${$.detailUsed}). Changing it reloads the page.`,w.onchange=()=>{try{localStorage.setItem("yc.detail",w.value)}catch{}const h=new URL(location.href);h.searchParams.delete("detail"),location.href=h.href},v("detailOn").onchange=h=>{if(z.detailEnabled=h.target.checked,!z.detailEnabled)for(const M of z.loaded.values())M.det&&z.dropDetail(M);O=!0},v("shotBtn").onclick=Wi,v("helpBtn").onclick=()=>v("helpModal").style.display="flex",v("aboutBtn").onclick=()=>v("aboutModal").style.display="flex",v("aboutBody").innerHTML=qs(oe,H,he,{nTypes:s,nInst:t,hasLipids:Bt(),resample:Le.resample_check});{const h=Vt(),M=Math.max(h.hi[0]-h.lo[0],h.hi[1]-h.lo[1],h.hi[2]-h.lo[2])/1e3;v("zoomHelp").textContent=`Zoom (from the whole cell, about ${M.toFixed(M<10?1:0)} µm across, down to single residues; molecules stream in around the view centre)`}const C=async(h,M)=>{if(v("modelModal").style.display="flex",!h||De(h)){v("modelBody").innerHTML=`<h1>${M}</h1><p>This cell's data include no ${M.toLowerCase()}.</p>`;return}v("modelBody").innerHTML="<p>Loading…</p>";try{let A=await vs(h);He||(A=A.replace(/\n## Dynamics example[\s\S]*?(?=\n## |$)/,`
`)),v("modelBody").innerHTML=Us(A)}catch(A){v("modelBody").innerHTML=`<p>Could not load ${h}: ${A?.message||A}</p>`}};v("modelBtn").onclick=()=>C(Ie.files.model_doc,"Model details"),v("aboutModal").addEventListener("click",h=>{const M=h.target.id;M==="aboutToModel"&&(h.preventDefault(),v("aboutModal").style.display="none",v("modelBtn").click()),M==="aboutAttribution"&&(h.preventDefault(),v("aboutModal").style.display="none",C(oe.licence?.attribution??Ie.files.attribution,"Attribution")),M==="aboutSwitch"&&(h.preventDefault(),location.href=$t())}),document.querySelectorAll(".modal").forEach(h=>h.addEventListener("click",M=>{(M.target===h||M.target.classList.contains("close"))&&(h.style.display="none")})),v("molClose").onclick=()=>v("molModal").style.display="none",v("panelToggle").onclick=()=>{v("panel").classList.toggle("collapsed"),v("panelToggle").textContent=v("panel").classList.contains("collapsed")?"›":"‹"},_e(),Yt(),yn()}function ji(){if(se.visible){se.hide();return}const s=ie.findIndex(e=>e.dynamics&&(!se.data||e.dynamics===se.cur.region));s>=0?(Oe(),Ge(s)):se.show()}function gn(s,e){for(const t of Ht(s))e?Q[t]|=2:Q[t]&=-3;$.device.queue.writeBuffer($.typeFlags,0,Q),O=!0}function Hi(){return H.special_colours?.dna??je[49]}function ci(s,e){e?L.freeHide&=~(1<<s):L.freeHide|=1<<s,O=!0}function ut(s){const e=ut.cache??(ut.cache=new Set(K.types.flatMap(t=>Object.keys(t.regions??{}).map(Number))));return e.size===0||e.has(s)}function Ft(s,e){for(const t of s)e?Ye[t]|=1:Ye[t]&=-2;$.setPalette(Pi(he,Le,Ye,H)),document.querySelectorAll("#regionList input").forEach(t=>{t.checked=(Ye[Number(t.dataset.r)]&1)===1}),O=!0}function ui(s,e,t){const i=q.clientWidth/q.clientHeight,n=_.ray(s/q.clientWidth,e/q.clientHeight,i),r=N(_.eye,B(n,_.dist/V(n,_.fwd))),o=_.dist;_.zoom(t);const a=1-_.dist/o;_.target=N(_.target,B(be(r,_.target),a))}function Yt(){let s=null;const e=new Set,t=new Map;let i=null;const n=()=>{if(t.size<2)return null;const[o,a]=[...t.values()];return{d:Math.hypot(o.x-a.x,o.y-a.y),x:(o.x+a.x)/2,y:(o.y+a.y)/2}};q.addEventListener("contextmenu",o=>o.preventDefault()),q.addEventListener("pointerdown",o=>{if(q.setPointerCapture(o.pointerId),q.focus(),j&&Oe(),o.pointerType==="touch"&&(t.set(o.pointerId,{x:o.clientX,y:o.clientY}),t.size>=2)){s=null,i=n(),q.classList.remove("dragging");return}s={x:o.clientX,y:o.clientY,btn:o.button,moved:0,shift:o.shiftKey},q.classList.add("dragging")}),q.addEventListener("pointermove",o=>{if(t.has(o.pointerId)&&t.set(o.pointerId,{x:o.clientX,y:o.clientY}),i){const l=n();if(!l)return;l.d>8&&i.d>8&&ui(l.x,l.y,i.d/l.d);const u=_.pxPerNmAtUnit(q.clientHeight)/_.dist;_.pan(l.x-i.x,l.y-i.y,u),i=l,_.anim=null,O=!0;return}if(!s){bn(o.clientX,o.clientY);return}const a=o.clientX-s.x,c=o.clientY-s.y;if(s.x=o.clientX,s.y=o.clientY,s.moved+=Math.abs(a)+Math.abs(c),s.btn===2||s.btn===1||s.shift){const l=_.pxPerNmAtUnit(q.clientHeight)/_.dist;_.pan(a,c,l)}else _.orbit(a*.005,c*.005),ze&&Xe();_.anim=null,O=!0});const r=o=>{if(t.delete(o.pointerId),i){i=t.size>=2?n():null;const c=[...t.values()][0];!i&&c&&(s={x:c.x,y:c.y,btn:0,moved:99,shift:!1},q.classList.add("dragging"));return}if(!s)return;const a=s.moved<4&&s.btn===0;s=null,q.classList.remove("dragging"),a&&xt(o.offsetX,o.offsetY).then(c=>{const l=Kt(c.id);Mt(l.kind==="inst"||l.kind==="lipid"||l.kind==="free"||l.kind==="band"?l:null)})};q.addEventListener("pointerup",r),q.addEventListener("pointercancel",r),q.addEventListener("dblclick",o=>{xt(o.offsetX,o.offsetY).then(a=>{if(a.depth<=0)return;const c=_.near(),l=c/a.depth,u=q.clientWidth/q.clientHeight,p=_.ray(o.offsetX/q.clientWidth,o.offsetY/q.clientHeight,u),f=l/V(p,_.fwd),b=N(_.eye,B(p,f)),m=_.state();m.target=b,m.dist=Math.max(_.minDist*4,_.dist*.55),_.flyTo(m,900)})}),q.addEventListener("wheel",o=>{o.preventDefault();const a=o.deltaY||o.deltaX,c=o.deltaMode===1?a*30:a;if(o.altKey)yt(Math.sign(c)*ke*Math.min(4,Math.abs(c)/100));else if(o.shiftKey){const l=ye(),u=Math.max(1,Math.min(L.slab,_.dist*.05))*Math.sign(c)*Math.min(4,Math.abs(c)/60+.5);_.target=N(_.target,B(l,u)),xe(l,L.plane[3]+u)}else ui(o.offsetX,o.offsetY,Math.exp(c*.0015*(o.metaKey?.125:1)));_.anim=null,j&&Oe(),O=!0},{passive:!1}),window.addEventListener("keydown",o=>{if(o.target.tagName==="INPUT"||o.target.tagName==="SELECT")return;const a=o.key.toLowerCase();if(e.add(a),a==="c")L.cutOn=!L.cutOn,v("cutOn").checked=L.cutOn,O=!0;else if(a==="v")L.cutOn=!0,v("cutOn").checked=!0,Xe();else if(a==="[")L.slab=Math.max(5,L.slab/1.25),_e(),O=!0;else if(a==="]")L.slab=Math.min(4400,L.slab*1.25),_e(),O=!0;else if(a===","||a==="."||o.code==="Comma"||o.code==="Period"){const c=a==="."||o.code==="Period";yt((c?1:-1)*(o.altKey?ke:Math.max(2,L.slab*.25)))}else if(a==="o")We(L.organelle?"molecules":"organelles");else if(a==="m")We(L.memColors&&!L.organelle?"molecules":"membranes");else if(a==="t")j?Oe():$i();else if(a==="p")Wi();else if(a==="g"&&He)ji();else if(a==="k"&&He&&se.visible)se.setPlaying(!se.playing);else if(a==="escape")Mt(null),Qe(-1);else if(/^[0-9]$/.test(a)){const c=a==="0"?9:Number(a)-1;c<ie.length&&(Oe(),Ge(c))}}),window.addEventListener("keyup",o=>e.delete(o.key.toLowerCase())),window.addEventListener("blur",()=>e.clear()),Yt.keys=e,window.addEventListener("resize",()=>{$.resize(L.renderScale),O=!0})}let di=0,It=!1;function bn(s,e){const t=performance.now();It||t-di<90||(di=t,It=!0,xt(s,e,!1).then(i=>{It=!1;const n=Kt(i.id),r=v("hover");if(!n.title||n.kind==="none"){r.style.display="none";return}let o=`<b>${n.title}</b>`;if(n.kind==="inst"){const a=K.types[n.info.type];o+=` · ${a.name} <span style="color:#aaa">· ${n.sub}</span>`}else o+=` <span style="color:#aaa">· ${n.sub}</span>`;r.innerHTML=o,r.style.display="block",r.style.left=`${s+14}px`,r.style.top=`${e+12}px`}))}q.addEventListener("pointerleave",()=>v("hover").style.display="none");let zt=!0,fi=0,Ae=null;const ot={data:null};function yn(){const s=v("minimap");s.addEventListener("click",e=>{if(!Ae)return;const t=s.getBoundingClientRect(),i=((e.clientX-t.left)/t.width*2-1)*Ae.ext,n=(1-(e.clientY-t.top)/t.height*2)*Ae.ext,r=N(Ae.c,N(B(Ae.u,i),B(Ae.v,n))),o=_.state();o.target=r,_.flyTo(o,1200),j&&Oe()})}function qt(s){const e=v("minimap"),t=e.getContext("2d"),i=e.width,n=e.height,r=L.cutOn?ye():_.fwd,o=L.cutOn?L.plane[3]:V(_.fwd,_.target);if(zt&&s-fi>250){zt=!1,fi=s;let d=be(_.right,B(r,V(_.right,r)));Ce(d)<.001&&(d=J(Ee(r,[0,0,1]))),d=J(d);let y=Ee(r,d);V(y,_.up)<0&&(y=B(y,-1));const x=Vt(),T=.55*Math.max(x.hi[0]-x.lo[0],x.hi[1]-x.lo[1],x.hi[2]-x.lo[2]),P=[(x.lo[0]+x.hi[0])/2,(x.lo[1]+x.hi[1])/2,(x.lo[2]+x.hi[2])/2],E=N(B(r,o),be(P,B(r,V(r,P))));Ae={u:d,v:y,c:E,ext:T};const k=120,w=t.createImageData(k,k),C=[],h=new Set([ue.exteriorCode,ue.outsideCode]);for(const M of Le.labels)C[M.code]=Mi(M.fill??xi).map(A=>Math.round(A*255)),M.fill||h.add(M.code);for(let M=0;M<k;M++)for(let A=0;A<k;A++){const S=((A+.5)/k*2-1)*T,F=(1-(M+.5)/k*2)*T,I=N(E,N(B(d,S),B(y,F))),G=ue.label(I[0],I[1],I[2]),W=C[G]??[200,200,200],Y=4*(M*k+A);w.data[Y]=W[0],w.data[Y+1]=W[1],w.data[Y+2]=W[2],w.data[Y+3]=h.has(G)||G<0?0:255}ot.data=w}if(!ot.data||!Ae)return;const a=qt.tmp||(qt.tmp=document.createElement("canvas"));a.width=ot.data.width,a.height=ot.data.height,a.getContext("2d").putImageData(ot.data,0,0),t.clearRect(0,0,i,n),t.imageSmoothingEnabled=!0,t.drawImage(a,0,0,i,n);const c=Ae,l=d=>{const y=be(d,c.c);return[(V(y,c.u)/c.ext+1)/2*i,(1-V(y,c.v)/c.ext)/2*n]},u=q.clientWidth/q.clientHeight,p=_.dist*Math.tan(_.fovy/2),f=p*u,b=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([d,y])=>l(N(_.target,N(B(_.right,d*f),B(_.up,y*p)))));t.strokeStyle="#FF9400",t.lineWidth=3,t.beginPath(),b.forEach(([d,y],x)=>x?t.lineTo(d,y):t.moveTo(d,y)),t.closePath(),t.stroke();const[m,g]=l(_.target);t.fillStyle="#FF9400",t.beginPath(),t.arc(m,g,5,0,7),t.fill(),v("mmLabel").textContent=L.cutOn?`plane ${Math.round(o)} nm`:"view plane"}function Wi(){const s=L.renderScale;$.resize(2*s),L.renderScale=2*s,Vi(!0),q.toBlob(e=>{if(e){const t=document.createElement("a");t.href=URL.createObjectURL(e),t.download=`${oe.id}_${new Date().toISOString().replace(/[:.]/g,"-").slice(0,19)}.png`,t.click(),setTimeout(()=>URL.revokeObjectURL(t.href),5e3)}L.renderScale=s,$.resize(s),O=!0},"image/png"),Se("Screenshot saved (2× resolution)")}function vn(){const s=z.totals(),e=$.stats,t=ge.length>3?1e3/(ge.reduce((l,u)=>l+u)/ge.length):0,i=z.pendingForView();v("hud").innerHTML=`<b>${me(s.inst)}</b> molecules in ${s.tiles} tiles${i?` · <span style="color:#FF9400">streaming ${i}</span>`:""}${z.starved?` · <span style="color:#FF9400">budget of ${me(s.instCap)} molecules reached (thinner slab or higher Detail loads more)</span>`:""}${z.whole&&L.cutOn&&s.secWant?` · section ${Math.round(100*s.secHave/s.secWant)}% of ${s.secWant} tiles`:""}${s.thin<1?` · <span style="color:#FF9400">${Math.round(100*s.thin)}% of the molecules per tile (budget; zoom in or raise Detail for all)</span>`:""}${s.ovSpheres?` · ${me(s.ovSpheres)} stand-ins`:""}<br>
    drawn: <b>${me(e.ninst)}</b> in view · ${me(e.l0*64)} residue beads (≤) · ${me(e.l1*16)} LOD1 · ${me(e.l2)} LOD2 · ${me(e.lip)} lipids · ${me(e.fre)} polymer beads<br>
    ${t?`${t.toFixed(0)} fps · `:""}LOD bead ≥ ${L.l0px.toFixed(1)} px · GPU pools ${$.gpuMemoryMB().toFixed(0)} MB · ${(z.bytesLoaded/1048576).toFixed(0)} MB streamed${$.adapterInfo?" · "+$.adapterInfo:""}`;const n=$.width/q.clientWidth,r=_.pxPerNmAtUnit($.height)/_.dist/n,o=120/r,a=Math.pow(10,Math.floor(Math.log10(o))),c=[1,2,5,10].map(l=>l*a).reduce((l,u)=>Math.abs(u-o)<Math.abs(l-o)?u:l);v("scalebar").querySelector(".bar").style.width=`${c*r}px`,v("scalebar").querySelector("span").textContent=Ei(c)}let Ki=0,Pt=!1;const hi=15e5;let Ve=1,pi=null,mi=0;function Vi(s=!1){const e=performance.now(),t=_.eye;L.extCull=z.extCull&&!L.cutOn&&ue.domainDepth(t[0],t[1],t[2])<=0;let i=s||e-$.lastStatsT>400,n=L;z.extCull&&($.stats!==pi&&(pi=$.stats,$.stats.l0>hi?Ve=Math.min(10,Ve*1.3):$.stats.l0<.4*hi&&(Ve=Math.max(1,Ve/1.15))),e-mi>250&&(i=!0,mi=e),Ve>1&&(n={...L,l0px:L.l0px*Ve})),$.frame(_,n,z.meshDraws(),i),$.lastStatsT=performance.now(),Pt=!0,$.device.queue.onSubmittedWorkDone().then(()=>{Ki=performance.now()-e,Pt=!1})}let gi=0;function Yi(){z.update(_,q.clientWidth/q.clientHeight,L.cutOn,L.plane,L.slab,L.organelle||L.memColors,$.height),jt=performance.now(),(z.inflight||z.detInflight)&&(O=!0)}setInterval(()=>{z&&performance.now()-jt>150&&Yi()},150);function Xi(s){requestAnimationFrame(Xi);const e=Ct?s-Ct:16;Ct=s;const t=Yt.keys;if(t&&t.size){const i=_.dist*.9*e/1e3;let n=[0,0,0];t.has("w")&&(n=N(n,B(_.fwd,i))),t.has("s")&&(n=N(n,B(_.fwd,-i))),t.has("a")&&(n=N(n,B(_.right,-i))),t.has("d")&&(n=N(n,B(_.right,i))),t.has("q")&&(n=N(n,B(_.up,-i))),t.has("e")&&(n=N(n,B(_.up,i))),t.has("z")&&_.roll(-e*.0015),t.has("x")&&_.roll(e*.0015),(Ce(n)>0||t.has("z")||t.has("x"))&&(_.fly(n),O=!0,ze&&Xe())}if(_.step(s)&&(O=!0,ze&&!j&&Xe()),we){const i=Math.min(1,(s-we.t0)/we.dur),n=ye(),r=we.d0+(we.d1-we.d0)*i;_.target=N(_.target,B(n,r-L.plane[3])),L.plane[3]=r,_e(),i>=1&&(we=null,v("sweepBtn").classList.remove("on")),O=!0}if(ln(s),L.motion>0&&(O=!0),se.tick(e)&&(O=!0),s-jt>90&&Yi(),$.pickQueue.length&&!$.pickBusy&&(O=!0),O&&!Pt){if(O=!1,Vi(),ge.push(e),ge.length>30&&ge.shift(),Fi==="auto"&&ge.length>=20){const i=ge.reduce((n,r)=>n+r)/ge.length;i>45&&L.l0px<3.5?(L.l0px=Math.min(3.5,L.l0px*1.15),ge.length=0):i<22&&L.l0px>.9&&(L.l0px=Math.max(.9,L.l0px/1.1),ge.length=0)}setTimeout(()=>{O=O||$.statsBusy},0)}else O||(ge.length=0);s-gi>300&&(gi=s,vn(),qt(s),fe>=0&&z.inflight&&Lt())}nn();
