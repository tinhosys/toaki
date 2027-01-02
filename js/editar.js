import { CONFIG } from './config.js?v=3.001';
import { auth, db } from './db.js?v=3.001';
import {
  CATEGORIES,
  EMERGENCY_RELATIONS,
  FALLBACK_COUNTRIES,
  SOCIAL_PLATFORMS,
  attachCpfCnpjMask,
  attachPhoneMask,
  compressImageFile,
  escapeHtml,
  fetchCountriesWithDdi,
  formatPhoneByCountry,
  getCountryPhoneMask,
  getFlagImageUrl,
  maskCpfCnpj,
  maskPhoneInputValue,
  normalizeSlug,
  syncPhoneInputsCountry,
} from './security.js?v=3.001';
import { downloadStaticTagHtml } from './static-export.js?v=3.001';

const $ = (sel) => document.querySelector(sel);

let currentTag = null;
let currentSession = null;
let isConsumerOnly = false;
let pendingPhoto = { dataUrl: null, blob: null, removed: false };
let pendingCompanyLogo = { dataUrl: null, blob: null };
let countriesList = FALLBACK_COUNTRIES;
let selectedCountry = FALLBACK_COUNTRIES[0];

function showToast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 3200);
}

async function init() {
  currentSession = await auth.getSession();
  const level = currentSession?.accessLevel || 'public_consumer';
  // Consumidor final (ou quem clicou em "Editar" direto da página pública da tag)
  isConsumerOnly = level === 'consumidor' || level === 'public_consumer';

  $('#e-base-prefix').textContent = CONFIG.BASE_URL.replace(/^https?:\/\//, '') + '/';
  document.querySelectorAll('[data-app-version]').forEach((el) => {
    el.textContent = `Versão ${CONFIG.APP_VERSION}`;
  });
  attachCpfCnpjMask($('#e-cons-cpf'));
  attachPhoneMask($('#e-cons-tel'));
  $('#e-categoria').addEventListener('change', (e) => {
    renderEditExtraFields(e.target.value, currentTag?.dados_especificos || {});
    updateLivePreview();
  });
  $('#btn-e-add-phone').addEventListener('click', () => { addEditPhoneRow(); updateLivePreview(); });
  $('#btn-e-add-emg').addEventListener('click', () => { addEditEmgRow(); updateLivePreview(); });
  $('#e-pais').addEventListener('change', () => {
    const code = $('#e-pais').value;
    selectedCountry = countriesList.find((c) => c.code === code) || FALLBACK_COUNTRIES[0];
    $('#e-pais-flag').src = getFlagImageUrl(selectedCountry.code);
    updateEditDdiBadges();
    updateLivePreview();
  });

  const params = new URLSearchParams(window.location.search);
  const slug = normalizeSlug(params.get('slug'));

  if (!slug) {
    $('#edit-loading').classList.add('hidden');
    $('#edit-not-found').classList.remove('hidden');
    return;
  }

  try {
    const tag = await db.getTagAdmin(slug);
    $('#edit-loading').classList.add('hidden');

    if (!tag) {
      $('#edit-not-found').classList.remove('hidden');
      return;
    }

    // Se veio sem sessão (direto do botão Editar da página pública) e a tag não tem senha, volta ao login
    if (level === 'public_consumer' && !tag.tag_password_hash) {
      window.location.href = 'painel.html';
      return;
    }

    currentTag = tag;
    $('#header-slug').textContent = '/' + tag.slug;

    // Aplica restrições do Consumidor Final: NÃO pode resetar nem excluir a tag!
    if (isConsumerOnly) {
      $('#btn-e-reset-chip')?.classList.add('hidden');
      $('#btn-e-delete')?.classList.add('hidden');
      $('#btn-e-write-nfc')?.classList.add('hidden');
      $('#e-consumer-section')?.classList.add('hidden');
    }

    // Se a tag tem senha cadastrada e usuário é consumidor/externo (ou admin), exige a senha da tag
    if (tag.tag_password_hash && level !== 'admin') {
      $('#lock-tag-slug').textContent = '/' + tag.slug;
      $('#edit-lock-screen').classList.remove('hidden');
      $('#unlock-tag-pass').focus();
    } else {
      populateForm(tag);
      $('#edit-workspace').classList.remove('hidden');
    }
  } catch (err) {
    $('#edit-loading').textContent = 'Erro ao carregar tag: ' + err.message;
  }
}

function renderEditExtraFields(catKey, existingData = {}) {
  const box = $('#e-dynamic-extra');
  if (!box) return;
  const cat = CATEGORIES[catKey];
  const fields = cat?.extraFields || [];
  if (!fields.length) {
    box.innerHTML = '';
    box.classList.add('hidden');
    return;
  }
  box.innerHTML = `<div class="col-12" style="font-size:0.8rem;font-weight:800;color:var(--primary);text-transform:uppercase;">✨ Campos específicos: ${escapeHtml(cat.label)}</div>` +
    fields.map((f) => {
      const val = existingData[f.key] || '';
      if (f.type === 'image') {
        return `
          <div class="field col-6">
            <label>${escapeHtml(f.label)}</label>
            <div style="display:flex;align-items:center;gap:10px;">
              <input type="file" id="e-extra-logo-file" accept="image/*" class="hidden" />
              <button type="button" class="btn btn-secondary btn-sm" id="btn-e-extra-logo">🖼️ Alterar Logomarca</button>
              <span id="e-extra-logo-name" class="field-hint">${val ? '✅ Logomarca salva' : 'Nenhuma enviada'}</span>
            </div>
          </div>
        `;
      }
      return `
        <div class="field col-6">
          <label for="e-extra-${escapeHtml(f.key)}">${escapeHtml(f.label)}</label>
          <input type="${f.type || 'text'}" id="e-extra-${escapeHtml(f.key)}" data-extra-key="${escapeHtml(f.key)}" placeholder="${escapeHtml(f.placeholder || '')}" value="${escapeHtml(val)}" />
        </div>
      `;
    }).join('');
  box.classList.remove('hidden');
  box.querySelectorAll('input[type="tel"]').forEach((inp) => attachPhoneMask(inp));
  const logoBtn = $('#btn-e-extra-logo');
  const logoInp = $('#e-extra-logo-file');
  if (logoBtn && logoInp) {
    logoBtn.addEventListener('click', () => logoInp.click());
    logoInp.addEventListener('change', async (ev) => {
      const file = ev.target.files?.[0];
      if (!file) return;
      try {
        pendingCompanyLogo = await compressImageFile(file, 360, 0.85);
        $('#e-extra-logo-name').textContent = '✅ Nova logomarca pronta';
      } catch (err) {
        showToast(err.message);
      }
    });
  }
}

function updateEditDdiBadges() {
  document.querySelectorAll('.e-ddi-flag').forEach((img) => {
    img.src = getFlagImageUrl(selectedCountry.code);
  });
  document.querySelectorAll('.e-ddi-code').forEach((span) => {
    span.textContent = `+${selectedCountry.ddi}`;
  });
  const phoneInputs = document.querySelectorAll('.e-phone-input, .e-emg-tel, #e-dynamic-extra input[type="tel"]');
  syncPhoneInputsCountry(phoneInputs, selectedCountry.code);
}

function addEditPhoneRow(value = '') {
  const list = $('#e-phones-list');
  if (list.children.length >= 3) {
    showToast('Máximo de 3 telefones por tag.');
    return;
  }
  const idx = list.children.length;
  const { placeholder, maxLength } = getCountryPhoneMask(selectedCountry.code);
  const row = document.createElement('div');
  row.className = 'phone-row';
  row.innerHTML = `
    <span class="phone-ddi-box">
      <img class="country-flag-img e-ddi-flag" src="${getFlagImageUrl(selectedCountry.code)}" alt="" />
      <span class="e-ddi-code">+${escapeHtml(selectedCountry.ddi)}</span>
    </span>
    <input type="tel" class="e-phone-input" ${idx === 0 ? 'required' : ''} placeholder="${escapeHtml(placeholder)}" maxlength="${maxLength}" inputmode="numeric" value="${escapeHtml(maskPhoneInputValue(value, selectedCountry.code))}" style="flex:1;" />
    ${idx > 0 ? '<button type="button" class="btn btn-danger-soft btn-sm e-rm-phone">✕</button>' : ''}
  `;
  attachPhoneMask(row.querySelector('.e-phone-input'), () => selectedCountry.code);
  row.querySelector('.e-rm-phone')?.addEventListener('click', () => { row.remove(); updateLivePreview(); });
  list.appendChild(row);
}

function addEditEmgRow(item = { nome: '', relacao: 'Pai', telefone: '' }) {
  const list = $('#e-emg-list');
  if (list.children.length >= 3) {
    showToast('Máximo de 3 contatos de emergência por tag.');
    return;
  }
  const idx = list.children.length;
  const isCustom = item.relacao && !EMERGENCY_RELATIONS.includes(item.relacao);
  const relOptions = EMERGENCY_RELATIONS.map(
    (r) => `<option value="${escapeHtml(r)}" ${(isCustom ? r === 'Outro' : r === item.relacao) ? 'selected' : ''}>${escapeHtml(r)}</option>`
  ).join('');

  const row = document.createElement('div');
  row.className = 'emergency-row';
  row.innerHTML = `
    <input type="text" class="e-emg-nome" placeholder="Nome da pessoa" value="${escapeHtml(item.nome || '')}" />
    <div style="display:flex;flex-direction:column;gap:4px;">
      <select class="e-emg-rel">${relOptions}</select>
      <input type="text" class="e-emg-rel-custom ${isCustom ? '' : 'hidden'}" placeholder="Qual relação?" value="${escapeHtml(isCustom ? item.relacao : '')}" />
    </div>
    <div class="phone-row" style="gap:6px;">
      <span class="phone-ddi-box" style="padding:0 8px;font-size:0.8rem;">
        <img class="country-flag-img e-ddi-flag" src="${getFlagImageUrl(selectedCountry.code)}" alt="" />
        <span class="e-ddi-code">+${escapeHtml(selectedCountry.ddi)}</span>
      </span>
      <input type="tel" class="e-emg-tel" placeholder="${escapeHtml(getCountryPhoneMask(selectedCountry.code).placeholder)}" maxlength="${getCountryPhoneMask(selectedCountry.code).maxLength}" inputmode="numeric" value="${escapeHtml(maskPhoneInputValue(item.telefone || '', selectedCountry.code))}" style="flex:1;" />
    </div>
    ${idx > 0 ? '<button type="button" class="btn btn-danger-soft btn-sm e-rm-emg">✕</button>' : '<span style="width:32px;"></span>'}
  `;
  const relSel = row.querySelector('.e-emg-rel');
  const relCustom = row.querySelector('.e-emg-rel-custom');
  relSel.addEventListener('change', () => {
    relCustom.classList.toggle('hidden', relSel.value !== 'Outro');
    updateLivePreview();
  });
  attachPhoneMask(row.querySelector('.e-emg-tel'), () => selectedCountry.code);
  row.querySelector('.e-rm-emg')?.addEventListener('click', () => { row.remove(); updateLivePreview(); });
  list.appendChild(row);
}

async function populateForm(tag) {
  $('#header-slug').textContent = '/' + tag.slug;
  const host = window.location.hostname;
  $('#btn-view-public').href =
    host === 'toaki.net.br' || host === 'www.toaki.net.br'
      ? `/${encodeURIComponent(tag.slug)}`
      : `tag.html?slug=${encodeURIComponent(tag.slug)}`;

  $('#e-slug').value = tag.slug;
  $('#e-nfc-id').value = tag.nfc_chip_id || '';
  if (tag.nfc_chip_id && !isConsumerOnly) {
    $('#btn-e-reset-chip').classList.remove('hidden');
  }
  $('#e-categoria').value = tag.categoria || 'chaveiro';
  renderEditExtraFields(tag.categoria || 'chaveiro', tag.dados_especificos || {});
  $('#e-cons-nome').value = tag.consumidor_nome || '';
  $('#e-cons-cpf').value = maskCpfCnpj(tag.consumidor_cpf || '');
  $('#e-cons-tel').value = maskPhoneInputValue(tag.consumidor_telefone || '');
  $('#e-cons-email').value = tag.consumidor_email || '';
  $('#e-nome').value = tag.nome || '';
  $('#e-nome-popular').value = tag.nome_popular || '';
  $('#e-email').value = tag.email || '';
  $('#e-cidade').value = tag.cidade || '';
  $('#e-uf').value = tag.uf || '';
  $('#e-profissao').value = tag.profissao || '';
  $('#e-sangue').value = tag.tipagem_sanguinea || '';
  $('#e-endereco').value = tag.endereco_completo || '';
  $('#e-cuidados').value = tag.cuidados_especiais || '';

  // País e DDI
  const code = (tag.pais || 'BR').toUpperCase();
  const fillCountries = (list) => {
    $('#e-pais').innerHTML = list
      .map((c) => `<option value="${escapeHtml(c.code)}">${escapeHtml(c.flag)} ${escapeHtml(c.name)} (+${escapeHtml(c.ddi)})</option>`)
      .join('');
    $('#e-pais').value = code;
    selectedCountry = list.find((c) => c.code === code) || list[0];
    $('#e-pais-flag').src = getFlagImageUrl(selectedCountry.code);
    updateEditDdiBadges();
  };
  fillCountries(FALLBACK_COUNTRIES);

  // Telefones (até 3)
  $('#e-phones-list').innerHTML = '';
  const phones = Array.isArray(tag.telefones) && tag.telefones.length
    ? tag.telefones
    : tag.telefone ? [tag.telefone] : [''];
  phones.slice(0, 3).forEach((p) => addEditPhoneRow(p));

  // Contatos de emergência (até 3)
  $('#e-emg-list').innerHTML = '';
  const emgs = Array.isArray(tag.contatos_emergencia) && tag.contatos_emergencia.length
    ? tag.contatos_emergencia
    : (tag.contato_emergencia_nome || tag.contato_emergencia_telefone)
      ? [{ nome: tag.contato_emergencia_nome || '', relacao: 'Outro', telefone: tag.contato_emergencia_telefone || '' }]
      : [{ nome: '', relacao: 'Pai', telefone: '' }];
  emgs.slice(0, 3).forEach((c) => addEditEmgRow(c));

  // Visibilidade por campo
  const vis = tag.mostrar_campos || {};
  $('#e-vis-nome').checked = vis.nome !== false;
  $('#e-vis-nome-popular').checked = vis.nome_popular !== false;
  $('#e-vis-categoria').checked = vis.categoria !== false;
  $('#e-vis-email').checked = vis.email !== false && tag.mostrar_email !== false;
  $('#e-vis-profissao').checked = vis.profissao !== false;
  $('#e-vis-cidade').checked = vis.cidade !== false;
  $('#e-vis-uf').checked = vis.uf !== false;
  $('#e-vis-sangue').checked = vis.tipagem_sanguinea !== false;
  $('#e-vis-endereco').checked = vis.endereco !== false && tag.mostrar_endereco !== false;

  $('#e-ativo').checked = tag.ativo !== false;
  $('#e-modo-perdido').checked = Boolean(tag.modo_perdido);
  $('#e-mensagem-perdido').value = tag.mensagem_perdido || '';

  renderPhotoPreview(tag.foto_url);

  $('#e-social-list').innerHTML = '';
  const redes = Array.isArray(tag.redes_sociais) ? tag.redes_sociais : [];
  if (redes.length) {
    redes.forEach((r) => addSocialRow(r.plataforma, r.label, r.url));
  } else {
    addSocialRow('instagram', '', '');
  }

  updateLivePreview();
  countriesList = await fetchCountriesWithDdi();
  fillCountries(countriesList);
}

function renderPhotoPreview(url) {
  const box = $('#e-photo-preview');
  if (url) {
    box.innerHTML = `<img src="${escapeHtml(url)}" alt="Foto" />`;
  } else {
    box.textContent = ($('#e-nome-popular').value || '📷').slice(0, 2).toUpperCase();
  }
}

function addSocialRow(plataforma = 'instagram', label = '', url = '') {
  const row = document.createElement('div');
  row.className = 'social-builder-row';
  const options = SOCIAL_PLATFORMS.map(
    (p) => `<option value="${p.id}" ${p.id === plataforma ? 'selected' : ''}>${p.icon} ${p.label}</option>`
  ).join('');

  row.innerHTML = `
    <select class="sb-plat" style="padding:10px;border-radius:10px;border:1.5px solid var(--border);">${options}</select>
    <input type="text" class="sb-label" placeholder="Rótulo (ex: @usuario)" value="${escapeHtml(label)}" style="padding:10px;border-radius:10px;border:1.5px solid var(--border);" />
    <input type="url" class="sb-url" placeholder="https://..." value="${escapeHtml(url)}" style="padding:10px;border-radius:10px;border:1.5px solid var(--border);" />
    <button type="button" class="btn btn-danger-soft btn-sm sb-remove">✕</button>
  `;
  row.querySelector('.sb-remove').addEventListener('click', () => {
    row.remove();
    updateLivePreview();
  });
  row.addEventListener('input', updateLivePreview);
  $('#e-social-list').appendChild(row);
}

$('#btn-e-add-social').addEventListener('click', () => addSocialRow());

function collectFormState() {
  const fotoUrl = pendingPhoto.removed
    ? ''
    : pendingPhoto.dataUrl || currentTag.foto_url || '';

  const telefones = Array.from($('#e-phones-list').querySelectorAll('.e-phone-input'))
    .map((inp) => inp.value.trim())
    .filter(Boolean)
    .slice(0, 3);

  const contatosEmergencia = Array.from($('#e-emg-list').querySelectorAll('.emergency-row'))
    .map((row) => {
      const selVal = row.querySelector('.e-emg-rel').value;
      const relacao = selVal === 'Outro' ? row.querySelector('.e-emg-rel-custom').value.trim() || 'Outro' : selVal;
      return {
        nome: row.querySelector('.e-emg-nome').value.trim(),
        relacao,
        telefone: row.querySelector('.e-emg-tel').value.trim(),
      };
    })
    .filter((c) => c.nome || c.telefone)
    .slice(0, 3);

  const redes = Array.from($('#e-social-list').querySelectorAll('.social-builder-row'))
    .map((row) => ({
      plataforma: row.querySelector('.sb-plat').value,
      label: row.querySelector('.sb-label').value.trim(),
      url: row.querySelector('.sb-url').value.trim(),
    }))
    .filter((r) => r.url);

  const mostrarCampos = {
    nome: $('#e-vis-nome').checked,
    nome_popular: $('#e-vis-nome-popular').checked,
    categoria: $('#e-vis-categoria').checked,
    email: $('#e-vis-email').checked,
    profissao: $('#e-vis-profissao').checked,
    cidade: $('#e-vis-cidade').checked,
    uf: $('#e-vis-uf').checked,
    tipagem_sanguinea: $('#e-vis-sangue').checked,
    endereco: $('#e-vis-endereco').checked,
  };

  const dadosEspecificos = { ...(currentTag.dados_especificos || {}) };
  document.querySelectorAll('#e-dynamic-extra [data-extra-key]').forEach((inp) => {
    dadosEspecificos[inp.dataset.extraKey] = inp.value.trim();
  });

  return {
    slug: currentTag.slug,
    nfc_chip_id: currentTag.nfc_chip_id || null,
    tag_password_hash: currentTag.tag_password_hash || '',
    cliente_id: currentTag.cliente_id || null,
    consumidor_nome: isConsumerOnly ? (currentTag.consumidor_nome || '') : ($('#e-cons-nome')?.value || ''),
    consumidor_cpf: isConsumerOnly ? (currentTag.consumidor_cpf || '') : ($('#e-cons-cpf')?.value || ''),
    consumidor_telefone: isConsumerOnly ? (currentTag.consumidor_telefone || '') : ($('#e-cons-tel')?.value || ''),
    consumidor_email: isConsumerOnly ? (currentTag.consumidor_email || '') : ($('#e-cons-email')?.value || ''),
    categoria: $('#e-categoria').value,
    foto_url: fotoUrl,
    nome: $('#e-nome').value,
    nome_popular: $('#e-nome-popular').value,
    pais: selectedCountry.code,
    ddi: selectedCountry.ddi,
    telefone: telefones[0] || '',
    telefones,
    email: $('#e-email').value,
    cidade: $('#e-cidade').value,
    uf: $('#e-uf').value,
    profissao: $('#e-profissao').value,
    tipagem_sanguinea: $('#e-sangue').value,
    contato_emergencia_nome: contatosEmergencia[0]?.nome || '',
    contato_emergencia_telefone: contatosEmergencia[0]?.telefone || '',
    contatos_emergencia: contatosEmergencia,
    cuidados_especiais: $('#e-cuidados').value,
    endereco_completo: $('#e-endereco').value,
    redes_sociais: redes,
    dados_especificos: dadosEspecificos,
    mostrar_campos: mostrarCampos,
    ativo: $('#e-ativo').checked,
    modo_perdido: $('#e-modo-perdido').checked,
    mensagem_perdido: $('#e-mensagem-perdido').value,
    mostrar_endereco: mostrarCampos.endereco,
    mostrar_email: mostrarCampos.email,
  };
}

function updateLivePreview() {
  if (!currentTag) return;
  const s = collectFormState();
  const cat = CATEGORIES[s.categoria] || CATEGORIES.chaveiro;
  const initials = (s.nome_popular || s.nome || 'ML').trim().slice(0, 2).toUpperCase();

  $('#live-preview-root').innerHTML = `
    ${s.modo_perdido ? `
      <div class="lost-banner" style="padding:10px 12px;margin-bottom:10px;">
        <div class="lost-banner-icon">🚨</div>
        <div>
          <h2>MODO PERDIDO ATIVO</h2>
          <p>${escapeHtml(s.mensagem_perdido || 'Se encontrou esta tag, entre em contato!')}</p>
        </div>
      </div>
    ` : ''}
    <div class="nfc-card">
      <div class="nfc-hero" style="padding:18px 16px 52px;"></div>
      <div class="nfc-avatar-wrap" style="margin-top:-50px;">
        <div class="nfc-avatar" style="width:92px;height:92px;border-radius:26px;font-size:2rem;">
          ${s.foto_url ? `<img src="${escapeHtml(s.foto_url)}" alt="Avatar" />` : escapeHtml(initials)}
        </div>
        <div class="nfc-country-flag-badge" style="right:16px;width:42px;height:30px;">
          <img src="https://flagcdn.com/80x60/${escapeHtml((s.pais || 'BR').toLowerCase())}.png" alt="${escapeHtml(s.pais || 'BR')}" />
        </div>
      </div>
      <div class="nfc-content" style="padding:12px 16px 18px;">
        <div class="nfc-identity" style="margin-bottom:14px;">
          <h3 class="nfc-popular" style="font-size:1.3rem;">${escapeHtml(s.nome_popular || 'Nome Popular')}</h3>
          <p class="nfc-fullname">${escapeHtml(s.nome || 'Nome Completo')}</p>
          <div class="nfc-meta-chips">
            ${s.cidade ? `<span class="meta-chip">${escapeHtml(s.cidade)}${s.uf ? ' — ' + escapeHtml(s.uf) : ''}</span>` : ''}
            ${s.tipagem_sanguinea ? `<span class="meta-chip blood">Tipo ${escapeHtml(s.tipagem_sanguinea)}</span>` : ''}
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${s.telefone ? `<div class="btn btn-primary btn-sm">WhatsApp · +${escapeHtml(s.ddi || '55')} ${escapeHtml(formatPhoneByCountry(s.telefone, s.pais || 'BR', s.ddi || '55'))}</div>` : ''}
          ${s.contato_emergencia_telefone ? `<div class="btn btn-nfc-emg btn-sm">Ligar Emergência</div>` : ''}
        </div>
        ${s.cuidados_especiais ? `
          <div class="nfc-section care" style="margin-top:12px;margin-bottom:0;padding:12px;">
            <div class="nfc-section-title">Cuidados Especiais</div>
            <p class="care-text" style="font-size:0.82rem;">${escapeHtml(s.cuidados_especiais)}</p>
          </div>
        ` : ''}
      </div>
    </div>
  `;
}

$('#edit-tag-form').addEventListener('input', updateLivePreview);
$('#edit-tag-form').addEventListener('change', updateLivePreview);

// Foto (Câmera + Galeria)
async function handleEditPhotoFile(file) {
  if (!file) return;
  try {
    const compressed = await compressImageFile(file);
    pendingPhoto = { dataUrl: compressed.dataUrl, blob: compressed.blob, removed: false };
    renderPhotoPreview(compressed.dataUrl);
    updateLivePreview();
  } catch (err) {
    showToast(err.message);
  }
}
$('#btn-e-camera').addEventListener('click', () => $('#e-foto-camera').click());
$('#e-foto-camera').addEventListener('change', (e) => handleEditPhotoFile(e.target.files?.[0]));
$('#btn-e-photo').addEventListener('click', () => $('#e-foto-file').click());
$('#e-foto-file').addEventListener('change', (e) => handleEditPhotoFile(e.target.files?.[0]));

// Gravar o link (ex: https://toaki.net.br/dudu2) diretamente no chip NFC a partir da tela de edição
window.__onAndroidNfcWriteDone = async (ok, msg, chipId) => {
  const statusEl = $('#e-nfc-write-status');
  if (statusEl) statusEl.textContent = msg;
  showToast(msg);
  if (ok && chipId && currentTag && !currentTag.nfc_chip_id) {
    try {
      currentTag = await db.updateTag(currentTag.slug, { ...collectFormState(), nfc_chip_id: chipId });
      $('#e-nfc-id').value = chipId;
      $('#btn-e-reset-chip').classList.remove('hidden');
    } catch {
      // ignora se chip já estava vinculado
    }
  }
};

$('#btn-e-write-nfc')?.addEventListener('click', async () => {
  if (!currentTag) return;
  const fullUrl = `${CONFIG.BASE_URL.replace(/\/$/, '')}/${currentTag.slug}`;
  const statusEl = $('#e-nfc-write-status');
  const expectedChip = (currentTag.nfc_chip_id || '').trim();

  if (window.ToAkiAndroidNFC && typeof window.ToAkiAndroidNFC.writeUrlForChip === 'function') {
    statusEl.textContent = `📡 Aproxime o chip ${expectedChip || 'NFC'} atrás do celular AGORA para gravar ${fullUrl}...`;
    window.ToAkiAndroidNFC.writeUrlForChip(fullUrl, expectedChip, '', false);
    showToast(`Aproxime o chip NFC para gravar ${fullUrl}`);
    return;
  }
  if ('NDEFReader' in window) {
    try {
      statusEl.textContent = `📡 Aproxime a tag NFC para gravar ${fullUrl}...`;
      const ndef = new window.NDEFReader();
      await ndef.write({ records: [{ recordType: 'url', data: fullUrl }] });
      statusEl.textContent = `✅ Link ${fullUrl} gravado na tag NFC com sucesso!`;
      showToast('Link gravado na tag NFC!');
    } catch (err) {
      statusEl.textContent = 'Erro ao gravar: ' + (err.message || err);
    }
    return;
  }
  showToast('Abra no app TôAki NFC no celular Android para gravar no chip físico.');
});

// Reset da Tag com aviso duplo na tela de edição
$('#btn-e-reset-chip').addEventListener('click', async () => {
  if (!currentTag?.nfc_chip_id) return;
  const ok1 = confirm(`⚠️ AVISO 1/2: Deseja resetar o chip NFC "${currentTag.nfc_chip_id}" e apagar os dados desta tag?`);
  if (!ok1) return;
  const ok2 = confirm(`🚨 CONFIRMAÇÃO FINAL (2/2): Esta exclusão é irreversível. Confirma zerar a tag "/${currentTag.slug}"?`);
  if (!ok2) return;
  try {
    await db.resetTagByChipId(currentTag.nfc_chip_id);
    if (window.ToAkiAndroidNFC && typeof window.ToAkiAndroidNFC.resetTag === 'function') {
      window.ToAkiAndroidNFC.resetTag();
    }
    window.location.href = 'painel.html';
  } catch (err) {
    showToast('Erro ao resetar tag: ' + err.message);
  }
});

$('#btn-e-remove-photo').addEventListener('click', () => {
  pendingPhoto = { dataUrl: null, blob: null, removed: true };
  renderPhotoPreview('');
  updateLivePreview();
});

// Botões "olho" para mostrar/ocultar senha na edição
document.querySelectorAll('[data-toggle-pass]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const input = document.getElementById(btn.dataset.togglePass);
    if (!input) return;
    const isPass = input.type === 'password';
    input.type = isPass ? 'text' : 'password';
    btn.textContent = isPass ? '🙈' : '👁️';
  });
});

