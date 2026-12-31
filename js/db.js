/**
 * Camada de Dados e Autenticação — TôAki
 *
 * Opera automaticamente em:
 * - Modo Supabase (Produção): Supabase Auth + Tabela `tags` com RLS + RPC `get_public_tag`
 * - Modo Demo Local (Fallback): localStorage com 3 tags de exemplo prontas para testar
 */
import { CONFIG, isSupabaseConfigured } from './config.js';
import { isValidSlug, normalizeSlug, sanitizeUrl, sha256Hex } from './security.js';

const DEMO_STORAGE_KEY = 'toaki_tags_v1';
const DEMO_SESSION_KEY = 'toaki_demo_session_v1';

let supabaseClient = null;

function getSupabase() {
  if (!isSupabaseConfigured()) return null;
  if (!supabaseClient) {
    if (!window.supabase || !window.supabase.createClient) {
      throw new Error('SDK do Supabase não carregado.');
    }
    supabaseClient = window.supabase.createClient(
      CONFIG.SUPABASE_URL,
      CONFIG.SUPABASE_ANON_KEY
    );
  }
  return supabaseClient;
}

/**
 * Dados iniciais realistas para demonstração imediata
 */
const DEMO_SEED = [
  {
    slug: 'joaomaria',
    categoria: 'chaveiro',
    foto_url: '',
    nome: 'João Maria da Silva',
    nome_popular: 'João Maria',
    telefone: '11987654321',
    email: 'joaomaria@exemplo.com',
    cidade: 'São Paulo',
    uf: 'SP',
    data_nascimento: '1992-05-14',
    profissao: 'Designer 3D & Maker',
    tipagem_sanguinea: 'O+',
    contato_emergencia_nome: 'Maria Silva (Esposa)',
    contato_emergencia_telefone: '11912345678',
    cuidados_especiais: 'Alérgico a dipirona. Caso encontre minhas chaves, por favor chame no WhatsApp — gratifico!',
    endereco_completo: 'Av. Paulista, 1578 - Bela Vista, São Paulo - SP, 01310-200',
    redes_sociais: [
      { plataforma: 'instagram', label: '@joaomaria3d', url: 'https://instagram.com/joaomaria3d' },
      { plataforma: 'linkedin', label: 'João Maria', url: 'https://linkedin.com/in/joaomaria' },
      { plataforma: 'youtube', label: 'Maker Lab', url: 'https://youtube.com/@makerlab' },
      { plataforma: 'site', label: 'Portfólio', url: 'https://toaki.net.br' },
    ],
    mostrar_endereco: true,
    mostrar_email: true,
    modo_perdido: false,
    mensagem_perdido: '',
    ativo: true,
    criado_em: new Date().toISOString(),
    atualizado_em: new Date().toISOString(),
  },
  {
    slug: 'thor-pet',
    categoria: 'pet',
    foto_url: '',
    nome: 'Thor (Golden Retriever)',
    nome_popular: 'Thor 🐶',
    telefone: '11999887766',
    email: 'tutores.thor@exemplo.com',
    cidade: 'Curitiba',
    uf: 'PR',
    data_nascimento: '2022-08-20',
    profissao: 'Cão Companheiro',
    tipagem_sanguinea: '',
    contato_emergencia_nome: 'Ana Paula (Tutora)',
    contato_emergencia_telefone: '11988776655',
    cuidados_especiais: 'Muito dócil e adora biscoitos! Toma ração hipoalergênica. Se me encontrou, estou perdido — clique em "Enviar minha localização"!',
    endereco_completo: 'Rua XV de Novembro, 400 - Centro, Curitiba - PR',
    redes_sociais: [
      { plataforma: 'instagram', label: '@thor.golden', url: 'https://instagram.com/thor.golden' },
      { plataforma: 'tiktok', label: '@thorpet', url: 'https://tiktok.com/@thorpet' },
    ],
    mostrar_endereco: true,
    mostrar_email: false,
    modo_perdido: true,
    mensagem_perdido: 'O Thor escapou perto do parque! Por favor ligue ou mande sua localização pelo WhatsApp.',
    ativo: true,
    criado_em: new Date().toISOString(),
    atualizado_em: new Date().toISOString(),
  },
  {
    slug: 'lucas-mochila',
    categoria: 'crianca',
    foto_url: '',
    nome: 'Lucas Oliveira Santos',
    nome_popular: 'Luquinhas',
    telefone: '21977665544',
    email: 'pais.lucas@exemplo.com',
    cidade: 'Rio de Janeiro',
    uf: 'RJ',
    data_nascimento: '2018-03-10',
    profissao: 'Estudante (2º Ano)',
    tipagem_sanguinea: 'A+',
    contato_emergencia_nome: 'Carla Oliveira (Mãe)',
    contato_emergencia_telefone: '21966554433',
    cuidados_especiais: 'Alergia severa a amendoim e leite. Em caso de emergência, ligar imediatamente para a mãe ou levar ao Hospital Infantil.',
    endereco_completo: 'Rua Voluntários da Pátria, 120 - Botafogo, Rio de Janeiro - RJ',
    redes_sociais: [],
    mostrar_endereco: false,
    mostrar_email: true,
    modo_perdido: false,
    mensagem_perdido: '',
    ativo: true,
    criado_em: new Date().toISOString(),
    atualizado_em: new Date().toISOString(),
  },
];

