/**
 * Configurações do projeto TôAki (toaki.net.br)
 *
 * Para ativar o banco de dados real (Supabase):
 * 1. Execute `supabase/schema.sql` no SQL Editor do seu projeto Supabase.
 * 2. Crie um usuário admin em Authentication > Users no painel do Supabase.
 * 3. Preencha SUPABASE_URL e SUPABASE_ANON_KEY abaixo.
 *
 * Enquanto os campos estiverem vazios, o sistema roda em Modo Demonstração Local
 * (usando localStorage) para você testar todas as telas imediatamente.
 */
export const CONFIG = {
  // Domínio base gravado nas tags NFC (sem barra no final)
  // Fase 1 (GitHub Pages): https://tinhosys.github.io/toaki
  // Fase 2 (Domínio próprio): troque para https://toaki.net.br
  BASE_URL: 'https://tinhosys.github.io/toaki',

  // Credenciais públicas do Supabase (NUNCA coloque a service_role key aqui!)
  SUPABASE_URL: '',
  SUPABASE_ANON_KEY: '',

  // Bucket do Supabase Storage para fotos
  STORAGE_BUCKET: 'tags-fotos',

  // Senha padrão do Modo Demonstração Local (usada APENAS se Supabase não estiver configurado)
  // Em produção, a autenticação é feita exclusivamente pelo Supabase Auth.
  // Hash SHA-256 de "toaki2026"
  DEMO_PASSWORD_HASH: '35e35838880de321e9138bebe0c89acb8381506d8648d7aae23bd0631c2d710e',
  DEMO_PASSWORD_HINT: 'toaki2026',
};

export function isSupabaseConfigured() {
  return Boolean(
    CONFIG.SUPABASE_URL &&
    CONFIG.SUPABASE_ANON_KEY &&
    CONFIG.SUPABASE_URL.startsWith('https://')
  );
}
