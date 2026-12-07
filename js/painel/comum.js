/* Barbearia do Ramon — painel: peças reutilizadas pelas telas. */
(function (root) {
  'use strict';
  var GS = root.GS, U = GS.Util, UI = GS.UI, h = UI.h;
  var P = (GS.Painel = GS.Painel || { vistas: {} });

  P.METODOS = [['', 'Escolha…'], ['dinheiro', 'Dinheiro'], ['pix', 'Pix'], ['cartao', 'Cartão'], ['outro', 'Outro']];
  P.METODOS_BOTOES = P.METODOS.slice(1);
  P.rotuloMetodo = function (m) { return GS.Finance.METODOS[m] || m; };

  P.ajudaNome = GS.MODO === 'api' ? 'Nome ou apelido do cliente.' : 'Nome ou apelido. Nesta demonstração, use nomes fictícios.';

  /** Valor em centavos -> texto para campo de valor ('4000' -> '40,00'). */
  P.valorEmCampo = function (centavos) {
    var v = Math.round(centavos);
    var c = v % 100;
    return Math.floor(v / 100) + ',' + (c < 10 ? '0' : '') + c;
  };

  /** Serviços ativos do catálogo, em ordem alfabética, com o preço que vale AGORA (promoção valendo muda o preço sugerido). */
  P.servicosAtivos = function (store) {
    var est = store.estado(), lista = GS.Catalogo.ativos(est);
    if (GS.Promocoes && Array.isArray(est.promocoes) && est.promocoes.length) lista = GS.Promocoes.aplicar(lista, est.promocoes, store.agora());
    return lista.slice().sort(function (a, b) { return a.nome.toLowerCase() < b.nome.toLowerCase() ? -1 : 1; });
  };

  /** 'Corte · R$ 40,00 · 30 min' */
  P.descricaoServico = function (s) {
    return s.nome + ' · ' + U.brl(s.precoCentavos) + ' · ' + s.duracaoMin + ' min';
  };

  /** Lista de opções [id, texto] com os serviços ativos (e, se informado, o serviço copiado numa reserva, mesmo desativado). */
  P.opcoesServico = function (store, extra, vazio) {
    var itens = P.servicosAtivos(store).map(function (s) { return { id: s.id, nome: s.nome, precoCentavos: s.precoCentavos, duracaoMin: s.duracaoMin }; });
    if (extra && extra.id && !itens.some(function (s) { return s.id === extra.id; })) itens.unshift(extra);
    return { itens: itens, opcoes: [['', vazio || 'Sem serviço específico']].concat(itens.map(function (s) { return [s.id, s.nome + ' — ' + U.brl(s.precoCentavos)]; })) };
  };

  /** Seletor acessível de múltiplos serviços. Cada toque marca/desmarca e o total é atualizado na hora. */
  P.seletorServicos = function (store, iniciais, aoMudar) {
    var itens = P.servicosAtivos(store).map(function (s) { return { id: s.id, nome: s.nome, precoCentavos: s.precoCentavos, duracaoMin: s.duracaoMin }; });
    (iniciais || []).forEach(function (s) { if (s && s.id && !itens.some(function (x) { return x.id === s.id; })) itens.unshift(s); });
    var ids = (iniciais || []).map(function (s) { return typeof s === 'string' ? s : (s.id || s.servicoId); }).filter(Boolean);
    var resumo = h('p.seletor-servicos-resumo.muted.pequeno');
    var botoes = [];
    function escolhidos() { return ids.map(function (id) { return itens.filter(function (s) { return s.id === id; })[0]; }).filter(Boolean); }
    function atualizar(notificar) {
      botoes.forEach(function (b) { b.setAttribute('aria-pressed', ids.indexOf(b.getAttribute('data-id')) >= 0 ? 'true' : 'false'); });
      var sel = escolhidos(), preco = sel.reduce(function (n, s) { return n + s.precoCentavos; }, 0), dur = sel.reduce(function (n, s) { return n + s.duracaoMin; }, 0);
      resumo.textContent = sel.length ? sel.length + (sel.length === 1 ? ' serviço' : ' serviços') + ' · ' + U.brl(preco) + ' · ' + dur + ' min' : 'Nenhum serviço escolhido.';
      if (aoMudar && notificar !== false) aoMudar(sel, { precoCentavos: preco, duracaoMin: dur });
    }
    botoes = itens.map(function (s) {
      return h('button.seletor-servico', { type: 'button', 'data-id': s.id, 'aria-pressed': ids.indexOf(s.id) >= 0 ? 'true' : 'false', onclick: function () {
        var i = ids.indexOf(s.id); if (i >= 0) ids.splice(i, 1); else ids.push(s.id); atualizar();
      } }, h('strong', s.nome), h('span', U.brl(s.precoCentavos) + ' · ' + s.duracaoMin + ' min'));
    });
    var el = h('div.seletor-servicos', { role: 'group', 'aria-label': 'Serviços' }, botoes, resumo);
    atualizar(false);
    return { el: el, ids: function () { return ids.slice(); }, itens: escolhidos, resumo: resumo };
  };

  P.hoje = function (store) { return U.isoData(store.agora()); };

  P.dataHora = function (iso) {
    var d = new Date(iso);
    return U.dataBR(U.isoData(d)) + ' ' + U.horaAgora(d);
  };

  /* ---- Rascunhos: o que foi digitado e ainda não foi salvo sobrevive a qualquer redesenho ---- */
  var rascunho = {};
  var base = {}; // valor salvo de cada campo, para saber o que está realmente "não salvo"
  P.rascunho = rascunho;
  P.ui = { abertas: {} }; // seções expansíveis abertas (sobrevive a redesenhos)

  /** Liga um input/select/textarea/checkbox a um rascunho. Restaura o valor digitado, se houver. */
  P.lembrar = function (chave, el) {
    var ehCheck = el.type === 'checkbox';
    base[chave] = ehCheck ? el.checked : el.value;
    if (chave in rascunho) { if (ehCheck) el.checked = !!rascunho[chave]; else el.value = rascunho[chave]; }
    var gravar = function () { rascunho[chave] = ehCheck ? el.checked : el.value; };
    el.addEventListener('input', gravar);
    el.addEventListener('change', gravar);
    return el;
  };

  /** Idem para o controle segmentado. */
  P.lembrarSeg = function (chave, seg) {
    base[chave] = seg.valor();
    if (chave in rascunho) seg.definir(rascunho[chave]);
    seg.el.addEventListener('change', function () { rascunho[chave] = seg.valor(); });
    return seg;
  };

  /** Chaves com alteração ainda não salva (valor diferente do salvo) cujo prefixo está na lista. */
  P.sujo = function (prefixos) {
    return Object.keys(rascunho).filter(function (k) {
      return k in base && rascunho[k] !== base[k] && prefixos.some(function (p) { return k.indexOf(p) === 0; });
    });
  };

  /** Seção expansível. O conteúdo fica sempre no DOM (recolher não apaga o que foi digitado). */
  P.secao = function (id, titulo, resumo, filhos, prefixos) {
    var aviso = h('span.selo.pendente.nao-salvo', 'Não salvo');
    var det = h('details.secao-config#sec-' + id, h('summary',
      h('span.sec-texto', h('span.sec-titulo', titulo), h('span.sec-resumo', resumo)),
      aviso, h('span.sec-seta', { 'aria-hidden': 'true' }, '›')));
    det.open = !!P.ui.abertas[id];
    var atualizar = function () { aviso.hidden = P.sujo(prefixos).length === 0; };
    atualizar();
    det.addEventListener('toggle', function () { P.ui.abertas[id] = det.open; });
    det.addEventListener('input', atualizar);
    det.addEventListener('change', atualizar);
    det.appendChild(h('div.sec-corpo', filhos));
    return det;
  };

  /** Descarta rascunhos cuja chave começa com o prefixo (depois de salvar com sucesso). */
  P.esquecer = function (prefixo) {
    Object.keys(rascunho).forEach(function (k) { if (k.indexOf(prefixo) === 0) delete rascunho[k]; });
  };

  P.numero = function (valor, rotulo, destaque) {
    return h('div.numero' + (destaque ? '.destaque' : ''), h('div.valor', valor), h('div.rotulo', rotulo));
  };

  P.selo = function (status) {
    return h('span.selo.' + status, GS.Agenda.ROTULOS[status] || status);
  };

  /** Chave liga/desliga acessível. */
  P.chave = function (rotulo, marcado, aoMudar, azul) {
    var chk = h('input', { type: 'checkbox', checked: marcado, onchange: function () { aoMudar(chk); } });
    return { el: h('label.chave' + (azul ? '.azul' : ''), h('span.so-leitor', rotulo), chk, h('span.chave-trilho')), input: chk };
  };

  /** Estado vazio com mensagem e, opcionalmente, uma ação. */
  P.vazio = function (texto, acao) {
    return h('div.vazio', h('p', texto), acao || null);
  };

  /* ---- Ajuda contextual: nasce recolhida, só abre quando a pessoa pede, e continua aberta/fechada depois de qualquer redesenho ---- */
  P.ui.ajudas = {};
  P.ajuda = function (id, titulo, filhos) {
    var corpoId = 'ajuda-' + id;
    var aberta = !!P.ui.ajudas[id];
    var corpo = h('div.ajuda-corpo#' + corpoId, { role: 'region', 'aria-label': 'Ajuda: ' + titulo, hidden: !aberta }, filhos);
    var botao = h('button.ajuda-btn', { type: 'button', 'aria-expanded': aberta ? 'true' : 'false', 'aria-controls': corpoId, 'aria-label': 'Ajuda sobre ' + titulo, 'data-ajuda': id },
      h('span.ajuda-icone', { 'aria-hidden': 'true' }, '?'), h('span.ajuda-texto', 'Ajuda'));
    var definir = function (abrir) { corpo.hidden = !abrir; botao.setAttribute('aria-expanded', abrir ? 'true' : 'false'); P.ui.ajudas[id] = abrir; };
    botao.addEventListener('click', function () { definir(corpo.hidden); });
    var fechar = function (ev) { if (ev.key === 'Escape' && !corpo.hidden) { ev.stopPropagation(); definir(false); botao.focus(); } };
    botao.addEventListener('keydown', fechar);
    corpo.addEventListener('keydown', fechar);
    return { botao: botao, corpo: corpo };
  };
  /** Cabeçalho de cartão: título à esquerda e botão de ajuda à direita, separados das ações do cartão. Devolve [cabeçalho, texto da ajuda]. */
  P.topoCartao = function (titulo, ajuda, nivel) {
    return [h('div.cartao-topo', h(nivel || 'h2', titulo), ajuda.botao), ajuda.corpo];
  };
  /** Ajuda sem título próprio (dentro de uma seção): botão alinhado à direita e texto logo abaixo. */
  P.ajudaSolta = function (ajuda) {
    return h('div.ajuda-solta', h('div.ajuda-barra', ajuda.botao), ajuda.corpo);
  };
  P.exemplo = function (texto) { return h('p.ajuda-exemplo', h('strong', 'Exemplo: '), texto); };
  P.itensAjuda = function (lista) {
    return h('ul.ajuda-lista', lista.map(function (t) {
      var i = t.indexOf(':');
      return h('li', i > 0 ? [h('strong', t.slice(0, i + 1)), t.slice(i + 1)] : t);
    }));
  };

  /** Janela para informar valor e forma de pagamento. aoConfirmar(valor, metodo) -> {ok,erro}. */
  P.pedirPagamento = function (titulo, texto, aoConfirmar, opcoes) {
    opcoes = opcoes || {};
    var valor = h('input', { type: 'text', inputmode: 'decimal', placeholder: 'Ex.: 40,00', autocomplete: 'off' });
    var metodo = UI.segmentado('Forma de pagamento', P.METODOS_BOTOES, '');
    var servico = null, ajuda = null;
    if (opcoes.servicos) {
      var iniciais = opcoes.servicosAtuais || (opcoes.servicoAtual ? [opcoes.servicoAtual] : []);
      servico = P.seletorServicos(opcoes.servicos, iniciais, function (sel, total) { if (sel.length) valor.value = P.valorEmCampo(total.precoCentavos); });
      if (servico.itens().length) valor.value = P.valorEmCampo(servico.itens().reduce(function (n, s) { return n + s.precoCentavos; }, 0));
    }
    if (!servico && opcoes.valorInicial) valor.value = P.valorEmCampo(opcoes.valorInicial);
    if (opcoes.valorInicial && !servico) ajuda = 'Preço do serviço registrado: ' + U.brl(opcoes.valorInicial) + '. Você pode ajustar.';
    var corpo = h('div', h('p.muted', texto),
      servico ? UI.grupo('Serviços', servico.el, 'A seleção preenche o valor total. Você pode ajustar o valor recebido.') : null,
      UI.campo('Valor recebido (R$)', valor, ajuda),
      UI.grupo('Forma de pagamento', metodo.el));
    var botoes = [{ texto: 'Voltar', classe: 'btn-sec' }];
    if (opcoes.deixarPendente) {
      botoes.push({ texto: 'Deixar pendente', classe: 'btn-sec', aoClicar: function () { return opcoes.deixarPendente(servico ? servico.ids() : []); } });
    }
    botoes.push({ texto: 'Registrar pagamento', classe: 'btn-prim', aoClicar: function () {
      return UI.resultado(aoConfirmar(valor.value, metodo.valor(), servico ? servico.ids() : []), 'Pagamento registrado.');
    } });
    UI.dialogo(titulo, corpo, botoes);
  };

  /** Lista de atendimentos pendentes de pagamento (com botão de pagar). limite: mostra só os N primeiros. */
  P.listaPendentes = function (store, limite) {
    var pend = GS.Finance.pendentesDePagamento(store.estado());
    if (!pend.length) return P.vazio('Nenhum atendimento pendente de pagamento.');
    var mostrar = limite ? pend.slice(0, limite) : pend;
    var itens = mostrar.map(function (a) {
      return h('li.item.borda-v',
        h('div.item-topo', h('span.item-titulo', a.nome), h('span.selo.pendente', 'Pendente de pagamento')),
        h('div.item-meta', 'Atendido em ' + P.dataHora(a.realizadoEm) + ' · ' + (a.origem === 'chegada' ? 'por chegada' : 'agendado') + (a.servicoNome ? ' · ' + a.servicoNome + ' (' + U.brl(a.precoTabelaCentavos) + ')' : '')),
        h('div.acoes.acoes-agenda', h('button.btn.btn-ok.btn-peq.acao-principal', { type: 'button', onclick: function () {
          P.pedirPagamento('Registrar pagamento', a.nome + ' — atendimento de ' + U.dataBR(a.data) + '.', function (v, m) {
            return store.registrarPagamento(a.id, { valor: v, metodo: m });
          }, { valorInicial: a.precoTabelaCentavos || 0 });
        } }, 'Registrar pagamento'),
        limite ? null : h('button.btn.btn-cancelar.btn-peq', { type: 'button', onclick: function () {
          UI.confirmar('Excluir da lista', 'Use somente se o atendimento de ' + a.nome + ' foi lançado por engano. Ele sairá dos pendentes, mas o histórico da correção será preservado.', 'Excluir da lista',
            function () { return UI.resultado(store.anularAtendimento(a.id), 'Lançamento removido da lista.'); }, true);
        } }, 'Excluir da lista')));
    });
    return h('div', h('ul.lista', itens),
      limite && pend.length > limite ? h('p.mais', h('a', { href: '#ganhos' }, 'Ver todos os ' + pend.length + ' pendentes')) : null);
  };
})(window);

