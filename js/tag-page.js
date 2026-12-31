import { CONFIG } from './config.js?v=1.009';
import { db } from './db.js?v=1.009';
import {
  CATEGORIES,
  SOCIAL_PLATFORMS,
  buildMapsUrl,
  buildTelUrl,
  buildWhatsAppUrl,
  escapeHtml,
  formatDateBR,
  formatPhoneBR,
  normalizeSlug,
  sanitizeUrl,
} from './security.js?v=1.009';

const $ = (sel) => document.querySelector(sel);

function showToast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 3200);
}

/**
 * Resolve o slug tanto via query (?slug=joaomaria) quanto via URL limpa (/joaomaria)
 */
function resolveSlugFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const querySlug = params.get('slug');
  if (querySlug) return normalizeSlug(querySlug);

  const parts = window.location.pathname.split('/').filter(Boolean);
  const filtered = parts[0]?.toLowerCase() === 'toaki' ? parts.slice(1) : parts;
  if (filtered.length === 1 && !filtered[0].endsWith('.html')) {
    return normalizeSlug(filtered[0]);
  }
  return '';
}

async function init() {
  document.querySelectorAll('[data-app-version]').forEach((el) => {
    el.textContent = `v${CONFIG.APP_VERSION}`;
  });
  const slug = resolveSlugFromUrl();
  if (!slug) {
    $('#nfc-loading').classList.add('hidden');
    $('#nfc-not-found').classList.remove('hidden');
    return;
  }

  // Deixa o endereço limpo na barra do navegador (ex: toaki.net.br/dede)
  const host = window.location.hostname;
  if ((host === 'toaki.net.br' || host === 'www.toaki.net.br') && window.location.pathname.endsWith('tag.html')) {
    try {
      window.history.replaceState({}, '', '/' + slug);
    } catch {
      // ignora se não suportado
    }
  }

  try {
    const tag = await db.getPublicTag(slug);
    $('#nfc-loading').classList.add('hidden');

    if (!tag) {
      $('#nfc-not-found').classList.remove('hidden');
      return;
    }

    document.title = `${tag.nome_popular || tag.nome} • TôAki NFC`;
    renderPublicTag(tag);
  } catch (err) {
    $('#nfc-loading').innerHTML = `
      <div style="font-size:2rem;margin-bottom:8px;">⚠️</div>
      <div style="font-weight:700;">Não foi possível carregar esta tag.</div>
      <div style="font-size:0.84rem;color:var(--text-muted);margin-top:6px;">${escapeHtml(err.message)}</div>
    `;
  }
}

