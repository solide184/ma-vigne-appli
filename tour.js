// =====================================================================
// Ma Vigne — tour du parc. ÉCRAN RETIRÉ, code gardé de côté (voir installer, en bas).
// On longe un rang, caméra ouverte : chaque étiquette lue est cochée et photographiée.
// À la fin, l'appli montre les étiquettes attendues qui n'ont pas été vues.
// Tout est gardé dans le téléphone (IndexedDB), donc ça marche sans réseau. Les photos partent
// au serveur quand la caméra est fermée ; elles ne remplacent jamais la photo d'un cep.
// =====================================================================
(function () {
  'use strict';
  const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
  const bouton = (txt, cls, faire) => { const b = el('button', txt, cls); b.type = 'button'; b.onclick = faire; return b; };
  const pluriel = (n, mot) => n + ' ' + mot + (n > 1 ? 's' : '');
  const vus = new Map();   // cep → { cep, nom, quand, vig, photo (oui/non), token, envoye }
  let page = null, rang = 0, scan = false, envoi = false, attente = 0, message = '', pret = null, sansServeur = false, veille = null;

  // ---------------------------------------------------------------- mémoire du téléphone
  // vus : les étiquettes cochées du tour en cours ; envois : ce qui doit encore partir au serveur
  let base = null;
  function ouvrirBase() {
    if (!base) base = new Promise((oui, non) => {
      const r = indexedDB.open('minimes-tour-v1', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('vus', { keyPath: 'cep' }); r.result.createObjectStore('envois', { keyPath: 'token' }); };
      r.onsuccess = () => oui(r.result); r.onerror = () => non(r.error);
    }).catch(e => { base = null; throw e; });
    return base;
  }
  async function transaction(ecrire, faire) {
    const db = await ouvrirBase();
    return new Promise((oui, non) => {
      const t = db.transaction(['vus', 'envois'], ecrire ? 'readwrite' : 'readonly'), r = faire(t.objectStore('vus'), t.objectStore('envois'));
      t.oncomplete = () => oui(r && r.result); t.onerror = t.onabort = () => non(t.error || new Error('mémoire du téléphone'));
    });
  }
  const charger = () => pret || (pret = (async () => {
    (await transaction(false, v => v.getAll())).forEach(x => vus.set(x.cep, x));
    attente = await transaction(false, (v, e) => e.count());
  })().catch(e => { pret = null; throw e; }));

  // ---------------------------------------------------------------- ce qu'on s'attend à voir
  const fiches = () => (typeof CARTO !== 'undefined' && CARTO.D ? CARTO.D.fiches : []);
  const fiche = cep => fiches().find(f => f.cep === cep);
  // Une étiquette est sur place : cep parrainé, à retirer, ou en attente d'un renouvellement (l'ancienne y est encore)
  const attendue = f => f.k === 'occupe' || f.k === 'retirer' ||
    f.k === 'poser' && (f.travaux || []).some(t => t.action === 'Renouvellement' && !['Remplacé', 'Annulé'].includes(t.terrain));
  const sansPhoto = f => !(typeof cartoPhotoCep === 'function' && cartoPhotoCep(f));
  function bilan(ceps) {
    const l = ceps.filter(attendue), manquent = l.filter(f => !vus.has(f.cep));
    return { total: l.length, vues: l.length - manquent.length, manquent, commence: ceps.some(f => vus.has(f.cep)), toutes: ceps.filter(f => vus.has(f.cep)) };
  }
  const rangs = () => (CARTO.D ? CARTO.D.rangs : []);
  const debut = () => [...vus.values()].reduce((m, x) => Math.min(m, x.quand), Infinity);
  const jour = t => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

  // ---------------------------------------------------------------- cocher / enlever
  function enJpeg(source) {
    const L = source.width, H = source.height, k = Math.min(1, 1600 / Math.max(L, H)), c = document.createElement('canvas');
    c.width = Math.round(L * k); c.height = Math.round(H * k); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(source, 0, 0, c.width, c.height);
    return new Promise((oui, non) => c.toBlob(b => { c.width = c.height = 0; b ? oui(b) : non(new Error('photo')); }, 'image/jpeg', 0.82));
  }
  // Renvoie false si l'étiquette était déjà vue (la première photo reste).
  async function cocher(cep, nom, image, vig) {
    const deja = vus.get(cep), f = fiche(cep);
    if (f) rang = Number(f.inv.rang);
    if (deja && (deja.photo || !image)) return false;
    const blob = image ? await enJpeg(image) : null;
    if (deja) await enlever(cep);   // cochée à la main tout à l'heure : cette fois on a la photo
    const quand = Date.now(), token = 'tour-' + cep + '-' + quand.toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    const x = { cep, nom, quand, vig: vig || '', photo: !!blob, token, envoye: false };
    const p = { token, tour: 'Tour du ' + new Date(Math.min(debut(), quand)).toLocaleDateString('fr-FR'), cep, nom, quand: new Date(quand).toISOString(), blob, sansPhoto: !!f && sansPhoto(f) };
    await transaction(true, (v, e) => { v.put(x); e.put(p); });
    vus.set(cep, x); attente++;
    return true;
  }
  async function enlever(cep) {
    const x = vus.get(cep); if (!x) return;
    await transaction(true, (v, e) => { v.delete(cep); if (x.envoye) e.put({ token: x.token, annuler: true }); else e.delete(x.token); });
    vus.delete(cep); attente += x.envoye ? 1 : -1;
  }
  async function nouveauTour() {   // ce qui n'est pas encore parti reste dans la file d'envoi
    await transaction(true, v => { v.clear(); }); vus.clear(); rang = 0;
  }

  // ---------------------------------------------------------------- envoi au serveur, une photo à la fois, caméra fermée
  const enTexte = b => new Promise((oui, non) => { const r = new FileReader(); r.onload = () => oui(r.result); r.onerror = () => non(r.error); r.readAsDataURL(b); });
  async function envoyer() {
    if (envoi || scan || sansServeur || !attente || !navigator.onLine) return;
    envoi = true; message = ''; dessinerEnvoi();
    try {
      while (!scan) {
        const c = await transaction(false, (v, e) => e.openCursor()), p = c && c.value; if (!p) break;
        if (p.annuler) { await mvApi('annulerTour', [p.token]); await transaction(true, (v, e) => { e.delete(p.token); }); }
        else {
          const { blob, ...infos } = p; infos.photo = blob ? await enTexte(blob) : null;
          const r = await mvApi('enregistrerTour', [infos]), x = vus.get(p.cep), garde = x && x.token === p.token;
          // enlevée pendant l'envoi : on l'annule aussi au serveur
          const encore = await transaction(false, (v, e) => e.getKey(p.token));
          if (garde) { x.envoye = true; await transaction(true, (v, e) => { v.put(x); e.delete(p.token); }); }
          else await transaction(true, (v, e) => { if (encore) e.delete(p.token); else e.put({ token: p.token, annuler: true }); });
          const f = fiche(p.cep); if (garde && r.photoDuCep && f) f.inv.photo = r.url;
        }
        attente = await transaction(false, (v, e) => e.count()); dessinerEnvoi();
      }
    } catch (e) {
      console.warn('tour', e);
      if (/Fonction inconnue/.test(e.message)) sansServeur = true;   // serveur pas encore à jour : tout reste dans le téléphone
      message = e.message;
    } finally { envoi = false; dessinerEnvoi(); }
  }

  // ---------------------------------------------------------------- caméra
  function resultat(cep, nom, nouveau) {
    const f = fiche(cep), s = el('span');
    s.append(el('strong', nom || (f && f.v.titre) || ''), el('small', nouveau ? '✓ Vue, photo gardée' : '✓ Déjà vue'));
    if (f && !attendue(f)) s.append(el('small', 'Au registre : ' + (mvScanner.ETAT[f.k] || '?')));
    return [el('b', cep), s];
  }
  // Même nom à deux endroits (les deux HUGO) : le rang en cours les départage.
  function preciser(l) {
    if (l.sur || l.voisin || !rang) return l;
    const x = l.proches.filter(p => p.accord >= 0 && p.part >= 0.85 && Math.floor(p.cep / 100) === rang);
    return x.length === 1 ? Object.assign(l, { sur: true, fort: false, cep: x[0].cep, nom: x[0].nom }) : l;
  }
  const camera = {
    async lireImage(toile) { const l = await mvScanner.lireImage(toile); return l && preciser(l); },
    entete() {
      const R = rangs().find(r => r.r === rang); if (!R) return 'Tour du parc';
      const b = bilan(R.ceps); return 'Rang ' + rang + ' · ' + pluriel(b.vues, 'vue') + ' sur ' + b.total;
    },
    async lu(l, image) {
      try { return resultat(l.cep, l.nom, await cocher(l.cep, l.nom, image, l.vignette())); }
      catch (e) { console.warn('tour', e); return 'Je n’ai pas pu garder la photo du ' + l.cep + '. Vérifie la place libre dans le téléphone.'; }
    },
    photo: traiterPhoto,
    ferme() { scan = false; if (veille) { veille.release().catch(() => {}); veille = null; } dessiner(); envoyer(); }
  };
  // Photo prise à la main : ce qui est sûr est coché, le reste est demandé.
  async function traiterPhoto(fichier) {
    const { toile, lues } = await mvScanner.lireFichier(fichier); let dernier = null;
    const garder = async (cep, nom, vig) => { dernier = [cep, nom, await cocher(cep, nom, toile, vig)]; };
    const sures = lues.map(o => ({ o, l: preciser({ sur: !!o.cep, cep: o.cep, nom: (o.choix.find(x => x.cep === o.cep) || {}).nom, proches: o.proches, voisin: o.voisin }) }));
    for (const { o, l } of sures.filter(x => x.l.sur)) await garder(l.cep, l.nom, o.vig);
    const reste = sures.filter(x => !x.l.sur && (!dernier || x.o.exact && !x.o.voisin)).map(x => x.o);   // à côté d'une étiquette sûre, un bout mal lu ou un poteau voisin ne pose pas de question
    for (const o of reste.length || lues.length ? reste : [null]) {
      const cep = await demander(o, toile); if (cep) await garder(cep, (fiche(cep) || { v: {} }).v.titre || '', o ? o.vig : apercu(toile));
    }
    toile.width = toile.height = 0;
    return dernier && resultat(...dernier);
  }
  function apercu(toile) {
    const c = document.createElement('canvas'), k = Math.max(360 / toile.width, 130 / toile.height); c.width = 360; c.height = 130;
    c.getContext('2d').drawImage(toile, (360 - toile.width * k) / 2, (130 - toile.height * k) / 2, toile.width * k, toile.height * k); return c.toDataURL('image/jpeg', 0.8);
  }
  // « Quel cep ? » : les noms proches, puis ceux qui manquent dans le rang, ou le numéro tapé
  function demander(o, toile) {
    return new Promise(oui => {
      const d = el('div', null, 'mvTourChoix'), b = el('div'); d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Quel cep est-ce ?');
      const finir = cep => { d.remove(); oui(cep); };
      const i = el('img'); i.src = o ? o.vig : apercu(toile); i.alt = '';
      b.append(el('h2', 'Quel cep est-ce ?'), i, el('p', o ? 'Je lis « ' + o.texte + ' », mais je ne suis pas sûr.' : 'Je n’arrive pas à lire cette étiquette.'));
      const proposer = (cep, nom) => { const x = bouton(null, 'mvScanChoix', () => finir(cep)), t = el('span'), f = fiche(cep); t.append(el('strong', nom), el('span', f ? mvScanner.place(f) : '')); x.append(el('b', cep), t); b.append(x); };
      const proposes = (o && (o.exact || !rang) ? o.choix : []).filter(x => fiche(x.cep)); proposes.forEach(x => proposer(x.cep, x.nom));
      const R = rangs().find(r => r.r === rang), autres = R ? bilan(R.ceps).manquent.filter(f => !proposes.some(x => x.cep === f.cep)) : [];
      if (autres.length) { b.append(el('h3', 'Pas encore vues dans le rang ' + rang)); autres.forEach(f => proposer(f.cep, f.v.titre)); }
      const l = el('label', 'Ou tape le numéro du cep'), n = el('input'), err = el('p', '', 'mvTourErr'); n.inputMode = 'numeric'; n.maxLength = 4; n.placeholder = 'Ex. 3614'; l.append(n);
      const ok = () => { const c = n.value.trim().padStart(4, '0'); if (fiche(c)) finir(c); else err.textContent = 'Je ne trouve pas ce numéro dans le registre.'; };
      n.onkeydown = e => { if (e.key === 'Enter') ok(); };
      b.append(l, err, bouton('Valider ce numéro', 'mvScanVoir', ok), bouton('Laisser cette photo', 'mvTourLien', () => finir(''))); d.append(b); document.body.append(d);
    });
  }
  function scanner() {
    const appareil = () => page && page.querySelector('input[type=file]').click();
    if (!window.mvDirect || !mvDirect.possible()) return appareil();
    scan = true; mvDirect.ouvrir(appareil, camera);
    if (navigator.wakeLock) navigator.wakeLock.request('screen').then(v => { if (scan) veille = v; else v.release(); }).catch(() => {});   // l'écran reste allumé en marchant
  }

  // ---------------------------------------------------------------- écran
  function ligneCep(f, vue) {
    const l = el('div', null, 'mvTourCep'), b = bouton(null, 'mvTourInfo', () => cartoFiche(f)), t = el('span');
    if (vue && vue.vig) { const i = el('img'); i.src = vue.vig; i.alt = ''; b.append(i); }
    t.append(el('strong', (vue && vue.nom) || f.v.titre));
    const notes = [!attendue(f) && 'Au registre : ' + (mvScanner.ETAT[f.k] || '?'), f.k === 'retirer' && 'À retirer', f.k === 'poser' && 'À remplacer', vue && !vue.photo && 'Cochée sans photo', !vue && sansPhoto(f) && 'Jamais photographiée'].filter(Boolean);
    if (notes.length) t.append(el('small', notes.join(' · ')));
    b.append(el('b', f.cep), t); l.append(b);
    l.append(bouton(vue ? 'Enlever' : 'Vue', vue ? 'mvTourLien' : 'mvTourVue', async e => {
      const c = e.currentTarget; c.disabled = true; message = ''; c.setAttribute('aria-label', c.textContent + ' ' + f.cep);
      try { if (vue) await enlever(f.cep); else await cocher(f.cep, f.v.titre, null, ''); } catch (x) { console.warn('tour', x); message = 'Le téléphone n’a pas pu l’enregistrer. Vérifie la place libre.'; }
      dessiner(); if (!message) envoyer();
    }));
    return l;
  }
  function dessinerRang(R, corps) {
    const b = bilan(R.ceps), nav = el('div', null, 'mvTourNav'), l = rangs(), i = l.indexOf(R);
    const aller = k => { const x = bouton(k < 0 ? '‹' : '›', '', () => { rang = l[i + k].r; vueRang = true; dessiner(true); }); x.setAttribute('aria-label', k < 0 ? 'Rang précédent' : 'Rang suivant'); x.disabled = !l[i + k]; return x; };
    const t = el('div'); t.append(el('strong', 'Rang ' + R.r), el('span', R.nom)); nav.append(aller(-1), t, aller(1)); corps.append(nav);
    corps.append(jauge(b), bouton('Scanner ce rang', 'mvTourBtn', scanner));
    if (b.manquent.length) { corps.append(el('h3', b.commence ? (b.manquent.length > 1 ? b.manquent.length + ' étiquettes manquent' : '1 étiquette manque') : 'Étiquettes à voir')); b.manquent.forEach(f => corps.append(ligneCep(f))); }
    else if (b.total) corps.append(el('p', '✓ Toutes les étiquettes de ce rang ont été vues.', 'mvTourFait'));
    else corps.append(el('p', 'Aucune étiquette attendue dans ce rang.', 'mvTourFait'));
    if (b.toutes.length) { corps.append(el('h3', b.toutes.length > 1 ? 'Étiquettes vues' : 'Étiquette vue')); b.toutes.forEach(f => corps.append(ligneCep(f, vus.get(f.cep)))); }
  }
  function jauge(b) {
    const d = el('div', null, 'mvTourJauge'), r = el('div'), p = el('i'); p.style.width = (b.total ? 100 * b.vues / b.total : 0) + '%'; r.append(p);
    d.append(el('b', String(b.vues)), el('span', (b.vues > 1 ? 'étiquettes vues' : 'étiquette vue') + ' sur ' + b.total), r); return d;
  }
  let vueRang = false;
  function dessinerTour(corps) {
    const b = bilan(fiches()), l = rangs().map(R => ({ R, b: bilan(R.ceps) })).filter(x => x.b.total || x.b.commence);
    corps.append(jauge(b), bouton(vus.size ? 'Continuer à scanner' : 'Commencer à scanner', 'mvTourBtn', scanner));
    if (!vus.size) corps.append(el('p', 'Longe un rang en passant la caméra devant chaque étiquette. L’appli la coche, garde une photo et te montre à la fin celles qui manquent.', 'mvTourAide'));
    const ligne = ({ R, b }) => {
      const x = bouton(null, 'mvTourRang' + (b.commence ? b.manquent.length ? ' cours' : ' fini' : ''), () => { rang = R.r; vueRang = true; dessiner(true); }), t = el('span');
      t.append(el('strong', 'Rang ' + R.r + ' · ' + R.nom), el('small', b.vues + ' sur ' + b.total));
      x.append(t, el('em', !b.commence ? '›' : b.manquent.length ? b.manquent.length + (b.manquent.length > 1 ? ' manquent' : ' manque') : '✓ Complet')); return x;
    };
    const faits = l.filter(x => x.b.commence), reste = l.filter(x => !x.b.commence);
    if (faits.length) { corps.append(el('h3', 'Rangs commencés')); faits.sort((a, c) => !a.b.manquent.length - !c.b.manquent.length || a.R.r - c.R.r).forEach(x => corps.append(ligne(x))); }
    if (reste.length) { corps.append(el('h3', faits.length ? 'Pas encore faits' : 'Rangs')); reste.forEach(x => corps.append(ligne(x))); }
    if (vus.size) {
      const n = bouton('Commencer un nouveau tour', 'mvTourLien', async () => {
        if (!n.dataset.sur) { n.dataset.sur = '1'; n.textContent = 'Tout décocher et repartir de zéro ? Touche encore pour confirmer'; return; }
        try { await nouveauTour(); } catch (e) { console.warn('tour', e); } dessiner(true);
      }); corps.append(n);
    }
  }
  function dessinerEnvoi() {
    const p = page && page.querySelector('.mvTourEnvoi'); if (!p) return;
    p.textContent = message && !sansServeur ? message + (attente ? ' Les photos restent dans le téléphone et repartiront toutes seules.' : '')
      : !attente ? (vus.size ? '✓ Tout est envoyé dans le Drive.' : '')
      : envoi ? 'Envoi… encore ' + attente + '.' : attente + (attente > 1 ? ' étiquettes gardées' : ' étiquette gardée') + ' dans le téléphone' + (sansServeur ? '.' : ', envoi dès qu’il y a du réseau.');
    p.hidden = !p.textContent;
  }
  function dessiner(haut) {
    const b = document.getElementById('mvTourOuvrir');
    if (b) b.querySelector('small').textContent = vus.size ? bilan(fiches()).vues + ' vues sur ' + bilan(fiches()).total + ' depuis le ' + jour(debut()) : 'Cocher les étiquettes rang par rang';
    if (!page) return;
    const y = page.scrollTop, corps = page.querySelector('.mvTourCorps'), R = vueRang && rangs().find(r => r.r === rang);
    page.querySelector('h1').textContent = 'Tour du parc'; corps.replaceChildren();
    if (R) dessinerRang(R, corps); else dessinerTour(corps);
    dessinerEnvoi(); page.scrollTop = haut ? 0 : y;
  }
  async function ouvrirTour() {
    if (page) return;
    page = el('div', null, 'mvTour'); page.setAttribute('role', 'dialog'); page.setAttribute('aria-label', 'Tour du parc');
    const t = el('header'), r = bouton('‹ Retour', 'mvTourRetour', () => { if (vueRang) { vueRang = false; dessiner(true); } else fermer(); });
    const f = el('input'); f.type = 'file'; f.accept = 'image/*'; f.setAttribute('capture', 'environment'); f.hidden = true;
    f.onchange = async () => {   // caméra en direct impossible : une photo à la fois
      const x = f.files[0]; f.value = ''; if (!x) return;
      const p = page.querySelector('.mvTourEnvoi'); p.hidden = false; p.textContent = 'Lecture de la photo…'; message = '';
      try { await traiterPhoto(x); } catch (e) { console.warn('tour', e); message = 'La photo n’a pas pu être lue. Réessaie.'; }
      dessiner(); if (!message) envoyer();
    };
    const info = el('p', '', 'mvTourEnvoi'); info.setAttribute('role', 'status');
    t.append(r, el('h1', 'Tour du parc')); page.append(t, info, el('div', null, 'mvTourCorps'), f); document.body.append(page); document.documentElement.classList.add('mvDirectOuvert');
    try { await charger(); } catch (e) { console.warn('tour', e); message = 'Ce téléphone ne laisse pas l’appli garder les photos : le tour ne peut pas marcher ici.'; }
    vueRang = false; dessiner(true); envoyer();
  }
  function fermer() {
    if (!page) return; if (scan) mvDirect.fermer();
    document.querySelectorAll('.mvTourChoix').forEach(x => x.remove());
    page.remove(); page = null; document.documentElement.classList.remove('mvDirectOuvert'); dessiner();
  }

  // Écran retiré de Rechercher le 24/12 à la demande de Renaud, code gardé de côté. Il ne reste que l'envoi
  // des photos d'un tour déjà commencé. Pour remettre l'écran : rappeler ajouterEcran() dans installer().
  function ajouterEcran() {
    const carto = window.ouvrirCarto, ouvrirAvant = window.ouvrir, accueilAvant = window.accueil;
    window.ouvrirCarto = function () {
      const r = carto.apply(this, arguments), g = document.querySelector('#mvScan .mvScanGal');
      if (g) { const b = bouton(null, 'mvScanBtn', ouvrirTour), t = el('span', 'Tour du parc'); b.id = 'mvTourOuvrir'; t.append(el('small', '')); b.append(t); g.after(b); charger().catch(() => {}).then(() => dessiner()); }
      return r;
    };
    window.ouvrir = function () { fermer(); return ouvrirAvant.apply(this, arguments); };
    window.accueil = function () { fermer(); return accueilAvant.apply(this, arguments); };
  }
  function installer() {
    window.addEventListener('online', envoyer);
    setTimeout(() => charger().then(envoyer).catch(() => {}), 6000);   // reste du dernier tour
    setInterval(envoyer, 60000);
  }
  // Déconnexion : les noms cochés s'effacent, les envois en attente restent.
  const oublier = () => transaction(true, v => v.clear());
  window.mvTour = { installer, ajouterEcran, oublier };
})();