// Desbloqueio da edição com Senha da Tag
$('#unlock-tag-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = $('#unlock-error');
  errEl.classList.add('hidden');
  const ok = await db.verifyTagPassword(currentTag, $('#unlock-tag-pass').value);
  if (!ok) {
    errEl.textContent = 'Senha da tag incorreta.';
    errEl.classList.remove('hidden');
    return;
  }
  $('#edit-lock-screen').classList.add('hidden');
  populateForm(currentTag);
  $('#edit-workspace').classList.remove('hidden');
});

// Salvar
$('#edit-tag-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  const newPass = ($('#e-new-tag-pass').value || '').trim();
  const newPassConfirm = ($('#e-new-tag-pass-confirm').value || '').trim();
  if (newPass || newPassConfirm) {
    if (newPass.length < 4) {
      showToast('A nova senha da tag deve ter no mínimo 4 caracteres.');
      return;
    }
    if (newPass !== newPassConfirm) {
      showToast('A nova senha da tag e a confirmação não conferem.');
      return;
    }
  }

  const btn = $('#btn-e-save');
  btn.disabled = true;
  btn.textContent = 'Salvando...';

  try {
    const state = collectFormState();
    if (newPass) {
      state.tag_password_hash = await db.hashTagPassword(newPass);
    }
    if (pendingPhoto.dataUrl && !pendingPhoto.removed) {
      state.foto_url = await db.uploadPhoto(currentTag.slug, pendingPhoto.blob, pendingPhoto.dataUrl);
    }
    if (pendingCompanyLogo.dataUrl) {
      state.dados_especificos.logo_empresa = await db.uploadPhoto(`${currentTag.slug}-logo`, pendingCompanyLogo.blob, pendingCompanyLogo.dataUrl);
      pendingCompanyLogo = { dataUrl: null, blob: null };
    }
    currentTag = await db.updateTag(currentTag.slug, state);
    $('#e-new-tag-pass').value = '';
    $('#e-new-tag-pass-confirm').value = '';
    pendingPhoto = { dataUrl: null, blob: null, removed: false };
    showToast('Alterações salvas com sucesso!');
  } catch (err) {
    showToast(err.message || 'Erro ao salvar alterações.');
  } finally {
    btn.disabled = false;
    btn.textContent = '💾 Salvar Alterações';
  }
});

// Exportar HTML Estático
$('#btn-export-static').addEventListener('click', () => {
  if (!currentTag) return;
  const state = collectFormState();
  downloadStaticTagHtml(state);
  showToast(`Arquivo ${state.slug}.html baixado!`);
});

// Excluir
$('#btn-e-delete').addEventListener('click', async () => {
  if (!currentTag) return;
  if (!confirm(`Excluir permanentemente a tag "/${currentTag.slug}"?`)) return;
  try {
    await db.deleteTag(currentTag.slug);
    window.location.href = 'painel.html';
  } catch (err) {
    showToast('Erro ao excluir: ' + err.message);
  }
});

init();
