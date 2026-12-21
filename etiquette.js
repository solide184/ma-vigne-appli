// Ma Vigne — repérage automatique de l'étiquette sur une photo de cep.
// L'étiquette = bande sombre (noire / bleu nuit) avec texte blanc, souvent sous
// une petite plaque claire « N° xx ». On cherche la plus grosse bande de ce type,
// plutôt au centre de la photo (le poteau photographié est au premier plan).
// Renvoie { x, y } en fractions de la largeur / hauteur (centre de l'étiquette),
// ou null si rien de convaincant.
(function (global) {
  function mvTrouverEtiquette(source, dbg) {
    const W = 480;
    const sw = source.naturalWidth || source.videoWidth || source.width;
    const sh = source.naturalHeight || source.videoHeight || source.height;
    if (!sw || !sh) return null;
    const H = Math.max(1, Math.round(W * sh / sw));
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(source, 0, 0, W, H);
    const px = g.getImageData(0, 0, W, H).data;
    const N = W * H;
    const L = new Float32Array(N), bleu = new Uint8Array(N), clair = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const r = px[i * 4], v = px[i * 4 + 1], b = px[i * 4 + 2];
      const l = 0.299 * r + 0.587 * v + 0.114 * b; L[i] = l;
      const d = b - r;
      // bande de l'étiquette : bleu nuit / noir bleuté (pas le ciel, pas les guirlandes bleu vif)
      bleu[i] = (l < 75 && d >= 10 && d <= 95 && b >= v - 3 && b < 150) || (l < 35 && d >= 3) ? 1 : 0;
      clair[i] = l > 165 ? 1 : 0;
    }
    // images intégrales : somme rapide sur n'importe quel rectangle
    const W1 = W + 1;
    const IB = new Int32Array(W1 * (H + 1)), IC = new Int32Array(W1 * (H + 1));
    for (let y = 0; y < H; y++) {
      let sb = 0, sc = 0;
      for (let x = 0; x < W; x++) {
        const i = y * W + x; sb += bleu[i]; sc += clair[i];
        IB[(y + 1) * W1 + x + 1] = IB[y * W1 + x + 1] + sb;
        IC[(y + 1) * W1 + x + 1] = IC[y * W1 + x + 1] + sc;
      }
    }
    const somme = (I, x0, y0, x1, y1) => {   // [x0,x1) × [y0,y1), bornée à l'image
      x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W, x1); y1 = Math.min(H, y1);
      if (x1 <= x0 || y1 <= y0) return [0, 1];
      return [I[y1 * W1 + x1] - I[y0 * W1 + x1] - I[y1 * W1 + x0] + I[y0 * W1 + x0], (x1 - x0) * (y1 - y0)];
    };
    const frac = (I, x0, y0, x1, y1) => { const r = somme(I, x0, y0, x1, y1); return r[0] / r[1]; };
    let best = null;
    for (const w of [14, 17, 21, 26, 32, 39, 48, 58]) {
      const h = Math.max(5, Math.round(w * 0.38));
      const pas = Math.max(2, Math.round(w / 8));
      for (let y = 0; y + h <= H * 0.85; y += pas) {
        for (let x = 0; x + w <= W; x += pas) {
          const nv = frac(IB, x, y, x + w, y + h);
          if (nv < 0.38) continue;
          const br = frac(IC, x, y, x + w, y + h);
          if (br < 0.02 || br > 0.45) continue;
          const dessus = frac(IB, x, y - h, x + w, y), dessous = frac(IB, x, y + h, x + w, y + 2 * h);
          const contraste = nv - Math.max(dessus, dessous);
          if (contraste < 0.18) continue;
          const plaque = frac(IC, x + w * 0.25, y - h, x + w * 0.75, y);
          const cx = (x + w / 2) / W, cy = (y + h / 2) / H;
          const centre = 1 - Math.min(0.85, Math.abs(cx - 0.5) * 1.5);
          const haut = cy < 0.5 ? 1 : cy < 0.7 ? 0.4 : 0.15;
          const texte = br > 0.05 && br < 0.38 ? 1.3 : 1;
          const score = contraste * nv * Math.sqrt(w) * centre * haut * texte * (plaque > 0.15 ? 1.4 : 1) * 10;
          if (!best || score > best.score) best = { score, x: cx, y: cy, w: w / W, h: h / H };
        }
      }
    }
    c.width = c.height = 0;
    if (!best || best.score < 3) return null;
    return { x: +best.x.toFixed(3), y: +best.y.toFixed(3), w: +best.w.toFixed(3), h: +best.h.toFixed(3), score: Math.round(best.score) };
  }
  global.mvTrouverEtiquette = mvTrouverEtiquette;
})(typeof window !== 'undefined' ? window : this);
