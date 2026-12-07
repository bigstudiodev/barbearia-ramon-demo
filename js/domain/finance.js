/* Barbearia do Ramon — atendimentos e financeiro.
 * Regras:
 *  - Agendamento NÃO é receita.
 *  - Só entra nos ganhos: atendimento realizado COM pagamento registrado.
 *  - Realizado sem pagamento = pendente de pagamento (fora dos ganhos).
 *  - Um atendimento tem no máximo um pagamento ativo; correções preservam o lançamento anterior.
 *  - A receita é sempre calculada a partir dos registros (não há total gravado que possa duplicar).
 *  - Valores em centavos (inteiros). Receita contada na data do pagamento. */
(function (root) {
  'use strict';
  var GS = (root.GS = root.GS || {});
  var U = GS.Util || require('../core/util.js');
  var Catalogo = GS.Catalogo || require('./catalogo.js');

  var METODOS = { dinheiro: 'Dinheiro', pix: 'Pix', cartao: 'Cartão', outro: 'Outro' };

  function nomeLimpo(n) { return String(n || '').trim().replace(/\s+/g, ' ').slice(0, 60); }

  /** Cria o registro de um atendimento realizado. Não cria pagamento. */
  function criarAtendimento(state, dados, agora) {
    var nome = nomeLimpo(dados.nome);
    if (!nome) return { ok: false, erro: 'Informe o nome (ou apelido) do cliente.' };
    if (dados.origem !== 'chegada' && dados.origem !== 'agendamento') return { ok: false, erro: 'Origem inválida.' };
    if (dados.chave && state.atendimentos.some(function (a) { return a.chave === dados.chave; })) {
      return { ok: false, erro: 'Este atendimento já foi registrado.', duplicado: true };
    }
    if (dados.origem === 'agendamento') {
      if (!dados.agendamentoId) return { ok: false, erro: 'Agendamento não informado.' };
      if (state.atendimentos.some(function (a) { return a.agendamentoId === dados.agendamentoId; })) {
        return { ok: false, erro: 'Este agendamento já tem atendimento registrado.', duplicado: true };
      }
    }
    var servicos = Array.isArray(dados.servicos) ? dados.servicos.slice() : (dados.servico ? [dados.servico] : []); // cópias no momento do atendimento
    var precoTabela = servicos.reduce(function (n, s) { return n + s.precoCentavos; }, 0);
    var at = {
      id: U.uid('atd'),
      origem: dados.origem,
      agendamentoId: dados.origem === 'agendamento' ? dados.agendamentoId : null,
      chave: dados.chave || null,
      nome: nome,
      data: U.isoData(agora),
      realizadoEm: agora.toISOString(),
      servicos: servicos,
      servicoIds: servicos.map(function (s) { return s.servicoId; }),
      servicoId: servicos.length ? servicos[0].servicoId : null,
      servicoNome: servicos.length ? servicos.map(function (s) { return s.servicoNome; }).join(' + ') : null,
      precoTabelaCentavos: servicos.length ? precoTabela : null,
      pagamento: null
    };
    state.atendimentos.push(at);
    return { ok: true, atendimento: at };
  }

  /** Registra o pagamento de um atendimento realizado (uma única vez). */
  function registrarPagamento(state, atendimentoId, dados, agora) {
    var at = state.atendimentos.filter(function (a) { return a.id === atendimentoId; })[0];
    if (!at) return { ok: false, erro: 'Atendimento não encontrado.' };
    if (at.anuladoEm) return { ok: false, erro: 'Este atendimento foi removido da lista.' };
    if (at.pagamento) return { ok: false, erro: 'Este atendimento já está pago.', duplicado: true };
    var valor = typeof dados.valorCentavos === 'number' ? dados.valorCentavos : U.parseBRL(dados.valor);
    if (!(valor > 0) || Math.round(valor) !== valor) return { ok: false, erro: 'Informe um valor válido, maior que zero.' };
    if (!METODOS[dados.metodo]) return { ok: false, erro: 'Escolha a forma de pagamento.' };
    at.pagamento = {
      valorCentavos: valor,
      metodo: dados.metodo,
      pagoEm: agora.toISOString(),
      data: U.isoData(agora)
    };
    return { ok: true, atendimento: at };
  }

  /** Corrige uma confirmação de pagamento sem apagar o registro anterior. */
  function desfazerPagamento(state, atendimentoId, agora) {
    var at = state.atendimentos.filter(function (a) { return a.id === atendimentoId; })[0];
    if (!at) return { ok: false, erro: 'Atendimento não encontrado.' };
    if (at.anuladoEm) return { ok: false, erro: 'Este atendimento foi removido da lista.' };
    if (!at.pagamento) return { ok: false, erro: 'Este atendimento não tem pagamento confirmado.' };
    at.correcoes = Array.isArray(at.correcoes) ? at.correcoes : [];
    at.correcoes.push({ tipo: 'pagamento_desfeito', em: agora.toISOString(), pagamento: at.pagamento });
    at.pagamento = null;
    return { ok: true, atendimento: at };
  }

  /** Anula um atendimento criado por engano. Ele sai das listas, mas permanece no histórico de correções. */
  function anularAtendimento(state, atendimentoId, agora) {
    var at = state.atendimentos.filter(function (a) { return a.id === atendimentoId; })[0];
    if (!at) return { ok: false, erro: 'Atendimento não encontrado.' };
    if (at.anuladoEm) return { ok: false, erro: 'Este atendimento já foi removido da lista.' };
    at.correcoes = Array.isArray(at.correcoes) ? at.correcoes : [];
    if (at.pagamento) at.correcoes.push({ tipo: 'pagamento_desfeito', em: agora.toISOString(), pagamento: at.pagamento });
    at.pagamento = null;
    at.anuladoEm = agora.toISOString();
    at.correcoes.push({ tipo: 'atendimento_anulado', em: at.anuladoEm });
    return { ok: true, atendimento: at };
  }

  /** Registra atendimento por chegada (manual); pagamento opcional no mesmo ato. */
  function registrarChegada(state, dados, agora) {
    var selecao = Catalogo.selecionar(state, dados, false);
    if (!selecao.ok) return selecao;
    var r = criarAtendimento(state, { origem: 'chegada', nome: dados.nome, chave: dados.chave, servicos: selecao.servicos }, agora);
    if (!r.ok) return r;
    var temValor = dados.valor !== undefined && String(dados.valor).trim() !== '';
    if (temValor) {
      var p = registrarPagamento(state, r.atendimento.id, { valor: dados.valor, metodo: dados.metodo }, agora);
      if (!p.ok) {
        // desfaz o atendimento recém-criado: nada fica pela metade
        state.atendimentos = state.atendimentos.filter(function (a) { return a.id !== r.atendimento.id; });
        return p;
      }
    }
    return { ok: true, atendimento: r.atendimento };
  }

  function pagos(state) {
    return state.atendimentos.filter(function (a) { return !a.anuladoEm && !!a.pagamento; });
  }

  function pendentesDePagamento(state) {
    return state.atendimentos.filter(function (a) { return !a.anuladoEm && !a.pagamento; })
      .sort(function (a, b) { return a.realizadoEm < b.realizadoEm ? 1 : -1; });
  }

  /** Ganhos no período [de, ate] (datas ISO, inclusive; omitido = sem limite). */
  function ganhos(state, de, ate) {
    var realizados = state.atendimentos.filter(function (a) {
      return !a.anuladoEm && (!de || a.data >= de) && (!ate || a.data <= ate);
    }).length;
    var lista = pagos(state).filter(function (a) {
      var d = a.pagamento.data;
      return (!de || d >= de) && (!ate || d <= ate);
    }).sort(function (a, b) { return a.pagamento.pagoEm < b.pagamento.pagoEm ? 1 : -1; });
    var total = 0;
    var porMetodo = {};
    var porServicoMapa = {};
    lista.forEach(function (a) {
      total += a.pagamento.valorCentavos;
      porMetodo[a.pagamento.metodo] = (porMetodo[a.pagamento.metodo] || 0) + a.pagamento.valorCentavos;
      var itens = Array.isArray(a.servicos) && a.servicos.length ? a.servicos : [{ servicoId: a.servicoId || null, servicoNome: a.servicoNome || 'Sem serviço informado', precoCentavos: a.precoTabelaCentavos || 0 }];
      var tabela = itens.reduce(function (n, x) { return n + (x.precoCentavos || 0); }, 0), alocado = 0;
      itens.forEach(function (x, i) {
        var parcela = i === itens.length - 1 ? a.pagamento.valorCentavos - alocado : (tabela ? Math.round(a.pagamento.valorCentavos * (x.precoCentavos || 0) / tabela) : 0);
        alocado += parcela;
        var k = x.servicoId || '';
        var s = porServicoMapa[k] || (porServicoMapa[k] = { servicoId: x.servicoId || null, nome: x.servicoNome || 'Sem serviço informado', quantidade: 0, totalCentavos: 0 });
        s.quantidade += 1; s.totalCentavos += parcela;
      });
    });
    var porServico = Object.keys(porServicoMapa).map(function (k) { return porServicoMapa[k]; })
      .sort(function (x, y) { return y.totalCentavos - x.totalCentavos; });
    return {
      totalCentavos: total,
      realizados: realizados,
      quantidade: lista.length,
      ticketMedioCentavos: lista.length ? Math.round(total / lista.length) : 0,
      porMetodo: porMetodo,
      porServico: porServico,
      lista: lista
    };
  }

  GS.Finance = {
    METODOS: METODOS,
    criarAtendimento: criarAtendimento,
    registrarPagamento: registrarPagamento,
    desfazerPagamento: desfazerPagamento,
    anularAtendimento: anularAtendimento,
    registrarChegada: registrarChegada,
    pendentesDePagamento: pendentesDePagamento,
    ganhos: ganhos
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = GS.Finance;
})(typeof globalThis !== 'undefined' ? globalThis : this);

