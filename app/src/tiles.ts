// Streaming tile manager: decides which 200 nm tiles are needed for the current view and cut, loads them
// through web workers, and manages GPU pool pages (instances, lipids, free spheres) with LRU eviction.
// origin: jurkat/viewer/app/src/tiles.ts (Jurkat viewer v7). Changed: YCT2 index (grid origin, per-tile shard paths),
// tile-state grid sized from index.json, domain depth from the generic geometry evaluator; the v7 sub-volume cube and the
// YCO1 overview stand-ins are not used by YCT2 exports (no LOD1 files yet: compartment colours show until tiles load).
import { TileIndex, Library, tkey, ctx } from './data';
import { GeomEval } from './geometry';
import { Renderer, MeshDraw } from './renderer';
import { PAGE, SPAGE } from './shaders';
import { Camera } from './camera';
import { V3, dot, sub, len } from './math';
import TileWorker from './worker.ts?worker&inline';

const MOL_MARGIN = 70;
const n0 = (idx: TileIndex) => idx.n > 0;
// exterior view (no cut): only the outer wall is visible above the backdrop drawn at the mannan/glucan boundary
// (shaders.ts fsFill), so tiles reaching less than this deep below the cell surface are loaded
const SHELL_DEPTH = 60;
// whole-cell section: tiles are uploaded clipped to the slab +- a margin (worker.ts clipTile), so plane moves within the
// margin need no reload; a tile is re-clipped when the slab leaves its range, once the plane has rested RECLIP_MS.
// The margin is the largest of CLIP_MS whose estimated section total fits the budget (a 200 nm margin would triple
// a 60 nm section).
const CLIP_MS = [100, 60, 30, 15, 6], RECLIP_MS = 250;
// when even the narrowest margin (or, without a cut, the visible shell) exceeds the budget, every tile of the view is
// uploaded thinned to the largest of THIN (fraction of its molecules, worker.ts keepHash) whose estimate fits, so the
// whole section shows molecules at a lower density instead of a full-density patch around the view centre (the YCT2
// exports have no overview stand-ins). Below the smallest fraction the view centre goes first, as before.
const THIN = [1, 0.75, 0.55, 0.4, 0.3, 0.22, 0.16, 0.12];
type Clip = { n: V3; lo: number; hi: number; d: number; slab: number } | null;

export class PageAlloc {
  used: Uint8Array; n: number; count = 0; high = 0;
  first = 0;                                          // no free page below this index
  constructor(n: number) { this.n = n; this.used = new Uint8Array(n); }
  alloc(k: number): number[] | null {
    if (k <= 0) return [];
    if (this.n - this.count < k) return null;
    const out: number[] = [];
    let i = this.first;
    for (; i < this.n && out.length < k; i++) if (!this.used[i]) { this.used[i] = 1; out.push(i); }
    this.first = i;
    this.count += k;
    this.high = Math.max(this.high, out[out.length - 1] + 1);
    return out;
  }
  free(p: number[]) {
    for (const i of p) { if (this.used[i]) { this.used[i] = 0; this.count--; if (i < this.first) this.first = i; } }
    while (this.high > 0 && !this.used[this.high - 1]) this.high--;
  }
  get freeCount() { return this.n - this.count; }
}

export interface LoadedTile {
  idx: number; slot: number; lo: V3; inst: Uint32Array; nInst: number; pages: number[];
  basePages: number[]; nBase: number; lipPages: number[]; detPages: number[]; nLip: number; nDet: number;
  vb: GPUBuffer | null; ib: GPUBuffer | null; nIdx: number; lastUsed: number;
  det: null | { n: V3; a: number; b: number; shell: boolean }; detPending: boolean; underMesh: boolean;
  baseFreeMissing: boolean;
  clip: Clip; reclip: boolean; nFull: number;          // range the upload was clipped to (null: whole tile)
  thin: number;                                       // fraction of the tile's molecules uploaded (THIN)
}

