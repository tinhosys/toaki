import { CONFIG } from './config.js?v=1.010';
import { auth, db } from './db.js?v=1.010';
import {
  CATEGORIES,
  SOCIAL_PLATFORMS,
  attachPhoneMask,
  compressImageFile,
  escapeHtml,
  formatPhoneBR,
  maskPhoneInputValue,
  normalizeSlug,
} from './security.js?v=1.010';
import { downloadStaticTagHtml } from './static-export.js?v=1.010';

const $ = (sel) => document.querySelector(sel);

let currentTag = null;
let pendingPhoto = { dataUrl: null, blob: null, removed: false };

function showToast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 3200);
}

async function init() {
  const session = await auth.getSession();
  if (!session) {
    window.location.href = 'index.html';
    return;
  }

  $('#e-base-prefix').textContent = CONFIG.BASE_URL.replace(/^https?:\/\//, '') + '/';
  document.querySelectorAll('[data-app-version]').forEach((el) => {
    el.textContent = `Versão ${CONFIG.APP_VERSION}`;
  });
  attachPhoneMask($('#e-telefone'));
  attachPhoneMask($('#e-emg-tel'));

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

    currentTag = tag;
    $('#header-slug').textContent = '/' + tag.slug;

    // Se a tag tem senha cadastrada, exige a senha antes de abrir os campos
    if (tag.tag_password_hash) {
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

function populateForm(tag) {
  $('#header-slug').textContent = '/' + tag.slug;
  const host = window.location.hostname;
  $('#btn-view-public').href =
    host === 'toaki.net.br' || host === 'www.toaki.net.br'
      ? `/${encodeURIComponent(tag.slug)}`
      : `tag.html?slug=${encodeURIComponent(tag.slug)}`;

  $('#e-slug').value = tag.slug;
  $('#e-nfc-id').value = tag.nfc_chip_id || '';
  if (tag.nfc_chip_id) {
    $('#btn-e-reset-chip').classList.remove('hidden');
  }
  $('#e-categoria').value = tag.categoria || 'chaveiro';
  $('#e-nome').value = tag.nome || '';
  $('#e-nome-popular').value = tag.nome_popular || '';
  $('#e-telefone').value = maskPhoneInputValue(tag.telefone || '');
  $('#e-email').value = tag.email || '';
  $('#e-cidade').value = tag.cidade || '';
  $('#e-uf').value = tag.uf || '';
  $('#e-nascimento').value = tag.data_nascimento ? String(tag.data_nascimento).slice(0, 10) : '';
  $('#e-profissao').value = tag.profissao || '';
  $('#e-sangue').value = tag.tipagem_sanguinea || '';
  $('#e-endereco').value = tag.endereco_completo || '';
  $('#e-emg-nome').value = tag.contato_emergencia_nome || '';
  $('#e-emg-tel').value = maskPhoneInputValue(tag.contato_emergencia_telefone || '');
  $('#e-cuidados').value = tag.cuidados_especiais || '';

  $('#e-ativo').checked = tag.ativo !== false;
  $('#e-modo-perdido').checked = Boolean(tag.modo_perdido);
  $('#e-mensagem-perdido').value = tag.mensagem_perdido || '';
  $('#e-mostrar-endereco').checked = tag.mostrar_endereco !== false;
  $('#e-mostrar-email').checked = tag.mostrar_email !== false;

  renderPhotoPreview(tag.foto_url);

  $('#e-social-list').innerHTML = '';
  const redes = Array.isArray(tag.redes_sociais) ? tag.redes_sociais : [];
  if (redes.length) {
    redes.forEach((r) => addSocialRow(r.plataforma, r.label, r.url));
  } else {
    addSocialRow('instagram', '', '');
  }

  updateLivePreview();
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

  const redes = Array.from($('#e-social-list').querySelectorAll('.social-builder-row'))
    .map((row) => ({
      plataforma: row.querySelector('.sb-plat').value,
      label: row.querySelector('.sb-label').value.trim(),
      url: row.querySelector('.sb-url').value.trim(),
    }))
    .filter((r) => r.url);

  return {
    slug: currentTag.slug,
    nfc_chip_id: currentTag.nfc_chip_id || null,
    tag_password_hash: currentTag.tag_password_hash || '',
    categoria: $('#e-categoria').value,
    foto_url: fotoUrl,
    nome: $('#e-nome').value,
    nome_popular: $('#e-nome-popular').value,
    telefone: $('#e-telefone').value,
    email: $('#e-email').value,
    cidade: $('#e-cidade').value,
    uf: $('#e-uf').value,
    data_nascimento: $('#e-nascimento').value || null,
    profissao: $('#e-profissao').value,
    tipagem_sanguinea: $('#e-sangue').value,
    contato_emergencia_nome: $('#e-emg-nome').value,
    contato_emergencia_telefone: $('#e-emg-tel').value,
    cuidados_especiais: $('#e-cuidados').value,
    endereco_completo: $('#e-endereco').value,
    redes_sociais: redes,
    ativo: $('#e-ativo').checked,
    modo_perdido: $('#e-modo-perdido').checked,
    mensagem_perdido: $('#e-mensagem-perdido').value,
    mostrar_endereco: $('#e-mostrar-endereco').checked,
    mostrar_email: $('#e-mostrar-email').checked,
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
      <div class="nfc-hero" style="background:${cat.gradient};padding:20px 16px 56px;">
        <span class="nfc-cat-pill">${escapeHtml(cat.badge)}</span>
      </div>
      <div class="nfc-avatar-wrap" style="margin-top:-50px;">
        <div class="nfc-avatar" style="width:92px;height:92px;border-radius:26px;font-size:2rem;">
          ${s.foto_url ? `<img src="${escapeHtml(s.foto_url)}" alt="Avatar" />` : escapeHtml(initials)}
        </div>
      </div>
      <div class="nfc-content" style="padding:12px 16px 18px;">
        <div class="nfc-identity" style="margin-bottom:14px;">
          <h3 class="nfc-popular" style="font-size:1.3rem;">${escapeHtml(s.nome_popular || 'Nome Popular')}</h3>
          <p class="nfc-fullname">${escapeHtml(s.nome || 'Nome Completo')}</p>
          <div class="nfc-meta-chips">
            ${s.cidade ? `<span class="meta-chip">📍 ${escapeHtml(s.cidade)}${s.uf ? '/' + escapeHtml(s.uf) : ''}</span>` : ''}
            ${s.tipagem_sanguinea ? `<span class="meta-chip blood">🩸 ${escapeHtml(s.tipagem_sanguinea)}</span>` : ''}
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${s.telefone ? `<div class="btn btn-whatsapp btn-sm">💬 WhatsApp ${escapeHtml(formatPhoneBR(s.telefone))}</div>` : ''}
          ${s.contato_emergencia_telefone ? `<div class="btn btn-danger btn-sm">🚨 Emergência</div>` : ''}
        </div>
        ${s.cuidados_especiais ? `
          <div class="nfc-section care" style="margin-top:12px;margin-bottom:0;padding:12px;">
            <div class="nfc-section-title">⚠️ Cuidados Especiais</div>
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
    window.location.href = 'index.html';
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
    window.location.href = 'index.html';
  } catch (err) {
    showToast('Erro ao excluir: ' + err.message);
  }
});

init();
