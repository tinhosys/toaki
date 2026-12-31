/**
 * Gerador de Página HTML 100% Estática — TôAki
 *
 * Gera um arquivo .html autocontido (sem precisar de banco ou JS externo)
 * pronto para hospedar em toaki.net.br/<slug> ou distribuir de forma estática.
 */
import {
  CATEGORIES,
  SOCIAL_PLATFORMS,
  buildMapsUrl,
  buildTelUrl,
  buildWhatsAppUrl,
  escapeHtml,
  formatDateBR,
  formatPhoneBR,
  sanitizeUrl,
} from './security.js';

export function generateStaticTagHtml(tag) {
  const cat = CATEGORIES[tag.categoria] || CATEGORIES.chaveiro;
  const initials = (tag.nome_popular || tag.nome || 'TA').trim().slice(0, 2).toUpperCase();
  const safePhoto = sanitizeUrl(tag.foto_url, { allowDataImage: true });
  const waMsg = `Olá! Acabei de ler a tag NFC "${tag.nome_popular || tag.nome}" pelo TôAki.`;
  const waUrl = buildWhatsAppUrl(tag.telefone, waMsg);
  const emgTelUrl = buildTelUrl(tag.contato_emergencia_telefone || tag.telefone);
  const emgWaUrl = buildWhatsAppUrl(
    tag.contato_emergencia_telefone || tag.telefone,
    `EMERGÊNCIA! Acabei de ler a tag NFC de ${tag.nome_popular || tag.nome}.`
  );
  const showEmail = tag.mostrar_email !== false && tag.email;
  const showAddr = tag.mostrar_endereco !== false && tag.endereco_completo;
  const mapsUrl = showAddr ? buildMapsUrl(tag.endereco_completo) : '';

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
    tag.cidade ? `📍 ${escapeHtml(tag.cidade)}${tag.uf ? ' - ' + escapeHtml(tag.uf) : ''}` : '',
    tag.profissao ? `💼 ${escapeHtml(tag.profissao)}` : '',
    tag.data_nascimento ? `🎂 ${escapeHtml(formatDateBR(tag.data_nascimento))}` : '',
  ]
    .filter(Boolean)
    .map((c) => `<span class="chip">${c}</span>`)
    .join('');

  const bloodChip = tag.tipagem_sanguinea
    ? `<span class="chip blood">🩸 Tipo ${escapeHtml(tag.tipagem_sanguinea)}</span>`
    : '';

  const lostBanner = tag.modo_perdido
    ? `<div class="lost">
        <div>🚨</div>
        <div>
          <strong>ITEM / PET PERDIDO!</strong>
          <p>${escapeHtml(tag.mensagem_perdido || 'Se você encontrou esta tag, por favor entre em contato imediatamente!')}</p>
        </div>
      </div>`
    : '';

  const gpsPhone = (tag.contato_emergencia_telefone || tag.telefone || '').replace(/\D+/g, '');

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
    .lost{background:linear-gradient(135deg,#ef4444,#dc2626);color:#fff;border-radius:18px;padding:14px 16px;margin-bottom:14px;display:flex;gap:12px;font-size:.9rem;box-shadow:0 10px 24px rgba(239,68,68,.3)}
    .lost p{margin:4px 0 0;opacity:.95}
    .card{background:#fff;border-radius:28px;overflow:hidden;box-shadow:0 20px 50px rgba(15,23,42,.1)}
    .hero{padding:26px 20px 68px;text-align:center;color:#fff;background:${cat.gradient};position:relative}
    .hero::after{content:'';position:absolute;left:0;right:0;bottom:-1px;height:26px;background:#fff;border-radius:26px 26px 0 0}
    .pill{display:inline-block;padding:6px 14px;border-radius:999px;background:rgba(255,255,255,.22);font-size:.8rem;font-weight:700}
    .av-wrap{margin-top:-60px;position:relative;z-index:2;display:flex;justify-content:center}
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
    ${lostBanner}
    <main class="card">
      <div class="hero"><span class="pill">${escapeHtml(cat.badge)}</span></div>
      <div class="av-wrap"><div class="av">${safePhoto ? `<img src="${escapeHtml(safePhoto)}" alt="${escapeHtml(tag.nome_popular)}" />` : escapeHtml(initials)}</div></div>
      <div class="body">
        <h1>${escapeHtml(tag.nome_popular || tag.nome)}</h1>
        <p class="sub">${escapeHtml(tag.nome)}</p>
        <div class="chips">${chips}${bloodChip}</div>

        ${waUrl ? `<a class="btn btn-wa" href="${escapeHtml(waUrl)}" target="_blank" rel="noopener noreferrer">💬 Chamar no WhatsApp (${escapeHtml(formatPhoneBR(tag.telefone))})</a>` : ''}
        ${gpsPhone ? `<button class="btn btn-gps" type="button" onclick="sendLocation()">📍 Achei! Enviar minha localização</button>` : ''}
        ${emgTelUrl ? `<a class="btn btn-emg" href="${escapeHtml(emgTelUrl)}">🚨 Ligar para Emergência</a>` : ''}

        ${tag.cuidados_especiais ? `<section class="sec care"><h3>⚠️ Cuidados Especiais</h3><div style="white-space:pre-line;font-size:.92rem">${escapeHtml(tag.cuidados_especiais)}</div></section>` : ''}

        ${(tag.contato_emergencia_nome || tag.contato_emergencia_telefone) ? `<section class="sec emg"><h3 style="color:#b91c1c">🆘 Contato de Emergência</h3><div><strong>${escapeHtml(tag.contato_emergencia_nome || 'Responsável')}</strong><br/>${escapeHtml(formatPhoneBR(tag.contato_emergencia_telefone))}</div>${emgWaUrl ? `<a style="display:inline-block;margin-top:8px;color:#b91c1c;font-weight:700" href="${escapeHtml(emgWaUrl)}" target="_blank" rel="noopener noreferrer">Enviar WhatsApp de Emergência →</a>` : ''}</section>` : ''}

        ${(showEmail || showAddr) ? `<section class="sec"><h3>📋 Informações</h3>${showEmail ? `<p style="margin:0 0 8px">✉️ <a href="mailto:${escapeHtml(tag.email)}" style="color:#4f46e5;font-weight:600">${escapeHtml(tag.email)}</a></p>` : ''}${showAddr ? `<p style="margin:0">🏠 ${escapeHtml(tag.endereco_completo)}${mapsUrl ? ` <br/><a href="${escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer" style="color:#4f46e5;font-weight:700;font-size:.86rem">Abrir no Google Maps →</a>` : ''}</p>` : ''}</section>` : ''}

        ${socialHtml ? `<section class="sec"><h3>🌐 Redes Sociais</h3><div class="grid">${socialHtml}</div></section>` : ''}
      </div>
    </main>
    <p class="foot">Tag inteligente • TôAki NFC</p>
  </div>
  <script>
    function sendLocation(){
      var p = ${JSON.stringify(gpsPhone.length <= 11 ? '55' + gpsPhone : gpsPhone)};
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