export class TileManager {
  idx: TileIndex; r: Renderer; lib: Library; ev: GeomEval; TILE: number; HALF_DIAG: number;
  workers: Worker[] = [];
  state: Uint8Array;
  loaded = new Map<number, LoadedTile>();
  instA: PageAlloc; lipA: PageAlloc; freeA: PageAlloc;
  slots: number[] = [];
  pageTile: Int32Array; pageLocal: Uint32Array;
  tileState: Uint32Array<ArrayBuffer>;
  desired: number[] = []; desiredSet = new Set<number>();
  inflight = 0; maxInflight = 12;
  clipNow: Clip = null; planeKey = ''; planeT = 0;     // whole-cell cut: current clip range, last plane change
  thinNow = 1;                                        // keep fraction of the current view (THIN; 1 = every molecule)
  secWant = 0; secHave = 0;                            // tiles meeting the section / of those with molecules loaded
  detInflight = 0; maxDetInflight = 3;
  frameNo = 0;
  onChange: () => void = () => {};
  onTileLoaded: ((t: LoadedTile) => void)[] = [];
  bytesLoaded = 0; tilesLoadedTotal = 0; starved = false; detailStats = { lipids: 0 };
  detailEnabled = true;
  lastLoadErr = '';
  shellRange: Float32Array | null = null;
  deepAt = SHELL_DEPTH; outAt = -MOL_MARGIN;           // exterior view: tiles deeper / further out than this are skipped
  whole = true;                                       // budgeted, centre-first streaming (always, for YCT2 exports)
  keepOutside = false;                                // exterior view also streams tiles wholly outside the cell (features.json
                                                      // outside_molecules: E. coli flagella reach microns beyond the surface)
  extCull = false;                                    // flag instances hidden below the cell surface at upload (markHidden), for
                                                      // the exterior-view cull (renderer FrameState.extCull)

  constructor(idx: TileIndex, r: Renderer, lib: Library, ev: GeomEval, nWorkers: number, init: any) {
    this.idx = idx; this.r = r; this.lib = lib; this.ev = ev;
    this.TILE = idx.tileNm; this.HALF_DIAG = idx.tileNm * Math.sqrt(3) / 2;
    this.state = new Uint8Array(idx.n);
    this.tileState = new Uint32Array(idx.dims[0] * idx.dims[1] * idx.dims[2]);
    this.instA = new PageAlloc(r.instPages); this.lipA = new PageAlloc(r.lipPages); this.freeA = new PageAlloc(r.freePages);
    for (let s = r.maxSlots - 1; s >= 0; s--) this.slots.push(s);
    this.pageTile = new Int32Array(r.instPages).fill(-1); this.pageLocal = new Uint32Array(r.instPages);
    for (let w = 0; w < nWorkers; w++) {
      const wk: Worker = new TileWorker();
      wk.onmessage = (e) => this.onMessage(e.data);
      wk.postMessage({ cmd: 'init', base: ctx.base, ver: ctx.ver, split: ctx.split, tileNm: idx.tileNm, qOrg: idx.qOrg, qRange: idx.qRange,
        origin: idx.origin, libTag: idx.libTag, rawBudgetMB: Math.round(rawBudgetMB() / nWorkers), polyQ: idx.polyQ,
        types: lib.types.map(t => ({ bo: t.bo, nb: t.nb, br: t.br })), ...init });
      this.workers.push(wk);
    }
    this.maxInflight = 16;
  }

  /** worker request fields for tile i: coordinates, plus the byte range in its block shard (whole-cell builds) */
  tileMsg(i: number): any {
    const m: any = { idx: i, ix: this.idx.ix[i], iy: this.idx.iy[i], iz: this.idx.iz[i], nVert: this.idx.nVert[i], nTri: this.idx.nTri[i],
      shard: { path: this.idx.shard[i], off: this.idx.off[i], n: this.idx.gz[i] } };
    if (this.clipNow) m.clip = this.clipNow;
    if (this.thinNow < 1) m.thin = this.thinNow;
    return m;
  }
  /** worker of tile i: by block shard (one worker resolves and caches each shard) */
  workerFor(i: number): Worker {
    const p = this.idx.shard[i]; let h = 0;
    for (let k = 0; k < p.length; k++) h = (Math.imul(h, 31) + p.charCodeAt(k)) >>> 0;
    return this.workers[h % this.workers.length];
  }
  /** the loaded upload of t holds everything the current view needs */
  covered(t: LoadedTile) {
    if (Math.abs(t.thin - this.thinNow) > 1e-6) return false;
    const c = this.clipNow;
    if (!c) return t.clip === null;
    if (!t.clip) return true;                           // whole tile (loaded without a cut): covers any slab
    const n = t.clip.n, d = c.d, e = c.d + c.slab;
    return n[0] * c.n[0] + n[1] * c.n[1] + n[2] * c.n[2] > 0.99995 && t.clip.lo <= d + 0.5 && t.clip.hi >= e - 0.5;
  }
  /** instances tile i will occupy: the loaded count when current, else the slab share of its full count */
  cost(i: number, c: Clip = this.clipNow, thin = this.thinNow) {
    const t = this.loaded.get(i);
    if (t && thin === this.thinNow && this.covered(t)) return t.nInst;
    const N = this.idx.nInst[i] * thin;
    if (!c) return Math.ceil(N);
    const ctr = this.tileCenter(i), s = dot(c.n, ctr), h = this.TILE / 2 * (Math.abs(c.n[0]) + Math.abs(c.n[1]) + Math.abs(c.n[2]));
    const ov = Math.min(c.hi + 10, s + h) - Math.max(c.lo - 10, s - h);
    return Math.ceil(N * Math.max(0, Math.min(1, ov / (2 * h))));
  }
  /** set or clear bits of one tile's entry in the tile-state grid (and upload only that entry) */
  setTileBits(ix: number, iy: number, iz: number, set: number, clear: number) {
    const k = tkey(this.idx, ix, iy, iz);
    if (k < 0) return;
    const v = (this.tileState[k] & ~clear) | set;
    if (v === this.tileState[k]) return;
    this.tileState[k] = v;
    this.r.device.queue.writeBuffer(this.r.tileState, k * 4, this.tileState, k, 1);
  }

