// =====================================================================
// Ma Vigne — appli autonome : connexion, chargement des données, écrans
// « Actualiser », « Observations » et « Accès ».
// Le code de l'appli d'origine (dans index.html) ne démarre qu'après connexion.
// Aucune donnée ici : tout vient du serveur après vérification de l'adresse Google.
// =====================================================================
(function () {
  'use strict';
  const CONF = window.MAVIGNE_CONFIG || {};
  const LS = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  const $ = id => document.getElementById(id);
  const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
  let session = LS.get('mv_session') || '';
  let moi = null; try { moi = JSON.parse(LS.get('mv_moi') || 'null'); } catch (e) {}

  // ---------------------------------------------------------------- API
  // Petit cache des lectures du registre (45 s), vidé dès qu'une écriture part au serveur.
  const LECTURES = ['demandes', 'inventaire', 'plateaux', 'nbAImprimer', 'donnees', 'moi', 'historique', 'imageCarte', 'listerObservations', 'listerAcces', 'aTraiter', 'dernierLot', 'photo'];
  const CACHE = {};
  function lecture(fn, args) {
    const k = fn + JSON.stringify(args || []), c = CACHE[k];
    if (c && Date.now() - c.t < 45000) return c.p;
    const p = api(fn, args); CACHE[k] = { t: Date.now(), p: p };
    p.catch(() => { delete CACHE[k]; });
    // dernière lecture gardée dans le téléphone : dans la vigne, le scanner d'Intervention marche aussi sans réseau
    if (fn === 'demandes' || fn === 'inventaire') p.then(r => { if (Array.isArray(r) && r.length) LS.set('mv_' + fn, JSON.stringify(r)); }).catch(() => {});
    return p;
  }
  async function api(fn, args, opts) {
    if (LECTURES.indexOf(fn) < 0) Object.keys(CACHE).forEach(k => delete CACHE[k]);
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), (opts && opts.delai) || 90000);
    let r;
    try {
      r = await fetch(CONF.API, { method: 'POST', redirect: 'follow', signal: ctl.signal,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ fn: fn, args: args || [], session: session }) });
    } catch (e) {
      throw new Error(e.name === 'AbortError' ? 'Le serveur met trop de temps à répondre.' : 'Pas de réseau ou serveur injoignable.');
    } finally { clearTimeout(t); }
    if (!r.ok) throw new Error('Serveur indisponible (' + r.status + ').');
    let j; try { j = await r.json(); } catch (e) { throw new Error('Réponse du serveur illisible.'); }
    if (!j.ok) {
      const e = new Error(j.err || 'Erreur du serveur.'); e.auth = !!j.auth;
      if (j.auth && fn !== 'connexion') deconnecte('Ta connexion a expiré : reconnecte-toi.');
      throw e;
    }
    return j.r;
  }
  window.mvApi = api;

  // google.script.run de l'appli d'origine → API sécurisée
  const FONCTIONS = ['demandes', 'inventaire', 'plateaux', 'nbAImprimer', 'marquerImprime', 'enregistrer'];
  function runner() {
    let ok = () => {}, ko = e => console.warn(e);
    const o = {
      withSuccessHandler(f) { ok = f; return o; },
      withFailureHandler(f) { ko = f; return o; },
      withUserObject() { return o; }
    };
    FONCTIONS.forEach(n => { o[n] = (...a) => { (['demandes', 'inventaire', 'plateaux', 'nbAImprimer'].includes(n) ? lecture(n, a) : api(n, a)).then(r => ok(r), e => ko(e)); }; });
    return o;
  }
  window.google = window.google || {};
  Object.defineProperty(window.google, 'script', { configurable: true, get() { return { get run() { return runner(); } }; } });

  // ---------------------------------------------------------------- écran de connexion
  function ecran() {
    let e = $('mvConnexion');
    if (e) return e;
    e = el('div', null, 'mvConnexion'); e.id = 'mvConnexion';
    e.innerHTML = '<div class="mvCarte"><h1>LA CONFRÉRIE<br>DES MINIMES</h1><div class="mvDevise">Ma Vigne</div>' +
      '<p id="mvTexte">Connexion…</p><div id="mvBouton"></div><p id="mvErreur" class="mvErreur"></p></div>';
    document.body.append(e);
    return e;
  }
  function etat(t, err) { ecran(); $('mvTexte').textContent = t || ''; $('mvErreur').textContent = err || ''; }
  function chargerGis() {
    return new Promise((ok, ko) => {
      if (window.google && window.google.accounts && window.google.accounts.id) return ok();
      const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = () => ok(); s.onerror = () => ko(new Error('Service de connexion Google injoignable.'));
      document.head.append(s);
    });
  }
  async function connexion(message) {
    etat(message || 'Connecte-toi avec ton compte Google autorisé.');
    try { await chargerGis(); } catch (e) { return etat('', e.message + ' Vérifie le réseau puis recharge la page.'); }
    google.accounts.id.initialize({
      client_id: CONF.CLIENT_ID, ux_mode: 'popup', auto_select: false, use_fedcm_for_prompt: true, itp_support: true,
      callback: async rep => {
        etat('Vérification de ton adresse…');
        try {
          const r = await api('connexion', [rep.credential]);
          session = r.session; moi = { email: r.email, role: r.role };
          LS.set('mv_session', session); LS.set('mv_moi', JSON.stringify(moi));
          demarrer();
        } catch (e) { etat('Connecte-toi avec ton compte Google autorisé.', e.message); }
      }
    });
    $('mvBouton').replaceChildren();
    google.accounts.id.renderButton($('mvBouton'), { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with', locale: 'fr', width: 280 });
  }
  function oublier() { ['mv_donnees', 'mv_donnees_v', 'mv_demandes', 'mv_inventaire', 'mv_rangs_vue', 'mv_rangs_pris', 'cartoSignal', 'journalErreurs'].forEach(LS.del); }
  // Noms gardés dans les bases du téléphone. Les saisies pas encore envoyées restent toujours.
  async function oublierNoms(garder) {
    try { for (const x of await lireTransfert()) if (!garder(x)) await new Promise((ok, no) => { ouvrirDbTransfert().then(db => { const t = db.transaction('journal', 'readwrite'); t.objectStore('journal').delete(x.id); t.oncomplete = ok; t.onerror = no; }, no); }); } catch (e) {}
    try { if (window.mvTour && mvTour.oublier) await mvTour.oublier(); } catch (e) {}
  }
  const aAnnoncer = x => !!(x.retraitConfirme && !x.transmis);   // retrait pas encore envoyé au contact
  function deconnecte(message) {
    session = ''; moi = null; LS.del('mv_session'); LS.del('mv_moi');
    oublier();   // accès retiré ou expiré : on ne garde aucune donnée sur l'appareil
    if (!demarre) connexion(message);
    else { LS.set('mv_message', message || ''); oublierNoms(aAnnoncer).finally(() => location.reload()); }
  }
  async function seDeconnecter() {
    let reste = [];
    try { reste = (await lireTransfert()).filter(aAnnoncer); } catch (e) {}
    if (reste.length && !confirm((reste.length > 1 ? reste.length + ' suppressions ne sont' : 'Une suppression n’est') + ' pas encore annoncée' + (reste.length > 1 ? 's' : '') + ' dans Rapport. Te déconnecter l’efface de ce téléphone (le registre ne change pas). Continuer ?')) return;
    try { await api('deconnexion'); } catch (e) {}
    await oublierNoms(() => false);
    oublier();
    deconnecte('Tu es déconnecté.');
  }

  // ---------------------------------------------------------------- démarrage
  let demarre = false;
  const THUMB = (id, w) => 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w' + (w || 880);
  const idDe = u => { const m = String(u || '').match(/[-\w]{25,}/); return m ? m[0] : ''; };
  // Les images ne sont plus dans le fichier de données : aperçus de plateaux = vignette Drive.
  function alleger(d) {
    (d.plates || []).forEach(p => { if (!p.preview && p.previewId) p.preview = THUMB(p.previewId, 1200); });
    return d;
  }
  function remplirDonnees(d) {
    alleger(d);
    window.__D = d;
    const bloc = (id, v) => { const b = $(id); if (b) b.textContent = JSON.stringify(v == null ? [] : v); };
    bloc('report-data', d.report); bloc('plate-data', d.plates); bloc('inventory-data', d.inventory); bloc('synthese-data', d.synthese);
    const m = new Date().toISOString().slice(0, 7);
    const lot = $('lot'); if (lot) lot.value = m === '2026-12' ? '2026-12 (initial)' : m;
  }
  function lancerScripts() {
    const scripts = Array.from(document.querySelectorAll('script[type="text/x-appli"]'));
    for (const s of scripts) {
      const n = document.createElement('script');
      n.textContent = s.textContent;
      s.replaceWith(n);   // exécuté tout de suite, dans l'ordre
    }
  }
  async function demarrer() {
    if (!session) return connexion(LS.get('mv_message') || '');
    LS.del('mv_message');
    etat('Chargement des données…');
    let d = null, v = LS.get('mv_donnees_v');
    if (v) { try { d = JSON.parse(LS.get('mv_donnees') || 'null'); } catch (e) { d = null; } }
    try {
      if (!d) {
        const r = await api('donnees', ['']);
        d = r.d; v = r.version;
        LS.set('mv_donnees', JSON.stringify(d)) && LS.set('mv_donnees_v', v);
      } else {
        // données en mémoire : on démarre tout de suite et on vérifie en arrière-plan
        api('donnees', [v]).then(r => { if (!r.inchange) majDonneesEnPlace(r); }).catch(() => {});
      }
      let moiCache = null; try { moiCache = JSON.parse(LS.get('mv_moi') || 'null'); } catch (e) {}
      if (d && moiCache && moiCache.role) {
        // démarrage immédiat avec le rôle connu ; vérification en arrière-plan (session expirée → reconnexion)
        moi = moiCache;
        api('moi').then(m => { LS.set('mv_moi', JSON.stringify(m)); if (m.role !== moiCache.role) location.reload(); }).catch(() => {});
      } else {
        moi = await api('moi');
        LS.set('mv_moi', JSON.stringify(moi));
      }
    } catch (e) {
      if (e.auth) return;
      if (!d) return etat('', 'Impossible de charger les données : ' + e.message);
    }
    remplirDonnees(d);
    lancerScripts();
    demarre = true;
    installer();
    $('mvConnexion') && $('mvConnexion').remove();
  }
  function majDonneesEnPlace(r) {
    const d = alleger(r.d);
    LS.set('mv_donnees', JSON.stringify(d)) && LS.set('mv_donnees_v', r.version);
    const D = window.__D || {};
    ['CARTO_FOCUS', 'PHOTO_DATES', 'STATS_DELAI', 'photosHistoriques'].forEach(k => { if (D[k] && d[k]) { Object.keys(D[k]).forEach(x => delete D[k][x]); Object.assign(D[k], d[k]); } });
    if (D.STATS_MOUV && d.STATS_MOUV) Object.assign(D.STATS_MOUV, d.STATS_MOUV);
    try { if (typeof report !== 'undefined' && Array.isArray(d.report)) report.splice(0, report.length, ...d.report); } catch (e) {}
    try { if (typeof plateData !== 'undefined' && Array.isArray(d.plates)) plateData.splice(0, plateData.length, ...d.plates); } catch (e) {}
    D.report = d.report; D.plates = d.plates; D.contact = d.contact;
  }
  async function rechargerDonnees() {
    try { const r = await api('donnees', ['']); majDonneesEnPlace(r); } catch (e) {}
  }

  // ---------------------------------------------------------------- intégration à l'appli d'origine
  const NOUVEAUX = { Actualiser: 'mvActu', Observations: 'mvObs', Acces: 'mvAcces' };
  const TITRES = { Actualiser: 'Actualiser', Observations: 'Observations', Acces: 'Accès' };
  function installer() {
    const admin = moi && moi.role === 'admin';
    document.body.classList.add(admin ? 'mvAdmin' : 'mvLecture');
    const lien = $('lienRegistre'); if (lien) { if (moi && moi.registre) { lien.href = moi.registre; lien.target = '_blank'; } else lien.closest('p') && (lien.closest('p').hidden = true); }
    // sections
    const panel = $('panel'), message = $('message');
    Object.values(NOUVEAUX).forEach(id => { const d = el('div'); d.id = id; d.hidden = true; panel.insertBefore(d, message); });
    // tuiles d'accueil
    const grid = document.querySelector('.homeGrid');
    if (grid) {
      grid.querySelectorAll('button').forEach(b => {
        const t = b.getAttribute('onclick') || '';
        if (!admin && /Plateaux|Terrain|Rapport|Suppression/.test(t)) b.classList.add('mvAdminSeul');
      });
      if (admin) grid.append(tuile('Actualiser', 'icones/actualiser.jpg', 'mvBadgeActu'));
      grid.append(tuile('Observations', 'icones/observations.jpg', 'mvBadgeObs'));
    }
    const pied = el('div', null, 'mvPied');
    pied.append(el('span', moi ? moi.email + (admin ? ' · administrateur' : ' · lecture seule') : ''));
    if (admin) { const a = el('button', 'Accès', 'mvLien'); a.onclick = () => ouvrir('Acces'); pied.append(a); }
    const q = el('button', 'Se déconnecter', 'mvLien'); q.onclick = seDeconnecter; pied.append(q);
    const home = $('home'); home && home.append(pied);
    // ouvrir / accueil
    // Étiquettes imprimées : après chaque photo, l'étiquette déjà photographiée sort de la liste et
    // le choix repart à zéro (sinon la photo suivante partait sur l'étiquette précédente).
    const suivanteOrig = window.suivante, faites = new Set();
    if (typeof suivanteOrig === 'function') window.suivante = function () {
      const sel = $('fabDemande'), avant = sel && sel.value;
      const r = suivanteOrig.apply(this, arguments);
      try {
        if (mode === 'Fabrication' && sel) {
          if (avant && avant !== '?') faites.add(avant);
          [...sel.options].forEach(o => { if (faites.has(o.value)) o.remove(); });
          sel.value = '';
          note('Photo enregistrée. Choisis maintenant la prochaine étiquette dans la liste avant d’enregistrer.');
        }
      } catch (e) {}
      return r;
    };
    // Nouvelle photo d'étiquette : si la liste montre encore une étiquette déjà photographiée, on la vide.
    try { $('photo').addEventListener('change', () => { const sel = $('fabDemande'); if (mode === 'Fabrication' && sel && faites.has(sel.value)) { sel.value = ''; } }, true); } catch (e) {}
    // Cartes Corinne « envoyées » : gardé dans le fichier de données partagé (et plus seulement dans ce téléphone).
    const marquerOrig = window.marquerCartes;
    if (typeof marquerOrig === 'function') window.marquerCartes = function (ids, v) {
      const r = marquerOrig.apply(this, arguments);
      const val = v ? String(v).slice(0, 10) : null;
      try { (ids || []).forEach(id => { report.forEach(x => { if (x.id === id) x.envoye = val; }); }); } catch (e) {}
      if (admin && ids && ids.length) api('majDonnees', [ids.map(id => ({ op: 'envoye', id: id, v: val }))]).catch(() => {});
      return r;
    };
    try { window.mvRangs && admin && mvRangs.installer(); } catch (e) { console.warn('rangs', e); }
    try { window.mvScanner && mvScanner.installer(); } catch (e) { console.warn('scanner', e); }
    try { window.mvPose && mvPose.installer(); } catch (e) { console.warn('pose', e); }
    try { if (admin && window.mvTour) mvTour.installer(); } catch (e) { console.warn('tour', e); }
    try { installerFiche(admin); } catch (e) { console.warn('fiche', e); }
    try { sonderDrive(Object.keys(FOC()).find(k => !/_m$/.test(k))); } catch (e) {}
    // Une carte affichée depuis le Drive (déjà envoyée) ne peut pas être recopiée en JPG : on ne tente pas.
    const prepOrig = window.preparerJpg;
    if (typeof prepOrig === 'function') window.preparerJpg = function (x) { if (!String((x && x.image) || '').startsWith('data:')) return; return prepOrig.apply(this, arguments); };
    // Rapport : les cartes Corinne sont chargées à la demande depuis le Drive.
    const rapportOrig = window.ouvrirRapport;
    if (typeof rapportOrig === 'function') window.ouvrirRapport = async function () {
      const args = arguments, self = this;
      try {
        const manq = report.filter(x => !String(x.image || '').startsWith('data:') && idDe(x.drive));
        const aCharger = manq.filter(x => !carteEnvoyee(x));
        manq.filter(x => carteEnvoyee(x)).forEach(x => { if (!x.image) x.image = THUMB(idDe(x.drive)); });
        if (aCharger.length && admin) {
          try { reportStatus('Chargement des cartes (' + aCharger.length + ')…'); } catch (e) {}
          let i = 0;
          const travail = async () => { while (i < aCharger.length) { const x = aCharger[i++]; try { x.image = await api('imageCarte', [idDe(x.drive)]); } catch (e) { x.image = THUMB(idDe(x.drive)); } } };
          await Promise.all([travail(), travail(), travail()]);
          if (mode !== 'Rapport') return;
        }
      } catch (e) { console.warn('cartes', e); }
      return rapportOrig.apply(self, args);
    };
    if (admin) window.mvListeRefaire = listeRefaire;
    const ouvrirOrig = window.ouvrir, accueilOrig = window.accueil;
    window.ouvrir = function (m) {
      Object.values(NOUVEAUX).forEach(id => { $(id).hidden = true; });
      if (NOUVEAUX[m]) return ouvrirNouveau(m);
      if (!admin && /Plateaux|Terrain|Rapport|Suppression|Fabrication/.test(m)) return;
      const imprimees = admin && (m === 'Plateaux' || m === 'Fabrication');
      $('form').classList.toggle('mvImp', imprimees);
      if (imprimees) return ouvrirImprimees(ouvrirOrig);
      return ouvrirOrig(m);
    };
    if (admin) { installerImprimees(); installerRecadrage(); }
    window.accueil = function () { const r = accueilOrig.apply(this, arguments); compter(); return r; };
    if (!admin) window.cartoSignaler = function () { const m = $('message'); if (m) m.textContent = 'Accès en lecture seule.'; };
    compter();
    if (admin) { setTimeout(terminerLot, 4000); window.addEventListener('online', () => terminerLot()); }
  }
  // Étiquettes imprimées : la photo et les plateaux sur la même page (avant, la photo était dans un sous-écran).
  // C'est l'écran « Fabrication » d'origine, avec la liste des plateaux dessous.
  function installerImprimees() {
    $('fabBtn').remove();
    $('fab').querySelector('.back').remove();
    const titre = $('fab').querySelector('label');
    titre.textContent = 'Photo des étiquettes imprimées'; titre.className = 'etape';
    const plateaux = $('plateaux');
    plateaux.prepend(el('div', 'Plateaux', 'etape'));
    $('panel').append(plateaux);   // sous le message : « Photo prête », « Enregistrée »… restent à côté de la photo
    // photo enregistrée (le bouton « Étiquette suivante » apparaît) : le plateau a pu changer de statut
    new MutationObserver(() => { if (mode === 'Fabrication' && !$('next').hidden) statutsPlateaux(); })
      .observe($('next'), { attributes: true, attributeFilter: ['hidden'] });
  }
  // Recadrage des étiquettes imprimées (recadrage.js). L'ancien repérage reste en secours s'il ne trouve rien.
  function installerRecadrage() {
    if (!window.mvEtiquettes) return;
    const toutAvant = window.detecterTout, uneAvant = window.detecterEtiquette, vues = new WeakMap();
    const chercher = img => {
      if (!vues.has(img)) {
        const S = Math.min(1, 700 / Math.max(img.naturalWidth, img.naturalHeight)), c = el('canvas');
        c.width = Math.round(img.naturalWidth * S); c.height = Math.round(img.naturalHeight * S);
        const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, c.width, c.height);
        let l = []; try { l = mvEtiquettes(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height); } catch (e) { console.warn('recadrage', e); }
        vues.set(img, l.map(r => ({ cx: r.cx / S, cy: r.cy / S, L: r.L / S, W: r.W / S, ang: r.ang })));
      }
      return vues.get(img).map(r => Object.assign({}, r));
    };
    window.detecterTout = img => { const l = chercher(img); return l.length ? l : toutAvant(img); };
    window.detecterEtiquette = img => chercher(img).sort((a, b) => b.L * b.W - a.L * a.W)[0] || uneAvant(img);
  }
  function ouvrirImprimees(ouvrirOrig) {
    ouvrirOrig('Fabrication');
    $('title').textContent = 'Étiquettes imprimées';
    $('plateaux').hidden = false;
    afficherPlateaux(null);
    statutsPlateaux();
  }
  function statutsPlateaux() {
    lecture('demandes').then(r => { if (mode === 'Fabrication') afficherPlateaux(r); }).catch(() => {});   // hors réseau : message déjà donné par la liste
  }
  function tuile(mode, img, badge) {
    const b = el('button'); b.type = 'button'; b.onclick = () => ouvrir(mode);
    const i = el('img'); i.src = img; i.alt = ''; b.append(i);
    const s = el('span', TITRES[mode]); const n = el('b', '', 'mvBadge'); n.id = badge; n.hidden = true; s.append(n); b.append(s);
    return b;
  }
  async function compter() {
    try {
      const obs = await api('listerObservations');
      const n = obs.filter(o => o.statut !== 'Traitée').length;
      const b = $('mvBadgeObs'); if (b) { b.textContent = n; b.hidden = !n; }
    } catch (e) {}
    if (!(moi && moi.role === 'admin')) return;
    try {
      const l = await api('aTraiter');
      const n = l.filter(x => x.statut !== 'reference').length;
      const b = $('mvBadgeActu'); if (b) { b.textContent = n; b.hidden = !n; }
    } catch (e) {}
  }
  function ouvrirNouveau(m) {
    try { mode = m; } catch (e) {}
    $('home').hidden = true; $('panel').hidden = false;
    ['form', 'list', 'carto', 'plateaux', 'suppressions', 'rapport'].forEach(id => { const x = $(id); if (x) x.hidden = true; });
    $('title').textContent = TITRES[m]; $('title').style.textAlign = 'center';
    $('message').textContent = '';
    const box = $(NOUVEAUX[m]); box.hidden = false; box.replaceChildren();
    window.scrollTo(0, 0);
    if (m === 'Actualiser') return ecranActualiser(box);
    if (m === 'Observations') return ecranObservations(box);
    if (m === 'Acces') return ecranAcces(box);
  }
  const fmt = iso => { if (!iso) return ''; const d = new Date(iso); if (isNaN(d)) return String(iso); return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); };
  const note = t => { $('message').textContent = t || ''; };

  // ---------------------------------------------------------------- photos (cache mémoire)
  const photos = new Map();
  function photoImage(id) {
    if (!photos.has(id)) photos.set(id, api('photo', [id], { delai: 60000 }).then(src => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('Photo illisible')); i.src = src; })).catch(e => { photos.delete(id); throw e; }));
    return photos.get(id);
  }
  function vignette(img, focus, w, h, zoom) {   // aperçu zoomé centré sur l'étiquette
    const c = el('canvas'); c.width = w * 2; c.height = h * 2; c.style.width = w + 'px'; c.style.height = h + 'px';
    const g = c.getContext('2d'); const iw = img.naturalWidth, ih = img.naturalHeight;
    const sw = iw / zoom, sh = sw * h / w; const f = focus || { x: 0.5, y: 0.2 };
    const sx = Math.max(0, Math.min(iw - sw, f.x * iw - sw / 2)), sy = Math.max(0, Math.min(ih - sh, f.y * ih - sh / 2));
    g.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
    return c;
  }

  // ---------------------------------------------------------------- Rapport : refaire la carte d'un cep déjà posé
  // Dans « Déjà envoyées », à part des nouveaux compagnons. Avec la dernière photo du cep, ou une nouvelle.
  // Rien n'est enregistré : ni le registre, ni le Drive, ni les cartes à envoyer ne changent.
  function listeRefaire(boite, demandes) {
    const zone = el('div', null, 'mvRefaireZone'), suite = el('div');
    const cherche = el('input'); cherche.type = 'search'; cherche.placeholder = 'Nom ou numéro du cep'; cherche.setAttribute('aria-label', 'Chercher un cep déjà posé');
    const choix = el('select'); choix.setAttribute('aria-label', 'Cep déjà posé');
    zone.append(el('strong', 'Refaire la carte d’un cep déjà posé'), cherche, choix, suite);
    boite.append(zone);
    let ceps = [];
    const remplir = () => {
      const q = normaliser(cherche.value), vus = ceps.filter(f => !q || (/^\d+$/.test(q) ? f.cep.startsWith(q) : normaliser(f.nom).includes(q)));
      choix.replaceChildren(new Option(vus.length ? 'Choisis un cep (' + vus.length + ')' : 'Aucun cep trouvé', ''), ...vus.map(f => new Option(f.cep + ' — ' + f.nom, f.cep)));
      if (q && vus.length === 1) choix.value = vus[0].cep;
      montrer();
    };
    let affiche = '';
    const montrer = () => {
      if (choix.value === affiche) return;
      affiche = choix.value; suite.replaceChildren();
      const f = ceps.find(x => x.cep === affiche); if (f) choixPhoto(suite, f);
    };
    cherche.oninput = remplir; choix.onchange = montrer;
    choix.append(new Option('Chargement…', ''));
    lecture('inventaire').catch(() => inventory).then(inv => {
      inv = Array.isArray(inv) && inv.length ? inv : inventory;
      ceps = fusionner(inv, demandes || []).filter(f => f.inv).map(f => {
        const s = cartoStatut(f);
        return { cep: f.cep, nom: (s.v.titre || '').trim(), pose: s.k === 'occupe', photo: cartoPhotoCep(f), place: mvPlaceCep(f.cep, inv) };
      }).filter(f => f.pose && f.nom && f.place).sort((a, b) => a.cep.localeCompare(b.cep));
      remplir();
    }).catch(e => { choix.replaceChildren(new Option('Liste indisponible', '')); console.warn('refaire', e); });
  }
  function choixPhoto(boite, f) {
    const etat = el('p', f.photo ? '' : 'Pas encore de photo pour ce cep : prends-en une pour faire sa carte.', 'muted');
    const rendu = el('div'), entree = el('input'); entree.type = 'file'; entree.accept = 'image/*'; entree.hidden = true;
    const boutons = [];
    const bouton = (texte, clic) => { const b = el('button', texte, 'mvRefaire'); b.type = 'button'; b.onclick = clic; boutons.push(b); return b; };
    const faire = async (charger, vise) => {
      boutons.forEach(b => { b.disabled = true; }); etat.textContent = 'Carte en préparation…'; rendu.replaceChildren();
      try {
        const photo = await charger();
        const focus = vise ? { x: vise[0], y: vise[1] } : (window.mvTrouverEtiquette && mvTrouverEtiquette(photo)) || { x: 0.5, y: 0.22 };
        const carte = await mvDessinerCarte({ cep: f.cep, nom: f.nom, photo, focus, place: f.place });
        if (!boite.contains(rendu)) return;   // un autre cep a été choisi entre-temps
        await montrerCarte(rendu, f, carte.jpeg); etat.textContent = '';
      } catch (e) { etat.textContent = 'Carte non faite : ' + e.message; }
      boutons.forEach(b => { b.disabled = false; });
    };
    if (f.photo) boite.append(bouton('🔄 Refaire avec la dernière photo', () => faire(() => photoImage(f.photo), FOC()[f.photo])));
    boite.append(bouton(f.photo ? '📷 Refaire avec une nouvelle photo' : '📷 Prendre ou choisir une photo', () => entree.click()), entree, etat, rendu);
    entree.onchange = () => {
      const fichier = entree.files[0]; entree.value = ''; if (!fichier) return;
      const url = URL.createObjectURL(fichier);
      faire(() => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('Photo illisible')); i.src = url; }), null)
        .finally(() => URL.revokeObjectURL(url));
    };
  }
  async function montrerCarte(boite, f, jpeg) {
    const blob = await (await fetch(jpeg)).blob();
    const fichier = new File([blob], f.cep + '_' + f.nom.replace(/[^\p{L}\p{N}-]+/gu, '_') + '.jpg', { type: 'image/jpeg' });
    const img = el('img', null, 'mvCarteImg'); img.alt = 'Carte ' + f.cep + ' — ' + f.nom; img.src = jpeg;
    const p = el('button', '📤 Partager cette carte', 'mvRefaire'); p.type = 'button';
    p.onclick = async () => {
      const files = [fichier];
      if (navigator.share && navigator.canShare && navigator.canShare({ files })) {
        try { await navigator.share({ files, title: f.nom + ' — ' + f.cep }); return; } catch (e) { if (e.name === 'AbortError') return; }
      }
      const a = el('a'); a.href = jpeg; a.download = fichier.name; a.click();
    };
    boite.replaceChildren(img, p);
  }

  // ---------------------------------------------------------------- écran Actualiser
  const TYPES = { 'Posé': ['🍇', 'Nouveau compagnon'], 'Remplacé': ['🔄', 'Renouvellement'], 'Constaté': ['📍', 'Déjà en place'], 'Déplacé': ['🔀', 'Déplacement'], 'Retiré': ['❌', 'Retrait'], 'Observation': ['📝', 'Observation'] };
  let liste = [], focusManuel = {}, enCours = false;
  async function ecranActualiser(box) {
    box.append(el('p', 'Chargement des saisies…', 'muted'));
    let dernier = null;
    try { [liste, dernier] = await Promise.all([api('aTraiter'), api('dernierLot')]); avecAccords(liste); }
    catch (e) { box.replaceChildren(el('p', 'Impossible de charger : ' + e.message, 'mvErreur')); return; }
    afficherActualiser(box, dernier);
    terminerLot(dernier);
  }
  function afficherActualiser(box, dernier) {
    box.replaceChildren();
    if (dernier && dernier.n) {
      const d = el('div', null, 'mvDernier');
      d.append(el('div', 'Dernière actualisation : ' + fmt(dernier.date) + ' · ' + dernier.n + ' action' + (dernier.n > 1 ? 's' : '')));
      const det = el('details'); det.append(el('summary', 'Voir le détail'));
      dernier.resumes.forEach(r => det.append(el('div', r, 'mvResume'))); d.append(det);
      const b = el('button', '↩ Annuler cette actualisation', 'mvAnnuler');
      b.onclick = () => confirmer(b, 'Confirmer l’annulation', async () => {
        b.disabled = true; note('Annulation en cours…');
        try {
          const r = await api('annulerLot', [dernier.lot]);
          await rechargerDonnees();
          note('✓ Actualisation annulée (' + r.n + ' action' + (r.n > 1 ? 's' : '') + ')' + (r.conflits.length ? ' — ' + r.conflits.length + ' case(s) modifiée(s) depuis, laissée(s) telle(s) quelle(s).' : '.'));
          ouvrir('Actualiser');
        } catch (e) { b.disabled = false; note('Annulation impossible : ' + e.message); }
      });
      d.append(b); box.append(d);
    }
    const utiles = liste.filter(x => x.statut !== 'reference');
    if (!utiles.length) { box.append(el('p', 'Rien à actualiser : toutes les photos sont rangées. 👍', 'mvVide')); return; }
    const prets = utiles.filter(x => x.statut === 'pret').length;
    box.append(el('p', utiles.length + ' saisie' + (utiles.length > 1 ? 's' : '') + ' à ranger. Vérifie, corrige si besoin (touche la photo pour viser l’étiquette), puis Actualiser.', 'muted'));
    const ul = el('div', null, 'mvListe'); box.append(ul);
    utiles.forEach(it => ul.append(carteSaisie(it)));
    const barre = el('div', null, 'mvBarre');
    const go = el('button', 'Actualiser (' + prets + ')', 'primary mvGo'); go.disabled = !prets;
    go.onclick = () => lancerActualisation(box);
    barre.append(go); box.append(barre);
  }
  // Cep déjà occupé : l'administrateur peut dire que l'ancien parrain n'y est plus. Son accord vaut pour ce cep et ce nom.
  const accords = {};
  const constats = {};   // étiquettes déjà en place : token → { nom, format, ok: cep pour lequel le nom est confirmé }
  function avecAccords(l) {
    l.forEach(it => { if (it.occupant && it.statut !== 'pret' && accords[it.token] === it.cep + '|' + it.occupant) { it.statut = 'pret'; it.remplace = it.occupant; }
      const k = constats[it.token];
      if (it.action === 'Constaté' && k) { it.format = k.format; if (it.nomManquant && k.ok === it.cep) { it.statut = 'pret'; it.nomLu = k.nom; } } });
    return l;
  }
  // Une coupure a arrêté la fin d'une actualisation : le serveur sait la terminer (cartes, statistiques).
  let finEnCours = false;
  async function terminerLot(dernier) {
    if (finEnCours || enCours || !(moi && moi.role === 'admin')) return false;
    finEnCours = true;
    try {
      const d = dernier || await api('dernierLot');
      if (!d || !d.aFinir) return false;
      await api('finaliserLot', [d.aFinir, []], { delai: 120000 });
      await rechargerDonnees();
      note('✓ La dernière actualisation avait été coupée : ses cartes et ses statistiques sont maintenant à jour.');
      return true;
    } catch (e) { return false; } finally { finEnCours = false; }
  }
  const pause = ms => new Promise(r => setTimeout(r, ms));
  function confirmer(b, texte, action) {
    if (b.dataset.confirme) { delete b.dataset.confirme; return action(); }
    const avant = b.textContent; b.dataset.confirme = '1'; b.textContent = texte + ' ?'; b.classList.add('mvConfirme');
    setTimeout(() => { if (b.dataset.confirme) { delete b.dataset.confirme; b.textContent = avant; b.classList.remove('mvConfirme'); } }, 4000);
  }
  function carteSaisie(it) {
    const c = el('div', null, 'mvSaisie ' + (it.statut === 'pret' ? 'mvPret' : 'mvACompleter'));
    const ph = el('div', null, 'mvPhoto'); ph.append(el('span', '…', 'muted'));
    c.append(ph);
    const corps = el('div', null, 'mvCorps'); c.append(corps);
    const t = it.type === 'Fabrication' ? ['🖨', 'Étiquette imprimée'] : (TYPES[it.action] || ['•', it.action]);
    const tete = el('div', null, 'mvTete');
    if (it.type === 'Terrain') {
      const sel = el('select'); sel.setAttribute('aria-label', 'Type de saisie'); Object.keys(TYPES).forEach(k => sel.add(new Option(TYPES[k][0] + ' ' + TYPES[k][1], k)));
      sel.value = it.action; sel.onchange = () => modifier(it, { action: sel.value });
      tete.append(sel);
    } else tete.append(el('b', t[0] + ' ' + t[1]));
    tete.append(el('span', fmt(it.date), 'muted'));
    corps.append(tete);
    if (it.type === 'Terrain') {
      if (it.action === 'Déplacé') {
        const lo = el('label', 'Ancien cep'), o = el('input'); o.inputMode = 'numeric'; o.maxLength = 4; o.value = it.depuis || ''; o.placeholder = '3604';
        o.onchange = () => modifier(it, { depuis: o.value.trim() });
        lo.append(o); if (it.nomDepuis) lo.append(el('small', ' ' + it.nomDepuis, 'muted')); corps.append(lo);
      }
      const l = el('label', it.action === 'Déplacé' ? 'Nouveau cep' : 'Cep'); const cep = el('input'); cep.inputMode = 'numeric'; cep.maxLength = 4; cep.value = it.cep || ''; cep.placeholder = '3401';
      cep.onchange = () => modifier(it, { cep: cep.value.trim() });
      l.append(cep); if (it.nomCep) l.append(el('small', ' ' + it.nomCep, 'muted')); corps.append(l);
    }
    if (it.action === 'Déplacé') {
      const le = el('label', 'Ancien cep maintenant'), e = el('select');
      [['', 'Non précisé (libre)'], ['Malade', '🍂 Malade'], ['À remplacer', '⚠️ Mort, à remplacer'], ['Jeune plant', '🌱 Jeune plant'], ['Libre', '✅ En bon état, libre']].forEach(x => e.add(new Option(x[1], x[0])));
      e.value = it.etatAncien || ''; e.onchange = () => modifier(it, { etatAncien: e.value });
      le.append(e); corps.append(le);
      if ((it.choix || []).length) {
        const lq = el('label', 'Étiquette posée'), q = el('select');
        it.choix.forEach(x => q.add(new Option('Nouvelle étiquette (' + x.id + ')', x.id)));
        q.add(new Option('Ancienne étiquette, à renouveler plus tard', 'AUCUNE'));
        q.value = it.demande || 'AUCUNE'; q.onchange = () => modifier(it, { demande: q.value });
        lq.append(q); corps.append(lq);
      }
    } else if (it.action === 'Constaté') champsConstat(it, corps);
    else if (it.type === 'Fabrication' || TYPES[it.action] && it.action !== 'Observation' && !it.dejaEnPlace) {
      const l = el('label', it.type === 'Fabrication' ? 'Étiquette' : 'Demande');
      const s = el('select'); s.add(new Option('— à choisir —', ''));
      (it.choix || []).forEach(x => s.add(new Option(x.nom + (x.cep ? ' · ' + x.cep : '') + ' (' + x.id + ')', x.id)));
      if (it.demande && !(it.choix || []).some(x => x.id === it.demande)) s.add(new Option((it.nomDemande || it.demande) + ' (' + it.demande + ')', it.demande));
      s.value = it.demande || ''; s.onchange = () => modifier(it, { demande: s.value });
      l.append(s); corps.append(l);
    }
    const n = el('textarea'); n.rows = 2; n.value = it.note || ''; n.placeholder = 'Dictée'; n.setAttribute('aria-label', 'Dictée');
    n.onchange = () => modifier(it, { note: n.value });
    corps.append(n);
    corps.append(el('div', it.statut === 'pret' ? '✓ Prêt' : '⚠ ' + it.raison, it.statut === 'pret' ? 'mvOk' : 'mvAttention'));
    if (it.remplace) corps.append(el('div', '⚠ Remplace ' + it.remplace + ', avec ton accord.', 'mvAttention'));
    if (it.occupant && it.statut !== 'pret') {
      const b = el('button', it.occupant + ' n’est plus sur ce cep', 'mvOccupe');
      b.onclick = () => confirmer(b, 'Remplacer ' + it.occupant, () => {
        accords[it.token] = it.cep + '|' + it.occupant; avecAccords(liste);
        const y = window.scrollY; afficherActualiser($('mvActu'), null); window.scrollTo(0, y);
      });
      corps.append(b);
    }
    if (it.dejaEnPlace) {
      const b = el('button', it.enPlace ? '📍 Déjà en place : ajouter la photo' : '📍 Déjà en place : ajouter au registre', 'primary mvDep');
      b.onclick = () => { b.disabled = true; modifier(it, { action: 'Constaté' }); };
      corps.append(b);
    }
    if (it.deplacement) {
      const x = it.deplacement, b = el('button', '🔀 C’est un déplacement : ' + x.nom + ', ' + x.depuis + ' ➜ ' + it.cep, 'primary mvDep');
      b.onclick = () => { b.disabled = true; modifier(it, { action: 'Déplacé', depuis: x.depuis, etatAncien: x.etatAncien }); };
      corps.append(b);
    }
    const sup = el('button', '🗑 Supprimer cette saisie', 'mvSuppr');
    sup.onclick = () => confirmer(sup, 'Supprimer vraiment', async () => {
      sup.disabled = true;
      try { await api('supprimerCapture', [it.token]); liste = liste.filter(x => x.token !== it.token); c.remove(); note('Saisie supprimée (photo dans la corbeille du Drive pendant 30 jours).'); compter(); }
      catch (e) { sup.disabled = false; note('Suppression impossible : ' + e.message); }
    });
    corps.append(sup);
    // photo + repérage de l'étiquette
    if (it.photoId) photoImage(it.photoId).then(img => {
      const auto = it.type === 'Terrain' && it.action !== 'Retiré' ? (window.mvTrouverEtiquette ? mvTrouverEtiquette(img) : null) : null;
      it._auto = auto;
      const dessiner = () => {
        const f = focusManuel[it.token] || auto || { x: 0.5, y: 0.22 };
        const v = vignette(img, f, 96, 124, it.type === 'Fabrication' ? 1 : 3);
        v.title = 'Toucher pour viser l’étiquette';
        v.onclick = () => viser(img, f, nf => { focusManuel[it.token] = nf; dessiner(); });
        ph.replaceChildren(v);
        if (it.type === 'Terrain' && it.action !== 'Retiré' && it.action !== 'Observation') ph.append(el('small', focusManuel[it.token] ? 'visé à la main' : auto ? 'étiquette repérée' : 'à viser', auto || focusManuel[it.token] ? 'mvOk' : 'mvAttention'));
      };
      dessiner();
    }).catch(e => { ph.replaceChildren(el('small', 'photo indisponible', 'mvAttention')); });
    return c;
  }
  // Étiquette déjà en place : le nom (si le registre ne le connaît pas) et l'ancien ou le nouveau format.
  function champsConstat(it, corps) {
    const k = constats[it.token] = constats[it.token] || { nom: '', format: '', ok: '' };
    const revoir = () => { liste.forEach(x => { if (x.token === it.token) { delete x.nomLu; if (x.nomManquant) x.statut = 'a_completer'; } }); avecAccords(liste); const y = window.scrollY; afficherActualiser($('mvActu'), null); window.scrollTo(0, y); };
    const lf = el('label', 'Étiquette'), f = el('select');
    [['', 'Format non précisé'], ['V1', 'V1, ancien format'], ['V2', 'V2, nouveau format']].forEach(x => f.add(new Option(x[1], x[0])));
    f.value = k.format; f.onchange = () => { k.format = f.value; avecAccords(liste); };
    lf.append(f);
    if (!it.nomManquant) { corps.append(lf); return; }
    const l = el('label', 'Nom sur l’étiquette'), i = el('input'); i.value = k.nom; i.maxLength = 80; i.autocapitalize = 'characters'; i.autocomplete = 'off'; i.placeholder = 'NOM PRENOM'; i.className = 'mvNomLu';
    const b = el('button', '✓ Confirmer ce nom', 'primary mvDep');
    i.oninput = () => { k.nom = i.value.replace(/\s+/g, ' ').trim().toUpperCase(); if (k.ok) { k.ok = ''; it.statut = 'a_completer'; b.hidden = false; } };
    b.hidden = k.ok === it.cep && !!k.nom;
    b.onclick = () => { if (!k.nom) { note('Écris d’abord le nom qui est sur l’étiquette.'); i.focus(); return; } note(''); k.ok = it.cep; revoir(); };
    l.append(i); corps.append(l, lf, b);
    const autre = k.ok && (typeof inventory !== 'undefined' ? inventory : []).find(x => x.cep !== it.cep && cleNomMv(x.constate || x.source || '') === cleNomMv(k.nom));
    if (autre) corps.append(el('div', '⚠ Ce nom est aussi au cep ' + autre.cep + '. Si la personne a changé de cep, choisis « Déplacement ».', 'mvAttention'));
  }
  let modifEnCours = Promise.resolve();
  function modifier(it, champs) {
    note('Enregistrement de la correction…');
    modifEnCours = modifEnCours.then(async () => {
      try {
        await api('modifierCapture', [it.token, champs]);
        liste = avecAccords(await api('aTraiter'));
        note('✓ Correction enregistrée.');
        const box = $('mvActu'); if (!box.hidden && !enCours) { const y = window.scrollY; afficherActualiser(box, null); window.scrollTo(0, y); }
      } catch (e) { note('Correction non enregistrée : ' + e.message); }
    });
  }
  function viser(img, f, fini) {
    let d = $('mvViser');
    if (!d) { d = el('dialog'); d.id = 'mvViser'; d.className = 'mvViser'; document.body.append(d); }
    d.replaceChildren();
    d.append(el('p', 'Touche le centre de l’étiquette.', 'muted'));
    const wrap = el('div', null, 'mvViserImg'); const c = el('canvas');
    const W = Math.min(window.innerWidth - 40, 520), H = Math.round(W * img.naturalHeight / img.naturalWidth);
    c.width = W; c.height = H; c.style.width = W + 'px'; c.style.height = H + 'px';
    const g = c.getContext('2d');
    const rendu = p => { g.drawImage(img, 0, 0, W, H); g.strokeStyle = '#ffd34d'; g.lineWidth = 3; g.beginPath(); g.arc(p.x * W, p.y * H, 18, 0, 7); g.stroke(); };
    let cur = f; rendu(cur);
    c.onclick = e => { const r = c.getBoundingClientRect(); cur = { x: +((e.clientX - r.left) / r.width).toFixed(3), y: +((e.clientY - r.top) / r.height).toFixed(3) }; rendu(cur); };
    wrap.append(c); d.append(wrap);
    const ok = el('button', 'Valider', 'primary'); ok.onclick = () => { d.close(); fini(cur); };
    const non = el('button', 'Annuler'); non.onclick = () => d.close();
    const bt = el('div', null, 'mvBoutons'); bt.append(non, ok); d.append(bt);
    d.showModal();
  }
  async function lancerActualisation(box) {
    if (enCours) return;
    enCours = true; note('');
    const a = liste.filter(x => x.statut === 'pret' || x.statut === 'reference');
    const d = new Date(), p2 = n => String(n).padStart(2, '0');
    const lot = 'L' + d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + '-' + p2(d.getHours()) + p2(d.getMinutes()) + p2(d.getSeconds());
    box.replaceChildren();
    const prog = el('div', null, 'mvProg'); box.append(prog);
    const titre = el('p', 'Actualisation en cours… ne quitte pas cet écran.', 'mvEnCours'); prog.append(titre);
    const res = el('div'); prog.append(res);
    const patches = []; let ok = 0, ko = 0, coupe = false;
    for (let i = 0; i < a.length; i++) {
      const it = a[i];
      const ligne = el('div', '⏳ ' + (i + 1) + '/' + a.length + ' — ' + ((TYPES[it.action] || [, it.type === 'Fabrication' ? 'Étiquette imprimée' : it.action])[1]) + (it.cep ? ' ' + it.cep : ''), 'mvLigne');
      res.append(ligne);
      try {
        const p = { lot, token: it.token, action: it.action, cep: it.cep, demande: it.demande, note: it.note };
        if (it.remplace) p.occupant = it.remplace;
        if (it.action === 'Déplacé') { p.depuis = it.depuis; p.etatAncien = it.etatAncien || ''; }
        if (it.action === 'Constaté') { p.nom = it.nomLu || ''; p.format = it.format || ''; }
        if (it.photoId && it.type === 'Terrain' && ['Posé', 'Remplacé', 'Constaté', 'Déplacé'].includes(it.action)) {
          const img = await photoImage(it.photoId);
          const f = focusManuel[it.token] || it._auto || (window.mvTrouverEtiquette && mvTrouverEtiquette(img)) || { x: 0.5, y: 0.22 };
          p.focus = [f.x, f.y];
          if (it.action === 'Déplacé' || it.action === 'Posé' && it.actionDemande === 'Création') {
            ligne.textContent = '🎨 ' + (i + 1) + '/' + a.length + ' — carte pour ' + (it.nomDemande || '') + '…';
            // nouveau compagnon : la carte montre aussi sa place sur le plan ; un déplacement garde la carte simple
            const place = it.action === 'Posé' ? mvPlaceCep(it.cep, inventory) : null;
            p.carte = await mvDessinerCarte({ cep: it.cep, nom: it.nomDemande || '', photo: img, focus: f, place });
          }
        }
        let r;
        try { r = await api('appliquer', [p], { delai: 120000 }); }
        catch (e) {   // réseau coupé : la saisie est peut-être déjà rangée, on redemande une fois
          if (!/réseau|trop de temps|indisponible|illisible/.test(e.message)) throw e;
          await pause(4000);
          try { r = await api('appliquer', [p], { delai: 120000 }); }
          catch (e2) { if (!/déjà traitée/.test(e2.message)) throw e2; r = { resume: 'Rangé' + (it.cep ? ' — ' + it.cep : '') }; }
        }
        (r.patches || []).forEach(x => patches.push(x));
        ligne.textContent = '✓ ' + (r.resume || 'Rangé'); ligne.className = 'mvLigne mvOk'; ok++;
      } catch (e) { ligne.textContent = '⚠ ' + (it.cep || '') + ' — ' + e.message; ligne.className = 'mvLigne mvAttention'; ko++; }
    }
    try {
      titre.textContent = 'Mise à jour des cartes et des statistiques…';
      for (let i = 1; ; i++) {
        try { await api('finaliserLot', [lot, patches], { delai: 120000 }); break; }
        catch (e) { if (i === 3) throw e; await pause(3000 * i); }
      }
      if (ok) await rechargerDonnees();
      titre.textContent = ok + ' saisie' + (ok > 1 ? 's' : '') + ' rangée' + (ok > 1 ? 's' : '') + (ko ? ' · ' + ko + ' en erreur (restent dans la liste)' : '') + '.';
    } catch (e) {
      coupe = true;
      titre.textContent = ok + ' saisie' + (ok > 1 ? 's' : '') + ' rangée' + (ok > 1 ? 's' : '') + (ko ? ' · ' + ko + ' en erreur (restent dans la liste)' : '') + '. Réseau coupé : les cartes et les statistiques se mettront à jour toutes seules dès qu’il revient.';
    }
    titre.className = ko || coupe ? 'mvAttention' : 'mvOk';
    enCours = false; focusManuel = {};
    const fin = el('div', null, 'mvBoutons');
    const ret = el('button', 'Revoir la liste'); ret.onclick = () => ouvrir('Actualiser');
    const rap = el('button', 'Ouvrir le Rapport', 'primary'); rap.onclick = () => ouvrir('Rapport');
    fin.append(ret, rap); prog.append(fin);
    compter();
  }

  // ---------------------------------------------------------------- écran Observations
  async function ecranObservations(box) {
    box.append(el('p', 'Chargement…', 'muted'));
    let l;
    try { l = await api('listerObservations'); } catch (e) { box.replaceChildren(el('p', 'Impossible de charger : ' + e.message, 'mvErreur')); return; }
    afficherObservations(box, l);
  }
  function afficherObservations(box, l) {
    box.replaceChildren();
    const admin = moi && moi.role === 'admin';
    const afaire = l.filter(o => o.statut !== 'Traitée'), faites = l.filter(o => o.statut === 'Traitée');
    if (!afaire.length) box.append(el('p', 'Aucune observation en attente. 👍', 'mvVide'));
    const ul = el('div', null, 'mvListe'); box.append(ul);
    afaire.forEach(o => ul.append(carteObs(o, admin, box)));
    if (faites.length) {
      const det = el('details', null, 'mvFaites'); det.append(el('summary', 'Déjà traitées (' + faites.length + ')'));
      faites.forEach(o => det.append(carteObs(o, admin, box)));
      box.append(det);
    }
  }
  function carteObs(o, admin, box) {
    const c = el('div', null, 'mvSaisie mvObs' + (o.statut === 'Traitée' ? ' mvTraitee' : ''));
    const ph = el('div', null, 'mvPhoto'); c.append(ph);
    if (o.photo) {
      const i = el('img'); i.alt = ''; i.loading = 'lazy'; i.src = 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(o.photo) + '&sz=w400';
      i.onerror = () => { photoImage(o.photo).then(img => { i.src = img.src; }).catch(() => { i.replaceWith(el('small', 'photo indisponible', 'muted')); }); i.onerror = null; };
      i.onclick = () => { try { voirImage(o.photo, 'Observation ' + (o.cep || ''), ''); } catch (e) {} };
      ph.append(i);
    }
    const corps = el('div', null, 'mvCorps'); c.append(corps);
    const t = el('div', null, 'mvTete'); t.append(el('b', o.cep ? 'Cep ' + o.cep : 'Sans cep')); t.append(el('span', fmt(o.date), 'muted')); corps.append(t);
    corps.append(el('div', o.texte, 'mvTexte'));
    if (o.statut === 'Traitée') corps.append(el('small', '✓ Traitée le ' + fmt(o.traitee), 'mvOk'));
    if (admin) {
      const b = el('button', o.statut === 'Traitée' ? 'Remettre à traiter' : '✓ Traitée', o.statut === 'Traitée' ? 'mvLien' : 'primary');
      b.onclick = async () => {
        b.disabled = true;
        try { const l = await api('marquerObservation', [o.id, o.statut !== 'Traitée']); afficherObservations(box, l); compter(); }
        catch (e) { b.disabled = false; note('Impossible : ' + e.message); }
      };
      corps.append(b);
    }
    return c;
  }

  // ---------------------------------------------------------------- écran Accès (administrateur)
  async function ecranAcces(box) {
    box.append(el('p', 'Chargement…', 'muted'));
    try { afficherAcces(box, await api('listerAcces')); } catch (e) { box.replaceChildren(el('p', 'Impossible de charger : ' + e.message, 'mvErreur')); }
  }
  function afficherAcces(box, l) {
    box.replaceChildren();
    box.append(el('p', 'Seules ces adresses Google peuvent ouvrir l’appli. « Lecture seule » : consulter (Rechercher, Cartographie, Observations), sans rien modifier.', 'muted'));
    const ul = el('div', null, 'mvListe'); box.append(ul);
    l.forEach(x => {
      const r = el('div', null, 'mvAccesLigne');
      r.append(el('span', x.email, 'mvEmail'));
      r.append(el('span', x.role === 'admin' ? 'Administrateur' : 'Lecture seule', 'mvRole'));
      if (!x.fixe) {
        const b = el('button', 'Retirer', 'mvLien');
        b.onclick = () => confirmer(b, 'Retirer l’accès', async () => { try { afficherAcces(box, await api('changerAcces', [x.email, ''])); } catch (e) { note(e.message); } });
        r.append(b);
      } else r.append(el('small', 'compte de l’association', 'muted'));
      ul.append(r);
    });
    const f = el('div', null, 'mvAjout');
    const i = el('input'); i.type = 'email'; i.placeholder = 'adresse@gmail.com'; i.autocomplete = 'off';
    const s = el('select'); s.setAttribute('aria-label', 'Rôle'); i.setAttribute('aria-label', 'Adresse Gmail à ajouter'); s.add(new Option('Lecture seule', 'lecture')); s.add(new Option('Administrateur', 'admin'));
    const b = el('button', 'Ajouter', 'primary');
    b.onclick = async () => { b.disabled = true; try { afficherAcces(box, await api('changerAcces', [i.value.trim(), s.value])); note('✓ Accès ajouté.'); } catch (e) { b.disabled = false; note(e.message); } };
    f.append(i, s, b); box.append(el('h3', 'Ajouter une adresse')); box.append(f);
  }


  // ---------------------------------------------------------------- photos Drive
  // Les vignettes drive.google.com/thumbnail ne s'affichent que si le navigateur est connecté à un compte
  // Google qui voit le dossier (et accepte ses cookies). Sinon (ex. PC sur un autre compte), on passe par le serveur.
  const estVignette = u => /^https:\/\/drive\.google\.com\/thumbnail\?/.test(String(u || ''));
  let driveKo = LS.get('mv_driveKo') === '1';
  const VIGND = new Map(), VIGNP = new Map();
  // Photo qu'on vient de reprendre : Drive met quelques secondes à en faire une vignette, on montre celle du téléphone.
  const LOCALES = new Map();
  const photoLocale = u => LOCALES.size ? LOCALES.get(new URL(u).searchParams.get('id')) : undefined;
  function viaServeur(u) {
    if (VIGND.has(u)) return Promise.resolve(VIGND.get(u));
    if (VIGNP.has(u)) return VIGNP.get(u);
    const q = new URL(u), id = q.searchParams.get('id'), w = Number(String(q.searchParams.get('sz') || 'w800').replace(/\D/g, '')) || 800;
    const pr = lecture('vignette', [id, Math.min(w, 1000)]).then(d => { VIGND.set(u, d); VIGNP.delete(u); return d; }, e => { VIGNP.delete(u); throw e; });
    VIGNP.set(u, pr); return pr;
  }
  const descSrc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  if (descSrc && descSrc.set) Object.defineProperty(HTMLImageElement.prototype, 'src', {
    configurable: true, enumerable: descSrc.enumerable, get: descSrc.get,
    set(v) {
      const img = this;
      if (estVignette(v) && photoLocale(v)) { descSrc.set.call(img, photoLocale(v)); return; }
      if (estVignette(v) && session) {
        if (driveKo) { viaServeur(v).then(d => descSrc.set.call(img, d), () => descSrc.set.call(img, v)); return; }
      }
      descSrc.set.call(img, v);
    }
  });
  function sonderDrive(id) {
    if (driveKo || !id) return;
    const t = new Image();
    t.onerror = () => { driveKo = true; LS.set('mv_driveKo', '1'); };
    t.onload = () => { LS.del('mv_driveKo'); };
    descSrc.set.call(t, 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w64');
  }

  // ---------------------------------------------------------------- fiche du cep : recadrage manuel + historique daté
  const frDate = iso => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; };
  const cleNomMv = n => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const histCache = {};
  const FOC = () => { try { return CARTO_FOCUS; } catch (e) { return (window.__D && window.__D.CARTO_FOCUS) || {}; } };
  const PDATES = () => { try { return PHOTO_DATES; } catch (e) { return (window.__D && window.__D.PHOTO_DATES) || {}; } };
  function installerFiche(admin) {
    // Cadrage : CARTO_FOCUS[id] = [x, y] ou [x, y, zoom] (zoom choisi à la main, 1 = normal).
    const cadrerOrig = window.cartoCadrer;
    if (typeof cadrerOrig === 'function') window.cartoCadrer = function (elx, url, id, zoom, img) {
      // la miniature (zoom 6) a son propre cadrage s'il a été réglé : clé « id_m »
      if (LOCALES.has(id)) url = LOCALES.get(id);
      else if (driveKo && VIGND.has(url)) url = VIGND.get(url);
      const cle = zoom >= 5 && FOC()[id + '_m'] ? id + '_m' : id;
      const fp = FOC()[cle];
      const m = fp && fp.length > 2 && Number(fp[2]) > 0 ? Number(fp[2]) : 1;
      return cadrerOrig.call(this, elx, url, cle, zoom * m, img);
    };
    // Cartographie : statistiques des étiquettes (sans photo, ancien format V1, nouveau format V2)
    const indOrig = window.cartoIndicateurs;
    if (typeof indOrig === 'function') window.cartoIndicateurs = function (box) {
      const r = indOrig.apply(this, arguments);
      try { statsEtiquettes(box.querySelector('.cartoInd:last-of-type') || box); } catch (e) { console.warn('stats', e); }
      return r;
    };
    // Rang : repère les étiquettes V1 et celles à refaire.
    const sceneOrig = window.cartoScene;
    if (typeof sceneOrig === 'function') window.cartoScene = function (R) {
      const r = sceneOrig.apply(this, arguments);
      try { marquerRang(R); } catch (e) { console.warn('rang', e); }
      return r;
    };
    const ficheOrig = window.cartoFiche;
    if (typeof ficheOrig !== 'function') return;
    window.cartoFiche = function (f) {
      const r = ficheOrig.apply(this, arguments);
      const d = $('cartoFiche'); if (!d || !f) return r;
      try {
        const fig = d.querySelector('figure.cfPhoto:not(.cfFab)');
        const id = typeof cartoPhotoCep === 'function' ? cartoPhotoCep(f) : '';
        if (admin && fig && id) {
          const b = el('button', '✂ Recadrer la photo', 'mvRecBtn'); b.type = 'button';
          b.onclick = e => { e.stopPropagation(); ouvrirRecadrage(f, id); };
          fig.append(b);
        }
      } catch (e) {}
      try { if (admin) etiquetteFiche(d, f); } catch (e) { console.warn('étiquette', e); }
      try { if (admin) photoFiche(d, f); } catch (e) { console.warn('photo', e); }
      try { historiqueFiche(d, f); } catch (e) { console.warn('historique', e); }
      return r;
    };
  }

  // Cep qui porte encore une étiquette à l'ancien format : entouré sur la carte
  const estV1 = f => !!f.inv && ['occupe', 'poser', 'retirer'].includes(f.k) && formatEtiquette(f) === 'v1';
  function marquerRang(R) {
    const box = $('cartoRang'); if (!box || !R) return;
    const pieds = box.querySelectorAll('.cPied');
    R.ceps.forEach((f, i) => {
      if (!pieds[i]) return;
      const x = renouvellement(f), v1 = estV1(f);
      if (v1) pieds[i].classList.add('mvV1');
      if (x) pieds[i].append(el('span', x.fabrication === 'Imprimé' ? 'à remplacer' : x.fabrication === 'À préparer' ? 'à réimprimer' : 'sur le plateau', 'mvV1Badge mvAFaire'));
      else if (v1) pieds[i].append(el('span', 'V1', 'mvV1Badge'));
    });
  }
  // Les compteurs, la carte et le rang sont redessinés quand la fiche se ferme, sans perdre l'endroit où on était.
  function rafraichirCarteALaFermeture(d) {
    if (d.dataset.maj) return;
    d.dataset.maj = '1';
    d.addEventListener('close', () => {
      delete d.dataset.maj;
      if (!CARTO.D || !$('cartoRang')) return;
      const y = window.scrollY, vb = CARTO.vb.slice();
      ouvrirCarto(); cartoVue(vb, false); window.scrollTo(0, y);
    }, { once: true });
  }
  // Réponse du serveur reportée sur le cep, la carte et l'historique.
  function majFiche(f, r) {
    Object.assign(f.inv, { format: r.format, suite: r.suite, demande: r.demande, action: r.action, nomDemande: r.nomDemande });
    if (r.constate !== undefined) { f.inv.constate = r.constate; f.inv.etat = r.etat; }
    (r.demandes || []).forEach(d => {
      const t = f.travaux.find(x => x.id === d.id);
      if (t) Object.assign(t, d); else { f.travaux.push(d); if (!data.some(x => x.id === d.id)) data.push(d); }
    });
    histCache[f.cep] = null;
    const st = cartoStatut(f); f.k = st.k; f.v = st.v;
    if (f.el) f.el.setAttribute('class', cartoClasse(f));
  }
  // Étiquette du cep : la faire réimprimer (V1 ou V2), annuler la demande, ou noter qu'elle est déjà posée.
  const ouverte = t => !['Posé', 'Remplacé', 'Retiré', 'Annulé'].includes(t.terrain);
  const renouvellement = f => (f.travaux || []).find(t => t.action === 'Renouvellement' && ouverte(t));
  function etiquetteFiche(d, f) {
    const x = renouvellement(f);
    if (!f.inv || !x && (f.k !== 'occupe' || f.inv.demande || (f.travaux || []).some(ouverte))) return;   // cep sans parrain, ou autre demande en cours
    const bx = el('div', null, 'mvFmtChoix mvReimp'), m = el('p', '', 'mvFmtM');
    bx.append(el('div', 'Étiquette' + ({ v1: ' V1 · ancien format', v2: ' V2 · nouveau format' }[formatEtiquette(f)] || ''), 'mvFmtT'), m);
    m.textContent = !x ? 'Ancienne, abîmée ou à refaire ?'
      : '🖨 Réimpression ' + x.id + ' : ' + (x.fabrication === 'Imprimé' ? 'imprimée, à poser.' : x.fabrication === 'À préparer' ? 'demandée, elle partira avec le prochain plateau.' : 'déjà sur un plateau (' + x.fabrication + ').');
    const bouton = (texte, question, fn, fait) => {
      const b = el('button', texte); b.type = 'button';
      b.onclick = () => confirmer(b, question, async () => {
        const tous = bx.querySelectorAll('button'); tous.forEach(y => { y.disabled = true; });
        b.classList.remove('mvConfirme'); b.textContent = 'Enregistrement…';
        try {
          const r = await api(fn, [f.cep]);
          majFiche(f, r); window.cartoFiche(f); rafraichirCarteALaFermeture($('cartoFiche'));
          let m2 = document.querySelector('#cartoFiche .mvFmtM');
          if (m2) m2.textContent = '✓ ' + fait(r) + (fn === 'reimprimer' ? '' : ' ' + m2.textContent);
        } catch (e) { tous.forEach(y => { y.disabled = false; }); b.textContent = texte; m.textContent = 'Non enregistré : ' + e.message; }
      });
      bx.append(b);
    };
    if (!x) bouton('🖨 Réimprimer cette étiquette', 'Confirmer la réimpression', 'reimprimer', r => 'Envoyée en réimpression (' + r.id + '), elle partira avec le prochain plateau.');
    else {
      if (x.fabrication !== 'À préparer') bouton('✓ Elle est déjà posée', 'Confirmer : déjà posée', 'dejaPosee', r => r.id + ' notée posée.');
      bouton('Annuler la réimpression', 'Confirmer l’annulation', 'annulerReimpression', r => 'Réimpression ' + r.id + ' annulée.' + (x.fabrication === '3MF préparé' ? ' Elle est encore dans le fichier du plateau : retire-la dans Bambu.' : ''));
    }
    const ref = d.querySelector('.cfSig') || d.querySelector('.cfHist');
    if (ref) ref.before(bx); else d.append(bx);
  }
  // Photo du cep : la reprendre depuis la fiche, sans que ça compte comme une pose. L'ancienne reste dans le Drive.
  function photoFiche(d, f) {
    const x = f.inv;
    if (!x || !(x.constate || x.source) || /^(Libre|Retiré)/i.test(x.etat || '')) return;   // pas d'étiquette sur ce cep
    const prendre = cartoPhotoCep(f) ? '📷 Reprendre la photo' : '📷 Prendre la photo';
    const bx = el('div', null, 'mvFmtChoix mvReimp mvRephoto'), m = el('p', '', 'mvPhotoM'), entree = el('input'), zone = el('div');
    m.setAttribute('role', 'status'); m.hidden = true;
    entree.type = 'file'; entree.accept = 'image/*'; entree.setAttribute('capture', 'environment'); entree.hidden = true;
    const dire = t => { m.textContent = t; m.hidden = !t; };
    const bouton = (texte, clic) => { const b = el('button', texte); b.type = 'button'; b.onclick = clic; return b; };
    const occupe = v => bx.querySelectorAll('button').forEach(b => { b.disabled = v; });
    const fini = (r, message) => {
      x.photo = r.url; x.photoReprise = r.date; histCache[f.cep] = null;
      const fiche = $('cartoFiche');
      if (!fiche.open || CARTO.cep !== f.cep) return;   // une autre fiche a été ouverte entre-temps
      window.cartoFiche(f); rafraichirCarteALaFermeture(fiche); fiche.scrollTop = 0;
      const m2 = fiche.querySelector('.mvPhotoM'); if (m2) { m2.textContent = message; m2.hidden = false; }
    };
    const accueil = () => {
      zone.replaceChildren(bouton(prendre, () => entree.click()));
      if (!x.photoReprise) return;
      const b = bouton('Remettre la photo d’avant', () => confirmer(b, 'Confirmer : remettre l’ancienne', async () => {
        occupe(true); dire('Enregistrement…');
        try { fini(await api('annulerPhoto', [f.cep]), '✓ La photo d’avant est revenue.'); }
        catch (e) { occupe(false); dire('Non enregistré : ' + e.message); }
      }));
      zone.append(b);
    };
    entree.onchange = async () => {
      const fichier = entree.files[0]; entree.value = ''; if (!fichier) return;
      occupe(true); dire('Préparation de la photo…');
      let p; try { p = await preparerPhoto(fichier); } catch (e) { occupe(false); dire('Photo illisible. Réessaie.'); return; }
      const token = 'reprise-' + f.cep + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
      const img = el('img', null, 'mvRephotoImg'); img.alt = 'Nouvelle photo du cep ' + f.cep; img.src = p.jpeg;
      zone.replaceChildren(img, bouton('✓ Enregistrer cette photo', async () => {
        occupe(true); dire('Enregistrement…');
        try {
          const r = await api('reprendrePhoto', [{ token, cep: f.cep, photo: p.jpeg, focus: p.focus }], { delai: 120000 }), id = idDe(r.url);
          LOCALES.set(id, p.jpeg);
          if (p.focus) FOC()[id] = p.focus;
          fini(r, '✓ Nouvelle photo enregistrée. L’ancienne reste dans le Drive.');
        } catch (e) { occupe(false); dire('Non enregistré : ' + e.message + ' La photo est encore là, réessaie.'); }
      }), bouton('Recommencer la photo', () => entree.click()), bouton('Annuler', () => { dire(''); accueil(); }));
      dire('Elle remplacera la photo de la fiche.');
      img.onload = () => zone.scrollIntoView({ block: 'nearest' });
    };
    bx.append(el('div', 'Photo du cep', 'mvFmtT'), m, zone, entree); accueil();
    const ref = d.querySelector('.cfSig') || d.querySelector('.cfHist');
    if (ref) ref.before(bx); else d.append(bx);
  }
  async function preparerPhoto(fichier) {
    const img = await createImageBitmap(fichier), k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = el('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height); img.close();
    const vise = window.mvTrouverEtiquette && mvTrouverEtiquette(c), jpeg = c.toDataURL('image/jpeg', 0.8);
    c.width = c.height = 0;
    return { jpeg, focus: vise ? [vise.x, vise.y] : null };
  }
  // Format V1/V2, seulement pour suivre l'avancement (repères et statistiques) : relevé sur les photos ou déduit des poses.
  // À retirer quand tout le parc sera en V2 : formatEtiquette, estV1, le format dans le titre de la fiche et la tuile « Format des étiquettes ».
  function formatEtiquette(f) {
    const fmt = String((f.inv && f.inv.format) || '');
    const tr = (f.travaux || []).filter(t => ['Posé', 'Remplacé'].includes(t.terrain));
    const vu = fmt.match(/vérifié le (\d\d)\/(\d\d)\/(\d{4})/);   // constaté par Renaud, sauf si une étiquette a été posée depuis
    if (vu && !tr.some(t => (t.dateIntervention || '') >= vu[3] + '-' + vu[2] + '-' + vu[1])) return /ancien/i.test(fmt) ? 'v1' : 'v2';
    const neuf = tr.some(t => !/historique/i.test(t.lot || '') && (t.action === 'Création' || t.action === 'Renouvellement'));
    const aRenouveler = (f.travaux || []).some(t => t.action === 'Renouvellement' && !/^Réimpression/.test(t.lot || '') && !['Posé', 'Remplacé', 'Annulé'].includes(t.terrain));
    if (neuf) return 'v2';
    if (aRenouveler || /ancien/i.test(fmt) || /^À renouveler/i.test((f.inv && f.inv.suite) || '')) return 'v1';
    if (/r[ée]cent|nouveau/i.test(fmt)) return 'v2';
    return '?';
  }
  function statsEtiquettes(bx) {
    const D = CARTO && CARTO.D; if (!D || !bx) return;
    // ceps qui portent une étiquette sur le terrain (y compris ceux en attente de renouvellement)
    const occ = D.fiches.filter(f => f.k === 'occupe' || f.k === 'retirer' || (f.k === 'poser' && (f.travaux || []).some(t => t.action === 'Renouvellement' && !['Remplacé', 'Annulé'].includes(t.terrain))));
    let sansPhoto = 0, sansPhotoRenouv = 0, nbParr = 0; const c = { v1: 0, v2: 0, '?': 0 };
    occ.forEach(f => {
      const renouv = f.k === 'poser';
      if (!renouv) nbParr++;
      if (!(typeof cartoPhotoCep === 'function' && cartoPhotoCep(f))) { if (renouv) sansPhotoRenouv++; else sansPhoto++; }
      c[formatEtiquette(f)]++;
    });
    const t1 = el('div', null, 'ciTuile'); t1.append(el('div', String(sansPhoto), 'ciVal'), el('div', 'Ceps parrainés sans photo', 'ciLab'),
      el('div', 'sur ' + nbParr + ' ceps parrainés à jour · + ' + sansPhotoRenouv + ' en attente de renouvellement sans photo (photo prise à la pose)', 'ciDet'));
    const t2 = el('div', null, 'ciTuile mvTuileFormat');
    t2.append(el('div', 'Format des étiquettes', 'ciLab'));
    const l = el('div', null, 'mvFmt');
    [['v2', 'V2 nouveau format'], ['v1', 'V1 ancien format'], ['?', 'pas encore photographié']].forEach(([k, lib]) => { const r = el('div', null, 'mvFmtL f_' + (k === '?' ? 'nv' : k)); r.append(el('b', String(c[k])), el('span', lib)); l.append(r); });
    t2.append(l);
    bx.append(t1, t2);
  }

  function ouvrirRecadrage(f, id) {
    let dlg = $('mvRecadre');
    if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'mvRecadre'; document.body.append(dlg); }
    dlg.replaceChildren();
    const lire = k => { const q = FOC()[k] || FOC()[id] || [.53, .11]; return { px: Number(q[0]), py: Number(q[1]), zm: q.length > 2 && FOC()[k] ? Number(q[2]) : 1, modif: false }; };
    const ST = { fiche: lire(id), mini: lire(id + '_m') };
    let cible = 'fiche';
    let px = ST.fiche.px, py = ST.fiche.py, zm = ST.fiche.zm;
    dlg.append(el('h3', 'Recadrer la photo du cep ' + f.cep));
    const onglets = el('div', null, 'mvRecOnglets');
    const oF = el('button', 'Photo de la fiche', 'on'), oM = el('button', 'Miniature (liste et carte)');
    oF.type = oM.type = 'button'; onglets.append(oF, oM); dlg.append(onglets);
    dlg.append(el('p', 'Touche l’étiquette sur la photo : elle sera au centre. Puis règle le zoom.', 'muted'));
    const zone = el('div', null, 'mvRecZone');
    const img = new Image(); img.alt = 'Photo entière'; img.draggable = false;
    const croix = el('span', null, 'mvRecCroix');
    const cadreImg = el('div', null, 'mvRecIn'); cadreImg.append(img, croix); zone.append(cadreImg); dlg.append(zone);
    const tAp = el('div', 'Aperçu dans la fiche : fais glisser la photo du doigt, pince pour zoomer', 'mvRecT'); dlg.append(tAp);
    const apBox = el('div', null, 'mvRecApBox'); const ap = el('div', null, 'mvRecApercu'); apBox.append(ap); dlg.append(apBox);
    const zb = el('div', null, 'mvRecZoom');
    const moins = el('button', '−'), plus = el('button', '+'), zl = el('span');
    moins.type = plus.type = 'button';
    zb.append(moins, zl, plus); dlg.append(zb);
    const act = el('div', null, 'mvRecAct');
    const ann = el('button', 'Annuler'), ok = el('button', 'Enregistrer le cadrage', 'primary');
    ann.type = ok.type = 'button';
    act.append(ann, ok); dlg.append(act);
    const msg = el('p', '', 'muted'); dlg.append(msg);
    const url = 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w1000';
    const maj = () => {
      croix.style.left = (px * 100) + '%'; croix.style.top = (py * 100) + '%';
      zl.textContent = 'Zoom ×' + zm.toFixed(1).replace('.', ',');
      const k = cible === 'mini' ? id + '_m' : id, sauve = FOC()[k];
      FOC()[k] = [px, py, zm]; ST[cible] = { px, py, zm, modif: ST[cible].modif || !!ap.dataset.pret };
      try { window.cartoCadrer(ap, url, id, cible === 'mini' ? 6 : 3, img); } finally { if (sauve) FOC()[k] = sauve; else delete FOC()[k]; }
      ap.dataset.pret = '1';
    };
    const choisir = c => {
      cible = c; ({ px, py, zm } = ST[c]); delete ap.dataset.pret;
      oF.classList.toggle('on', c === 'fiche'); oM.classList.toggle('on', c === 'mini');
      ap.classList.toggle('mini', c === 'mini');
      tAp.textContent = (c === 'mini' ? 'Aperçu de la miniature' : 'Aperçu dans la fiche') + ' : fais glisser la photo du doigt, pince pour zoomer';
      maj();
    };
    oF.onclick = () => choisir('fiche'); oM.onclick = () => choisir('mini');
    img.onload = maj;
    img.onerror = () => { msg.textContent = 'Photo indisponible ici.'; };
    img.src = url;
    cadreImg.onclick = e => {
      const r = img.getBoundingClientRect();
      px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      maj();
    };
    // Glisser l'aperçu au doigt pour déplacer la photo, pincer pour zoomer.
    const doigts = new Map(); let ref = null;
    const etatRef = () => {
      const pts = [...doigts.values()];
      const bs = String(ap.style.backgroundSize || '').split(' ').map(parseFloat);
      ref = { pts: pts.map(q => ({ x: q.x, y: q.y })), px, py, zm, W: bs[0] || ap.clientWidth, H: bs[1] || ap.clientHeight,
        dist: pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0 };
    };
    ap.addEventListener('pointerdown', e => { e.preventDefault(); try { ap.setPointerCapture(e.pointerId); } catch (_) {} doigts.set(e.pointerId, { x: e.clientX, y: e.clientY }); etatRef(); });
    ap.addEventListener('pointermove', e => {
      if (!doigts.has(e.pointerId) || !ref) return;
      doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const pts = [...doigts.values()];
      if (pts.length > 1 && ref.dist) {
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        zm = Math.min(3, Math.max(0.4, ref.zm * d / ref.dist));
      } else {
        const p0 = ref.pts[0];
        px = Math.min(1, Math.max(0, ref.px - (e.clientX - p0.x) / ref.W));
        py = Math.min(1, Math.max(0, ref.py - (e.clientY - p0.y) / ref.H));
      }
      maj();
    });
    const lacher = e => { doigts.delete(e.pointerId); if (doigts.size) etatRef(); else ref = null; };
    ap.addEventListener('pointerup', lacher); ap.addEventListener('pointercancel', lacher);
    moins.onclick = () => { zm = Math.max(0.4, Math.round((zm - 0.2) * 10) / 10); maj(); };
    plus.onclick = () => { zm = Math.min(3, Math.round((zm + 0.2) * 10) / 10); maj(); };
    ann.onclick = () => dlg.close();
    ok.onclick = async () => {
      ok.disabled = true; msg.textContent = 'Enregistrement…';
      ST[cible] = { px, py, zm, modif: true };
      const arr = q => [Math.round(q.px * 1000) / 1000, Math.round(q.py * 1000) / 1000, q.zm];
      const patches = [];
      if (ST.fiche.modif) patches.push({ op: 'focus', id: id, v: arr(ST.fiche) });
      if (ST.mini.modif) patches.push({ op: 'focus', id: id + '_m', v: arr(ST.mini) });
      try {
        await api('majDonnees', [patches]);
        let dd = null; try { dd = JSON.parse(LS.get('mv_donnees') || 'null'); } catch (e) {}
        patches.forEach(p => { FOC()[p.id] = p.v; if (dd) (dd.CARTO_FOCUS = dd.CARTO_FOCUS || {})[p.id] = p.v; });
        try { if (dd) LS.set('mv_donnees', JSON.stringify(dd)); } catch (e) {}
        dlg.close();
        window.cartoFiche(f);
        try { const R = CARTO.rang && CARTO.D && CARTO.D.rangs.find(r => r.r === CARTO.rang); if (R && $('cartoRang') && $('cartoRang').children.length) cartoScene(R); } catch (e) {}
      } catch (e) { ok.disabled = false; msg.textContent = 'Non enregistré : ' + e.message; }
    };
    if (!dlg.open) dlg.showModal();
  }

  const LIB = {
    'Posé': ['🏷', 'Étiquette posée'], 'Remplacé': ['🔁', 'Étiquette renouvelée'], 'Retiré': ['✕', 'Étiquette retirée'],
    'Déplacé': ['🔀', 'Arrivé'], 'Départ': ['🔀', 'Déplacé'],
    'Constaté': ['📍', 'Déjà en place, ajouté au registre'], 'Reprise': ['📷', 'Photo reprise'], 'Imprimée': ['🖨', 'Étiquette imprimée'], 'Demande': ['✉', 'Demande']
  };
  async function historiqueFiche(d, f) {
    const h = d.querySelector('.cfHist'); if (!h) return;
    const cep = f.cep;
    let r = histCache[cep];
    if (!r) {
      const att = el('p', 'Chargement de l’historique…', 'muted mvHistAtt'); h.append(att);
      try { r = histCache[cep] = await api('historique', [cep]); } catch (e) { att.remove(); return; }
      att.remove();
      if (!d.open || CARTO.cep !== cep) return;
    }
    const ev = [];
    (r.ev || []).forEach(x => {
      if (x.type === 'En cours') return;
      const l = LIB[x.type] || ['•', x.type];
      let t = l[1];
      if (x.type === 'Demande') t += ' : ' + String(x.action || '').toLowerCase();
      if (x.type === 'Déplacé' && x.autre) t += ' du cep ' + x.autre;
      if (x.type === 'Départ' && x.autre) t += ' vers le cep ' + x.autre;
      let sous = x.nom || '';
      if (x.format && /ancien/i.test(x.format)) sous += ' · ancien format';
      if (x.id) sous += ' (' + x.id + ')';
      ev.push({ date: x.date, ico: l[0], t: t, sous: sous, type: x.type, nom: x.nom, avant: x.type === 'Reprise' ? x.avant : '' });
    });
    const pd = PDATES()[cep];
    if (pd) { const p = String(pd).split('|'); ev.push({ date: p[0], ico: '📷', t: 'Photo prise le ' + frDate(p[0]), sous: p[1] ? 'Photo de contrôle sur place' : 'Photo sur place (photos Amazon)', type: 'Photo' }); }
    if (r.source) ev.push({ date: '2026-11-15', ico: '📋', t: 'Sur la liste du registre', sous: r.source, type: 'Liste', nom: r.source });
    const RANG = { Liste: 0, Photo: 1, Demande: 2, 'Imprimée': 3, 'Posé': 4, 'Remplacé': 4, 'Déplacé': 4, 'Constaté': 4, 'Retiré': 5, 'Départ': 5, Reprise: 6 };
    ev.sort((a, b) => (a.date || '').localeCompare(b.date || '') || (RANG[a.type] || 0) - (RANG[b.type] || 0));
    // Parrains successifs, dans l'ordre
    const parr = [];
    ev.forEach(x => {
      const cur = parr[parr.length - 1], ouvert = cur && !cur.fin;
      if (['Posé', 'Remplacé', 'Déplacé', 'Constaté', 'Liste'].includes(x.type) && x.nom) {
        if (ouvert && cleNomMv(cur.nom) === cleNomMv(x.nom)) return;
        if (ouvert && x.type !== 'Liste') cur.fin = x.date;
        if (ouvert && x.type === 'Liste') return;
        parr.push({ nom: x.nom, debut: x.date, depuisListe: x.type === 'Liste', constate: x.type === 'Constaté' });
      } else if ((x.type === 'Retiré' || x.type === 'Départ') && ouvert) cur.fin = x.date || '?';
      else if (x.type === 'Départ') parr.push({ nom: x.nom, debut: '', fin: x.date || '?', depuisListe: true });
    });
    h.replaceChildren(el('h4', 'Historique'));
    const encours = (r.ev || []).filter(x => x.type === 'En cours');
    encours.forEach(x => { const p = el('div', null, 'mvHistEnCours'); p.append(el('b', '⏳ En cours : ' + String(x.action || '').toLowerCase()), el('span', (x.nom || '') + ' · ' + (x.etat || '') + (x.id ? ' (' + x.id + ')' : ''))); h.append(p); });
    if (parr.length) {
      h.append(el('div', parr.length > 1 ? 'Parrains successifs' : 'Parrain', 'mvHistSous'));
      const ul = el('div', null, 'mvParrains');
      parr.forEach(p => {
        const li = el('div', null, 'mvParrain' + (p.fin ? ' fini' : ''));
        li.append(el('b', p.nom));
        const deb = p.constate ? 'le ' + (frDate(p.debut) || '?') : p.depuisListe ? 'avant le 15/11/2026' : (frDate(p.debut) || 'date inconnue');
        const fin = frDate(p.fin) || 'date inconnue';
        li.append(el('span', p.constate ? 'vu en place ' + deb + (p.fin ? ', parti le ' + fin : '') : p.depuisListe ? 'déjà là ' + deb + (p.fin ? ', parti le ' + fin : '') : (p.fin ? 'du ' + deb + ' au ' + fin : 'depuis le ' + deb)));
        ul.append(li);
      });
      h.append(ul);
    }
    h.append(el('div', 'Chronologie', 'mvHistSous'));
    if (!ev.length) { h.append(el('p', 'Aucun événement enregistré sur ce cep.', 'muted')); return; }
    const tl = el('div', null, 'mvChrono');
    ev.slice().reverse().forEach(x => {
      const li = el('div', null, 'mvEvt t_' + (x.type || '').replace(/[^A-Za-zé]/g, ''));
      li.append(el('time', x.type === 'Liste' ? '15/11/2026' : (frDate(x.date) || '—')));
      const c = el('div'); c.append(el('b', x.ico + ' ' + x.t)); if (x.sous) c.append(el('span', x.sous));
      if (x.avant) { const b = el('button', 'Voir la photo d’avant', 'mvLien'); b.type = 'button'; b.onclick = () => voirImage(x.avant, 'Photo d’avant — ' + cep); c.append(b); }
      li.append(c); tl.append(li);
    });
    h.append(tl);
  }

  // ---------------------------------------------------------------- service worker (plein écran Android, démarrage rapide)
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();
