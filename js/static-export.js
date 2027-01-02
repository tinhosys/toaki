/**
 * Gerador de Página HTML 100% Estática — TôAki (v1.013)
 * Respeita todos os checkboxes de visibilidade, DDI, múltiplos telefones (até 3)
 * e múltiplos contatos de emergência (até 3) com todos os links clicáveis!
 */
import {
  CATEGORIES,
  SOCIAL_PLATFORMS,
  buildMapsUrl,
  buildTelUrl,
  buildWhatsAppUrl,
  escapeHtml,
  formatPhoneBR,
  sanitizeUrl,
} from './security.js?v=2.000';

export function generateStaticTagHtml(tag) {
  const vis = tag.mostrar_campos || {};
  const show = (k) => vis[k] !== false;
  const ddi = tag.ddi || '55';

  const cat = CATEGORIES[tag.categoria] || CATEGORIES.chaveiro;
  const initials = (tag.nome_popular || tag.nome || 'TA').trim().slice(0, 2).toUpperCase();
  const safePhoto = sanitizeUrl(tag.foto_url, { allowDataImage: true });
  const waMsg = `Olá! Acabei de ler a tag NFC "${tag.nome_popular || tag.nome}" pelo TôAki.`;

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
        <span class="tile-ico" style="background:${meta.color}">${meta.icon}</span>
        <span>${label}</span>
      </a>`;
    })
    .filter(Boolean)
    .join('\n');

  const chips = [
    locText ? `📍 ${escapeHtml(locText)}` : '',
    show('profissao') && tag.profissao ? `💼 ${escapeHtml(tag.profissao)}` : '',
  ]
    .filter(Boolean)
    .map((c) => `<span class="chip">${c}</span>`)
    .join('');

  const bloodChip = show('tipagem_sanguinea') && tag.tipagem_sanguinea
    ? `<span class="chip blood">🩸 Tipo ${escapeHtml(tag.tipagem_sanguinea)}</span>`
    : '';

  const phonesHtml = phones
    .map((p, i) => {
      const w = buildWhatsAppUrl(p, waMsg, ddi);
      const t = buildTelUrl(p, ddi);
      return `<p style="margin:0 0 8px">📱 <strong>+${escapeHtml(ddi)} ${escapeHtml(formatPhoneBR(p))}</strong> — <a href="${escapeHtml(w)}" target="_blank" rel="noopener noreferrer" style="color:#16a34a;font-weight:700">WhatsApp</a> · <a href="${escapeHtml(t)}" style="color:#4f46e5;font-weight:700">Ligar</a></p>`;
    })
    .join('');

  const emgsHtml = emgs
    .map((c) => {
      const t = buildTelUrl(c.telefone, ddi);
      const w = buildWhatsAppUrl(c.telefone, `EMERGÊNCIA! Encontrei a tag NFC de ${tag.nome_popular || tag.nome}.`, ddi);
      return `<div style="padding:8px 0;border-bottom:1px solid #fecaca">
        <strong>${escapeHtml(c.nome || 'Responsável')}</strong>${c.relacao ? ` <span style="background:#fee2e2;color:#991b1b;padding:2px 7px;border-radius:99px;font-size:.74rem;font-weight:700">${escapeHtml(c.relacao)}</span>` : ''}<br/>
        ${c.telefone ? `+${escapeHtml(ddi)} ${escapeHtml(formatPhoneBR(c.telefone))} — ` : ''}
        ${t ? `<a href="${escapeHtml(t)}" style="color:#b91c1c;font-weight:700">Ligar</a>` : ''}
        ${w ? ` · <a href="${escapeHtml(w)}" target="_blank" rel="noopener noreferrer" style="color:#16a34a;font-weight:700">WhatsApp</a>` : ''}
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
  <title>${escapeHtml(tag.nome_popular || tag.nome)} • TôAki NFC</title>
  <style>
    *{box-sizing:border-box}
    body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f5f7fc;color:#0f172a;padding:18px 14px 44px}
    .wrap{max-width:460px;margin:0 auto}
    .lost{background:linear-gradient(135deg,#ef4444,#dc2626);color:#fff;border-radius:18px;padding:14px 16px;margin-bottom:14px;display:flex;gap:12px;font-size:.9rem}
    .lost p{margin:4px 0 0;opacity:.95}
    .card{background:#fff;border-radius:28px;overflow:hidden;box-shadow:0 20px 50px rgba(15,23,42,.1)}
    .hero{padding:26px 20px 68px;text-align:center;color:#fff;background:${cat.gradient};position:relative}
    .hero::after{content:'';position:absolute;left:0;right:0;bottom:-1px;height:26px;background:#fff;border-radius:26px 26px 0 0}
    .pill{display:inline-block;padding:6px 14px;border-radius:999px;background:rgba(255,255,255,.22);font-size:.8rem;font-weight:700}
    .av-wrap{margin-top:-60px;position:relative;z-index:2;display:flex;justify-content:center;align-items:flex-end}
    .flag-badge{position:absolute;right:22px;bottom:2px;width:48px;height:34px;border-radius:7px;overflow:hidden;border:2px solid #fff;box-shadow:0 6px 14px rgba(15,23,42,.15)}
    .flag-badge img{width:100%;height:100%;object-fit:cover}
    .av{width:112px;height:112px;border-radius:32px;border:5px solid #fff;background:#eef2ff;color:#4f46e5;display:grid;place-items:center;font-size:2.4rem;font-weight:800;overflow:hidden;box-shadow:0 10px 25px rgba(15,23,42,.15)}
    .av img{width:100%;height:100%;object-fit:cover}
    .body{padding:14px 20px 26px}
    h1{margin:0;text-align:center;font-size:1.6rem}
    .sub{margin:4px 0 0;text-align:center;color:#64748b;font-weight:600;font-size:.92rem}
    .chips{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin:12px 0 18px}
    .chip{padding:5px 11px;border-radius:999px;background:#f1f5f9;font-size:.8rem;font-weight:600;color:#334155}
    .chip.blood{background:#fef2f2;color:#b91c1c;border:1px solid #fecaca}
    .btn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;padding:13px 16px;border-radius:15px;font-weight:700;text-decoration:none;border:none;cursor:pointer;font-size:.95rem;margin-bottom:10px}
    .btn-wa{background:linear-gradient(135deg,#25d366,#16a34a);color:#fff}
    .btn-gps{background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#fff}
    .btn-emg{background:#ef4444;color:#fff}
    .sec{background:#f8fafc;border:1px solid #e2e8f0;border-radius:18px;padding:15px;margin-top:12px}
    .sec.care{background:#fffbeb;border-color:#fde68a;color:#78350f}
    .sec.emg{background:#fef2f2;border-color:#fecaca}
    .sec h3{margin:0 0 8px;font-size:.78rem;text-transform:uppercase;letter-spacing:.05em;color:#64748b}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
    .tile{display:flex;align-items:center;gap:9px;padding:11px;border-radius:14px;background:#fff;border:1px solid #e2e8f0;text-decoration:none;color:#0f172a;font-weight:700;font-size:.85rem}
    .tile-ico{width:32px;height:32px;border-radius:9px;display:grid;place-items:center;color:#fff;flex-shrink:0}
    .foot{text-align:center;margin-top:16px;font-size:.76rem;color:#64748b}
  </style>
</head>
<body>
  <div class="wrap">
    ${tag.modo_perdido ? `<div class="lost"><div>🚨</div><div><strong>ITEM / PET PERDIDO!</strong><p>${escapeHtml(tag.mensagem_perdido || 'Entre em contato imediatamente!')}</p></div></div>` : ''}
    <main class="card">
      <div class="hero" style="padding:20px 20px 62px;"></div>
      <div class="av-wrap">
        <div class="av">${safePhoto ? `<img src="${escapeHtml(safePhoto)}" alt="${escapeHtml(tag.nome_popular)}" />` : escapeHtml(initials)}</div>
        <div class="flag-badge"><img src="https://flagcdn.com/80x60/${escapeHtml((tag.pais || 'BR').toLowerCase())}.png" alt="${escapeHtml(tag.pais || 'BR')}" /></div>
      </div>
      <div class="body">
        ${show('nome_popular') ? `<h1>${escapeHtml(tag.nome_popular || tag.nome)}</h1>` : ''}
        ${show('nome') ? `<p class="sub">${escapeHtml(tag.nome)}</p>` : ''}
        <div class="chips">${chips}${bloodChip}</div>

        ${waUrl ? `<a class="btn btn-wa" href="${escapeHtml(waUrl)}" target="_blank" rel="noopener noreferrer">💬 Chamar no WhatsApp (+${escapeHtml(ddi)} ${escapeHtml(formatPhoneBR(mainPhone))})</a>` : ''}
        ${fullGpsPhone ? `<button class="btn btn-gps" type="button" onclick="sendLocation()">📍 Enviar minha localização</button>` : ''}
        ${emgTelUrl ? `<a class="btn btn-emg" href="${escapeHtml(emgTelUrl)}">🚨 Ligar para Emergência</a>` : ''}

        ${tag.cuidados_especiais ? `<section class="sec care"><h3>⚠️ Cuidados Especiais</h3><div style="white-space:pre-line;font-size:.92rem">${escapeHtml(tag.cuidados_especiais)}</div></section>` : ''}
        ${emgs.length ? `<section class="sec emg"><h3 style="color:#b91c1c">🆘 Contatos de Emergência</h3>${emgsHtml}</section>` : ''}
        ${(phones.length || showEmail || showAddr) ? `<section class="sec"><h3>📋 Informações</h3>${phonesHtml}${showEmail ? `<p style="margin:0 0 8px">✉️ <a href="mailto:${escapeHtml(tag.email)}" style="color:#4f46e5;font-weight:600">${escapeHtml(tag.email)}</a></p>` : ''}${showAddr ? `<p style="margin:0">🏠 ${escapeHtml(tag.endereco_completo)}${mapsUrl ? ` <br/><a href="${escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer" style="color:#4f46e5;font-weight:700;font-size:.86rem">Abrir no Google Maps →</a>` : ''}</p>` : ''}</section>` : ''}
        ${socialHtml ? `<section class="sec"><h3>🌐 Redes Sociais</h3><div class="grid">${socialHtml}</div></section>` : ''}
      </div>
    </main>
    <p class="foot">Tag inteligente • TôAki NFC</p>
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