  tileCenter(i: number): V3 { const o = this.idx.origin, t = this.TILE; return [o[0] + (this.idx.ix[i] + 0.5) * t, o[1] + (this.idx.iy[i] + 0.5) * t, o[2] + (this.idx.iz[i] + 0.5) * t]; }

  // ---------------------------------------------------------------- desired set
  update(cam: Camera, aspect: number, cutOn: boolean, plane: number[], slab: number, organelle: boolean, heightPx: number) {
    this.frameNo++;
    if (organelle) { this.desired = []; this.desiredSet.clear(); return; }   // surfaces only: nothing to stream (loaded tiles stay cached)
    const eye = cam.eye, fr = cam.frustum(aspect), n = this.idx.n;
    const nn: V3 = [plane[0], plane[1], plane[2]];
    const mkClip = (m: number): Clip => ({ n: nn, lo: plane[3] - m, hi: plane[3] + slab + m, d: plane[3], slab });
    this.clipNow = this.whole && cutOn ? mkClip(CLIP_MS[0]) : null;
    const pk = cutOn ? `${plane.join(',')},${slab}` : 'off', now = performance.now();
    if (pk !== this.planeKey) { this.planeKey = pk; this.planeT = now; }
    const ext = this.TILE / 2 * (Math.abs(nn[0]) + Math.abs(nn[1]) + Math.abs(nn[2]));
    const cand: { i: number; d: number }[] = [];
    for (let i = 0; i < n; i++) {
      const c = this.tileCenter(i);
      const rel = sub(c, eye);
      const rs = this.HALF_DIAG + MOL_MARGIN;
      let ok = true;
      for (let k = 0; k < 5; k++) if (fr[4 * k] * rel[0] + fr[4 * k + 1] * rel[1] + fr[4 * k + 2] * rel[2] + fr[4 * k + 3] < -rs) { ok = false; break; }
      if (!ok) continue;
      if (cutOn) {
        const s = dot(nn, c) - plane[3];
        if (s + ext + MOL_MARGIN < 0 || s - ext - MOL_MARGIN > slab) continue;
      } else {
        // samples 100 nm apart: every point of the tile is within 87 nm of one (the depth field is clamped
        // inside the surface, so the tile centre alone cannot tell the shell from the interior; deepAt, outAt)
        const sr = this.tileShellRange();
        if (sr[5 * i + 1] < this.outAt) {
          if (!this.keepOutside) continue;                // wholly outside the cell: only molecules placed outside (flagella)
        } else {
          if (sr[5 * i] > this.deepAt) continue;
          // front side only (the rest is hidden behind the wall): the eye at most 300 nm behind the local tangent plane
          const toEye = sub(eye, c), o = 5 * i + 2;
          if (sr[o] * toEye[0] + sr[o + 1] * toEye[1] + sr[o + 2] * toEye[2] < -300) continue;
        }
      }
      // whole cell with a cut: the view centre first (the section around what is looked at), else nearest to the eye
      cand.push({ i, d: this.whole && cutOn ? len(sub(c, cam.target)) + 0.1 * len(rel) : len(rel) });
    }
    cand.sort((a, b) => a.d - b.d);
    let budget = this.r.instPages * PAGE * 0.94, slots = this.r.maxSlots - 8;
    if (this.clipNow) {                                 // widest margin whose section estimate fits (half a page waste per tile)
      for (const m of CLIP_MS) {
        const c = mkClip(m); let tot = 0;
        for (const x of cand) tot += this.cost(x.i, c, 1) + PAGE / 2;     // at full density (thinning comes after)
        this.clipNow = c;
        if (tot <= 0.9 * budget) break;
      }
    }
    // pool pages the whole view takes at keep fraction th (as the desired-set loop below counts them)
    const pages = (th: number) => { let p = 0; for (const x of cand) p += Math.ceil(this.cost(x.i, this.clipNow, th) / PAGE); return p * PAGE; };
    // the view does not fit: the densest THIN level that does. A denser level than the current one is taken only with
    // 5% to spare (no flip-flop while estimates turn into loaded counts). More tiles than slots: centre first, unthinned
    let th = 1;
    if (cand.length <= slots && pages(1) > budget) {
      th = THIN[THIN.length - 1];
      for (const f of THIN) if (pages(f) <= budget) { th = f; break; }
    }
    if (th > this.thinNow && pages(th) > 0.95 * budget) th = this.thinNow;
    if (th !== this.thinNow) { this.thinNow = th; this.planeT = now; }   // re-thinning waits for the view to rest, like re-clipping
    const settled = now - this.planeT > RECLIP_MS;
    const des: number[] = [];
    for (const c of cand) {
      const ni = this.cost(c.i);
      if (ni > budget || slots <= 0) { this.starved = true; break; }
      budget -= Math.ceil(ni / PAGE) * PAGE; slots--;
      des.push(c.i);
    }
    if (des.length === cand.length) this.starved = false;
    this.desired = des; this.desiredSet = new Set(des);
    this.secWant = cand.length; this.secHave = 0;
    for (const c of cand) { const t = this.loaded.get(c.i); if (t && this.covered(t)) this.secHave++; }
    for (const i of des) { const t = this.loaded.get(i); if (t) t.lastUsed = this.frameNo; }
    // request loads (nearest first): missing tiles, then (once the plane rests) tiles whose clip no longer covers the slab
    for (const i of des) {
      if (this.inflight >= this.maxInflight) break;
      if (this.state[i] === 0) {
        this.state[i] = 1; this.inflight++;
        this.workerFor(i).postMessage({ cmd: 'load', ...this.tileMsg(i) });
      } else if (this.state[i] === 2) {
        const t = this.loaded.get(i)!;
        if (t.reclip || this.covered(t)) continue;
        // while the plane moves (sweep, dragging) only uploads that no longer reach the slab at all are re-clipped
        const c = this.clipNow;
        if (!settled && !(c && t.clip && (t.clip.hi < c.d || t.clip.lo > c.d + c.slab))) continue;
        t.reclip = true; this.inflight++;
        this.workerFor(i).postMessage({ cmd: 'load', ...this.tileMsg(i) });
      }
    }
    this.updateDetail(cam, cutOn, plane, slab, heightPx);
  }

