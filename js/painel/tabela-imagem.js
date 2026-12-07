/* Barbearia do Ramon — painel: imagem da tabela de preços pronta para o WhatsApp e o Instagram.
 * Desenhada no próprio aparelho (canvas), com a identidade da barbearia e os preços do sistema: nada de arte feita à mão,
 * e a imagem nunca fica diferente do que o site cobra. Nenhum dado sai do aparelho até o Ramon escolher compartilhar. */
(function (root) {
  'use strict';
  var GS = root.GS, U = GS.Util, P = GS.Painel;
  var doc = root.document;

  var L = 1080, A = 1350;
  var COR = { fundo: '#0a0a0c', cartao: '#17181c', linha: '#2c2f37', texto: '#f2f3f5', suave: '#b4b8c2', fraco: '#7d8494', vermelho: '#c8902e', azul: '#1f9a8a' };
  var TITULO = '"Bahnschrift", "Arial Narrow", "Segoe UI", system-ui, sans-serif';
  var TEXTO = '"Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif';

  var logo = null, logoPronto = null;
  function carregarLogo() {
    if (logoPronto) return logoPronto;
    logoPronto = new Promise(function (ok) {
      var img = new root.Image();
      img.onload = function () { logo = img; ok(); };
      img.onerror = function () { ok(); }; // sem a logo, a imagem sai só com o nome
      img.src = '../assets/logo/barbearia-ramon-logo.png';
    });
    return logoPronto;
  }

  function dataCurta(iso) {
    var d = new Date(iso);
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getDate()) + '/' + p(d.getMonth() + 1);
  }
  function horaCurta(iso) {
    var d = new Date(iso);
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getHours()) + 'h' + (d.getMinutes() ? p(d.getMinutes()) : '');
  }
  /** "Válido de 01/12 até 01/01" ou, no mesmo dia, "Hoje, até 18h". */
  P.validadeTexto = function (p, agora) {
    var ini = new Date(p.inicio), fim = new Date(p.fim);
    var mesmoDia = ini.toDateString() === fim.toDateString();
    if (p.relampago || mesmoDia) return (fim.toDateString() === new Date(agora).toDateString() ? 'Hoje' : dataCurta(p.fim)) + ', até ' + horaCurta(p.fim);
    return 'Válido de ' + dataCurta(p.inicio) + ' até ' + dataCurta(p.fim);
  };
  function telefone(d) {
    d = U.soDigitos(d || '');
    if (d.indexOf('55') === 0 && d.length >= 12) d = d.slice(2);
    if (d.length === 11) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7);
    if (d.length === 10) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6);
    return d;
  }

  function arredondado(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function caber(ctx, texto, max, fonte, tamanho) {
    var t = tamanho;
    do { ctx.font = fonte.replace('{t}', t); t -= 2; } while (ctx.measureText(texto).width > max && t > 18);
    return texto;
  }

  /** Itens da tabela: serviços ativos com o preço da promoção escolhida (ou os preços de agora, sem promoção escolhida). */
  P.itensTabela = function (store, promo) {
    var est = store.estado();
    var ativos = GS.Catalogo.ativos(est).slice().sort(function (a, b) { return a.nome.toLowerCase() < b.nome.toLowerCase() ? -1 : 1; });
    var lista = promo ? GS.Promocoes.aplicar(ativos, [promo], new Date(new Date(promo.inicio).getTime() + 1000))
      : GS.Promocoes.aplicar(ativos, est.promocoes || [], store.agora());
    return lista.map(function (s) { return { nome: s.nome, preco: s.precoCentavos, normal: s.precoNormalCentavos || null }; });
  };

  /** Desenha a tabela no canvas. opcoes: { promo, itens, whatsapp, endereco, agora } */
  P.desenharTabela = function (canvas, op) {
    canvas.width = L; canvas.height = A;
    var ctx = canvas.getContext('2d');
    // fundo: preto com brilho grafite no alto, como o site
    ctx.fillStyle = COR.fundo; ctx.fillRect(0, 0, L, A);
    var g = ctx.createRadialGradient(L * 0.8, -80, 40, L * 0.8, -80, 900);
    g.addColorStop(0, '#22252d'); g.addColorStop(1, 'rgba(10,10,12,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, L, A);
    // faixa tricolor (vermelho, branco, azul) da identidade
    ctx.fillStyle = COR.vermelho; ctx.fillRect(0, 0, L / 3, 12);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(L / 3, 0, L / 3, 12);
    ctx.fillStyle = COR.azul; ctx.fillRect(2 * L / 3, 0, L / 3, 12);

    var y = 60;
    if (logo) { // logo num selo de cantos arredondados, como no topo do site
      var t = 190, th = t * (logo.height / logo.width || 1);
      ctx.save(); arredondado(ctx, (L - t) / 2, y, t, th, 28); ctx.clip(); ctx.drawImage(logo, (L - t) / 2, y, t, th); ctx.restore();
      y += th + 24;
    }
    else { ctx.fillStyle = COR.texto; ctx.font = '700 64px ' + TITULO; ctx.textAlign = 'center'; ctx.fillText('Barbearia do Ramon', L / 2, y + 60); y += 100; }

    ctx.textAlign = 'center';
    ctx.fillStyle = COR.texto;
    ctx.font = '700 84px ' + TITULO;
    ctx.fillText('TABELA DE PREÇOS', L / 2, y + 70);
    y += 100;

    var promo = op.promo;
    if (promo) {
      var titulo = promo.titulo.toUpperCase();
      caber(ctx, titulo, L - 240, '700 {t}px ' + TITULO, 52);
      var w = Math.min(L - 160, ctx.measureText(titulo).width + 80);
      ctx.fillStyle = COR.vermelho; arredondado(ctx, (L - w) / 2, y, w, 76, 38); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.fillText(titulo, L / 2, y + 55);
      y += 100;
      ctx.font = '600 34px ' + TEXTO; ctx.fillStyle = COR.suave;
      ctx.fillText(P.validadeTexto(promo, op.agora).toUpperCase(), L / 2, y + 30);
      y += 56;
    } else y += 10;

    // lista de serviços: o tamanho da linha se ajusta à quantidade
    var itens = op.itens.slice(0, 16);
    var base = A - 230;
    var alt = Math.max(54, Math.min(96, Math.floor((base - y) / Math.max(itens.length, 1))));
    var fonte = Math.round(alt * 0.46);
    var x0 = 90, x1 = L - 90;
    ctx.fillStyle = COR.cartao; arredondado(ctx, x0 - 30, y - 10, (x1 - x0) + 60, alt * itens.length + 20, 28); ctx.fill();
    itens.forEach(function (it, i) {
      var ly = y + i * alt + alt / 2 + fonte * 0.35;
      if (i) { ctx.fillStyle = COR.linha; ctx.fillRect(x0, y + i * alt, x1 - x0, 2); }
      ctx.textAlign = 'right';
      ctx.font = '700 ' + fonte + 'px ' + TITULO;
      ctx.fillStyle = COR.texto; // mesmo branco do site; o preço antigo riscado já mostra o desconto
      var precoTxt = U.brl(it.preco);
      ctx.fillText(precoTxt, x1, ly);
      var direita = x1 - ctx.measureText(precoTxt).width - 24;
      if (it.normal && it.preco < it.normal) { // preço antigo riscado ao lado
        ctx.font = '500 ' + Math.round(fonte * 0.7) + 'px ' + TEXTO; ctx.fillStyle = COR.fraco;
        var antigo = U.brl(it.normal), wa = ctx.measureText(antigo).width;
        ctx.fillText(antigo, direita, ly);
        ctx.fillRect(direita - wa, ly - fonte * 0.22, wa, 3);
        direita -= wa + 24;
      }
      ctx.textAlign = 'left'; ctx.fillStyle = COR.texto;
      var nome = it.nome.toUpperCase();
      ctx.font = '700 ' + fonte + 'px ' + TITULO;
      while (ctx.measureText(nome).width > direita - x0 && nome.length > 4) nome = nome.slice(0, -2) + '…';
      ctx.fillText(nome, x0, ly);
    });
    if (op.itens.length > itens.length) {
      ctx.textAlign = 'center'; ctx.font = '500 28px ' + TEXTO; ctx.fillStyle = COR.suave;
      ctx.fillText('Veja todos os serviços no site', L / 2, y + alt * itens.length + 50);
    }

    // rodapé: como agendar
    ctx.textAlign = 'center';
    ctx.fillStyle = COR.texto; ctx.font = '700 46px ' + TITULO;
    ctx.fillText('Agende ou entre na fila pelo site', L / 2, A - 150);
    ctx.font = '600 34px ' + TEXTO; ctx.fillStyle = COR.suave;
    var contato = [op.endereco, op.whatsapp ? 'WhatsApp ' + telefone(op.whatsapp) : ''].filter(Boolean).join('  ·  ');
    if (contato) { caber(ctx, contato, L - 120, '600 {t}px ' + TEXTO, 34); ctx.fillText(contato, L / 2, A - 92); }
    ctx.font = '700 30px ' + TITULO; ctx.fillStyle = COR.vermelho;
    ctx.fillText('Barbearia do Ramon · BARBEARIA', L / 2, A - 44);
    return canvas;
  };

  /** Endereço do site do cliente, aberto direto na seção de preços (o painel fica em /painel/, o site na pasta de cima). */
  P.linkSite = function (ancora) {
    try { return new root.URL('../', root.location.href).href + (ancora || '#precos'); } catch (e) { return ''; }
  };

  function copiar(texto) {
    var nav = root.navigator;
    if (nav.clipboard && nav.clipboard.writeText) return nav.clipboard.writeText(texto).then(function () { return true; }, function () { return false; });
    return Promise.resolve(false);
  }

  /** Bloco "texto pronto": canal (WhatsApp com link / Instagram com "link na bio"), texto editável e Copiar. */
  function blocoTexto(gerar) {
    var UI = GS.UI, h = UI.h;
    var canal = UI.segmentado('Onde vai postar', [['whatsapp', 'WhatsApp'], ['instagram', 'Instagram']], 'whatsapp');
    var area = h('textarea.texto-divulgar', { rows: '7', 'aria-label': 'Texto para acompanhar a divulgação' });
    var editado = false;
    var preencher = function () { if (!editado) area.value = gerar(canal.valor()); };
    area.addEventListener('input', function () { editado = true; });
    canal.el.addEventListener('change', function () { editado = false; preencher(); });
    preencher();
    var copiarBtn = h('button.btn.btn-sec.btn-peq', { type: 'button', onclick: function () {
      copiar(area.value).then(function (ok) { UI.aviso(ok ? 'Texto copiado. É só colar na legenda.' : 'Não deu para copiar automaticamente: selecione o texto e copie.', ok ? 'ok' : 'erro'); });
    } }, 'Copiar texto');
    return { el: h('div.bloco-divulgar', UI.grupo('Onde vai postar', canal.el), h('label.campo', h('span.campo-rotulo', 'Texto pronto (pode editar)'), area), copiarBtn), texto: function () { return area.value; } };
  }

  /** Divulgar um aviso (feriado, horário especial): só texto, com o link do site. */
  P.divulgarAviso = function (store, aviso) {
    var UI = GS.UI, h = UI.h, Prom = GS.Promocoes;
    var bloco = blocoTexto(function (canal) { return Prom.textoDivulgacaoAviso(aviso, { canal: canal, link: P.linkSite('') }); });
    UI.dialogo('Divulgar aviso', h('div.tabela-dialogo', h('p.muted.pequeno', 'Para o status do WhatsApp, grupos e Instagram. Quem é cliente fica sabendo antes de sair de casa.'), bloco.el), [
      { texto: 'Voltar', classe: 'btn-sec' },
      { texto: 'Compartilhar', classe: 'btn-prim', aoClicar: function () {
        var nav = root.navigator, t = bloco.texto();
        if (nav.share) return nav.share({ text: t }).then(function () { return true; }, function () { return false; });
        return copiar(t).then(function (ok) { UI.aviso(ok ? 'Texto copiado. É só colar no WhatsApp ou no Instagram.' : 'Selecione o texto e copie.', ok ? 'ok' : 'erro'); return ok; });
      } }
    ]);
  };

  /** Prévia + texto pronto + botões Compartilhar e Baixar. promo: promoção destacada (ou null para a tabela de agora). */
  P.compartilharTabela = function (store, promo) {
    var UI = GS.UI, h = UI.h;
    var est = store.estado();
    var itens = P.itensTabela(store, promo);
    if (!itens.length) { UI.aviso('Cadastre serviços em Configurações para montar a tabela.', 'erro'); return; }
    var canvas = h('canvas.tabela-previa', { width: String(L), height: String(A), role: 'img', 'aria-label': 'Prévia da tabela de preços' + (promo ? ' — ' + promo.titulo : '') });
    var endereco = (doc.querySelector('meta[name="gs-endereco"]') || {}).content || '';
    var host = root.location && root.location.host && !/^(localhost|127\.)/.test(root.location.host) ? root.location.host : '';
    var desenhar = function () { P.desenharTabela(canvas, { promo: promo, itens: itens, whatsapp: est.config.whatsapp, endereco: host || endereco, agora: store.agora() }); };
    desenhar();
    carregarLogo().then(desenhar);
    var nomeArquivo = 'tabela-barbearia-ramon' + (promo ? '-' + promo.titulo.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : '') + '.png';
    function comBlob(fn) {
      if (canvas.toBlob) canvas.toBlob(function (b) { fn(b); }, 'image/png');
      else fn(null);
    }
    function baixar() {
      comBlob(function (b) {
        var a = doc.createElement('a');
        a.download = nomeArquivo;
        a.href = b && root.URL ? root.URL.createObjectURL(b) : canvas.toDataURL('image/png');
        doc.body.appendChild(a); a.click(); a.remove();
        if (b && root.URL) root.setTimeout(function () { root.URL.revokeObjectURL(a.href); }, 4000);
        UI.aviso('Imagem salva no aparelho.', 'ok');
      });
      return true;
    }
    var ativos = GS.Catalogo.ativos(est).slice().sort(function (a, b) { return a.nome.toLowerCase() < b.nome.toLowerCase() ? -1 : 1; });
    var servTexto = promo ? GS.Promocoes.aplicar(ativos, [promo], new Date(new Date(promo.inicio).getTime() + 1000)) : GS.Promocoes.aplicar(ativos, est.promocoes || [], store.agora());
    var bloco = blocoTexto(function (canal) { return GS.Promocoes.textoDivulgacao({ promo: promo, servicos: servTexto, canal: canal, link: P.linkSite(), agora: store.agora() }); });
    function compartilhar() {
      var texto = bloco.texto();
      // copia antes: alguns aplicativos (status do WhatsApp) descartam o texto que vem junto com a imagem
      return copiar(texto).then(function (copiou) {
        return new Promise(function (ok) {
          comBlob(function (b) {
            var arquivo = b && root.File ? new root.File([b], nomeArquivo, { type: 'image/png' }) : null;
            var nav = root.navigator;
            if (arquivo && nav.canShare && nav.canShare({ files: [arquivo] })) {
              nav.share({ files: [arquivo], text: texto, title: 'Tabela de preços — Barbearia do Ramon' }).then(function () { if (copiou) UI.aviso('O texto também ficou copiado, caso o aplicativo não o mostre.', 'ok'); ok(true); }, function () { ok(false); });
            } else { baixar(); UI.aviso(copiou ? 'Imagem salva e texto copiado: é só postar e colar a legenda.' : 'Imagem salva no aparelho para você enviar.', 'ok'); ok(true); }
          });
        });
      });
    }
    UI.dialogo(promo ? 'Tabela: ' + promo.titulo : 'Tabela de preços de hoje', h('div.tabela-dialogo',
      h('p.muted.pequeno', 'Imagem e texto prontos para o status do WhatsApp, grupos e Instagram. Os preços são os mesmos do site: mudou no painel, é só gerar de novo.'),
      canvas, bloco.el), [
      { texto: 'Voltar', classe: 'btn-sec' },
      { texto: 'Baixar imagem', classe: 'btn-sec', aoClicar: function () { baixar(); return false; } },
      { texto: 'Compartilhar', classe: 'btn-prim', aoClicar: function () { return compartilhar(); } }
    ]);
  };
})(window);
