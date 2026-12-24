// Contrôle avant publication : syntaxe, fichiers gardés hors réseau, et ouverture de tous les écrans avec un serveur factice.
// Usage : node .github/verifier.js (demande playwright)
const http = require('http'), fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const A = path.join(__dirname, '..'), lire = f => fs.readFileSync(path.join(A, f), 'utf8');
for (const f of fs.readdirSync(A).filter(f => f.endsWith('.js'))) new vm.Script(lire(f), { filename: f });
const page = lire('index.html'), sw = lire('sw.js');
for (const m of page.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(m[1], { filename: 'index.html' });
for (const m of page.matchAll(/(?:src|href)="([\w./-]+)"/g)) assert.ok(fs.existsSync(path.join(A, m[1])), 'fichier absent : ' + m[1]);
for (const f of eval(sw.match(/const FICHIERS = (\[[\s\S]*?\]);/)[1])) assert.ok(fs.existsSync(path.join(A, f)), 'sw.js cite un fichier absent : ' + f);
const interdit = fs.readdirSync(A, { recursive: true }).filter(f => !/^\.git\//.test(f) && /(^|\/)(registre.*\.(json|xlsx)|donnees-appli.*|\.clasprc\.json|\.env.*)$/.test(f));
assert.deepEqual(interdit, [], 'données ou jetons dans le dépôt');
console.log('✓ syntaxe et fichiers');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.wasm': 'application/wasm', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json' };
const cep = (n, nom) => ({ cep: n, rang: +n.slice(0, 2), numero: +n.slice(2), source: nom, constate: nom, etat: nom ? 'Occupé' : 'Non vérifié', demande: '', photo: '', format: '', action: '', point: '' });
const R = { moi: { email: 'essai@example.org', role: 'admin', registre: '' }, demandes: [], inventaire: [cep('0101', 'FICTIF A'), cep('0102', '')], plateaux: [], nbAImprimer: 0, aTraiter: [], listerObservations: [], listerAcces: [], dernierLot: null, donnees: { version: '1', d: { report: [], plates: [], inventory: [['cep'], []], synthese: [], contact: 'Contact', CARTO_FOCUS: {} } } };
const srv = http.createServer((q, r) => {
  if (q.method === 'POST') { let b = ''; q.on('data', c => b += c).on('end', () => { const { fn } = JSON.parse(b); r.end(JSON.stringify(fn in R ? { ok: true, r: R[fn] } : { ok: false, err: 'essai' })); }); return; }
  let u = q.url.split('?')[0]; if (u === '/') u = '/index.html';
  if (u === '/config.js') { r.writeHead(200, { 'Content-Type': TYPES['.js'] }); return r.end("window.MAVIGNE_CONFIG={API:'/api',CLIENT_ID:'x'};"); }
  const f = path.join(A, u); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
}).listen(0, async () => {
  const erreurs = [];
  try {
    const br = await require('playwright').chromium.launch(), pg = await br.newPage({ viewport: { width: 390, height: 844 } });
    pg.on('pageerror', e => erreurs.push(e.message + ' ' + (e.stack || '').split('\n')[1])); pg.on('console', m => { if (/Content Security Policy/i.test(m.text())) erreurs.push(m.text()); }); pg.on('dialog', d => d.accept());
    await pg.route(u => !u.href.startsWith('http://localhost'), r => r.abort());
    await pg.goto('http://localhost:' + srv.address().port); await pg.waitForSelector('#mvConnexion'); console.log('✓ connexion');
    await pg.evaluate(() => localStorage.setItem('mv_session', 'essai')); await pg.reload(); await pg.waitForSelector('.mvPied');
    for (const m of ['Plateaux', 'Terrain', 'Rapport', 'Suppression', 'Actualiser', 'Observations', 'Recherche', 'Carto', 'Acces']) {
      await pg.evaluate(m => { document.getElementById('photo').click = () => {}; ouvrir(m); }, m); await pg.waitForTimeout(600);
      assert.ok(await pg.isVisible('#panel'), 'écran fermé : ' + m); assert.deepEqual(erreurs, [], m);
    }
    console.log('✓ tous les écrans s’ouvrent');
    // lecture d'une étiquette dessinée, dans le même ouvrier que le scanner
    const lu = await pg.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 900; c.height = 500; const x = c.getContext('2d');
      x.fillStyle = '#6d8b4f'; x.fillRect(0, 0, 900, 500); x.fillStyle = '#111'; x.fillRect(100, 160, 700, 190); x.fillStyle = '#fff'; x.font = 'bold 90px Arial'; x.textAlign = 'center'; x.fillText('VIGNOBLE', 450, 285);
      const w = new Worker('lecture.js'), i = await createImageBitmap(c);
      return new Promise((ok, non) => { setTimeout(() => non(Error('lecture trop longue')), 60000); w.onerror = e => non(Error(e.message)); w.onmessage = e => ok(JSON.stringify(e.data)); w.postMessage({ n: 1, image: i }, [i]); });
    });
    assert.match(lu, /VIGNOBLE/i, lu.slice(0, 300)); assert.deepEqual(erreurs, []); console.log('✓ lecture d’une étiquette');
    console.log('TOUT PASSE'); process.exit(0);
  } catch (e) { console.error(erreurs, e); process.exit(1); }
});