  // per tile: min and max depth below the cell surface over 3x3x3 samples, then the outward surface normal there
  // (layout [min, max, nx, ny, nz] at 5 * i; zero normal where the field is clamped)
  tileShellRange(): Float32Array {
    if (this.shellRange) return this.shellRange;
    const n = this.idx.n, sr = new Float32Array(5 * n), T = this.TILE, o = this.idx.origin, ev = this.ev;
    for (let i = 0; i < n; i++) {
      const x0 = o[0] + this.idx.ix[i] * T, y0 = o[1] + this.idx.iy[i] * T, z0 = o[2] + this.idx.iz[i] * T;
      let lo = Infinity, hi = -Infinity;
      for (let a = 0; a <= 2; a++) for (let b = 0; b <= 2; b++) for (let k = 0; k <= 2; k++) {
        const d = ev.domainDepth(x0 + T / 2 * a, y0 + T / 2 * b, z0 + T / 2 * k);
        lo = Math.min(lo, d); hi = Math.max(hi, d);
      }
      const nrm = ev.domainNormal(x0 + T / 2, y0 + T / 2, z0 + T / 2, 60);
      sr[5 * i] = lo; sr[5 * i + 1] = hi; sr.set(nrm, 5 * i + 2);
    }
    // the depth field is stored in a narrow band and clamped beyond it (Jurkat v9: +-64 nm), so a tile whose samples
    // all read the clamp value is deep inside (or far outside) even if the clamp is below SHELL_DEPTH + hs
    let fmax = -Infinity, fmin = Infinity;
    for (let i = 0; i < n; i++) { fmax = Math.max(fmax, sr[5 * i + 1]); fmin = Math.min(fmin, sr[5 * i]); }
    const hs = this.HALF_DIAG / 2;
    this.deepAt = Math.min(SHELL_DEPTH + hs, fmax - 0.5);
    this.outAt = Math.max(-hs - MOL_MARGIN, fmin + 0.5);
    return (this.shellRange = sr);
  }