function loadDemoTags() {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(DEMO_SEED));
      return structuredClone(DEMO_SEED);
    }
    return JSON.parse(raw);
  } catch {
    return structuredClone(DEMO_SEED);
  }
}

function saveDemoTags(tags) {
  localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(tags));
}

/**
 * Valida e sanitiza o payload de uma tag antes de salvar
 */
function prepareTagPayload(data) {
  const slug = normalizeSlug(data.slug);
  if (!isValidSlug(slug)) {
    throw new Error('A extensão (slug) deve ter entre 3 e 50 caracteres (apenas letras, números e hífen).');
  }
  const nome = String(data.nome || '').trim();
  if (nome.length < 2) {
    throw new Error('Informe o nome completo (mínimo 2 caracteres).');
  }
  const nomePopular = String(data.nome_popular || '').trim() || nome.split(' ')[0];

  const redes = Array.isArray(data.redes_sociais)
    ? data.redes_sociais
        .map((r) => ({
          plataforma: String(r.plataforma || 'site').trim(),
          label: String(r.label || '').trim().slice(0, 60),
          url: sanitizeUrl(r.url),
        }))
        .filter((r) => r.url)
    : [];

  return {
    slug,
    categoria: ['chaveiro', 'pet', 'crianca', 'pessoa', 'objeto'].includes(data.categoria)
      ? data.categoria
      : 'chaveiro',
    foto_url: sanitizeUrl(data.foto_url, { allowDataImage: true }),
    nome: nome.slice(0, 120),
    nome_popular: nomePopular.slice(0, 80),
    telefone: String(data.telefone || '').trim().slice(0, 30),
    email: String(data.email || '').trim().slice(0, 120),
    cidade: String(data.cidade || '').trim().slice(0, 80),
    uf: String(data.uf || '').trim().toUpperCase().slice(0, 2),
    data_nascimento: data.data_nascimento || null,
    profissao: String(data.profissao || '').trim().slice(0, 100),
    tipagem_sanguinea: String(data.tipagem_sanguinea || '').trim().toUpperCase().slice(0, 3),
    contato_emergencia_nome: String(data.contato_emergencia_nome || '').trim().slice(0, 100),
    contato_emergencia_telefone: String(data.contato_emergencia_telefone || '').trim().slice(0, 30),
    cuidados_especiais: String(data.cuidados_especiais || '').trim().slice(0, 1000),
    endereco_completo: String(data.endereco_completo || '').trim().slice(0, 300),
    redes_sociais: redes,
    mostrar_endereco: Boolean(data.mostrar_endereco),
    mostrar_email: Boolean(data.mostrar_email),
    modo_perdido: Boolean(data.modo_perdido),
    mensagem_perdido: String(data.mensagem_perdido || '').trim().slice(0, 300),
    ativo: data.ativo !== false,
  };
}

// ============================================================
// AUTENTICAÇÃO (Área Administrativa)
// ============================================================

export const auth = {
  isSupabaseMode() {
    return isSupabaseConfigured();
  },

  async getSession() {
    const sb = getSupabase();
    if (sb) {
      const { data } = await sb.auth.getSession();
      return data.session;
    }
    const demo = sessionStorage.getItem(DEMO_SESSION_KEY);
    if (demo) return JSON.parse(demo);
    if (CONFIG.DEMO_AUTO_LOGIN && sessionStorage.getItem('toaki_demo_logged_out') !== '1') {
      const autoSession = { user: { email: 'admin@toaki.net.br' }, mode: 'demo' };
      sessionStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(autoSession));
      return autoSession;
    }
    return null;
  },

  async signIn({ email, password }) {
    const sb = getSupabase();
    if (sb) {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw new Error('E-mail ou senha inválidos.');
      return data.session;
    }

    // Modo demo: valida hash SHA-256 da senha
    const hash = await sha256Hex(password || '');
    // Fallback amigável caso o usuário use a senha padrão configurada
    const expectedHash = await sha256Hex(CONFIG.DEMO_PASSWORD_HINT);
    if (hash !== CONFIG.DEMO_PASSWORD_HASH && hash !== expectedHash) {
      throw new Error('Senha incorreta. (Dica no modo demo: ' + CONFIG.DEMO_PASSWORD_HINT + ')');
    }
    const session = { user: { email: email || 'admin@toaki.net.br' }, mode: 'demo' };
    sessionStorage.removeItem('toaki_demo_logged_out');
    sessionStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(session));
    return session;
  },

  async signOut() {
    const sb = getSupabase();
    if (sb) {
      await sb.auth.signOut();
    }
    sessionStorage.removeItem(DEMO_SESSION_KEY);
    sessionStorage.setItem('toaki_demo_logged_out', '1');
  },
};