function renderPublicTag(tag) {
  const cat = CATEGORIES[tag.categoria] || CATEGORIES.chaveiro;
  const initials = (tag.nome_popular || tag.nome || 'ML').trim().slice(0, 2).toUpperCase();
  const safePhoto = sanitizeUrl(tag.foto_url, { allowDataImage: true });

  const waUrl = buildWhatsAppUrl(
    tag.telefone,
    `Olá! Acabei de aproximar meu celular na tag NFC de "${tag.nome_popular || tag.nome}".`
  );
  const emgTelUrl = buildTelUrl(tag.contato_emergencia_telefone || tag.telefone);
  const emgWaUrl = buildWhatsAppUrl(
    tag.contato_emergencia_telefone || tag.telefone,
    `URGENTE! Encontrei a tag NFC de "${tag.nome_popular || tag.nome}".`
  );
  const mapsUrl = tag.endereco_completo ? buildMapsUrl(tag.endereco_completo) : '';

  const redes = Array.isArray(tag.redes_sociais)
    ? tag.redes_sociais.filter((r) => sanitizeUrl(r.url))
    : [];

  const socialGridHtml = redes
    .map((r) => {
      const url = sanitizeUrl(r.url);
      const meta = SOCIAL_PLATFORMS.find((p) => p.id === r.plataforma) || SOCIAL_PLATFORMS[6];
      const label = r.label || meta.label;
      return `
        <a class="social-tile" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">
          <span class="social-tile-icon" style="background:${meta.color};">${meta.icon}</span>
          <span class="social-tile-text">${escapeHtml(label)}</span>
        </a>
      `;
    })
    .join('');

  const view = $('#nfc-view');
  view.innerHTML = `
    ${tag.modo_perdido ? `
      <div class="lost-banner" role="alert">
        <div class="lost-banner-icon">🚨</div>
        <div>
          <h2>ATENÇÃO: ITEM / PET PERDIDO!</h2>
          <p>${escapeHtml(tag.mensagem_perdido || 'Se você encontrou esta tag, por favor entre em contato imediatamente pelo WhatsApp ou botão de emergência abaixo!')}</p>
        </div>
      </div>
    ` : ''}

    <main class="nfc-card">
      <div class="nfc-hero" style="background:${cat.gradient};">
        <span class="nfc-cat-pill">${escapeHtml(cat.badge)}</span>
      </div>

      <div class="nfc-avatar-wrap">
        <div class="nfc-avatar">
          ${safePhoto ? `<img src="${escapeHtml(safePhoto)}" alt="${escapeHtml(tag.nome_popular)}" />` : escapeHtml(initials)}
        </div>
      </div>

      <div class="nfc-content">
        <header class="nfc-identity">
          <h1 class="nfc-popular">${escapeHtml(tag.nome_popular || tag.nome)}</h1>
          <p class="nfc-fullname">${escapeHtml(tag.nome)}</p>

          <div class="nfc-meta-chips">
            ${tag.cidade ? `<span class="meta-chip">📍 ${escapeHtml(tag.cidade)}${tag.uf ? ' - ' + escapeHtml(tag.uf) : ''}</span>` : ''}
            ${tag.profissao ? `<span class="meta-chip">💼 ${escapeHtml(tag.profissao)}</span>` : ''}
            ${tag.data_nascimento ? `<span class="meta-chip">🎂 ${escapeHtml(formatDateBR(tag.data_nascimento))}</span>` : ''}
            ${tag.tipagem_sanguinea ? `<span class="meta-chip blood">🩸 Tipo ${escapeHtml(tag.tipagem_sanguinea)}</span>` : ''}
          </div>
        </header>

        <!-- Ações Rápidas -->
        <section class="nfc-actions">
          ${waUrl ? `
            <a class="btn btn-whatsapp btn-lg btn-block" href="${escapeHtml(waUrl)}" target="_blank" rel="noopener noreferrer">
              💬 Chamar no WhatsApp
            </a>
          ` : ''}

          ${(tag.contato_emergencia_telefone || tag.telefone) ? `
            <button type="button" class="btn btn-gps btn-lg btn-block" id="btn-send-gps">
              📍 Achei! Enviar minha localização
            </button>
          ` : ''}

          <div class="nfc-actions-row">
            ${emgTelUrl ? `
              <a class="btn btn-danger" href="${escapeHtml(emgTelUrl)}">
                🚨 Ligar Emergência
              </a>
            ` : ''}
            ${tag.telefone ? `
              <a class="btn btn-secondary" href="${escapeHtml(buildTelUrl(tag.telefone))}">
                📞 Ligar Dono
              </a>
            ` : ''}
          </div>
        </section>

        <!-- Cuidados Especiais -->
        ${tag.cuidados_especiais ? `
          <section class="nfc-section care">
            <h2 class="nfc-section-title">⚠️ Cuidados Especiais & Observações</h2>
            <p class="care-text">${escapeHtml(tag.cuidados_especiais)}</p>
          </section>
        ` : ''}

        <!-- Contato de Emergência -->
        ${(tag.contato_emergencia_nome || tag.contato_emergencia_telefone) ? `
          <section class="nfc-section emergency">
            <h2 class="nfc-section-title">🆘 Contato de Emergência</h2>
            <div class="emergency-box">
              <div>
                <strong style="display:block;font-size:0.96rem;">${escapeHtml(tag.contato_emergencia_nome || 'Responsável')}</strong>
                <span style="font-size:0.88rem;color:#7f1d1d;font-weight:600;">${escapeHtml(formatPhoneBR(tag.contato_emergencia_telefone))}</span>
              </div>
              <div style="display:flex;gap:8px;">
                ${emgTelUrl ? `<a class="btn btn-danger btn-sm" href="${escapeHtml(emgTelUrl)}">📞 Ligar</a>` : ''}
                ${emgWaUrl ? `<a class="btn btn-whatsapp btn-sm" href="${escapeHtml(emgWaUrl)}" target="_blank" rel="noopener noreferrer">💬 Zap</a>` : ''}
              </div>
            </div>
          </section>
        ` : ''}

        <!-- Informações Pessoais e Endereço -->
        ${(tag.telefone || tag.email || tag.endereco_completo) ? `
          <section class="nfc-section">
            <h2 class="nfc-section-title">📋 Informações de Contato</h2>
            <div class="info-list">
              ${tag.telefone ? `
                <div class="info-row">
                  <span class="info-row-icon">📱</span>
                  <div>
                    <span class="info-row-label">Telefone / WhatsApp</span>
                    <a class="info-row-val" href="${escapeHtml(waUrl)}" target="_blank" rel="noopener noreferrer" style="color:var(--whatsapp-dark);">
                      ${escapeHtml(formatPhoneBR(tag.telefone))}
                    </a>
                  </div>
                </div>
              ` : ''}
              ${tag.email ? `
                <div class="info-row">
                  <span class="info-row-icon">✉️</span>
                  <div>
                    <span class="info-row-label">E-mail</span>
                    <a class="info-row-val" href="mailto:${escapeHtml(tag.email)}" style="color:var(--primary-dark);">
                      ${escapeHtml(tag.email)}
                    </a>
                  </div>
                </div>
              ` : ''}
              ${tag.endereco_completo ? `
                <div class="info-row">
                  <span class="info-row-icon">🏠</span>
                  <div>
                    <span class="info-row-label">Endereço Completo</span>
                    <div class="info-row-val">${escapeHtml(tag.endereco_completo)}</div>
                    ${mapsUrl ? `
                      <a href="${escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:4px;font-size:0.82rem;font-weight:700;color:var(--primary-dark);">
                        🗺️ Abrir no Google Maps →
                      </a>
                    ` : ''}
                  </div>
                </div>
              ` : ''}
            </div>
          </section>
        ` : ''}

        <!-- Grid de Redes Sociais -->
        ${socialGridHtml ? `
          <section class="nfc-section">
            <h2 class="nfc-section-title">🌐 Redes Sociais</h2>
            <div class="social-grid">
              ${socialGridHtml}
            </div>
          </section>
        ` : ''}
      </div>
    </main>
  `;

  view.classList.remove('hidden');

  // Botão "Achei! Enviar minha localização" via GPS + WhatsApp
  const gpsBtn = $('#btn-send-gps');
  if (gpsBtn) {
    gpsBtn.addEventListener('click', () => {
      const targetPhone = tag.contato_emergencia_telefone || tag.telefone;
      const nome = tag.nome_popular || tag.nome;

      if (!navigator.geolocation) {
        window.open(
          buildWhatsAppUrl(targetPhone, `Olá! Encontrei a tag NFC de ${nome}.`),
          '_blank',
          'noopener,noreferrer'
        );
        return;
      }

      gpsBtn.disabled = true;
      gpsBtn.textContent = '📡 Obtendo sua localização...';

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude } = pos.coords;
          const mapLink = `https://maps.google.com/?q=${latitude},${longitude}`;
          const msg = `Olá! Encontrei a tag NFC de "${nome}". Minha localização atual é: ${mapLink}`;
          window.open(buildWhatsAppUrl(targetPhone, msg), '_blank', 'noopener,noreferrer');
          gpsBtn.disabled = false;
          gpsBtn.textContent = '📍 Achei! Enviar minha localização';
        },
        () => {
          showToast('Localização não autorizada — abrindo WhatsApp direto.');
          const msg = `Olá! Encontrei a tag NFC de "${nome}". Como posso devolver?`;
          window.open(buildWhatsAppUrl(targetPhone, msg), '_blank', 'noopener,noreferrer');
          gpsBtn.disabled = false;
          gpsBtn.textContent = '📍 Achei! Enviar minha localização';
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    });
  }
}

init();
