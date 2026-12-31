import { CONFIG } from './config.js?v=1.007';
import { auth, db } from './db.js?v=1.007';
import {
  CATEGORIES,
  SOCIAL_PLATFORMS,
  attachPhoneMask,
  compressImageFile,
  escapeHtml,
  formatPhoneBR,
  normalizeSlug,
} from './security.js?v=1.007';
import { downloadStaticTagHtml } from './static-export.js?v=1.007';

// Estado em memória
let allTags = [];
let pendingPhoto = { dataUrl: '', blob: null };
let slugManuallyEdited = false;

const $ = (sel) => document.querySelector(sel);

function showToast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 3200);
}

function getPublicProductionUrl(slug) {
  return `${CONFIG.BASE_URL.replace(/\/$/, '')}/${slug}`;
}

function getLocalPreviewUrl(slug) {
  return `tag.html?slug=${encodeURIComponent(slug)}`;
}

// ============================================================
// AUTENTICAÇÃO
// ============================================================
async function initAuth() {
  const isProd = auth.isSupabaseMode();
  const modeText = isProd ? '🟢 Supabase Conectado' : '🟡 Modo Demo Local';
  const modeClass = isProd ? 'mode-pill prod' : 'mode-pill demo';

  $('#header-mode-pill').textContent = modeText;
  $('#header-mode-pill').className = modeClass;

  $('#c-base-prefix').textContent = CONFIG.BASE_URL.replace(/^https?:\/\//, '') + '/';
  document.querySelectorAll('[data-app-version]').forEach((el) => {
    el.textContent = `Versão ${CONFIG.APP_VERSION}`;
  });
  attachPhoneMask($('#c-telefone'));
  attachPhoneMask($('#c-emg-tel'));

  // Mostra botão de biometria se suportado, ativado e com sessão persistida
  const bioSupported = await auth.isBiometricSupported();
  const bioEnabled = auth.isBiometricEnabled();
  const hasPersisted = await auth.hasPersistedSession();
  if (bioSupported && bioEnabled && hasPersisted) {
    $('#bio-login-wrap').classList.remove('hidden');
  }

  const session = await auth.getSession();
  if (session) {
    showAdmin();
  } else {
    $('#auth-screen').classList.remove('hidden');
    $('#admin-app').classList.add('hidden');
  }
}

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#btn-login');
  const errEl = $('#login-error');
  errEl.classList.add('hidden');
  btn.disabled = true;
  btn.textContent = 'Verificando...';

  try {
    await auth.signIn({
      password: $('#login-password').value,
    });
    $('#login-password').value = '';
    showAdmin();
  } catch (err) {
    errEl.textContent = err.message || 'Senha incorreta.';
    errEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = '🔐 Entrar no Painel';
  }
});

// Botões "olho" para mostrar/ocultar senha
document.querySelectorAll('[data-toggle-pass]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const input = document.getElementById(btn.dataset.togglePass);
    if (!input) return;
    const isPass = input.type === 'password';
    input.type = isPass ? 'text' : 'password';
    btn.textContent = isPass ? '🙈' : '👁️';
  });
});

// Botão provisório "Entrar" (para ajustes internos)
$('#btn-temp-enter')?.addEventListener('click', () => {
  auth.enterTempPreview();
  showAdmin();
});

$('#btn-bio-login').addEventListener('click', async () => {
  const errEl = $('#login-error');
  errEl.classList.add('hidden');
  try {
    await auth.signInWithBiometric();
    showAdmin();
  } catch (err) {
    errEl.textContent = err.message || 'Falha na biometria.';
    errEl.classList.remove('hidden');
  }
});

// Modal Senha & Biometria
async function refreshBioModalState() {
  const supported = await auth.isBiometricSupported();
  const enabled = auth.isBiometricEnabled();
  const btn = $('#btn-toggle-bio');
  const text = $('#bio-status-text');

  if (!supported) {
    btn.disabled = true;
    btn.textContent = 'Indisponível';
    text.textContent = 'Disponível em celulares/aparelhos com Digital ou Face ID (HTTPS).';
    return;
  }
  btn.disabled = false;
  if (enabled) {
    btn.textContent = 'Desativar';
    btn.className = 'btn btn-danger-soft btn-sm';
    text.textContent = '✅ Biometria ativa neste aparelho.';
  } else {
    btn.textContent = 'Ativar';
    btn.className = 'btn btn-primary btn-sm';
    text.textContent = 'Toque para cadastrar sua digital ou Face ID neste aparelho.';
  }
}

