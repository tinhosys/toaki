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
 * Formata telefone brasileiro para exibição: (00) 0 0000-0000
 */
export function formatPhoneBR(phone) {
  let d = onlyDigits(phone);
  if ((d.length === 13 || d.length === 12) && d.startsWith('55')) {
    d = d.slice(2);
  }
  if (d.length === 11) {
    return `(${d.slice(0, 2)}) ${d.slice(2, 3)} ${d.slice(3, 7)}-${d.slice(7)}`;
  }
  if (d.length === 10) {
    return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  }
  return phone || '';
}

/**
 * Máscara em tempo real para inputs de telefone: (00) 0 0000-0000
 */
export function maskPhoneInputValue(raw) {
  const d = onlyDigits(raw).slice(0, 11);
  if (!d) return '';
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 3) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2, 3)} ${d.slice(3)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 3)} ${d.slice(3, 7)}-${d.slice(7)}`;
}

export function attachPhoneMask(inputEl) {
  if (!inputEl) return;
  const apply = () => {
    inputEl.value = maskPhoneInputValue(inputEl.value);
  };
  inputEl.addEventListener('input', apply);
  inputEl.addEventListener('blur', apply);
  if (inputEl.value) apply();
}

/**
 * Monta link seguro para WhatsApp (https://wa.me/55...)
 */
export function buildWhatsAppUrl(phone, message = '') {
  let digits = onlyDigits(phone);
  if (!digits) return '';
  if (digits.length === 10 || digits.length === 11) {
    digits = '55' + digits;
  }
  const base = `https://wa.me/${digits}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

/**
 * Monta link seguro para ligação telefônica (tel:...)
 */
export function buildTelUrl(phone) {
  const digits = onlyDigits(phone);
  if (!digits) return '';
  return `tel:${digits.length <= 11 ? '+55' + digits : '+' + digits}`;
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
  { id: 'instagram', label: 'Instagram', color: '#E1306C', icon: '📸', placeholder: 'https://instagram.com/seuusuario' },
  { id: 'facebook', label: 'Facebook', color: '#1877F2', icon: '📘', placeholder: 'https://facebook.com/seuusuario' },
  { id: 'tiktok', label: 'TikTok', color: '#111827', icon: '🎵', placeholder: 'https://tiktok.com/@seuusuario' },
  { id: 'linkedin', label: 'LinkedIn', color: '#0A66C2', icon: '💼', placeholder: 'https://linkedin.com/in/seuusuario' },
  { id: 'youtube', label: 'YouTube', color: '#FF0000', icon: '▶️', placeholder: 'https://youtube.com/@seucanal' },
  { id: 'x', label: 'X / Twitter', color: '#0F172A', icon: '𝕏', placeholder: 'https://x.com/seuusuario' },
  { id: 'site', label: 'Site / Portfólio', color: '#6366F1', icon: '🌐', placeholder: 'https://seusite.com.br' },
  { id: 'pix', label: 'Outro Link', color: '#0D9488', icon: '🔗', placeholder: 'https://...' },
];

export const CATEGORIES = {
  chaveiro: { label: 'Chaveiro / Objeto', badge: '🔑 Chaveiro NFC', gradient: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 50%, #ec4899 100%)' },
  pet: { label: 'Pet / Coleira', badge: '🐾 Tag Pet', gradient: 'linear-gradient(135deg, #f59e0b 0%, #f97316 50%, #ef4444 100%)' },
  crianca: { label: 'Mochila / Criança', badge: '🎒 Mochila Segura', gradient: 'linear-gradient(135deg, #06b6d4 0%, #3b82f6 50%, #6366f1 100%)' },
  pessoa: { label: 'Cartão Pessoal', badge: '🪪 Perfil NFC', gradient: 'linear-gradient(135deg, #10b981 0%, #14b8a6 50%, #0ea5e9 100%)' },
  objeto: { label: 'Mala / Equipamento', badge: '🧳 Item Identificado', gradient: 'linear-gradient(135deg, #8b5cf6 0%, #6366f1 50%, #0ea5e9 100%)' },
};
