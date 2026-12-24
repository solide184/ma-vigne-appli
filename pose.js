// =====================================================================
// Ma Vigne — scanner dans l'écran « Intervention », pour Renouvellement, Déplacement et Observation.
// L'étiquette lue donne le cep (à choisir si plusieurs ceps portent ce nom) ; un numéro dicté passe toujours devant.
// Déplacement : l'étiquette lue donne l'ancien cep, le nouveau reste dicté. Nouveau compagnon ne change pas : tout à la voix.
// Rien n'est enregistré ici : le cep est affiché, puis « Enregistrer » suit le chemin habituel.
// La lecture se fait dans le téléphone (scanner.js, lecture.js).
// =====================================================================
(function () {
  'use strict';
  const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
  const TYPES = ['Remplacé', 'Déplacé', 'Observation'];
  let lu = null;                     // dernière étiquette lue { lignes, plaque, … }
  let cep = '', choix = [], info = '', enCours = false, essai = 0;

  const type = () => $('action').value;
  const actif = () => mode === 'Terrain' && !retraitActif && TYPES.includes(type());

  // ---------------------------------------------------------------- registre
  let D = null, cle = [], copie = false;
  function registre() {
    const garde = k => { try { const l = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
    // pas de réseau, ou réponse pas encore arrivée : dernière lecture gardée dans le téléphone
    if (!data.length) { const l = garde('mv_demandes').filter(x => !String(x.id).startsWith('TEST-')); if (l.length) data = l; }
    if (!inventoryLive && !copie) { copie = true; const l = garde('mv_inventaire'); if (l.length) inventory = l; }
    if (!D || cle[0] !== inventory || cle[1] !== data) { D = cartoDonnees(); cle = [inventory, data]; }
    return D;
  }
  const fiche = c => registre().fiches.find(f => f.cep === c);
  const place = f => 'Rang ' + f.inv.rang + (f.inv.nomRang ? ' · ' + f.inv.nomRang : '') + ' · position ' + (f.inv.position || '?');
  // numéro dicté qui passe devant le scan ; pour un déplacement, il en faut deux (« 36 04 vers 36 07 »), un seul est le nouveau cep
  const deplace = () => type() === 'Déplacé';
  const dicte = () => { const t = $('note').value; if (deplace()) { const l = cepsDictes(t); return l.length > 1 ? l[0] : ''; } return saisieTerrain('', t, '-').cep || ''; };
  const cepFinal = () => dicte() || cep;

  // étiquette lue → { sur, cep, nom } ou { choix:[{cep, nom}], exact }
  function comprendre(o) {
    const r = mvLecture.rattacher(o, mvScanner.fiches(registre())), a = r.choix[0]; if (!a) return {};
    if (r.sur) return { sur: true, cep: a.cep, nom: a.nom };
    return { exact: a.part >= 0.85, choix: r.choix.filter(x => x.score >= a.score - 0.15 || x.part >= a.part - 0.02).map(x => ({ cep: x.cep, nom: x.nom })) };
  }
  function appliquer() {
    cep = ''; choix = []; info = ''; if (!lu) return;
    const r = comprendre(lu), texte = '« ' + lu.lignes.join(' ') + ' »';
    if (r.cep) cep = r.cep;
    else if (r.choix) { choix = r.choix; info = 'Je lis ' + texte + (!r.exact ? '. Le plus proche :' : choix.length > 1 ? '. Lequel est-ce ?' : '. Est-ce bien cette étiquette ?'); }
    else info = 'Je lis ' + texte + ', mais je ne trouve pas ce nom dans le registre. Dicte le numéro.';
  }

  // ---------------------------------------------------------------- lecture
  // L'étiquette visée : la plus grande, à taille proche celle du milieu
  function principale(l, W, H) {
    const poids = o => o.t * (1 - 0.8 * Math.hypot((o.boite.x + o.boite.w / 2) / W - 0.5, (o.boite.y + o.boite.h / 2) / H - 0.5)); return l.slice().sort((a, b) => poids(b) - poids(a))[0];
  }
  async function lirePhoto(source) {   // source : toile, ou photo prise avec le scanner
    const moi = ++essai; enCours = true; info = 'Lecture de l’étiquette…'; dessiner();
    try {
      await mvScanner.preparer(t => { if (moi === essai) { info = t; dessiner(); } });
      const c = await source(), l = await mvScanner.lire(c), o = l.length ? principale(l, c.width, c.height) : null; c.width = c.height = 0;
      if (moi !== essai) return;
      enCours = false; lu = o; if (o) appliquer(); else { appliquer(); info = 'Je n’ai pas réussi à lire l’étiquette. Scanne-la, ou dicte.'; }
    } catch (e) {
      if (moi !== essai) return;
      enCours = false; console.warn('pose', e);
      info = !navigator.onLine || e.message === 'téléchargement' || e.name === 'TypeError' ? 'Le scanner a besoin d’internet la première fois. Dicte le numéro.' : 'L’étiquette n’a pas pu être lue. Dicte le numéro.';
    }
    redessiner();
  }
  // La photo de l'intervention montre l'étiquette : on la lit, sans rien demander, si le cep manque encore.
  async function lirePhotoPrise() {
    if (!actif() || !photo || lu || cep || enCours || dicte()) return;
    if (!(await mvScanner.dejaLa())) return;   // jamais de gros téléchargement sans l'avoir demandé
    const p = photo; if (!actif() || lu || enCours) return;
    await lirePhoto(async () => { const i = new Image(); i.src = p; await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext('2d').drawImage(i, 0, 0); return c; });
    mvScanner.liberer();
  }
  // Caméra en direct (direct.js)
  const pourDirect = {
    async lireImage(toile) {
      const [o] = await mvScanner.lire(toile, true); if (!o || !actif()) return null;
      const r = comprendre(o), texte = o.lignes.join(' '), n = (r.choix || []).length;
      // plusieurs ceps du même nom : inutile d'insister, on passe au choix
      const memes = r.exact && n > 1 && r.choix.every(x => x.nom === r.choix[0].nom);
      const base = { o, texte, choix: n || (r.nom ? 1 : 0), garder() {}, fort: false };
      if (r.cep) return Object.assign(base, { sur: true, cep: r.cep, nom: r.nom, place: place(fiche(r.cep)) });
      if (memes) return Object.assign(base, { sur: true, cep: r.choix[0].nom, numero: '', nom: r.choix[0].nom, place: n + ' étiquettes portent ce nom' });
      return Object.assign(base, { sur: false });
    },
    scanner: ([f]) => lirePhoto(() => mvScanner.ouvrirPhoto(f)),
    trouve(l) { essai++; enCours = false; lu = l.o; appliquer(); redessiner(); }
  };
  function scanner() {
    if (enCours) return;
    const entree = document.getElementById('mvPosePhoto'), appareil = () => { mvScanner.preparer().catch(() => {}); entree.click(); };
    if (window.mvDirect && mvDirect.possible()) mvDirect.ouvrir(appareil, pourDirect); else appareil();
  }

  // ---------------------------------------------------------------- affichage
  function bouton(txt, cls, f) { const b = el('button', txt, cls); b.type = 'button'; b.onclick = f; return b; }
  function ligneChoix(titre, gros, sous, f) {
    const b = bouton(null, 'mvScanChoix', f); if (gros) b.append(el('b', gros));
    const t = el('span'); t.append(el('strong', titre)); if (sous) t.append(el('span', sous)); b.append(t); return b;
  }
  function dessiner() {
    const box = document.getElementById('mvPose'); if (!box) return;
    box.hidden = !actif(); if (box.hidden) return;
    const c = cepFinal(), out = document.getElementById('mvPoseRes');
    $('etNote').textContent = deplace() ? cep ? '3. Dicte le nouveau cep' : '3. Scanne l’étiquette, ou dicte l’ancien cep puis le nouveau' : type() === 'Remplacé' ? '3. Scanne l’étiquette, ou dicte le cep' : '3. Scanne l’étiquette et dicte ton observation';
    if (deplace() && cep) $('note').placeholder = 'Micro du clavier, puis par ex. « 36 07 »';
    box.querySelector('.mvScanBtn').classList.toggle('occupe', enCours);
    out.replaceChildren();
    if (info && !dicte()) { const p = el('p', info, 'mvPoseInfo' + (enCours ? ' actif' : '')); p.setAttribute('role', 'status'); out.append(p); }
    if (!dicte()) for (const x of choix) {
      const f = fiche(x.cep); out.append(ligneChoix(x.nom, x.cep, f ? place(f) : '', () => { cep = x.cep; choix = []; info = ''; msg(''); redessiner(); }));
    }
    if (!c || deplace() && dicte()) return;   // déplacement dicté en entier : le récapitulatif habituel suffit
    const f = fiche(c), nom = f ? f.inv.constate || f.inv.source || '' : '', d = el('div', null, 'mvPoseCep' + (nom ? '' : ' attention')), t = el('span');
    if (deplace()) t.append(el('small', 'Ancien cep')); t.append(el('strong', nom || (f ? '⚠ Personne d’inscrit sur ce cep.' : '⚠ Ce cep n’existe pas dans le registre.'))); if (f) t.append(el('small', place(f)));
    d.append(el('b', c), t); if (cep && !dicte()) d.append(bouton('Effacer', 'mvPoseLien', () => { cep = ''; lu = null; info = ''; redessiner(); }));
    out.append(d);
  }
  const redessiner = () => { majPhotoBtn(); majDeplacement(); };   // remet aussi les textes et le récapitulatif du déplacement
  function remettre() { essai++; lu = null; enCours = false; appliquer(); }

  // ---------------------------------------------------------------- enregistrement : le chemin habituel, avec le cep trouvé
  function avantEnvoi() {
    const c = cepFinal();
    if (!c && enCours) return 'Lecture de l’étiquette en cours, encore une seconde…';
    if (!c && choix.length) return 'Choisis d’abord la bonne étiquette, ou dicte le numéro.';
    if (cep && !deplace()) $('cep').value = c;
    return '';
  }
  function installer() {
    const box = document.getElementById('mvPose'); if (!box) return;
    const b = bouton(null, 'mvScanBtn', scanner), x = el('input'), r = el('div');
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M7 9.5h10M7 14.5h6"/></svg><span>Scanner l’étiquette</span>';
    x.type = 'file'; x.accept = 'image/*'; x.id = 'mvPosePhoto'; x.hidden = true; x.setAttribute('capture', 'environment');
    x.onchange = () => { const l = [...x.files]; x.value = ''; if (l.length) pourDirect.scanner(l); };
    r.id = 'mvPoseRes'; box.append(b, x, r);
    $('note').addEventListener('input', () => { if (actif()) dessiner(); });
    $('photo').addEventListener('click', () => mvScanner.liberer());   // toute la mémoire pour l'appareil photo
    // la photo est prête quand l'aperçu est chargé
    $('preview').addEventListener('load', () => { if (mode === 'Terrain') lirePhotoPrise(); });

    const ouvrirAvant = window.ouvrir, choisirAvant = window.choisirInt, majAvant = window.majPhotoBtn, envoyerAvant = window.envoyer0, deplacerAvant = window.saisieDeplacement;
    window.ouvrir = function () { const v = ouvrirAvant.apply(this, arguments); remettre(); if (mode === 'Terrain' && !retraitActif) chargerInventaire(); dessiner(); return v; };
    window.choisirInt = function () { const t = type(), v = choisirAvant.apply(this, arguments); if (type() !== t) { appliquer(); dessiner(); lirePhotoPrise(); } return v; };
    window.majPhotoBtn = function () { const v = majAvant.apply(this, arguments); dessiner(); return v; };
    // l'ancien cep vient du scan : la dictée n'a plus qu'à donner le nouveau
    window.saisieDeplacement = function (note) {
      if (!actif() || !cep) return deplacerAvant(note);
      const l = cepsDictes(note); if (l.length > 1) return deplacerAvant(note);
      return l.length ? deplacerAvant(cep + ' vers ' + l[0]) : { erreur: 'Dicte le nouveau cep (ex. « 36 07 »).' };
    };
    window.envoyer0 = function () {
      const e = actif() ? avantEnvoi() : ''; if (e) { msg(e); return; }
      const jeton = token; let v;
      try { v = envoyerAvant.apply(this, arguments); }
      finally {
        if (token !== jeton) { remettre(); dessiner(); }   // enregistré : on repart à vide
        else if (actif()) $('cep').value = '';
      }
      return v;
    };
  }
  window.mvPose = { installer, comprendre };
})();