$('#btn-open-security').addEventListener('click', async () => {
  await refreshBioModalState();
  $('#security-modal').classList.remove('hidden');
});

$('#btn-close-security').addEventListener('click', () => $('#security-modal').classList.add('hidden'));
$('#security-modal').addEventListener('click', (e) => {
  if (e.target.id === 'security-modal') $('#security-modal').classList.add('hidden');
});

$('#change-password-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const cur = $('#sec-cur-pass').value;
  const next = $('#sec-new-pass').value;
  const confirmPass = $('#sec-confirm-pass').value;
  if (next !== confirmPass) {
    showToast('A confirmação da nova senha não confere.');
    return;
  }
  const btn = $('#btn-save-password');
  btn.disabled = true;
  btn.textContent = 'Salvando...';
  try {
    await auth.changePassword({ currentPassword: cur, newPassword: next });
    e.target.reset();
    showToast('Senha alterada com sucesso!');
    $('#security-modal').classList.add('hidden');
  } catch (err) {
    showToast(err.message || 'Erro ao alterar senha.');
  } finally {
    btn.disabled = false;
    btn.textContent = '💾 Alterar Senha de Acesso';
  }
});

$('#btn-toggle-bio').addEventListener('click', async () => {
  try {
    if (auth.isBiometricEnabled()) {
      auth.disableBiometric();
      showToast('Biometria desativada neste aparelho.');
    } else {
      await auth.enableBiometric();
      showToast('Biometria ativada com sucesso!');
    }
    await refreshBioModalState();
  } catch (err) {
    showToast(err.message || 'Não foi possível configurar biometria.');
  }
});

$('#btn-logout').addEventListener('click', async () => {
  await auth.signOut();
  location.reload();
});

async function showAdmin() {
  $('#auth-screen').classList.add('hidden');
  $('#admin-app').classList.remove('hidden');
  if (!$('#c-social-list').children.length) {
    addSocialRow('instagram', '', '');
  }
  await refreshTags();
}

// ============================================================
// LISTAGEM E FILTROS
// ============================================================
async function refreshTags() {
  try {
    allTags = await db.listTags();
    updateStats();
    renderTags();
  } catch (err) {
    showToast('Erro ao carregar tags: ' + err.message);
  }
}

function updateStats() {
  $('#stat-total').textContent = allTags.length;
  $('#stat-active').textContent = allTags.filter((t) => t.ativo !== false).length;
  $('#stat-lost').textContent = allTags.filter((t) => t.modo_perdido).length;
}

