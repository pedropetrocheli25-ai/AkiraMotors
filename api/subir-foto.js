// POST /api/subir-foto  -> guarda una foto en Supabase Storage y devuelve su enlace publico.
// Solo el dueño (Firebase Auth + coleccion admins; el cajero no). Variables del servidor:
// SUPABASE_URL, SUPABASE_SERVICE_KEY, SUPABASE_BUCKET
const API_KEY = 'AIzaSyAU77yzh7Tm3RPuuvVcxlCt26u2ljmsBK0';
const FS = 'https://firestore.googleapis.com/v1/projects/akiramotors-cc498/databases/(default)/documents/';

module.exports.config = { api: { bodyParser: false } };

function readBody(req, max) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > max) { reject(new Error('big')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function kind(b) {
  if (b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return ['image/webp', 'webp'];
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ['image/jpeg', 'jpg'];
  if (b.length > 8 && b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG') return ['image/png', 'png'];
  return null;
}

async function checkOwner(token) {
  const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + API_KEY, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: token })
  });
  if (!r.ok) return false;
  const j = await r.json();
  const uid = j.users && j.users[0] && j.users[0].localId;
  if (!uid) return false;
  const d = await fetch(FS + 'admins/' + encodeURIComponent(uid), { headers: { Authorization: 'Bearer ' + token } });
  if (!d.ok) return false;
  const doc = await d.json();
  const f = doc.fields || {};
  // Igual que en las reglas: sin "role" o distinto de 'cajero' es dueño
  return !!(f.isAdmin && f.isAdmin.booleanValue === true) && !(f.role && f.role.stringValue === 'cajero');
}

module.exports = Object.assign(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.status(405).json({ error: 'Metodo no permitido' }); return; }
  const base = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_KEY, bucket = process.env.SUPABASE_BUCKET;
  const faltan = [];
  if (!base) faltan.push('SUPABASE_URL');
  if (!key) faltan.push('SUPABASE_SERVICE_KEY');
  if (!bucket) faltan.push('SUPABASE_BUCKET');
  if (faltan.length) { res.status(503).json({ error: 'Supabase no esta configurado en el servidor', code: 'no_config', faltan }); return; }
  try {
    const m = String(req.headers.authorization || '').match(/^Bearer (.+)$/);
    if (!m || !(await checkOwner(m[1]))) { res.status(401).json({ error: 'Sin autorizacion' }); return; }
    const body = await readBody(req, 3 * 1024 * 1024).catch(() => null);
    if (!body || !body.length) { res.status(413).json({ error: 'Archivo vacio o mayor a 3 MB' }); return; }
    const k = kind(body);
    if (!k) { res.status(415).json({ error: 'Solo imagenes WebP, JPG o PNG' }); return; }
    const path = 'akira/' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8) + '.' + k[1];
    const up = await fetch(base + '/storage/v1/object/' + encodeURIComponent(bucket) + '/' + path, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, apikey: key, 'Content-Type': k[0], 'Cache-Control': 'max-age=31536000' },
      body
    });
    if (!up.ok) {
      const t = await up.text();
      res.status(502).json({ error: 'Supabase rechazo la subida: ' + t.slice(0, 160) }); return;
    }
    res.status(200).json({ url: base + '/storage/v1/object/public/' + encodeURIComponent(bucket) + '/' + path });
  } catch (e) { res.status(500).json({ error: 'Error al subir la foto' }); }
}, { config: { api: { bodyParser: false } } });
