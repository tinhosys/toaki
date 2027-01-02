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
  generateRandomPin4,
  getCountryPhoneMask,
  getFlagImageUrl,
  maskCpfCnpj,
  maskPhoneInputValue,
  normalizeSlug,
  syncPhoneInputsCountry,
} from './security.js?v=3.001';
import { downloadStaticTagHtml } from './static-export.js?v=3.001';

// Estado em memória
let allTags = [];
let allClientes = [];
let currentSession = null;
let pendingPhoto = { dataUrl: '', blob: null };
let pendingCompanyLogo = { dataUrl: '', blob: null };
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
  const host = window.location.hostname;
  if (host === 'toaki.net.br' || host === 'www.toaki.net.br') {
    return `/${encodeURIComponent(slug)}`;
  }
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
  attachCpfCnpjMask($('#login-cpf'));
  attachCpfCnpjMask($('#cl-cpf'));
  attachCpfCnpjMask($('#c-cons-cpf'));
  attachPhoneMask($('#cl-tel'));
  attachPhoneMask($('#c-cons-tel'));
  $('#c-tag-pass').value = generateRandomPin4();
  initCountryAndLists();
  renderDynamicExtraFields($('#c-categoria').value);

  // Abas de Login (Admin vs Cliente/CPF)
  $('#tab-auth-admin').addEventListener('click', () => {
    $('#tab-auth-admin').classList.add('active');
    $('#tab-auth-cpf').classList.remove('active');
    $('#login-form').classList.remove('hidden');
    $('#login-cpf-form').classList.add('hidden');
  });
  $('#tab-auth-cpf').addEventListener('click', () => {
    $('#tab-auth-cpf').classList.add('active');
    $('#tab-auth-admin').classList.remove('active');
    $('#login-cpf-form').classList.remove('hidden');
    $('#login-form').classList.add('hidden');
    $('#login-cpf').focus();
  });

  // Mostra botão de biometria se suportado e ativado (chave ON)
  const bioSupported = await auth.isBiometricSupported();
  const bioEnabled = auth.isBiometricEnabled();
  if (bioSupported && bioEnabled) {
    $('#bio-login-wrap').classList.remove('hidden');
  }

  const session = await auth.getSession();
  if (session) {
    currentSession = session;
    showAdmin();
  } else {
    $('#auth-screen').classList.remove('hidden');
    $('#admin-app').classList.add('hidden');
    // No APK Android com biometria ON, abre o leitor biométrico automaticamente
    if (bioSupported && bioEnabled && window.ToAkiAndroidBiometric) {
      auth.signInWithBiometric().then((s) => { currentSession = s; showAdmin(); }).catch(() => {});
    }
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
    const session = await auth.signIn({
      password: $('#login-password').value,
    });
    currentSession = session;
    $('#login-password').value = '';
    showAdmin();
    if (session?.wasLocked) {
      showToast('🔓 Acesso desbloqueado pelo Administrador! Senha resetada para 000000.');
    } else if (session?.warning) {
      showToast(session.warning);
    }
  } catch (err) {
    errEl.textContent = err.message || 'Senha incorreta.';
    errEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = '🔐 Entrar no Painel';
  }
});

