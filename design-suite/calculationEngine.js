/* Civil Design Suite: calculation engine (IS 456:2000, limit state method).
   Units inside the engine: N, mm, N/mm² (MPa), kN and kNm for reported forces.
   Every function here is pure: inputs in, numbers out, no page access. */
(function () {
  'use strict';

  const Es = 200000; // N/mm², modulus of steel
  const STEEL_DENSITY = 7850; // kg/m³
  const CONCRETE_UNIT_WEIGHT = 25; // kN/m³ (IS 875 Part 1, reinforced concrete)

  /* ---------- material helpers ---------- */

  // Ec = 5000 √fck (IS 456 cl. 6.2.3.1), short-term modulus
  const Ec = (fck) => 5000 * Math.sqrt(fck);

  // xu,max / d from strain compatibility (IS 456 cl. 38.1, note):
  // Fe250 0.53, Fe415 0.48, Fe500 0.46
  function xuMaxRatio(fy) {
    return 0.0035 / (0.0055 + (0.87 * fy) / Es);
  }

  // Limiting moment factor: Mu,lim = R_lim · b · d²
  // R_lim/fck = 0.36 k (1 − 0.416 k), k = xu,max/d  → 0.138 (Fe415), 0.133 (Fe500)
  function rLim(fck, fy) {
    const k = xuMaxRatio(fy);
    return 0.36 * k * (1 - 0.416 * k) * fck;
  }

  // Design bond stress for deformed bars in tension (IS 456 cl. 26.2.1.1, +60%)
  function bondStress(fck) {
    const plain = { 20: 1.2, 25: 1.4, 30: 1.5, 35: 1.7, 40: 1.9 };
    const grades = Object.keys(plain).map(Number);
    const g = grades.reduce((a, b) => (Math.abs(b - fck) < Math.abs(a - fck) ? b : a));
    return plain[g] * 1.6;
  }

  // Development length Ld = φ σs / (4 τbd)  (IS 456 cl. 26.2.1); +25% bond in compression
  function developmentLength(dia, fy, fck, compression = false) {
    const tbd = bondStress(fck) * (compression ? 1.25 : 1);
    return (dia * 0.87 * fy) / (4 * tbd);
  }

  // IS 456 Table 19: design shear strength of concrete τc (N/mm²)
  const TAU_PT = [0.15, 0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 2.25, 2.5, 2.75, 3.0];
  const TAU_C = {
    20: [0.28, 0.36, 0.48, 0.56, 0.62, 0.67, 0.72, 0.75, 0.79, 0.81, 0.82, 0.82, 0.82],
    25: [0.29, 0.36, 0.49, 0.57, 0.64, 0.70, 0.74, 0.78, 0.82, 0.85, 0.88, 0.90, 0.92],
    30: [0.29, 0.37, 0.50, 0.59, 0.66, 0.71, 0.76, 0.80, 0.84, 0.88, 0.91, 0.94, 0.96],
    35: [0.29, 0.37, 0.50, 0.59, 0.67, 0.73, 0.78, 0.82, 0.86, 0.90, 0.93, 0.96, 0.99],
    40: [0.30, 0.38, 0.51, 0.60, 0.68, 0.74, 0.79, 0.84, 0.88, 0.92, 0.95, 0.98, 1.01],
  };
  // IS 456 Table 20: maximum shear stress τc,max
  const TAU_C_MAX = { 20: 2.8, 25: 3.1, 30: 3.5, 35: 3.7, 40: 4.0 };

  function nearestGrade(table, fck) {
    const grades = Object.keys(table).map(Number);
    return grades.reduce((a, b) => (Math.abs(b - fck) < Math.abs(a - fck) ? b : a));
  }

  function interp(xs, ys, x) {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
    for (let i = 1; i < xs.length; i++) {
      if (x <= xs[i]) {
        const t = (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
        return ys[i - 1] + t * (ys[i] - ys[i - 1]);
      }
    }
    return ys[ys.length - 1];
  }

  function tauC(fck, pt) {
    return interp(TAU_PT, TAU_C[nearestGrade(TAU_C, fck)], pt);
  }
  function tauCMax(fck) {
    return TAU_C_MAX[nearestGrade(TAU_C_MAX, fck)];
  }

  // Depth factor k for slabs (IS 456 cl. 40.2.1.1)
  function slabShearFactor(t) {
    return interp([150, 175, 200, 225, 250, 275, 300], [1.3, 1.25, 1.2, 1.15, 1.1, 1.05, 1.0], t);
  }

  const barArea = (dia) => (Math.PI * dia * dia) / 4;
  const barWeightPerM = (dia) => (dia * dia) / 162; // kg/m
  const floorTo = (v, step) => Math.floor(v / step) * step;

  /* ---------- flexure ---------- */

  // Required steel for a rectangular section. Mu in N·mm.
  // Returns { Ast, Asc, doubly, Mulim }
  function designFlexure(Mu, b, d, fck, fy, dPrime) {
    const Mulim = rLim(fck, fy) * b * d * d;
    if (Mu <= 0) return { Ast: 0, Asc: 0, doubly: false, Mulim };
    if (Mu <= Mulim) {
      const Ast = ((0.5 * fck) / fy) * (1 - Math.sqrt(1 - (4.6 * Mu) / (fck * b * d * d))) * b * d;
      return { Ast, Asc: 0, doubly: false, Mulim };
    }
    // Doubly reinforced (IS 456 Annex G-1.2)
    const xumax = xuMaxRatio(fy) * d;
    const Ast1 = Mulim / (0.87 * fy * (d - 0.416 * xumax));
    // stress in compression steel, elastic–plastic approximation of the IS 456 curve
    const esc = 0.0035 * (1 - dPrime / xumax);
    const fsc = Math.min(0.87 * fy, Es * esc);
    const Asc = (Mu - Mulim) / ((fsc - 0.446 * fck) * (d - dPrime));
    const Ast2 = (Asc * (fsc - 0.446 * fck)) / (0.87 * fy);
    return { Ast: Ast1 + Ast2, Asc, doubly: true, Mulim, fsc };
  }

  // Moment of resistance of a section with given steel (N·mm)
  function momentCapacity(Ast, Asc, b, d, fck, fy, dPrime) {
    const xumax = xuMaxRatio(fy) * d;
    if (Asc > 0) {
      const esc = 0.0035 * (1 - dPrime / xumax);
      const fsc = Math.min(0.87 * fy, Es * esc);
      // tension steel balancing concrete + compression steel
      const xu = Math.min((0.87 * fy * Ast - (fsc - 0.446 * fck) * Asc) / (0.36 * fck * b), xumax);
      return 0.36 * fck * b * Math.max(xu, 0) * (d - 0.416 * Math.max(xu, 0)) + (fsc - 0.446 * fck) * Asc * (d - dPrime);
    }
    const xu = (0.87 * fy * Ast) / (0.36 * fck * b);
    if (xu > xumax) return rLim(fck, fy) * b * d * d;
    return 0.87 * fy * Ast * (d - 0.416 * xu);
  }

  // Pick a bar arrangement that gives at least As and fits in one layer of width bClear.
  function pickBars(As, bClear, dias = [10, 12, 16, 20, 25, 32], minBars = 2) {
    for (const dia of dias) {
      const n = Math.max(minBars, Math.ceil(As / barArea(dia)));
      const gap = Math.max(dia, 25); // IS 456 cl. 26.3.2: ≥ bar dia and ≥ aggregate + 5
      if (n * dia + (n - 1) * gap <= bClear) return { n, dia, area: n * barArea(dia), layers: 1 };
    }
    // fall back to two layers of the largest size
    const dia = dias[dias.length - 1];
    const n = Math.max(minBars, Math.ceil(As / barArea(dia)));
    return { n, dia, area: n * barArea(dia), layers: 2 };
  }

  const barsText = (p) => `${p.n} T${p.dia}${p.layers > 1 ? ' (2 layers)' : ''}`;

  /* ---------- nominal mix materials ---------- */

  // Dry volume factor 1.54; cement 1440 kg/m³, 50 kg bags.
  // Nominal mixes: M20 1:1.5:3, M25 and above 1:1:2 (planning only; use the design mix on site).
  function mixMaterials(volume, fck) {
    const ratio = fck <= 20 ? [1, 1.5, 3] : [1, 1, 2];
    const dry = volume * 1.54;
    const sum = ratio[0] + ratio[1] + ratio[2];
    const cementM3 = (dry * ratio[0]) / sum;
    return {
      ratio: ratio.join(':'),
      cementBags: Math.ceil((cementM3 * 1440) / 50),
      sand: (dry * ratio[1]) / sum,
      aggregate: (dry * ratio[2]) / sum,
    };
  }

  /* ---------- BEAM ---------- */

  function beam(p) {
    const { type, L, b, D, fck, fy, cover } = p;
    const selfWeight = p.selfWeight ? (CONCRETE_UNIT_WEIGHT * b * D) / 1e6 : 0; // kN/m
    const ws = p.DL + selfWeight + p.LL; // service, kN/m
    const wu = 1.5 * ws; // factored, kN/m (IS 456 Table 18)
    const linkDia = 8;
    const mainGuess = 16;
    const d = D - cover - linkDia - mainGuess / 2;
    const dPrime = cover + linkDia + mainGuess / 2;
    const bClear = b - 2 * (cover + linkDia);

    // point load (service, kN) at a metres from the left support, or from the fixed end of a cantilever
    const Ps = Math.max(0, p.P || 0);
    const a = Math.min(Math.max(p.a || 0, 0), L);
    const Pu = 1.5 * Ps;

    // deflection needs the section stiffness; short-term, uncracked gross section, service load
    const E = Ec(fck);
    const I = (b * D ** 3) / 12;
    const diagrams = beamDiagrams(type, L, wu, ws, E, I, Pu, Ps, a);

    // design forces (kN, kNm), sagging positive, read off the diagrams
    const Vmax = Math.max(...diagrams.sfd.map((q) => Math.abs(q.y)));
    const Msag = Math.max(0, ...diagrams.bmd.map((q) => q.y));
    const Mhog = Math.max(0, ...diagrams.bmd.map((q) => -q.y));
    const deflection = Math.max(...diagrams.defl.map((q) => -q.y));

    // flexure: bottom steel for sagging, top steel for hogging
    const Astmin = (0.85 * b * d) / fy; // IS 456 cl. 26.5.1.1
    const Astmax = 0.04 * b * D;
    const sag = designFlexure(Msag * 1e6, b, d, fck, fy, dPrime);
    const hog = designFlexure(Mhog * 1e6, b, d, fck, fy, dPrime);

    // tension steel each face, plus compression steel the other face needs
    const bottomReq = Math.max(Msag > 0 ? Math.max(sag.Ast, Astmin) : 0, hog.Asc);
    const topReq = Math.max(Mhog > 0 ? Math.max(hog.Ast, Astmin) : 0, sag.Asc);
    // hanger / nominal bars where no steel is needed: 2 T12
    const bottom = bottomReq > 0 ? pickBars(bottomReq, bClear) : { n: 2, dia: 12, area: 2 * barArea(12), layers: 1, nominal: true };
    const top = topReq > 0 ? pickBars(topReq, bClear) : { n: 2, dia: 12, area: 2 * barArea(12), layers: 1, nominal: true };

    const capSag = Msag > 0 ? momentCapacity(bottom.area, sag.doubly ? top.area : 0, b, d, fck, fy, dPrime) / 1e6 : null;
    const capHog = Mhog > 0 ? momentCapacity(top.area, hog.doubly ? bottom.area : 0, b, d, fck, fy, dPrime) / 1e6 : null;
    const utilFlex = Math.max(capSag ? Msag / capSag : 0, capHog ? Mhog / capHog : 0);
    const overReinforced = Math.max(bottom.area, top.area) > Astmax;

    // shear at the support (conservatively at the face)
    const tensionAtSupport = type === 'simply-supported' ? bottom.area : top.area;
    const pt = (100 * tensionAtSupport) / (b * d);
    const tv = (Vmax * 1000) / (b * d);
    const tc = tauC(fck, pt);
    const tcmax = tauCMax(fck);
    const fyv = Math.min(fy, 415); // IS 456 cl. 40.4: fy of stirrups not taken above 415
    const Vc = (tc * b * d) / 1000; // kN
    let links = null;
    for (const dia of [8, 10, 12]) {
      const Asv = 2 * barArea(dia);
      const Vus = Math.max(0, Vmax - Vc) * 1000;
      const svStrength = Vus > 0 ? (0.87 * fyv * Asv * d) / Vus : Infinity;
      const svMin = (0.87 * fyv * Asv) / (0.4 * b); // IS 456 cl. 26.5.1.6
      const sv = floorTo(Math.min(svStrength, svMin, 0.75 * d, 300), 25);
      if (sv >= 100 || dia === 12) { links = { dia, legs: 2, sv: Math.max(sv, 50), Asv }; break; }
    }
    const Vcap = Vc + (0.87 * fyv * links.Asv * d) / links.sv / 1000;
    const shearOK = tv <= tcmax && Vmax <= Vcap;

    const Lmm = L * 1000;
    const deflLimit = Lmm / 250; // IS 456 cl. 23.2(a)
    // span/effective depth (IS 456 cl. 23.2.1, basic values, no modification factor)
    const basicLd = type === 'cantilever' ? 7 : type === 'fixed' ? 26 : 20;
    const spanDepth = Lmm / d;

    const flexOK = utilFlex <= 1 && !overReinforced && sag.Ast <= Astmax && hog.Ast <= Astmax;
    const deflOK = deflection <= deflLimit;
    const utilization = Math.max(utilFlex, Vmax / Vcap, deflection / deflLimit);
    const mainBar = Math.max(bottom.nominal ? 0 : bottom.dia, top.nominal ? 0 : top.dia, 12);

    // materials
    const volume = (b / 1000) * (D / 1000) * L; // m³
    const formwork = ((b + 2 * D) / 1000) * L; // soffit + two sides, m²
    const nLinks = Math.floor(Lmm / links.sv) + 1;
    const linkLen = (2 * (b - 2 * cover + D - 2 * cover) + 24 * links.dia) / 1000; // m, incl. hooks
    const Ld = developmentLength(mainBar, fy, fck);
    const barLen = L + 2 * Math.min(Ld, 600) / 1000; // span + anchorage both ends (approx.)
    const steelKg =
      bottom.n * barLen * barWeightPerM(bottom.dia) +
      top.n * barLen * barWeightPerM(top.dia) +
      nLinks * linkLen * barWeightPerM(links.dia);

    return {
      ok: flexOK && shearOK && deflOK,
      checks: { flexOK, shearOK, deflOK, spanDepthOK: spanDepth <= basicLd },
      loads: { selfWeight, ws, wu, Ps, Pu, a },
      d, Vmax, Msag, Mhog, Mmax: Math.max(Msag, Mhog),
      sag, hog, bottom, top, Astmin,
      capSag, capHog, utilFlex,
      shear: { pt, tv, tc, tcmax, Vc, Vcap, links },
      deflection, deflLimit, spanDepth, basicLd,
      utilization, Ld,
      materials: { volume, formwork, steelKg, mix: mixMaterials(volume, fck) },
      diagrams,
    };
  }

  // SFD, BMD and deflected shape. x in m, V in kN, M in kNm, y in mm (down negative).
  // Uniform load wu (factored) / ws (service) plus an optional point load Pu / Ps at a.
  function beamDiagrams(type, L, wu, ws, E, I, Pu = 0, Ps = 0, a = 0) {
    const n = 120;
    const xs = [];
    for (let i = 0; i <= n; i++) xs.push((i / n) * L);
    const hasP = Pu > 0;
    if (hasP) xs.push(a, Math.max(a - 1e-6, 0)); // both sides of the jump in shear
    xs.sort((p, q) => p - q);
    const Lmm = L * 1000, am = a * 1000, bm = Lmm - am;
    const EI = E * I;

    // shear and moment from the point load alone, factored (kN, kNm)
    function pointVM(x, before) {
      if (!hasP) return [0, 0];
      const b = L - a;
      if (type === 'cantilever') return before ? [Pu, -Pu * (a - x)] : [0, 0];
      if (type === 'fixed') {
        const MA = (-Pu * a * b * b) / (L * L);
        const RA = (Pu * b * b * (3 * a + b)) / L ** 3;
        return before ? [RA, MA + RA * x] : [RA - Pu, MA + RA * x - Pu * (x - a)];
      }
      const RA = (Pu * b) / L;
      return before ? [RA, RA * x] : [RA - Pu, RA * x - Pu * (x - a)];
    }
    // deflection from the point load alone, service (mm, down positive)
    function pointY(xm) {
      if (!(Ps > 0)) return 0;
      const P = Ps * 1000; // N
      if (type === 'cantilever') return xm <= am ? (P * xm * xm * (3 * am - xm)) / (6 * EI) : (P * am * am * (3 * xm - am)) / (6 * EI);
      if (type === 'fixed') {
        if (xm <= am) return (P * bm * bm * xm * xm * (3 * am * Lmm - 3 * am * xm - bm * xm)) / (6 * Lmm ** 3 * EI);
        const u = Lmm - xm;
        return (P * am * am * u * u * (3 * bm * Lmm - 3 * bm * u - am * u)) / (6 * Lmm ** 3 * EI);
      }
      if (xm <= am) return (P * bm * xm * (Lmm * Lmm - bm * bm - xm * xm)) / (6 * Lmm * EI);
      const u = Lmm - xm;
      return (P * am * u * (Lmm * Lmm - am * am - u * u)) / (6 * Lmm * EI);
    }

    const sfd = [], bmd = [], defl = [];
    xs.forEach((x, i) => {
      const xm = x * 1000;
      // the point exactly at a takes the value just after the load (the one before it holds the value just before)
      const before = hasP ? (type === 'cantilever' ? x < a || (x === a && xs[i + 1] === a) : x < a) : true;
      let V, M, y;
      if (type === 'cantilever') {
        // fixed at x = 0, free at x = L
        V = wu * (L - x);
        M = (-wu * (L - x) ** 2) / 2;
        y = (ws * xm * xm * (6 * Lmm * Lmm - 4 * Lmm * xm + xm * xm)) / (24 * EI);
      } else if (type === 'fixed') {
        V = wu * (L / 2 - x);
        M = (wu / 12) * (6 * L * x - 6 * x * x - L * L);
        y = (ws * xm * xm * (Lmm - xm) ** 2) / (24 * EI);
      } else {
        V = wu * (L / 2 - x);
        M = (wu * x * (L - x)) / 2;
        y = (ws * xm * (Lmm ** 3 - 2 * Lmm * xm * xm + xm ** 3)) / (24 * EI);
      }
      const [vp, mp] = pointVM(x, before);
      sfd.push({ x, y: V + vp });
      bmd.push({ x, y: M + mp });
      defl.push({ x, y: -(y + pointY(xm)) });
    });
    return { sfd, bmd, defl };
  }

  /* ---------- COLUMN ---------- */

  // Bar coordinates measured from the section centre (mm).
  function columnBars(shape, b, D, cover, tie, n, dia) {
    const bars = [];
    if (shape === 'circular') {
      const r = b / 2 - cover - tie - dia / 2;
      for (let i = 0; i < n; i++) {
        const a = (2 * Math.PI * i) / n;
        bars.push({ x: r * Math.cos(a), y: r * Math.sin(a) });
      }
      return bars;
    }
    // rectangle: b along x, D along y; corners first, the rest shared by the faces
    const ex = b / 2 - cover - tie - dia / 2;
    const ey = D / 2 - cover - tie - dia / 2;
    const extra = n - 4;
    // put more of the extra bars on the longer faces
    let pairsY = Math.round((extra / 2) * (D / (b + D))); // intermediate bars on each y-face (left/right)
    let pairsX = extra / 2 - pairsY; // on each x-face (top/bottom)
    [[-ex, -ey], [ex, -ey], [ex, ey], [-ex, ey]].forEach(([x, y]) => bars.push({ x, y }));
    for (let i = 1; i <= pairsX; i++) {
      const x = -ex + (2 * ex * i) / (pairsX + 1);
      bars.push({ x, y: -ey }, { x, y: ey });
    }
    for (let i = 1; i <= pairsY; i++) {
      const y = -ey + (2 * ey * i) / (pairsY + 1);
      bars.push({ x: -ex, y }, { x: ex, y });
    }
    return bars;
  }

  // Concrete stress (IS 456 Fig. 21, design curve) and steel stress (elastic–plastic) for a strain.
  const concreteStress = (e, fck) =>
    e <= 0 ? 0 : e < 0.002 ? 0.446 * fck * (2 * (e / 0.002) - (e / 0.002) ** 2) : 0.446 * fck;
  const steelStress = (e, fy) => Math.max(-0.87 * fy, Math.min(0.87 * fy, e * Es));

  // Axial force P (N, compression +) and moment M (N·mm) about the centre for neutral axis depth xu.
  // h is the section depth in the bending direction; width(yTop) gives the concrete width at a depth.
  function sectionForces(xu, h, widthAt, barsDepth, barArea_, fck, fy) {
    const strainAt = (y) => {
      if (xu <= h) return (0.0035 * (xu - y)) / xu;
      // whole section in compression: strain at 3h/7 is 0.002 (IS 456 cl. 39.1 b)
      return (0.002 * (xu - y)) / (xu - (3 * h) / 7);
    };
    let P = 0, M = 0;
    const strips = 80;
    const dy = h / strips;
    for (let i = 0; i < strips; i++) {
      const y = (i + 0.5) * dy;
      const f = concreteStress(strainAt(y), fck);
      const F = f * widthAt(y) * dy;
      P += F;
      M += F * (h / 2 - y);
    }
    for (const yb of barsDepth) {
      const e = strainAt(yb);
      // remove the concrete displaced by the bar where it is in compression
      const fs = steelStress(e, fy) - concreteStress(e, fck);
      const F = fs * barArea_;
      P += F;
      M += F * (h / 2 - yb);
    }
    return { P, M };
  }

  // Uniaxial moment capacity (N·mm) for an axial load Pu (N) by strain compatibility.
  function uniaxialCapacity(Pu, h, widthAt, barsDepth, aBar, fck, fy) {
    let lo = 0.02 * h, hi = 20 * h;
    const fLo = sectionForces(lo, h, widthAt, barsDepth, aBar, fck, fy).P;
    const fHi = sectionForces(hi, h, widthAt, barsDepth, aBar, fck, fy).P;
    if (Pu <= fLo) return sectionForces(lo, h, widthAt, barsDepth, aBar, fck, fy).M;
    if (Pu >= fHi) return 0;
    for (let k = 0; k < 60; k++) {
      const mid = (lo + hi) / 2;
      if (sectionForces(mid, h, widthAt, barsDepth, aBar, fck, fy).P < Pu) lo = mid; else hi = mid;
    }
    return Math.max(0, sectionForces((lo + hi) / 2, h, widthAt, barsDepth, aBar, fck, fy).M);
  }

  function column(p) {
    const { shape, fck, fy, cover } = p;
    const b = p.b;
    const D = shape === 'circular' || shape === 'square' ? p.b : p.D;
    const Pu = p.Pu; // kN, factored
    const l = p.height * 1000; // unsupported length, mm
    const k = p.kEff;
    const lex = k * l, ley = k * l;
    const tie = 8;
    const Ag = shape === 'circular' ? (Math.PI * b * b) / 4 : b * D;

    // slenderness (IS 456 cl. 25.1.2) and minimum eccentricity (cl. 25.4)
    const slX = lex / D, slY = ley / b;
    const slender = slX > 12 || slY > 12;
    const tooSlender = Math.max(slX, slY) > 60;
    const eminX = Math.max(l / 500 + D / 30, 20);
    const eminY = Math.max(l / 500 + b / 30, 20);
    // additional moments for slender columns (cl. 39.7.1), reduction factor k taken as 1
    const MaX = slX > 12 ? (Pu * D * slX ** 2) / 2000 / 1000 : 0; // kNm
    const MaY = slY > 12 ? (Pu * b * slY ** 2) / 2000 / 1000 : 0;
    const Mux = Math.max(p.Mux, (Pu * eminX) / 1000) + MaX;
    const Muy = Math.max(p.Muy, (Pu * eminY) / 1000) + MaY;

    const widthX = shape === 'circular'
      ? (y) => 2 * Math.sqrt(Math.max(0, (b / 2) ** 2 - (y - b / 2) ** 2))
      : () => b;
    const widthY = shape === 'circular' ? widthX : () => D;

    const options = [];
    for (const dia of [12, 16, 20, 25, 32]) {
      for (let n = shape === 'circular' ? 6 : 4; n <= 24; n += 2) options.push({ dia, n, As: n * barArea(dia) });
    }
    options.sort((a, c) => a.As - c.As);

    let chosen = null, best = null;
    for (const o of options) {
      const pct = (100 * o.As) / Ag;
      if (pct < 0.8 || pct > 4) continue; // IS 456 cl. 26.5.3.1
      const bars = columnBars(shape, b, D, cover, tie, o.n, o.dia);
      // clear spacing between longitudinal bars: ≥ max(dia, 25) and ≤ 300 mm (cl. 26.5.3.1 g)
      const spacing = minMaxSpacing(bars, o.dia);
      if (spacing.min < Math.max(o.dia, 25)) continue;
      const Ac = Ag - o.As;
      const Puz = (0.45 * fck * Ac + 0.75 * fy * o.As) / 1000; // kN (cl. 39.6)
      const aBar = barArea(o.dia);
      const Mux1 = uniaxialCapacity(Pu * 1000, D, widthY === widthX ? widthX : () => b, bars.map((q) => D / 2 - q.y), aBar, fck, fy) / 1e6;
      const Muy1 = uniaxialCapacity(Pu * 1000, b, shape === 'circular' ? widthX : () => D, bars.map((q) => b / 2 - q.x), aBar, fck, fy) / 1e6;
      const ratio = Pu / Puz;
      const an = ratio <= 0.2 ? 1 : ratio >= 0.8 ? 2 : 1 + (ratio - 0.2) / 0.6;
      // circular sections: resultant moment against the uniaxial capacity;
      // rectangular: biaxial interaction (IS 456 cl. 39.6)
      const interaction = !(Mux1 > 0 && Muy1 > 0) ? Infinity
        : shape === 'circular' ? Math.hypot(Mux, Muy) / Mux1
        : (Mux / Mux1) ** an + (Muy / Muy1) ** an;
      const axialCap = (0.4 * fck * Ac + 0.67 * fy * o.As) / 1000; // short column, e ≤ 0.05D (cl. 39.3)
      const cand = { ...o, pct, bars, spacing, Puz, Mux1, Muy1, an, interaction, axialCap };
      if (!best || interaction < best.interaction || (interaction === best.interaction && o.As > best.As)) best = cand;
      if (Pu <= 0.9 * Puz && interaction <= 1) { chosen = cand; break; }
    }
    const r = chosen || best;
    const ok = !!chosen && !tooSlender;

    // ties (cl. 26.5.3.2)
    const tieDia = r ? (r.dia / 4 > 8 ? 10 : 8) : 8;
    const tieSpacing = r ? floorTo(Math.min(Math.min(b, D), 16 * r.dia, 300), 25) : 0;
    const Ld = r ? developmentLength(r.dia, fy, fck) : 0;
    const LdComp = r ? developmentLength(r.dia, fy, fck, true) : 0;
    const lap = r ? Math.max(LdComp, 24 * r.dia) : 0; // cl. 26.2.5.1(d)

    // materials
    const volume = (Ag / 1e6) * p.height;
    const perimeter = shape === 'circular' ? Math.PI * b : 2 * (b + D);
    const formwork = (perimeter / 1000) * p.height;
    const tieLen = shape === 'circular' ? (Math.PI * (b - 2 * cover) + 24 * tieDia) / 1000 : (2 * (b - 2 * cover + D - 2 * cover) + 24 * tieDia) / 1000;
    const nTies = tieSpacing ? Math.floor(l / tieSpacing) + 1 : 0;
    const steelKg = r ? r.n * (p.height + lap / 1000) * barWeightPerM(r.dia) + nTies * tieLen * barWeightPerM(tieDia) : 0;

    return {
      ok, found: !!chosen, Ag, D, b, Pu, Mux, Muy, MaX, MaY, eminX, eminY,
      slX, slY, slender, tooSlender,
      r, tieDia, tieSpacing, Ld, LdComp, lap,
      utilization: r ? Math.max(r.interaction, Pu / (0.9 * r.Puz)) : Infinity,
      materials: { volume, formwork, steelKg, mix: mixMaterials(volume, fck) },
    };
  }

  function minMaxSpacing(bars, dia) {
    let min = Infinity, max = 0;
    for (let i = 0; i < bars.length; i++) {
      let nearest = Infinity;
      for (let j = 0; j < bars.length; j++) {
        if (i === j) continue;
        const dist = Math.hypot(bars[i].x - bars[j].x, bars[i].y - bars[j].y) - dia;
        nearest = Math.min(nearest, dist);
      }
      min = Math.min(min, nearest);
      max = Math.max(max, nearest);
    }
    return { min, max };
  }

  /* ---------- SLAB ---------- */

  // IS 456 Table 27: simply supported two-way slabs, corners not held down
  const T27_R = [1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.75, 2.0, 2.5, 3.0];
  const T27_AX = [0.062, 0.074, 0.084, 0.093, 0.099, 0.104, 0.113, 0.118, 0.122, 0.124];
  const T27_AY = [0.062, 0.061, 0.059, 0.055, 0.051, 0.046, 0.037, 0.029, 0.020, 0.014];

  // Pick bar size and spacing (mm c/c) for As per metre, spacing not above sMax.
  function slabBars(As, sMax, dias = [8, 10, 12, 16]) {
    for (const dia of dias) {
      const s = floorTo(Math.min((1000 * barArea(dia)) / As, sMax), 10);
      if (s >= 100) return { dia, s, area: (1000 * barArea(dia)) / s };
    }
    const dia = dias[dias.length - 1];
    const s = Math.max(floorTo(Math.min((1000 * barArea(dia)) / As, sMax), 10), 75);
    return { dia, s, area: (1000 * barArea(dia)) / s };
  }

  // Modification factor for tension steel, fitted to IS 456 Fig. 4
  function modificationFactor(fs, pt) {
    const kt = 1 / (0.225 + 0.00322 * fs - 0.625 * Math.log10(1 / Math.max(pt, 0.1)));
    return Math.min(Math.max(kt, 0.5), 2.0);
  }

  function slab(p) {
    const { type, fck, fy, cover, t } = p;
    const lx = Math.min(p.Lx, p.Ly), ly = Math.max(p.Lx, p.Ly);
    const span = type === 'cantilever' ? p.Lx : lx;
    const selfWeight = (CONCRETE_UNIT_WEIGHT * t) / 1000; // kN/m²
    const ws = p.DL + selfWeight + p.LL;
    const wu = 1.5 * ws;
    const mainDia = 10;
    const dx = t - cover - mainDia / 2;
    const dy = dx - mainDia;
    const ratio = ly / lx;
    const actsTwoWay = type === 'two-way';

    let Mx, My, alpha = null;
    if (type === 'cantilever') {
      Mx = (wu * span * span) / 2; My = 0;
    } else if (actsTwoWay) {
      const ax = interp(T27_R, T27_AX, ratio), ay = interp(T27_R, T27_AY, ratio);
      Mx = ax * wu * lx * lx; My = ay * wu * lx * lx; alpha = { ax, ay };
    } else {
      Mx = (wu * span * span) / 8; My = 0;
    }
    const Vu = type === 'cantilever' ? wu * span : (wu * lx) / 2; // kN per m width

    const Astmin = (fy >= 415 ? 0.0012 : 0.0015) * 1000 * t; // cl. 26.5.2.1
    const fx = designFlexure(Mx * 1e6, 1000, dx, fck, fy, cover);
    const AstxReq = Math.max(fx.Ast, Astmin);
    const main = slabBars(AstxReq, Math.min(3 * dx, 300)); // cl. 26.3.3(b)(1)
    let second, secondLabel;
    if (actsTwoWay) {
      const fyy = designFlexure(My * 1e6, 1000, dy, fck, fy, cover);
      second = slabBars(Math.max(fyy.Ast, Astmin), Math.min(3 * dy, 300));
      secondLabel = 'Long span steel';
      second.req = Math.max(fyy.Ast, Astmin);
    } else {
      second = slabBars(Astmin, Math.min(5 * dx, 450), [8, 10]); // distribution, cl. 26.3.3(b)(2)
      secondLabel = 'Distribution steel';
      second.req = Astmin;
    }
    const doubly = fx.doubly;
    const capX = momentCapacity(main.area, 0, 1000, dx, fck, fy, cover) / 1e6;
    const utilFlex = Mx / capX;

    // shear (cl. 40.2.1.1): slabs normally need no shear steel if τv ≤ k τc
    const pt = (100 * main.area) / (1000 * dx);
    const tv = (Vu * 1000) / (1000 * dx);
    const kS = slabShearFactor(t);
    const tc = kS * tauC(fck, pt);
    const shearOK = tv <= tc;

    // deflection by span/effective depth (cl. 23.2.1), basic 20 / 7, with modification factor
    const basic = type === 'cantilever' ? 7 : 20;
    const fs = (0.58 * fy * AstxReq) / main.area;
    const kt = modificationFactor(fs, pt);
    const allowed = basic * kt;
    const actual = (span * 1000) / dx;
    const deflOK = actual <= allowed;
    const flexOK = utilFlex <= 1 && !doubly;

    // materials
    const area = type === 'cantilever' ? p.Lx * p.Ly : lx * ly;
    const volume = (area * t) / 1000;
    const formwork = area;
    const lenX = type === 'cantilever' ? p.Lx : lx, lenY = type === 'cantilever' ? p.Ly : ly;
    const steelKg =
      ((lenY * 1000) / main.s + 1) * lenX * barWeightPerM(main.dia) +
      ((lenX * 1000) / second.s + 1) * lenY * barWeightPerM(second.dia);

    return {
      ok: flexOK && shearOK && deflOK,
      checks: { flexOK, shearOK, deflOK },
      loads: { selfWeight, ws, wu },
      lx, ly, ratio, span, dx, dy, Mx, My, Vu, alpha,
      main, second, secondLabel, AstxReq, Astmin, doubly, capX, utilFlex,
      shear: { pt, tv, tc, kS },
      defl: { basic, kt, allowed, actual, fs },
      utilization: Math.max(utilFlex, tv / tc, actual / allowed),
      materials: { volume, formwork, steelKg, mix: mixMaterials(volume, fck) },
    };
  }

  /* ---------- ISOLATED FOOTING ---------- */

  // Square or rectangular pad footing of uniform depth under one column, axial load only (IS 456 cl. 34).
  // p: { colA, colB mm (column along the footing's length and width), P service kN, sbc kN/m², fck, fy, cover mm }
  function footing(p) {
    const { colA, colB, fck, fy, cover } = p;
    const P = p.P;
    const sbc = p.sbc;
    const ceil50 = (v) => Math.ceil(v * 20 - 1e-9) / 20; // round up to 50 mm, in m

    // plan size: footing self-weight and soil on it taken as 10% of the column load, equal projections
    const Areq = (1.1 * P) / sbc;
    const c = (colA - colB) / 1000;
    let B = ceil50((-c + Math.sqrt(c * c + 4 * Areq)) / 2);
    let L = ceil50(B + c);
    B = Math.max(B, ceil50(colB / 1000 + 0.3));
    L = Math.max(L, ceil50(colA / 1000 + 0.3));
    const area = L * B;
    const grossPressure = (1.1 * P) / area; // kN/m², service
    const qu = (1.5 * P) / area; // net factored upward pressure, kN/m²
    const cx = (L - colA / 1000) / 2; // projection along the length, m
    const cy = (B - colB / 1000) / 2; // projection along the width, m
    const MuL = (qu * B * cx * cx) / 2; // kNm at the column face, bars along the length
    const MuB = (qu * L * cy * cy) / 2; // kNm at the column face, bars along the width

    const dia = 12;
    const ksP = Math.min(1, 0.5 + Math.min(colA, colB) / Math.max(colA, colB));
    const tauP = ksP * 0.25 * Math.sqrt(fck); // cl. 31.6.3.1
    const R = rLim(fck, fy);
    let best = null;
    for (let D = 300; D <= 2500; D += 25) {
      const d = D - cover - dia; // average of the two layers
      const dL = d + dia / 2, dB = d - dia / 2;

      // steel each way (mm² over the whole footing width)
      const AminL = 0.0012 * B * 1000 * D, AminB = 0.0012 * L * 1000 * D; // cl. 26.5.2.1
      const singly = MuL * 1e6 <= R * B * 1000 * dL * dL && MuB * 1e6 <= R * L * 1000 * dB * dB;
      if (!singly) continue;
      const AstL = Math.max(designFlexure(MuL * 1e6, B * 1000, dL, fck, fy, 0).Ast, AminL);
      const AstB = Math.max(designFlexure(MuB * 1e6, L * 1000, dB, fck, fy, 0).Ast, AminB);
      const barsL = slabBars(AstL / B, Math.min(3 * dL, 300), [12, 16, 20, 25]); // per metre of width
      const barsB = slabBars(AstB / L, Math.min(3 * dB, 300), [12, 16, 20, 25]);
      const provL = barsL.area * B, provB = barsB.area * L;

      // one-way shear at d from the column face (cl. 34.2.4.1 a)
      const VuL = Math.max(0, qu * B * (cx - dL / 1000));
      const VuB = Math.max(0, qu * L * (cy - dB / 1000));
      const tvL = (VuL * 1000) / (B * 1000 * dL), tvB = (VuB * 1000) / (L * 1000 * dB);
      const tcL = tauC(fck, (100 * provL) / (B * 1000 * dL));
      const tcB = tauC(fck, (100 * provB) / (L * 1000 * dB));

      // punching shear at d/2 from the column face (cl. 34.2.4.1 b)
      const a1 = colA + d, b1 = colB + d;
      const b0 = 2 * (a1 + b1);
      const Vp = Math.max(0, qu * (area - (a1 * b1) / 1e6));
      const tvP = (Vp * 1000) / (b0 * d);

      const shearOK = tvL <= tcL && tvB <= tcB;
      const punchOK = tvP <= tauP;
      best = { D, d, dL, dB, AstL, AstB, barsL, barsB, provL, provB, VuL, VuB, tvL, tvB, tcL, tcB, b0, Vp, tvP, shearOK, punchOK };
      if (shearOK && punchOK) break;
    }

    const r = best;
    // development length from the column face (cl. 34.2.4.3)
    const LdL = developmentLength(r.barsL.dia, fy, fck);
    const LdB = developmentLength(r.barsB.dia, fy, fck);
    const ldOK = LdL <= cx * 1000 - cover && LdB <= cy * 1000 - cover;
    // bearing at the column base (cl. 34.4)
    const A1 = Math.min(L * 1000, colA + 4 * r.D) * Math.min(B * 1000, colB + 4 * r.D);
    const A2 = colA * colB;
    const bearingAllow = 0.45 * fck * Math.min(2, Math.sqrt(A1 / A2));
    const bearingStress = (1.5 * P * 1000) / A2;
    const bearingOK = bearingStress <= bearingAllow;
    const pressureOK = grossPressure <= sbc * 1.0001;

    // short-direction steel in the central band of width B (cl. 34.3.1 c)
    const beta = Math.max(L, B) / Math.min(L, B);
    const bandShare = beta > 1.0001 ? 2 / (beta + 1) : 1;
    const shortDir = L < B ? 'x' : 'y';

    const flexOK = true; // depth is chosen so the section stays singly reinforced
    const ok = r.shearOK && r.punchOK && ldOK && bearingOK && pressureOK;
    const utilization = Math.max(r.tvL / r.tcL, r.tvB / r.tcB, r.tvP / tauP, bearingStress / bearingAllow, grossPressure / sbc);

    // materials
    const volume = area * (r.D / 1000);
    const formwork = 2 * (L + B) * (r.D / 1000);
    const nL = Math.floor((B * 1000 - 2 * cover) / r.barsL.s) + 1;
    const nB = Math.floor((L * 1000 - 2 * cover) / r.barsB.s) + 1;
    const lenL = L - (2 * cover) / 1000, lenB = B - (2 * cover) / 1000;
    const steelKg = nL * lenL * barWeightPerM(r.barsL.dia) + nB * lenB * barWeightPerM(r.barsB.dia);

    return {
      ok, checks: { flexOK, shearOK: r.shearOK, punchOK: r.punchOK, ldOK, bearingOK, pressureOK },
      L, B, area, Areq, grossPressure, qu, cx, cy, MuL, MuB,
      D: r.D, d: r.d, dL: r.dL, dB: r.dB,
      AstL: r.AstL, AstB: r.AstB,
      barsL: { ...r.barsL, n: nL, length: lenL }, barsB: { ...r.barsB, n: nB, length: lenB },
      oneWay: { VuL: r.VuL, VuB: r.VuB, tvL: r.tvL, tvB: r.tvB, tcL: r.tcL, tcB: r.tcB },
      punching: { b0: r.b0, Vp: r.Vp, tv: r.tvP, tc: tauP, ks: ksP },
      LdL, LdB, bearingStress, bearingAllow, bandShare, beta, shortDir,
      utilization,
      materials: { volume, formwork, steelKg, mix: mixMaterials(volume, fck) },
    };
  }

  window.calculationEngine = {
    Ec, xuMaxRatio, rLim, tauC, tauCMax, bondStress, developmentLength,
    designFlexure, momentCapacity, pickBars, barsText, barArea, barWeightPerM,
    mixMaterials, beam, beamDiagrams, column, columnBars, uniaxialCapacity, slab, slabBars,
    modificationFactor, footing,
  };
})();
