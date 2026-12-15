/* Camada de dados da Lojinha do Perigo.
   Expõe window.LojinhaRT com a mesma interface que o app usava no claude.ai:
   use('mcp') -> planilha | use('db') -> fotos/config | use('assets') -> upload | use('downloads') -> baixar arquivos.
   Tudo passa pelas rotas /api (Vercel), protegidas por senha. */
(function () {
  const KEY = 'lojinha_pw';
  const pw = () => {
    let p = sessionStorage.getItem(KEY);
    if (!p) { p = prompt('Senha de acesso:') || ''; sessionStorage.setItem(KEY, p); }
    return p;
  };

  async function call(url, opts = {}) {
    let r;
    try {
      r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), 'x-app-password': pw() } });
    } catch (e) { throw { code: 'server_unavailable', message: 'sem conexão' }; }
    if (r.status === 401) { sessionStorage.removeItem(KEY); throw { code: 'unauthorized', message: 'Senha incorreta' }; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw { code: r.status === 415 ? 'unsupported_type' : 'server_unavailable', message: j.error || 'Erro ' + r.status };
    return j;
  }

  const sheets = (action, range, values) =>
    call('/api/sheets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, range, values }) });

  /* ---- planilha ---- */
  const mcp = {
    async callTool(_server, tool, a) {
      if (tool === 'get_values') return { payload: await sheets('get', a.range) };
      if (tool === 'update_values') return { payload: await sheets('update', a.range, a.values) };
      if (tool === 'update_formulas') return { payload: await sheets('update', a.range, a.formulas) };
      if (tool === 'append_values') return { payload: await sheets('append', a.range, a.values) };
      throw { code: 'not_in_manifest', message: 'ação desconhecida: ' + tool };
    }
  };

  /* ---- fotos e configurações: guardadas na aba AppDados da própria planilha (chave | JSON) ---- */
  const TAB = 'AppDados';
  let cache = {}, rows = {}, listeners = [], ready = null;
  const notify = () => listeners.forEach(f => { try { f() } catch (e) {} });

  async function pull() {
    const r = await sheets('get', TAB + '!A1:B3000');
    const next = {}, rw = {};
    (r.values || []).forEach((v, i) => {
      if (!v[0]) return;
      rw[v[0]] = i + 1;
      if (v[1]) { try { next[v[0]] = JSON.parse(v[1]); } catch (e) {} }
    });
    rows = rw;
    if (JSON.stringify(next) !== JSON.stringify(cache)) { cache = next; notify(); }
  }
  const init = () => ready || (ready = sheets('ensureTab', TAB).then(pull).catch(e => { ready = null; throw e; }));
  setInterval(() => { if (ready && document.visibilityState === 'visible') pull().catch(() => {}); }, 20000);

  async function setDoc(path, obj) {
    await init();
    const json = JSON.stringify(obj);
    if (rows[path]) {
      await sheets('update', `${TAB}!A${rows[path]}:B${rows[path]}`, [[path, json]]);
    } else {
      const r = await sheets('append', `${TAB}!A1:B1`, [[path, json]]);
      const m = String((r.updates || {}).updatedRange || '').match(/![A-Z]+(\d+)/);
      if (m) rows[path] = +m[1];
    }
    cache[path] = obj; notify();
  }
  async function delDoc(path) {
    await init();
    if (rows[path]) await sheets('update', `${TAB}!A${rows[path]}:B${rows[path]}`, [[path, '']]);
    delete cache[path]; notify();
  }
  const listen = (fn, err) => { listeners.push(fn); init().then(fn).catch(e => err && err(e)); };

  const db = {
    doc: path => ({
      set: o => setDoc(path, o),
      delete: () => delDoc(path),
      onSnapshot: (cb, err) => listen(() => cb({ exists: path in cache, data: () => cache[path] }), err)
    }),
    collection: name => ({
      onSnapshot: (cb, err) => listen(() => cb({
        docs: Object.keys(cache).filter(k => k.startsWith(name + '/')).map(k => ({ id: k.slice(name.length + 1), data: () => cache[k] }))
      }), err)
    })
  };

  /* ---- imagens (Vercel Blob) ---- */
  const assets = {
    async upload(blob) {
      const ext = ({ 'image/png': '.png', 'image/webp': '.webp', 'image/svg+xml': '.svg' })[blob.type] || '.jpg';
      const j = await call('/api/upload?name=' + encodeURIComponent('img' + ext), { method: 'POST', headers: { 'Content-Type': blob.type || 'image/jpeg' }, body: blob });
      return { url: j.url, id: j.url };
    },
    async delete(id) { await call('/api/upload?url=' + encodeURIComponent(id), { method: 'DELETE' }); }
  };

  /* ---- download de arquivos pelo navegador ---- */
  const downloads = {
    async save({ filename, data }) {
      const u = URL.createObjectURL(data), a = document.createElement('a');
      a.href = u; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 4000);
    }
  };

  window.LojinhaRT = {
    use: async name => ({ mcp, db, assets, downloads })[name] || null,
    info: () => sheets('info')
  };
})();
