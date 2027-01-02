/**
 * Camada de Dados e Autenticação — TôAki
 *
 * Opera automaticamente em:
 * - Modo Supabase (Produção): Supabase Auth + Tabela `tags` com RLS + RPC `get_public_tag`
 * - Modo Demo Local (Fallback): localStorage com 3 tags de exemplo prontas para testar
 */
import { CONFIG, isSupabaseConfigured } from './config.js?v=2.000';
import { CATEGORIES, isValidSlug, normalizeSlug, onlyDigits, sanitizeUrl, sha256Hex } from './security.js?v=2.000';

const DEMO_STORAGE_KEY = 'toaki_tags_v1';
const DEMO_CLIENTES_KEY = 'toaki_clientes_v1';
const DEMO_SESSION_KEY = 'toaki_demo_session_v1';
const PIN_STATE_KEY = 'toaki_pin_state_v2';
const UNLOCKED_SESSION_KEY = 'toaki_unlocked_v1';
const BIO_CRED_KEY = 'toaki_bio_cred_v1';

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

  const rawChipId = String(data.nfc_chip_id || '').trim().toUpperCase().slice(0, 64);

  const telefones = Array.isArray(data.telefones)
    ? data.telefones
        .map((t) => String(t || '').trim().slice(0, 30))
        .filter(Boolean)
        .slice(0, 3)
    : [];
  const mainPhone = telefones[0] || String(data.telefone || '').trim().slice(0, 30);

  const contatosEmergencia = Array.isArray(data.contatos_emergencia)
    ? data.contatos_emergencia
        .map((c) => ({
          nome: String(c.nome || '').trim().slice(0, 100),
          relacao: String(c.relacao || '').trim().slice(0, 50),
          telefone: String(c.telefone || '').trim().slice(0, 30),
        }))
        .filter((c) => c.nome || c.telefone)
        .slice(0, 3)
    : [];
  const firstEmg = contatosEmergencia[0] || {
    nome: String(data.contato_emergencia_nome || '').trim().slice(0, 100),
    relacao: '',
    telefone: String(data.contato_emergencia_telefone || '').trim().slice(0, 30),
  };

  const mostrarCampos = {
    nome: data.mostrar_campos?.nome !== false,
    nome_popular: data.mostrar_campos?.nome_popular !== false,
    categoria: data.mostrar_campos?.categoria !== false,
    email: data.mostrar_campos?.email !== false && data.mostrar_email !== false,
    profissao: data.mostrar_campos?.profissao !== false,
    cidade: data.mostrar_campos?.cidade !== false,
    uf: data.mostrar_campos?.uf !== false,
    tipagem_sanguinea: data.mostrar_campos?.tipagem_sanguinea !== false,
    endereco: data.mostrar_campos?.endereco !== false && data.mostrar_endereco !== false,
  };

  const validCats = Object.keys(CATEGORIES);
  const categoria = validCats.includes(data.categoria) ? data.categoria : 'chaveiro';

  const dadosEspecificos = {};
  if (data.dados_especificos && typeof data.dados_especificos === 'object') {
    for (const [k, v] of Object.entries(data.dados_especificos)) {
      if (v === null || v === undefined) continue;
      if (k === 'logo_empresa') {
        dadosEspecificos[k] = sanitizeUrl(v, { allowDataImage: true });
      } else if (k === 'site') {
        dadosEspecificos[k] = sanitizeUrl(v);
      } else {
        dadosEspecificos[k] = String(v).trim().slice(0, 300);
      }
    }
  }

  return {
    slug,
    nfc_chip_id: rawChipId || null,
    tag_password_hash: String(data.tag_password_hash || '').trim().slice(0, 128),
    cliente_id: data.cliente_id || null,
    consumidor_nome: String(data.consumidor_nome || '').trim().slice(0, 120),
    consumidor_cpf: onlyDigits(data.consumidor_cpf || '').slice(0, 14),
    consumidor_telefone: String(data.consumidor_telefone || '').trim().slice(0, 30),
    consumidor_email: String(data.consumidor_email || '').trim().slice(0, 120),
    categoria,
    foto_url: sanitizeUrl(data.foto_url, { allowDataImage: true }),
    nome: nome.slice(0, 120),
    nome_popular: nomePopular.slice(0, 80),
    pais: String(data.pais || 'BR').trim().toUpperCase().slice(0, 3),
    ddi: String(data.ddi || '55').replace(/\D+/g, '').slice(0, 5) || '55',
    telefone: mainPhone,
    telefones: telefones.length ? telefones : mainPhone ? [mainPhone] : [],
    email: String(data.email || '').trim().slice(0, 120),
    cidade: String(data.cidade || '').trim().slice(0, 80),
    uf: String(data.uf || '').trim().toUpperCase().slice(0, 2),
    profissao: String(data.profissao || '').trim().slice(0, 100),
    tipagem_sanguinea: String(data.tipagem_sanguinea || '').trim().toUpperCase().slice(0, 3),
    contato_emergencia_nome: firstEmg.nome,
    contato_emergencia_telefone: firstEmg.telefone,
    contatos_emergencia: contatosEmergencia.length
      ? contatosEmergencia
      : firstEmg.nome || firstEmg.telefone
        ? [firstEmg]
        : [],
    cuidados_especiais: String(data.cuidados_especiais || '').trim().slice(0, 1000),
    endereco_completo: String(data.endereco_completo || '').trim().slice(0, 300),
    redes_sociais: redes,
    dados_especificos: dadosEspecificos,
    mostrar_campos: mostrarCampos,
    mostrar_endereco: mostrarCampos.endereco,
    mostrar_email: mostrarCampos.email,
    modo_perdido: Boolean(data.modo_perdido),
    mensagem_perdido: String(data.mensagem_perdido || '').trim().slice(0, 300),
    ativo: data.ativo !== false,
  };
}

