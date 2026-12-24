// =====================================================================
// Ma Vigne — scanner d'étiquettes dans l'écran « Rechercher ».
// Une photo d'une ou plusieurs étiquettes → pour chacune : cep, rang, emplacement.
// Consultation seulement : rien n'est écrit dans le registre, la photo n'est ni envoyée ni gardée.
// La lecture se fait dans le téléphone (lecture.js), en arrière-plan.
// =====================================================================
(function () {
  'use strict';
  const FICHIERS = ['ort.wasm.min.js', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm', 'reperer.onnx', 'lire.onnx', 'dico.json'];
  const TOTAL = 27.8e6, COTE_MAX = 2200;
  const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
  let lus = [];          // étiquettes déjà scannées : { vig, texte, choix:[{cep,nom}], cep }
  let info = '', enCours = false, pret = null, ouvrier = null, attente = null, repos = 0, essai = 0, cible = '', suivi = null, file = Promise.resolve();

  // ---------------------------------------------------------------- lecture en arrière-plan
  // Fichiers déjà gardés par sw.js : rien à relire, le scanner démarre tout de suite.
  async function dejaLa() {
    try {
      const l = await Promise.all(FICHIERS.map(f => caches.match(new URL('lecture/' + f, location.href).pathname))); return l.every(Boolean);
    } catch (e) { return false; }
  }
  // Premier usage : télécharge les fichiers de lecture (ensuite ils restent dans le téléphone).
  function preparer() {
    if (!pret) pret = (async () => {
      if (await dejaLa()) return;
      let recu = 0;
      for (const f of FICHIERS) {
        const r = await fetch('lecture/' + f); if (!r.ok) throw new Error('téléchargement');
        const lecteur = r.body.getReader();
        for (;;) { const { done, value } = await lecteur.read(); if (done) break; recu += value.length; const t = 'Préparation du scanner… ' + Math.min(99, Math.round(100 * recu / TOTAL)) + ' %'; if (enCours) dire(t); if (suivi) suivi(t); }
      }
    })().catch(e => { pret = null; throw e; });
    return pret;
  }
  function creer() {
    if (ouvrier) return;
    ouvrier = new Worker('lecture.js');
    ouvrier.onmessage = e => { const a = attente; attente = null; if (a) e.data.err ? a.non(new Error(e.data.err)) : a.oui(e.data.r); };
    ouvrier.onerror = () => { const a = attente; attente = null; ouvrier = null; if (a) a.non(new Error('lecture')); };
  }
  function chauffer() {   // charge la lecture pendant que la caméra s'ouvre
    if (ouvrier || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return;
    creer(); ouvrier.postMessage({ chauffe: true }); clearTimeout(repos); repos = setTimeout(fermer, 60000);
  }
  function fermer() {   // rend la mémoire au téléphone (l'appareil photo de l'écran Intervention en a besoin)
    clearTimeout(repos);
    if (ouvrier) { ouvrier.terminate(); ouvrier = null; }
    if (attente) { const a = attente; attente = null; a.non(new Error('arret')); }
  }
  function lire(toile, vite) {   // une image à la fois
    const p = file.then(() => lireUne(toile, vite)); file = p.catch(() => {}); return p;
  }
  async function lireUne(toile, vite) {
    clearTimeout(repos);
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return mvLecture.lirePhoto(toile);
    const image = await createImageBitmap(toile);
    creer();
    try {
      return await new Promise((oui, non) => { attente = { oui, non }; ouvrier.postMessage({ image, vite: !!vite }, [image]); });
    } catch (e) {
      if (e.message === 'arret' || vite) throw e;
      fermer(); return mvLecture.lirePhoto(toile);   // téléphone qui ne sait pas lire en arrière-plan
    } finally { clearTimeout(repos); repos = setTimeout(fermer, 60000); }
  }
  async function ouvrirPhoto(fichier) {
    const url = URL.createObjectURL(fichier), i = new Image();
    try {
      i.src = url; await i.decode();
      const k = Math.min(1, COTE_MAX / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, c.width, c.height);
      return c;
    } finally { URL.revokeObjectURL(url); i.src = ''; }
  }

  // ---------------------------------------------------------------- noms du registre
  const FINI = ['Posé', 'Remplacé', 'Retiré', 'Annulé'];
  function fiches(D) {
    return (D || CARTO.D).fiches.map(f => {
      const x = f.inv, noms = new Set(), libre = f.v.libre;
      const ajouter = n => { n = String(n || '').split('(+')[0].trim(); if (n) noms.add(n); };
      if (!libre) [x.source, x.constate, x.nomDemande].forEach(ajouter);
      let attendu = false;
      for (const d of f.travaux) if (['Création', 'Renouvellement'].includes(d.action) && !FINI.includes(d.terrain) && d.fabrication !== 'Annulé') { ajouter(d.nom); attendu = true; }
      if (!noms.size && !libre) f.travaux.filter(d => ['Posé', 'Remplacé'].includes(d.terrain)).forEach(d => ajouter(d.nom));
      return { cep: f.cep, noms: [...noms], attendu };
    }).filter(f => f.noms.length);
  }
  const fiche = cep => CARTO.D.fiches.find(f => f.cep === cep);

  // ---------------------------------------------------------------- scan
  async function scanner(photos) {
    if (enCours || !photos.length) return;
    const moi = ++essai; enCours = true;
    let vides = 0, trouvees = 0;
    try {
      dire('Préparation du scanner…');
      await preparer();
      for (let i = 0; i < photos.length; i++) {
        if (moi !== essai) return;
        dire(photos.length > 1 ? 'Lecture de la photo ' + (i + 1) + ' sur ' + photos.length + '…' : 'Lecture des étiquettes…');
        const c = await ouvrirPhoto(photos[i]);
        const l = await lire(c), registre = fiches();
        if (moi !== essai) return;
        if (!l.length) vides++;
        for (const o of l) {
          const r = mvLecture.rattacher(o, registre);
          trouvees++;
          ranger(lue(c, o, r));
        }
        c.width = c.height = 0;
      }
      info = !trouvees ? 'Je n’ai pas réussi à lire d’étiquette. Reprends la photo de plus près, bien en face.'
        : vides ? vides + (vides > 1 ? ' photos n’ont pas pu être lues.' : ' photo n’a pas pu être lue.') : '';
    } catch (e) {
      if (moi !== essai) return;
      console.warn('scanner', e);
      info = !navigator.onLine || e.message === 'téléchargement' || e.name === 'TypeError' ? 'Le scanner a besoin d’internet la première fois. Réessaie avec du réseau, ou tape le nom.' : 'La photo n’a pas pu être lue. Réessaie, ou tape le nom.';
    } finally { if (moi === essai) { enCours = false; dessiner(); } }
  }
  const proches = r => r.choix.filter(x => x.score >= r.choix[0].score - 0.15 || x.part >= r.choix[0].part - 0.02);
  const lue = (toile, o, r) => ({ vig: mvLecture.vignette(toile, o.cadre), texte: o.lignes.join(' '), choix: proches(r).map(x => ({ cep: x.cep, nom: x.nom })), exact: !!r.choix[0] && r.choix[0].part >= 0.85, cep: r.sur ? r.choix[0].cep : '' });
  // Pour le tour du parc (tour.js) : une photo → les étiquettes lues, sans rien afficher dans Rechercher.
  async function lireFichier(fichier) {
    await preparer();
    const toile = await ouvrirPhoto(fichier), l = await lire(toile), registre = fiches();
    return { toile, lues: l.map(o => { const r = mvLecture.rattacher(o, registre); return Object.assign(lue(toile, o, r), { proches: proches(r), voisin: !!o.voisin }); }) };
  }
  function ranger(o) {   // la même étiquette scannée deux fois ne compte qu'une fois
    lus = lus.filter(x => o.cep ? x.cep !== o.cep : x.cep || x.texte !== o.texte);
    lus.push(o);
  }
  function arreter() { if (window.mvDirect) mvDirect.fermer(); essai++; enCours = false; info = ''; fermer(); }

  // ---------------------------------------------------------------- affichage
  function dire(t) { info = t; const m = document.getElementById('mvScanInfo'); if (m) { m.textContent = t; m.hidden = !t; m.classList.toggle('actif', enCours); } const b = document.getElementById('mvScan'); if (b) b.classList.toggle('occupe', enCours); }
  const ETAT = { occupe: 'Parrainé', libre: 'Libre', poser: 'À poser', retirer: 'À retirer', malade: 'Non disponible' };
  const place = f => 'Rang ' + f.inv.rang + (f.inv.nomRang ? ' · ' + f.inv.nomRang : '') + ' · position ' + (f.inv.position || '?');

  function carte(o) {
    const f = o.cep && fiche(o.cep), d = el('div', null, 'mvScanCarte' + (f ? '' : ' doute'));
    const i = el('img'); i.src = o.vig; i.alt = 'Étiquette lue : ' + o.texte; d.append(i);
    if (f) {
      const b = el('button', null, 'mvScanLieu'); b.type = 'button'; b.onclick = () => cartoFiche(f);
      b.append(el('b', f.cep, 'mvScanCep'));
      const t = el('span'); t.append(el('strong', (o.choix.find(x => x.cep === o.cep) || {}).nom || f.v.titre), el('span', place(f)), el('small', ETAT[f.k] || '', 'k_' + f.k)); b.append(t); d.append(b);
      const v = el('button', 'Voir sur la carte', 'mvScanVoir'); v.type = 'button'; v.onclick = () => surCarte(f); d.append(v);
      return d;
    }
    const choix = o.choix.filter(x => fiche(x.cep));
    if (choix.length) {
      d.append(el('p', !o.exact ? 'Je lis « ' + o.texte + ' ». Je ne trouve pas exactement ce nom dans le registre. Le plus proche :' : choix.length > 1 ? 'Je lis « ' + o.texte + ' ». Lequel est-ce ?' : 'Je lis « ' + o.texte + ' ». Est-ce bien cette étiquette ?'));
      for (const x of choix) {
        const g = fiche(x.cep), b = el('button', null, 'mvScanChoix'); b.type = 'button';
        b.append(el('b', x.cep)); const t = el('span'); t.append(el('strong', x.nom), el('span', place(g) + ' · ' + (ETAT[g.k] || ''))); b.append(t);
        b.onclick = () => { ranger(Object.assign(o, { cep: x.cep })); dessiner(); }; d.append(b);
      }
    } else d.append(el('p', 'Je lis « ' + o.texte + ' », mais je ne trouve pas ce nom dans le registre.'));
    const m = el('button', 'Chercher à la main', 'mvScanVoir'); m.type = 'button';
    m.onclick = () => { const q = document.querySelector('#carto .cartoRech input[type=search]'); q.value = choix.length ? '' : o.texte; q.dispatchEvent(new Event('input')); q.focus(); q.scrollIntoView({ block: 'center' }); }; d.append(m);
    return d;
  }
  // Ouvre Cartographie sur le rang, avec le cep repéré. Les étiquettes scannées restent dans Rechercher.
  function surCarte(f) {
    const cep = f.cep; ouvrir('Carto');
    const g = fiche(cep); if (!g) return;
    cible = cep; reperer(); cartoOuvrirRang(Number(g.inv.rang), true, true);
  }
  function reperer() {   // refait à chaque mise à jour de la carte, tant qu'on n'a pas quitté l'écran
    const f = cible && fiche(cible), svg = document.querySelector('#carto .cartoWrap'); if (!f || !svg) return;
    CARTO.cep = f.cep; CARTO.D.fiches.forEach(x => x.el && x.el.classList.toggle('sel', x === f));
    document.querySelectorAll('.mvScanAnneau').forEach(x => x.remove());
    if (f.el && f.xy) {
      const o = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); o.setAttribute('class', 'mvScanAnneau');
      o.setAttribute('cx', f.xy[0]); o.setAttribute('cy', f.xy[1]); o.setAttribute('r', 26); f.el.parentNode.append(o);
    }
    const b = el('button', null, 'mvScanCible'); b.type = 'button'; b.onclick = () => cartoFiche(f);
    b.append(el('b', f.cep), el('span', f.v.titre + ' · ' + place(f)));
    document.querySelectorAll('.mvScanCible').forEach(x => x.remove()); svg.before(b);
  }
  function dessiner() {
    const out = document.getElementById('mvScanRes'); if (!out) return;
    dire(info); out.replaceChildren();
    if (!lus.length) return;
    const l = lus.slice().sort((a, b) => (a.cep ? 1 : 0) - (b.cep ? 1 : 0) || a.cep.localeCompare(b.cep));
    const t = el('div', null, 'mvScanTete'), v = el('button', 'Effacer', 'mvScanEffacer'); v.type = 'button';
    v.onclick = () => { lus = []; if (!enCours) info = ''; dessiner(); };
    t.append(el('span', l.length + (l.length > 1 ? ' étiquettes, dans l’ordre des ceps' : ' étiquette')), v); out.append(t);
    l.forEach(o => out.append(carte(o)));
  }
  function bloc() {
    const inp = document.querySelector('#carto .cartoRech input'); if (!inp) return;
    const b = el('div'); b.id = 'mvScan';
    const entree = (id, camera) => { const x = el('input'); x.type = 'file'; x.accept = 'image/*'; x.id = id; x.hidden = true; if (camera) x.setAttribute('capture', 'environment'); else x.multiple = true;
      x.onchange = () => { const l = [...x.files]; x.value = ''; scanner(l); }; return x; };
    const photo = entree('mvScanPhoto', true), galerie = entree('mvScanGalerie', false);
    const lancer = x => { if (enCours) return; preparer().catch(() => {}); x.click(); };
    const p = el('button', null, 'mvScanBtn'); p.type = 'button';
    // caméra en direct si le téléphone le permet, sinon l'appareil photo comme avant
    p.onclick = () => { if (enCours) return; if (window.mvDirect && mvDirect.possible()) mvDirect.ouvrir(() => lancer(photo)); else lancer(photo); };
    p.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M7 9.5h10M7 14.5h6"/></svg><span>Scanner des étiquettes</span>';
    const g = el('button', 'Choisir des photos déjà prises', 'mvScanGal'); g.type = 'button'; g.onclick = () => lancer(galerie);
    const m = el('p'); m.id = 'mvScanInfo'; m.setAttribute('role', 'status'); const r = el('div'); r.id = 'mvScanRes';
    b.append(p, g, photo, galerie, m, r); inp.after(b); dessiner();
  }

  function installer() {
    const carto = window.ouvrirCarto, ouvrirAvant = window.ouvrir, accueilAvant = window.accueil;
    window.ouvrirCarto = function () { const r = carto.apply(this, arguments); try { bloc(); reperer(); } catch (e) { console.warn('scanner', e); } return r; };
    window.ouvrir = function () { cible = ''; arreter(); return ouvrirAvant.apply(this, arguments); };
    window.accueil = function () { arreter(); return accueilAvant.apply(this, arguments); };
  }
  // Pour la caméra en direct (direct.js) : une image → ce qui est lu, ou null
  async function lireImage(toile) {
    const [o] = await lire(toile, true); if (!o) return null;
    const r = mvLecture.rattacher(o, fiches()), a = r.choix[0], f = a && fiche(a.cep), texte = o.lignes.join(' ');
    return { sur: r.sur && !!f, fort: r.sur && !!f && a.accord > 0 && a.texte > 0.9 && o.c > 0.9, texte, choix: r.choix.length, proches: proches(r), vignette: () => mvLecture.vignette(toile, o.cadre), cep: a ? a.cep : '', nom: a ? a.nom : '', place: f ? place(f) : '',
      garder: () => ranger({ vig: mvLecture.vignette(toile, o.cadre), texte, choix: [{ cep: a.cep, nom: a.nom }], cep: a.cep }) };
  }
  window.mvScanner = { installer, scanner, dessiner, lireImage, lireFichier, place, ETAT, chauffer, dejaLa, fiches, lire, ouvrirPhoto, liberer: fermer, preparer: f => { suivi = f; return preparer(); } };
})();
