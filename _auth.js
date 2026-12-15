// Protege as rotas /api com uma senha compartilhada (header x-app-password).
export function checkAuth(req, res) {
  const pass = process.env.APP_PASSWORD;
  if (!pass || req.headers['x-app-password'] !== pass) {
    res.status(401).json({ error: 'Não autorizado' });
    return false;
  }
  return true;
}
