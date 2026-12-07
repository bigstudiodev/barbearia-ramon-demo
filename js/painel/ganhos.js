/* Barbearia do Ramon — painel: tela Ganhos. Só atendimento realizado e pago é receita. */
(function (root) {
  'use strict';
  var GS = root.GS, U = GS.Util, UI = GS.UI, h = UI.h, P = GS.Painel;

  var periodo = 'hoje';
  var custom = { de: '', ate: '' };

  function intervalo(store) {
    var hoje = P.hoje(store);
    if (periodo === 'hoje') return { de: hoje, ate: hoje };
    if (periodo === '7d') return { de: U.somaDias(hoje, -6), ate: hoje };
    if (periodo === '15d') return { de: U.somaDias(hoje, -14), ate: hoje };
    if (periodo === 'mes') return { de: hoje.slice(0, 8) + '01', ate: hoje };
    if (periodo === 'custom') return { de: U.dataValida(custom.de) ? custom.de : '', ate: U.dataValida(custom.ate) ? custom.ate : '' };
    return { de: '', ate: '' };
  }

  P.vistas.ganhos = function (store) {
    var est = store.estado();
    var iv = intervalo(store);
    var g = GS.Finance.ganhos(est, iv.de, iv.ate);
    var pend = GS.Finance.pendentesDePagamento(est);

    var botoesPeriodo = [['hoje', 'Hoje'], ['7d', 'Últimos 7 dias'], ['15d', 'Últimos 15 dias'], ['mes', 'Este mês'], ['tudo', 'Tudo'], ['custom', 'Personalizado']].map(function (p) {
      return h('button.btn.btn-sec.btn-peq', { type: 'button', 'aria-pressed': periodo === p[0] ? 'true' : 'false', onclick: function () { periodo = p[0]; P.reabrir(); } }, p[1]);
    });
    var de = h('input', { type: 'date', value: custom.de, 'aria-label': 'De', onchange: function () { custom.de = de.value; P.reabrir(); } });
    var ate = h('input', { type: 'date', value: custom.ate, 'aria-label': 'Até', onchange: function () { custom.ate = ate.value; P.reabrir(); } });

    var metodos = Object.keys(g.porMetodo).map(function (m) { return h('div.metodo', h('span.metodo-nome', P.rotuloMetodo(m)), h('strong', U.brl(g.porMetodo[m]))); });

    var comServico = g.porServico.some(function (s) { return s.servicoId; });
    var servicos = comServico ? g.porServico.map(function (s) {
      return h('div.metodo', h('span.metodo-nome', s.nome + ' (' + s.quantidade + ')'), h('strong', U.brl(s.totalCentavos)));
    }) : [];

    var recebimentos = g.lista.length
      ? h('ul.lista', g.lista.map(function (a) {
        return h('li.item.borda-v',
          h('div.item-topo', h('span.item-titulo', a.nome), h('span.valor-pago', U.brl(a.pagamento.valorCentavos))),
          h('div.item-meta', 'Pago em ' + P.dataHora(a.pagamento.pagoEm) + ' · ' + P.rotuloMetodo(a.pagamento.metodo) + ' · ' + (a.origem === 'chegada' ? 'atendimento por chegada' : 'agendado')
            + (a.servicoNome ? ' · ' + a.servicoNome + (a.precoTabelaCentavos && a.precoTabelaCentavos !== a.pagamento.valorCentavos ? ' (tabela ' + U.brl(a.precoTabelaCentavos) + ')' : '') : '')),
          h('div.acoes.acoes-agenda',
            h('button.btn.btn-sec.btn-peq', { type: 'button', onclick: function () {
              UI.confirmar('Desfazer confirmação', 'O pagamento de ' + a.nome + ' será retirado dos ganhos e o atendimento voltará para Pendentes de pagamento. O histórico da correção será mantido.', 'Desfazer confirmação',
                function () { return UI.resultado(store.desfazerPagamento(a.id), 'Confirmação desfeita. O atendimento voltou para pendentes.'); }, true);
            } }, 'Desfazer confirmação'),
            h('button.btn.btn-cancelar.btn-peq', { type: 'button', onclick: function () {
              UI.confirmar('Excluir da lista', 'Use somente se o atendimento de ' + a.nome + ' foi lançado por engano. Ele sairá das listas e dos ganhos, mas o histórico da correção será preservado.', 'Excluir da lista',
                function () { return UI.resultado(store.anularAtendimento(a.id), 'Lançamento removido da lista.'); }, true);
            } }, 'Excluir da lista')));
      }))
      : P.vazio('Nenhum pagamento registrado neste período.');

    // Histórico de agendamentos que NÃO geraram receita, no período (pela data do agendamento)
    var semReceita = est.agendamentos.filter(function (a) {
      return ['falta', 'cancelado_cliente', 'cancelado_ramon'].indexOf(a.status) >= 0 && (!iv.de || a.data >= iv.de) && (!iv.ate || a.data <= iv.ate);
    }).sort(function (a, b) { return (a.data + a.hora) < (b.data + b.hora) ? 1 : -1; });
    var historico = semReceita.length
      ? h('ul.lista', semReceita.map(function (a) {
        return h('li.item.apagado',
          h('div.item-topo', h('span', h('span.item-hora', a.hora), h('span.item-titulo', a.nome)), h('span.acoes', P.selo(a.status), h('span.selo.sem-receita', 'Sem receita'))),
          h('div.item-meta', U.dataBRCurta(a.data) + ' · ' + (a.origem === 'site' ? 'pedido pelo site' : 'criado no painel')));
      }))
      : P.vazio('Nenhuma falta ou cancelamento neste período.');

    var ajGanhos = P.ajuda('ganhos-resumo', 'os ganhos', [
      h('p', h('strong', 'Ganhos do período: '), 'dinheiro que você já recebeu (dinheiro, Pix ou cartão). Conta nos ganhos na data em que o pagamento foi registrado.'),
      h('p', h('strong', 'Atendimentos realizados: '), 'serviços feitos no período, pela data do atendimento, tenham sido pagos ou ainda estejam pendentes.'),
      h('p', h('strong', 'Pendentes de pagamento: '), 'o atendimento foi feito, mas você ainda não registrou o pagamento. Ainda não conta nos ganhos.'),
      h('p', 'Horário marcado, falta e cancelamento nunca contam como ganho.'),
      P.exemplo('você cortou às 10h e o cliente disse que paga amanhã: hoje fica pendente. Amanhã, ao registrar o pagamento, o valor entra nos ganhos.')]);
    var ajPendentes = P.ajuda('ganhos-pendentes', 'os pagamentos pendentes', [
      h('p', 'Atendimentos já feitos com pagamento ainda não registrado. Toque em Registrar pagamento quando receber.')]);
    return h('div.pilha',
      h('div', h('h1', 'Ganhos'), h('div.sub', 'Somente atendimento realizado e pago')),
      h('div.periodos', botoesPeriodo),
      periodo === 'custom' ? h('div.linha-campos', UI.campo('De', de), UI.campo('Até', ate)) : null,
      h('div.cartao-topo.solto', h('h2', 'Resumo do período'), ajGanhos.botao), ajGanhos.corpo,
      h('div.numeros.cinco',
        P.numero(U.brl(g.totalCentavos), 'Ganhos do período', true),
        P.numero(String(g.realizados), 'Atendimentos realizados'),
        P.numero(String(g.quantidade), 'Atendimentos pagos'),
        P.numero(U.brl(g.ticketMedioCentavos), 'Média por atendimento'),
        P.numero(String(pend.length), 'Pendentes de pagamento')),
      h('div.nota', 'Agendamento não é receita. Só entra nos ganhos o atendimento realizado e pago.'),
      metodos.length ? h('div.por-metodo', { 'aria-label': 'Ganhos por forma de pagamento' }, metodos) : null,
      servicos.length ? h('div.por-metodo', { 'aria-label': 'Ganhos por serviço' }, servicos) : null,
      h('section.cartao.vermelho', h('h2', 'Recebimentos'), recebimentos),
      h('section.cartao', P.topoCartao('Pendentes de pagamento', ajPendentes), P.listaPendentes(store)),
      h('section.cartao', h('h2', 'Histórico sem receita'), h('p.muted.pequeno', 'Agendamentos cancelados ou não realizados continuam registrados.'), historico));
  };
})(window);

