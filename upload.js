// POST   /api/upload?name=foto.jpg   (corpo = bytes da imagem)  ->  { url }
// DELETE /api/upload?url=<url do blob>
import { put, del } from '@vercel/blob';
import { checkAuth } from './_auth.js';

export const config = { api: { bodyParser: false } };

const OK_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'];

export default async function handler(req, res) {
  if (!checkAuth(req, res)) return;

  try {
    if (req.method === 'POST') {
      const type = String(req.headers['content-type'] || '').split(';')[0];
      if (!OK_TYPES.includes(type)) return res.status(415).json({ error: 'Tipo de imagem não suportado' });
      const name = String(req.query.name || 'img').replace(/[^\w.\-]/g, '_');
      const blob = await put(`lojinha/${name}`, req, { access: 'public', addRandomSuffix: true, contentType: type });
      return res.json({ url: blob.url });
    }
    if (req.method === 'DELETE') {
      const url = String(req.query.url || '');
      if (!/^https:\/\/[\w-]+\.public\.blob\.vercel-storage\.com\//.test(url)) return res.status(400).json({ error: 'url inválida' });
      await del(url);
      return res.json({ ok: true });
    }
    return res.status(405).end();
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Falha no armazenamento de imagens' });
  }
}
