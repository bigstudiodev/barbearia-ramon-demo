/* Barbearia do Ramon — painel: tela Agenda. */
(function (root) {
  'use strict';
  var GS = root.GS, U = GS.Util, UI = GS.UI, h = UI.h, P = GS.Painel, A = GS.Agenda;

  var diaAtual = null; // data selecionada (persiste entre renderizações, mas recomeça em hoje ao entrar na tela pelo menu)
  P.entrar = P.entrar || {};
  P.entrar.agenda = function (store) { diaAtual = P.hoje(store); };

  function novoAgendamento(store, dataInicial, horaInicial) {
    var nome = h('input', { type: 'text', maxlength: '60', autocomplete: 'off', placeholder: 'Ex.: João' });
    var data = h('input', { type: 'date', value: dataInicial < P.hoje(store) ? P.hoje(store) : dataInicial, min: P.hoje(store) });
    var hora = h('select');
    var obs = h('textarea', { maxlength: '140', placeholder: 'Opcional' });
    var aviso = h('p.campo-ajuda');
    // 1º o serviço (define a duração), depois o dia e o horário que comportam esse serviço
    var servico = P.servicosAtivos(store).length ? P.seletorServicos(store, [], function () { atualizarHoras(); }) : null;
    function duracaoEscolhida() {
      var itens = servico ? servico.itens() : [];
      return itens.length ? itens.reduce(function (n, s) { return n + s.duracaoMin; }, 0) : undefined;
    }
    function atualizarHoras(preferida) {
      var anterior = preferida || hora.value;
      var livres = GS.Schedule.horariosDoDia(store.estado(), data.value, store.agora(), duracaoEscolhida()).filter(function (x) { return x.situacao === 'livre'; });
      UI.montar(hora, livres.length
        ? livres.map(function (x) { return h('option', { value: x.hora, selected: x.hora === anterior }, x.hora); })
        : h('option', { value: '' }, 'Sem horários livres'));
      aviso.textContent = livres.length ? '' : (servico && servico.ids().length ? 'Esse dia não tem horário livre para todos os serviços escolhidos.' : 'Esse dia não tem horário livre. Defina dias e horários em Configurações.');
    }
    var chaveEnvio = U.uid('pnl').replace(/[^A-Za-z0-9_-]/g, '').padEnd(16, '0').slice(0, 40); // reenviar após falha de rede não duplica
    data.addEventListener('change', function () { atualizarHoras(); });
    atualizarHoras(horaInicial);
    UI.dialogo('Novo agendamento',
      h('div', UI.campo('Cliente', nome, P.ajudaNome),
        servico ? UI.grupo('Serviços', servico.el) : null,
        h('div.linha-campos', UI.campo('Dia', data), UI.campo('Horário', hora)), aviso, UI.campo('Observação', obs)),
      [{ texto: 'Voltar', classe: 'btn-sec' },
        { texto: 'Criar agendamento', classe: 'btn-azul', aoClicar: function () {
          var r = store.criarAgendamento({ origem: 'painel', nome: nome.value, data: data.value, hora: hora.value, obs: obs.value, chave: chaveEnvio, servicoIds: servico ? servico.ids() : [] });
          return UI.seOk(r, 'Agendamento criado. Falta confirmar.', function () { diaAtual = data.value; });
        } }]);
  }

  /** Um único botão "Cancelar…" na lista; aqui o Ramon diz quem cancelou. Escolher já registra (o diálogo é a confirmação). */
  function cancelarAgendamento(store, ag) {
    var escolher = function (quem) {
      return function () { return UI.resultado(store.cancelar(ag.id, quem), 'Agendamento cancelado.'); };
    };
    UI.dialogo('Cancelar agendamento',
      h('p', 'Quem cancelou o horário de ' + ag.nome + ' (' + U.dataBR(ag.data) + ' às ' + ag.hora + ')? O registro fica no histórico e não gera receita.'),
      [{ texto: 'Voltar', classe: 'btn-sec' },
        { texto: 'Ramon cancelou', classe: 'btn-perigo', aoClicar: escolher('ramon') },
        { texto: 'Cliente cancelou', classe: 'btn-perigo', aoClicar: escolher('cliente') }]);
  }

  function realizado(store, ag) {
    var atuais = (ag.servicos || []).map(function (s) { return { id: s.servicoId || s.id, nome: s.servicoNome || s.nome, precoCentavos: s.precoCentavos, duracaoMin: s.duracaoMin }; });
    if (!atuais.length && ag.servicoId) atuais = [{ id: ag.servicoId, nome: ag.servicoNome, precoCentavos: ag.precoCentavos, duracaoMin: ag.duracaoMin }];
    P.pedirPagamento('Atendimento realizado', ag.nome + ' — ' + U.dataBR(ag.data) + ' às ' + ag.hora + '. Informe o pagamento ou deixe pendente.',
      function (v, m, ids) { return store.realizar(ag.id, { valor: v, metodo: m, servicoIds: ids }); },
      {
        servicos: store, servicosAtuais: atuais,
        deixarPendente: function (ids) { return UI.resultado(store.realizar(ag.id, ids.length ? { servicoIds: ids } : undefined), 'Atendimento registrado, pendente de pagamento.'); }
      });
  }

  function cartaoAgendamento(store, ag) {
    var est = store.estado();
    var at = est.atendimentos.filter(function (t) { return t.agendamentoId === ag.id; })[0];
    var botoes = [];
    // Cada ação tem uma cor e um lugar: confirmar (azul) · concluir (verde) · registrar falta (âmbar) · cancelar (vermelho, por último)
    if (ag.status === 'pendente') {
      botoes.push(h('button.btn.btn-azul.btn-peq.acao-principal', { type: 'button', onclick: function () { UI.resultado(store.confirmar(ag.id), 'Agendamento confirmado.'); } }, 'Confirmar horário'));
    }
    if (ag.status === 'confirmado') {
      botoes.push(h('button.btn.btn-concluir.btn-peq.acao-principal', { type: 'button', onclick: function () { realizado(store, ag); } }, 'Concluir atendimento'));
      botoes.push(h('button.btn.btn-falta.btn-peq', { type: 'button', onclick: function () {
        UI.confirmar('Registrar falta', ag.nome + ' não compareceu? Não gera receita e o registro fica no histórico.', 'Registrar falta',
          function () { return UI.resultado(store.marcarFalta(ag.id), 'Falta registrada.'); }, false);
      } }, 'Registrar falta'));
    }
    if (ag.status === 'pendente' || ag.status === 'confirmado') {
      botoes.push(h('button.btn.btn-cancelar.btn-peq', { type: 'button', onclick: function () { cancelarAgendamento(store, ag); } }, 'Cancelar…'));
    }
    if (ag.status === 'realizado' && at && !at.pagamento) {
      botoes.push(h('button.btn.btn-ok.btn-peq', { type: 'button', onclick: function () {
        P.pedirPagamento('Registrar pagamento', ag.nome + ' — atendimento de ' + U.dataBR(at.data) + '.', function (v, m) { return store.registrarPagamento(at.id, { valor: v, metodo: m }); }, { valorInicial: at.precoTabelaCentavos || 0 });
      } }, 'Registrar pagamento'));
    }
    if (ag.status === 'realizado' && at && !at.anuladoEm) {
      botoes.push(h('button.btn.btn-cancelar.btn-peq', { type: 'button', onclick: function () {
        UI.confirmar('Excluir da lista', 'Use somente se o atendimento de ' + ag.nome + ' foi lançado por engano ou está duplicado. Ele sairá da Agenda, dos pendentes e dos ganhos, mas o histórico da correção será preservado.', 'Excluir da lista',
          function () { return UI.resultado(store.anularAtendimento(at.id), 'Lançamento removido da lista.'); }, true);
      } }, 'Excluir da lista'));
    }
    var final = ['realizado', 'falta', 'cancelado_cliente', 'cancelado_ramon'].indexOf(ag.status) >= 0;
    var selos = [P.selo(ag.status)];
    if (ag.status === 'realizado') selos.push(at && at.pagamento ? h('span.selo.pago', 'Pago ' + U.brl(at.pagamento.valorCentavos)) : h('span.selo.pendente', 'Pagamento pendente'));
    if (ag.status !== 'realizado' && final) selos.push(h('span.selo.sem-receita', 'Sem receita'));
    return h('li.item.borda-a' + (final && ag.status !== 'realizado' ? '.apagado' : ''),
      h('div.item-topo', h('span', h('span.item-hora', ag.hora), h('span.item-titulo', ag.nome)), h('span.acoes', selos)),
      h('div.item-meta', (ag.servicoNome ? ag.servicoNome + ' · ' + U.brl(ag.precoCentavos) + ' · ' + ag.duracaoMin + ' min · ' : '') + (ag.origem === 'site' ? 'Pedido pelo site' : 'Criado no painel') + (ag.obs ? ' · ' + ag.obs : '') + (diaAtual !== ag.data ? ' · ' + U.dataBRCurta(ag.data) : '')),
      botoes.length ? h('div.acoes.acoes-agenda', botoes) : null,
      h('details.hist', h('summary', 'Histórico (' + ag.historico.length + ')'),
        h('ol', ag.historico.map(function (e) { return h('li', P.dataHora(e.em) + ' — ' + A.ROTULOS[e.para] + (e.nota ? ' (' + e.nota + ')' : '')); }))));
  }

  function nomeMes(data) {
    var nomes = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
    var p = data.split('-');
    return nomes[+p[1] - 1] + ' de ' + p[0];
  }

  function resumoDoMes(ag) {
    return h('li.item.agenda-mes-item',
      h('div.item-topo',
        h('span', h('span.item-hora', U.dataBRCurta(ag.data) + ' · ' + ag.hora), h('span.item-titulo', ag.nome)),
        P.selo(ag.status)),
      ag.servicoNome ? h('div.item-meta', ag.servicoNome + ' · ' + ag.duracaoMin + ' min') : null,
      h('div.acoes', h('button.btn.btn-sec.btn-peq', { type: 'button', onclick: function () {
        diaAtual = ag.data; P.reabrir();
        root.setTimeout(function () { var alvo = root.document.querySelector('.barra-data'); if (alvo) alvo.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 0);
      } }, 'Ver dia')));
  }

  P.vistas.agenda = function (store) {
    var est = store.estado();
    var hoje = P.hoje(store);
    if (!diaAtual || !U.dataValida(diaAtual)) diaAtual = hoje;
    var data = h('input', { type: 'date', value: diaAtual, 'aria-label': 'Dia da agenda', onchange: function () { if (U.dataValida(data.value)) { diaAtual = data.value; P.reabrir(); } } });
    function ir(n) { return function () { diaAtual = U.somaDias(diaAtual, n); P.reabrir(); }; }

    var horas = GS.Schedule.horariosDoDia(est, diaAtual, store.agora());
    var rotulo = { livre: 'livre', ocupado: 'reservado', bloqueado: 'bloqueado', passado: 'passou' };
    var gradeHoras = horas.length
      ? h('div.grade-horas', horas.map(function (x) {
        var el = h((x.situacao === 'livre' ? 'button' : 'div') + '.hora.' + x.situacao, x.situacao === 'livre'
          ? { type: 'button', title: 'Criar agendamento neste horário', onclick: function () { novoAgendamento(store, diaAtual, x.hora); } } : {},
        x.hora, h('small', rotulo[x.situacao]));
        return el;
      }))
      : P.vazio('Sem horários neste dia.', h('a.btn.btn-sec.btn-peq', { href: '#config', onclick: function () { P.ui.abertas.funcionamento = true; } }, 'Definir horários'));

    var blocos = est.bloqueios.filter(function (b) { return b.data === diaAtual; });
    var excluido = function (a) { return a.status === 'realizado' && est.atendimentos.some(function (t) { return t.agendamentoId === a.id && t.anuladoEm; }); };
    var doDia = A.doDia(est, diaAtual).filter(function (a) { return !excluido(a); });
    var aguardando = A.aguardandoConfirmacao(est).filter(function (a) { return a.data !== diaAtual; }); // os do dia já aparecem abaixo
    var prefixoMes = diaAtual.slice(0, 7);
    var doMes = est.agendamentos.filter(function (a) { return a.data.slice(0, 7) === prefixoMes && !excluido(a); }).slice().sort(function (a, b) {
      var x = a.data + ' ' + a.hora, y = b.data + ' ' + b.hora;
      return x < y ? -1 : x > y ? 1 : String(a.id).localeCompare(String(b.id));
    });

    var ajHoras = P.ajuda('agenda-horas', 'os horários do dia', [
      h('p', 'Cada quadrado é um horário do dia.'),
      P.itensAjuda(['Livre: pode receber um cliente. Toque para criar um agendamento.', 'Reservado: já tem cliente marcado.', 'Bloqueado: você bloqueou esse horário em Configurações.', 'Passou: o horário já foi.'])]);
    var ajLista = P.ajuda('agenda-lista', 'os agendamentos do dia', [
      h('p', 'Os pedidos feitos pelo site chegam como "Aguardando confirmação". O horário só fica reservado depois que você confirma.'),
      P.itensAjuda(['Confirmar horário: reserva o horário para o cliente.', 'Concluir atendimento: use depois do corte. Informe o pagamento ou deixe pendente.', 'Registrar falta: o cliente não veio. Não entra nos ganhos.', 'Cancelar: encerra o horário e você diz quem cancelou. Também não entra nos ganhos.']),
      P.exemplo('Carlos pediu horário às 15h: toque em Confirmar horário. Às 15h, depois do corte, toque em Concluir atendimento.')]);
    var ajMes = P.ajuda('agenda-mes', 'a visão mensal', [
      h('p', 'Mostra todos os agendamentos do mês escolhido, inclusive realizados, faltas e cancelamentos.'),
      h('p', 'Use "Ver dia" para abrir os detalhes e as ações daquele agendamento.')]);
    return h('div.pilha',
      h('div', h('h1', 'Agenda'), h('div.sub', 'Agendamento não é receita')),
      h('div.barra-data',
        h('div.barra-data-nav',
          h('button.btn.btn-sec.btn-icone', { type: 'button', 'aria-label': 'Dia anterior', onclick: ir(-1) }, '‹'),
          data,
          h('button.btn.btn-sec.btn-icone', { type: 'button', 'aria-label': 'Próximo dia', onclick: ir(1) }, '›')),
        h('div.barra-data-acoes',
          h('button.btn.btn-sec', { type: 'button', onclick: function () { diaAtual = hoje; P.reabrir(); } }, 'Hoje'),
          h('button.btn.btn-azul', { type: 'button', onclick: function () { novoAgendamento(store, diaAtual); } }, 'Novo agendamento'))),
      aguardando.length
        ? h('button.btn.btn-sec.aviso-outros', { type: 'button', onclick: function () {
          var alvo = root.document.getElementById('outros-dias');
          if (alvo) { alvo.open = true; alvo.scrollIntoView({ behavior: 'smooth', block: 'start' }); alvo.querySelector('summary').focus(); }
        } }, aguardando.length + (aguardando.length === 1 ? ' pedido aguardando confirmação em outro dia' : ' pedidos aguardando confirmação em outros dias') + ' ↓')
        : null,
      h('section.cartao', P.topoCartao(U.nomeDia[U.diaSemana(diaAtual)] + ', ' + U.dataBR(diaAtual), ajHoras),
        gradeHoras,
        blocos.length ? h('p.muted.pequeno.mt-s', 'Bloqueios: ' + blocos.map(function (b) {
          return (b.diaInteiro ? 'dia inteiro' : b.inicio + '–' + b.fim) + (b.motivo ? ' (' + b.motivo + ')' : '');
        }).join('; ')) : null),
      h('section.cartao.azul', P.topoCartao('Agendamentos do dia', ajLista),
        doDia.length ? h('ul.lista', doDia.map(function (a) { return cartaoAgendamento(store, a); }))
          : P.vazio('Nenhum agendamento neste dia.', horas.length ? h('button.btn.btn-azul.btn-peq', { type: 'button', onclick: function () { novoAgendamento(store, diaAtual); } }, 'Criar agendamento') : null)),
      aguardando.length
        ? h('details.cartao.azul.outros-dias#outros-dias', { open: true },
          h('summary', 'Aguardando confirmação em outros dias (' + aguardando.length + ')'),
          h('ul.lista', aguardando.map(function (a) { return cartaoAgendamento(store, a); })))
        : null,
      h('section.cartao#agenda-mes', P.topoCartao('Agendamentos de ' + nomeMes(diaAtual), ajMes),
        h('p.muted.pequeno', doMes.length + (doMes.length === 1 ? ' agendamento no mês.' : ' agendamentos no mês.')),
        doMes.length ? h('ul.lista.agenda-mes-lista', doMes.map(resumoDoMes)) : P.vazio('Nenhum agendamento neste mês.')));
  };
})(window);