  // ---------------------------------------------------------------- procedural detail near the camera
  updateDetail(cam: Camera, cutOn: boolean, plane: number[], slab: number, heightPx: number) {
    if (!this.detailEnabled) return;
    const eye = cam.eye, pxu = cam.pxPerNmAtUnit(heightPx);
    const nn: V3 = [plane[0], plane[1], plane[2]];
    const need = Math.min(slab, 250);
    const elig: { t: LoadedTile; d: number }[] = [];
    for (const i of this.desired) {
      const t = this.loaded.get(i);
      if (!t) continue;
      if (this.idx.nTri[i] === 0) continue;               // lipids need the tile's membrane mesh (YCT2 MESH section)
      const c = this.tileCenter(i);
      const dist = Math.max(1, len(sub(c, eye)) - this.HALF_DIAG);
      const pxPerNm = pxu / dist;
      if (pxPerNm * 0.55 < 0.8) continue;
      if (!cutOn) continue;
      elig.push({ t, d: dist });
    }
    elig.sort((a, b) => a.d - b.d);
    const keep = new Set(elig.slice(0, 40).map(e => e.t.idx));
    // drop detail from tiles that no longer qualify (frees pool space)
    for (const t of this.loaded.values()) if (t.det && !keep.has(t.idx) && !t.detPending) this.dropDetail(t);
    for (const { t } of elig.slice(0, 40)) {
      if (this.detInflight >= this.maxDetInflight) break;
      if (t.detPending) continue;
      const D = t.det;
      let ok = false;
      if (D) {
        if (!cutOn) ok = D.shell;
        else ok = !D.shell && dot(D.n, nn) > 0.99985 && D.a <= plane[3] + 0.5 && D.b >= plane[3] + need - 0.5;
      }
      if (ok) continue;
      const m = Math.max(10, 0.35 * need);
      const range = cutOn ? { n: nn, d: plane[3], lo: -m, hi: need + m, mode: 'slab' } : { n: nn, d: plane[3], lo: 0, hi: 0, mode: 'shell' };
      t.detPending = true; this.detInflight++;
      const key = cutOn ? `${plane[3] - m}|${plane[3] + need + m}` : 'shell';
      (t as any)._req = { n: nn, a: plane[3] - m, b: plane[3] + need + m, shell: !cutOn };
      this.workerFor(t.idx).postMessage({ cmd: 'detail', ...this.tileMsg(t.idx), key, range });
    }
  }

  dropDetail(t: LoadedTile) {
    this.lipA.free(t.lipPages); this.freeA.free(t.detPages);
    this.clearSPages(this.r.lipPagesBuf, t.lipPages); this.clearSPages(this.r.freePagesBuf, t.detPages);
    t.lipPages = []; t.detPages = []; t.nLip = 0; t.nDet = 0; t.det = null;
    if (t.underMesh) { t.underMesh = false; this.r.setMeshSlot(t.slot, false); }
    this.syncHigh();
  }

  clearSPages(buf: GPUBuffer, pages: number[]) {
    const z = new Uint32Array(4);
    for (const p of pages) this.r.device.queue.writeBuffer(buf, p * 16, z);
  }
  syncHigh() {
    this.r.usedInstPages = this.instA.high; this.r.usedLipPages = this.lipA.high; this.r.usedFreePages = this.freeA.high;
  }

