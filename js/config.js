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
  // Controle de versão exibido no sistema (1.001, 1.002, ...)
  APP_VERSION: '1.005',

  // Domínio base gravado nas tags NFC (sem barra no final)
  BASE_URL: 'https://toaki.net.br',

  // Credenciais públicas do Supabase (NUNCA coloque a service_role key aqui!)
  SUPABASE_URL: 'https://msuehupslvgpmmsnkpte.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_GRNmY_x4r9QEPy6EDubwFA_lMzFlFXV',

  // Conta interna usada no acesso "somente senha" (oculta na tela de login)
  ADMIN_EMAIL: 'toakinfc@gmail.com',

  // Prefixo interno para permitir senhas curtas (ex: "0000") no Supabase Auth
  PASSWORD_PREFIX: 'toaki#',

  // Bucket do Supabase Storage para fotos
  STORAGE_BUCKET: 'tags-fotos',

  // Modo Demonstração Local (usado APENAS enquanto Supabase não estiver configurado)
  DEMO_AUTO_LOGIN: false,
  // Senha padrão inicial: "0000"
  DEFAULT_PIN: '0000',
};

export function isSupabaseConfigured() {
  return Boolean(
    CONFIG.SUPABASE_URL &&
    CONFIG.SUPABASE_ANON_KEY &&
    CONFIG.SUPABASE_URL.startsWith('https://')
  );
}
