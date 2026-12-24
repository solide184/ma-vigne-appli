// =====================================================================
// Ma Vigne — ESSAI : caméra en direct dans le scanner (écran Rechercher).
// Le numéro du cep s’affiche quand la même lecture sûre revient deux fois de suite, ou tout de suite si la plaque « N° » confirme le nom ;
// le bouton rond prend la photo et lance le scan habituel.
// Pour retirer l'essai : enlever ce fichier (index.html, sw.js) ; le scanner reprend l'appareil photo.
// =====================================================================
(function () {
  'use strict';
  const el = (tag, txt, cls) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
  const LENT = 5000;            // au-delà, le direct n'aide pas : on conseille la photo
  let ecran = null, flux = null, refuse = false, tour = 0, suite = null;

  const possible = () => !refuse && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) &&
    typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap !== 'undefined';

  function couper(f) { if (f) f.getTracks().forEach(t => t.stop()); }
  function fermer() {
    tour++; couper(flux); flux = null;
    if (ecran) { ecran.remove(); ecran = null; document.documentElement.classList.remove('mvDirectOuvert'); if (window.mvScanner) mvScanner.dessiner(); }
    const s = suite; suite = null; if (s && s.ferme) s.ferme();
  }

  // appareilPhoto : ouvre l'appareil photo du téléphone, comme avant
  // Par défaut, le direct sert l'écran Rechercher. Un autre écran donne ses propres fonctions :
  //   Intervention (pose.js) : lireImage(toile), scanner([photo]) et trouve(lecture), appelée quand une lecture est confirmée (la caméra se ferme alors toute seule) ;
  //   tour du parc (tour.js) : la caméra reste ouverte. entete() → titre du haut ; lu(lecture, image entière) et photo(fichier) → ce qu'il faut afficher ; ferme().
  async function ouvrir(appareilPhoto, pour) {
    pour = pour || mvScanner;
    fermer(); const moi = ++tour; suite = pour;
    ecran = el('div', null, 'mvDirect'); ecran.setAttribute('role', 'dialog'); ecran.setAttribute('aria-label', 'Scanner en direct');
    const video = el('video'); video.muted = true; video.playsInline = true; video.setAttribute('playsinline', '');
    const cadre = el('div', null, 'mvDirectCadre'), info = el('div', 'Ouverture de la caméra…', 'mvDirectInfo'); info.setAttribute('role', 'status');
    const bas = el('div', null, 'mvDirectBas');
    const x = el('button', 'Fermer', 'mvDirectTexte'), photo = el('button', null, 'mvDirectPhoto'), autre = el('button', 'Appareil photo', 'mvDirectTexte');
    [x, photo, autre].forEach(b => { b.type = 'button'; }); photo.setAttribute('aria-label', 'Prendre la photo');
    const tete = el('div', pour.entete ? pour.entete() : '', 'mvDirectTete'); tete.hidden = !pour.entete;
    bas.append(x, photo, autre); ecran.append(video, cadre, tete, info, bas); document.body.append(ecran); document.documentElement.classList.add('mvDirectOuvert');
    const dire = (t, trouve) => { if (moi !== tour) return; info.replaceChildren(...[].concat(t)); info.classList.toggle('trouve', !!trouve); cadre.classList.toggle('trouve', !!trouve); };
    const etat = { pause: false, relire: false, entete: () => { if (pour.entete) tete.textContent = pour.entete(); } };
    const classique = () => { fermer(); appareilPhoto(); };
    x.onclick = fermer; autre.onclick = classique;
    photo.onclick = async () => {
      if (!flux || !video.videoWidth) return classique();   // caméra pas prête : appareil photo du téléphone
      photo.disabled = true;
      try {
        const f = await prendre(video); if (moi !== tour) return;
        if (!pour.photo) { fermer(); pour.scanner([f]); return; }
        etat.pause = true; dire('Lecture de la photo…');
        const m = await pour.photo(f); if (moi !== tour) return;
        etat.entete(); dire(m || 'Vise une étiquette dans le cadre', !!m); etat.relire = true; photo.disabled = false;
      } catch (e) { console.warn('photo', e); if (moi === tour) { photo.disabled = false; dire('La photo n’a pas marché. Touche « Appareil photo ».'); } }
      finally { etat.pause = false; }
    };
    // la lecture se prépare pendant que la caméra s'ouvre
    const pret = mvScanner.preparer(t => { if (flux) dire(t); }).then(() => { if (moi === tour) mvScanner.chauffer(); }); pret.catch(() => {});
    try {
      const f = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
      if (moi !== tour) { couper(f); return; }
      flux = f; video.srcObject = f; await video.play();
    } catch (e) {
      if (moi !== tour) return;
      refuse = true; console.warn('caméra', e && e.name); classique(); return;   // refusée ou absente : comme avant, et pour les fois suivantes aussi
    }
    suivre(moi, video, cadre, dire, pret, pour, etat);
  }

  // Photo à la meilleure qualité disponible ; à défaut, l'image de la caméra
  async function prendre(video) {
    try {
      if (window.ImageCapture) {
        const p = new ImageCapture(flux.getVideoTracks()[0]).takePhoto();
        const b = await Promise.race([p, new Promise((_, non) => setTimeout(() => non(new Error('délai')), 4000))]);
        if (b && b.size) { const i = await createImageBitmap(b), assez = i.width * i.height >= video.videoWidth * video.videoHeight; i.close(); if (assez) return b; }
      }
    } catch (e) { console.warn('takePhoto', e && e.message); }
    const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight; c.getContext('2d').drawImage(video, 0, 0);
    return new Promise((oui, non) => c.toBlob(b => b ? oui(b) : non(new Error('image')), 'image/jpeg', 0.95));
  }

  // Partie de l'image visible dans le cadre à l'écran
  function decouper(video, cadre, image) {
    const v = video.getBoundingClientRect(), r = cadre.getBoundingClientRect(), W = video.videoWidth, H = video.videoHeight;
    const k = Math.max(v.width / W, v.height / H), x = (r.left - v.left - (v.width - W * k) / 2) / k, y = (r.top - v.top - (v.height - H * k) / 2) / k, w = r.width / k, h = r.height / k;
    const e = Math.min(1, 900 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * e); c.height = Math.round(h * e);
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(image || video, x, y, w, h, 0, 0, c.width, c.height); return c;
  }

  async function suivre(moi, video, cadre, dire, pret, pour, etat) {
    try { await pret; }
    catch (e) { dire('Le scanner a besoin d’internet la première fois. Tu peux fermer et taper le nom.'); return; }
    dire('Vise une étiquette dans le cadre');
    let avant = '', affiche = '', ratees = 0, erreurs = 0; const temps = [], plein = pour.lu && document.createElement('canvas');   // l'image entière d'où vient la lecture
    while (moi === tour) {
      if (document.hidden) { fermer(); return; }
      if (etat.pause || video.readyState < 2) { await new Promise(r => setTimeout(r, 200)); continue; }
      if (etat.relire) { etat.relire = false; avant = affiche = ''; ratees = -4; }   // laisse le temps de lire le résultat de la photo
      if (plein) { plein.width = video.videoWidth; plein.height = video.videoHeight; plein.getContext('2d').drawImage(video, 0, 0); }
      const t = Date.now(), c = decouper(video, cadre, plein);
      let l = null; try { l = await pour.lireImage(c); erreurs = 0; } catch (e) { if (moi !== tour) return; if (++erreurs > 2) { dire('Le direct ne marche pas sur ce téléphone. Prends la photo avec le bouton rond.'); return; } }
      if (moi !== tour) return;
      if (etat.pause) { c.width = c.height = 0; continue; }
      temps.push(Date.now() - t);
      const lent = temps.length > 3 && temps.slice(-3).every(x => x > LENT);
      if (l && l.sur) {
        ratees = 0;
        if ((l.cep === avant || l.fort) && l.cep !== affiche) {   // même cep deux fois de suite, ou nom et plaque d'accord : on l'affiche
          affiche = l.cep;
          if (pour.lu) { const m = await pour.lu(l, plein); if (moi !== tour) return; if (!etat.pause) { etat.entete(); dire(m, true); } }
          else { const s = el('span'); s.append(el('strong', l.nom), el('small', l.place)); dire(l.numero === '' ? [s] : [el('b', l.cep), s], true); l.garder(); }
          if (navigator.vibrate) navigator.vibrate(60);
          if (pour.trouve) { setTimeout(() => { if (moi === tour) { fermer(); pour.trouve(l); } }, 700); return; }
        } else if (l.cep !== avant && affiche && l.cep !== affiche) { affiche = ''; dire('Lecture…'); }
        avant = l.cep;
      } else if (++ratees >= 2) {
        avant = affiche = '';
        dire(lent ? 'Le direct est lent sur ce téléphone. Prends plutôt la photo.' : l && l.choix ? 'Je lis « ' + l.texte + ' », mais je ne suis pas sûr. Prends la photo.' : ratees > 5 ? 'Je n’arrive pas à lire. Rapproche-toi, ou prends la photo.' : 'Vise une étiquette dans le cadre');
      }
      c.width = c.height = 0;
      await new Promise(r => setTimeout(r, 40));
    }
  }

  document.addEventListener('visibilitychange', () => { if (document.hidden) fermer(); });
  window.addEventListener('pagehide', fermer);
  window.mvDirect = { possible, ouvrir, fermer };
})();
