/* Barbearia do Ramon — site público.
 * Modo "api": lê configuração e horários livres do servidor (sem dados pessoais) e envia pedidos de agendamento.
 * Modo "demo": usa os dados fictícios guardados no navegador (mesmo estado do painel de demonstração). */
(function (root) {
  'use strict';
  var GS = root.GS, U = GS.Util, UI = GS.UI, h = UI.h;
  var doc = root.document;
  var modoApi = GS.MODO === 'api';

  var store = modoApi ? GS.criarStorePublico() : GS.criarStore();
  var escolha = { servicoIds: [], data: null, hora: null };
  var rasc = { nome: '', obs: '' }; // o que foi digitado não se perde ao trocar de dia/horário
  var chaveEnvio = null;            // identifica este pedido: reenviar depois de uma falha de rede não duplica
  var enviado = null;               // último pedido enviado nesta sessão (para mostrar confirmação)
  var enviando = false;
  var ACOMP_CHAVE = 'barbeariaramon.acompanhamentos.v1';
  var acompanhamentos = [];

  function lerAcompanhamentos() { try { var x = JSON.parse(root.localStorage.getItem(ACOMP_CHAVE) || '[]'); acompanhamentos = Array.isArray(x) ? x.filter(function (a) { return a && typeof a.token === 'string'; }) : []; } catch (e) { acompanhamentos = []; } }
  function gravarAcompanhamentos() { try { root.localStorage.setItem(ACOMP_CHAVE, JSON.stringify(acompanhamentos.slice(-10))); } catch (e) { /* segue só nesta aba */ } }
  function guardarAgendamento(token, a) {
    acompanhamentos = acompanhamentos.filter(function (x) { return x.token !== token; });
    acompanhamentos.push({ tipo: 'agendamento', token: token, data: a.data, hora: a.hora, status: a.status, rotulo: 'Aguardando confirmação' });
    gravarAcompanhamentos();
  }
  function importarLinkAcompanhamento() {
    var m = /^#acompanhar=([A-Za-z0-9_-]{24,64})$/.exec(root.location.hash || '');
    if (!m) return;
    if (!acompanhamentos.some(function (x) { return x.token === m[1]; })) acompanhamentos.push({ tipo: 'agendamento', token: m[1], rotulo: 'Carregando…' });
    gravarAcompanhamentos(); root.history.replaceState(null, '', root.location.pathname + '#agendar');
  }
  lerAcompanhamentos(); importarLinkAcompanhamento();

  // elementos exclusivos da demonstração somem quando o site roda conectado ao servidor
  Array.prototype.forEach.call(doc.querySelectorAll('[data-so-demo]'), function (e) { e.hidden = modoApi; });
  Array.prototype.forEach.call(doc.querySelectorAll('[data-so-api]'), function (e) { e.hidden = !modoApi; });

  function whatsappHref(est) {
    return est.config.whatsapp ? 'https://wa.me/' + est.config.whatsapp : null;
  }
  function instagramHref(est) { return /^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._]+\/?$/.test(est.config.instagram || '') ? est.config.instagram : null; }

  function atualizarAcompanhamentos() {
    if (!modoApi || !store.acompanharAgendamento) return Promise.resolve();
    return Promise.all(acompanhamentos.filter(function (a) { return a.tipo === 'agendamento'; }).map(function (a) {
      return store.acompanharAgendamento(a.token).then(function (r) { if (r.ok) Object.assign(a, r.acompanhamento); else if (r.status === 404) a.invalido = true; });
    })).then(function () { acompanhamentos = acompanhamentos.filter(function (a) { return !a.invalido; }); gravarAcompanhamentos(); renderOpcoes(store.estado()); });
  }
  function abrirAcompanhamento(a) {
    var linhas = [h('p', h('strong', a.rotulo || 'Consultando…'))];
    if (a.data) linhas.push(h('p', U.dataBRCurta(a.data) + ' às ' + a.hora));
    if (a.servicoNome) linhas.push(h('p.muted', a.servicoNome + (a.duracaoMin ? ' · ' + a.duracaoMin + ' min' : '')));
    linhas.push(h('p.muted.pequeno', 'Este acompanhamento é privado e só abre com a chave salva neste navegador ou no seu link.'));
    UI.dialogo('Meu atendimento', h('div', linhas), [
      { texto: 'Remover deste aparelho', classe: 'btn-sec', aoClicar: function () { acompanhamentos = acompanhamentos.filter(function (x) { return x.token !== a.token; }); gravarAcompanhamentos(); renderOpcoes(store.estado()); } },
      { texto: 'Fechar', classe: 'btn-sec' },
      { texto: 'Atualizar', classe: 'btn-prim', aoClicar: function () { return atualizarAcompanhamentos(); } }
    ]);
  }

  function opcao(classe, icone, titulo, desc, href, aoClicar) {
    return h('a.opcao.' + classe, { href: href || '#', onclick: aoClicar, target: href && /^https/.test(href) ? '_blank' : null, rel: href && /^https/.test(href) ? 'noopener noreferrer' : null },
      GS.icone(icone), h('span', h('strong', titulo), h('span.desc', desc)), h('span.seta', { 'aria-hidden': 'true' }, '›'));
  }

  /** Cartão de destaque da abertura: título, frase curta e a ação (a página inteira do cartão é o link). */
  function cartaoAbertura(classe, icone, titulo, desc, acao, href) {
    return h('a.opcao.' + classe, { href: href }, GS.icone(icone),
      h('span.opcao-texto', h('strong', titulo), h('span.desc', desc)),
      h('span.cta', acao, h('span.seta', { 'aria-hidden': 'true' }, ' ›')));
  }

  function renderOpcoes(est) {
    var wa = whatsappHref(est);
    var ig = instagramHref(est);
    var agenda = !!est.config.agendamentoAtivo;
    var itens = [cartaoAbertura('vermelho', 'pessoas', 'Atendimento por chegada', 'Veja a espera e solicite entrada na fila.', 'Ver a espera', '#atendimento')];
    // agendamentos fechados pelo Ramon: o cartão não aparece e o de chegada ocupa o lugar dele
    if (agenda) itens.push(cartaoAbertura('azul', 'calendario', 'Agendar horário', 'Escolha um horário disponível.', 'Escolher horário', '#agendar'));
    var caixa = doc.getElementById('opcoes');
    caixa.className = 'opcoes ' + (agenda ? 'dois' : 'um');
    UI.montar(caixa, itens);
    var sub = doc.getElementById('hero-sub');
    if (sub) sub.textContent = agenda ? 'Peça sua vez na fila ou reserve um horário.' : 'Veja a espera e peça sua vez.';
    // sem número configurado, o público não vê botão quebrado: a pendência aparece só no painel
    var extras = [];
    var ativo = acompanhamentos.slice().reverse().find(function (a) { return !a.encerrado; });
    if (!ativo && fila && fila.token && (!fila.minha || ['concluido', 'desistente'].indexOf(fila.minha.estado) < 0)) ativo = { tipo: 'fila', rotulo: fila.minha ? fila.minha.rotulo : 'Carregando…' };
    // 1) acompanhamento: cartão PRÓPRIO, com data, horário e situação (texto longo precisa de um retângulo que cresça, não de uma pílula)
    if (ativo) {
      var quando = ativo.data ? h('span.acomp-quando', U.dataBRCurta(ativo.data) + ' às ' + ativo.hora) : null;
      extras.push(h('a.opcao.branco.acomp-card', { href: ativo.tipo === 'fila' ? '#fila' : '#', onclick: ativo.tipo === 'fila' ? null : function (ev) { ev.preventDefault(); abrirAcompanhamento(ativo); } },
        GS.icone('calendario'),
        h('span.opcao-texto', h('strong', 'Acompanhar meu atendimento'), h('span.acomp-meta', quando, h('span.acomp-situacao', ativo.rotulo || 'Consultando…'))),
        h('span.seta', { 'aria-hidden': 'true' }, '›')));
    }
    // 2) canais sociais: botões compactos abaixo, com os mesmos vidros (verde e multicolorido) do cartão de Contato
    function botaoSocial(classe, href, icone, titulo) {
      return h('a.contato-card.contato-compacto.' + classe, { href: href, target: '_blank', rel: 'noopener noreferrer' },
        GS.icone(icone), h('span.contato-texto', h('strong', titulo)), h('span.so-leitor', ' (abre em outra aba)'));
    }
    var sociais = [];
    if (wa) sociais.push(botaoSocial('contato-whatsapp', wa, 'whatsapp', 'WhatsApp'));
    if (ig) sociais.push(botaoSocial('contato-instagram', ig, 'instagram', 'Instagram'));
    if (sociais.length) extras.push(h('div.hero-sociais' + (sociais.length === 1 ? '.um' : ''), sociais));
    UI.montar(doc.getElementById('hero-whats'), extras);
  }

  function renderContato(est) {
    var wa = whatsappHref(est);
    var ig = instagramHref(est);
    doc.getElementById('contato').hidden = !(wa || ig);
    doc.getElementById('nav-contato').hidden = !(wa || ig);
    if (!(wa || ig)) return;
    // dois cartões de mesma dimensão; com um só canal, ele ocupa a largura (limitada) e fica centralizado
    function cartaoContato(classe, href, icone, titulo, sub) {
      return h('a.contato-card.' + classe, { href: href, target: '_blank', rel: 'noopener noreferrer' },
        GS.icone(icone), h('span.contato-texto', h('strong', titulo), h('small', sub)), h('span.so-leitor', ' (abre em outra aba)'));
    }
    UI.montar(doc.getElementById('contato-corpo'),
      h('p', 'Fale com o Ramon ou acompanhe a barbearia.'),
      h('div.contato-cards' + (wa && ig ? '.dois' : ''),
        wa ? cartaoContato('contato-whatsapp', wa, 'whatsapp', 'WhatsApp', 'Chamar agora') : null,
        ig ? cartaoContato('contato-instagram', ig, 'instagram', 'Instagram', 'Ver o perfil') : null));
  }

  function rotuloDia(data) {
    var hoje = U.isoData(store.agora());
    var p = data.split('-');
    var dm = p[2] + '/' + p[1];
    if (data === hoje) return 'Hoje, ' + dm;
    if (data === U.somaDias(hoje, 1)) return 'Amanhã, ' + dm;
    return U.dataBRCurta(data);
  }

  /** 'R$ 40,00 · 30 min', com o preço normal quando há promoção ('R$ 40,00 (era R$ 45,00) · 30 min'). */
  function precoDur(x) {
    return U.brl(x.precoCentavos) + (x.precoNormalCentavos > x.precoCentavos ? ' (era ' + U.brl(x.precoNormalCentavos) + ')' : '') + ' · ' + x.duracaoMin + ' min';
  }

  /* ---------- promoções e avisos do Ramon (o servidor decide o que vale; a tela só mostra) ---------- */
  function promocoesAtivas(est) {
    if (modoApi) return (est.promocoesAtivas || []).filter(function (p) { return new Date(p.fim) > store.agora(); });
    return GS.Promocoes ? GS.Promocoes.ativas(est.promocoes || [], store.agora()).filter(function (p) {
      return (p.itens || []).some(function (i) { return (est.servicos || []).some(function (s) { return s.id === i.servicoId && s.ativo; }); });
    }) : [];
  }
  function avisosAtivos(est) {
    if (modoApi) return (est.avisosAtivos || []).filter(function (a) { return !a.fim || new Date(a.fim) > store.agora(); });
    return GS.Promocoes ? GS.Promocoes.avisosAtivos(est.avisos || [], store.agora()).slice(0, 3) : [];
  }
  var contadorPromo = null;
  function renderPromocoes(est) {
    var cx = doc.getElementById('avisos-barbearia');
    if (!cx) return;
    var avs = avisosAtivos(est), prs = promocoesAtivas(est);
    var rel = prs.filter(function (p) { return p.relampago; })[0];
    var txt = h('span.contador');
    // um quadro só, com a faixa da marca: primeiro as promoções, depois os recados
    var linhasPromo = prs.slice(0, 2).map(function (p) {
      return h('div.mural-promo' + (p.relampago ? '.relampago' : ''),
        /relâmpago|promo/i.test(p.titulo) ? null : h('span.mural-rotulo', p.relampago ? 'Relâmpago' : 'Promoção'), // sem repetir o que o nome já diz
        h('strong.mural-titulo', p.titulo),
        p.relampago ? h('span.mural-info', 'Termina em ', txt) : h('span.mural-info', 'Até ' + GS.Promocoes.validade(p, store.agora())));
    });
    var linhasAviso = avs.map(function (a) { return h('p.mural-aviso.' + (a.estilo || 'info'), a.estilo === 'alerta' ? { role: 'alert' } : {}, a.texto); });
    var partes = linhasPromo.length || linhasAviso.length ? [h('div.mural', { role: 'note', 'aria-label': 'Recados da barbearia' },
      linhasPromo, linhasAviso, linhasPromo.length ? h('a.mural-link', { href: '#precos' }, 'Ver preços') : null)] : [];
    cx.hidden = !partes.length;
    // assinatura sem o contador (o contador é atualizado no lugar): nada pisca nem perde o foco a cada atualização
    var assin = partes.map(function (n) { return n.textContent; }).join('|') + '|' + (rel ? rel.fim : '');
    if (cx.getAttribute('data-assinatura') === assin) return;
    cx.setAttribute('data-assinatura', assin);
    UI.montar.apply(null, [cx].concat(partes));
    root.clearInterval(contadorPromo); contadorPromo = null;
    if (rel) {
      var tic = function () {
        txt.textContent = GS.Promocoes.falta(rel.fim, store.agora());
        if (new Date(rel.fim) <= store.agora()) { root.clearInterval(contadorPromo); contadorPromo = null; if (modoApi) store.recarregar(); else render(true); }
      };
      tic();
      contadorPromo = root.setInterval(tic, 20000);
    }
  }
  function renderPrecos(est) {
    var sec = doc.getElementById('precos'), nav = doc.getElementById('nav-precos');
    if (!sec) return;
    var servs = servicosAtivos(est);
    sec.hidden = !servs.length; if (nav) nav.hidden = !servs.length;
    if (!servs.length) return;
    var prs = promocoesAtivas(est);
    UI.montar(doc.getElementById('precos-corpo'),
      prs.length ? h('p.muted', 'Preços promocionais já aplicados. Fora do período da promoção, vale o preço normal.') : null,
      h('ul.tabela-site', servs.map(function (x) {
        var promo = x.precoNormalCentavos && x.precoNormalCentavos !== x.precoCentavos;
        return h('li', h('span.nome', x.nome, h('small', promo && x.promocao ? h('span.selo-promo', x.promocao.relampago ? 'Relâmpago' : x.promocao.titulo) : null, h('span.dur', x.duracaoMin + ' min'), x.descricao ? ' · ' + x.descricao : '')),
          h('span.valor' + (promo && x.precoCentavos < x.precoNormalCentavos ? '.promo' : ''), promo && x.precoCentavos < x.precoNormalCentavos ? h('span.preco-antigo', U.brl(x.precoNormalCentavos)) : null, U.brl(x.precoCentavos)));
      })));
  }

  function ficha(texto, sub, pressionado, aoClicar) {
    return h('button.ficha', { type: 'button', 'aria-pressed': pressionado ? 'true' : 'false', onclick: aoClicar }, texto, sub ? h('small', sub) : null);
  }

  /** Aviso discreto no topo quando as informações não puderam ser carregadas (rede ou servidor). */
  function renderAviso() {
    var el = doc.getElementById('aviso-site');
    if (!el) return;
    var v = modoApi ? store.situacao() : null;
    if (!v || !v.erro) { el.hidden = true; UI.limpar(el); return; }
    el.hidden = false;
    UI.montar(el, h('span', v.erro), ' ', h('button.btn.btn-sec.btn-peq', { type: 'button', onclick: function () { store.recarregar(); } }, 'Tentar novamente'));
  }

  function servicosAtivos(est) {
    // mesma ordem (alfabética) no modo conectado e na demonstração. Conectado: o servidor já manda o preço que vale agora;
    // demonstração: aplica aqui as promoções guardadas no navegador, com a mesma regra (js/domain/promocoes.js).
    var lista = (est.servicos || []).filter(function (x) { return x.ativo !== false; });
    if (!modoApi && GS.Promocoes && (est.promocoes || []).length) lista = GS.Promocoes.aplicar(lista, est.promocoes, store.agora());
    return lista.sort(function (a, b) { return a.nome.toLowerCase() < b.nome.toLowerCase() ? -1 : a.nome.toLowerCase() > b.nome.toLowerCase() ? 1 : 0; });
  }

  function selecionados(servs, ids) { return (ids || []).map(function (id) { return servs.filter(function (s) { return s.id === id; })[0]; }).filter(Boolean); }
  function totais(itens) { return { precoCentavos: itens.reduce(function (n, s) { return n + s.precoCentavos; }, 0), duracaoMin: itens.reduce(function (n, s) { return n + s.duracaoMin; }, 0) }; }
  function resumoServicos(itens) {
    var t = totais(itens);
    return h('div.resumo-servico', { role: 'status' }, h('strong', itens.map(function (s) { return s.nome; }).join(' + ')), ' — ' + U.brl(t.precoCentavos) + ' · ' + t.duracaoMin + ' min');
  }

  function renderAgendar(est) {
    var secao = doc.getElementById('agendar');
    var nav = doc.getElementById('nav-agendar');
    var ativo = est.config.agendamentoAtivo;
    secao.hidden = !ativo;
    nav.hidden = !ativo;
    if (!ativo) { escolha = { servicoIds: [], data: null, hora: null }; return; }

    var corpo = doc.getElementById('agendar-corpo');

    if (enviado) {
      UI.montar(corpo, h('div.sucesso', { role: 'status' },
        h('strong', modoApi ? 'Pedido enviado!' : 'Pedido recebido (demonstração).'),
        h('p', enviado.nome + ', ' + rotuloDia(enviado.data) + ' às ' + enviado.hora + '. O horário fica aguardando confirmação do Ramon.'),
        enviado.servico ? h('p', enviado.servico.nome + ' — ' + U.brl(enviado.servico.precoCentavos)) : null,
        modoApi && enviado.link ? h('p', h('a.btn.btn-sec', { href: enviado.link }, 'Acompanhar meu atendimento')) : null,
        modoApi && enviado.link ? h('p.muted.pequeno', 'Guarde este link para recuperar o acompanhamento em outro aparelho. Ele funciona como uma chave privada.') : h('p.muted.pequeno', modoApi ? 'Para combinar qualquer mudança, fale com o Ramon.' : 'Nenhuma mensagem foi enviada. O pedido aparece no painel, em Agenda.'),
        h('button.btn.btn-sec', { type: 'button', onclick: function () { enviado = null; render(); } }, 'Fazer outro pedido')));
      return;
    }

    // 1º o serviço (quando o Ramon cadastrou serviços): ele define a duração e, portanto, quais horários cabem
    var servs = servicosAtivos(est);
    var temServicos = servs.length > 0;
    escolha.servicoIds = escolha.servicoIds.filter(function (id) { return servs.some(function (x) { return x.id === id; }); });
    var escolhidos = selecionados(servs, escolha.servicoIds);
    var partes = [];
    if (temServicos) {
      partes.push(h('div.passo', '1. Escolha um ou mais serviços'),
        h('div.fichas', servs.map(function (x) {
          return ficha(x.nome, precoDur(x), escolha.servicoIds.indexOf(x.id) >= 0, function () {
            var i = escolha.servicoIds.indexOf(x.id);
            if (i >= 0) escolha.servicoIds.splice(i, 1); else escolha.servicoIds.push(x.id);
            escolha.data = null; escolha.hora = null; render();
          });
        })), escolhidos.length ? resumoServicos(escolhidos) : h('p.muted.pequeno', 'Você pode marcar mais de um serviço.'));
      if (!escolhidos.length) { UI.montar.apply(null, [corpo].concat(partes)); return; }
    }
    var desloc = temServicos ? 1 : 0;

    var v = store.vagas(escolha.servicoIds);
    if (v.indisponivel) {
      escolha = { servicoIds: [], data: null, hora: null };
      if (modoApi) store.recarregar();
      UI.montar(corpo, h('p', v.erro));
      return;
    }
    if (v.carregando && !v.carregado) { UI.montar.apply(null, [corpo].concat(partes, [h('p.muted', { role: 'status' }, 'Carregando horários…')])); return; }
    if (v.erro && !v.carregado) {
      UI.montar.apply(null, [corpo].concat(partes, [h('p', v.erro), h('button.btn.btn-sec', { type: 'button', onclick: function () { store.recarregar(); } }, 'Tentar novamente')]));
      return;
    }
    var datas = v.datas;
    if (!datas.length) {
      UI.montar.apply(null, [corpo].concat(partes, [h('p', temServicos ? 'Não há horários livres para este serviço nos próximos dias. O atendimento por chegada continua normal.' : 'Não há horários livres nos próximos dias. O atendimento por chegada continua normal.')]));
      return;
    }
    if (!escolha.data || !datas.some(function (d) { return d.data === escolha.data; })) { escolha.data = null; escolha.hora = null; }

    partes.push(h('div.passo', (1 + desloc) + '. Escolha o dia'),
      h('div.fichas', datas.map(function (d) {
        var n = d.livres.length;
        return ficha(rotuloDia(d.data), n + (n === 1 ? ' horário' : ' horários'), escolha.data === d.data, function () {
          escolha.data = d.data; escolha.hora = null; render();
        });
      })));

    if (escolha.data) {
      var dia = datas.filter(function (d) { return d.data === escolha.data; })[0];
      partes.push(h('div.passo', (2 + desloc) + '. Escolha o horário'),
        h('div.fichas', dia.livres.map(function (hora) {
          return ficha(hora, null, escolha.hora === hora, function () { escolha.hora = hora; render(); });
        })));
    }

    if (escolha.data && escolha.hora) {
      var nome = h('input', { type: 'text', maxlength: '60', required: true, autocomplete: 'off', placeholder: modoApi ? 'Seu nome ou apelido' : 'Ex.: Cliente Teste' });
      var obs = h('textarea', { maxlength: '140', placeholder: 'Opcional' });
      nome.value = rasc.nome; obs.value = rasc.obs;
      nome.addEventListener('input', function () { rasc.nome = nome.value; });
      obs.addEventListener('input', function () { rasc.obs = obs.value; });
      if (!chaveEnvio) chaveEnvio = U.uid('site').replace(/[^A-Za-z0-9_-]/g, '').padEnd(16, '0').slice(0, 40);
      var armadilha = h('input', { type: 'text', name: 'contato_extra', tabindex: '-1', autocomplete: 'off' }); // invisível: só robôs preenchem
      var botao = h('button.btn.btn-azul.btn-bloco', { type: 'submit', disabled: enviando }, enviando ? 'Enviando…' : 'Pedir ' + rotuloDia(escolha.data) + ' às ' + escolha.hora);
      var form = h('form', { novalidate: true, onsubmit: function (ev) {
        ev.preventDefault();
        if (enviando) return; // duplo toque
        enviando = true; botao.disabled = true; botao.textContent = 'Enviando…';
        // só o serviço escolhido vai no pedido: preço e duração são os do catálogo, definidos pelo servidor
        var pedido = { origem: 'site', nome: nome.value, data: escolha.data, hora: escolha.hora, obs: obs.value, chave: chaveEnvio, contatoExtra: armadilha.value, servicoIds: escolha.servicoIds.slice() };
        var fim = function (r) {
          enviando = false;
          if (UI.resultado(r)) {
            rasc = { nome: '', obs: '' }; chaveEnvio = null;
            var a = r.agendamento;
            var sv = a.servico || (a.servicoNome ? { nome: a.servicoNome, precoCentavos: a.precoCentavos } : null);
            enviado = { nome: a.nome, data: a.data, hora: a.hora, servico: sv };
            if (modoApi && r.acompanhamentoToken) {
              guardarAgendamento(r.acompanhamentoToken, a);
              enviado.link = root.location.origin + root.location.pathname + '#acompanhar=' + r.acompanhamentoToken;
              atualizarAcompanhamentos();
            }
            escolha = { servicoIds: [], data: null, hora: null };
          } else if (r && r.codigo === 'site_temporariamente_indisponivel') { store.recarregar(); } // o site foi suspenso durante o uso: nada foi enviado; a configuração é relida e a tela passa a mostrar a suspensão
          else if (r && r.codigo === 'horario_indisponivel') { chaveEnvio = null; escolha.hora = null; store.recarregar(); } // outra pessoa pegou o horário
          else if (r && (r.codigo === 'servico_indisponivel' || r.codigo === 'servico_obrigatorio' || r.codigo === 'nao_encontrado')) { chaveEnvio = null; escolha = { servicoIds: [], data: null, hora: null }; store.recarregar(); } // serviço mudou no catálogo
          render();
        };
        var r = store.criarAgendamento(pedido);
        if (r && typeof r.then === 'function') r.then(fim); else fim(r);
      } },
        h('div.passo', (3 + desloc) + '. Seus dados'),
        escolhidos.length ? resumoServicos(escolhidos) : null,
        h('div.agendar-aviso', modoApi ? 'Informe só seu nome ou apelido: não precisamos de outros dados.' : 'Demonstração: use um nome fictício. Não informe dados pessoais reais.'),
        UI.campo('Nome ou apelido', nome),
        UI.campo('Observação', obs, modoApi ? 'Opcional. Não informe dados pessoais ou de saúde.' : null),
        h('div.cx-extra', { 'aria-hidden': 'true' }, armadilha),
        botao);
      partes.push(form);
      if (modoApi && store.prepararDesafio) store.prepararDesafio(); // começa a resolver o desafio enquanto a pessoa preenche
    }
    UI.montar.apply(null, [corpo].concat(partes));
  }

  /* ------------------------------ fila e espera ------------------------------
   * Consultar a espera NÃO reserva posição. Ler o QR Code NÃO comprova presença: o pedido só vira posição quando o Ramon confirmar.
   * O público só vê números agregados e a própria posição, nunca nomes de outros clientes. A estimativa é sempre uma faixa. */
  var FILA_CHAVE = modoApi ? 'barbeariaramon.fila.v1' : 'barbeariaramon.fila.demo.v1';
  var fila = { servicoIds: [], servicosVersao: null, servicoNomes: [], aviso: null, codigo: null, nome: '', token: null, tokenEnvio: null, minha: null, enviando: false, erro: null, erroMinha: null };
  // a escolha do serviço sobrevive a recarregar a página e à navegação pelo QR Code (guardada neste navegador por 12 h)
  var SEL_CHAVE = modoApi ? 'barbeariaramon.fila.servico.v1' : 'barbeariaramon.fila.servico.demo.v1';
  function lerSelecao() {
    try {
      var j = JSON.parse(root.localStorage.getItem(SEL_CHAVE) || 'null');
      if (j && Date.now() - j.em < 12 * 3600 * 1000) {
        fila.servicoIds = Array.isArray(j.ids) ? j.ids.map(String) : (typeof j.id === 'string' ? [j.id] : []);
        fila.servicosVersao = j.versao || null; fila.servicoNomes = Array.isArray(j.nomes) ? j.nomes : (j.nome ? [j.nome] : []);
      }
    } catch (e) { /* ok */ }
  }
  function gravarSelecao() {
    try {
      if (fila.servicoIds.length) root.localStorage.setItem(SEL_CHAVE, JSON.stringify({ ids: fila.servicoIds, versao: fila.servicosVersao, nomes: fila.servicoNomes, em: Date.now() }));
      else root.localStorage.removeItem(SEL_CHAVE);
    } catch (e) { /* sem armazenamento: segue em memória */ }
  }
  lerSelecao();
  function lerTokenFila() { try { var j = JSON.parse(root.localStorage.getItem(FILA_CHAVE) || 'null'); return j && typeof j.token === 'string' ? j.token : null; } catch (e) { return null; } }
  function gravarTokenFila(t) { try { if (t) root.localStorage.setItem(FILA_CHAVE, JSON.stringify({ token: t })); else root.localStorage.removeItem(FILA_CHAVE); } catch (e) { /* sem armazenamento: segue em memória */ } }
  // o QR Code leva ao site com ?fila=CÓDIGO: guarda só nesta aba e tira da barra de endereço
  (function () {
    try {
      var q = new root.URLSearchParams(root.location.search).get('fila');
      if (q && /^[A-Za-z0-9_-]{8,64}$/.test(q)) {
        fila.codigo = q;
        try { root.sessionStorage.setItem('barbeariaramon.fila.codigo', q); } catch (e) { /* ok */ }
        root.history.replaceState(null, '', root.location.pathname + '#fila');
      } else {
        try { fila.codigo = root.sessionStorage.getItem('barbeariaramon.fila.codigo'); } catch (e) { /* ok */ }
      }
    } catch (e) { /* ok */ }
    fila.token = lerTokenFila();
  })();

  function renderF(forcar) { renderFila(store.estado(), forcar === true); }

  function dadosFila() {
    if (modoApi) return store.fila(fila.servicoIds);
    var v = store.filaPublica(fila.servicoIds);
    return v.ok === false ? { carregando: false, carregado: true, erro: v.erro, dados: null, indisponivel: true } : { carregando: false, carregado: true, erro: null, dados: v };
  }

  function atualizarMinhaFila() {
    if (!fila.token) return;
    if (!modoApi) { fila.minha = store.filaMinha(fila.token); if (!fila.minha) { fila.token = null; gravarTokenFila(null); } renderF(false); return; }
    store.filaMinha(fila.token).then(function (r) {
      if (r.ok) { fila.minha = r.minha; fila.erroMinha = null; }
      else if (r.status === 404) { fila.token = null; fila.minha = null; gravarTokenFila(null); }
      else fila.erroMinha = 'Sem conexão: a posição mostrada pode estar desatualizada.';
      renderF(true);
      renderOpcoes(store.estado()); // o cartão "Acompanhar meu atendimento" do topo mostra a situação atual da fila
    });
  }

  function horaDe(iso) { var d = new Date(iso); return U.horaAgora(d); }

  function blocoMinhaFila() {
    var m = fila.minha;
    var partes = [h('h3.fila-minha-titulo', 'Seu lugar'), h('p.fila-estado', h('strong', m.rotulo))];
    if (m.servico) partes.push(h('p.muted.pequeno', m.servico.nome + ' · ' + U.brl(m.servico.precoCentavos)));
    if (m.estado === 'aguardando_confirmacao') {
      partes.push(h('p', 'Você ainda não está na fila. Procure o Ramon para confirmar sua presença.'));
    } else if (m.estado === 'na_fila') {
      var f = m.pessoasNaFrente;
      partes.push(h('p.fila-posicao', 'Sua posição: ' + m.posicao + (f ? ' (' + f + (f === 1 ? ' pessoa' : ' pessoas') + ' na frente' : ' (você é o próximo') + (m.emAtendimento ? ', além do atendimento em andamento' : '') + ')'),
        h('p.muted.pequeno', 'A posição pode mudar: chegadas, desistências e agendamentos confirmados alteram a fila.'));
      partes.push(GS.filaBloco(m, { rotulo: 'Tempo de espera: ' }));
    } else if (m.estado === 'em_atendimento') {
      partes.push(h('p', 'É a sua vez: seu atendimento está em andamento.'));
    } else if (m.estado === 'concluido') {
      partes.push(h('p', 'Atendimento concluído. Obrigado pela visita!'));
    } else {
      partes.push(h('p', 'Esta solicitação foi encerrada.'));
    }
    if (fila.erroMinha) partes.push(h('div.fila-alerta', { role: 'alert' }, fila.erroMinha));
    partes.push(h('p.muted.pequeno', 'Atualizado às ' + horaDe(m.atualizadoEm) + '. A tela atualiza sozinha.'));
    var acoes = [];
    if (m.estado === 'aguardando_confirmacao' || m.estado === 'na_fila') {
      acoes.push(h('button.btn.btn-sec', { type: 'button', onclick: function () {
        UI.confirmar('Desistir da fila', 'Você sai da fila e perde a posição. Deseja desistir?', 'Desistir', function () {
          var fim = function (r) { var ok = UI.resultado(r, 'Você saiu da fila.'); if (ok) { if (r.minha) fila.minha = r.minha; else atualizarMinhaFila(); } renderF(true); return ok; };
          if (!modoApi) { return fim(store.filaDesistir(fila.minha && fila.token)) ; }
          return store.filaDesistir(fila.token).then(fim);
        }, true);
      } }, 'Desistir da fila'));
    } else {
      acoes.push(h('button.btn.btn-sec', { type: 'button', onclick: function () { fila.token = null; fila.minha = null; gravarTokenFila(null); renderOpcoes(store.estado()); renderF(true); } }, 'Fechar'));
    }
    acoes.push(h('button.btn.btn-sec', { type: 'button', onclick: function () { atualizarMinhaFila(); } }, 'Atualizar agora'));
    partes.push(h('div.acoes', acoes));
    return h('div.fila-minha', { role: 'region', 'aria-label': 'Seu lugar na fila' }, partes);
  }

  var fichaFila = function (x) {
    var el = ficha(x.nome, precoDur(x), fila.servicoIds.indexOf(x.id) >= 0, function () { escolherServico(x); });
    el.setAttribute('data-foco', 'f-' + x.id);
    return el;
  };
  var versaoDe = function (x) { return x.versao || GS.Catalogo.versao(x); };
  var descServico = function (x) { return x.nome + ' — ' + precoDur(x); };

  /** Marca ou desmarca um serviço. Preço e duração continuam sendo validados pelo servidor. */
  function escolherServico(x) {
    fila.aviso = null; fila.erro = null;
    if (x) {
      var i = fila.servicoIds.indexOf(x.id);
      if (i >= 0) fila.servicoIds.splice(i, 1); else fila.servicoIds.push(x.id);
    } else fila.servicoIds = [];
    var atuais = selecionados(servicosAtivos(store.estado()), fila.servicoIds);
    fila.servicoNomes = atuais.map(function (s) { return s.nome; });
    fila.servicosVersao = atuais.length ? atuais.map(versaoDe).join('.') : null;
    gravarSelecao();
    renderF(true);
  }

  /** Confere a escolha com o catálogo ATUAL: serviço desativado some da escolha (com aviso); serviço alterado exige nova confirmação. */
  function conferirSelecao(servs) {
    if (!fila.servicoIds.length) return;
    if (modoApi && !store.situacao().carregado) return; // catálogo ainda não chegou: não decide nada
    var atuais = selecionados(servs, fila.servicoIds);
    if (atuais.length !== fila.servicoIds.length) {
      fila.aviso = { tipo: 'indisponivel', texto: 'Um dos serviços escolhidos não está mais disponível. Faça sua seleção novamente.' };
      fila.servicoIds = []; fila.servicosVersao = null; fila.servicoNomes = []; gravarSelecao();
      return;
    }
    fila.servicoNomes = atuais.map(function (s) { return s.nome; });
    var novaVersao = atuais.map(versaoDe).join('.');
    if (fila.servicosVersao && novaVersao !== fila.servicosVersao && !(fila.aviso && fila.aviso.tipo === 'alterado')) {
      var t = totais(atuais);
      fila.aviso = { tipo: 'alterado', novaVersao: novaVersao, texto: 'Um dos serviços escolhidos foi alterado pelo Ramon. O conjunto agora custa ' + U.brl(t.precoCentavos) + ' e dura ' + t.duracaoMin + ' min. Confira e confirme para continuar.' };
    }
  }

  function alertaServico() {
    if (!fila.aviso) return null;
    var partes = [h('strong', fila.aviso.tipo === 'alterado' ? 'O serviço mudou. ' : 'Serviço indisponível. '), fila.aviso.texto];
    if (fila.aviso.tipo === 'alterado') {
      partes.push(' ', h('button.btn.btn-sec.btn-peq', { type: 'button', onclick: function () { fila.servicosVersao = fila.aviso.novaVersao; fila.aviso = null; gravarSelecao(); renderF(true); } }, 'Continuar com os serviços atualizados'));
    }
    return h('div.fila-alerta', { role: 'alert' }, partes);
  }

  function formularioCheckin(servs, v) {
    var ativo = v && v.aberta;
    if (!ativo) return null; // fila fechada: renderFila mostra a explicação no lugar do formulário
    var escolhidos = selecionados(servs, fila.servicoIds);
    var faltaServico = servs.length > 0 && !escolhidos.length;
    var bloqueado = faltaServico || (fila.aviso && fila.aviso.tipo === 'alterado');

    // 1) serviços: escolha múltipla pelas fichas do passo 1. Aqui fica a confirmação do pedido (nomes, preço e duração totais) e o atalho para alterar.
    var alterar = function () {
      var corpoFila = doc.getElementById('fila-corpo');
      var alvo = corpoFila && (corpoFila.querySelector('.fichas .ficha[aria-pressed=true]') || corpoFila.querySelector('.fichas .ficha'));
      if (alvo) { try { alvo.scrollIntoView({ block: 'center' }); } catch (e) { /* ok */ } alvo.focus(); }
    };
    var resumo = escolhidos.length
      ? h('div.resumo-servico', { role: 'status' },
        h('div.resumo-linha', h('span', h('strong', escolhidos.map(function (s) { return s.nome; }).join(' + ')), ' — ' + U.brl(totais(escolhidos).precoCentavos) + ' · ' + totais(escolhidos).duracaoMin + ' min'),
          h('button.btn.btn-sec.btn-peq', { type: 'button', 'data-foco': 'alterar', 'aria-label': 'Alterar os serviços escolhidos', onclick: alterar }, 'Alterar')),
        h('div.muted.pequeno', 'O valor pode ser ajustado pelo Ramon no atendimento.'))
      : (faltaServico ? h('p.fila-servico-falta', { role: 'status' }, 'Escolha pelo menos um serviço acima para solicitar entrada.') : null);

    var nome = h('input', { type: 'text', maxlength: '60', required: true, autocomplete: 'off', placeholder: modoApi ? 'Seu nome ou apelido' : 'Ex.: Cliente Teste', 'aria-label': 'Seu nome ou apelido', 'data-foco': 'nome' });
    nome.value = fila.nome;
    nome.addEventListener('input', function () { fila.nome = nome.value; });
    var armadilha = h('input', { type: 'text', name: 'contato_extra', tabindex: '-1', autocomplete: 'off' }); // invisível: só robôs preenchem
    var botao = h('button.btn.btn-prim.btn-bloco', { type: 'submit', 'data-foco': 'enviar', disabled: fila.enviando || bloqueado }, fila.enviando ? 'Enviando…' : 'Entrar na fila');
    var erro = h('p.erro-form', { role: 'alert', hidden: !fila.erro }, fila.erro || '');
    var form = h('form.fila-form', { novalidate: true, onsubmit: function (ev) {
      ev.preventDefault();
      if (fila.enviando) return;
      if (bloqueado) { fila.erro = faltaServico ? 'Escolha pelo menos um serviço antes de pedir entrada na fila.' : 'Confirme os serviços atualizados antes de continuar.'; renderF(true); return; }
      fila.enviando = true; fila.erro = null; botao.disabled = true; botao.textContent = 'Enviando…';
      if (!fila.tokenEnvio) fila.tokenEnvio = GS.tokenSeguro(); // o mesmo código nos reenvios: nunca vira duas posições
      var token = fila.tokenEnvio;
      var fim = function (r) {
        fila.enviando = false;
        if (r && r.ok) {
          var minha = modoApi ? r.minha : store.filaMinha(r.entrada.id);
          fila.token = modoApi ? token : r.entrada.id; fila.minha = minha; fila.nome = ''; fila.tokenEnvio = null; fila.erro = null; fila.aviso = null;
          gravarTokenFila(fila.token);
          UI.aviso('Pedido enviado. Aguarde a confirmação do Ramon.', 'ok');
        } else {
          fila.erro = (r && r.erro) || 'Não foi possível enviar o pedido.';
          if (r && r.codigo === 'servico_alterado') {
            // o Ramon mudou o serviço enquanto a pessoa decidia: nada foi enviado; mostra o novo preço/duração e exige nova confirmação
            fila.tokenEnvio = null; fila.erro = null;
            fila.aviso = { tipo: 'alterado', novaVersao: (r.servicos || []).map(function (s) { return s.versao; }).join('.'), texto: 'Um dos serviços escolhidos foi alterado pelo Ramon. Confira a seleção e confirme para continuar.' };
            if (modoApi) store.recarregar();
          } else if (r && (r.codigo === 'servico_indisponivel' || r.codigo === 'nao_encontrado' || r.codigo === 'servico_obrigatorio')) {
            // serviço desativado/inexistente: nada foi enviado; a escolha é limpa e a pessoa escolhe outro
            fila.tokenEnvio = null; fila.erro = null;
            fila.aviso = { tipo: 'indisponivel', texto: r.codigo === 'servico_obrigatorio' ? 'Escolha pelo menos um serviço para pedir entrada na fila.' : 'Um dos serviços escolhidos não está mais disponível. Escolha novamente para continuar.' };
            if (r.codigo !== 'servico_obrigatorio') { fila.servicoIds = []; fila.servicosVersao = null; fila.servicoNomes = []; gravarSelecao(); }
            if (modoApi) store.recarregar();
          } else if (r && r.codigo === 'site_temporariamente_indisponivel') {
            // o site foi suspenso durante o uso: nada foi enviado; a configuração é relida e a tela passa a mostrar a suspensão
            if (modoApi) store.recarregar();
          } else if (r && (r.codigo === 'ja_solicitou' || r.codigo === 'fila_fechada' || r.codigo === 'agendamento_futuro')) fila.tokenEnvio = null;
        }
        renderF(true);
      };
      var dados = { nome: nome.value, servicoIds: fila.servicoIds.slice(), servicosVersao: fila.servicosVersao || undefined };
      if (modoApi) store.checkin(Object.assign(dados, { codigo: fila.codigo, token: token, contatoExtra: armadilha.value })).then(fim);
      else fim(store.filaSolicitar(Object.assign(dados, { chave: token })));
    } },
      h('div.passo', (servs.length ? '3' : '2') + '. Entre na fila'),
      resumo, alertaServico(),
      UI.campo('Nome ou apelido', nome), erro,
      h('div.cx-extra', { 'aria-hidden': 'true' }, armadilha), botao,
      h('details.fila-como-funciona',
        h('summary', 'Como funciona?'),
        h('p.muted.pequeno', 'Seu pedido aparece no painel. O Ramon confirma quando você estiver na barbearia; só então sua posição fica reservada.' + (modoApi ? '' : ' Demonstração: nada real é criado.'))));
    if (modoApi && store.prepararDesafio) store.prepararDesafio();
    return form;
  }

  /** Identifica o controle focado (e o cursor) para devolver o foco depois de redesenhar. */
  function memorizarFoco(corpo) {
    var el = doc.activeElement;
    if (!el || !corpo.contains(el)) return null;
    var ch = el.getAttribute && el.getAttribute('data-foco');
    if (!ch) return null;
    var pos = null;
    try { if (typeof el.selectionStart === 'number') pos = [el.selectionStart, el.selectionEnd]; } catch (e) { /* ok */ }
    return { ch: ch, pos: pos };
  }
  function restaurarFoco(corpo, mem) {
    if (!mem) return;
    var el = corpo.querySelector('[data-foco="' + mem.ch + '"]');
    if (!el || el.disabled) return;
    try { el.focus({ preventScroll: true }); if (mem.pos && typeof el.setSelectionRange === 'function') el.setSelectionRange(mem.pos[0], mem.pos[1]); } catch (e) { /* ok */ }
  }
  var HORA_RE = /Atualizado às \d\d:\d\d/g;

  /** Placa "ESTAMOS FECHADOS" no meio do cartão: o conteúdo continua à vista, mas apagado e sem uso (nem por teclado). */
  function aplicarPlaca(corpo, fechado, texto) {
    if (!corpo) return;
    var placa = null;
    for (var i = 0; i < corpo.children.length; i++) if (corpo.children[i].classList.contains('placa-fechado')) placa = corpo.children[i];
    corpo.classList.toggle('fechado', fechado);
    for (var j = 0; j < corpo.children.length; j++) {
      var el = corpo.children[j];
      if (el === placa) continue;
      if (fechado) el.setAttribute('inert', ''); else el.removeAttribute('inert');
    }
    if (!fechado) { if (placa) corpo.removeChild(placa); return; }
    if (placa && placa.getAttribute('data-texto') === texto) return;
    if (placa) corpo.removeChild(placa);
    corpo.appendChild(h('div.placa-fechado', { role: 'status', 'data-texto': texto }, h('strong', 'ESTAMOS FECHADOS'), h('span', texto)));
  }
  function funcionamento(est) { return (est.config && est.config.funcionamento) || { filaAberta: true, agendaAberta: true }; }
  function filaFechadaPorHorario(est) { return funcionamento(est).filaAberta === false || !!(fila.ultimo && fila.ultimo.fechadaPorFuncionamento); }

  function renderFila(est, forcar) {
    var corpo = doc.getElementById('fila-corpo');
    if (!corpo) return;
    aplicarPlaca(corpo, filaFechadaPorHorario(est), 'Atendimento por chegada indisponível no momento.');
    // não redesenha por baixo de quem está usando um campo (digitando, ou com a lista de serviços aberta): espera sair do campo
    var ativoEl = doc.activeElement;
    if (!forcar && corpo.contains(ativoEl) && /^(INPUT|TEXTAREA|SELECT)$/.test(ativoEl.tagName)) { fila.adiado = true; return; }
    var servs = servicosAtivos(est);
    conferirSelecao(servs);
    var d = dadosFila();
    if (d.indisponivel) { // o servidor diz que o serviço consultado não existe/está desativado
      fila.aviso = fila.aviso || { tipo: 'indisponivel', texto: 'Um dos serviços escolhidos não está mais disponível. Escolha novamente para continuar.' };
      fila.servicoIds = []; fila.servicosVersao = null; fila.servicoNomes = []; gravarSelecao();
      if (modoApi) store.recarregar();
      d = dadosFila();
    }
    var v = d.dados || null;
    if (v) fila.ultimo = v; // último retrato conhecido: o formulário não some enquanto a espera do novo serviço carrega
    // o serviço consultado mudou no servidor (preço/duração): avisa mesmo antes de pedir entrada
    if (v && v.servico && fila.servicosVersao && v.servico.versao && v.servico.versao !== fila.servicosVersao && !fila.aviso) {
      fila.aviso = { tipo: 'alterado', novaVersao: v.servico.versao, texto: 'Um dos serviços escolhidos foi alterado pelo Ramon. Confira o novo total e confirme para continuar.' };
    }
    var acompanhando = !!(fila.token && fila.minha && ['aguardando_confirmacao', 'na_fila', 'em_atendimento'].indexOf(fila.minha.estado) >= 0);
    var baseForm = v || fila.ultimo || null;
    var form = baseForm && !acompanhando ? formularioCheckin(servs, baseForm) : null;
    var partes = [];
    if (fila.token && fila.minha) partes.push(blocoMinhaFila());
    partes.push(h('div.passo', '1. Fila agora'));
    if (d.carregando && !d.carregado) partes.push(h('p.muted', { role: 'status' }, 'Carregando a espera…'));
    else if (d.erro && !d.dados) partes.push(h('p', d.erro), h('button.btn.btn-sec', { type: 'button', onclick: function () { store.atualizarFila(); } }, 'Tentar novamente'));
    else if (v) {
      partes.push(h('div.fila-status',
        h('div.fila-resumo', { role: 'status' },
          h('strong', v.fechadaPorFuncionamento ? 'Fila fechada no momento' : !v.aberta ? 'Entrada na fila pausada' : (v.naFila === 0 ? (v.emAtendimento ? 'Sem ninguém esperando' : 'Sem espera agora') : v.naFila + (v.naFila === 1 ? ' pessoa esperando' : ' pessoas esperando'))),
          v.emAtendimento ? h('span', 'Atendimento em andamento') : null),
        v.reservasHoje.length ? h('p.fila-reservas', h('strong', 'Agendamentos confirmados hoje (têm prioridade): '), v.reservasHoje.map(function (r) { return r.de + ' às ' + r.ate; }).join(' · ')) : null,
        GS.filaBloco(v, { rotulo: 'Tempo de espera: ', avisoCurto: true }),
        d.erro ? h('div.fila-alerta', { role: 'alert' }, d.erro) : null));
    }
    if (servs.length) {
      var escolhidos = selecionados(servs, fila.servicoIds);
      partes.push(h('div.passo', '2. Escolha um ou mais serviços'),
        h('div.fichas', { role: 'group', 'aria-label': 'Serviços disponíveis' }, servs.map(fichaFila)));
      // com o formulário aberto, o resumo dele confirma nome, preço e duração; sem formulário (fila fechada) a confirmação fica aqui
      if (escolhidos.length && !form) partes.push(resumoServicos(escolhidos));
    }
    if (!form && fila.aviso) partes.push(alertaServico()); // com formulário, o aviso aparece dentro dele
    // fila fechada: dá para ver serviços, preços e a situação, mas não pedir entrada, e a página explica por quê
    if (!form && !acompanhando && baseForm && !baseForm.aberta && !baseForm.fechadaPorFuncionamento) { // fechada pelo horário: a placa já explica
      partes.push(h('div.fila-fechada', { role: 'status' }, h('strong', 'A fila está fechada para pedidos agora. '),
        'Você pode consultar os serviços e os preços, mas só consegue pedir entrada quando o Ramon abrir a fila.'));
    }
    if (form) partes.push(form);

    // só redesenha se o conteúdo mudou (ignora o horário "Atualizado às"): assim o foco, a lista de serviços aberta e o toque não são interrompidos
    var assinatura = partes.map(function (n) { return n.outerHTML; }).join('') + '|' + fila.nome + '|' + fila.servicoIds.join(',');
    assinatura = assinatura.replace(HORA_RE, 'Atualizado');
    if (!forcar && assinatura === fila.assinatura) { atualizarHora(corpo, v); return; }
    fila.assinatura = assinatura; fila.adiado = false;
    var mem = memorizarFoco(corpo);
    UI.montar.apply(null, [corpo].concat(partes));
    restaurarFoco(corpo, mem);
    aplicarPlaca(corpo, filaFechadaPorHorario(est), 'Atendimento por chegada indisponível no momento.');
  }
  function atualizarHora(corpo, v) {
    if (!v) return;
    var p = corpo.querySelector('.fila-hora');
    if (p) p.textContent = 'Atualizado às ' + horaDe(v.atualizadoEm) + '.';
  }
  // ao sair de um campo, aplica o que ficou adiado
  (function () {
    var corpo = doc.getElementById('fila-corpo');
    if (corpo) corpo.addEventListener('focusout', function () { root.setTimeout(function () { if (fila.adiado && !corpo.contains(doc.activeElement)) renderF(false); }, 60); });
  })();

  function render(forcar) {
    var est = store.estado();
    renderPublicacao(est);
    renderOpcoes(est);
    renderContato(est);
    renderFila(est, forcar === true);
    renderAgendar(est);
    renderPromocoes(est);
    renderPrecos(est);
    aplicarPlaca(doc.getElementById('agendar-corpo'), !!est.config.agendamentoAtivo && funcionamento(est).agendaAberta === false, 'Agendamentos indisponíveis no momento.');
    renderAviso();
    agendarTransicao(est);
  }

  // a tela se atualiza sozinha na hora em que o funcionamento muda (o servidor continua sendo a autoridade)
  var timerTransicao = null;
  function agendarTransicao(est) {
    if (!modoApi) return;
    var s = funcionamento(est).proximaEmSeg;
    if (!s) return;
    root.clearTimeout(timerTransicao);
    timerTransicao = root.setTimeout(function () { store.recarregar(); store.atualizarFila(); }, Math.min(Math.max(s, 1) * 1000 + 1500, 600000));
  }

  function renderPublicacao(est) {
    var p = est.config.publicacao || {};
    var aviso = doc.getElementById('aviso-publicacao');
    // o cliente só fica sabendo que o app vai ficar (ou está) fora do ar: nunca o motivo
    if (!p.suspenso && !p.avisoAtivo) { if (aviso) aviso.remove(); doc.body.classList.remove('site-suspenso'); return; }
    if (!aviso) {
      aviso = h('div.aviso-publicacao', { id: 'aviso-publicacao' });
      doc.body.insertBefore(aviso, doc.body.firstChild);
    }
    aviso.setAttribute('role', p.suspenso ? 'alert' : 'status');
    if (!p.suspenso) {
      var dPub = p.suspenderEm ? new Date(p.suspenderEm) : null;
      var quando = dPub && !isNaN(dPub.getTime()) ? ' a partir de ' + dPub.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' }) : ' em breve';
      UI.montar(aviso, h('strong', 'AVISO'), h('span', 'Este app ficará temporariamente fora do ar' + quando + '.'));
      doc.body.classList.remove('site-suspenso');
      return;
    }
    UI.montar(aviso, h('strong', 'SITE TEMPORARIAMENTE INDISPONÍVEL'), h('span', 'A operação da barbearia continua preservada. Para informações, fale diretamente com a Barbearia do Ramon.'));
    doc.body.classList.add('site-suspenso');
  }

  if (modoApi) {
    store.assinar(function (motivo) { if (motivo === 'fila') renderF(false); else render(); });
    root.addEventListener('online', function () { store.recarregar(); store.atualizarFila(); atualizarMinhaFila(); atualizarAcompanhamentos(); });
    // horários mudam o tempo todo: atualiza ao voltar para a aba
    doc.addEventListener('visibilitychange', function () { if (!doc.hidden) { store.recarregar(); store.atualizarFila(); atualizarMinhaFila(); atualizarAcompanhamentos(); } });
    // a espera e o lugar na fila mudam o tempo todo: atualiza sozinho enquanto a aba está visível
    root.setInterval(function () { if (doc.hidden) return; store.atualizarFila(); atualizarMinhaFila(); atualizarAcompanhamentos(); }, 15000);
    // alterações do Ramon (fechar agora, reabrir) chegam em até 1 minuto, sem recarregar a página
    root.setInterval(function () { if (!doc.hidden) store.recarregar(); }, 60000);
    atualizarMinhaFila();
    atualizarAcompanhamentos();
    store.recarregar();
  } else {
    // demonstração: mantém o site em sincronia com o painel aberto em outra aba
    root.addEventListener('storage', function () { store.recarregar(); atualizarMinhaFila(); render(true); });
    root.setInterval(function () { if (!doc.hidden) { atualizarMinhaFila(); render(); } }, 15000);
    atualizarMinhaFila();
  }
  render();
  // pedido de agendamento em preenchimento: avisa antes de fechar a página
  root.addEventListener('beforeunload', function (e) {
    if (rasc.nome.trim() || rasc.obs.trim()) { e.preventDefault(); e.returnValue = ''; }
  });
  root.GSApp = { store: store, render: render, modo: modoApi ? 'api' : 'demo' };
  if (!modoApi) root.GSDemo = { store: store, render: render }; // apoio a testes manuais/automatizados
})(window);

