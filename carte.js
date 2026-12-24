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
  const PHOTO = { x: 55, y: 505, w: 460, h: 680 }, PLAN = { x: 536, y: 512, k: 0.4208 };
  // Où est le cep : null si le registre ou la géométrie du plan (index.html) ne le connaît pas.
  function mvPlaceCep(cep, inventaire) {
    const inv = (inventaire || []).find(x => String(x.cep) === String(cep));
    const rang = inv && Number(inv.rang), pos = inv && Number(inv.position);
    if (!pos || !(rang >= 1 && rang <= 44)) return null;
    const rangs = {};
    for (const x of inventaire) { const n = Number(x.rang), p = Number(x.position); if (n >= 1 && n <= 44 && p) (rangs[n] = rangs[n] || []).push(p); }
    return { rang, pos, nomRang: inv.nomRang || '', rangs };
  }
  function polygone(g, pts) { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); }
  function rond(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, 7); }
  // Repère : une grappe de raisin posée sur le cep. Près de la Tour, elle pend sous le cep pour ne rien cacher.
  const GRAINS = [[0, -34], [-21, -68], [21, -68], [-42, -103], [0, -103], [42, -103], [-21, -137], [21, -137]];
  const FEUILLE = new Path2D('M4 -160C-20 -196 -62 -190 -74 -168C-58 -166 -60 -150 -44 -146C-28 -142 -8 -146 4 -160Z');
  const TIGE = new Path2D('M0 -150Q2 -180 20 -192');
  function repere(g, x, y) {
    rond(g, x, y, 14); g.fillStyle = '#6e1028'; g.fill(); g.strokeStyle = '#fffaf0'; g.lineWidth = 5; g.stroke();
    const cacheTour = x + 74 > TOUR.x - 60 && x - 74 < TOUR.x + 60 && y > TOUR.y - 260 && y - 200 < TOUR.y + 10;
    g.save(); g.translate(cacheTour ? x - 14 : x, cacheTour ? y + 206 : y); g.lineJoin = g.lineCap = 'round';
    g.strokeStyle = g.fillStyle = '#fffaf0'; g.lineWidth = 16;
    for (const [a, b] of GRAINS) { rond(g, a, b, 22); g.fill(); g.stroke(); }
    g.stroke(FEUILLE); g.lineWidth = 22; g.stroke(TIGE);
    g.strokeStyle = '#7a5426'; g.lineWidth = 8; g.stroke(TIGE); g.fillStyle = '#5f7d4a'; g.fill(FEUILLE);
    for (const [a, b] of GRAINS) {
      rond(g, a, b, 22); g.fillStyle = '#8d1030'; g.fill(); g.strokeStyle = '#5f0219'; g.lineWidth = 3; g.stroke();
      rond(g, a - 7, b - 8, 5); g.fillStyle = '#f0b9c4'; g.fill();
    }
    g.restore();
  }
  const TOUR = { x: 1184, y: 672 };
  function dessinerTour(g) {
    g.save(); g.translate(TOUR.x, TOUR.y); g.lineJoin = 'round'; g.strokeStyle = '#6e1028'; g.lineWidth = 5;
    g.beginPath(); g.ellipse(0, 2, 96, 15, 0, 0, 7); g.fillStyle = '#b9bd86'; g.fill();
    g.fillStyle = '#fffaf0';
    for (const d of ['M-46 0L-42 -150H42L46 0Z', 'M-56 -150H56V-172H-56Z', 'M-56 -172V-200H-36V-184H-20V-200H20V-184H36V-200H56V-172Z']) { const p = new Path2D(d); g.fill(p); g.stroke(p); }
    g.fillStyle = '#6e1028';
    g.fill(new Path2D('M-14 0V-32A14 14 0 0 1 14 -32V0Z M-6 -78V-98A6 6 0 0 1 6 -98V-78Z M-6 -120V-134A6 6 0 0 1 6 -134V-120Z'));
    g.strokeStyle = '#c9a768'; g.lineWidth = 4; g.stroke(new Path2D('M-34 -52H-16M18 -62H34M-30 -108H-16M16 -112H32M-34 -20H-22M24 -26H36'));
    g.font = '900 40px Lato900'; g.textAlign = 'center'; g.fillText('La Tour', 0, -220);
    g.restore();
  }
  function dessinerPlan(g, l) {
    g.save(); g.translate(PLAN.x, PLAN.y); g.scale(PLAN.k, PLAN.k); g.translate(-785, -62);
    const parcelle = pts => { polygone(g, pts); g.fillStyle = '#f1e8d3'; g.fill(); g.strokeStyle = '#c9a768'; g.lineWidth = 3; g.stroke(); };
    parcelle([[812, 458], [1040, 458], [1040, 548], [1086, 700], [1072, 822], [930, 826], [862, 748], [820, 600]]);
    const bord = []; for (let r = 12; r <= 44; r++) { const p = cartoFin(r); bord.push(p[0] > 1600 ? [p[0] + 22, p[1] + 6] : [p[0] + 6, p[1] + 22]); }
    parcelle([[1172, 712], [1096, 872], [1116, 898], ...bord, [2080, 205], [1640, 190], [1322, 446], [1337, 472], [1331, 590], [1290, 661]]);
    let ici = null;
    for (const n of Object.keys(l.rangs).map(Number)) {
      const moi = n === l.rang, a = cartoDebut(n), b = cartoFin(n);
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.strokeStyle = moi ? '#6e1028' : '#d8c496'; g.lineWidth = moi ? 7 : 2; g.stroke();
      g.fillStyle = moi ? '#6e1028' : '#b98f4b';
      for (const p of l.rangs[n]) { const q = cartoPosition(n, p, l.rangs[n].length); if (moi && p === l.pos) ici = q; rond(g, q[0], q[1], moi ? 8.5 : 6.5); g.fill(); }
    }
    dessinerTour(g);
    const e = cartoFin(l.rang), bas = l.rang > 10 && l.rang <= 21;
    g.font = '900 38px Lato900'; g.textAlign = bas ? 'center' : 'left'; g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = '#fbf7f0'; g.fillStyle = '#6e1028';
    g.strokeText(l.rang, e[0] + (bas ? 0 : 16), e[1] + (bas ? 48 : 14)); g.fillText(l.rang, e[0] + (bas ? 0 : 16), e[1] + (bas ? 48 : 14));
    g.textAlign = 'left';
    repere(g, ici[0], ici[1]);
    g.restore();
  }
  function dessinerPlace(g, o, bas, iw, ih) {
    g.fillStyle = '#fbf7f0'; g.fillRect(15, 478, 1092, 924);
    g.fillStyle = '#640319'; g.fillRect(0, 478, 15, 924); g.fillRect(1107, 478, 15, 924);
    g.strokeStyle = '#bd9755'; g.lineWidth = 2.5; g.strokeRect(PHOTO.x - 7, PHOTO.y - 7, PHOTO.w + 14, PHOTO.h + 14);
    const r = cadrage(iw, ih, o.focus, PHOTO.w / PHOTO.h, 0.48);
    g.drawImage(o.photo, r.x, r.y, r.w, r.h, PHOTO.x, PHOTO.y, PHOTO.w, PHOTO.h);
    g.textBaseline = 'alphabetic';
    dessinerPlan(g, o.place);
    g.fillStyle = '#6e1028'; g.font = '900 64px Lato900'; g.fillText('Rang ' + o.place.rang, 566, 978);
    let y = 1032;
    if (o.place.nomRang) { g.fillStyle = '#94692b'; g.font = '46px CaslonItalique'; g.fillText('« ' + o.place.nomRang + ' »', 566, y); y += 60; }
    g.fillStyle = '#4d2028'; g.font = '32px CaslonItalique';
    g.fillText('Votre cep est le ' + (o.place.pos === 1 ? 'premier' : o.place.pos + 'e') + ' du rang,', 566, y); g.fillText('à l’endroit marqué sur le plan.', 566, y + 42);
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
    if (plan) dessinerPlace(g, o, plan.bas, iw, ih);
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
