/* Barbearia do Ramon — estado inicial, validação do que foi carregado e dados fictícios de demonstração. */
(function (root) {
  'use strict';
  var GS = (root.GS = root.GS || {});
  var U = GS.Util || require('../core/util.js');
  var Agenda = GS.Agenda || require('./agenda.js');

  var VERSAO = 1;

  /** Estado vazio: nenhum horário, nenhum agendamento aberto, nada inventado. */
  function estadoVazio() {
    var semana = {};
    for (var i = 0; i < 7; i++) semana[i] = { ativo: false, inicio: '', fim: '' };
    return {
      versao: VERSAO,
      demo: false,
      config: { agendamentoAtivo: false, whatsapp: '', instagram: '', duracaoMin: 30, filaAberta: false, semana: semana },
      bloqueios: [],
      agendamentos: [],
      atendimentos: [],
      servicos: [],
      fila: [],
      promocoes: [],
      avisos: []
    };
  }

  /** Aceita o que veio do armazenamento só se tiver a forma esperada; senão devolve estado vazio. */
  function normalizar(bruto) {
    var base = estadoVazio();
    if (!bruto || typeof bruto !== 'object' || bruto.versao !== VERSAO) return base;
    if (!bruto.config || !Array.isArray(bruto.bloqueios) || !Array.isArray(bruto.agendamentos) || !Array.isArray(bruto.atendimentos)) return base;
    var est = U.clone(bruto);
    if (!Array.isArray(est.servicos)) est.servicos = []; // dados guardados antes do catálogo de serviços
    if (!Array.isArray(est.fila)) est.fila = [];         // ... e antes da fila presencial
    if (!Array.isArray(est.promocoes)) est.promocoes = []; // ... e antes das promoções
    if (!Array.isArray(est.avisos)) est.avisos = [];       // ... e antes dos avisos ao cliente
    est.config.filaAberta = !!est.config.filaAberta;
    for (var i = 0; i < 7; i++) {
      if (!est.config.semana || !est.config.semana[i]) est.config.semana = base.config.semana;
    }
    est.config.agendamentoAtivo = !!est.config.agendamentoAtivo;
    est.config.whatsapp = U.soDigitos(est.config.whatsapp);
    est.config.instagram = typeof est.config.instagram === 'string' ? est.config.instagram : '';
    est.config.duracaoMin = est.config.duracaoMin >= 10 ? est.config.duracaoMin : 30;
    if (Agenda.verificarConsistencia(est).length) return base;
    return est;
  }

  /** Dados 100% fictícios, relativos à data atual. Não representam horários ou preços reais. */
  function dadosDemonstracao(agora) {
    var est = estadoVazio();
    est.demo = true;
    est.config.agendamentoAtivo = true;
    est.config.duracaoMin = 30;
    // contato fictício da demonstração (trocar pelos dados reais do Ramon)
    est.config.whatsapp = '11900000000';
    est.config.instagram = 'https://instagram.com/barbeariadoramon.exemplo';
    [2, 3, 4, 5, 6].forEach(function (d) { est.config.semana[d] = { ativo: true, inicio: '09:00', fim: '17:00' }; });

    var hoje = U.isoData(agora);
    function dia(n) { return U.somaDias(hoje, n); }
    function ts(data, hora) {
      var p = data.split('-'), h = hora.split(':');
      return new Date(+p[0], +p[1] - 1, +p[2], +h[0], +h[1]).toISOString();
    }
    function pagar(at, valor, metodo, hora) {
      at.pagamento = { valorCentavos: valor, metodo: metodo, pagoEm: ts(at.data, hora), data: at.data };
    }
    function atendimento(origem, nome, data, hora, agId) {
      var at = { id: U.uid('atd'), origem: origem, agendamentoId: agId || null, chave: agId ? 'ag:' + agId : U.uid('chv'), nome: nome, data: data, realizadoEm: ts(data, hora), pagamento: null };
      est.atendimentos.push(at);
      return at;
    }
    function agendamento(nome, data, hora, status, nota, origem) {
      var ag = { id: U.uid('agd'), nome: nome, data: data, hora: hora, obs: '', origem: origem || 'painel', status: 'pendente', criadoEm: ts(dia(-4), '10:00'), historico: [{ em: ts(dia(-4), '10:00'), de: null, para: 'pendente', nota: 'Dados fictícios' }] };
      var caminho = { pendente: [], confirmado: ['confirmado'], realizado: ['confirmado', 'realizado'], falta: ['confirmado', 'falta'], cancelado_cliente: ['cancelado_cliente'], cancelado_ramon: ['confirmado', 'cancelado_ramon'] }[status];
      caminho.forEach(function (para) {
        ag.historico.push({ em: ts(data, hora), de: ag.status, para: para, nota: para === status ? nota || '' : '' });
        ag.status = para;
      });
      est.agendamentos.push(ag);
      return ag;
    }

    // Passado: atendimentos por chegada (um pago em cada forma, um pendente)
    pagar(atendimento('chegada', 'Cliente Exemplo A', dia(-1), '09:40'), 4000, 'dinheiro', '09:55');
    pagar(atendimento('chegada', 'Cliente Exemplo B', dia(-1), '10:20'), 3500, 'pix', '10:35');
    atendimento('chegada', 'Cliente Exemplo C', dia(-1), '11:05'); // pendente de pagamento
    pagar(atendimento('chegada', 'Cliente Exemplo D', dia(-2), '15:10'), 4500, 'cartao', '15:30');

    // Passado: agendamentos com cada desfecho
    var ag1 = agendamento('Cliente Exemplo E', dia(-1), '14:00', 'realizado');
    pagar(atendimento('agendamento', ag1.nome, ag1.data, '14:30', ag1.id), 5000, 'pix', '14:40');
    var ag2 = agendamento('Cliente Exemplo F', dia(-1), '15:00', 'realizado'); // realizado, pagamento pendente
    atendimento('agendamento', ag2.nome, ag2.data, '15:30', ag2.id);
    agendamento('Cliente Exemplo G', dia(-2), '10:00', 'falta', 'Cliente não compareceu');
    agendamento('Cliente Exemplo H', dia(-2), '11:00', 'cancelado_cliente', 'Cliente avisou que não poderia ir');
    agendamento('Cliente Exemplo I', dia(-3), '16:00', 'cancelado_ramon', 'Imprevisto do Ramon');

    // Futuro: o primeiro dia útil configurado a partir de amanhã e depois
    var alvo = [];
    for (var n = 1; alvo.length < 2 && n < 15; n++) {
      if (est.config.semana[U.diaSemana(dia(n))].ativo) alvo.push(dia(n));
    }
    if (alvo.length === 2) {
      agendamento('Cliente Exemplo J', alvo[0], '10:00', 'confirmado');
      agendamento('Cliente Exemplo K', alvo[0], '10:30', 'pendente', '', 'site');
      agendamento('Cliente Exemplo L', alvo[1], '14:00', 'pendente', '', 'site');
      est.bloqueios.push({ id: U.uid('blq'), data: alvo[1], diaInteiro: false, inicio: '12:00', fim: '13:30', motivo: 'Almoço (exemplo)' });
    }
    return est;
  }

  GS.State = { VERSAO: VERSAO, estadoVazio: estadoVazio, normalizar: normalizar, dadosDemonstracao: dadosDemonstracao };
  if (typeof module !== 'undefined' && module.exports) module.exports = GS.State;
})(typeof globalThis !== 'undefined' ? globalThis : this);
