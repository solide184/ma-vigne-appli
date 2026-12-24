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
      return { bas: await charger('carte/bas-plan.webp') };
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
  const PHOTO = { x: 55, y: 505, w: 460, h: 680 }, PLAN = { x: 532, y: 500, k: 0.4206 };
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
  // Contour souple d'une parcelle, calculé depuis les bouts de ses rangs.
  function lisse(p) {
    let d = '';
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], e = p[i + 2] || c;
      d += 'C' + [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6, c[0], c[1]].join(' ');
    }
    return p[0].join(' ') + d;
  }
  function parcelle(g, r1, r2) {
    const marge = (p, q) => { const l = Math.hypot(p[0] - q[0], p[1] - q[1]); return [p[0] + (p[0] - q[0]) / l * 12, p[1] + (p[1] - q[1]) / l * 12]; };
    const A = [], B = [];
    for (let r = r1; r <= r2; r++) { const a = cartoDebut(r), b = cartoFin(r); A.push(marge(a, b)); B.unshift(marge(b, a)); }
    const c = new Path2D('M' + lisse(A) + 'L' + lisse(B) + 'Z');
    g.lineJoin = 'round';
    avecOmbre(g, 9, 22, 'rgba(90,58,16,.28)', () => { g.strokeStyle = '#e2d3aa'; g.lineWidth = 34; g.stroke(c); });
    g.strokeStyle = '#efe4c6'; g.lineWidth = 22; g.stroke(c);
    g.fillStyle = '#ede2c2'; g.fill(c);
  }
  // La Tour : la gravure du bandeau de la carte, en médaillon.
  const TOUR = { x: 1184, y: 560, r: 110 };
  function dessinerTour(g, fond) {
    avecOmbre(g, 6, 14, 'rgba(58,5,18,.4)', () => rond(g, TOUR.x, TOUR.y, TOUR.r, '#c9a768'));
    rond(g, TOUR.x, TOUR.y, 104, '#fffaf0');
    g.save(); g.beginPath(); g.arc(TOUR.x, TOUR.y, 100, 0, 7); g.clip();
    g.drawImage(fond, 903, 0, 200, 200, TOUR.x - 102, TOUR.y - 98, 204, 204);
    g.restore();
    g.beginPath(); g.arc(TOUR.x, TOUR.y, 100, 0, 7); g.strokeStyle = '#6e1028'; g.lineWidth = 4; g.stroke();
  }
  // La plaque du cep, au-dessus de lui ; en dessous si elle cachait la Tour ou sortait du plan.
  function plaque(g, x, y, cep) {
    const w = 232, h = 92, cx = Math.min(Math.max(x, 906), 1990);
    const dx = Math.max(cx - w / 2 - TOUR.x, 0, TOUR.x - cx - w / 2), haut = y - 150, dy = Math.max(haut - h / 2 - TOUR.y, 0, TOUR.y - haut - h / 2);
    const sens = haut - h / 2 < 12 || Math.hypot(dx, dy) < TOUR.r + 12 ? 1 : -1, py = y + sens * 150;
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
  function dessinerPlan(g, l, cep, fond) {
    g.save(); g.translate(PLAN.x, PLAN.y); g.scale(PLAN.k, PLAN.k); g.translate(-770, -60);
    parcelle(g, 1, 10); parcelle(g, 11, 44);
    const places = n => l.rangs[n].map(p => cartoPosition(n, p, l.rangs[n].length));
    for (const n of Object.keys(l.rangs).map(Number)) {
      if (n === l.rang) continue;
      trait(g, cartoDebut(n), cartoFin(n), 'rgba(140,154,98,.55)', 7);
      for (const q of places(n)) rond(g, q[0], q[1], 6.6, '#6f8046');
    }
    const a = cartoDebut(l.rang), b = cartoFin(l.rang);
    trait(g, a, b, '#fffaf0', 26); trait(g, a, b, '#8d1030', 13);
    for (const q of places(l.rang)) rond(g, q[0], q[1], 4, '#f3dcae');
    dessinerTour(g, fond);
    const ici = cartoPosition(l.rang, l.pos, l.rangs[l.rang].length);
    plaque(g, ici[0], ici[1], cep);
    g.restore();
  }
  function dessinerPlace(g, o, bas, fond, iw, ih) {
    g.fillStyle = '#fbf7f0'; g.fillRect(15, 478, 1092, 924);
    g.fillStyle = '#640319'; g.fillRect(0, 478, 15, 924); g.fillRect(1107, 478, 15, 924);
    g.strokeStyle = '#bd9755'; g.lineWidth = 2.5; g.strokeRect(PHOTO.x - 7, PHOTO.y - 7, PHOTO.w + 14, PHOTO.h + 14);
    const r = cadrage(iw, ih, o.focus, PHOTO.w / PHOTO.h, 0.48);
    g.drawImage(o.photo, r.x, r.y, r.w, r.h, PHOTO.x, PHOTO.y, PHOTO.w, PHOTO.h);
    g.textBaseline = 'alphabetic';
    dessinerPlan(g, o.place, o.cep, fond);
    g.fillStyle = '#6e1028'; g.font = '900 64px Lato900'; g.fillText('Rang ' + o.place.rang, 566, 996);
    let y = 1050;
    if (o.place.nomRang) { g.fillStyle = '#94692b'; g.font = '46px CaslonItalique'; g.fillText('« ' + o.place.nomRang + ' »', 566, y); y += 60; }
    g.fillStyle = '#4d2028'; g.font = '32px CaslonItalique';
    g.fillText('Votre cep est le ' + (o.place.pos === 1 ? 'premier' : o.place.pos + 'e') + ' du rang.', 566, y);
    g.drawImage(bas, 0, 1170);
  }
  async function mvDessinerCarte(o) {   // o = { cep, nom, photo (Image/Bitmap), focus:{x,y}, place (mvPlaceCep) : avec le plan }
    const { fond, deco } = await preparer();
    const plan = o.place ? await preparerPlan().catch(() => null) : null;   // plan indisponible : carte simple plutôt que pose bloquée
    const c = document.createElement('canvas'); c.width = 1122; c.height = 1402;
    const g = c.getContext('2d');
    g.drawImage(fond, 0, 0);
    const iw = o.photo.naturalWidth || o.photo.width, ih = o.photo.naturalHeight || o.photo.height;
    g.imageSmoothingQuality = 'high';
    if (plan) dessinerPlace(g, o, plan.bas, fond, iw, ih);
    else {
      const r = cadrage(iw, ih, o.focus);
      g.drawImage(o.photo, r.x, r.y, r.w, r.h, ZONE.x, ZONE.y, ZONE.w, ZONE.h);
      g.drawImage(deco, DECO.x, DECO.y);
    }
    // nom (2 lignes max, bordeaux)
    const nom = String(o.nom || '').toUpperCase();
    const { lignes, s } = lignesNom(g, nom, 560);
    g.fillStyle = 'rgb(110,16,40)'; g.textBaseline = 'top'; g.font = '900 ' + s + 'px Lato900';
    let y = lignes.length === 2 ? 262 : 305;
    for (const l of lignes) { g.fillText(l, 58, y + s * 0.08); y += Math.round(s * 1.02); }
    // numéro du cep
    g.font = '900 150px Lato900'; g.fillStyle = 'rgb(255,248,236)';
    const w = g.measureText(o.cep).width;
    g.fillText(o.cep, 870 - w / 2, 292 + 18);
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