$('#login-cpf-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#btn-login-cpf');
  const errEl = $('#login-cpf-error');
  errEl.classList.add('hidden');
  btn.disabled = true;
  btn.textContent = 'Verificando...';

  try {
    const session = await auth.signInByCpfCnpj({
      cpfCnpj: $('#login-cpf').value,
      password: $('#login-cpf-pass').value,
    });
    currentSession = session;
    $('#login-cpf-pass').value = '';
    showAdmin();
  } catch (err) {
    errEl.textContent = err.message || 'CPF/CNPJ ou senha incorretos.';
    errEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = '🔓 Acessar Minhas Tags';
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

// Limita inputs de PIN de acesso a apenas 6 dígitos numéricos
['login-password', 'sec-cur-pass', 'sec-new-pass', 'sec-confirm-pass'].forEach((id) => {
  const el = document.getElementById(id);
  if (el) {
    el.addEventListener('input', () => {
      el.value = el.value.replace(/\D+/g, '').slice(0, 6);
    });
  }
});

// Modal Senha & Biometria
async function refreshBioModalState() {
  const pinSt = auth.getPinStatus();
  const banner = $('#pin-status-banner');
  if (banner) {
    if (pinSt.locked) {
      banner.style.background = '#fef2f2';
      banner.style.borderColor = '#fecaca';
      banner.style.color = '#b91c1c';
      banner.textContent = '🔒 Senha padrão bloqueada (20/20 acessos). Defina uma nova senha de 6 dígitos agora.';
    } else if (pinSt.isDefault) {
      banner.style.background = '#fffbeb';
      banner.style.borderColor = '#fde68a';
      banner.style.color = '#92400e';
      banner.textContent = `⚠️ Senha padrão (000000) em uso: ${pinSt.defaultAccessCount} de ${pinSt.maxDefaultAccesses} acessos. Troque para liberar acessos ilimitados.`;
    } else {
      banner.style.background = '#ecfdf5';
      banner.style.borderColor = '#a7f3d0';
      banner.style.color = '#065f46';
      banner.textContent = '✅ Senha personalizada de 6 dígitos ativa (acessos ilimitados).';
    }
  }
  const supported = await auth.isBiometricSupported();
  const enabled = auth.isBiometricEnabled();
  const sw = $('#bio-switch-input');
  const stateLabel = $('#bio-switch-state');
  const text = $('#bio-status-text');

  if (!supported) {
    sw.checked = false;
    sw.disabled = true;
    stateLabel.textContent = 'OFF';
    stateLabel.classList.remove('on');
    text.textContent = 'Disponível no app Android ou aparelho com Digital / Face ID.';
    return;
  }
  sw.disabled = false;
  sw.checked = enabled;
  stateLabel.textContent = enabled ? 'ON' : 'OFF';
  stateLabel.classList.toggle('on', enabled);
  text.textContent = enabled
    ? '✅ Biometria ativada (ON) neste aparelho.'
    : 'Desligada (OFF). Ligue a chave para entrar por digital ou rosto.';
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

$('#bio-switch-input').addEventListener('change', async (e) => {
  const wantOn = e.target.checked;
  try {
    if (!wantOn) {
      auth.disableBiometric();
      showToast('Biometria desligada (OFF).');
    } else {
      await auth.enableBiometric();
      showToast('✅ Biometria ativada (ON) com sucesso!');
    }
  } catch (err) {
    showToast(err.message || 'Não foi possível alterar a biometria.');
  } finally {
    await refreshBioModalState();
  }
});

$('#btn-logout').addEventListener('click', async () => {
  await auth.signOut();
  location.reload();
});

async function showAdmin() {
  $('#auth-screen').classList.add('hidden');
  $('#admin-app').classList.remove('hidden');
  const level = currentSession?.accessLevel || 'admin';

  // Aplica permissões dos 3 níveis de acesso
  const rolePill = $('#header-role-pill');
  if (level === 'admin') {
    rolePill.textContent = '👑 Time TôAki (Admin)';
    $('#btn-toggle-clients').classList.remove('hidden');
    $('#btn-open-security').classList.remove('hidden');
    $('#btn-toggle-new').classList.remove('hidden');
    $('#filter-client').classList.remove('hidden');
    $('#c-cliente-wrap').classList.remove('hidden');
  } else if (level === 'cliente') {
    rolePill.textContent = `🏢 ${currentSession.nome || 'Cliente'}`;
    $('#btn-toggle-clients').classList.add('hidden');
    $('#btn-open-security').classList.add('hidden');
    $('#btn-toggle-new').classList.remove('hidden');
    $('#filter-client').classList.add('hidden');
    $('#c-cliente-wrap').classList.add('hidden');
  } else {
    // Consumidor Final: só visualiza e edita sua(s) tag(s), não cria nem reseta/exclui
    rolePill.textContent = `👤 ${currentSession.nome || 'Consumidor'}`;
    $('#btn-toggle-clients').classList.add('hidden');
    $('#btn-open-security').classList.add('hidden');
    $('#btn-toggle-new').classList.add('hidden');
    $('#create-panel').classList.add('hidden');
    $('#filter-client').classList.add('hidden');
  }

  if (!$('#c-social-list').children.length) {
    addSocialRow('instagram', '', '');
  }
  await refreshClientes();
  await refreshTags();
}

async function refreshClientes() {
  try {
    allClientes = await db.listClientes();
  } catch {
    allClientes = [];
  }
  const cSelect = $('#c-cliente');
  const btSelect = $('#bt-cliente');
  const filterSelect = $('#filter-client');
  const optionsHtml = allClientes
    .map((c) => `<option value="${escapeHtml(c.id)}">🏢 ${escapeHtml(c.nome)} (${escapeHtml(maskCpfCnpj(c.cpf_cnpj))})</option>`)
    .join('');

  if (cSelect) {
    cSelect.innerHTML = `<option value="">⚡ Venda Direta TôAki (sem intermediário)</option>${optionsHtml}`;
  }
  if (btSelect) {
    btSelect.innerHTML = `<option value="">⚡ Venda Direta TôAki</option>${optionsHtml}`;
  }
  if (filterSelect) {
    const prev = filterSelect.value;
    filterSelect.innerHTML = `<option value="">Todos os clientes</option><option value="__direct__">⚡ Venda Direta TôAki</option>${optionsHtml}`;
    filterSelect.value = prev;
  }

  const listEl = $('#clients-list');
  if (listEl) {
    if (!allClientes.length) {
      listEl.innerHTML = '<span class="field-hint">Nenhum cliente revendedor cadastrado ainda.</span>';
    } else {
      listEl.innerHTML = allClientes
        .map((c) => `<span class="meta-chip">🏢 ${escapeHtml(c.nome)} · ${escapeHtml(maskCpfCnpj(c.cpf_cnpj))}${c.cidade ? ' · ' + escapeHtml(c.cidade) + '/' + escapeHtml(c.uf) : ''}</span>`)
        .join('');
    }
  }
}

// ============================================================
// LISTAGEM E FILTROS (Respeitando nível de acesso)
// ============================================================
async function refreshTags() {
  try {
    let tags = await db.listTags();
    const level = currentSession?.accessLevel || 'admin';
    if (level === 'cliente' && currentSession?.clienteId) {
      tags = tags.filter((t) => t.cliente_id === currentSession.clienteId);
    } else if (level === 'consumidor' && Array.isArray(currentSession?.allowedSlugs)) {
      tags = tags.filter((t) => currentSession.allowedSlugs.includes(t.slug));
    }
    allTags = tags;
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
  const clientFilter = $('#filter-client')?.value || '';
  const level = currentSession?.accessLevel || 'admin';

  const filtered = allTags.filter((t) => {
    if (catFilter && t.categoria !== catFilter) return false;
    if (clientFilter === '__direct__' && t.cliente_id) return false;
    if (clientFilter && clientFilter !== '__direct__' && t.cliente_id !== clientFilter) return false;
    if (!q) return true;
    const hay = `${t.slug} ${t.nome} ${t.nome_popular} ${t.cidade} ${t.uf} ${t.consumidor_nome || ''}`.toLowerCase();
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
    const initials = (tag.nome_popular || tag.nome || 'TA').slice(0, 2).toUpperCase();
    const ownerClient = allClientes.find((c) => c.id === tag.cliente_id);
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
            ${ownerClient && level === 'admin' ? `<span class="meta-chip" style="font-size:0.7rem;padding:2px 7px;">🏢 ${escapeHtml(ownerClient.nome)}</span>` : ''}
          </div>
        </div>
      </div>

      <div style="font-size:0.83rem;color:var(--text-muted);display:flex;flex-wrap:wrap;gap:10px;">
        ${tag.nfc_chip_id ? `<span title="ID do Chip NFC">🪪 ${escapeHtml(tag.nfc_chip_id)}</span>` : ''}
        ${tag.telefone ? `<span>📱 +${escapeHtml(tag.ddi || '55')} ${escapeHtml(formatPhoneByCountry(tag.telefone, tag.pais || 'BR', tag.ddi || '55'))}</span>` : ''}
        ${tag.cidade ? `<span>📍 ${escapeHtml(tag.cidade)}${tag.uf ? '/' + escapeHtml(tag.uf) : ''}</span>` : ''}
        ${tag.tipagem_sanguinea ? `<span>🩸 ${escapeHtml(tag.tipagem_sanguinea)}</span>` : ''}
      </div>

      <div class="tag-item-actions">
        <a class="btn btn-primary btn-sm" href="${getLocalPreviewUrl(tag.slug)}" target="_blank">👁️ Ver Página</a>
        <a class="btn btn-secondary btn-sm" href="editar.html?slug=${encodeURIComponent(tag.slug)}">✏️ Editar</a>
        ${level !== 'consumidor' ? `<button type="button" class="btn btn-secondary btn-sm" data-action="nfc" data-slug="${escapeHtml(tag.slug)}">📡 NFC / QR</button>` : ''}
        <button type="button" class="btn btn-secondary btn-sm" data-action="export" data-slug="${escapeHtml(tag.slug)}">⬇️ HTML Estático</button>
        ${level !== 'consumidor' ? `<button type="button" class="btn btn-danger-soft btn-sm" data-action="delete" data-slug="${escapeHtml(tag.slug)}">🗑️</button>` : ''}
        <button type="button" class="btn btn-copy-link btn-sm" data-action="copy-link" data-slug="${escapeHtml(tag.slug)}">📋 Copiar link para tag</button>
      </div>
    `;

    list.appendChild(card);
  }
}

$('#search-tags').addEventListener('input', renderTags);
$('#filter-category').addEventListener('change', renderTags);
$('#filter-client')?.addEventListener('change', renderTags);

// Painel de Clientes & Lotes
$('#btn-toggle-clients')?.addEventListener('click', () => {
  const p = $('#clients-panel');
  p.classList.toggle('hidden');
  if (!p.classList.contains('hidden')) p.scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('#btn-close-clients')?.addEventListener('click', () => $('#clients-panel').classList.add('hidden'));

$('#create-client-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#btn-save-client');
  btn.disabled = true;
  btn.textContent = 'Salvando...';
  try {
    const created = await db.createCliente({
      nome: $('#cl-nome').value,
      cpf_cnpj: $('#cl-cpf').value,
      senha: $('#cl-senha').value,
      pais: $('#cl-pais').value,
      cidade: $('#cl-cidade').value,
      uf: $('#cl-uf').value,
      telefone: $('#cl-tel').value,
      email: $('#cl-email').value,
    });
    e.target.reset();
    $('#cl-pais').value = 'BR';
    await refreshClientes();
    showToast(`Cliente "${created.nome}" cadastrado!`);
  } catch (err) {
    showToast(err.message || 'Erro ao cadastrar cliente.');
  } finally {
    btn.disabled = false;
    btn.textContent = '💾 Cadastrar Cliente';
  }
});

$('#batch-tags-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#btn-gen-batch');
  btn.disabled = true;
  btn.textContent = 'Gerando lote...';
  try {
    const list = await db.createBatchTags({
      clienteId: $('#bt-cliente').value || null,
      prefixo: $('#bt-prefixo').value,
      quantidade: $('#bt-qtd').value,
      categoria: $('#bt-cat').value,
    });
    await refreshTags();
    const resBox = $('#batch-result');
    resBox.innerHTML = `<strong>✅ ${list.length} tags geradas com sucesso!</strong><br/>` +
      list.map((it) => `<code>/${escapeHtml(it.slug)}</code> (senha: <strong>${escapeHtml(it.pin)}</strong>)`).join(' · ');
    resBox.classList.remove('hidden');
    showToast(`${list.length} tags pré-cadastradas com sucesso!`);
  } catch (err) {
    showToast(err.message || 'Erro ao gerar lote.');
  } finally {
    btn.disabled = false;
    btn.textContent = '⚡ Gerar Lote de Tags Agora';
  }
});

// Campos dinâmicos por aplicação (Cartão Virtual, PCD, Idoso, Pet, Mala, Chaveiro, Criança, Mochila)
function renderDynamicExtraFields(catKey) {
  const box = $('#c-dynamic-extra');
  if (!box) return;
  const cat = CATEGORIES[catKey];
  const fields = cat?.extraFields || [];
  pendingCompanyLogo = { dataUrl: '', blob: null };

  if (!fields.length) {
    box.innerHTML = '';
    box.classList.add('hidden');
    return;
  }

  box.innerHTML = `<div class="col-12" style="font-size:0.8rem;font-weight:800;color:var(--primary);text-transform:uppercase;letter-spacing:0.04em;">✨ Campos específicos: ${escapeHtml(cat.label)}</div>` +
    fields.map((f) => {
      if (f.type === 'image') {
        return `
          <div class="field col-6">
            <label>${escapeHtml(f.label)}</label>
            <div style="display:flex;align-items:center;gap:10px;">
              <input type="file" id="c-extra-logo-file" accept="image/*" class="hidden" />
              <button type="button" class="btn btn-secondary btn-sm" id="btn-c-extra-logo">🖼️ Enviar Logomarca</button>
              <span id="c-extra-logo-name" class="field-hint">Nenhuma enviada</span>
            </div>
          </div>
        `;
      }
      return `
        <div class="field col-6">
          <label for="c-extra-${escapeHtml(f.key)}">${escapeHtml(f.label)}</label>
          <input type="${f.type || 'text'}" id="c-extra-${escapeHtml(f.key)}" data-extra-key="${escapeHtml(f.key)}" placeholder="${escapeHtml(f.placeholder || '')}" />
        </div>
      `;
    }).join('');

  box.classList.remove('hidden');

  box.querySelectorAll('input[type="tel"]').forEach((inp) => attachPhoneMask(inp));
  const logoBtn = $('#btn-c-extra-logo');
  const logoInp = $('#c-extra-logo-file');
  if (logoBtn && logoInp) {
    logoBtn.addEventListener('click', () => logoInp.click());
    logoInp.addEventListener('change', async (ev) => {
      const file = ev.target.files?.[0];
      if (!file) return;
      try {
        pendingCompanyLogo = await compressImageFile(file, 360, 0.85);
        $('#c-extra-logo-name').textContent = '✅ Logomarca pronta';
      } catch (err) {
        showToast(err.message);
      }
    });
  }
}

$('#c-categoria').addEventListener('change', (e) => renderDynamicExtraFields(e.target.value));
$('#btn-gen-pin4')?.addEventListener('click', () => {
  $('#c-tag-pass').value = generateRandomPin4();
});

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

$('#btn-c-quick-write-nfc')?.addEventListener('click', () => {
  const slug = normalizeSlug($('#c-slug').value);
  if (!slug || slug.length < 3) {
    showToast('Informe primeiro a extensão (ex: nomeabc) para gravar na tag NFC.');
    $('#c-slug').focus();
    return;
  }
  const pass = ($('#c-tag-pass').value || '').trim();
  openNfcModal({ slug }, pass);
});

// Upload de Foto (Câmera + Galeria)
async function handleCreatePhotoFile(file) {
  if (!file) return;
  try {
    pendingPhoto = await compressImageFile(file);
    $('#c-photo-preview').innerHTML = `<img src="${pendingPhoto.dataUrl}" alt="Prévia" />`;
  } catch (err) {
    showToast(err.message);
  }
}
$('#btn-c-camera').addEventListener('click', () => $('#c-foto-camera').click());
$('#c-foto-camera').addEventListener('change', (e) => handleCreatePhotoFile(e.target.files?.[0]));
$('#btn-c-photo').addEventListener('click', () => $('#c-foto-file').click());
$('#c-foto-file').addEventListener('change', (e) => handleCreatePhotoFile(e.target.files?.[0]));

// ============================================================
// LEITOR NFC + LED VERDE/VERMELHO + RESET COM AVISO DUPLO
// ============================================================
let scannedChipState = { id: '', hasData: false, linkedTag: null };
let resetStep = 0;

function setNfcLedStatus(mode, title, desc, chipId = '') {
  const bar = $('#c-nfc-bar');
  const led = $('#c-nfc-led');
  const resetBtn = $('#btn-reset-nfc');
  const descEl = $('#c-nfc-status-desc');
  bar.classList.remove('led-green', 'led-red');
  led.classList.remove('green', 'red');

  if (chipId) $('#c-nfc-id').value = chipId;

  if (mode === 'green') {
    bar.classList.add('led-green');
    led.classList.add('green');
    resetBtn.classList.add('hidden');
  } else if (mode === 'red') {
    bar.classList.add('led-red');
    led.classList.add('red');
    resetBtn.classList.remove('hidden');
  } else {
    resetBtn.classList.add('hidden');
  }
  $('#c-nfc-status-title').textContent = title;
  if (desc) {
    descEl.textContent = desc;
    descEl.classList.remove('hidden');
  } else {
    descEl.textContent = '';
    descEl.classList.add('hidden');
  }
}

async function processScannedNfcChip(serialNumber, hasNdefData, details = null) {
  const chipId = String(serialNumber || '').trim().toUpperCase();
  if (!chipId) return;

  let linkedTag = null;
  try {
    linkedTag = await db.findTagByChipId(chipId);
  } catch {
    linkedTag = null;
  }

  // Exibe detalhes estilo NFC Tools (Modelo, Memória, Proteção por Senha, Conteúdo)
  const detailsEl = $('#c-nfc-details');
  if (detailsEl && details) {
    const pills = [
      details.model ? `<span class="meta-chip">💾 ${escapeHtml(details.model)}</span>` : '',
      details.maxSize ? `<span class="meta-chip">📏 ${escapeHtml(details.usedSize || 0)} / ${escapeHtml(details.maxSize)} bytes</span>` : '',
      `<span class="meta-chip">${details.passwordProtected ? '🔒 Chip protegido por senha' : '🔓 Sem senha no chip'}</span>`,
      details.recordText ? `<span class="meta-chip">🔗 ${escapeHtml(details.recordText)}</span>` : '',
    ].filter(Boolean);
    if (pills.length) {
      detailsEl.innerHTML = pills.join('');
      detailsEl.classList.remove('hidden');
    }
  } else if (detailsEl) {
    detailsEl.classList.add('hidden');
  }

  const occupied = Boolean(hasNdefData || linkedTag || details?.passwordProtected);
  scannedChipState = { id: chipId, hasData: occupied, linkedTag, details };

  if (occupied) {
    const info = linkedTag
      ? `Tag vinculada a "/${linkedTag.slug}" (${linkedTag.nome_popular}).`
      : details?.recordText
        ? `Gravado no chip: ${details.recordText}`
        : 'O chip NFC já contém dados ou proteção por senha.';
    setNfcLedStatus(
      'red',
      '🔴 TAG OCUPADA — Necessário fazer RESET',
      `${info} Clique em "Resetar Tag" antes de cadastrar novos dados.`,
      chipId
    );
    showToast('Tag NFC ocupada (luz vermelha). Faça o Reset para reutilizar.');
  } else {
    setNfcLedStatus(
      'green',
      '🟢 TAG LIVRE — Pronta para cadastro!',
      `Chip ${chipId} vazio e disponível. Preencha os dados e salve.`,
      chipId
    );
    showToast('Tag NFC livre (luz verde)!');
  }
}

// Callback global chamado pelo APK Android nativo (MainActivity.kt)
window.__onAndroidNfcScanned = (chipId, hasData, details) => {
  processScannedNfcChip(chipId, Boolean(hasData), details || null);
};

window.__onAndroidNfcResult = (ok, msg) => {
  showToast(msg || (ok ? 'Operação NFC concluída!' : 'Falha na operação NFC.'));
};

window.__onAndroidNfcWriteDone = async (ok, msg, chipId) => {
  const statusEl = $('#nfc-write-status');
  if (statusEl) statusEl.textContent = msg;
  if (ok && chipId && currentModalSlug) {
    // Garante no banco que o ID do chip físico está associado à extensão (slug)
    try {
      const existing = allTags.find((t) => t.slug === currentModalSlug);
      if (existing && !existing.nfc_chip_id) {
        await db.updateTag(currentModalSlug, { ...existing, nfc_chip_id: chipId });
        await refreshTags();
      }
    } catch {
      // ignora se já estava associado
    }
  }
};

$('#btn-scan-nfc').addEventListener('click', async () => {
  // 1. Ponte nativa do APK Android
  if (window.ToAkiAndroidNFC && typeof window.ToAkiAndroidNFC.startScan === 'function') {
    setNfcLedStatus('idle', '📡 Aproxime a tag NFC do celular...', 'Aguardando leitura do chip NFC pelo aplicativo Android.');
    window.ToAkiAndroidNFC.startScan();
    return;
  }

  // 2. Web NFC API (Chrome Android HTTPS)
  if ('NDEFReader' in window) {
    try {
      setNfcLedStatus('idle', '📡 Aproxime a tag NFC do celular...', 'Leitor Web NFC ativo. Encoste o chaveiro na traseira do celular.');
      const ndef = new window.NDEFReader();
      await ndef.scan();
      ndef.onreading = (event) => {
        const serial = event.serialNumber || `NFC-${Date.now()}`;
        const records = event.message?.records || [];
        const hasData = records.some((r) => r.recordType && r.recordType !== 'empty');
        processScannedNfcChip(serial, hasData);
      };
      ndef.onreadingerror = () => {
        showToast('Erro ao ler a tag NFC. Aproxime novamente.');
      };
    } catch (err) {
      showToast('Não foi possível ativar o leitor NFC: ' + (err.message || err));
    }
    return;
  }

  showToast('Leitor NFC disponível no APK Android ou Chrome no celular Android.');
});

// Modal de Aviso Duplo de Exclusão / Reset da Tag (com Senha da Tag)
function openResetModal() {
  resetStep = 1;
  $('#reset-modal-title').textContent = '⚠️ Aviso 1/2 — Resetar Tag NFC';
  $('#reset-modal-msg').textContent = `Atenção! O chip "${scannedChipState.id}" possui dados gravados${scannedChipState.linkedTag ? ` (tag /${scannedChipState.linkedTag.slug})` : ''}. Resetar vai APAGAR todos os dados vinculados. Deseja continuar?`;
  $('#reset-pass-group').classList.add('hidden');
  $('#reset-tag-pass').value = '';
  $('#btn-confirm-reset').textContent = 'Sim, continuar (1/2)';
  $('#reset-modal').classList.remove('hidden');
}

function closeResetModal() {
  resetStep = 0;
  $('#reset-tag-pass').value = '';
  $('#reset-pass-group').classList.add('hidden');
  $('#reset-modal').classList.add('hidden');
}

$('#btn-reset-nfc').addEventListener('click', openResetModal);
$('#btn-close-reset').addEventListener('click', closeResetModal);
$('#btn-cancel-reset').addEventListener('click', closeResetModal);

$('#btn-confirm-reset').addEventListener('click', async () => {
  const needsDbPass = Boolean(scannedChipState.linkedTag?.tag_password_hash);
  const needsChipPass = Boolean(scannedChipState.details?.passwordProtected);
  const needsTagPass = needsDbPass || needsChipPass;

  if (resetStep === 1) {
    resetStep = 2;
    $('#reset-modal-title').textContent = '🚨 CONFIRMAÇÃO FINAL (2/2) — Exclusão Irreversível';
    $('#reset-modal-msg').textContent = `Último aviso! Confirma apagar definitivamente os dados do chip "${scannedChipState.id}" e liberar a tag NFC para novo cadastro?`;
    if (needsTagPass) {
      $('#reset-pass-group').classList.remove('hidden');
      $('#reset-tag-pass').focus();
    }
    $('#btn-confirm-reset').textContent = 'CONFIRMAR RESET DEFINITIVO (2/2)';
    return;
  }

  if (needsDbPass) {
    const okPass = await db.verifyTagPassword(scannedChipState.linkedTag, $('#reset-tag-pass').value);
    if (!okPass) {
      showToast('🔒 Senha da tag incorreta! Reset bloqueado.');
      $('#reset-tag-pass').focus();
      return;
    }
  }

  const btn = $('#btn-confirm-reset');
  btn.disabled = true;
  btn.textContent = 'Resetando...';

  try {
    // 1. Limpa no banco de dados (se vinculada)
    if (scannedChipState.id) {
      await db.resetTagByChipId(scannedChipState.id);
    }

    // 2. Limpa a tag NFC física (APK Android com senha NTAG ou Web NFC)
    const typedPass = ($('#reset-tag-pass').value || '').trim();
    if (window.ToAkiAndroidNFC && typeof window.ToAkiAndroidNFC.resetTagWithPassword === 'function') {
      window.ToAkiAndroidNFC.resetTagWithPassword(typedPass);
      showToast('📡 Encoste a tag NFC no celular para concluir o reset físico do chip!');
    } else if (window.ToAkiAndroidNFC && typeof window.ToAkiAndroidNFC.resetTag === 'function') {
      window.ToAkiAndroidNFC.resetTag();
    } else if ('NDEFReader' in window) {
      try {
        const ndef = new window.NDEFReader();
        await ndef.write({ records: [{ recordType: 'empty' }] });
      } catch {
        // Se o chip não estiver encostado no momento, o banco já foi zerado
      }
    }

    scannedChipState = { id: scannedChipState.id, hasData: false, linkedTag: null };
    setNfcLedStatus(
      'green',
      '🟢 TAG RESETADA E LIVRE!',
      `Chip ${scannedChipState.id} limpo com sucesso. Pronto para novo cadastro.`,
      scannedChipState.id
    );
    await refreshTags();
    showToast('Tag NFC resetada com sucesso! Luz verde liberada.');
    closeResetModal();
  } catch (err) {
    showToast('Erro ao resetar tag: ' + (err.message || err));
  } finally {
    btn.disabled = false;
  }
});

// ============================================================
// PAÍS / DDI + MÚLTIPLOS TELEFONES (ATÉ 3) + EMERGÊNCIA (ATÉ 3)
// ============================================================
let countriesList = FALLBACK_COUNTRIES;
let selectedCountry = FALLBACK_COUNTRIES[0];

function populateCountrySelect(selectEl, flagImgEl, list, currentCode = 'BR') {
  selectEl.innerHTML = list
    .map((c) => `<option value="${escapeHtml(c.code)}" data-ddi="${escapeHtml(c.ddi)}">${escapeHtml(c.flag)} ${escapeHtml(c.name)} (+${escapeHtml(c.ddi)})</option>`)
    .join('');
  selectEl.value = currentCode || 'BR';
  const chosen = list.find((c) => c.code === selectEl.value) || list[0];
  selectedCountry = chosen;
  if (flagImgEl) flagImgEl.src = getFlagImageUrl(chosen.code);
  updateAllDdiBadges();
}

function updateAllDdiBadges() {
  document.querySelectorAll('.c-ddi-flag').forEach((img) => {
    img.src = getFlagImageUrl(selectedCountry.code);
  });
  document.querySelectorAll('.c-ddi-code').forEach((span) => {
    span.textContent = `+${selectedCountry.ddi}`;
  });
  const phoneInputs = document.querySelectorAll('.c-phone-input, .c-emg-tel, #c-dynamic-extra input[type="tel"]');
  syncPhoneInputsCountry(phoneInputs, selectedCountry.code);
}

function addCreatePhoneRow(value = '') {
  const list = $('#c-phones-list');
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
      <img class="country-flag-img c-ddi-flag" src="${getFlagImageUrl(selectedCountry.code)}" alt="" />
      <span class="c-ddi-code">+${escapeHtml(selectedCountry.ddi)}</span>
    </span>
    <input type="tel" class="c-phone-input" ${idx === 0 ? 'required' : ''} placeholder="${escapeHtml(placeholder)}" maxlength="${maxLength}" inputmode="numeric" value="${escapeHtml(maskPhoneInputValue(value, selectedCountry.code))}" style="flex:1;" />
    ${idx > 0 ? '<button type="button" class="btn btn-danger-soft btn-sm c-rm-phone">✕</button>' : ''}
  `;
  attachPhoneMask(row.querySelector('.c-phone-input'), () => selectedCountry.code);
  row.querySelector('.c-rm-phone')?.addEventListener('click', () => row.remove());
  list.appendChild(row);
}

function collectCreatePhones() {
  return Array.from($('#c-phones-list').querySelectorAll('.c-phone-input'))
    .map((inp) => inp.value.trim())
    .filter(Boolean)
    .slice(0, 3);
}

function addCreateEmgRow(item = { nome: '', relacao: 'Pai', telefone: '' }) {
  const list = $('#c-emg-list');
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
    <input type="text" class="c-emg-nome" placeholder="Nome da pessoa" value="${escapeHtml(item.nome || '')}" />
    <div style="display:flex;flex-direction:column;gap:4px;">
      <select class="c-emg-rel">${relOptions}</select>
      <input type="text" class="c-emg-rel-custom ${isCustom ? '' : 'hidden'}" placeholder="Qual relação?" value="${escapeHtml(isCustom ? item.relacao : '')}" />
    </div>
    <div class="phone-row" style="gap:6px;">
      <span class="phone-ddi-box" style="padding:0 8px;font-size:0.8rem;">
        <img class="country-flag-img c-ddi-flag" src="${getFlagImageUrl(selectedCountry.code)}" alt="" />
        <span class="c-ddi-code">+${escapeHtml(selectedCountry.ddi)}</span>
      </span>
      <input type="tel" class="c-emg-tel" placeholder="${escapeHtml(getCountryPhoneMask(selectedCountry.code).placeholder)}" maxlength="${getCountryPhoneMask(selectedCountry.code).maxLength}" inputmode="numeric" value="${escapeHtml(maskPhoneInputValue(item.telefone || '', selectedCountry.code))}" style="flex:1;" />
    </div>
    ${idx > 0 ? '<button type="button" class="btn btn-danger-soft btn-sm c-rm-emg">✕</button>' : '<span style="width:32px;"></span>'}
  `;
  const relSel = row.querySelector('.c-emg-rel');
  const relCustom = row.querySelector('.c-emg-rel-custom');
  relSel.addEventListener('change', () => {
    relCustom.classList.toggle('hidden', relSel.value !== 'Outro');
  });
  attachPhoneMask(row.querySelector('.c-emg-tel'), () => selectedCountry.code);
  row.querySelector('.c-rm-emg')?.addEventListener('click', () => row.remove());
  list.appendChild(row);
}

function collectCreateEmg() {
  return Array.from($('#c-emg-list').querySelectorAll('.emergency-row'))
    .map((row) => {
      const selVal = row.querySelector('.c-emg-rel').value;
      const relacao = selVal === 'Outro' ? row.querySelector('.c-emg-rel-custom').value.trim() || 'Outro' : selVal;
      return {
        nome: row.querySelector('.c-emg-nome').value.trim(),
        relacao,
        telefone: row.querySelector('.c-emg-tel').value.trim(),
      };
    })
    .filter((c) => c.nome || c.telefone)
    .slice(0, 3);
}

async function initCountryAndLists() {
  populateCountrySelect($('#c-pais'), $('#c-pais-flag'), FALLBACK_COUNTRIES, 'BR');
  if (!$('#c-phones-list').children.length) addCreatePhoneRow();
  if (!$('#c-emg-list').children.length) addCreateEmgRow();

  $('#c-pais').addEventListener('change', () => {
    const code = $('#c-pais').value;
    selectedCountry = countriesList.find((c) => c.code === code) || FALLBACK_COUNTRIES[0];
    $('#c-pais-flag').src = getFlagImageUrl(selectedCountry.code);
    updateAllDdiBadges();
  });

  $('#btn-c-add-phone').addEventListener('click', () => addCreatePhoneRow());
  $('#btn-c-add-emg').addEventListener('click', () => addCreateEmgRow());

  countriesList = await fetchCountriesWithDdi();
  populateCountrySelect($('#c-pais'), $('#c-pais-flag'), countriesList, selectedCountry.code);
}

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
  if (scannedChipState.hasData) {
    showToast('🔴 Tag NFC ocupada! Faça o Reset da tag antes de gravar um novo cadastro.');
    openResetModal();
    return;
  }

  const tagPass = ($('#c-tag-pass').value || '').trim();
  if (tagPass.length < 4) {
    showToast('Defina uma Senha da Tag com pelo menos 4 caracteres.');
    $('#c-tag-pass').focus();
    return;
  }

  const btn = $('#btn-c-submit');
  btn.disabled = true;
  btn.textContent = 'Salvando...';

  try {
    const slug = normalizeSlug($('#c-slug').value);
    const tagPasswordHash = await db.hashTagPassword(tagPass);
    let fotoUrl = '';
    if (pendingPhoto.dataUrl) {
      fotoUrl = await db.uploadPhoto(slug, pendingPhoto.blob, pendingPhoto.dataUrl);
    }

    // Coleta campos específicos da aplicação
    const dadosEspecificos = {};
    document.querySelectorAll('#c-dynamic-extra [data-extra-key]').forEach((inp) => {
      const val = inp.value.trim();
      if (val) dadosEspecificos[inp.dataset.extraKey] = val;
    });
    if (pendingCompanyLogo.dataUrl) {
      dadosEspecificos.logo_empresa = await db.uploadPhoto(`${slug}-logo`, pendingCompanyLogo.blob, pendingCompanyLogo.dataUrl);
    }

    const clienteId = currentSession?.accessLevel === 'cliente'
      ? currentSession.clienteId
      : ($('#c-cliente')?.value || null);

    const telefones = collectCreatePhones();
    if (!telefones.length) {
      showToast('Informe pelo menos 1 telefone / WhatsApp.');
      btn.disabled = false;
      btn.textContent = '💾 Salvar Tag e Gerar Link NFC';
      return;
    }
    const contatosEmergencia = collectCreateEmg();
    const mostrarCampos = {
      nome: $('#c-vis-nome').checked,
      nome_popular: $('#c-vis-nome-popular').checked,
      categoria: $('#c-vis-categoria').checked,
      email: $('#c-vis-email').checked,
      profissao: $('#c-vis-profissao').checked,
      cidade: $('#c-vis-cidade').checked,
      uf: $('#c-vis-uf').checked,
      tipagem_sanguinea: $('#c-vis-sangue').checked,
      endereco: $('#c-vis-endereco').checked,
    };

    const created = await db.createTag({
      slug,
      nfc_chip_id: $('#c-nfc-id').value.trim() || null,
      tag_password_hash: tagPasswordHash,
      cliente_id: clienteId,
      consumidor_nome: $('#c-cons-nome')?.value || '',
      consumidor_cpf: $('#c-cons-cpf')?.value || '',
      consumidor_telefone: $('#c-cons-tel')?.value || '',
      consumidor_email: $('#c-cons-email')?.value || '',
      categoria: $('#c-categoria').value,
      foto_url: fotoUrl,
      nome: $('#c-nome').value,
      nome_popular: $('#c-nome-popular').value,
      pais: selectedCountry.code,
      ddi: selectedCountry.ddi,
      telefone: telefones[0],
      telefones,
      email: $('#c-email').value,
      cidade: $('#c-cidade').value,
      uf: $('#c-uf').value,
      profissao: $('#c-profissao').value,
      tipagem_sanguinea: $('#c-sangue').value,
      contato_emergencia_nome: contatosEmergencia[0]?.nome || '',
      contato_emergencia_telefone: contatosEmergencia[0]?.telefone || '',
      contatos_emergencia: contatosEmergencia,
      cuidados_especiais: $('#c-cuidados').value,
      endereco_completo: $('#c-endereco').value,
      redes_sociais: collectSocialRows(),
      dados_especificos: dadosEspecificos,
      mostrar_campos: mostrarCampos,
      mostrar_endereco: mostrarCampos.endereco,
      mostrar_email: mostrarCampos.email,
    });

    e.target.reset();
    $('#c-tag-pass').value = generateRandomPin4();
    renderDynamicExtraFields($('#c-categoria').value);
    $('#c-phones-list').innerHTML = '';
    addCreatePhoneRow();
    $('#c-emg-list').innerHTML = '';
    addCreateEmgRow();
    $('#c-social-list').innerHTML = '';
    addSocialRow('instagram', '', '');
    $('#c-photo-preview').textContent = '📷';
    pendingPhoto = { dataUrl: '', blob: null };
    slugManuallyEdited = false;
    scannedChipState = { id: '', hasData: false, linkedTag: null };
    $('#c-nfc-id').value = '';
    setNfcLedStatus('idle', 'Aguardando leitura da tag NFC', '');

    // Guarda a senha recém-cadastrada em memória para pré-preencher o modal de gravação NFC
    lastCreatedTagPassword = tagPass;
    await refreshTags();
    showToast(`Tag "/${created.slug}" criada com sucesso!`);
    openNfcModal(created, tagPass);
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
let currentModalSlug = '';
let currentModalChipId = '';
let lastCreatedTagPassword = '';

function openNfcModal(tag, prefillPassword = '') {
  currentModalUrl = getPublicProductionUrl(tag.slug);
  currentModalSlug = tag.slug || '';
  currentModalChipId = tag.nfc_chip_id || '';
  $('#modal-nfc-url').value = currentModalUrl;
  $('#modal-qr-img').src = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=8&data=${encodeURIComponent(currentModalUrl)}`;
  $('#modal-nfc-pass').value = prefillPassword || '';
  $('#nfc-write-status').textContent = '';
  $('#nfc-modal').classList.remove('hidden');

  // No APK Android, já arma o gravador automaticamente assim que o modal abre!
  if (window.ToAkiAndroidNFC && typeof window.ToAkiAndroidNFC.writeUrlForChip === 'function') {
    const protect = $('#modal-nfc-protect').checked;
    window.ToAkiAndroidNFC.writeUrlForChip(currentModalUrl, currentModalChipId, prefillPassword || '', protect);
    $('#nfc-write-status').textContent = `📡 Gravador pronto! Encoste a tag ${currentModalChipId || 'NFC'} atrás do celular AGORA para gravar ${currentModalUrl}`;
  }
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
  const protect = $('#modal-nfc-protect').checked;
  const chipPass = ($('#modal-nfc-pass').value || '').trim();

  if (protect && chipPass.length < 4 && window.ToAkiAndroidNFC) {
    statusEl.textContent = '⚠️ Digite a senha da tag (mín. 4 caracteres) para proteger o chip físico ou desmarque a proteção.';
    $('#modal-nfc-pass').focus();
    return;
  }

  if (window.ToAkiAndroidNFC && typeof window.ToAkiAndroidNFC.writeUrlForChip === 'function') {
    statusEl.textContent = protect
      ? `📡 Aproxime a tag ${currentModalChipId || 'NFC'} atrás do celular AGORA para GRAVAR ${currentModalUrl} + TRAVAR com senha...`
      : `📡 Aproxime a tag ${currentModalChipId || 'NFC'} atrás do celular AGORA para GRAVAR ${currentModalUrl}...`;
    window.ToAkiAndroidNFC.writeUrlForChip(currentModalUrl, currentModalChipId, chipPass, protect);
    return;
  }
  if (window.ToAkiAndroidNFC && typeof window.ToAkiAndroidNFC.writeUrl === 'function') {
    statusEl.textContent = '📡 Aproxime a tag NFC do celular agora para gravar...';
    window.ToAkiAndroidNFC.writeUrl(currentModalUrl);
    return;
  }
  if (!('NDEFReader' in window)) {
    statusEl.textContent = 'Disponível no APK Android (com trava de senha NTAG) ou Chrome Android. No PC, copie o link acima.';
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