function renderTags() {
  const q = ($('#search-tags').value || '').trim().toLowerCase();
  const catFilter = $('#filter-category').value;

  const filtered = allTags.filter((t) => {
    if (catFilter && t.categoria !== catFilter) return false;
    if (!q) return true;
    const hay = `${t.slug} ${t.nome} ${t.nome_popular} ${t.cidade} ${t.uf}`.toLowerCase();
    return hay.includes(q);
  });

  const list = $('#tags-list');
  const empty = $('#tags-empty');
  list.innerHTML = '';

  if (!filtered.length) {
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');

  for (const tag of filtered) {
    const cat = CATEGORIES[tag.categoria] || CATEGORIES.chaveiro;
    const initials = (tag.nome_popular || tag.nome || 'ML').slice(0, 2).toUpperCase();
    const card = document.createElement('article');
    card.className = 'tag-item-card';

    card.innerHTML = `
      <div class="tag-item-head">
        <div class="tag-thumb">
          ${tag.foto_url ? `<img src="${escapeHtml(tag.foto_url)}" alt="${escapeHtml(tag.nome_popular)}" />` : escapeHtml(initials)}
        </div>
        <div style="min-width:0;flex:1;">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <strong style="font-size:1rem;">${escapeHtml(tag.nome_popular)}</strong>
            ${tag.modo_perdido ? '<span class="badge badge-lost">🚨 Perdido</span>' : ''}
            ${tag.ativo === false ? '<span class="badge badge-inactive">Inativa</span>' : '<span class="badge badge-active">Ativa</span>'}
          </div>
          <div style="font-size:0.83rem;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
            ${escapeHtml(tag.nome)}
          </div>
          <div style="margin-top:6px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <span class="tag-slug-pill">/${escapeHtml(tag.slug)}</span>
            <span style="font-size:0.76rem;color:var(--text-muted);">${escapeHtml(cat.badge)}</span>
          </div>
        </div>
      </div>

      <div style="font-size:0.83rem;color:var(--text-muted);display:flex;flex-wrap:wrap;gap:10px;">
        ${tag.telefone ? `<span>📱 ${escapeHtml(formatPhoneBR(tag.telefone))}</span>` : ''}
        ${tag.cidade ? `<span>📍 ${escapeHtml(tag.cidade)}${tag.uf ? '/' + escapeHtml(tag.uf) : ''}</span>` : ''}
        ${tag.tipagem_sanguinea ? `<span>🩸 ${escapeHtml(tag.tipagem_sanguinea)}</span>` : ''}
      </div>

      <div class="tag-item-actions">
        <a class="btn btn-primary btn-sm" href="${getLocalPreviewUrl(tag.slug)}" target="_blank">👁️ Ver Página</a>
        <a class="btn btn-secondary btn-sm" href="editar.html?slug=${encodeURIComponent(tag.slug)}">✏️ Editar</a>
        <button type="button" class="btn btn-secondary btn-sm" data-action="nfc" data-slug="${escapeHtml(tag.slug)}">📡 NFC / QR</button>
        <button type="button" class="btn btn-secondary btn-sm" data-action="export" data-slug="${escapeHtml(tag.slug)}">⬇️ HTML Estático</button>
        <button type="button" class="btn btn-danger-soft btn-sm" data-action="delete" data-slug="${escapeHtml(tag.slug)}">🗑️</button>
        <button type="button" class="btn btn-copy-link btn-sm" data-action="copy-link" data-slug="${escapeHtml(tag.slug)}">📋 Copiar link para tag</button>
      </div>
    `;

    list.appendChild(card);
  }
}

$('#search-tags').addEventListener('input', renderTags);
$('#filter-category').addEventListener('change', renderTags);

$('#tags-list').addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const { action, slug } = btn.dataset;
  const tag = allTags.find((t) => t.slug === slug);
  if (!tag) return;

  if (action === 'nfc') {
    openNfcModal(tag);
  } else if (action === 'copy-link') {
    const link = getPublicProductionUrl(tag.slug);
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      const tmp = document.createElement('input');
      tmp.value = link;
      document.body.appendChild(tmp);
      tmp.select();
      document.execCommand('copy');
      tmp.remove();
    }
    showToast(`Link copiado: ${link}`);
  } else if (action === 'export') {
    downloadStaticTagHtml(tag);
    showToast(`Arquivo ${tag.slug}.html baixado!`);
  } else if (action === 'delete') {
    if (!confirm(`Deseja realmente excluir a tag "/${tag.slug}" (${tag.nome_popular})?`)) return;
    try {
      await db.deleteTag(tag.slug);
      showToast('Tag excluída com sucesso.');
      await refreshTags();
    } catch (err) {
      showToast('Erro ao excluir: ' + err.message);
    }
  }
});

// ============================================================
// FORMULÁRIO DE CADASTRO (NOVA TAG)
// ============================================================
$('#btn-toggle-new').addEventListener('click', () => {
  const panel = $('#create-panel');
  panel.classList.remove('hidden');
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('#c-nome').focus();
});

$('#btn-collapse-form').addEventListener('click', () => {
  $('#create-panel').classList.toggle('hidden');
});

$('#c-nome-popular').addEventListener('input', (e) => {
  if (!slugManuallyEdited) {
    $('#c-slug').value = normalizeSlug(e.target.value);
  }
});

$('#c-nome').addEventListener('input', (e) => {
  if (!slugManuallyEdited && !$('#c-nome-popular').value.trim()) {
    $('#c-slug').value = normalizeSlug(e.target.value);
  }
});

$('#c-slug').addEventListener('input', (e) => {
  slugManuallyEdited = e.target.value.trim().length > 0;
  e.target.value = normalizeSlug(e.target.value);
});

// Upload de Foto
$('#btn-c-photo').addEventListener('click', () => $('#c-foto-file').click());
$('#c-foto-file').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    pendingPhoto = await compressImageFile(file);
    $('#c-photo-preview').innerHTML = `<img src="${pendingPhoto.dataUrl}" alt="Prévia" />`;
  } catch (err) {
    showToast(err.message);
  }
});