  // ---------------------------------------------------------------- eviction
  evictOne(protect: number): boolean {
    let best: LoadedTile | null = null;
    for (const t of this.loaded.values()) {
      if (t.idx === protect || this.desiredSet.has(t.idx)) continue;
      if (!best || t.lastUsed < best.lastUsed) best = t;
    }
    if (!best) return false;
    this.evict(best); return true;
  }
  evict(t: LoadedTile) {
    const q = this.r.device.queue;
    const z = new Float32Array(4);
    for (const p of t.pages) { q.writeBuffer(this.r.pageOrg, p * 16, z); this.pageTile[p] = -1; }
    this.instA.free(t.pages);
    this.freeA.free(t.basePages); this.clearSPages(this.r.freePagesBuf, t.basePages);
    this.lipA.free(t.lipPages); this.clearSPages(this.r.lipPagesBuf, t.lipPages);
    this.freeA.free(t.detPages); this.clearSPages(this.r.freePagesBuf, t.detPages);
    t.vb?.destroy(); t.ib?.destroy();
    this.slots.push(t.slot);
    this.loaded.delete(t.idx); this.state[t.idx] = 0;
    this.setTileBits(this.idx.ix[t.idx], this.idx.iy[t.idx], this.idx.iz[t.idx], 0, 1);
    this.syncHigh();
  }
  allocWithEvict(a: PageAlloc, k: number, protect: number): number[] | null {
    let p = a.alloc(k);
    while (!p && this.evictOne(protect)) p = a.alloc(k);
    return p;
  }

  // ---------------------------------------------------------------- worker results
  onMessage(m: any) {
    if (m.cmd === 'ready') return;
    if (m.cmd === 'error') {
      console.warn('worker error', m.req, m.idx, m.error);
      this.lastLoadErr = String(m.error).split('\n')[0];
      if (m.req === 'load') {
        this.inflight--;
        const t = this.loaded.get(m.idx);
        if (t) t.reclip = false; else this.state[m.idx] = 0;        // a failed re-clip keeps the old upload
      }
      if (m.req === 'detail') { this.detInflight--; const t = this.loaded.get(m.idx); if (t) t.detPending = false; }
      return;
    }
    if (m.cmd === 'loaded') { this.inflight--; this.onLoaded(m); }
    if (m.cmd === 'detail') { this.detInflight--; this.onDetail(m); }
  }

