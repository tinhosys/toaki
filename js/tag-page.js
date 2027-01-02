import { CONFIG } from './config.js?v=2.001';
import { db } from './db.js?v=2.001';
import {
  CATEGORIES,
  SOCIAL_PLATFORMS,
  buildMapsUrl,
  buildTelUrl,
  buildWhatsAppUrl,
  downloadVCard,
  escapeHtml,
  formatPhoneBR,
  getFlagImageUrl,
  normalizeSlug,
  sanitizeUrl,
} from './security.js?v=2.001';

const $ = (sel) => document.querySelector(sel);

function showToast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 3200);
}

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

  const host = window.location.hostname;
  if ((host === 'toaki.net.br' || host === 'www.toaki.net.br') && window.location.pathname.endsWith('tag.html')) {
    try {
      window.history.replaceState({}, '', '/' + slug);
    } catch {
      // ignora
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
  const vis = tag.mostrar_campos || {};
  const show = (key) => vis[key] !== false;

  const cat = CATEGORIES[tag.categoria] || CATEGORIES.chaveiro;
  const initials = (tag.nome_popular || tag.nome || 'TA').trim().slice(0, 2).toUpperCase();
  const safePhoto = sanitizeUrl(tag.foto_url, { allowDataImage: true });
  const ddi = tag.ddi || '55';
  const countryCode = tag.pais || 'BR';
  const flagImg = `<img src="${getFlagImageUrl(countryCode)}" alt="${escapeHtml(countryCode)}" style="width:18px;height:13px;border-radius:2px;display:inline-block;vertical-align:middle;" />`;

  const phones = (Array.isArray(tag.telefones) && tag.telefones.length ? tag.telefones : tag.telefone ? [tag.telefone] : []).slice(0, 3);
  const mainPhone = phones[0] || '';

  const emgs = (
    Array.isArray(tag.contatos_emergencia) && tag.contatos_emergencia.length
      ? tag.contatos_emergencia
      : (tag.contato_emergencia_nome || tag.contato_emergencia_telefone)
        ? [{ nome: tag.contato_emergencia_nome || 'Responsável', relacao: '', telefone: tag.contato_emergencia_telefone || '' }]
        : []
  ).slice(0, 3);

  const firstEmgPhone = emgs.find((c) => c.telefone)?.telefone || mainPhone;
  const waMsg = `Olá! Acabei de aproximar meu celular na tag NFC de "${tag.nome_popular || tag.nome}".`;
  const mainWaUrl = buildWhatsAppUrl(mainPhone, waMsg, ddi);
  const firstEmgTelUrl = buildTelUrl(firstEmgPhone, ddi);

  const showEmail = show('email') && tag.mostrar_email !== false && Boolean(tag.email);
  const showAddr = show('endereco') && tag.mostrar_endereco !== false && Boolean(tag.endereco_completo);
  const mapsUrl = showAddr ? buildMapsUrl(tag.endereco_completo) : '';

  const cityPart = show('cidade') && tag.cidade ? tag.cidade : '';
  const ufPart = show('uf') && tag.uf ? tag.uf : '';
  const locText = [cityPart, ufPart].filter(Boolean).join(' - ');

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

  const phonesListHtml = phones
    .map((ph, i) => {
      const wa = buildWhatsAppUrl(ph, waMsg, ddi);
      const tel = buildTelUrl(ph, ddi);
      return `
        <div class="info-row" style="align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="info-row-icon">📱</span>
            <div>
              <span class="info-row-label">Telefone ${phones.length > 1 ? i + 1 : '/ WhatsApp'}</span>
              <span class="info-row-val">${flagImg} +${escapeHtml(ddi)} ${escapeHtml(formatPhoneBR(ph))}</span>
            </div>
          </div>
          <div style="display:flex;gap:6px;">
            <a class="btn btn-whatsapp btn-sm" href="${escapeHtml(wa)}" target="_blank" rel="noopener noreferrer">💬 Zap</a>
            <a class="btn btn-secondary btn-sm" href="${escapeHtml(tel)}">📞</a>
          </div>
        </div>
      `;
    })
    .join('');

  const emgListHtml = emgs
    .map((c) => {
      const tel = buildTelUrl(c.telefone, ddi);
      const wa = buildWhatsAppUrl(c.telefone, `URGENTE! Encontrei a tag NFC de "${tag.nome_popular || tag.nome}".`, ddi);
      return `
        <div class="emergency-box" style="padding:10px 0;border-bottom:1px solid #fecaca;">
          <div>
            <strong style="font-size:0.95rem;">${escapeHtml(c.nome || 'Responsável')}</strong>
            ${c.relacao ? `<span class="relation-pill">${escapeHtml(c.relacao)}</span>` : ''}
            ${c.telefone ? `<div style="font-size:0.86rem;color:#7f1d1d;font-weight:600;margin-top:2px;">${flagImg} +${escapeHtml(ddi)} ${escapeHtml(formatPhoneBR(c.telefone))}</div>` : ''}
          </div>
          <div style="display:flex;gap:6px;">
            ${tel ? `<a class="btn btn-danger btn-sm" href="${escapeHtml(tel)}">📞 Ligar</a>` : ''}
            ${wa ? `<a class="btn btn-whatsapp btn-sm" href="${escapeHtml(wa)}" target="_blank" rel="noopener noreferrer">💬 Zap</a>` : ''}
          </div>
        </div>
      `;
    })
    .join('');

  const extra = tag.dados_especificos || {};
  const extraRows = [];
  if (extra.empresa) extraRows.push({ icon: '🏢', label: 'Empresa', val: extra.empresa });
  if (extra.cargo) extraRows.push({ icon: '💼', label: 'Cargo', val: extra.cargo });
  if (extra.produto) extraRows.push({ icon: '📦', label: 'Produto / Serviço', val: extra.produto });
  if (extra.site) extraRows.push({ icon: '🌐', label: 'Site', val: extra.site, isUrl: true });
  if (extra.tutor_nome) extraRows.push({ icon: '👤', label: 'Tutor / Responsável', val: extra.tutor_nome });
  if (extra.tutor_contato) extraRows.push({ icon: '📞', label: 'Contato do Tutor', val: extra.tutor_contato, isTel: true });
  if (extra.pais_nome) extraRows.push({ icon: '👨‍👩‍👧', label: 'Pais / Responsáveis', val: extra.pais_nome });
  if (extra.pais_telefone) extraRows.push({ icon: '📞', label: 'Telefone dos Pais', val: extra.pais_telefone, isTel: true });
  if (extra.escola) extraRows.push({ icon: '🏫', label: 'Escola / Turma', val: extra.escola });
  if (extra.raca) extraRows.push({ icon: '🐾', label: 'Raça', val: extra.raca });
  if (extra.idade) extraRows.push({ icon: '🎂', label: 'Idade', val: extra.idade });
  if (extra.vacinas) extraRows.push({ icon: '💉', label: 'Vacinas', val: extra.vacinas });
  if (extra.condicao) extraRows.push({ icon: '🩺', label: 'Condição / Saúde', val: extra.condicao });
  if (extra.destino) extraRows.push({ icon: '✈️', label: 'Destino / Viagem', val: extra.destino });

  const extraSectionHtml = extraRows.length || extra.logo_empresa
    ? `
      <section class="nfc-section">
        <h2 class="nfc-section-title">${escapeHtml(cat.badge)}</h2>
        ${extra.logo_empresa ? `<div style="margin-bottom:12px;text-align:center;"><img src="${escapeHtml(sanitizeUrl(extra.logo_empresa, { allowDataImage: true }))}" alt="Logomarca" style="max-height:64px;margin:0 auto;border-radius:10px;" /></div>` : ''}
        <div class="info-list">
          ${extraRows.map((r) => `
            <div class="info-row">
              <span class="info-row-icon">${r.icon}</span>
              <div>
                <span class="info-row-label">${escapeHtml(r.label)}</span>
                ${r.isUrl
                  ? `<a class="info-row-val" href="${escapeHtml(sanitizeUrl(r.val))}" target="_blank" rel="noopener noreferrer" style="color:var(--primary-dark);">${escapeHtml(r.val)}</a>`
                  : r.isTel
                    ? `<a class="info-row-val" href="${escapeHtml(buildTelUrl(r.val, ddi))}" style="color:var(--whatsapp-dark);">${flagImg} +${escapeHtml(ddi)} ${escapeHtml(formatPhoneBR(r.val))}</a>`
                    : `<span class="info-row-val">${escapeHtml(r.val)}</span>`}
              </div>
            </div>
          `).join('')}
        </div>
      </section>
    `
    : '';

  const lostHeading = cat.lostTitle || 'ATENÇÃO: ITEM / PET PERDIDO!';
  const editHref = `/editar.html?slug=${encodeURIComponent(tag.slug)}`;

  const view = $('#nfc-view');
  view.innerHTML = `
    ${tag.modo_perdido ? `
      <div class="lost-banner" role="alert">
        <div class="lost-banner-icon">🚨</div>
        <div>
          <h2>${escapeHtml(lostHeading)}</h2>
          <p>${escapeHtml(tag.mensagem_perdido || 'Se você encontrou esta tag, por favor entre em contato imediatamente pelo WhatsApp ou botão de emergência abaixo!')}</p>
        </div>
      </div>
    ` : ''}

    <main class="nfc-card">
      <div class="nfc-hero" style="background:${cat.gradient};padding:22px 22px 66px;"></div>

      <div class="nfc-avatar-wrap">
        <div class="nfc-left-actions">
          <a href="${editHref}" class="nfc-edit-pill" title="Editar esta tag (requer senha da tag)">✏️ Editar</a>
          <a href="https://toaki.net.br" target="_blank" rel="noopener noreferrer" class="nfc-site-pill" title="Acessar site TôAki">🌐 toaki.net.br</a>
        </div>
        <div class="nfc-avatar">
          ${safePhoto ? `<img src="${escapeHtml(safePhoto)}" alt="${escapeHtml(tag.nome_popular)}" />` : escapeHtml(initials)}
        </div>
        <div class="nfc-country-flag-badge" title="País: ${escapeHtml(countryCode)}">
          <img src="https://flagcdn.com/80x60/${escapeHtml(countryCode.toLowerCase())}.png" alt="${escapeHtml(countryCode)}" />
        </div>
      </div>

      <div class="nfc-content">
        <header class="nfc-identity">
          ${show('nome_popular') ? `<h1 class="nfc-popular">${escapeHtml(tag.nome_popular || tag.nome)}</h1>` : ''}
          ${show('nome') ? `<p class="nfc-fullname">${escapeHtml(tag.nome)}</p>` : ''}

          <div class="nfc-meta-chips">
            ${locText ? `<span class="meta-chip">📍 ${escapeHtml(locText)}</span>` : ''}
            ${show('profissao') && tag.profissao ? `<span class="meta-chip">💼 ${escapeHtml(tag.profissao)}</span>` : ''}
            ${show('tipagem_sanguinea') && tag.tipagem_sanguinea ? `<span class="meta-chip blood">🩸 Tipo ${escapeHtml(tag.tipagem_sanguinea)}</span>` : ''}
          </div>
        </header>

        <!-- Ações Rápidas -->
        <section class="nfc-actions">
          ${tag.categoria === 'cartao_virtual' ? `
            <button type="button" class="btn btn-vcard btn-lg btn-block" id="btn-download-vcf">
              📇 Salvar Contato na Agenda (.vcf)
            </button>
          ` : ''}

          ${mainWaUrl ? `
            <a class="btn btn-whatsapp btn-lg btn-block" href="${escapeHtml(mainWaUrl)}" target="_blank" rel="noopener noreferrer">
              💬 Chamar no WhatsApp
            </a>
          ` : ''}

          ${firstEmgPhone ? `
            <button type="button" class="btn btn-gps btn-lg btn-block" id="btn-send-gps">
              📍 Enviar minha localização
            </button>
          ` : ''}

          <div class="nfc-actions-row">
            ${firstEmgTelUrl ? `
              <a class="btn btn-danger" href="${escapeHtml(firstEmgTelUrl)}">
                🚨 Ligar Emergência
              </a>
            ` : ''}
            ${mainPhone ? `
              <a class="btn btn-secondary" href="${escapeHtml(buildTelUrl(mainPhone, ddi))}">
                📞 Ligar Dono
              </a>
            ` : ''}
          </div>
        </section>

        <!-- Dados Específicos da Aplicação (Cartão Virtual, Pet, PCD, Idoso, Mochila, Mala) -->
        ${extraSectionHtml}

        <!-- Cuidados Especiais -->
        ${tag.cuidados_especiais ? `
          <section class="nfc-section care">
            <h2 class="nfc-section-title">⚠️ Cuidados Especiais & Observações</h2>
            <p class="care-text">${escapeHtml(tag.cuidados_especiais)}</p>
          </section>
        ` : ''}

        <!-- Contatos de Emergência (até 3) -->
        ${emgs.length ? `
          <section class="nfc-section emergency">
            <h2 class="nfc-section-title">🆘 Contatos de Emergência</h2>
            <div>${emgListHtml}</div>
          </section>
        ` : ''}

        <!-- Telefones, E-mail e Endereço -->
        ${(phones.length || showEmail || showAddr) ? `
          <section class="nfc-section">
            <h2 class="nfc-section-title">📋 Informações de Contato</h2>
            <div class="info-list">
              ${phonesListHtml}
              ${showEmail ? `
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
              ${showAddr ? `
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

  $('#btn-download-vcf')?.addEventListener('click', () => {
    downloadVCard(tag);
    showToast('📇 Arquivo de contato (.vcf) baixado!');
  });

  const gpsBtn = $('#btn-send-gps');
  if (gpsBtn) {
    gpsBtn.addEventListener('click', () => {
      const targetPhone = firstEmgPhone || mainPhone;
      const nome = tag.nome_popular || tag.nome;

      if (!navigator.geolocation) {
        window.open(buildWhatsAppUrl(targetPhone, `Olá! Encontrei a tag NFC de ${nome}.`, ddi), '_blank', 'noopener,noreferrer');
        return;
      }

      gpsBtn.disabled = true;
      gpsBtn.textContent = '📡 Obtendo sua localização...';

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude } = pos.coords;
          const mapLink = `https://maps.google.com/?q=${latitude},${longitude}`;
          const msg = `Olá! Encontrei a tag NFC de "${nome}". Minha localização atual é: ${mapLink}`;
          window.open(buildWhatsAppUrl(targetPhone, msg, ddi), '_blank', 'noopener,noreferrer');
          gpsBtn.disabled = false;
          gpsBtn.textContent = '📍 Enviar minha localização';
        },
        () => {
          showToast('Localização não autorizada — abrindo WhatsApp direto.');
          const msg = `Olá! Encontrei a tag NFC de "${nome}". Como posso devolver?`;
          window.open(buildWhatsAppUrl(targetPhone, msg, ddi), '_blank', 'noopener,noreferrer');
          gpsBtn.disabled = false;
          gpsBtn.textContent = '📍 Enviar minha localização';
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    });
  }
}

init();
