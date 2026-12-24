// =====================================================================
// Ma Vigne — nouveaux compagnons (écran Intervention) :
//  - chez soi, « Préparer mes poses » : réserver un cep libre pour chacun, en commençant
//    par les rangs où il manque le moins de monde ;
//  - sur le terrain, « Qui poses-tu ? » : toucher la personne remplit son numéro.
// Réserver écrit le « Cep demandé » de sa demande dans le registre (serveur : reserver).
// =====================================================================
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const PREMIERS = 5;                  // rangs montrés avant « Voir les autres rangs »
  const CLE = 'mv_rangs_pris';         // ceps et demandes posés depuis le dernier « Actualiser » : { cep ou demande: heure }
  const lire = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const ecrire = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const elt = (tag, txt, cls) => { const e = document.createElement(tag); if (txt) e.textContent = txt; if (cls) e.className = cls; return e; };
  const VUE = 'mv_rangs_vue';          // dernière liste connue, pour le terrain sans réseau
  let boite = null, vue = lire(VUE, null), etat = 'charge', tous = false, propose = '';
  let personne = '';                   // demande choisie dans « Qui poses-tu ? »
  let cible = '';                      // demande pour laquelle on choisit un cep
  let enCours = false, info = '', alerte = false;

  // ------------------------------------------------------------ données
  // Le registre ne connaît une pose qu'après « Actualiser » : on écarte aussi les ceps
  // déjà utilisés dans les saisies en attente (sur le serveur ou encore dans ce téléphone).
  const occupeUnCep = a => a === 'Posé' || a === 'Remplacé' || a === 'Déplacé';
  function noterFile() {
    const pris = lire(CLE, {}); let neuf = false;
    fileTerrain.forEach(j => { if (occupeUnCep(j.p.action)) [cleCep(j.p.cep), j.p.demande].forEach(c => { if (c && !pris[c]) { pris[c] = Date.now(); neuf = true; } }); });
    if (neuf) ecrire(CLE, pris);
    return pris;
  }
  async function chargerAttente() {
    const debut = Date.now(), l = await mvApi('aTraiter'), avant = noterFile(), pris = {};
    // une pose partie pendant la lecture n'est pas forcément dans la réponse : on la garde
    Object.keys(avant).forEach(c => { if (avant[c] >= debut) pris[c] = avant[c]; });
    l.forEach(x => { if (x.type === 'Terrain' && occupeUnCep(x.action)) [cleCep(x.cep), x.demande].forEach(c => { if (c) pris[c] = debut; }); });
    ecrire(CLE, pris); noterFile();
  }
  const lecture = fn => new Promise((ok, ko) => google.script.run.withSuccessHandler(ok).withFailureHandler(ko)[fn]());
  async function charger() {
    etat = 'charge'; dessiner();
    const attente = chargerAttente().catch(() => {});
    try {
      const [inv, dem] = await Promise.all([lecture('inventaire'), lecture('demandes')]);
      if (!Array.isArray(inv) || !inv.length) throw new Error('Inventaire vide');
      inventory = inv; inventoryLive = true;
      await attente;
      vue = resumer(inv, dem.filter(d => !String(d.id).startsWith('TEST-')));
      ecrire(VUE, vue); etat = 'jour';
    } catch (e) { etat = 'hors'; }
    dessiner();
  }
  function resumer(inv, dem) {
    const rangs = new Map();
    for (const f of fusionner(inv, dem)) {
      const r = f.inv ? Number(f.inv.rang) : 0;
      if (!(r >= 1 && r <= 44) || cartoStatut(f).k !== 'libre') continue;
      if (!rangs.has(r)) rangs.set(r, { r, nom: f.inv.nomRang || '', ceps: [] });
      rangs.get(r).ceps.push(f.cep);
    }
    const gens = dem.filter(d => d.action === 'Création' && !['Posé', 'Remplacé', 'Retiré', 'Annulé'].includes(d.terrain) && d.fabrication !== 'Annulé')
      .map(d => ({ id: d.id, nom: d.nom, cep: cleCep(d.cep), imprimee: /^imprimé/i.test(d.fabrication) }));
    return { rangs: [...rangs.values()], gens };
  }
  // La liste moins ce qui vient d'être posé ; les rangs presque complets d'abord.
  function aJour() {
    const pris = noterFile();
    const rangs = vue.rangs.map(R => ({ r: R.r, nom: R.nom, ceps: R.ceps.filter(c => !pris[c]).sort() })).filter(R => R.ceps.length)
      .sort((a, b) => a.ceps.length - b.ceps.length || a.r - b.r);
    const gens = vue.gens.filter(g => !pris[g.id] && !(g.cep && pris[g.cep]));
    return { rangs, reserves: gens.filter(g => g.cep).sort((a, b) => a.cep.localeCompare(b.cep)), aPlacer: gens.filter(g => !g.cep) };
  }

  // ------------------------------------------------------------ numéro dans la dictée
  const NUMERO = /^\s*(?:cep\s*(?:n[°o]\s*)?)?(?:\d{3,4}|\d{1,2}\s+\d{2})(?=\D|$)[\s.,!]*/i;
  const NUMERO_SEUL = /^\s*(?:\d{3,4}|\d{1,2}\s+\d{2})\s*[.!]?\s*$/;
  function choisir(cep) {
    const n = $('note'); if (n.disabled) return;
    const suite = n.value.replace(NUMERO, '').trim();
    n.value = cep + (suite ? ' ' + suite : ''); propose = cep;
    n.dispatchEvent(new Event('input', { bubbles: true }));
  }
  // Un numéro dicté à la suite du cep proposé le remplace.
  function dicteeGagne() {
    const n = $('note');
    if (!propose || !n.value.startsWith(propose)) { propose = ''; return; }
    const suite = n.value.slice(propose.length);
    if (NUMERO_SEUL.test(suite)) { n.value = suite.trim(); propose = ''; marquer(); }
  }
  const cepNote = () => saisieTerrain('', $('note').value, '').cep || '';
  // La demande choisie part avec la photo, même si la liste cachée #demande s'est rechargée entre-temps.
  function joindreDemande() {
    if (mode !== 'Terrain' || retraitActif || $('action').value !== 'Posé') return;
    const s = $('demande');
    if (personne && ![...s.options].some(o => o.value === personne)) s.add(new Option(personne, personne));
    s.value = personne;
  }
  function choisirPersonne(g) {
    if ($('note').disabled) return;
    const memes = personne === g.id; personne = memes ? '' : g.id;
    if (memes) { if (cepNote() === g.cep) { $('note').value = ''; propose = ''; } } else { choisir(g.cep); boite.querySelector('details').open = false; }   // le bouton photo reste à portée
    joindreDemande(); marquer();
  }
  function marquer() {
    if (!boite || !vue) return;
    const cep = cepNote(), g = vue.gens.find(x => x.id === personne);
    const allumer = (b, on) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); };
    boite.querySelectorAll('.mvRangsCep').forEach(b => allumer(b, !cible && b.textContent === cep));
    boite.querySelectorAll('.mvPersonne').forEach(b => allumer(b, b.dataset.id === personne));
    const c = boite.querySelector('.mvRangsChoix'); if (!c) return;
    c.textContent = !g ? (cep && propose ? '✓ Cep ' + cep + ' noté à l’étape 3.' : '')
      : !cep ? g.nom + ' : dicte le numéro du cep à l’étape 3.'
      : cep === g.cep ? '✓ ' + g.nom + ' au ' + cep + '. Prends la photo.'
      : '⚠ ' + g.nom + ' ira au ' + cep + ' au lieu du ' + g.cep + '.';
  }

  // ------------------------------------------------------------ réservation
  async function ecrireReservation(fn, args, texte) {
    if (enCours) return;
    enCours = true; info = 'Enregistrement…'; alerte = false; dessiner();
    try { await mvApi(fn, args); cible = ''; info = texte; }
    catch (e) { info = e.message; alerte = true; }
    enCours = false;
    await charger();
  }
  const reserver = (g, cep) => ecrireReservation('reserver', [g.id, cep], '✓ ' + g.nom + ' : cep ' + cep + ' réservé.');
  const liberer = g => ecrireReservation('annulerReservation', [g.id], g.nom + ' : réservation du ' + g.cep + ' annulée.');

  // ------------------------------------------------------------ affichage
  const bouton = (txt, cls, fn, gele) => { const b = elt('button', txt, cls); b.type = 'button'; b.onclick = fn; b.disabled = !!gele; return b; };
  const places = n => n + ' place' + (n > 1 ? 's' : '');
  function dessiner() {
    const visible = mode === 'Terrain' && !retraitActif && $('action').value === 'Posé';
    boite.hidden = !visible; if (!visible) return;
    const qui = boite.querySelector('.mvQui'), corps = boite.querySelector('.mvRangsCorps'), resume = boite.querySelector('summary small');
    qui.replaceChildren(); corps.replaceChildren();
    if (!vue) {
      resume.textContent = etat === 'charge' ? 'Chargement…' : 'Pas de réseau';
      corps.append(elt('p', etat === 'charge' ? 'Lecture du registre…' : 'La liste s’affichera quand le réseau reviendra. Tu peux dicter le numéro comme d’habitude.', 'muted'));
      if (etat === 'hors') corps.append(bouton('Réessayer', 'mvRangsPlus', charger));
      return;
    }
    const L = aJour(), hors = etat === 'hors', gele = enCours || hors;
    // 1. sur le terrain : la personne
    if (L.reserves.length) {
      qui.append(elt('div', 'Qui poses-tu ?', 'etape'));
      const g = elt('div', '', 'mvPersonnes');
      L.reserves.forEach(x => { const b = bouton('', 'mvPersonne', () => choisirPersonne(x)); b.dataset.id = x.id; b.append(elt('span', x.nom), elt('b', x.cep)); g.append(b); });
      qui.append(g);
    }
    const choix = elt('div', '', 'mvRangsChoix'); choix.setAttribute('role', 'status'); qui.append(choix);
    // 2. chez soi : préparer
    resume.textContent = L.aPlacer.length ? L.aPlacer.length + ' à placer' : L.rangs.length ? 'Rang ' + L.rangs[0].r + ' : ' + places(L.rangs[0].ceps.length) : 'Tous les rangs sont complets';
    if (hors) corps.append(elt('p', 'Pas de réseau : c’est la dernière liste connue, et on ne peut pas réserver.', 'mvAttention'));
    if (info) { const p = elt('p', info, alerte ? 'mvAttention' : 'mvOk'); p.setAttribute('role', 'status'); corps.append(p); }
    corps.append(elt('div', 'Nouveaux compagnons', 'mvRangsSous'));
    const libres = [].concat(...L.rangs.map(R => R.ceps)), tousGens = [...L.aPlacer, ...L.reserves];
    if (!tousGens.length) corps.append(elt('p', 'Aucun nouveau compagnon en attente dans le registre.', 'muted'));
    if (cible && !tousGens.some(x => x.id === cible)) cible = '';
    L.aPlacer.forEach((x, i) => corps.append(ligneGens(x, libres[i], gele)));
    L.reserves.forEach(x => corps.append(ligneGens(x, '', gele)));
    const titre = elt('div', 'Rangs à compléter', 'mvRangsSous'); titre.id = 'mvRangsTitre'; corps.append(titre);
    const pour = tousGens.find(x => x.id === cible);
    corps.append(elt('p', !L.rangs.length ? 'Tous les rangs sont complets.' : pour ? 'Touche un cep pour le réserver à ' + pour.nom + '.' : 'Les rangs où il manque le moins de monde d’abord. Vérifie sur place que le cep est bien libre et en bon état.', pour ? 'mvRangsPour' : 'muted'));
    (tous ? L.rangs : L.rangs.slice(0, PREMIERS)).forEach(R => {
      const l = elt('div', '', 'mvRangsLigne'), t = elt('div', '', 'mvRangsTitre'), g = elt('div', '', 'mvRangsCeps');
      t.append(elt('b', 'Rang ' + R.r), elt('span', R.nom), elt('em', places(R.ceps.length)));
      R.ceps.forEach(c => g.append(bouton(c, 'mvRangsCep', () => { if (pour) reserver(pour, c); else choisir(c); }, pour && gele)));
      l.append(t, g); corps.append(l);
    });
    if (L.rangs.length > PREMIERS) corps.append(bouton(tous ? 'Voir moins de rangs' : 'Voir les ' + (L.rangs.length - PREMIERS) + ' autres rangs', 'mvRangsPlus', () => { tous = !tous; dessiner(); }));
    marquer();
  }
  function ligneGens(x, propos, gele) {
    const l = elt('div', '', 'mvGens' + (cible === x.id ? ' on' : '')), t = elt('div', '', 'mvGensNom'), a = elt('div', '', 'mvGensAct');
    t.append(elt('b', x.nom), elt('small', (x.cep ? 'Cep ' + x.cep + ' réservé' : 'Pas encore de cep') + (x.imprimee ? '' : ' · étiquette pas encore imprimée')));
    if (propos) a.append(bouton('Réserver ' + propos, 'mvRangsRes', () => reserver(x, propos), gele));
    a.append(bouton(cible === x.id ? 'Laisser' : x.cep ? 'Changer' : 'Autre cep', 'mvRangsPlus', () => { cible = cible === x.id ? '' : x.id; info = ''; dessiner(); if (cible) $('mvRangsTitre').scrollIntoView({ block: 'start', behavior: 'smooth' }); }, gele));
    if (x.cep) a.append(bouton('Annuler', 'mvRangsPlus', () => liberer(x), gele));
    l.append(t, a); return l;
  }

  function installer() {
    boite = elt('div', '', 'mvRangs'); boite.id = 'mvRangs'; boite.hidden = true;
    const d = elt('details'), s = elt('summary'); d.open = lire('mv_rangs_ouvert', false);
    s.append(elt('span', 'Préparer mes poses'), elt('small')); d.append(s, elt('div', '', 'mvRangsCorps'));
    d.addEventListener('toggle', () => ecrire('mv_rangs_ouvert', d.open));
    boite.append(elt('div', '', 'mvQui'), d);
    $('obsBtn').after(boite);
    const n = $('note');
    n.addEventListener('input', e => { if (!e.isComposing) dicteeGagne(); marquer(); });
    ['compositionend', 'change'].forEach(ev => n.addEventListener(ev, dicteeGagne));
    document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#send')) { dicteeGagne(); joindreDemande(); } }, true);
    // majChoixInt passe à l'ouverture de l'écran, à chaque changement de type et après chaque enregistrement
    const orig = window.majChoixInt;
    window.majChoixInt = function () {
      const r = orig.apply(this, arguments);
      try {
        if (personne) {   // enregistré, ou autre type choisi : on oublie la personne et le numéro qu'elle avait rempli
          const g = vue && vue.gens.find(x => x.id === personne);
          if ($('action').value !== 'Posé' || !$('note').value) { if (g && cepNote() === g.cep) $('note').value = ''; if ($('demande').value === personne) $('demande').value = ''; personne = ''; }
        }
        dessiner();
      } catch (e) { console.warn('rangs', e); }
      return r;
    };
    const ouvrirOrig = window.ouvrir;
    window.ouvrir = function (m) {
      personne = cible = info = propose = '';
      const r = ouvrirOrig.apply(this, arguments);
      if (m === 'Terrain' && mode === 'Terrain') charger();
      return r;
    };
  }
  window.mvRangs = { installer };
})();
