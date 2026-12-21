// Ma Vigne — carte « Parrainage de cep » (même modèle que les cartes envoyées depuis le 13/12),
// dessinée dans l'appli : fond + nom + numéro + photo recadrée sur l'étiquette + grappe par-dessus.
(function (global) {
  const ZONE = { x: 15, y: 478, w: 1092, h: 872 };   // zone photo de la carte
  const DECO = { x: 15, y: 478 + 697 };               // grappe / vague posées sur la photo
  let pret = null;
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
  // Partie de la photo à montrer : zoom 1,6 environ, l'étiquette au tiers haut, sans sortir de la photo.
  function cadrage(iw, ih, focus) {
    const ratio = ZONE.w / ZONE.h;
    let w = iw * 0.62, h = w / ratio;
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
  async function mvDessinerCarte(o) {   // o = { cep, nom, photo (Image/Bitmap), focus:{x,y} }
    const { fond, deco } = await preparer();
    const c = document.createElement('canvas'); c.width = 1122; c.height = 1402;
    const g = c.getContext('2d');
    g.drawImage(fond, 0, 0);
    const iw = o.photo.naturalWidth || o.photo.width, ih = o.photo.naturalHeight || o.photo.height;
    const r = cadrage(iw, ih, o.focus);
    g.imageSmoothingQuality = 'high';
    g.drawImage(o.photo, r.x, r.y, r.w, r.h, ZONE.x, ZONE.y, ZONE.w, ZONE.h);
    g.drawImage(deco, DECO.x, DECO.y);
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
})(window);
