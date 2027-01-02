/**
 * Utilitários de Segurança, Sanitização e Formatação — TôAki
 */

const HTML_ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '/': '&#x2F;',
};

/**
 * Escapa texto para prevenir XSS ao montar HTML estático ou templates.
 */
export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/[&<>"'/]/g, (ch) => HTML_ESCAPE_MAP[ch]);
}

/**
 * Gera uma extensão (slug / chave primária) limpa e segura para URL e NFC.
 * Ex: "João Maria da Silva!" -> "joaomariadasilva" ou "joao-maria"
 */
export function normalizeSlug(input) {
  if (!input) return '';
  return String(input)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

/**
 * Valida se o slug segue o padrão aceito no banco (3 a 50 chars, alfanumérico + hífen).
 */
export function isValidSlug(slug) {
  return /^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/.test(slug || '');
}

/**
 * Sanitiza URLs para impedir injeção de `javascript:` ou `data:` malicioso.
 * Aceita apenas http(s):// ou data:image/* (para fotos em base64 no modo demo).
 */
export function sanitizeUrl(url, { allowDataImage = false } = {}) {
  if (!url) return '';
  const trimmed = String(url).trim();
  if (!trimmed) return '';

  if (allowDataImage && /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = 'https://' + candidate;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

/**
 * Mantém apenas dígitos de um número de telefone.
 */
export function onlyDigits(str) {
  return String(str || '').replace(/\D+/g, '');
}

/**
 * Máscaras oficiais de telefone por código ISO de país (0 = dígito).
 */
export const COUNTRY_PHONE_MASKS = {
  BR: '(00) 0 0000-0000',
  PE: '000 000 000',
  US: '(000) 000-0000',
  CA: '(000) 000-0000',
  AR: '0 00 0000-0000',
  CL: '0 0000 0000',
  CO: '000 000 0000',
  MX: '00 0000 0000',
  UY: '00 000 000',
  PY: '000 000 000',
  BO: '0 000 0000',
  EC: '00 000 0000',
  VE: '000-0000000',
  PT: '000 000 000',
  ES: '000 00 00 00',
  IT: '000 000 0000',
  FR: '0 00 00 00 00',
  DE: '0000 0000000',
  GB: '0000 000000',
  JP: '00-0000-0000',
  AU: '000 000 000',
  CH: '00 000 00 00',
  NL: '0 00000000',
  BE: '000 00 00 00',
  IE: '00 000 0000',
  ZA: '00 000 0000',
  AO: '000 000 000',
  MZ: '00 000 0000',
  CV: '000 00 00',
  CN: '000 0000 0000',
  IN: '00000 00000',
  KR: '00-0000-0000',
  RU: '(000) 000-00-00',
  IL: '00-000-0000',
  AE: '00 000 0000',
  SA: '00 000 0000',
  TR: '(000) 000 00 00',
  PL: '000 000 000',
  SE: '00-000 00 00',
  NO: '000 00 000',
  DK: '00 00 00 00',
  FI: '00 000 0000',
  AT: '000 0000000',
  GR: '000 000 0000',
  NZ: '00 000 0000',
  SG: '0000 0000',
  CR: '0000-0000',
  PA: '0000-0000',
  DO: '(000) 000-0000',
  GT: '0000-0000',
  HN: '0000-0000',
  SV: '0000-0000',
  NI: '0000-0000',
  PR: '(000) 000-0000',
};

export function getCountryPhoneMask(countryCode = 'BR') {
  const code = String(countryCode || 'BR').toUpperCase();
  const mask = COUNTRY_PHONE_MASKS[code] || '000 000 0000';
  const maxDigits = (mask.match(/0/g) || []).length;
  return { code, mask, placeholder: mask, maxDigits, maxLength: mask.length + 2 };
}

function applyMaskPattern(digits, pattern) {
  if (!digits) return '';
  let out = '';
  let di = 0;
  for (let i = 0; i < pattern.length && di < digits.length; i++) {
    if (pattern[i] === '0') {
      out += digits[di++];
    } else {
      out += pattern[i];
    }
  }
  return out;
}

/**
 * Formata telefone para exibição conforme o país escolhido.
 */
export function formatPhoneByCountry(phone, countryCode = 'BR', ddi = '') {
  const code = String(countryCode || 'BR').toUpperCase();
  let d = onlyDigits(phone);
  if (!d) return '';
  const cleanDdi = onlyDigits(ddi);
  const { mask, maxDigits } = getCountryPhoneMask(code);
  if (cleanDdi && d.startsWith(cleanDdi) && d.length > maxDigits) {
    d = d.slice(cleanDdi.length);
  }
  if (code === 'BR') {
    if ((d.length === 13 || d.length === 12) && d.startsWith('55')) d = d.slice(2);
    if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  }
  return applyMaskPattern(d.slice(0, maxDigits), mask) || phone || '';
}

/**
 * Compatibilidade retroativa: formata telefone (padrão BR ou país informado).
 */
export function formatPhoneBR(phone, countryCode = 'BR', ddi = '') {
  return formatPhoneByCountry(phone, countryCode, ddi);
}

/**
 * Máscara em tempo real para inputs de telefone conforme o país escolhido.
 */
export function maskPhoneInputValue(raw, countryCode = 'BR') {
  const { mask, maxDigits } = getCountryPhoneMask(countryCode);
  const d = onlyDigits(raw).slice(0, maxDigits);
  return applyMaskPattern(d, mask);
}

export function attachPhoneMask(inputEl, countryCodeOrGetter = 'BR') {
  if (!inputEl) return;
  const resolveCode = () => {
    if (typeof countryCodeOrGetter === 'function') return countryCodeOrGetter();
    return inputEl.dataset.country || countryCodeOrGetter || 'BR';
  };
  const apply = () => {
    const code = resolveCode();
    const { placeholder, maxLength } = getCountryPhoneMask(code);
    inputEl.placeholder = placeholder;
    inputEl.maxLength = maxLength;
    inputEl.value = maskPhoneInputValue(inputEl.value, code);
  };
  inputEl.addEventListener('input', apply);
  inputEl.addEventListener('blur', apply);
  apply();
}

export function syncPhoneInputsCountry(inputs, countryCode = 'BR') {
  const { code, placeholder, maxLength } = getCountryPhoneMask(countryCode);
  inputs.forEach((inp) => {
    if (!inp) return;
    inp.dataset.country = code;
    inp.placeholder = placeholder;
    inp.maxLength = maxLength;
    if (inp.value) {
      inp.value = maskPhoneInputValue(inp.value, code);
    }
  });
}

/**
 * Monta link seguro para WhatsApp (https://wa.me/{ddi}{numero})
 */
export function buildWhatsAppUrl(phone, message = '', ddi = '55') {
  let digits = onlyDigits(phone);
  if (!digits) return '';
  const cleanDdi = onlyDigits(ddi) || '55';
  if (!digits.startsWith(cleanDdi) && digits.length <= 11) {
    digits = cleanDdi + digits;
  }
  const base = `https://wa.me/${digits}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

/**
 * Monta link seguro para ligação telefônica (tel:+{ddi}{numero})
 */
export function buildTelUrl(phone, ddi = '55') {
  const digits = onlyDigits(phone);
  if (!digits) return '';
  const cleanDdi = onlyDigits(ddi) || '55';
  return `tel:+${digits.length <= 11 && !digits.startsWith(cleanDdi) ? cleanDdi + digits : digits}`;
}

/**
 * Monta link para Google Maps a partir do endereço
 */
export function buildMapsUrl(address) {
  if (!address || !address.trim()) return '';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.trim())}`;
}

/**
 * Formata data YYYY-MM-DD para DD/MM/AAAA
 */
export function formatDateBR(isoDate) {
  if (!isoDate) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate));
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/**
 * Calcula SHA-256 em hex (Web Crypto API) para verificação segura de senha no modo demo.
 */
export async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Redimensiona e comprime imagem no cliente (máx 480x480 WebP/JPEG)
 * para carregamento instantâneo via NFC e economia de banda/storage.
 */
export function compressImageFile(file, maxSize = 480, quality = 0.82) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      return reject(new Error('Arquivo inválido. Envie uma imagem (PNG, JPG ou WebP).'));
    }
    if (file.size > 8 * 1024 * 1024) {
      return reject(new Error('Imagem muito grande (máximo 8 MB).'));
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagem não suportado.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let { width, height } = img;
        if (width > height) {
          if (width > maxSize) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          }
        } else if (height > maxSize) {
          width = Math.round((width * maxSize) / height);
          height = maxSize;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        canvas.toBlob(
          (blob) => resolve({ dataUrl, blob }),
          'image/jpeg',
          quality
        );
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Catálogo de redes sociais suportadas no grid
 */
export const SOCIAL_PLATFORMS = [
  { id: 'instagram', label: 'Instagram', color: '#E1306C', icon: '📸', placeholder: 'https://instagram.com/usuario' },
  { id: 'facebook', label: 'Facebook', color: '#1877F2', icon: '📘', placeholder: 'https://facebook.com/usuario' },
  { id: 'whatsapp', label: 'WhatsApp', color: '#25D366', icon: '💬', placeholder: 'https://wa.me/55...' },
  { id: 'tiktok', label: 'TikTok', color: '#111827', icon: '🎵', placeholder: 'https://tiktok.com/@usuario' },
  { id: 'youtube', label: 'YouTube', color: '#FF0000', icon: '▶️', placeholder: 'https://youtube.com/@canal' },
  { id: 'x', label: 'X (Twitter)', color: '#0F172A', icon: '𝕏', placeholder: 'https://x.com/usuario' },
  { id: 'linkedin', label: 'LinkedIn', color: '#0A66C2', icon: '💼', placeholder: 'https://linkedin.com/in/usuario' },
  { id: 'threads', label: 'Threads', color: '#18181B', icon: '🧵', placeholder: 'https://threads.net/@usuario' },
  { id: 'telegram', label: 'Telegram', color: '#229ED9', icon: '✈️', placeholder: 'https://t.me/usuario' },
  { id: 'bluesky', label: 'Bluesky', color: '#0085FF', icon: '🦋', placeholder: 'https://bsky.app/profile/usuario' },
  { id: 'pinterest', label: 'Pinterest', color: '#E60023', icon: '📌', placeholder: 'https://pinterest.com/usuario' },
  { id: 'snapchat', label: 'Snapchat', color: '#CA8A04', icon: '👻', placeholder: 'https://snapchat.com/add/usuario' },
  { id: 'twitch', label: 'Twitch', color: '#9146FF', icon: '🎮', placeholder: 'https://twitch.tv/usuario' },
  { id: 'reddit', label: 'Reddit', color: '#FF4500', icon: '🤖', placeholder: 'https://reddit.com/u/usuario' },
  { id: 'github', label: 'GitHub', color: '#1F2937', icon: '🐙', placeholder: 'https://github.com/usuario' },
  { id: 'slack', label: 'Slack', color: '#4A154B', icon: '💬', placeholder: 'https://slack.com/...' },
  { id: 'skype', label: 'Skype', color: '#00AFF0', icon: '📞', placeholder: 'https://skype.com/...' },
  { id: 'line', label: 'Line', color: '#06C755', icon: '💚', placeholder: 'https://line.me/...' },
  { id: 'wechat', label: 'WeChat', color: '#07C160', icon: '🗨️', placeholder: 'https://wechat.com/...' },
  { id: 'medium', label: 'Medium', color: '#111827', icon: '✍️', placeholder: 'https://medium.com/@usuario' },
  { id: 'mastodon', label: 'Mastodon', color: '#6364FF', icon: '🐘', placeholder: 'https://mastodon.social/@usuario' },
  { id: 'dribbble', label: 'Dribbble', color: '#EA4C89', icon: '🏀', placeholder: 'https://dribbble.com/usuario' },
  { id: 'deviantart', label: 'DeviantArt', color: '#05CC47', icon: '🎨', placeholder: 'https://deviantart.com/usuario' },
  { id: 'flickr', label: 'Flickr', color: '#FF0084', icon: '📷', placeholder: 'https://flickr.com/photos/usuario' },
  { id: 'icq', label: 'ICQ', color: '#16A34A', icon: '🌼', placeholder: 'https://icq.com/...' },
  { id: 'soundcloud', label: 'SoundCloud', color: '#FF5500', icon: '☁️', placeholder: 'https://soundcloud.com/usuario' },
  { id: 'steam', label: 'Steam', color: '#1B2838', icon: '🕹️', placeholder: 'https://steamcommunity.com/id/usuario' },
  { id: 'tumblr', label: 'Tumblr', color: '#35465C', icon: '📝', placeholder: 'https://tumblr.com/usuario' },
  { id: 'unitlink', label: 'Unit.Link', color: '#334155', icon: '♾️', placeholder: 'https://unit.link/usuario' },
  { id: 'vk', label: 'VK', color: '#0077FF', icon: '🌐', placeholder: 'https://vk.com/usuario' },
  { id: 'site', label: 'Site / Portfólio', color: '#6366F1', icon: '🌐', placeholder: 'https://seusite.com.br' },
  { id: 'outro', label: 'Outro Link', color: '#0D9488', icon: '🔗', placeholder: 'https://...' },
];

export const EMERGENCY_RELATIONS = [
  'Pai',
  'Mãe',
  'Filho(a)',
  'Marido',
  'Esposa',
  'Namorado(a)',
  'Irmão(ã)',
  'Avô(ó)',
  'Tio(a)',
  'Chefe',
  'Amigo(a)',
  'Tutor(a)',
  'Vizinho(a)',
  'Outro',
];

export const FALLBACK_COUNTRIES = [
  { code: 'BR', name: 'Brasil', ddi: '55', flag: '🇧🇷' },
  { code: 'PT', name: 'Portugal', ddi: '351', flag: '🇵🇹' },
  { code: 'US', name: 'Estados Unidos', ddi: '1', flag: '🇺🇸' },
  { code: 'AR', name: 'Argentina', ddi: '54', flag: '🇦🇷' },
  { code: 'PY', name: 'Paraguai', ddi: '595', flag: '🇵🇾' },
  { code: 'UY', name: 'Uruguai', ddi: '598', flag: '🇺🇾' },
  { code: 'BO', name: 'Bolívia', ddi: '591', flag: '🇧🇴' },
  { code: 'CL', name: 'Chile', ddi: '56', flag: '🇨🇱' },
  { code: 'CO', name: 'Colômbia', ddi: '57', flag: '🇨🇴' },
  { code: 'PE', name: 'Peru', ddi: '51', flag: '🇵🇪' },
  { code: 'MX', name: 'México', ddi: '52', flag: '🇲🇽' },
  { code: 'ES', name: 'Espanha', ddi: '34', flag: '🇪🇸' },
  { code: 'IT', name: 'Itália', ddi: '39', flag: '🇮🇹' },
  { code: 'FR', name: 'França', ddi: '33', flag: '🇫🇷' },
  { code: 'DE', name: 'Alemanha', ddi: '49', flag: '🇩🇪' },
  { code: 'GB', name: 'Reino Unido', ddi: '44', flag: '🇬🇧' },
  { code: 'CA', name: 'Canadá', ddi: '1', flag: '🇨🇦' },
  { code: 'JP', name: 'Japão', ddi: '81', flag: '🇯🇵' },
];

let cachedCountries = null;

/**
 * Busca lista completa de países + DDI via API pública RestCountries (com fallback instantâneo)
 */
export async function fetchCountriesWithDdi() {
  if (cachedCountries) return cachedCountries;
  try {
    const res = await fetch('https://restcountries.com/v3.1/all?fields=name,cca2,idd,flag');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const list = data
      .map((c) => {
        const root = (c.idd?.root || '').replace('+', '');
        const suffix = Array.isArray(c.idd?.suffixes) && c.idd.suffixes.length === 1 ? c.idd.suffixes[0] : '';
        const ddi = onlyDigits(root + suffix);
        return {
          code: String(c.cca2 || '').toUpperCase(),
          name: c.name?.common || c.cca2,
          ddi,
          flag: c.flag || '',
        };
      })
      .filter((c) => c.code && c.ddi)
      .sort((a, b) => (a.code === 'BR' ? -1 : b.code === 'BR' ? 1 : a.name.localeCompare(b.name)));
    if (list.length > 20) {
      cachedCountries = list;
      return list;
    }
  } catch {
    // usa fallback local instantâneo
  }
  cachedCountries = FALLBACK_COUNTRIES;
  return cachedCountries;
}

export function getFlagImageUrl(countryCode) {
  const code = String(countryCode || 'BR').toLowerCase();
  return `https://flagcdn.com/24x18/${code}.png`;
}

export const CATEGORIES = {
  chaveiro: {
    label: 'Chaveiro de Chaves',
    badge: '🔑 Chaveiro de Chaves',
    lostTitle: 'CHAVE PERDIDA!',
    gradient: 'linear-gradient(180deg, #16161D 0%, #0E0E13 100%)',
    extraFields: [
      { key: 'empresa', label: 'Empresa onde trabalha', placeholder: 'Ex: ACME Tecnologia' },
    ],
  },
  cartao_virtual: {
    label: 'Cartão Virtual (vCard)',
    badge: '🪪 Cartão Virtual',
    lostTitle: 'CARTÃO VIRTUAL',
    gradient: 'linear-gradient(180deg, #16161D 0%, #0E0E13 100%)',
    extraFields: [
      { key: 'empresa', label: 'Empresa', placeholder: 'Nome da empresa' },
      { key: 'cargo', label: 'Cargo', placeholder: 'Ex: Diretor Comercial' },
      { key: 'produto', label: 'Produto / Serviço que representa', placeholder: 'Ex: Automação Industrial, Seguros...' },
      { key: 'site', label: 'Site da Empresa', placeholder: 'https://suaempresa.com.br', type: 'url' },
      { key: 'logo_empresa', label: 'Logomarca da Empresa', type: 'image' },
    ],
  },
  pcd: {
    label: 'Pessoa PCD',
    badge: '♿ Pessoa PCD',
    lostTitle: 'PESSOA PCD — PRECISA DE AJUDA!',
    gradient: 'linear-gradient(180deg, #16161D 0%, #0E0E13 100%)',
    extraFields: [
      { key: 'tutor_nome', label: 'Nome do Tutor / Responsável', placeholder: 'Ex: Maria Silva (Mãe)' },
      { key: 'tutor_contato', label: 'Contato do Tutor', placeholder: '(00) 0 0000-0000', type: 'tel' },
      { key: 'condicao', label: 'Condição / Necessidade Especial', placeholder: 'Ex: Autismo, deficiência auditiva, medicação...' },
    ],
  },
  idoso: {
    label: 'Idoso Frágil',
    badge: '👴 Idoso Frágil',
    lostTitle: 'IDOSO PERDIDO — AJUDE A LOCALIZAR!',
    gradient: 'linear-gradient(180deg, #16161D 0%, #0E0E13 100%)',
    extraFields: [
      { key: 'tutor_nome', label: 'Nome do Responsável / Cuidador', placeholder: 'Ex: João (Filho)' },
      { key: 'tutor_contato', label: 'Contato do Responsável', placeholder: '(00) 0 0000-0000', type: 'tel' },
      { key: 'condicao', label: 'Condições de Saúde / Medicamentos', placeholder: 'Ex: Alzheimer, Diabetes, Hipertensão...' },
    ],
  },
  pet: {
    label: 'Pet / Coleira',
    badge: '🐾 Tag Pet',
    lostTitle: 'PET PERDIDO — AJUDE A VOLTAR PRA CASA!',
    gradient: 'linear-gradient(180deg, #16161D 0%, #0E0E13 100%)',
    extraFields: [
      { key: 'tutor_nome', label: 'Nome do Tutor', placeholder: 'Ex: Ana Paula' },
      { key: 'tutor_contato', label: 'Contato do Tutor', placeholder: '(00) 0 0000-0000', type: 'tel' },
      { key: 'raca', label: 'Raça do Pet', placeholder: 'Ex: Golden Retriever, SRD...' },
      { key: 'idade', label: 'Idade', placeholder: 'Ex: 3 anos' },
      { key: 'vacinas', label: 'Vacinas em dia', placeholder: 'Ex: V10, Antirrábica em dia' },
    ],
  },
  mala: {
    label: 'Malas / Bagagem',
    badge: '🧳 Mala Identificada',
    lostTitle: 'MALA / BAGAGEM PERDIDA!',
    gradient: 'linear-gradient(180deg, #16161D 0%, #0E0E13 100%)',
    extraFields: [
      { key: 'destino', label: 'Destino / Observação de Viagem', placeholder: 'Ex: Voo / Hotel / Contato alternativo' },
    ],
  },
  crianca: {
    label: 'Criança',
    badge: '🧒 Criança Segura',
    lostTitle: 'CRIANÇA PERDIDA — ENTRE EM CONTATO AGORA!',
    gradient: 'linear-gradient(180deg, #16161D 0%, #0E0E13 100%)',
    extraFields: [
      { key: 'pais_nome', label: 'Nome dos Pais / Responsáveis', placeholder: 'Ex: Carlos e Carla' },
      { key: 'pais_telefone', label: 'Telefone dos Pais', placeholder: '(00) 0 0000-0000', type: 'tel' },
    ],
  },
  mochila: {
    label: 'Mochila e Objetos',
    badge: '🎒 Mochila / Objeto',
    lostTitle: 'MOCHILA / OBJETO PERDIDO!',
    gradient: 'linear-gradient(180deg, #16161D 0%, #0E0E13 100%)',
    extraFields: [
      { key: 'pais_nome', label: 'Nome dos Pais / Responsáveis', placeholder: 'Ex: Maria e José' },
      { key: 'escola', label: 'Escola / Turma', placeholder: 'Ex: Colégio Objetivo - 3º Ano B' },
    ],
  },
  // Compatibilidade retroativa com tags antigas
  pessoa: {
    label: 'Cartão Pessoal',
    badge: '🪪 Perfil NFC',
    lostTitle: 'ITEM PERDIDO!',
    gradient: 'linear-gradient(180deg, #16161D 0%, #0E0E13 100%)',
    extraFields: [],
  },
  objeto: {
    label: 'Mala / Equipamento',
    badge: '🧳 Item Identificado',
    lostTitle: 'MALA / OBJETO PERDIDO!',
    gradient: 'linear-gradient(180deg, #16161D 0%, #0E0E13 100%)',
    extraFields: [],
  },
};

/**
 * Formata CPF (000.000.000-00) ou CNPJ (00.000.000/0000-00)
 */
export function maskCpfCnpj(raw) {
  const d = onlyDigits(raw).slice(0, 14);
  if (d.length <= 11) {
    if (d.length <= 3) return d;
    if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
    if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  }
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

export function attachCpfCnpjMask(inputEl) {
  if (!inputEl) return;
  const apply = () => {
    inputEl.value = maskCpfCnpj(inputEl.value);
  };
  inputEl.addEventListener('input', apply);
  inputEl.addEventListener('blur', apply);
  if (inputEl.value) apply();
}

export function generateRandomPin4() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

/**
 * Gera e baixa arquivo vCard (.vcf) para Cartão Virtual / Contato
 */
export function downloadVCard(tag) {
  const extra = tag.dados_especificos || {};
  const ddi = onlyDigits(tag.ddi) || '55';
  const phones = (Array.isArray(tag.telefones) && tag.telefones.length ? tag.telefones : tag.telefone ? [tag.telefone] : []);
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${tag.nome || tag.nome_popular || 'Contato'}`,
    `NICKNAME:${tag.nome_popular || ''}`,
  ];
  if (extra.empresa) lines.push(`ORG:${extra.empresa}`);
  if (extra.cargo || tag.profissao) lines.push(`TITLE:${extra.cargo || tag.profissao}`);
  phones.forEach((p, idx) => {
    const digits = onlyDigits(p);
    if (!digits) return;
    const full = digits.startsWith(ddi) ? `+${digits}` : `+${ddi}${digits}`;
    lines.push(`TEL;TYPE=${idx === 0 ? 'CELL,VOICE' : 'WORK,VOICE'}:${full}`);
  });
  if (tag.email) lines.push(`EMAIL;TYPE=INTERNET:${tag.email}`);
  if (extra.site) lines.push(`URL:${sanitizeUrl(extra.site)}`);
  if (tag.endereco_completo) lines.push(`ADR;TYPE=WORK:;;${tag.endereco_completo};${tag.cidade || ''};${tag.uf || ''};;${tag.pais || 'BR'}`);
  if (extra.produto) lines.push(`NOTE:Representa: ${extra.produto}`);
  lines.push('END:VCARD');

  const blob = new Blob([lines.join('\r\n')], { type: 'text/vcard;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${tag.slug || 'contato'}.vcf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