// ============================================================
// CRUD DE TAGS
// ============================================================

export const db = {
  async listTags() {
    const sb = getSupabase();
    if (sb) {
      const { data, error } = await sb
        .from('tags')
        .select('*')
        .order('atualizado_em', { ascending: false });
      if (error) throw error;
      return data || [];
    }
    return loadDemoTags().sort(
      (a, b) => new Date(b.atualizado_em || 0) - new Date(a.atualizado_em || 0)
    );
  },

  async getTagAdmin(slug) {
    const clean = normalizeSlug(slug);
    const sb = getSupabase();
    if (sb) {
      const { data, error } = await sb
        .from('tags')
        .select('*')
        .eq('slug', clean)
        .maybeSingle();
      if (error) throw error;
      return data;
    }
    return loadDemoTags().find((t) => t.slug === clean) || null;
  },

  /**
   * Busca pública para a página NFC (sem senha).
   * No Supabase, chama a RPC `get_public_tag` com SECURITY DEFINER.
   */
  async getPublicTag(slug) {
    const clean = normalizeSlug(slug);
    if (!clean) return null;

    const sb = getSupabase();
    if (sb) {
      const { data, error } = await sb.rpc('get_public_tag', { p_slug: clean });
      if (error) throw error;
      return data || null;
    }

    const found = loadDemoTags().find((t) => t.slug === clean && t.ativo !== false);
    if (!found) return null;
    return {
      ...found,
      email: found.mostrar_email ? found.email : '',
      endereco_completo: found.mostrar_endereco ? found.endereco_completo : '',
    };
  },

  async createTag(raw) {
    const payload = prepareTagPayload(raw);
    const sb = getSupabase();
    if (sb) {
      const { data, error } = await sb
        .from('tags')
        .insert(payload)
        .select()
        .single();
      if (error) {
        if (error.code === '23505') {
          throw new Error(`A extensão "${payload.slug}" já está em uso. Escolha outra.`);
        }
        throw error;
      }
      return data;
    }

    const tags = loadDemoTags();
    if (tags.some((t) => t.slug === payload.slug)) {
      throw new Error(`A extensão "${payload.slug}" já está em uso. Escolha outra.`);
    }
    const now = new Date().toISOString();
    const record = { ...payload, criado_em: now, atualizado_em: now };
    tags.unshift(record);
    saveDemoTags(tags);
    return record;
  },

  async updateTag(originalSlug, raw) {
    const payload = prepareTagPayload({ ...raw, slug: originalSlug });
    const sb = getSupabase();
    if (sb) {
      const { slug, ...fields } = payload;
      const { data, error } = await sb
        .from('tags')
        .update(fields)
        .eq('slug', slug)
        .select()
        .single();
      if (error) throw error;
      return data;
    }

    const tags = loadDemoTags();
    const idx = tags.findIndex((t) => t.slug === payload.slug);
    if (idx === -1) throw new Error('Tag não encontrada.');
    tags[idx] = {
      ...tags[idx],
      ...payload,
      atualizado_em: new Date().toISOString(),
    };
    saveDemoTags(tags);
    return tags[idx];
  },

  async deleteTag(slug) {
    const clean = normalizeSlug(slug);
    const sb = getSupabase();
    if (sb) {
      const { error } = await sb.from('tags').delete().eq('slug', clean);
      if (error) throw error;
      return;
    }
    const tags = loadDemoTags().filter((t) => t.slug !== clean);
    saveDemoTags(tags);
  },

  async uploadPhoto(slug, blob, fallbackDataUrl) {
    const sb = getSupabase();
    if (sb && blob) {
      const filePath = `${normalizeSlug(slug)}-${Date.now()}.jpg`;
      const { error } = await sb.storage
        .from(CONFIG.STORAGE_BUCKET)
        .upload(filePath, blob, {
          contentType: 'image/jpeg',
          upsert: true,
        });
      if (error) throw error;
      const { data } = sb.storage.from(CONFIG.STORAGE_BUCKET).getPublicUrl(filePath);
      return data.publicUrl;
    }
    return fallbackDataUrl;
  },
};
