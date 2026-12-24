// Ma Vigne — carte « Parrainage de cep » (même modèle que les cartes envoyées depuis le 13/12),
// dessinée dans l'appli : fond + nom + numéro + photo recadrée sur l'étiquette + grappe par-dessus.
(function (global) {
  const ZONE = { x: 15, y: 478, w: 1092, h: 872 };   // zone photo de la carte
  const DECO = { x: 15, y: 478 + 697 };               // grappe / vague posées sur la photo
  let pret = null, pretPlan = null;
  function charger(src) { return new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('Image ' + src)); i.src = src; }); }
  function preparer() {
    if (!pret) pret = (async () => {
      const f = new FontFace('Lato900', 'url(carte/lato900.ttf)', { weight: '900' });
      document.fonts.add(await f.load());
      const [fond, deco] = await Promise.all([charger('carte/fond.jpg'), charger('carte/deco.webp')]);
      return { fond, deco };
    })().catch(e => { pret = null; throw e; });
    return pret;
  }
  function preparerPlan() {
    if (!pretPlan) pretPlan = (async () => {
      const f = new FontFace('CaslonItalique', 'url(carte/caslon-italique.woff2)');
      document.fonts.add(await f.load());
      const [bas, tour] = await Promise.all([charger('carte/bas-plan.webp'), charger('carte/tour.webp')]);
      return { bas, tour };
    })().catch(e => { pretPlan = null; throw e; });
    return pretPlan;
  }
  // Partie de la photo à montrer : zoom 1,6 environ, l'étiquette au tiers haut, sans sortir de la photo.
  function cadrage(iw, ih, focus, ratio = ZONE.w / ZONE.h, part = 0.62) {
    let w = iw * part, h = w / ratio;
    if (h > ih) { h = ih; w = h * ratio; }
    const fx = focus ? focus.x : 0.5, fy = focus ? focus.y : 0.25;
    let x = fx * iw - w / 2, y = fy * ih - h * 0.33;
    x = Math.max(0, Math.min(iw - w, x)); y = Math.max(0, Math.min(ih - h, y));
    return { x, y, w, h };
  }
  function lignesNom(g, nom, larg) {
    const mots = nom.split(/\s+/).filter(Boolean);
    let s = 86;
    g.font = '900 ' + s + 'px Lato900';
    let lignes = [nom];
    if (g.measureText(nom).width > larg && mots.length > 1) {
      let best = null;
      for (let k = 1; k < mots.length; k++) {
        const l = [mots.slice(0, k).join(' '), mots.slice(k).join(' ')];
        const w = Math.max(...l.map(t => g.measureText(t).width));
        if (!best || w < best[0]) best = [w, l];
      }
      lignes = best[1];
    }
    while (s > 30) { g.font = '900 ' + s + 'px Lato900'; if (Math.max(...lignes.map(t => g.measureText(t).width)) <= larg) break; s -= 2; }
    return { lignes, s };
  }
  // --- Carte d'un nouveau compagnon : la photo à gauche, le plan de la vigne et la place du cep à droite.
  const PHOTO = { x: 55, y: 505, w: 380, h: 680 }, PLAN = { x: 452, y: 496, k: 0.4765 };
  // Où est le cep : null si le registre ou la géométrie du plan (index.html) ne le connaît pas.
  function mvPlaceCep(cep, inventaire) {
    const inv = (inventaire || []).find(x => String(x.cep) === String(cep));
    const rang = inv && Number(inv.rang), pos = inv && Number(inv.position);
    if (!pos || !(rang >= 1 && rang <= 44)) return null;
    const rangs = {};
    for (const x of inventaire) { const n = Number(x.rang), p = Number(x.position); if (n >= 1 && n <= 44 && p) (rangs[n] = rangs[n] || []).push(p); }
    return { rang, pos, nomRang: inv.nomRang || '', rangs };
  }
  function rond(g, x, y, r, fond) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fond; g.fill(); }
  function trait(g, a, b, couleur, l) { g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.strokeStyle = couleur; g.lineWidth = l; g.lineCap = 'round'; g.stroke(); }
  function avecOmbre(g, dy, flou, couleur, f) { g.save(); g.shadowColor = couleur; g.shadowOffsetY = dy * PLAN.k; g.shadowBlur = flou * PLAN.k; f(); g.restore(); }
  // Courbe souple qui passe par une suite de points.
  function lisse(p) {
    let d = '';
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], e = p[i + 2] || c;
      d += 'C' + [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6, c[0], c[1]].join(' ');
    }
    return p[0].join(' ') + d;
  }
  // L'escalier du plan de 2004 n'existe plus : sur la carte, les rangs 1 à 10 tournent autour de la Tour jusqu'au
  // rang 11, dans la continuité de l'éventail, avec du gravier autour d'elle. (La Cartographie, elle, ne change pas.)
  const AXE = { x: 1190, y: 566, r: 134 };
  function tourner(r, a, b) {   // point du rang r, entre le rang 1 (a) et le rang 11 (b), en tournant autour de la Tour
    const { x, y } = AXE, polaire = p => [Math.hypot(p[0] - x, p[1] - y), (Math.atan2(p[1] - y, p[0] - x) + 2 * Math.PI) % (2 * Math.PI)];
    const [d, angle] = cartoLerp(polaire(a), polaire(b), (r - 1) / 10);
    return [x + d * Math.cos(angle), y + d * Math.sin(angle)];
  }
  const dehors = r => r > 10 ? cartoFin(r) : tourner(r, cartoDebut(1), cartoFin(11));    // bout côté extérieur de la vigne
  const dedans = r => r > 10 ? cartoDebut(r) : tourner(r, cartoFin(1), cartoDebut(11));  // bout côté Tour
  function placeSurPlan(r, p, n) {
    const q = cartoPosition(r, p, n); if (r > 10) return q;
    const a = cartoDebut(r)[0]; return cartoLerp(dehors(r), dedans(r), (q[0] - a) / (cartoFin(r)[0] - a));
  }
  // Suite toujours identique : mêmes grains et mêmes cailloux sur toutes les cartes.
  function hasard() { let n = 7; return () => (n = n * 16807 % 2147483647) / 2147483647; }
  function contour() {
    const marge = (p, q) => { const l = Math.hypot(p[0] - q[0], p[1] - q[1]); return [p[0] + (p[0] - q[0]) / l * 12, p[1] + (p[1] - q[1]) / l * 12]; };
    const tour = [], est = [];
    for (let r = 1; r <= 44; r++) tour.push(marge(dehors(r), dedans(r)));
    for (let r = 44; r >= 26; r--) est.push(marge(cartoDebut(r), cartoFin(r)));
    return new Path2D('M' + lisse(tour) + 'L' + lisse(est) + 'L' + marge(dedans(1), dehors(1)).join(' ') + 'Z');
  }
  function terrain(g) {
    const c = contour();
    g.lineJoin = 'round';
    avecOmbre(g, 9, 22, 'rgba(90,58,16,.28)', () => { g.strokeStyle = '#e2d3aa'; g.lineWidth = 34; g.stroke(c); });
    g.strokeStyle = '#efe4c6'; g.lineWidth = 22; g.stroke(c);
    // La lumière vient de la droite, comme sur la Tour.
    const jour = g.createLinearGradient(2030, 200, 850, 900);
    jour.addColorStop(0, '#f3e9cb'); jour.addColorStop(.5, '#eadcb6'); jour.addColorStop(1, '#dfcd9f');
    g.fillStyle = jour; g.fill(c);
    g.save(); g.clip(c); const h = hasard();
    for (let i = 0; i < 5200; i++) { g.fillStyle = h() < .55 ? 'rgba(126,96,50,.16)' : 'rgba(255,250,232,.42)'; g.fillRect(800 + h() * 1290, 170 + h() * 840, 2 + h() * 4, 1.5 + h() * 2.5); }
    g.restore();
  }
  // L'allée de gravier qui fait le tour de la Tour : elle va jusqu'au pied des rangs,
  // et s'arrête tout droit dans le prolongement du rang 1.
  function allee() {
    const { x, y, r } = AXE, pts = [];
    for (let n = 1; n <= 26; n++) { const p = dedans(n); pts.push([Math.atan2(p[1] - y, p[0] - x), Math.min(176, Math.hypot(p[0] - x, p[1] - y) - 17)]); }
    for (const [a, d] of [[-2.9, 185], [-2.6, 185], [-2.1, 160], [-1.6, r], [-1.1, r]]) pts.push([a, d]);
    const c = pts.map(p => [(p[0] + 2 * Math.PI) % (2 * Math.PI), p[1]]).sort((a, b) => a[0] - b[0]);
    const bord = Array.from({ length: 72 }, (_, i) => {   // rayon lissé tous les 5 degrés
      const a = i * Math.PI / 36; let s = 0, t = 0;
      for (const [b, d] of c) { const e = Math.abs(((a - b + 3 * Math.PI) % (2 * Math.PI)) - Math.PI), q = Math.exp(-e * e / .03); s += q * d; t += q; }
      const d = s / t; return [x + d * Math.cos(a), y + d * Math.sin(a)];
    });
    return new Path2D('M' + bord.map(p => p.map(v => v.toFixed(1)).join(' ')).join('L') + 'Z');
  }
  function gravier(g) {
    const { x, y } = AXE, c = allee();
    const h = hasard(), teintes = ['#d0c5b0', '#efe8d9', '#c0b49c', '#ddd3c0', '#b8ab93'];
    g.save(); g.clip(contour()); g.lineJoin = 'round';
    for (const [l, t] of [[22, .10], [15, .14], [8, .2]]) { g.strokeStyle = 'rgba(120,92,48,' + t + ')'; g.lineWidth = l; g.stroke(c); }   // bord adouci
    const jour = g.createLinearGradient(x + 170, y - 60, x - 170, y + 80);
    jour.addColorStop(0, '#ece3d0'); jour.addColorStop(1, '#d3c6ac'); g.fillStyle = jour; g.fill(c);
    for (let i = 0; i < 2600; i++) {
      const px = x + (h() - .5) * 370, py = y + (h() - .5) * 370, k = 1.2 + h() * 2.1, dedansAllee = g.isPointInPath(c, ...auPixel(g, px, py));
      if (!dedansAllee && !(h() < .5 && g.isPointInStroke(c, ...auPixel(g, px, py)))) continue;   // quelques cailloux débordent
      rond(g, px - .8, py + 1, k, 'rgba(90,68,36,.16)'); rond(g, px, py, k, teintes[Math.floor(h() * 5)]);
    }
    g.restore();
  }
  function auPixel(g, x, y) { const p = g.getTransform().transformPoint({ x, y }); return [p.x, p.y]; }
  // La Tour des Minimes, dessinée d'après photo ; sa porte est tournée vers nous exprès.
  const TOUR = { x: 1190, bas: 594, h: 385, w: 126 };
  function dessinerTour(g, tour) {
    const { x, bas, h, w } = TOUR, r = w * .46, pied = bas - r * .52, sol = 'rgba(58,38,14,';
    g.save(); g.clip(contour()); g.lineCap = 'butt';
    for (let i = 7; i > 0; i--) {   // ombre portée, plus floue et plus claire en s'éloignant
      const d = 1 + i * .035, l = 250, o = new Path2D();
      const f = g.createLinearGradient(x, pied, x - l, pied - 62);
      f.addColorStop(0, sol + '.085)'); f.addColorStop(.55, sol + '.05)'); f.addColorStop(1, sol + '0)');
      o.moveTo(x + r * .35 * d, pied + r * .5 * d); o.lineTo(x - r * .2, pied - r * .52 * d); o.lineTo(x - l, pied - 62 - r * .55 * d); o.lineTo(x - l - 20, pied - 62 + r * .5 * d); o.closePath();
      g.fillStyle = f; g.fill(o);
    }
    for (let i = 6; i > 0; i--) { g.beginPath(); g.ellipse(x - 3, pied + 2, r + i * 3.2, r * .52 + i * 2.4, 0, 0, 7); g.fillStyle = sol + '.07)'; g.fill(); }
    g.restore();
    avecOmbre(g, 3, 12, 'rgba(58,38,14,.4)', () => g.drawImage(tour, x - w / 2, bas - h, w, h));
    const a = hasard();   // le gravier vient jusque sur le pied du mur
    for (let i = 0; i < 90; i++) { const t = (a() * .96 + .02) * Math.PI, k = 1.3 + a() * 2.4, e = 1.01 + a() * .07; rond(g, x + Math.cos(t) * (r + 2) * e, pied + Math.sin(t) * (r * .52 + 1) * e, k, ['#c9bda6', '#e6dcc8', '#a99a7e', '#d8ccb4'][Math.floor(a() * 4)]); }
  }
  // La plaque du cep, au-dessus de lui ; en dessous si elle cachait la Tour ou sortait du plan.
  function plaque(g, x, y, cep) {
    const w = 232, h = 92, cx = Math.min(Math.max(x, 906), 1990);
    const cacheTour = v => Math.abs(cx - TOUR.x) < (w + TOUR.w) / 2 + 12 && v + h / 2 > TOUR.bas - TOUR.h - 12 && v - h / 2 < TOUR.bas + 12;
    const haut = y - 150, sens = haut - h / 2 < 12 || cacheTour(haut) ? 1 : -1, py = y + sens * 150;
    rond(g, x, y, 30, '#fffaf0'); rond(g, x, y, 19, '#8d1030'); rond(g, x, y, 8, '#f3dcae');
    const p = new Path2D(); p.roundRect(cx - w / 2, py - h / 2, w, h, 16);
    const bord = py - sens * h / 2, pointe = new Path2D('M' + (x - 24) + ' ' + bord + 'L' + x + ' ' + (y + sens * 32) + 'L' + (x + 24) + ' ' + bord + 'Z');
    g.lineJoin = 'round'; g.strokeStyle = '#fffaf0'; g.lineWidth = 8; g.fillStyle = '#7a0c28';
    avecOmbre(g, 6, 14, 'rgba(58,5,18,.4)', () => { g.stroke(p); g.stroke(pointe); });
    g.stroke(pointe); g.fill(p); g.fill(pointe);
    const f = new Path2D(); f.roundRect(cx - w / 2 + 10, py - h / 2 + 10, w - 20, h - 20, 9);
    g.strokeStyle = '#d9b777'; g.lineWidth = 2.5; g.stroke(f);
    g.fillStyle = '#fff8ec'; g.font = '900 66px Lato900'; g.textAlign = 'center'; g.fillText(cep, cx, py + 23); g.textAlign = 'left';
  }
  function dessinerPlan(g, l, cep, tour) {
    g.save(); g.translate(PLAN.x, PLAN.y); g.scale(PLAN.k, PLAN.k); g.translate(-770, -78);
    terrain(g);
    const places = n => l.rangs[n].map(p => placeSurPlan(n, p, l.rangs[n].length));
    for (const n of Object.keys(l.rangs).map(Number)) {
      if (n === l.rang) continue;
      const [p, d] = [dehors(n), dedans(n)];
      trait(g, [p[0] - 4, p[1] + 5], [d[0] - 4, d[1] + 5], 'rgba(96,70,28,.16)', 8);
      trait(g, p, d, 'rgba(140,154,98,.6)', 7);
      for (const q of places(n)) { rond(g, q[0] - 2.5, q[1] + 3, 6.8, 'rgba(70,50,16,.28)'); rond(g, q[0], q[1], 6.6, '#6b7d41'); rond(g, q[0] + 1.8, q[1] - 1.9, 2.4, '#96a766'); }
    }
    const a = dehors(l.rang), b = dedans(l.rang);
    trait(g, a, b, '#fffaf0', 26); trait(g, a, b, '#8d1030', 13);
    for (const q of places(l.rang)) rond(g, q[0], q[1], 4, '#f3dcae');
    gravier(g); dessinerTour(g, tour);
    const ici = placeSurPlan(l.rang, l.pos, l.rangs[l.rang].length);
    plaque(g, ici[0], ici[1], cep);
    g.restore();
  }
  function dessinerPlace(g, o, plan, iw, ih) {
    g.fillStyle = '#fbf7f0'; g.fillRect(15, 478, 1092, 924);
    g.fillStyle = '#640319'; g.fillRect(0, 478, 15, 924); g.fillRect(1107, 478, 15, 924);
    g.strokeStyle = '#bd9755'; g.lineWidth = 2.5; g.strokeRect(PHOTO.x - 7, PHOTO.y - 7, PHOTO.w + 14, PHOTO.h + 14);
    const r = cadrage(iw, ih, o.focus, PHOTO.w / PHOTO.h, 0.43);
    g.drawImage(o.photo, r.x, r.y, r.w, r.h, PHOTO.x, PHOTO.y, PHOTO.w, PHOTO.h);
    g.textBaseline = 'alphabetic';
    dessinerPlan(g, o.place, o.cep, plan.tour);
    // Le numéro du cep expliqué, centré sous le plan : le rang à gauche, la place du cep à droite.
    const milieu = 776, ecart = 152, bordeaux = '#6e1028', ocre = '#94692b', rang = o.place.rang, pos = o.place.pos;
    const nomRang = o.place.nomRang ? '« ' + o.place.nomRang + ' »' : 'de la vigne';
    const deux = n => String(n).padStart(2, '0');
    const centre = (t, x, y, police, couleur) => { g.font = police; g.fillStyle = couleur; g.textAlign = 'center'; g.fillText(t, x, y); g.textAlign = 'left'; };
    const italique = (t, x, y, corps, large) => { let c = corps; do { g.font = c + 'px CaslonItalique'; } while (g.measureText(t).width > large && --c > 20); centre(t, x, y, g.font, ocre); };
    const ordinal = (n, mot, x, y, corps) => {
      const p = [[String(n), corps, 0], [n === 1 ? 'er' : 'e', corps * .6, corps * .32], [' ' + mot, corps, 0]], police = c => '900 ' + c + 'px Lato900';
      let l = 0; for (const [t, k] of p) { g.font = police(k); l += g.measureText(t).width; }
      let cx = x - l / 2; g.fillStyle = bordeaux; for (const [t, k, h] of p) { g.font = police(k); g.fillText(t, cx, y - h); cx += g.measureText(t).width; }
    };
    const cadre = (x, y, l, h, r) => { const p = new Path2D(); p.roundRect(x, y, l, h, r); g.fillStyle = '#7a0c28'; g.fill(p); const f = new Path2D(); f.roundRect(x + 8, y + 8, l - 16, h - 16, r - 5); g.strokeStyle = '#d9b777'; g.lineWidth = 2.5; g.stroke(f); };
    const titre = y => { const t = 'Votre cep dans la vigne'; italique(t, milieu, y, 44, 520); const d = g.measureText(t).width / 2 + 22; for (const s of [-1, 1]) trait(g, [milieu + s * d, y - 13], [milieu + s * 312, y - 13], '#c9a768', 3); };
    titre(992);
    for (const [x, n] of [[milieu - ecart, rang], [milieu + ecart, pos]]) { cadre(x - 85, 1026, 170, 118, 14); centre(deux(n), x, 1112, '900 84px Lato900', '#fff8ec'); }
    ordinal(rang, 'rang', milieu - ecart, 1190, 42); ordinal(pos, 'cep', milieu + ecart, 1190, 42);
    italique(nomRang, milieu - ecart, 1231, 38, 272); italique('du rang', milieu + ecart, 1231, 38, 272);
    trait(g, [milieu, 1040], [milieu, 1226], '#c9a768', 3);
    g.drawImage(plan.bas, 0, 1170);
  }
  async function mvDessinerCarte(o) {   // o = { cep, nom, photo (Image/Bitmap), focus:{x,y}, place (mvPlaceCep) : avec le plan }
    const { fond, deco } = await preparer();
    const plan = o.place ? await preparerPlan().catch(() => null) : null;   // plan indisponible : carte simple plutôt que pose bloquée
    const c = document.createElement('canvas'); c.width = 1122; c.height = 1402;
    const g = c.getContext('2d');
    g.drawImage(fond, 0, 0);
    const iw = o.photo.naturalWidth || o.photo.width, ih = o.photo.naturalHeight || o.photo.height;
    g.imageSmoothingQuality = 'high';
    if (plan) dessinerPlace(g, o, plan, iw, ih);
    else {
      const r = cadrage(iw, ih, o.focus);
      g.drawImage(o.photo, r.x, r.y, r.w, r.h, ZONE.x, ZONE.y, ZONE.w, ZONE.h);
      g.drawImage(deco, DECO.x, DECO.y);
    }
    // nom (2 lignes max, bordeaux)
    const nom = String(o.nom || '').toUpperCase();
    const { lignes, s } = lignesNom(g, nom, 555);
    g.fillStyle = 'rgb(110,16,40)'; g.textBaseline = 'alphabetic'; g.font = '900 ' + s + 'px Lato900';
    // centré à l'encre près dans la zone 58-613, au milieu de la hauteur libre sous « Parrainage de cep »
    const cap = g.measureText('H').actualBoundingBoxAscent, pas = Math.round(s * 1.02);
    let y = 352 + (cap - pas * (lignes.length - 1)) / 2;
    for (const l of lignes) { const m = g.measureText(l); g.fillText(l, 335.5 - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, y); y += pas; }
    // numéro du cep
    g.font = '900 150px Lato900'; g.fillStyle = 'rgb(255,248,236)';
    const m = g.measureText(o.cep);
    g.fillText(o.cep, 874.5 - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, 359 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    const jpeg = c.toDataURL('image/jpeg', 0.9);
    const v = document.createElement('canvas'); v.width = 440; v.height = 550;
    v.getContext('2d').drawImage(c, 0, 0, 440, 550);
    let vignette = v.toDataURL('image/webp', 0.8);
    if (!/^data:image\/webp/.test(vignette)) vignette = v.toDataURL('image/jpeg', 0.8);
    c.width = c.height = v.width = v.height = 0;
    return { jpeg, vignette };
  }
  global.mvDessinerCarte = mvDessinerCarte;
  global.mvCadrageCarte = cadrage;
  global.mvPlaceCep = mvPlaceCep;
})(window);
