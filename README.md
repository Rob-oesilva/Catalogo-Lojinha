# Lojinha do Perigo — Catálogo e Vendas

App de catálogo e vendas para tablet e celular, ligado a uma planilha do Google.

## Estrutura

```
index.html                 página e estilos
js/app.js                  lógica do app
js/api.js                  camada de dados: planilha, fotos, imagens e downloads (chama /api)
api/sheets.js              função Vercel: lê e grava no Google Sheets
api/upload.js              função Vercel: guarda fotos no Vercel Blob
api/_auth.js               senha de acesso às rotas /api
assets/logo-lojinha.png    ícone da loja
```

## Como o app funciona

- **Catálogo:** busca, filtros por tipo e marca, preço à vista e parcelado, selo "Indisponível" quando o estoque zera.
- **Produtos:** cadastrar, editar e desativar, com SKU automático (linhas no Catálogo, Tabela de Preços e Estoque).
- **Vendas:** cliente com telefone, preço pela forma de pagamento, crediário, cancelamento com devolução ao estoque.
- **Mensagem ao cliente:** confirmação editável, enviada pelo WhatsApp (wa.me).
- **Vitrine e catálogo em imagens:** exibição sem dados internos e imagens com 8 produtos cada.

## Planilha

Abas: Catálogo (A–O, coluna Ativo S/N), Tabela de Preços, Estoque, Vendas (A–AL), Clientes.
A aba **AppDados** (chave | JSON) é criada sozinha pelo app e guarda os links das fotos e as configurações (logo, link do QR).
O ID da planilha **não fica no código**: é a variável de ambiente `SID`.

## Configuração

1. **Google Cloud:** crie um projeto, ative a *Google Sheets API*, crie uma *service account* e gere uma chave JSON.
2. **Planilha:** compartilhe-a (como Editor) com o e-mail da service account.
3. **Variáveis de ambiente** (veja `.env.example`): `SID`, `GOOGLE_CLIENT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `APP_PASSWORD`.
4. **Vercel Blob:** no projeto, Storage → Create → Blob (cria `BLOB_READ_WRITE_TOKEN`).

## Rodar localmente

```bash
npm i -g vercel
npm install
vercel dev
```

## Deploy

```bash
git init && git add . && git commit -m "Lojinha do Perigo"
git branch -M main
git remote add origin <url-do-repositorio-privado>
git push -u origin main
```

Depois importe o repositório em vercel.com/new (Framework: *Other*) e cadastre as variáveis de ambiente.

## Segurança

A planilha guarda nomes e telefones de clientes (LGPD).

- Mantenha o repositório **privado**.
- Nunca versione `.env`, chaves da service account ou o ID da planilha.
- As rotas `/api` exigem `APP_PASSWORD`. Considere também ativar a *Password Protection* da Vercel.
- Se for uso corporativo, confirme com Arquitetura e Infra/Cibersegurança antes de publicar em hospedagem externa.
