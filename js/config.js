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
  APP_VERSION: '1.012',

  // Domínio base gravado nas tags NFC (sem barra no final)
  BASE_URL: 'https://toaki.net.br',

  // Credenciais públicas do Supabase (NUNCA coloque a service_role key aqui!)
  SUPABASE_URL: 'https://msuehupslvgpmmsnkpte.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_GRNmY_x4r9QEPy6EDubwFA_lMzFlFXV',

  // Conta interna usada no acesso "somente senha" (oculta na tela de login)
  ADMIN_EMAIL: 'toakinfc@gmail.com',

  // Prefixo interno para permitir senhas curtas no Supabase Auth
  PASSWORD_PREFIX: 'toaki#',

  // Bucket do Supabase Storage para fotos
  STORAGE_BUCKET: 'tags-fotos',

  // Controle de Senha de Acesso (6 dígitos)
  PIN_LENGTH: 6,
  MAX_DEFAULT_PIN_ACCESSES: 20,
  // Hash SHA-256 da Senha Mestra do Administrador (nunca muda; desbloqueia/reseta)
  MASTER_ADMIN_PIN_HASH: '63b145c36a5c500fe954e20602f7268016d76d852e94af87a8a9cdf0b42d3aee',
  // Hash SHA-256 da Senha Padrão Inicial ("000000")
  DEFAULT_PIN_HASH: '91b4d142823f7d20c5f08df69122de43f35f057a988d9619f6d3138485c9a203',
};

export function isSupabaseConfigured() {
  return Boolean(
    CONFIG.SUPABASE_URL &&
    CONFIG.SUPABASE_ANON_KEY &&
    CONFIG.SUPABASE_URL.startsWith('https://')
  );
}
