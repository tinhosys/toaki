/**
 * Gerador de Página HTML 100% Estática — toaki NFC (v3.001)
 * Visual minimalista e sofisticado (preto, grafite, branco e verde-limão).
 * Respeita máscaras por país, visibilidade por campo, DDI, múltiplos telefones e emergência.
 */
import {
  CATEGORIES,
  SOCIAL_PLATFORMS,
  buildMapsUrl,
  buildTelUrl,
  buildWhatsAppUrl,
  escapeHtml,
  formatPhoneByCountry,
  sanitizeUrl,
} from './security.js?v=3.001';

export function generateStaticTagHtml(tag) {
  const vis = tag.mostrar_campos || {};
  const show = (k) => vis[k] !== false;
  const ddi = tag.ddi || '55';
  const countryCode = tag.pais || 'BR';

  const cat = CATEGORIES[tag.categoria] || CATEGORIES.chaveiro;
  const initials = (tag.nome_popular || tag.nome || 'TA').trim().slice(0, 2).toUpperCase();
  const safePhoto = sanitizeUrl(tag.foto_url, { allowDataImage: true });
  const waMsg = `Olá! Acabei de ler a tag NFC "${tag.nome_popular || tag.nome}" pelo toaki.`;

  const phones = (Array.isArray(tag.telefones) && tag.telefones.length ? tag.telefones : tag.telefone ? [tag.telefone] : []).slice(0, 3);
  const mainPhone = phones[0] || '';
  const waUrl = buildWhatsAppUrl(mainPhone, waMsg, ddi);

  const emgs = (
    Array.isArray(tag.contatos_emergencia) && tag.contatos_emergencia.length
      ? tag.contatos_emergencia
      : (tag.contato_emergencia_nome || tag.contato_emergencia_telefone)
        ? [{ nome: tag.contato_emergencia_nome || 'Responsável', relacao: '', telefone: tag.contato_emergencia_telefone || '' }]
        : []
  ).slice(0, 3);
  const firstEmgPhone = emgs.find((c) => c.telefone)?.telefone || mainPhone;
  const emgTelUrl = buildTelUrl(firstEmgPhone, ddi);

  const showEmail = show('email') && tag.mostrar_email !== false && Boolean(tag.email);
  const showAddr = show('endereco') && tag.mostrar_endereco !== false && Boolean(tag.endereco_completo);
  const mapsUrl = showAddr ? buildMapsUrl(tag.endereco_completo) : '';

  const locText = [show('cidade') && tag.cidade ? tag.cidade : '', show('uf') && tag.uf ? tag.uf : ''].filter(Boolean).join(' - ');

  const redes = Array.isArray(tag.redes_sociais) ? tag.redes_sociais : [];
  const socialHtml = redes
    .map((r) => {
      const url = sanitizeUrl(r.url);
      if (!url) return '';
      const meta = SOCIAL_PLATFORMS.find((p) => p.id === r.plataforma) || SOCIAL_PLATFORMS[6];
      const label = escapeHtml(r.label || meta.label);
      return `<a class="tile" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">
        <span class="tile-ico">${meta.icon}</span>
        <span>${label}</span>
      </a>`;
    })
    .filter(Boolean)
    .join('\n');

  const chips = [
    locText ? `${escapeHtml(locText)}` : '',
    show('profissao') && tag.profissao ? `${escapeHtml(tag.profissao)}` : '',
  ]
    .filter(Boolean)
    .map((c) => `<span class="chip">${c}</span>`)
    .join('');

  const bloodChip = show('tipagem_sanguinea') && tag.tipagem_sanguinea
    ? `<span class="chip blood">Tipo ${escapeHtml(tag.tipagem_sanguinea)}</span>`
    : '';

  const phonesHtml = phones
    .map((p) => {
      const w = buildWhatsAppUrl(p, waMsg, ddi);
      const t = buildTelUrl(p, ddi);
      const fmt = formatPhoneByCountry(p, countryCode, ddi);
      return `<div class="row">
        <div><strong style="color:#fff">+${escapeHtml(ddi)} ${escapeHtml(fmt)}</strong></div>
        <div class="row-actions">
          <a class="pill-btn accent" href="${escapeHtml(w)}" target="_blank" rel="noopener noreferrer">WhatsApp</a>
          <a class="pill-btn" href="${escapeHtml(t)}">Ligar</a>
        </div>
      </div>`;
    })
    .join('');

  const emgsHtml = emgs
    .map((c) => {
      const t = buildTelUrl(c.telefone, ddi);
      const w = buildWhatsAppUrl(c.telefone, `EMERGÊNCIA! Encontrei a tag NFC de ${tag.nome_popular || tag.nome}.`, ddi);
      const fmt = formatPhoneByCountry(c.telefone, countryCode, ddi);
      return `<div class="row">
        <div>
          <strong style="color:#fff">${escapeHtml(c.nome || 'Responsável')}</strong>${c.relacao ? ` <span class="rel">${escapeHtml(c.relacao)}</span>` : ''}
          ${c.telefone ? `<div style="font-size:.83rem;color:#A1A1AA;margin-top:2px">+${escapeHtml(ddi)} ${escapeHtml(fmt)}</div>` : ''}
        </div>
        <div class="row-actions">
          ${t ? `<a class="pill-btn emg" href="${escapeHtml(t)}">Ligar</a>` : ''}
          ${w ? `<a class="pill-btn accent" href="${escapeHtml(w)}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : ''}
        </div>
      </div>`;
    })
    .join('');

  const gpsDigits = (firstEmgPhone || '').replace(/\D+/g, '');
  const fullGpsPhone = gpsDigits && !gpsDigits.startsWith(ddi) && gpsDigits.length <= 11 ? ddi + gpsDigits : gpsDigits;

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${escapeHtml(tag.nome_popular || tag.nome)} • toaki NFC</title>
  <style>
    *{box-sizing:border-box}
    body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#09090B;color:#FFFFFF;padding:20px 14px 44px}
    .wrap{max-width:440px;margin:0 auto}
    .lost{background:#1B1012;color:#FEE2E2;border:1px solid rgba(239,68,68,.5);border-left:4px solid #EF4444;border-radius:16px;padding:14px 16px;margin-bottom:14px;font-size:.88rem}
    .lost p{margin:4px 0 0;color:#E4E4E7}
    .card{background:#111116;border:1px solid #22222A;border-radius:26px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.7)}
    .hero{padding:20px 20px 60px;background:linear-gradient(180deg,#17171F 0%,#111116 100%);border-bottom:1px solid #1E1E26;position:relative}
    .hero::after{content:'';position:absolute;left:0;right:0;bottom:-1px;height:24px;background:#111116;border-radius:24px 24px 0 0}
    .av-wrap{margin-top:-56px;position:relative;z-index:2;display:flex;justify-content:center;align-items:flex-end}
    .flag-badge{position:absolute;right:22px;bottom:4px;width:44px;height:30px;border-radius:6px;overflow:hidden;border:1px solid #2A2A34;background:#09090B}
    .flag-badge img{width:100%;height:100%;object-fit:cover}
    .av{width:108px;height:108px;border-radius:28px;border:2.5px solid #2A2A34;outline:2px solid rgba(142,248,0,.55);outline-offset:2px;background:#09090B;color:#8EF800;display:grid;place-items:center;font-size:2.4rem;font-weight:800;overflow:hidden}
    .av img{width:100%;height:100%;object-fit:cover}
    .body{padding:16px 22px 26px}
    h1{margin:0;text-align:center;font-size:1.58rem;letter-spacing:-.02em}
    .sub{margin:4px 0 0;text-align:center;color:#A1A1AA;font-weight:500;font-size:.9rem}
    .chips{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin:12px 0 20px}
    .chip{padding:5px 12px;border-radius:999px;background:#18181F;border:1px solid #27272F;font-size:.78rem;font-weight:600;color:#D4D4D8}
    .chip.blood{color:#FCA5A5;border-color:rgba(239,68,68,.35)}
    .btn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;padding:13px 16px;border-radius:14px;font-weight:700;text-decoration:none;border:1px solid transparent;cursor:pointer;font-size:.94rem;margin-bottom:10px}
    .btn-wa{background:#8EF800;color:#09090B}
    .btn-soft{background:#18181F;color:#F4F4F5;border-color:#2A2A34}
    .btn-emg{background:#18181F;color:#FCA5A5;border-color:rgba(239,68,68,.35)}
    .sec{background:#16161D;border:1px solid #23232C;border-radius:18px;padding:16px;margin-top:12px}
    .sec.care{border-left:3px solid #8EF800}
    .sec.emg{border-left:3px solid #EF4444}
    .sec h3{margin:0 0 12px;font-size:.72rem;text-transform:uppercase;letter-spacing:.08em;color:#A1A1AA}
    .sec.emg h3{color:#FCA5A5}
    .row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:9px 0;border-bottom:1px solid #23232C}
    .row:last-child{border-bottom:none;padding-bottom:0}
    .row-actions{display:flex;gap:6px}
    .pill-btn{padding:6px 11px;border-radius:9px;font-size:.78rem;font-weight:700;text-decoration:none;background:#111116;border:1px solid #2A2A34;color:#F4F4F5}
    .pill-btn.accent{color:#8EF800;border-color:rgba(142,248,0,.35);background:rgba(142,248,0,.08)}
    .pill-btn.emg{color:#FCA5A5;border-color:rgba(239,68,68,.35)}
    .rel{background:rgba(239,68,68,.18);color:#FCA5A5;padding:2px 7px;border-radius:99px;font-size:.72rem;font-weight:700;margin-left:4px}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
    .tile{display:flex;align-items:center;gap:9px;padding:11px;border-radius:14px;background:#111116;border:1px solid #24242E;text-decoration:none;color:#F4F4F5;font-weight:600;font-size:.85rem}
    .tile-ico{width:30px;height:30px;border-radius:8px;background:#1A1A22;border:1px solid #272730;display:grid;place-items:center;flex-shrink:0}
    .foot{text-align:center;margin-top:18px;font-size:.76rem;color:#71717A}
  </style>
</head>
<body>
  <div class="wrap">
    ${tag.modo_perdido ? `<div class="lost"><strong style="color:#FCA5A5">${escapeHtml(cat.lostTitle || 'MODO PERDIDO ATIVO')}</strong><p>${escapeHtml(tag.mensagem_perdido || 'Entre em contato imediatamente!')}</p></div>` : ''}
    <main class="card">
      <div class="hero"></div>
      <div class="av-wrap">
        <div class="av">${safePhoto ? `<img src="${escapeHtml(safePhoto)}" alt="${escapeHtml(tag.nome_popular)}" />` : escapeHtml(initials)}</div>
        <div class="flag-badge"><img src="https://flagcdn.com/80x60/${escapeHtml(countryCode.toLowerCase())}.png" alt="${escapeHtml(countryCode)}" /></div>
      </div>
      <div class="body">
        ${show('nome_popular') ? `<h1>${escapeHtml(tag.nome_popular || tag.nome)}</h1>` : ''}
        ${show('nome') ? `<p class="sub">${escapeHtml(tag.nome)}</p>` : ''}
        <div class="chips">${chips}${bloodChip}</div>

        ${waUrl ? `<a class="btn btn-wa" href="${escapeHtml(waUrl)}" target="_blank" rel="noopener noreferrer">Chamar no WhatsApp</a>` : ''}
        ${fullGpsPhone ? `<button class="btn btn-soft" type="button" onclick="sendLocation()">Enviar minha localização</button>` : ''}
        ${emgTelUrl ? `<a class="btn btn-emg" href="${escapeHtml(emgTelUrl)}">Ligar Emergência</a>` : ''}

        ${tag.cuidados_especiais ? `<section class="sec care"><h3>Cuidados Especiais</h3><div style="white-space:pre-line;font-size:.92rem;color:#E4E4E7">${escapeHtml(tag.cuidados_especiais)}</div></section>` : ''}
        ${emgs.length ? `<section class="sec emg"><h3>Contatos de Emergência</h3>${emgsHtml}</section>` : ''}
        ${(phones.length || showEmail || showAddr) ? `<section class="sec"><h3>Informações de Contato</h3>${phonesHtml}${showEmail ? `<div class="row"><div><span style="font-size:.72rem;color:#A1A1AA;display:block">E-mail</span><a href="mailto:${escapeHtml(tag.email)}" style="color:#8EF800;font-weight:600;text-decoration:none">${escapeHtml(tag.email)}</a></div></div>` : ''}${showAddr ? `<div class="row"><div><span style="font-size:.72rem;color:#A1A1AA;display:block">Endereço</span><span style="color:#E4E4E7">${escapeHtml(tag.endereco_completo)}</span>${mapsUrl ? `<br/><a href="${escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer" style="color:#8EF800;font-weight:600;font-size:.84rem;text-decoration:none">Abrir no Google Maps →</a>` : ''}</div></div>` : ''}</section>` : ''}
        ${socialHtml ? `<section class="sec"><h3>Redes Sociais</h3><div class="grid">${socialHtml}</div></section>` : ''}
      </div>
    </main>
    <p class="foot">toaki — aproximou - conectou • NFC</p>
  </div>
  <script>
    function sendLocation(){
      var p = ${JSON.stringify(fullGpsPhone)};
      var name = ${JSON.stringify(tag.nome_popular || tag.nome)};
      if(!navigator.geolocation){ window.open('https://wa.me/'+p+'?text='+encodeURIComponent('Olá! Encontrei a tag de '+name),'_blank'); return; }
      navigator.geolocation.getCurrentPosition(function(pos){
        var link = 'https://maps.google.com/?q='+pos.coords.latitude+','+pos.coords.longitude;
        var msg = 'Olá! Encontrei a tag NFC de '+name+'. Minha localização atual: '+link;
        window.open('https://wa.me/'+p+'?text='+encodeURIComponent(msg),'_blank');
      }, function(){
        window.open('https://wa.me/'+p+'?text='+encodeURIComponent('Olá! Encontrei a tag NFC de '+name+'!'),'_blank');
      });
    }
  </script>
</body>
</html>`;
}

export function downloadStaticTagHtml(tag) {
  const html = generateStaticTagHtml(tag);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${tag.slug || 'toaki'}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