// Builder de Redes Sociais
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
  row.querySelector('.sb-remove').addEventListener('click', () => row.remove());
  $('#c-social-list').appendChild(row);
}

$('#btn-c-add-social').addEventListener('click', () => addSocialRow());

function collectSocialRows() {
  return Array.from($('#c-social-list').querySelectorAll('.social-builder-row'))
    .map((row) => ({
      plataforma: row.querySelector('.sb-plat').value,
      label: row.querySelector('.sb-label').value.trim(),
      url: row.querySelector('.sb-url').value.trim(),
    }))
    .filter((r) => r.url);
}

$('#create-tag-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#btn-c-submit');
  btn.disabled = true;
  btn.textContent = 'Salvando...';

  try {
    const slug = normalizeSlug($('#c-slug').value);
    let fotoUrl = '';
    if (pendingPhoto.dataUrl) {
      fotoUrl = await db.uploadPhoto(slug, pendingPhoto.blob, pendingPhoto.dataUrl);
    }

    const created = await db.createTag({
      slug,
      categoria: $('#c-categoria').value,
      foto_url: fotoUrl,
      nome: $('#c-nome').value,
      nome_popular: $('#c-nome-popular').value,
      telefone: $('#c-telefone').value,
      email: $('#c-email').value,
      cidade: $('#c-cidade').value,
      uf: $('#c-uf').value,
      data_nascimento: $('#c-nascimento').value || null,
      profissao: $('#c-profissao').value,
      tipagem_sanguinea: $('#c-sangue').value,
      contato_emergencia_nome: $('#c-emg-nome').value,
      contato_emergencia_telefone: $('#c-emg-tel').value,
      cuidados_especiais: $('#c-cuidados').value,
      endereco_completo: $('#c-endereco').value,
      redes_sociais: collectSocialRows(),
      mostrar_endereco: $('#c-mostrar-endereco').checked,
      mostrar_email: $('#c-mostrar-email').checked,
    });

    e.target.reset();
    $('#c-social-list').innerHTML = '';
    addSocialRow('instagram', '', '');
    $('#c-photo-preview').textContent = '📷';
    pendingPhoto = { dataUrl: '', blob: null };
    slugManuallyEdited = false;

    await refreshTags();
    showToast(`Tag "/${created.slug}" criada com sucesso!`);
    openNfcModal(created);
  } catch (err) {
    showToast(err.message || 'Erro ao salvar tag.');
  } finally {
    btn.disabled = false;
    btn.textContent = '💾 Salvar Tag e Gerar Link NFC';
  }
});

// ============================================================
// MODAL NFC & QR CODE (Web NFC API)
// ============================================================
let currentModalUrl = '';

function openNfcModal(tag) {
  currentModalUrl = getPublicProductionUrl(tag.slug);
  $('#modal-nfc-url').value = currentModalUrl;
  $('#modal-qr-img').src = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=8&data=${encodeURIComponent(currentModalUrl)}`;
  $('#nfc-write-status').textContent = '';
  $('#nfc-modal').classList.remove('hidden');
}

$('#btn-close-modal').addEventListener('click', () => $('#nfc-modal').classList.add('hidden'));
$('#nfc-modal').addEventListener('click', (e) => {
  if (e.target.id === 'nfc-modal') $('#nfc-modal').classList.add('hidden');
});

$('#btn-copy-nfc').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(currentModalUrl);
    showToast('Link NFC copiado para a área de transferência!');
  } catch {
    $('#modal-nfc-url').select();
    document.execCommand('copy');
    showToast('Link NFC copiado!');
  }
});

$('#btn-write-nfc').addEventListener('click', async () => {
  const statusEl = $('#nfc-write-status');
  if (!('NDEFReader' in window)) {
    statusEl.textContent = 'Web NFC disponível no Chrome para Android (HTTPS). No computador, copie o link acima e use um gravador NFC ou o app NFC Tools.';
    return;
  }
  try {
    statusEl.textContent = '📡 Aproxime a tag NFC do celular agora...';
    const ndef = new window.NDEFReader();
    await ndef.write({
      records: [{ recordType: 'url', data: currentModalUrl }],
    });
    statusEl.textContent = '✅ Link gravado na tag NFC com sucesso!';
    showToast('Tag NFC gravada com sucesso!');
  } catch (err) {
    statusEl.textContent = 'Não foi possível gravar: ' + (err.message || err);
  }
});

initAuth();
