// POST /api/sheets
//   { action: 'get' | 'append' | 'update' | 'clear', range, values? }
//   { action: 'ensureTab', range: 'NomeDaAba' }   cria a aba se não existir
//   { action: 'info' }                              devolve o ID da planilha
import { google } from 'googleapis';
import { checkAuth } from './_auth.js';

function client() {
  const auth = new google.auth.JWT({
    email: process.env.GOOGLE_CLIENT_EMAIL,
    key: (process.env.GOOGLE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
    scopes: ['https://www.googleapis.com/auth/spreadsheets']
  });
  return google.sheets({ version: 'v4', auth });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  if (!checkAuth(req, res)) return;

  const { action, range, values } = req.body || {};
  const spreadsheetId = process.env.SID;
  if (!spreadsheetId) return res.status(500).json({ error: 'SID não configurado' });
  if (action === 'info') return res.json({ sid: spreadsheetId });
  if (!range) return res.status(400).json({ error: 'range obrigatório' });

  try {
    const api = client().spreadsheets;
    const s = api.values;
    let r;
    if (action === 'get') {
      r = await s.get({ spreadsheetId, range, valueRenderOption: 'FORMATTED_VALUE' });
      return res.json({ values: r.data.values || [] });
    }
    if (action === 'append') {
      r = await s.append({ spreadsheetId, range, valueInputOption: 'USER_ENTERED', insertDataOption: 'INSERT_ROWS', requestBody: { values } });
      return res.json({ updates: r.data.updates });
    }
    if (action === 'update') {
      r = await s.update({ spreadsheetId, range, valueInputOption: 'USER_ENTERED', requestBody: { values } });
      return res.json({ updatedCells: r.data.updatedCells });
    }
    if (action === 'clear') {
      await s.clear({ spreadsheetId, range });
      return res.json({ ok: true });
    }
    if (action === 'ensureTab') {
      const meta = await api.get({ spreadsheetId, fields: 'sheets.properties.title' });
      const exists = (meta.data.sheets || []).some(x => x.properties.title === range);
      if (!exists) await api.batchUpdate({ spreadsheetId, requestBody: { requests: [{ addSheet: { properties: { title: range } } }] } });
      return res.json({ ok: true, created: !exists });
    }
    return res.status(400).json({ error: 'action inválida' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Falha ao acessar a planilha' });
  }
}