  onLoaded(m: any) {
    const i = m.idx as number;
    const old = this.loaded.get(i);
    if (!this.desiredSet.has(i)) {                     // no longer needed
      if (old) old.reclip = false; else this.state[i] = 0;
      this.onChange(); return;
    }
    if (old) this.evict(old);                          // re-clipped upload replaces the old one
    const inst: Uint32Array = m.inst, nInst = inst.length / 4;
    if (this.extCull) this.markHidden(inst, m.lo);
    const q = this.r.device.queue;
    if (!this.slots.length) this.evictOne(i);
    const pages = this.allocWithEvict(this.instA, Math.ceil(nInst / PAGE), i);
    if (!pages || !this.slots.length) { this.state[i] = 0; this.starved = true; if (pages) this.instA.free(pages); return; }
    const slot = this.slots.pop()!;
    const lo: V3 = m.lo;
    const org = new ArrayBuffer(16), of = new Float32Array(org), ou = new Uint32Array(org);
    const qo = this.idx.qOrg; of[0] = lo[0] - qo; of[1] = lo[1] - qo; of[2] = lo[2] - qo;
    pages.forEach((p, j) => {
      const n = Math.min(PAGE, nInst - j * PAGE);
      q.writeBuffer(this.r.inst, p * PAGE * 16, inst.buffer, j * PAGE * 16, n * 16);
      ou[3] = n; q.writeBuffer(this.r.pageOrg, p * 16, org);
      this.pageTile[p] = i; this.pageLocal[p] = j * PAGE;
    });
    // mRNA + linker DNA free spheres
    const free: Float32Array = m.free, nFree = free.length / 4;
    let basePages: number[] = [], baseFreeMissing = false;
    if (nFree) {
      const bp = this.allocWithEvict(this.freeA, Math.ceil(nFree / SPAGE), i);
      if (bp) { basePages = bp; this.writeSpheres(this.r.freePool, this.r.freePagesBuf, bp, free, slot); }
      else baseFreeMissing = true;
    }
    let vb: GPUBuffer | null = null, ib: GPUBuffer | null = null;
    const nIdx = (m.ib as Uint32Array).length;
    if (nIdx) {
      vb = this.r.device.createBuffer({ size: m.vb.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
      q.writeBuffer(vb, 0, m.vb);
      ib = this.r.device.createBuffer({ size: Math.ceil(m.ib.byteLength / 4) * 4, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
      q.writeBuffer(ib, 0, m.ib);
      this.r.setMeshSlot(slot, false);
    }
    const t: LoadedTile = { idx: i, slot, lo, inst, nInst, pages, basePages, nBase: nFree, lipPages: [], detPages: [], nLip: 0, nDet: 0,
      vb, ib, nIdx, lastUsed: this.frameNo, det: null, detPending: false, underMesh: false, baseFreeMissing,
      clip: m.clip ?? null, reclip: false, nFull: m.nFull ?? nInst, thin: m.thin ?? 1 };
    this.loaded.set(i, t); this.state[i] = 2;
    this.setTileBits(this.idx.ix[i], this.idx.iy[i], this.idx.iz[i], 1, 0);
    this.bytesLoaded += m.fetched ?? this.idx.gz[i]; this.tilesLoadedTotal++;
    this.syncHigh();
    for (const f of this.onTileLoaded.slice()) f(t);
    this.onChange();
  }

  /** instance flag bits 5 and 4 (app word bits 29, 28; the YCT2 flags use bits 0-3): the bounding sphere lies wholly below
   *  the cell surface (domain depth > bounding radius; bit 4: by more than 3 nm, the reach of the illustrative motion), so
   *  the instance is hidden behind the surface the exterior view draws (shaders.ts fsFill) and cullInstances skips it
   *  there. ~0.2 us per instance (domainDepth) */
  markHidden(inst: Uint32Array, lo: V3) {
    const QS = this.idx.qRange / 65535, qo = this.idx.qOrg, ty = this.lib.types, ev = this.ev, H = 1 << 29, H3 = 1 << 28;
    const ox = lo[0] - qo, oy = lo[1] - qo, oz = lo[2] - qo;
    for (let k = 0; k < inst.length; k += 4) {
      const w0 = inst[k], w1 = inst[k + 1], w2 = inst[k + 2];
      const d = ev.domainDepth(ox + (w1 & 0xFFFF) * QS, oy + (w1 >>> 16) * QS, oz + (w2 & 0xFFFF) * QS) - ty[w0 & 0xFFFF].br;
      inst[k] = ((w0 & ~(H | H3)) | (d > 0 ? H : 0) | (d > 3 ? H3 : 0)) >>> 0;
    }
  }

  writeSpheres(pool: GPUBuffer, pagesBuf: GPUBuffer, pages: number[], data: Float32Array, slot: number) {
    const q = this.r.device.queue, n = data.length / 4;
    pages.forEach((p, j) => {
      const c = Math.min(SPAGE, n - j * SPAGE);
      q.writeBuffer(pool, p * SPAGE * 16, data.buffer, data.byteOffset + j * SPAGE * 16, c * 16);
      q.writeBuffer(pagesBuf, p * 16, new Uint32Array([c, slot, 1, 0]));
    });
  }

  onDetail(m: any) {
    const t = this.loaded.get(m.idx);
    const req = t && (t as any)._req;
    if (!t || !req) return;                            // tile evicted, or replaced by a re-clipped upload meanwhile
    t.detPending = false;
    // replace previous detail
    this.lipA.free(t.lipPages); this.clearSPages(this.r.lipPagesBuf, t.lipPages);
    this.freeA.free(t.detPages); this.clearSPages(this.r.freePagesBuf, t.detPages);
    t.lipPages = []; t.detPages = [];
    const L: Float32Array = m.lipids, F: Float32Array = m.free;
    const nL = L.length / 4, nF = F.length / 4;
    if (nL) {
      const p = this.lipA.alloc(Math.ceil(nL / SPAGE)) ?? this.freeDetailSpace(this.lipA, Math.ceil(nL / SPAGE), t.idx);
      if (p) { t.lipPages = p; this.writeSpheres(this.r.lipPool, this.r.lipPagesBuf, p, L, t.slot); }
    }
    if (nF) {
      const p = this.freeA.alloc(Math.ceil(nF / SPAGE)) ?? this.freeDetailSpace(this.freeA, Math.ceil(nF / SPAGE), t.idx);
      if (p) { t.detPages = p; this.writeSpheres(this.r.freePool, this.r.freePagesBuf, p, F, t.slot); }
    }
    t.nLip = t.lipPages.length ? nL : 0; t.nDet = t.detPages.length ? nF : 0;
    t.det = { n: req.n, a: req.a, b: req.b, shell: req.shell };
    const under = t.nLip > 0;
    if (under !== t.underMesh && t.nIdx) { t.underMesh = under; this.r.setMeshSlot(t.slot, under); }
    this.detailStats.lipids += m.stats.lipCand;
    this.syncHigh();
    this.onChange();
  }
  // free detail of the farthest-from-use tiles until k pages are available
  freeDetailSpace(a: PageAlloc, k: number, protect: number): number[] | null {
    const cands = [...this.loaded.values()].filter(x => x.idx !== protect && (x.lipPages.length || x.detPages.length) && !this.desiredSet.has(x.idx));
    for (const c of cands) { this.dropDetail(c); const p = a.alloc(k); if (p) return p; }
    return null;
  }

  meshDraws(): MeshDraw[] {
    const out: MeshDraw[] = [];
    for (const t of this.loaded.values()) if (t.nIdx && t.vb && t.ib) out.push({ slot: t.slot, vb: t.vb, ib: t.ib, nIdx: t.nIdx, under: t.underMesh });
    return out;
  }

  // ---------------------------------------------------------------- lookups
  instanceAt(poolIdx: number) {
    const page = Math.floor(poolIdx / PAGE);
    const ti = this.pageTile[page];
    if (ti < 0) return null;
    const t = this.loaded.get(ti);
    if (!t) return null;
    const local = this.pageLocal[page] + (poolIdx % PAGE);
    return { t, local, ...this.decode(t, local) };
  }
  decode(t: LoadedTile, local: number) {
    const w = t.inst, w0 = w[4 * local], w1 = w[4 * local + 1], w2 = w[4 * local + 2];
    const QS = this.idx.qRange / 65535, qo = this.idx.qOrg;
    const p: V3 = [t.lo[0] - qo + (w1 & 0xFFFF) * QS, t.lo[1] - qo + (w1 >>> 16) * QS, t.lo[2] - qo + (w2 & 0xFFFF) * QS];
    return { type: w0 & 0xFFFF, region: (w0 >>> 16) & 255, flags: (w0 >>> 24) & 0x3F, p };
  }
  poolIndex(t: LoadedTile, local: number) { return t.pages[Math.floor(local / PAGE)] * PAGE + (local % PAGE); }
  tileBySlot(slot: number) { for (const t of this.loaded.values()) if (t.slot === slot) return t; return null; }
  countLoaded(type: number) {
    let n = 0;
    for (const t of this.loaded.values()) { const w = t.inst; for (let k = 0; k < t.nInst; k++) if ((w[4 * k] & 0xFFFF) === type) n++; }
    return n;
  }
  nearestInTile(t: LoadedTile, type: number, to: V3) {
    let best = -1, bd = 1e18;
    for (let k = 0; k < t.nInst; k++) {
      if ((t.inst[4 * k] & 0xFFFF) !== type) continue;
      const d = this.decode(t, k), dd = (d.p[0] - to[0]) ** 2 + (d.p[1] - to[1]) ** 2 + (d.p[2] - to[2]) ** 2;
      if (dd < bd) { bd = dd; best = k; }
    }
    return best;
  }
  totals() {
    let inst = 0, lip = 0, free = 0, mesh = 0;
    for (const t of this.loaded.values()) { inst += t.nInst; lip += t.nLip; free += t.nBase + t.nDet; mesh += t.nIdx / 3; }
    return { tiles: this.loaded.size, inst, lip, free, mesh, inflight: this.inflight + this.detInflight, desired: this.desired.length,
      ovBlocks: 0, ovSpheres: 0,
      secWant: this.secWant, secHave: this.secHave, clipMargin: this.clipNow ? this.clipNow.d - this.clipNow.lo : null, instCap: Math.floor(this.r.instPages * PAGE * 0.94),
      thin: this.thinNow };
  }
  pendingForView() {
    let n = 0; for (const i of this.desired) { if (this.state[i] !== 2) n++; else if (this.clipNow && !this.covered(this.loaded.get(i)!)) n++; }
    let d = 0; for (const t of this.loaded.values()) if (t.detPending) d++;
    return n + d;
  }
}

/** budget of the worker's compressed-tile cache (MB): about 1/16 of device memory, 200-500 MB */
function rawBudgetMB() {
  const gb = (navigator as any).deviceMemory as number | undefined;      // Chrome: rounded, at most 8
  return Math.max(200, Math.min(500, Math.round((gb ?? 8) * 64)));
}
