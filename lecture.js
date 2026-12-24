// Ma Vigne — lit l'étiquette sur la photo et retrouve le cep dans le registre.
// Tout se passe dans le téléphone (aucun service payant, aucune photo envoyée ailleurs) :
// 1) repérer les textes, 2) garder ceux du poteau au premier plan (les plus gros, vers le centre),
// 3) lire le nom et la petite plaque « N° », 4) comparer au registre.
// Ne décide jamais en silence : « sûr » seulement si le nom colle ET que la plaque ne dit pas le contraire.
(function (global) {
  const BASE = 'lecture/';
  let charge = null;

  const page = typeof document !== 'undefined';   // sinon : travail en arrière-plan (Worker), l'écran reste fluide
  function script(src) {
    if (!page) { importScripts(src); return Promise.resolve(); }
    return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('chargement ' + src)); document.head.appendChild(s); });
  }
  function charger() {
    if (!charge) charge = (async () => {
      if (!global.ort) await script(BASE + 'ort.wasm.min.js');
      ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false;
      ort.env.wasm.wasmPaths = new URL(BASE, page ? document.baseURI : location.href).href;
      const o = { executionProviders: ['wasm'], graphOptimizationLevel: 'all', logSeverityLevel: 3 };
      const [det, rec, dico] = [await ort.InferenceSession.create(BASE + 'reperer.onnx', o), await ort.InferenceSession.create(BASE + 'lire.onnx', o),
        await fetch(BASE + 'dico.json').then(r => { if (!r.ok) throw new Error('dico'); return r.json(); })];
      return { det, rec, dico };
    })().catch(e => { charge = null; throw e; });
    return charge;
  }

  function toile(w, h) { if (!page) return new OffscreenCanvas(w, h); const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function tenseur(g, w, h, moy, ect) {   // image → valeurs normalisées, canaux bleu-vert-rouge
    const px = g.getImageData(0, 0, w, h).data, n = w * h, t = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) t[c * n + i] = (px[i * 4 + 2 - c] / 255 - moy[c]) / ect[c];
    return new ort.Tensor('float32', t, [1, 3, h, w]);
  }

  // Zones de texte d'une partie de la photo → rectangles orientés {cx,cy,ang,L,h,s} en pixels de la photo
  // (L = longueur le long du texte, h = hauteur des lettres). Les étiquettes posées sur une table peuvent être de travers.
  async function reperer(m, src, zx, zy, zw, zh, grand) {
    const k = grand / Math.max(zw, zh), W = Math.max(32, Math.round(zw * k / 32) * 32), H = Math.max(32, Math.round(zh * k / 32) * 32);
    const c = toile(W, H), g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high'; g.drawImage(src, zx, zy, zw, zh, 0, 0, W, H);
    const r = await m.det.run({ [m.det.inputNames[0]]: tenseur(g, W, H, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]) });
    c.width = c.height = 0;
    const p = r[m.det.outputNames[0]].data, vu = new Uint8Array(W * H), pile = new Int32Array(W * H), out = [], fx = zw / W, fy = zh / H;
    for (let i0 = 0; i0 < W * H; i0++) {
      if (vu[i0] || p[i0] < 0.3) continue;
      let n = 0, s = 0, k2 = 0, sx = 0, sy = 0; const pts = []; pile[k2++] = i0; vu[i0] = 1;
      while (k2) {
        const i = pile[--k2], x = i % W, y = (i / W) | 0; n++; s += p[i]; sx += x; sy += y; pts.push(i);
        for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y ? i - W : -1, y < H - 1 ? i + W : -1]) if (j >= 0 && !vu[j] && p[j] >= 0.3) { vu[j] = 1; pile[k2++] = j; }
      }
      if (n < 12 || s / n < 0.5) continue;
      const mx = sx / n, my = sy / n; let a = 0, b = 0, d = 0;
      for (const i of pts) { const x = i % W - mx, y = ((i / W) | 0) - my; a += x * x; b += x * y; d += y * y; }
      const ang = 0.5 * Math.atan2(2 * b, a - d), co = Math.cos(ang), si = Math.sin(ang);
      let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
      for (const i of pts) { const x = i % W - mx, y = ((i / W) | 0) - my, u = x * co + y * si, v = y * co - x * si; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
      const L = u1 - u0 + 1, h = v1 - v0 + 1, e = 1.6 * L * h / (2 * (L + h)), um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
      out.push({ cx: zx + (mx + um * co - vm * si + 0.5) * fx, cy: zy + (my + um * si + vm * co + 0.5) * fy, ang, L: (L + 2 * e) * fx, h: (h + 2 * e) * fy, s: s / n });
    }
    return out;
  }

  async function lire(m, src, z, demiTour) {
    const h = z.h, L = z.L + 0.3 * z.h;   // un peu de marge : les lettres du bord tournent autour du poteau
    const H = 48, W = Math.max(48, Math.min(720, Math.round(L * H / h / 8) * 8));
    const c = toile(W, H), g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high'; g.translate(W / 2, H / 2); g.scale(W / L, H / h); g.rotate(-z.ang + (demiTour ? Math.PI : 0)); g.drawImage(src, -z.cx, -z.cy);
    g.setTransform(1, 0, 0, 1, 0, 0);
    const r = await m.rec.run({ [m.rec.inputNames[0]]: tenseur(g, W, H, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]) });
    c.width = c.height = 0;
    const o = r[m.rec.outputNames[0]], T = o.dims[1], C = o.dims[2], d = o.data; let t = '', s = 0, n = 0, prec = 0;
    for (let i = 0; i < T; i++) {
      let k = 0, v = -1; for (let j = 0; j < C; j++) if (d[i * C + j] > v) { v = d[i * C + j]; k = j; }
      if (k && k !== prec) { t += m.dico[k - 1] || ' '; s += v; n++; } prec = k;
    }
    return { t: t.trim(), c: n ? s / n : 0 };
  }

  // Une plaque « N° 13 » se lit « N°13 », « N13 », « NT13 »… et la vis de droite passe souvent pour un zéro (« N130 »),
  // le petit « ° » pour un 1 (« N18 » pour N° 8). → le nombre lu ; « positions » donne les positions possibles (130 → 13 ; 18 → 18 ou 8)
  const brut = t => String(t).toUpperCase().replace(/№/g, 'N').replace(/[^A-Z0-9]/g, '');
  function positions(n) {
    const t = String(n), l = [t, t.replace(/0$/, ''), t.replace(/^1(?=\d)/, ''), t.replace(/^1(?=\d)/, '').replace(/0$/, '')];
    return [...new Set(l.map(Number))].filter(x => x >= 1 && x <= 30);
  }
  function numeroPlaque(t) { const m = brut(t).match(/^[0-9O]?N[A-Z0]?(\d{1,3})$/), n = m ? +m[1] : 0; return positions(n).length ? n : 0; }
  function estPlaque(t) { return !!numeroPlaque(t) || /^[0-9O]{0,2}N?[O0]?\d{1,3}$/.test(brut(t)); }

  function ecartAngle(a, b) { let d = Math.abs(a - b) % Math.PI; return Math.min(d, Math.PI - d); }
  // Deux zones de la même étiquette : même sens, lettres de taille voisine, l'une juste sous l'autre (ou à la suite)
  function voisines(p, q) {
    const r = p.L / p.h > q.L / q.h ? p : q, o = r === p ? q : p;
    if (o.L / o.h > 1.6 && ecartAngle(p.ang, q.ang) > 0.3) return false;
    if (Math.max(p.h, q.h) > 2.1 * Math.min(p.h, q.h)) return false;
    const dx = o.cx - r.cx, dy = o.cy - r.cy, co = Math.cos(r.ang), si = Math.sin(r.ang), u = Math.abs(dx * co + dy * si), v = Math.abs(dy * co - dx * si), hm = (p.h + q.h) / 2;
    const gapU = u - (p.L + q.L) / 2, gapV = v - hm;
    return (gapV < 0.55 * hm && gapU < -0.35 * Math.min(p.L, q.L)) || (v < 0.5 * hm && gapU < 0.7 * hm);
  }
  function grouper(zones) {
    const reste = zones.slice(), out = [];
    while (reste.length) {
      const g = [reste.pop()];
      for (let i = 0; i < g.length; i++) for (let j = reste.length - 1; j >= 0; j--) if (voisines(g[i], reste[j])) g.push(reste.splice(j, 1)[0]);
      out.push(g);
    }
    return out;
  }
  function dans(z, b) { return z.cx > b.x && z.cx < b.x + b.w && z.cy > b.y && z.cy < b.y + b.h; }
  function boite(g, marge) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const z of g) { const a = Math.abs(Math.cos(z.ang)), b = Math.abs(Math.sin(z.ang)), w = (z.L * a + z.h * b) / 2, h = (z.L * b + z.h * a) / 2; x0 = Math.min(x0, z.cx - w); x1 = Math.max(x1, z.cx + w); y0 = Math.min(y0, z.cy - h); y1 = Math.max(y1, z.cy + h); }
    return { x: x0 - marge, y: y0 - marge, w: x1 - x0 + 2 * marge, h: y1 - y0 + 2 * marge };
  }
  const taille = g => Math.max(...g.map(z => z.h * Math.min(1, z.L / z.h / 1.5)));

  async function lireGroupe(m, src, g, envers) {   // envers : sens trouvé sur l'étiquette d'avant, essayé en premier
    const long = g.reduce((a, b) => b.L / b.h > a.L / a.h ? b : a), ang = long.ang, co = Math.cos(ang), si = Math.sin(ang);
    for (const z of g) if (z !== long && (z.L / z.h < 1.6 || ecartAngle(z.ang, ang) > 0.02)) {   // petites zones : on prend le sens de la plus longue
      if (z.L / z.h < 1.6 && ecartAngle(z.ang, ang) > 0.8) { const t = z.L; z.L = z.h; z.h = t; } z.ang = ang;
    }
    // sens de lecture : à l'endroit ou tête en bas ? on garde le mieux lu
    const a1 = await lire(m, src, long, !!envers), clair = a1.c > 0.93 && (norme(a1.t).match(/[A-Z]/g) || []).length >= 4;   // lu très nettement : inutile d'essayer l'autre sens
    const a2 = clair ? { t: '', c: 0 } : await lire(m, src, long, !envers), [e1, e2] = envers ? [a2, a1] : [a1, a2];
    const f = e => e.c * Math.min(4, norme(e.t).length), dt = f(e2) > f(e1), sens = dt ? -1 : 1;
    const ls = [];
    for (const z of g) { const l = z === long ? (dt ? e2 : e1) : await lire(m, src, z, dt); ls.push({ t: l.t, c: l.c, u: sens * (z.cx * co + z.cy * si), v: sens * (z.cy * co - z.cx * si), h: z.h }); }
    ls.sort((a, b) => Math.abs(a.v - b.v) < 0.5 * Math.min(a.h, b.h) ? a.u - b.u : a.v - b.v);
    let plaque = 0, sc = 0, sn = 0; const lignes = [];
    for (const l of ls) { const n = numeroPlaque(l.t); if (n && l.c > 0.6) plaque = plaque || n; if (estPlaque(l.t)) continue; if (l.c > 0.5 && /[A-Z]{2}/i.test(norme(l.t))) { lignes.push(l.t); sc += l.c * l.t.length; sn += l.t.length; } }
    // cadre de l'étiquette, texte à l'endroit (pour la vignette montrée à l'écran)
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const z of g) { const u = z.cx * co + z.cy * si, v = z.cy * co - z.cx * si; u0 = Math.min(u0, u - z.L / 2); u1 = Math.max(u1, u + z.L / 2); v0 = Math.min(v0, v - z.h / 2); v1 = Math.max(v1, v + z.h / 2); }
    const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
    return { envers: dt, lignes, plaque, c: sn ? sc / sn : 0, cadre: { cx: um * co - vm * si, cy: um * si + vm * co, ang: ang + (dt ? Math.PI : 0), L: u1 - u0, h: v1 - v0 } };
  }

  const lettres = o => o.lignes.reduce((n, l) => n + norme(l).length, 0);

  // Regarde une photo (ou sa moitié haute) et lit les étiquettes les plus visibles.
  // « seule » : photo d'un poteau dans la vigne → on ne garde que celui du premier plan, pas les voisins.
  async function passe(m, src, zone, grand, seule, deja) {
    const [X, Y, W, H] = zone, k = grand / Math.max(W, H);
    let zones = (deja || await reperer(m, src, X, Y, W, H, grand)).filter(z => z.h * k > 6);
    if (seule) zones = zones.filter(z => z.L / z.h < 1.4 || ecartAngle(z.ang, 0) < 0.6);   // les poteaux eux-mêmes ne sont pas du texte
    let gs = grouper(zones); if (!gs.length) return [];
    const poids = g => { const b = boite(g, 0), cx = (b.x + b.w / 2 - X) / W; return taille(g) * (1 - (seule ? 0.8 : 0.4) * Math.min(1, 2 * Math.abs(cx - 0.5))) * Math.min(1, 0.6 + 0.2 * g.length); };
    const max = Math.max(...gs.map(taille));
    gs.sort((p, q) => poids(q) - poids(p)); gs = seule ? gs.slice(0, 5) : gs.filter(g => taille(g) >= 0.45 * max).slice(0, 24);
    const out = []; let envers = false;
    for (let g of gs) {
      let net = k;   // finesse de l’image réellement lue (poteau seul : les voisins ne doivent pas passer pour nets)
      const t = taille(g), b0 = boite(g, 0); if (out.some(o => dans({ cx: b0.x + b0.w / 2, cy: b0.y + b0.h / 2 }, o.boite))) continue;
      if (t * k < 30) {   // écrit petit : on regarde de plus près
        const b = boite(g, 2.2 * t), x = Math.max(0, b.x), y = Math.max(0, b.y), w = Math.min(X + W, b.x + b.w) - x, h = Math.min(Y + H, b.y + b.h) - y;
        const pres = grouper((await reperer(m, src, x, y, w, h, 416)).filter(z => z.h > 0.35 * t && z.h < 2 * t && (!seule || z.L / z.h < 1.4 || ecartAngle(z.ang, 0) < 0.6)));
        const meme = pres.filter(q => q.some(z => dans(z, boite(g, 0.3 * t))));
        if (meme.length) { const q = meme.reduce((a, c) => c.length > a.length ? c : a); if (q.length >= g.length) { g = q; if (seule) net = 416 / Math.max(w, h); } }
      }
      const l = await lireGroupe(m, src, g, envers);
      if (!l.lignes.length) continue;
      if (l.c > 0.9) envers = l.envers;
      const o = { lignes: l.lignes, plaque: l.plaque, c: l.c, cadre: l.cadre, boite: boite(g, 0), t: taille(g), k: net };
      out.push(o); if (seule && lettres(o) >= 3) return [o];
    }
    return out;
  }
  // Écriture petite, et aucune autre étiquette de taille voisine (sauf la plaque juste au-dessus)
  function unSeul(zones, k, W) {
    const gs = grouper(zones.filter(z => z.h * k > 6)).map(g => ({ t: taille(g), b: boite(g, 0) })).sort((p, q) => q.t - p.t), a = gs[0]; if (!a || a.t * k >= 30) return false;
    const m = b => b.x + b.w / 2;
    if (Math.abs(m(a.b) / W - 0.5) > 0.2) return false;   // sur le côté : sans doute un voisin, celui du milieu n'a pas été vu
    return !gs.some(g => g !== a && g.t > 0.75 * a.t && !(Math.abs(m(g.b) - m(a.b)) < 2.5 * a.t && Math.abs(g.b.y - a.b.y) < 8 * a.t));
  }
  // Étiquette lue sur un voisin : une autre écriture, au moins aussi grande, est plus près du milieu de la photo, sur un autre poteau.
  function chezVoisin(o, zones, k, W) {
    const x = o.boite.x + o.boite.w / 2;
    return zones.some(z => z.h * k > 6 && z.L / z.h > 1.4 && ecartAngle(z.ang, 0) < 0.4 && z.h >= 0.9 * o.t && Math.abs(z.cx - W / 2) < Math.abs(x - W / 2) && Math.abs(z.cx - x) > 2 * z.h);
  }
  const net = l => Math.max(0, ...l.map(o => !o.voisin && lettres(o) >= 3 && o.t * o.k >= 16 ? o.c : 0));

  function tourner(src, W, H) {   // photo tournée d'un quart de tour (étiquettes posées en travers)
    const c = toile(H, W), g = c.getContext('2d'); g.translate(H, 0); g.rotate(Math.PI / 2); g.drawImage(src, 0, 0); return c;
  }

  // Lit toutes les étiquettes de la photo → [{lignes, plaque}], de haut en bas
  async function lirePhoto(src) {
    const m = await charger(), W = src.naturalWidth || src.width, H = src.naturalHeight || src.height;
    const tout = await reperer(m, src, 0, 0, W, H, 960), zs = tout.filter(z => z.L / z.h > 1.4 && z.L / z.h < 9); let debout = 0, couche = 0;
    for (const z of zs) if (ecartAngle(z.ang, 0) > Math.PI / 4) debout += z.L * z.h; else couche += z.L * z.h;
    let l = [], poteau = false;
    const essayer = async (f, seuil) => { if (net(l) >= seuil) return; const d = await f(); if (poteau) d.forEach(o => { o.voisin = chezVoisin(o, tout, 960 / Math.max(W, H), W); }); if (!l.length || net(d) > net(l)) l = d; };
    const large = () => passe(m, src, [0, 0, W, H], 960, false, tout);
    const haut = () => passe(m, src, [0, 0, W, Math.min(H, Math.round(W * 0.95))], 1088, true);
    const tournee = async () => { const c = tourner(src, W, H), d = await passe(m, c, [0, 0, H, W], 960, false); d.forEach(o => { o.cadre.tourne = true; }); c.width = c.height = 0; return d; };
    if (Math.max(debout, couche) < 0.015 * W * H) {   // peu d'écriture : un poteau dans la vigne. On va droit à celui du milieu, sans lire les voisins
      poteau = true;
      if (unSeul(tout, 960 / Math.max(W, H), W)) await essayer(() => passe(m, src, [0, 0, W, H], 960, true, tout), 0.75);
      await essayer(haut, 0.75); await essayer(large, 0.75); if (debout > couche) await essayer(tournee, 0.75);
    } else {   // étiquettes vues de près ou posées sur une table
      if (debout > couche) await essayer(tournee, 0.75);
      await essayer(large, 0.75); await essayer(haut, 0.75);
    }
    const tm = Math.max(0, ...l.map(o => o.t));
    // moins de 3 lettres lues : ce n'est pas une étiquette (le nom le plus court du registre en a 3)
    l = l.filter(o => o.t >= 0.45 * tm && lettres(o) >= 3).sort((a, b) => a.boite.y - b.boite.y || a.boite.x - b.boite.x);
    if (l.length <= 2) for (const o of l) if (!o.plaque && !o.cadre.tourne) o.plaque = await chercherPlaque(m, src, o, W, H);
    return l;
  }

  // La plaque « N° » est clouée juste au-dessus de l'étiquette, sur le même poteau : on la cherche là, de plus près.
  // Elle donne la position dans le rang (pas le rang). Simple indice : elle manque à certains poteaux.
  async function chercherPlaque(m, src, o, W, H) {
    const { cx, cy, L, h } = o.cadre, demi = Math.max(0.8 * L, 2.5 * o.t), bas = cy - h / 2 - 0.1 * o.t, haut = Math.max(1.7 * L, 6 * o.t);
    const x = Math.max(0, cx - demi), y = Math.max(0, bas - haut), w = Math.min(W, cx + demi) - x, k = bas - y;
    if (w < 16 || k < 16) return 0;
    const zs = (await reperer(m, src, x, y, w, k, 480)).filter(z => z.L / z.h > 1.2 && ecartAngle(z.ang, 0) < 0.4 && Math.abs(z.cx - cx) < 0.6 * demi).sort((a, b) => b.cy - a.cy).slice(0, 3);
    for (const z of zs) {   // plusieurs cadrages : les chiffres sont petits, on garde le nombre qui revient
      const voix = new Map();
      for (const [e, bord] of [[1, 0], [1, 0.7], [1.25, 0.4], [0.85, 0]]) { const l = await lire(m, src, Object.assign({}, z, { h: z.h * e, L: z.L + bord * z.h }), false), n = numeroPlaque(l.t); if (n && l.c > 0.5) voix.set(n, (voix.get(n) || 0) + l.c); }
      const [n, c] = [...voix].sort((p, q) => q[1] - p[1])[0] || [0, 0]; if (c > 0.65) return n;
    }
    return 0;
  }

  // Lecture rapide pour la caméra en direct : une seule étiquette, celle du milieu de l'image, sans agrandissement.
  async function lireVite(src) {
    const m = await charger(), W = src.width, H = src.height, G = 416, k = G / Math.max(W, H);
    const gs = grouper((await reperer(m, src, 0, 0, W, H, G)).filter(z => z.h * k > 9));
    const milieu = g => { const b = boite(g, 0); return Math.hypot((b.x + b.w / 2) / W - 0.5, (b.y + b.h / 2) / H - 0.5); };
    const lus = [], poids = g => taille(g) * Math.max(0.1, 1 - 1.4 * milieu(g)); let plaque = 0;
    for (const g of gs.sort((a, b) => poids(b) - poids(a)).slice(0, 3)) {
      const l = await lireGroupe(m, src, g); plaque = plaque || l.plaque;
      if (l.lignes.length) lus.push({ lignes: l.lignes, plaque: l.plaque, c: l.c, cadre: l.cadre, boite: boite(g, 0), t: taille(g), k });
      if (lus.length && plaque) break;
    }
    const o = lus.find(x => lettres(x) >= 3); if (!o) return [];
    // la plaque ne compte que si elle est juste au-dessus, sur le même poteau
    if (!o.plaque && Math.abs(o.cadre.ang) < 0.4) o.plaque = plaque;
    if (!o.plaque && Math.abs(o.cadre.ang) < 0.4 && lettres(o) <= 6) o.plaque = await chercherPlaque(m, src, o, W, H);   // nom court, souvent porté par plusieurs ceps
    return [o];
  }

  function norme(s) { return String(s || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]/g, ''); }
  // Plus petit nombre d'erreurs pour retrouver le morceau lu quelque part dans le nom (les bords de l'étiquette tournent autour du poteau)
  function erreurs(lu, nom) {
    let p = new Array(nom.length + 1).fill(0);
    for (let i = 1; i <= lu.length; i++) { const q = [i]; for (let j = 1; j <= nom.length; j++) q[j] = Math.min(p[j - 1] + (lu[i - 1] === nom[j - 1] ? 0 : 1), p[j] + 1, q[j - 1] + 1); p = q; }
    return Math.min(...p);
  }
  function ressemblance(lignes, nom) {
    const n = norme(nom), ls = lignes.map(norme).filter(l => l.length > 1); if (!n || !ls.length) return { v: 0, lu: 0 };
    let bon = 0, tot = 0; for (const l of ls) { bon += Math.max(0, l.length - erreurs(l, n)); tot += l.length; }
    return { v: 0.75 * bon / tot + 0.25 * Math.min(1, bon / n.length), lu: bon / tot };
  }

  // fiches : [{cep, noms:[...], attendu}] → { sur, choix:[{cep, nom, score}] }
  function rattacher(lu, fiches) {
    const l = [];
    for (const f of fiches) {
      let s = 0, part = 0, nom = ''; for (const n of f.noms) { const r = ressemblance(lu.lignes, n); if (r.v > s) { s = r.v; part = r.lu; nom = n; } }
      if (s < 0.55) continue;
      const pos = +String(f.cep).slice(-2), accord = lu.plaque ? (positions(lu.plaque).includes(pos) ? 1 : -1) : 0;
      l.push({ cep: f.cep, nom, texte: s, part, accord, score: s + 0.12 * accord + (f.attendu ? 0.02 : 0) });
    }
    l.sort((a, b) => b.score - a.score);
    const a = l[0], b = l[1];
    const sur = !!a && !lu.voisin && a.accord >= 0 && a.texte >= (a.accord ? 0.7 : 0.85) && (!b || a.score - b.score >= 0.08)
      && !l.some(x => x !== a && x.accord >= a.accord && x.part >= a.part - 0.02);   // ce qui est lu va aussi à un autre nom (un nom contenu dans un autre)
    return { sur, choix: l.slice(0, 4) };
  }

  // Vignette de l'étiquette lue, redressée → image (data URL)
  function vignette(src, cadre) {
    const l = 360, h = 130, c = toile(l, h), g = c.getContext('2d'), W = src.naturalWidth || src.width, H = src.naturalHeight || src.height;
    const k = Math.min(l / (cadre.L + 1.2 * cadre.h), h / (1.7 * cadre.h));
    // étiquette au bord de la photo : on décale le cadre vers l'intérieur, sans couper le texte ;
    // s'il reste du vide, il prend la couleur de la carte (jamais une bande noire)
    const co = Math.cos(cadre.ang), si = Math.sin(cadre.ang), a = Math.abs(co), b = Math.abs(si), w2 = l / k / 2, h2 = h / k / 2;
    const [LP, HP] = cadre.tourne ? [H, W] : [W, H], ax = w2 * a + h2 * b, ay = w2 * b + h2 * a;
    const vers = (x, m, t) => 2 * m > t ? t / 2 : Math.min(t - m, Math.max(m, x)), borne = (x, m) => Math.min(m, Math.max(-m, x));
    const dx = vers(cadre.cx, ax, LP) - cadre.cx, dy = vers(cadre.cy, ay, HP) - cadre.cy;
    const du = borne(dx * co + dy * si, Math.max(0, w2 - cadre.L / 2)), dv = borne(dy * co - dx * si, Math.max(0, h2 - cadre.h / 2));
    const cx = cadre.cx + du * co - dv * si, cy = cadre.cy + du * si + dv * co;
    g.imageSmoothingQuality = 'high'; g.fillStyle = '#fffaf1'; g.fillRect(0, 0, l, h);
    g.translate(l / 2, h / 2); g.scale(k, k); g.rotate(-cadre.ang); g.translate(-cx, -cy);
    if (cadre.tourne) { g.translate(H, 0); g.rotate(Math.PI / 2); }
    g.drawImage(src, 0, 0); const u = c.toDataURL('image/jpeg', 0.8); c.width = c.height = 0; return u;
  }

  if (!page) global.onmessage = async e => {
    if (e.data.chauffe) { charger().catch(() => {}); return; }
    const { n, image } = e.data;
    try { const r = await (e.data.vite ? lireVite : lirePhoto)(image); image.close(); global.postMessage({ n, r }); }
    catch (x) { global.postMessage({ n, err: String(x && x.message || x) }); }
  };

  global.mvLecture = { vignette, charger, reperer, grouper, lirePhoto, lireVite, rattacher, ressemblance, numeroPlaque, positions };
})(typeof window !== 'undefined' ? window : globalThis);