// ============================================================
// AUTENTICAÇÃO (Somente Senha + Troca de Senha + Biometria Mobile)
// ============================================================

function toBase64Url(buffer) {
  const bytes = new Uint8Array(buffer);
  let str = '';
  for (const b of bytes) str += String.fromCharCode(b);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function loadPinState() {
  try {
    const raw = localStorage.getItem(PIN_STATE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // fallback abaixo
  }
  const initial = {
    userPinHash: CONFIG.DEFAULT_PIN_HASH,
    isDefault: true,
    defaultAccessCount: 0,
    locked: false,
  };
  localStorage.setItem(PIN_STATE_KEY, JSON.stringify(initial));
  return initial;
}

function savePinState(state) {
  localStorage.setItem(PIN_STATE_KEY, JSON.stringify(state));
}

export const auth = {
  isSupabaseMode() {
    return isSupabaseConfigured();
  },

  getPinStatus() {
    const st = loadPinState();
    return {
      isDefault: Boolean(st.isDefault),
      defaultAccessCount: Number(st.defaultAccessCount || 0),
      maxDefaultAccesses: CONFIG.MAX_DEFAULT_PIN_ACCESSES,
      remaining: Math.max(0, CONFIG.MAX_DEFAULT_PIN_ACCESSES - Number(st.defaultAccessCount || 0)),
      locked: Boolean(st.locked),
    };
  },

  async getSession() {
    if (sessionStorage.getItem(UNLOCKED_SESSION_KEY) === '1') {
      const demo = sessionStorage.getItem(DEMO_SESSION_KEY);
      if (demo) return JSON.parse(demo);
      const sb = getSupabase();
      if (sb) {
        const { data } = await sb.auth.getSession();
        if (data.session) return { ...data.session, accessLevel: 'admin' };
      }
    }
    return null;
  },

  /**
   * Login por CPF/CNPJ + Senha para Nível 2 (Cliente/Revendedor) ou Nível 3 (Consumidor Final)
   */
  async signInByCpfCnpj({ cpfCnpj, password }) {
    const doc = onlyDigits(cpfCnpj);
    const pass = String(password || '').trim();
    if (doc.length !== 11 && doc.length !== 14) {
      throw new Error('Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.');
    }
    if (pass.length < 4) {
      throw new Error('Informe sua senha de acesso (mínimo 4 dígitos).');
    }
    const passHash = await sha256Hex(pass);

    // 1. Tenta autenticar como Cliente / Revendedor (Nível 2)
    const cliente = await db.findClienteByCpfCnpj(doc);
    if (cliente && cliente.ativo !== false && cliente.senha_hash === passHash) {
      const session = {
        accessLevel: 'cliente',
        clienteId: cliente.id,
        nome: cliente.nome,
        cpfCnpj: cliente.cpf_cnpj,
      };
      sessionStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(session));
      sessionStorage.setItem(UNLOCKED_SESSION_KEY, '1');
      return session;
    }

    // 2. Tenta autenticar como Consumidor Final (Nível 3 — dono de 1 ou mais tags com esse CPF)
    const consumerTags = await db.findTagsByConsumerCpf(doc);
    const matchingTags = consumerTags.filter((t) => !t.tag_password_hash || t.tag_password_hash === passHash);
    if (matchingTags.length > 0) {
      const session = {
        accessLevel: 'consumidor',
        nome: matchingTags[0].consumidor_nome || matchingTags[0].nome_popular,
        cpfCnpj: doc,
        allowedSlugs: matchingTags.map((t) => t.slug),
      };
      sessionStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(session));
      sessionStorage.setItem(UNLOCKED_SESSION_KEY, '1');
      return session;
    }

    throw new Error('CPF/CNPJ ou senha incorretos.');
  },

  async hasPersistedSession() {
    return Boolean(localStorage.getItem(BIO_CRED_KEY));
  },

  async signIn({ password }) {
    const rawPass = String(password || '').trim();
    if (!/^\d{6}$/.test(rawPass)) {
      throw new Error('A senha deve conter exatamente 6 dígitos numéricos.');
    }

    const enteredHash = await sha256Hex(rawPass);
    const state = loadPinState();
    const isMaster = enteredHash === CONFIG.MASTER_ADMIN_PIN_HASH;

    if (isMaster) {
      const wasLocked = Boolean(state.locked);
      if (wasLocked) {
        // Desbloqueia e reseta a senha de acesso para o padrão 000000
        savePinState({
          userPinHash: CONFIG.DEFAULT_PIN_HASH,
          isDefault: true,
          defaultAccessCount: 0,
          locked: false,
        });
      }
      const session = { accessLevel: 'admin', user: { email: CONFIG.ADMIN_EMAIL }, role: 'master', wasLocked };
      sessionStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(session));
      sessionStorage.setItem(UNLOCKED_SESSION_KEY, '1');
      // Sincroniza sessão Supabase se a senha do Auth coincidir
      const sb = getSupabase();
      if (sb) {
        await sb.auth.signInWithPassword({ email: CONFIG.ADMIN_EMAIL, password: `${CONFIG.PASSWORD_PREFIX}${rawPass}` }).catch(() => {});
      }
      return session;
    }

    // Verifica se a senha padrão foi bloqueada após 20 acessos
    if (state.locked) {
      throw new Error(
        '🔒 Acesso bloqueado: limite de 20 acessos com a senha padrão atingido. Entre com a senha do administrador para desbloquear e resetar.'
      );
    }

    if (enteredHash !== state.userPinHash) {
      throw new Error('Senha incorreta.');
    }

    let warning = '';
    if (state.isDefault) {
      state.defaultAccessCount = Number(state.defaultAccessCount || 0) + 1;
      const remaining = Math.max(0, CONFIG.MAX_DEFAULT_PIN_ACCESSES - state.defaultAccessCount);
      if (state.defaultAccessCount >= CONFIG.MAX_DEFAULT_PIN_ACCESSES) {
        state.locked = true;
        warning = '⚠️ Último acesso (20/20) com a senha padrão! Troque a senha agora em 🔐 Senha & Biometria, senão o próximo acesso será bloqueado.';
      } else {
        warning = `⚠️ Senha padrão ativa (${state.defaultAccessCount}/${CONFIG.MAX_DEFAULT_PIN_ACCESSES} acessos). Faltam ${remaining} acessos antes de bloquear.`;
      }
      savePinState(state);
    }

    const session = { accessLevel: 'admin', user: { email: CONFIG.ADMIN_EMAIL }, role: 'user', warning };
    sessionStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(session));
    sessionStorage.setItem(UNLOCKED_SESSION_KEY, '1');

    const sb = getSupabase();
    if (sb) {
      await sb.auth.signInWithPassword({ email: CONFIG.ADMIN_EMAIL, password: `${CONFIG.PASSWORD_PREFIX}${rawPass}` }).catch(() => {});
    }
    return session;
  },

  async changePassword({ currentPassword, newPassword }) {
    const cur = String(currentPassword || '').trim();
    const next = String(newPassword || '').trim();

    if (!/^\d{6}$/.test(cur)) {
      throw new Error('Informe a senha atual (ou senha do administrador) com 6 dígitos.');
    }
    if (!/^\d{6}$/.test(next)) {
      throw new Error('A nova senha deve ter exatamente 6 dígitos numéricos.');
    }

    const curHash = await sha256Hex(cur);
    const nextHash = await sha256Hex(next);
    const state = loadPinState();

    const validCur = curHash === state.userPinHash || curHash === CONFIG.MASTER_ADMIN_PIN_HASH;
    if (!validCur) {
      throw new Error('Senha atual incorreta.');
    }
    if (nextHash === CONFIG.MASTER_ADMIN_PIN_HASH) {
      throw new Error('Escolha uma senha diferente da senha mestra do administrador.');
    }

    const isBackToDefault = nextHash === CONFIG.DEFAULT_PIN_HASH;
    savePinState({
      userPinHash: nextHash,
      isDefault: isBackToDefault,
      defaultAccessCount: 0,
      locked: false,
    });

    const sb = getSupabase();
    if (sb) {
      await sb.auth.updateUser({ password: `${CONFIG.PASSWORD_PREFIX}${next}` }).catch(() => {});
    }
    return true;
  },

  async resetToDefaultWithMaster(masterPin) {
    const clean = String(masterPin || '').trim();
    if ((await sha256Hex(clean)) !== CONFIG.MASTER_ADMIN_PIN_HASH) {
      throw new Error('Senha do administrador incorreta.');
    }
    savePinState({
      userPinHash: CONFIG.DEFAULT_PIN_HASH,
      isDefault: true,
      defaultAccessCount: 0,
      locked: false,
    });
    return true;
  },

  async isBiometricSupported() {
    try {
      if (window.ToAkiAndroidBiometric && typeof window.ToAkiAndroidBiometric.isAvailable === 'function') {
        return Boolean(window.ToAkiAndroidBiometric.isAvailable());
      }
      if (!window.PublicKeyCredential || !navigator.credentials) return false;
      return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch {
      return false;
    }
  },

  isBiometricEnabled() {
    return Boolean(localStorage.getItem(BIO_CRED_KEY));
  },

  _promptAndroidBiometric(title, subtitle) {
    return new Promise((resolve, reject) => {
      window.__onAndroidBiometricResult = (ok, errMsg) => {
        window.__onAndroidBiometricResult = null;
        if (ok) resolve(true);
        else reject(new Error(errMsg || 'Verificação biométrica cancelada.'));
      };
      try {
        window.ToAkiAndroidBiometric.authenticate(title, subtitle);
      } catch (err) {
        window.__onAndroidBiometricResult = null;
        reject(err);
      }
    });
  },

  async enableBiometric() {
    const supported = await this.isBiometricSupported();
    if (!supported) {
      throw new Error('Este dispositivo não suporta biometria (Digital / Face ID).');
    }

    // 1. Biometria nativa do APK Android
    if (window.ToAkiAndroidBiometric && typeof window.ToAkiAndroidBiometric.authenticate === 'function') {
      await this._promptAndroidBiometric('Ativar Biometria', 'Confirme sua digital ou rosto para ativar o acesso rápido');
      localStorage.setItem(BIO_CRED_KEY, 'ANDROID_NATIVE_BIO');
      return true;
    }

    // 2. Fallback WebAuthn no navegador
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userId = crypto.getRandomValues(new Uint8Array(16));
    const cred = await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: 'TôAki NFC', id: window.location.hostname },
        user: {
          id: userId,
          name: CONFIG.ADMIN_EMAIL,
          displayName: 'Administrador TôAki',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
        },
        timeout: 60000,
      },
    });
    if (!cred) throw new Error('Cadastro de biometria cancelado.');
    localStorage.setItem(BIO_CRED_KEY, toBase64Url(cred.rawId));
    return true;
  },

  disableBiometric() {
    localStorage.removeItem(BIO_CRED_KEY);
  },

  async signInWithBiometric() {
    const credId = localStorage.getItem(BIO_CRED_KEY);
    if (!credId) {
      throw new Error('Biometria ainda não ativada neste aparelho.');
    }

    const state = loadPinState();
    if (state.locked) {
      throw new Error('🔒 Acesso bloqueado (20/20 acessos com senha padrão). Use a senha do administrador.');
    }

    // 1. Biometria nativa do APK Android
    if (window.ToAkiAndroidBiometric && typeof window.ToAkiAndroidBiometric.authenticate === 'function') {
      await this._promptAndroidBiometric('Entrar no TôAki NFC', 'Use sua digital ou reconhecimento facial');
      const session = { accessLevel: 'admin', user: { email: CONFIG.ADMIN_EMAIL }, role: 'biometric' };
      sessionStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(session));
      sessionStorage.setItem(UNLOCKED_SESSION_KEY, '1');
      return session;
    }

    // 2. Fallback WebAuthn no navegador
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        rpId: window.location.hostname,
        allowCredentials: [
          { type: 'public-key', id: fromBase64Url(credId) },
        ],
        userVerification: 'required',
        timeout: 60000,
      },
    });
    if (!assertion) throw new Error('Verificação biométrica cancelada.');

    const session = { user: { email: CONFIG.ADMIN_EMAIL }, role: 'biometric' };
    sessionStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(session));
    sessionStorage.setItem(UNLOCKED_SESSION_KEY, '1');
    return session;
  },

  async signOut() {
    // Mantém refresh_token se biometria estiver ativa para permitir reentrada rápida por digital/Face ID
    sessionStorage.removeItem(UNLOCKED_SESSION_KEY);
    sessionStorage.removeItem(DEMO_SESSION_KEY);
    if (!this.isBiometricEnabled()) {
      const sb = getSupabase();
      if (sb) await sb.auth.signOut();
    }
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

  async findTagByChipId(chipId) {
    const clean = String(chipId || '').trim().toUpperCase();
    if (!clean) return null;
    const sb = getSupabase();
    if (sb) {
      const { data, error } = await sb
        .from('tags')
        .select('*')
        .eq('nfc_chip_id', clean)
        .maybeSingle();
      if (error) throw error;
      return data;
    }
    return loadDemoTags().find((t) => (t.nfc_chip_id || '').toUpperCase() === clean) || null;
  },

  async verifyTagPassword(tag, plainPassword) {
    if (!tag || !tag.tag_password_hash) return true;
    const entered = String(plainPassword || '').trim();
    if (!entered) return false;
    const hash = await sha256Hex(entered);
    return hash === tag.tag_password_hash;
  },

  async hashTagPassword(plainPassword) {
    const clean = String(plainPassword || '').trim();
    if (!clean) return '';
    return await sha256Hex(clean);
  },

  async resetTagByChipId(chipId) {
    const clean = String(chipId || '').trim().toUpperCase();
    if (!clean) return;
    const sb = getSupabase();
    if (sb) {
      const { error } = await sb.from('tags').delete().eq('nfc_chip_id', clean);
      if (error) throw error;
      return;
    }
    const tags = loadDemoTags().filter((t) => (t.nfc_chip_id || '').toUpperCase() !== clean);
    saveDemoTags(tags);
  },

  // ============================================================
  // CLIENTES / REVENDEDORES + LOTES DE TAGS PRÉ-CADASTRADAS
  // ============================================================
  async listClientes() {
    const sb = getSupabase();
    if (sb) {
      const { data, error } = await sb
        .from('clientes')
        .select('*')
        .order('criado_em', { ascending: false });
      if (error) {
        if (error.code === '42P01') return [];
        throw error;
      }
      return data || [];
    }
    try {
      return JSON.parse(localStorage.getItem(DEMO_CLIENTES_KEY) || '[]');
    } catch {
      return [];
    }
  },

  async findClienteByCpfCnpj(doc) {
    const clean = onlyDigits(doc);
    if (!clean) return null;
    const sb = getSupabase();
    if (sb) {
      const { data, error } = await sb
        .from('clientes')
        .select('*')
        .eq('cpf_cnpj', clean)
        .maybeSingle();
      if (error) return null;
      return data;
    }
    const list = await this.listClientes();
    return list.find((c) => onlyDigits(c.cpf_cnpj) === clean) || null;
  },

  async createCliente(raw) {
    const nome = String(raw.nome || '').trim();
    const cpfCnpj = onlyDigits(raw.cpf_cnpj || '');
    const senha = String(raw.senha || '').trim();
    if (nome.length < 2) throw new Error('Informe o nome / razão social do cliente.');
    if (cpfCnpj.length !== 11 && cpfCnpj.length !== 14) throw new Error('Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).');
    if (senha.length < 4) throw new Error('Defina uma senha de acesso para o cliente (mín. 4 caracteres).');

    const payload = {
      nome: nome.slice(0, 120),
      cpf_cnpj: cpfCnpj,
      pais: String(raw.pais || 'BR').toUpperCase().slice(0, 3),
      ddi: onlyDigits(raw.ddi || '55').slice(0, 5) || '55',
      cidade: String(raw.cidade || '').trim().slice(0, 80),
      uf: String(raw.uf || '').trim().toUpperCase().slice(0, 2),
      telefone: String(raw.telefone || '').trim().slice(0, 30),
      email: String(raw.email || '').trim().slice(0, 120),
      senha_hash: await sha256Hex(senha),
      ativo: true,
    };

    const sb = getSupabase();
    if (sb) {
      const { data, error } = await sb.from('clientes').insert(payload).select().single();
      if (error) {
        if (error.code === '23505') throw new Error('Este CPF/CNPJ já está cadastrado.');
        throw error;
      }
      return data;
    }

    const list = await this.listClientes();
    if (list.some((c) => c.cpf_cnpj === cpfCnpj)) throw new Error('Este CPF/CNPJ já está cadastrado.');
    const rec = { ...payload, id: crypto.randomUUID(), criado_em: new Date().toISOString() };
    list.unshift(rec);
    localStorage.setItem(DEMO_CLIENTES_KEY, JSON.stringify(list));
    return rec;
  },

  async createBatchTags({ clienteId, prefixo, quantidade, categoria = 'chaveiro', defaultPin = '' }) {
    const cleanPrefix = normalizeSlug(prefixo);
    if (!cleanPrefix || cleanPrefix.length < 1) {
      throw new Error('Informe um prefixo válido para o lote (ex: cliente-x).');
    }
    const qty = Math.min(100, Math.max(1, parseInt(quantidade, 10) || 1));
    const existing = await this.listTags();
    const existingSlugs = new Set(existing.map((t) => t.slug));

    const createdList = [];
    let seq = 1;
    while (createdList.length < qty && seq <= 9999) {
      const slug = `${cleanPrefix}-${String(seq).padStart(3, '0')}`;
      seq++;
      if (existingSlugs.has(slug)) continue;
      const pin4 = defaultPin || String(Math.floor(1000 + Math.random() * 9000));
      const tag = await this.createTag({
        slug,
        cliente_id: clienteId || null,
        categoria,
        nome: `Tag ${slug.toUpperCase()}`,
        nome_popular: slug.toUpperCase(),
        tag_password_hash: await sha256Hex(pin4),
        ativo: true,
      });
      createdList.push({ slug: tag.slug, pin: pin4 });
    }
    return createdList;
  },

  async findTagsByConsumerCpf(cpf) {
    const clean = onlyDigits(cpf);
    if (!clean) return [];
    const sb = getSupabase();
    if (sb) {
      const { data, error } = await sb
        .from('tags')
        .select('*')
        .eq('consumidor_cpf', clean)
        .order('atualizado_em', { ascending: false });
      if (error) return [];
      return data || [];
    }
    return loadDemoTags().filter((t) => onlyDigits(t.consumidor_cpf) === clean);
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
