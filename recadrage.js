// Ma Vigne — repérage des étiquettes imprimées sur une photo (plaque noire, texte blanc, environ 120 × 32 mm).
// Un seul seuil de noir ne suffit pas : l'ombre d'un torchon ou un objet noir posé contre l'étiquette se
// mélange à elle. On essaie donc plusieurs seuils et plusieurs façons de couper les ponts entre deux zones
// sombres, puis on garde les formes qui ressemblent vraiment à une étiquette.
// Renvoie [{ cx, cy, ang, L, W }] dans les coordonnées reçues, triées comme on lit (haut → bas, gauche → droite).
(function (global) {
  'use strict';
  const SEUILS = [35, 45, 55, 65, 75, 88, 102, 118];
  const COUPES = [0.004, 0.009, 0.017, 0.028];   // rayon, en part du grand côté

  function chercher(px, w, h) {
    const n = w * h, lum = new Uint8Array(n), sat = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const r = px[4 * i], g = px[4 * i + 1], b = px[4 * i + 2];
      lum[i] = 0.299 * r + 0.587 * g + 0.114 * b; sat[i] = Math.max(r, g, b) - Math.min(r, g, b);
    }
    const masque = new Uint8Array(n), a = new Uint8Array(n), b = new Uint8Array(n), pile = new Int32Array(n), lab = new Int32Array(n);
    const cote = Math.max(w, h), trouves = [];
    for (const s of SEUILS) {
      for (let i = 0; i < n; i++) masque[i] = lum[i] < s && sat[i] < 60 ? 1 : 0;
      boucher(masque, w, h, pile);
      for (const c of COUPES) {
        const r = Math.max(1, Math.round(c * cote));
        glisser(masque, a, b, w, h, r, true); glisser(b, a, b, w, h, r, false);
        zones(b, lab, pile, w, h, n * 0.006, z => { const t = mesurer(z, lum, w, h); if (t && t.note > 0.8) trouves.push(t); });
      }
    }
    // la même étiquette ressort à plusieurs seuils : on garde sa meilleure version
    trouves.sort((x, y) => y.note - x.note);
    const gardes = [];
    for (const t of trouves) if (!gardes.some(g => dedans(g, t.cx, t.cy) || dedans(t, g.cx, g.cy))) gardes.push(t);
    // sur une même photo, les étiquettes ont à peu près la même taille
    const ref = gardes.length ? gardes[0].L : 0;
    const bons = gardes.filter(g => g.L > ref * 0.55 && g.L < ref * 1.8);
    return ordonner(bons.concat(caler(lum, w, h, bons)));
  }

  // Étiquette collée à un objet noir : aucun seuil ne les sépare. On pose alors un gabarit d'étiquette sur la
  // photo et on le fait glisser : il faut trois côtés nets, un pourtour noir uni et du texte clair au milieu.
  // Une étiquette déjà trouvée donne la taille ; sinon on essaie plusieurs tailles, couché puis debout.
  function caler(lum, w, h, bons) {
    const tailles = [], angles = [];
    if (bons.length) {
      const m = bons[0]; for (const k of [0.88, 0.97, 1.08]) for (const e of [0.8, 0.9, 1, 1.1]) tailles.push([m.L / 1.03 * k, m.W / 1.06 * e]);
      for (let d = -12; d <= 12; d += 3) angles.push(m.ang + d * Math.PI / 180);
    } else {
      for (let k = 0.92; k > 0.3; k *= 0.86) tailles.push([Math.min(w, h) * k, Math.min(w, h) * k / 3.7]);
      for (let d = -16; d <= 16; d += 4) angles.push(d * Math.PI / 180, (90 + d) * Math.PI / 180);
    }
    const pistes = [];
    for (const [L, W] of tailles) for (const ang of angles) {
      const c = Math.cos(ang), s = Math.sin(ang), pas = Math.max(3, W / 12);
      const ex = Math.abs(c) * L / 2 + Math.abs(s) * W / 2, ey = Math.abs(s) * L / 2 + Math.abs(c) * W / 2;
      for (let cy = ey; cy <= h - ey; cy += pas) for (let cx = ex; cx <= w - ex; cx += pas) {
        if (bons.some(b => dedans(b, cx, cy))) continue;
        const t = noter(lum, w, h, cx, cy, ang, L, W, 12, true);
        if (t) pistes.push(t);
      }
    }
    pistes.sort((a, b) => b.note - a.note);
    const plus = [];
    for (const p of pistes.slice(0, 150)) {
      if (plus.some(b => touche(b, p))) continue;
      let r = noter(lum, w, h, p.cx, p.cy, p.ang, p.L, p.W, 40, true); if (!r) continue;
      for (let k = 0.08; k > 0.008; k *= 0.6) for (let tour = 0; tour < 3; tour++) {
        const avant = r.note;
        for (const [dx, dy, da, dl, dw] of [[1, 0, 0, 0, 0], [0, 1, 0, 0, 0], [0, 0, 1, 0, 0], [0, 0, 0, 1, 0], [0, 0, 0, 0, 1], [0, 0.5, 0, 0, 1], [0, 0.5, 0, 0, -1], [0.5, 0, 0, 1, 0], [0.5, 0, 0, -1, 0]]) for (const g of [k, -k]) {
          const c = Math.cos(r.ang), s = Math.sin(r.ang), u = dx * g * r.W, v = dy * g * r.W;
          const t = noter(lum, w, h, r.cx + u * c - v * s, r.cy + u * s + v * c, r.ang + da * g * 0.4, r.L + dl * g * r.W, r.W + dw * g * r.W, 40, true);
          if (t && t.note > r.note) r = t;
        }
        if (r.note === avant) break;
      }
      r = noter(lum, w, h, r.cx, r.cy, r.ang, r.L, r.W, 40, false);
      if (!r || r.sur < 0.8 || bons.concat(plus).some(b => touche(b, r))) continue;
      let c = Math.cos(r.ang), s = Math.sin(r.ang);
      if (Math.abs(s) > Math.abs(c) ? s < 0 : c < 0) { c = -c; s = -s; }
      plus.push({ cx: r.cx, cy: r.cy, ang: Math.atan2(s, c), L: r.L * 1.03, W: r.W * 1.06, note: r.sur / 2 });
      if (plus.length >= 6) break;
    }
    return plus;
  }
  function noter(lum, w, h, cx, cy, ang, L, W, nb, souple) {
    if (L / W < 2.9 || L / W > 4.6) return null;
    const c = Math.cos(ang), s = Math.sin(ang), ec = Math.max(2, W * (souple ? 0.1 : 0.07));
    const lire = (u, v) => { const x = Math.round(cx + u * c - v * s), y = Math.round(cy + u * s + v * c); return x < 0 || y < 0 || x >= w || y >= h ? -1 : lum[y * w + x]; };
    // pourtour noir, juste à l'intérieur : 8 points pour écarter vite, puis le détail
    const iu = L / 2 - ec, iv = W / 2 - ec;
    for (const [a, b] of [[-0.8, -1], [0, -1], [0.8, -1], [-0.8, 1], [0, 1], [0.8, 1], [-1, 0], [1, 0]]) { const v = lire(a * iu, b * iv); if (v < 0 || v > 110) return null; }
    const cotes = [], dedansBord = []; let force = 0;
    for (const [du, dv, m] of [[0, -1, nb], [0, 1, nb], [-1, 0, Math.ceil(nb / 3)], [1, 0, Math.ceil(nb / 3)]]) {
      let net = 0, loin = 0;
      for (let i = 0; i < m; i++) {
        const t = m > 1 ? (i / (m - 1) - 0.5) * 2 : 0, u = du ? du * L / 2 : t * L * 0.44, v = dv ? dv * W / 2 : t * W * 0.33;
        const d = lire(u - du * ec, v - dv * ec), e = lire(u + du * ec * 0.6, v + dv * ec * 0.6);
        dedansBord.push(d); if (e > d + 22) net++;
        if (!souple) {   // plus loin, c'est encore clair ; sinon on est entre deux lignes de texte
          const f = lire(u + du * W * 0.14, v + dv * W * 0.14), g = lire(u + du * W * 0.24, v + dv * W * 0.24);
          if ((f < 0 || f > d + 22) && (g < 0 || g > d + 22)) loin++;
        }
        if (e >= 0) force += Math.min(40, Math.max(0, e - d)) / 40;
      }
      cotes.push(souple ? net / m : Math.min(net, loin * 1.25) / m);
    }
    const tri = cotes.slice().sort((a, b) => a - b);
    if (tri[1] < (souple ? 0.4 : 0.6)) return null;                       // trois côtés nets au moins
    dedansBord.sort((a, b) => a - b);
    const noir = dedansBord[dedansBord.length >> 1];
    const uni = dedansBord.filter(v => v >= 0 && v < noir + 35).length / dedansBord.length;
    if (uni < (souple ? 0.75 : 0.88)) return null;
    let clair = 0; for (let i = 0; i < 24; i++) for (let j = 0; j < 7; j++) if (lire((i / 23 - 0.5) * L * 0.75, (j / 6 - 0.5) * W * 0.6) > noir + 60) clair++;
    if (clair < 8 || clair > 95) return null;
    const sur = (tri[1] + tri[2] + tri[3]) / 3 * uni;
    return { cx, cy, ang, L, W, sur, note: force / dedansBord.length + sur + 0.8 * L / Math.min(w, h) };
  }

  // Les lettres blanches et les trous de vis sont des îles claires dans la plaque : on les remplit.
  function boucher(m, w, h, pile) {
    const n = w * h; let top = 0;
    const voir = i => { if (m[i] === 0) { m[i] = 2; pile[top++] = i; } };
    for (let x = 0; x < w; x++) { voir(x); voir(n - 1 - x); }
    for (let y = 0; y < h; y++) { voir(y * w); voir(y * w + w - 1); }
    while (top) {
      const p = pile[--top], x = p % w;
      if (x > 0) voir(p - 1); if (x < w - 1) voir(p + 1); if (p >= w) voir(p - w); if (p < n - w) voir(p + w);
    }
    for (let i = 0; i < n; i++) m[i] = m[i] === 2 ? 0 : 1;
  }
  // Érosion (ou dilatation) par un carré de rayon r, en temps constant par pixel.
  function glisser(src, tmp, out, w, h, r, eroder) {
    const passe = (e, s, long, large, pas, saut) => {
      for (let l = 0; l < large; l++) {
        const d = l * saut; let somme = 0;
        for (let k = 0; k < Math.min(r, long); k++) somme += e[d + k * pas];
        for (let k = 0; k < long; k++) {
          if (k + r < long) somme += e[d + (k + r) * pas];
          if (k - r - 1 >= 0) somme -= e[d + (k - r - 1) * pas];
          const larg = Math.min(long - 1, k + r) - Math.max(0, k - r) + 1;
          s[d + k * pas] = eroder ? (somme === larg ? 1 : 0) : (somme ? 1 : 0);
        }
      }
    };
    passe(src, tmp, w, h, 1, w);
    passe(tmp, out, h, w, w, 1);
  }
  function zones(m, lab, pile, w, h, mini, faire) {
    const n = w * h; lab.fill(0);
    for (let i = 0; i < n; i++) {
      if (!m[i] || lab[i]) continue;
      let top = 0; const pts = []; pile[top++] = i; lab[i] = 1;
      const voir = q => { if (m[q] && !lab[q]) { lab[q] = 1; pile[top++] = q; } };
      while (top) {
        const p = pile[--top], x = p % w; pts.push(p);
        if (x > 0) voir(p - 1); if (x < w - 1) voir(p + 1); if (p >= w) voir(p - w); if (p < n - w) voir(p + w);
      }
      if (pts.length >= mini) faire(pts);
    }
  }
  function mesurer(pts, lum, w, h) {
    const N = pts.length; let mx = 0, my = 0;
    for (const p of pts) { mx += p % w; my += (p / w) | 0; }
    mx /= N; my /= N;
    let xx = 0, yy = 0, xy = 0;
    for (const p of pts) { const x = p % w - mx, y = ((p / w) | 0) - my; xx += x * x; yy += y * y; xy += x * y; }
    const pas = Math.max(1, Math.floor(N / 2500));
    const boite = ang => {
      const c = Math.cos(ang), s = Math.sin(ang), us = [], vs = [];
      for (let i = 0; i < N; i += pas) { const x = pts[i] % w - mx, y = ((pts[i] / w) | 0) - my; us.push(x * c + y * s); vs.push(y * c - x * s); }
      us.sort((a, b) => a - b); vs.sort((a, b) => a - b);
      const q = (t, f) => t[Math.min(t.length - 1, Math.floor(f * t.length))];
      const u0 = q(us, 0.004), u1 = q(us, 0.996), v0 = q(vs, 0.004), v1 = q(vs, 0.996);
      return { ang, u0, u1, v0, v1, L: u1 - u0 + 1, W: v1 - v0 + 1 };
    };
    const a0 = 0.5 * Math.atan2(2 * xy, xx - yy);
    let r = boite(a0);
    if (r.L / r.W < 2 || r.L / r.W > 6.5 || N / (r.L * r.W) < 0.7) return null;
    for (const d of [-0.07, -0.045, -0.02, 0.02, 0.045, 0.07]) { const t = boite(a0 + d); if (t.L * t.W < r.L * r.W) r = t; }
    const plein = N / (r.L * r.W), forme = r.L / r.W;
    if (plein < 0.86 || forme < 2.3 || forme > 5.6) return null;
    let c = Math.cos(r.ang), s = Math.sin(r.ang);
    const cu = (r.u0 + r.u1) / 2, cv = (r.v0 + r.v1) / 2, cx = mx + cu * c - cv * s, cy = my + cu * s + cv * c;
    const lire = (u, v) => { const x = Math.round(cx + u * c - v * s), y = Math.round(cy + u * s + v * c); return x < 0 || y < 0 || x >= w || y >= h ? -1 : lum[y * w + x]; };
    // dedans : du texte clair sur fond noir, et pas de texte sur le bord
    const vals = []; for (let i = 0; i < 60; i++) for (let j = 0; j < 20; j++) { const v = lire((i / 59 - 0.5) * r.L * 0.94, (j / 19 - 0.5) * r.W * 0.84); if (v >= 0) vals.push(v); }
    vals.sort((x, y) => x - y);
    const noir = vals[Math.floor(vals.length * 0.35)], clair = vals.filter(v => v > noir + 55).length / vals.length;
    if (clair < 0.03 || clair > 0.5) return null;
    // tout autour : plus clair que la plaque (un côté peut toucher un objet noir)
    let net = 0, bord = 0, tour = 0;
    const ec = Math.max(2, r.W * 0.09);
    const juger = (u, v, du, dv) => {
      const d = lire(u - du * ec, v - dv * ec), e = lire(u + du * ec, v + dv * ec); tour++;
      if (e < 0) { bord++; return; }
      if (e > d + 18) net++;
    };
    for (let i = 0; i < 40; i++) { const u = (i / 39 - 0.5) * r.L * 0.9; juger(u, -r.W / 2, 0, -1); juger(u, r.W / 2, 0, 1); }
    for (let i = 0; i < 12; i++) { const v = (i / 11 - 0.5) * r.W * 0.7; juger(-r.L / 2, v, -1, 0); juger(r.L / 2, v, 1, 0); }
    if (bord > tour * 0.1 || net < tour * 0.5) return null;
    // sens de lecture : étiquette debout → texte de haut en bas ; couchée → de gauche à droite
    if (Math.abs(s) > Math.abs(c) ? s < 0 : c < 0) { c = -c; s = -s; }
    return { cx, cy, ang: Math.atan2(s, c), L: r.L * 1.03, W: r.W * 1.06, note: plein * (0.4 + 0.6 * net / tour) * (1 - 0.06 * Math.abs(forme - 3.75)) };
  }
  function dedans(r, x, y) {
    const c = Math.cos(r.ang), s = Math.sin(r.ang), dx = x - r.cx, dy = y - r.cy;
    return Math.abs(dx * c + dy * s) < r.L / 2 && Math.abs(dy * c - dx * s) < r.W / 2;
  }
  // deux étiquettes ne se chevauchent pas : un coin, un milieu ou le centre de l'une dans l'autre
  function touche(a, b) {
    const points = r => { const c = Math.cos(r.ang), s = Math.sin(r.ang), l = []; for (const i of [-0.4, -0.2, 0, 0.2, 0.4]) for (const j of [-0.3, 0, 0.3]) l.push([r.cx + i * r.L * c - j * r.W * s, r.cy + i * r.L * s + j * r.W * c]); return l; };
    return points(a).some(p => dedans(b, p[0], p[1])) || points(b).some(p => dedans(a, p[0], p[1]));
  }
  function ordonner(res) {
    res.sort((a, b) => a.cy - b.cy);
    const moy = res.reduce((t, r) => t + r.W, 0) / (res.length || 1), lignes = [];
    for (const r of res) { const l = lignes[lignes.length - 1]; if (l && Math.abs(r.cy - l[0].cy) < moy) l.push(r); else lignes.push([r]); }
    return lignes.flatMap(l => l.sort((a, b) => a.cx - b.cx));
  }
  global.mvEtiquettes = chercher;
})(typeof window !== 'undefined' ? window : this);
