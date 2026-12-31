# 📡 TôAki — Sistema de Tags NFC Inteligentes

Sistema responsivo para criar, gerenciar e publicar links personalizados (`https://toaki.net.br/nomeabc`) para gravação em **tags NFC** acopladas em **chaveiros impressos em 3D**, coleiras de pets, mochilas infantis e objetos pessoais.

## Estrutura dos 3 Formulários / Páginas

1. **`index.html` — Painel Administrativo & Cadastro de Tags** *(protegido por senha)*
   - Tela de login (Supabase Auth em produção ou senha local no modo demo).
   - Cadastro completo de novas tags com geração automática da **extensão única (chave primária)**.
   - Listagem de todas as tags com busca, filtro por categoria, **Modal NFC + QR Code** (com gravação direta via Web NFC no Android Chrome) e botão **Baixar HTML Estático**.
2. **`editar.html` — Edição Completa da Tag** *(protegido por senha)*
   - Edição de todos os dados da tag mantendo a extensão gravada no NFC intacta.
   - **Prévia ao vivo** do cartão NFC enquanto edita.
   - Controles de privacidade (exibir/ocultar endereço e e-mail), ativar/desativar tag e **Modo Perdido 🚨** com banner urgente.
3. **`tag.html` — Página Pública da Tag NFC (`toaki.net.br/exemplo`)** *(sem senha)*
   - Visual limpo, moderno e divertido, otimizado para celular (4G/5G).
   - Botões rápidos: **WhatsApp**, **Achei! Enviar minha localização (GPS -> WhatsApp)** e **Ligar Emergência**.
   - Card de **Cuidados Especiais**, **Tipagem Sanguínea**, **Contato de Emergência**, **Endereço com Google Maps** e **Grid de Redes Sociais**.

## Segurança e Boas Práticas Aplicadas

- **Autenticação real via Supabase Auth** na área administrativa (`index.html` e `editar.html`).
- **Row Level Security (RLS)** ativado na tabela `tags`: somente administradores autenticados podem listar, criar, editar ou excluir registros.
- **Anti-Scraping (RPC `get_public_tag`)**: visitantes anônimos via NFC não têm `SELECT` aberto na tabela; eles consultam apenas 1 tag ativa por `slug` exato, respeitando os flags de privacidade (`mostrar_endereco` e `mostrar_email`).
- **Proteção contra XSS**: sanitização de todas as strings e validação estrita de URLs (`http/https` apenas).
- **Exportação 100% Estática**: qualquer tag pode ser baixada como um arquivo `<slug>.html` autocontido.

## Como Conectar ao Supabase (Produção)

1. Crie um projeto gratuito em [supabase.com](https://supabase.com).
2. Abra o **SQL Editor** e execute o arquivo `supabase/schema.sql`.
3. Em **Authentication → Users**, crie seu usuário administrador (e-mail e senha).
4. Abra `js/config.js` e preencha `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `BASE_URL`.
5. Publique a pasta `toaki/` na **Vercel**, **Netlify**, **Cloudflare Pages** ou **GitHub Pages** (os arquivos `vercel.json`, `_redirects`, `CNAME` e `404.html` já configuram as URLs limpas `https://toaki.net.br/nomeabc`).

## Teste Imediato (Modo Demo Local)

Enquanto `SUPABASE_URL` estiver vazio em `js/config.js`, o sistema funciona localmente com 3 tags de exemplo (`joaomaria`, `thor-pet`, `lucas-mochila`).
- **Senha padrão do modo demo:** `toaki2026`
