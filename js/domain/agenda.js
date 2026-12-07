/* Barbearia do Ramon — ciclo de vida dos agendamentos.
 * Agendamentos nunca são apagados: cancelados e faltas ficam no histórico (sem receita). */
(function (root) {
  'use strict';
  var GS = (root.GS = root.GS || {});
  var U = GS.Util || require('../core/util.js');
  var Schedule = GS.Schedule || require('./schedule.js');
  var Finance = GS.Finance || require('./finance.js');
  var Catalogo = GS.Catalogo || require('./catalogo.js');

  var ROTULOS = {
    pendente: 'Aguardando confirmação',
    confirmado: 'Confirmado',
    realizado: 'Realizado',
    falta: 'Falta do cliente',
    cancelado_cliente: 'Cancelado pelo cliente',
    cancelado_ramon: 'Cancelado pelo Ramon'
  };

  var TRANSICOES = {
    pendente: ['confirmado', 'cancelado_cliente', 'cancelado_ramon'],
    confirmado: ['realizado', 'falta', 'cancelado_cliente', 'cancelado_ramon'],
    realizado: [],
    falta: [],
    cancelado_cliente: [],
    cancelado_ramon: []
  };

  function achar(state, id) {
    return state.agendamentos.filter(function (a) { return a.id === id; })[0];
  }

  function registrar(ag, de, para, agora, nota) {
    ag.historico.push({ em: agora.toISOString(), de: de, para: para, nota: nota || '' });
  }

  /** Cria um agendamento (sempre "aguardando confirmação"). origem: 'site' | 'painel'. */
  function criar(state, dados, agora) {
    var origem = dados.origem === 'site' ? 'site' : 'painel';
    if (origem === 'site' && !state.config.agendamentoAtivo) {
      return { ok: false, erro: 'Os agendamentos não estão abertos no momento.' };
    }
    var nome = String(dados.nome || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!nome) return { ok: false, erro: 'Informe o nome (ou apelido) do cliente.' };
    var selecao = Catalogo.selecionar(state, dados, origem === 'site');
    if (!selecao.ok) return selecao;
    var dur = selecao.servicos.length ? selecao.duracaoMin : state.config.duracaoMin;
    var v = Schedule.validarHorario(state, dados.data, dados.hora, agora, undefined, dur);
    if (!v.ok) return v;
    var ag = {
      id: U.uid('agd'),
      nome: nome,
      data: dados.data,
      hora: dados.hora,
      obs: String(dados.obs || '').trim().slice(0, 140),
      origem: origem,
      status: 'pendente',
      criadoEm: agora.toISOString(),
      duracaoMin: dur,
      servicos: selecao.servicos,
      servicoIds: selecao.servicoIds,
      servicoId: selecao.servicoId,
      servicoNome: selecao.servicoNome,
      precoCentavos: selecao.servicos.length ? selecao.precoCentavos : null, // total vigente na reserva: não muda se o catálogo mudar depois
      historico: []
    };
    registrar(ag, null, 'pendente', agora, origem === 'site' ? 'Solicitado pelo site' : 'Criado no painel');
    state.agendamentos.push(ag);
    return { ok: true, agendamento: ag };
  }

  /** Muda o status respeitando as transições permitidas. 'realizado' usa realizar(). */
  function mudarStatus(state, id, para, agora, nota) {
    var ag = achar(state, id);
    if (!ag) return { ok: false, erro: 'Agendamento não encontrado.' };
    if (para === 'realizado') return { ok: false, erro: 'Use "Realizado" para registrar o atendimento.' };
    if (TRANSICOES[ag.status].indexOf(para) < 0) {
      return { ok: false, erro: 'Não é possível mudar de "' + ROTULOS[ag.status] + '" para "' + ROTULOS[para] + '".' };
    }
    registrar(ag, ag.status, para, agora, nota);
    ag.status = para;
    return { ok: true, agendamento: ag };
  }

  /** Marca como realizado e cria o atendimento (uma vez). Pagamento é opcional (senão fica pendente). */
  function realizar(state, id, pagamento, agora) {
    var ag = achar(state, id);
    if (!ag) return { ok: false, erro: 'Agendamento não encontrado.' };
    if (TRANSICOES[ag.status].indexOf('realizado') < 0) {
      return { ok: false, erro: ag.status === 'pendente' ? 'Confirme o agendamento antes de registrar o atendimento.' : 'Este agendamento não pode ser marcado como realizado.' };
    }
    // serviço do atendimento: o da reserva, a menos que o Ramon escolha outro (aí vale o preço atual do escolhido)
    var servicos = Array.isArray(ag.servicos) ? ag.servicos : (ag.servicoId ? [{ servicoId: ag.servicoId, servicoNome: ag.servicoNome, precoCentavos: ag.precoCentavos, duracaoMin: ag.duracaoMin }] : []);
    if (pagamento && ((pagamento.servicoIds && pagamento.servicoIds.length) || pagamento.servicoId)) {
      var nova = Catalogo.selecionar(state, pagamento, false);
      if (!nova.ok) return nova;
      servicos = nova.servicos;
    }
    var r = Finance.criarAtendimento(state, { origem: 'agendamento', agendamentoId: ag.id, nome: ag.nome, chave: 'ag:' + ag.id, servicos: servicos }, agora);
    if (!r.ok) return r;
    var temValor = pagamento && pagamento.valor !== undefined && String(pagamento.valor).trim() !== '';
    if (temValor) {
      var p = Finance.registrarPagamento(state, r.atendimento.id, pagamento, agora);
      if (!p.ok) {
        state.atendimentos = state.atendimentos.filter(function (a) { return a.id !== r.atendimento.id; });
        return p;
      }
    }
    registrar(ag, ag.status, 'realizado', agora, temValor ? 'Atendimento pago' : 'Atendimento sem pagamento registrado');
    ag.status = 'realizado';
    return { ok: true, agendamento: ag, atendimento: r.atendimento };
  }

  function doDia(state, data) {
    return state.agendamentos.filter(function (a) { return a.data === data; })
      .sort(function (a, b) { return a.hora < b.hora ? -1 : a.hora > b.hora ? 1 : 0; });
  }

  function aguardandoConfirmacao(state) {
    return state.agendamentos.filter(function (a) { return a.status === 'pendente'; })
      .sort(function (a, b) { return (a.data + a.hora) < (b.data + b.hora) ? -1 : 1; });
  }

  /** Confere invariantes dos dados. Retorna lista de problemas (vazia = consistente). */
  function verificarConsistencia(state) {
    var erros = [];
    var ativosDoDia = {};
    state.agendamentos.forEach(function (a) {
      if (!ROTULOS[a.status]) erros.push('Status inválido em ' + a.id);
      if (Schedule.STATUS_ATIVOS.indexOf(a.status) >= 0) {
        var ini = U.minutos(a.hora);
        var fim = ini + (a.duracaoMin >= 5 ? a.duracaoMin : state.config.duracaoMin);
        (ativosDoDia[a.data] = ativosDoDia[a.data] || []).forEach(function (o) {
          if (ini < o.fim && fim > o.ini) erros.push('Dois agendamentos ativos no mesmo horário: ' + a.data + ' ' + a.hora);
        });
        ativosDoDia[a.data].push({ ini: ini, fim: fim });
      }
      var ligados = state.atendimentos.filter(function (t) { return t.agendamentoId === a.id; });
      if (a.status === 'realizado' && ligados.length !== 1) erros.push('Realizado sem exatamente um atendimento: ' + a.id);
      if (a.status !== 'realizado' && ligados.length > 0) erros.push('Agendamento não realizado com atendimento/receita: ' + a.id);
    });
    var chaves = {};
    state.atendimentos.forEach(function (t) {
      if (t.chave) {
        if (chaves[t.chave]) erros.push('Chave de atendimento duplicada: ' + t.chave);
        chaves[t.chave] = true;
      }
      if (t.origem === 'agendamento') {
        var ag = achar(state, t.agendamentoId);
        if (!ag || ag.status !== 'realizado') erros.push('Atendimento aponta para agendamento não realizado: ' + t.id);
      }
      if (t.pagamento && !(t.pagamento.valorCentavos > 0)) erros.push('Pagamento inválido: ' + t.id);
    });
    return erros;
  }

  GS.Agenda = {
    ROTULOS: ROTULOS,
    TRANSICOES: TRANSICOES,
    criar: criar,
    mudarStatus: mudarStatus,
    realizar: realizar,
    doDia: doDia,
    aguardandoConfirmacao: aguardandoConfirmacao,
    verificarConsistencia: verificarConsistencia
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = GS.Agenda;
})(typeof globalThis !== 'undefined' ? globalThis : this);

