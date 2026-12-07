/* Barbearia do Ramon — fila inteligente do atendimento presencial: estados, estimativa de espera e prioridade das reservas.
 *
 * REGRAS (valem no servidor e na demonstração; funções puras):
 *  - Um barbeiro, uma cadeira: no máximo UM atendimento presencial em andamento.
 *  - Reservas CONFIRMADAS têm prioridade nos seus intervalos (data, hora, duração). Pendentes não bloqueiam a fila.
 *  - Um atendimento presencial só pode começar se [agora, agora + duração prevista) não invadir uma reserva confirmada.
 *  - A ordem é de chegada confirmada (primeiro a ser confirmado pelo Ramon, primeiro da fila). Quem aguarda confirmação não conta.
 *  - A ESTIMATIVA é uma simulação, nunca uma garantia: atendimento em andamento termina no previsto (se passou do previsto, assume
 *    mais alguns minutos); cada pessoa da fila começa no primeiro instante livre depois da anterior que não invada uma reserva;
 *    a espera é mostrada como FAIXA em minutos, sem horário de relógio.
 *  - Sem dados suficientes (fila fechada, serviço não escolhido) ou desatualizada (painel parado, atendimento muito além do previsto),
 *    a tela diz isso em vez de mostrar números.
 * Tempo interno: minutos a partir de "agora" (0 = agora). Valores monetários nunca passam por aqui, exceto o pagamento ao concluir. */
(function (root) {
  'use strict';
  var GS = (root.GS = root.GS || {});
  var U = GS.Util || require('../core/util.js');
  var Catalogo = GS.Catalogo || require('./catalogo.js');
  var Finance = GS.Finance || require('./finance.js');

  var ESTADOS = ['aguardando_confirmacao', 'na_fila', 'em_atendimento', 'concluido', 'desistente'];
  var ROTULOS = {
    aguardando_confirmacao: 'Aguardando confirmação', na_fila: 'Na fila', em_atendimento: 'Em atendimento', concluido: 'Concluído', desistente: 'Desistente'
  };
  var TRANSICOES = {
    aguardando_confirmacao: ['na_fila', 'desistente'],
    na_fila: ['em_atendimento', 'desistente'],
    em_atendimento: ['concluido', 'desistente'],
    concluido: [],
    desistente: []
  };
  var ATIVOS = ['aguardando_confirmacao', 'na_fila', 'em_atendimento'];

  var MIN_ATRASO = 5;            // se o atendimento passou do previsto, assume mais este tanto
  var ATRASO_DESATUALIZADO = 15; // além do previsto por mais que isto: estimativa marcada como desatualizada
  var PAINEL_PARADO_MIN = 5;     // painel sem sinal por este tempo, com gente esperando: desatualizada
  var HORIZONTE_MIN = 720;       // reservas consideradas: próximas 12 h

  function limpar(s) { return String(s === undefined || s === null ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim(); }
  /** Comparação de nomes para detectar a mesma pessoa pedindo duas vezes (sem acento, sem maiúsculas). */
  function nomeChave(n) { return limpar(n).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }

  function arredondar5(x, paraCima) { return (paraCima ? Math.ceil(x / 5) : Math.floor(x / 5)) * 5; }

  /** Reservas CONFIRMADAS que ainda importam, em minutos a partir de agora. agora = {data:'YYYY-MM-DD', min:número}. */
  function reservasRelativas(agendamentos, agora, duracaoPadrao) {
    var r = [];
    (agendamentos || []).forEach(function (a) {
      if (a.status !== 'confirmado') return;
      var dias = U.diasEntre ? U.diasEntre(agora.data, a.data) : diasEntre(agora.data, a.data);
      var ini = dias * 1440 + U.minutos(String(a.hora).slice(0, 5)) - agora.min;
      var dur = a.duracaoMin >= 5 ? a.duracaoMin : duracaoPadrao;
      if (ini + dur > 0 && ini < HORIZONTE_MIN) r.push({ ini: ini, fim: ini + dur, hora: String(a.hora).slice(0, 5), data: a.data });
    });
    return r.sort(function (x, y) { return x.ini - y.ini; });
  }
  function diasEntre(a, b) {
    var pa = a.split('-'), pb = b.split('-');
    return Math.round((Date.UTC(+pb[0], +pb[1] - 1, +pb[2]) - Date.UTC(+pa[0], +pa[1] - 1, +pa[2])) / 86400000);
  }

  /** Primeiro instante >= desde em que [t, t + dur) não invade nenhuma reserva. Devolve também o que empurrou. */
  function primeiroLivre(reservas, desde, dur) {
    var t = desde, empurrouPor = null, mexeu = true;
    while (mexeu) {
      mexeu = false;
      for (var i = 0; i < reservas.length; i++) {
        var r = reservas[i];
        if (r.fim > t && r.ini < t + dur) { t = r.fim; empurrouPor = r; mexeu = true; }
      }
    }
    return { inicio: t, empurrouPor: empurrouPor };
  }

  /** Atendimento presencial começando AGORA cabe antes das reservas? {cabe:true} ou {cabe:false, reserva}. */
  function cabeAgora(reservas, dur) {
    for (var i = 0; i < reservas.length; i++) {
      if (reservas[i].fim > 0 && reservas[i].ini < dur) return { cabe: false, reserva: reservas[i] };
    }
    return { cabe: true };
  }

  /** Minutos que ainda faltam para o atendimento em andamento terminar (previsto; se atrasou, assume mais MIN_ATRASO). */
  function restante(emAtendimento) {
    if (!emAtendimento) return 0;
    var falta = emAtendimento.duracaoMin - emAtendimento.decorridoMin;
    return falta > 0 ? falta : MIN_ATRASO;
  }

  /** Simula a fila. fila: [{id, duracaoMin}] na ordem. novo: {duracaoMin} (consulta hipotética, não entra na fila). */
  function simular(o) {
    var reservas = o.reservas || [];
    var cursor = restante(o.emAtendimento);
    var itens = [];
    var esperou = false; // acumulado: quem vem depois de alguém que esperou por uma reserva também está sendo afetado por ela
    (o.fila || []).forEach(function (e) {
      var p = primeiroLivre(reservas, cursor, e.duracaoMin);
      if (p.empurrouPor) esperou = true;
      itens.push({ id: e.id, inicioMin: p.inicio, esperouReserva: esperou });
      cursor = p.inicio + e.duracaoMin;
    });
    var novo = null;
    if (o.novo) {
      var q = primeiroLivre(reservas, cursor, o.novo.duracaoMin);
      novo = { inicioMin: q.inicio, esperouReserva: esperou || !!q.empurrouPor };
    }
    return { itens: itens, novo: novo };
  }

  /** Faixa em minutos (de, até) para uma espera estimada. Nunca promete: arredonda e alarga. */
  function faixa(esperaMin) {
    var m = Math.max(0, esperaMin);
    var de = arredondar5(m, false), ate = arredondar5(m * 1.25 + 5, true);
    if (ate <= de) ate = de + 5;
    if (m <= 2) de = 0;
    return { de: de, ate: ate };
  }
  function fmtMin(m) {
    if (m < 60) return m + ' min';
    var h = Math.floor(m / 60), r = m % 60;
    return h + ' h' + (r ? ' ' + r + ' min' : '');
  }
  function textoFaixa(f) { return f.de === 0 ? 'até cerca de ' + fmtMin(f.ate) : 'cerca de ' + fmtMin(f.de) + ' a ' + fmtMin(f.ate); }
  var AVISO_ESTIMATIVA = 'Estimativa, não é garantia: pode mudar com a chegada de clientes, atrasos e reservas.';

  /** Sinais de qualidade. painelParadoMin: minutos desde o último sinal do painel (null = desconhecido). */
  function qualidade(o) {
    var motivos = [];
    var temGente = (o.naFila > 0) || !!o.emAtendimento;
    if (o.painelParadoMin !== null && o.painelParadoMin !== undefined && o.painelParadoMin >= PAINEL_PARADO_MIN && temGente) motivos.push('painel_parado');
    if (o.emAtendimento && o.emAtendimento.decorridoMin > o.emAtendimento.duracaoMin + ATRASO_DESATUALIZADO) motivos.push('atendimento_atrasado');
    return { desatualizada: motivos.length > 0, motivos: motivos };
  }

  /* ----------------------------- operações locais (demonstração) ----------------------------- */

  /** O serviço do catálogo mudou (ou foi desativado) desde o pedido? O pedido mantém a cópia original (preço combinado). */
  function servicosOriginais(e) { return Array.isArray(e.servicos) ? e.servicos : (e.servicoId ? [{ servicoId: e.servicoId, servicoNome: e.servicoNome, precoCentavos: e.precoCentavos, duracaoMin: e.duracaoMin }] : []); }
  function selecaoAtual(state, e) { return Catalogo.selecionar(state, { servicoIds: servicosOriginais(e).map(function (s) { return s.servicoId; }) }, false); }
  function servicoMudou(state, e) {
    var atual = selecaoAtual(state, e), original = servicosOriginais(e);
    return !atual.ok || atual.servicos.length !== original.length || atual.servicos.some(function (s, i) { var o = original[i]; return !o || s.servicoNome !== o.servicoNome || s.precoCentavos !== o.precoCentavos || s.duracaoMin !== o.duracaoMin; });
  }
  function servicoAtual(state, e) {
    var itens = servicosOriginais(e).map(function (o) {
      var s = Catalogo.achar(state, o.servicoId);
      return s ? { id: s.id, nome: s.nome, precoCentavos: s.precoCentavos, duracaoMin: s.duracaoMin, ativo: !!s.ativo } : null;
    });
    if (!itens.length || itens.some(function (s) { return !s; })) return null;
    return { id: itens[0].id, nome: itens.map(function (s) { return s.nome; }).join(' + '), precoCentavos: itens.reduce(function (n, s) { return n + s.precoCentavos; }, 0), duracaoMin: itens.reduce(function (n, s) { return n + s.duracaoMin; }, 0), ativo: itens.every(function (s) { return s.ativo; }), servicos: itens };
  }

  function agoraRef(agora) { return { data: U.isoData(agora), min: U.minutos(U.horaAgora(agora)) }; }
  function lista(state) { return Array.isArray(state.fila) ? state.fila : []; }
  function ativos(state) { return lista(state).filter(function (e) { return ATIVOS.indexOf(e.estado) >= 0; }); }
  function agendamentosFuturos(state, agora) {
    var hoje = U.isoData(agora);
    return (state.agendamentos || []).filter(function (a) {
      return a.data > hoje && (a.status === 'pendente' || a.status === 'confirmado');
    }).slice().sort(function (a, b) {
      var x = a.data + ' ' + a.hora, y = b.data + ' ' + b.hora;
      return x < y ? -1 : x > y ? 1 : String(a.id).localeCompare(String(b.id));
    }).slice(0, 50).map(function (a) {
      return {
        id: String(a.id), nome: a.nome, data: a.data, hora: String(a.hora).slice(0, 5), status: a.status,
        servicoNome: a.servicoNome || null, duracaoMin: a.duracaoMin
      };
    });
  }
  function naFilaOrdenada(state) {
    return lista(state).filter(function (e) { return e.estado === 'na_fila'; })
      .sort(function (a, b) { return a.confirmadoEm < b.confirmadoEm ? -1 : a.confirmadoEm > b.confirmadoEm ? 1 : (a.id < b.id ? -1 : 1); });
  }
  function emAtendimento(state) { return lista(state).filter(function (e) { return e.estado === 'em_atendimento'; })[0] || null; }
  function duracaoDe(state, servicoId) {
    var s = servicoId ? Catalogo.achar(state, servicoId) : null;
    return s ? s.duracaoMin : state.config.duracaoMin;
  }
  function resumoSelecao(sel) {
    return sel && sel.servicos && sel.servicos.length ? { id: sel.servicoId, nome: sel.servicoNome, precoCentavos: sel.precoCentavos, duracaoMin: sel.duracaoMin, servicos: sel.servicos } : null;
  }
  function versaoSelecao(state, ids) {
    return (ids || []).map(function (id) { var s = Catalogo.achar(state, id); return s ? Catalogo.versao(s) : 'indisponivel'; }).join('.');
  }

  function criar(state, d, agora) {
    // 'qr' e 'site' são pedidos REMOTOS (aguardam confirmação); 'painel' é inclusão manual do Ramon (já entra na fila)
    var origem = d.origem === 'qr' ? 'qr' : (d.origem === 'site' ? 'site' : 'painel');
    var remoto = origem !== 'painel';
    if (!Array.isArray(state.fila)) state.fila = [];
    if (d.chave) {
      var ja = state.fila.filter(function (e) { return e.chave === d.chave; })[0];
      if (ja) return { ok: true, entrada: ja, repetido: true };
    }
    var nome = limpar(d.nome).slice(0, 60);
    if (!nome) return { ok: false, erro: 'Informe o nome (ou apelido).' };
    if (remoto && !state.config.filaAberta) return { ok: false, erro: 'A fila não está recebendo clientes agora.', codigo: 'fila_fechada' };
    if (remoto && agendamentosFuturos(state, agora).some(function (a) { return nomeChave(a.nome) === nomeChave(nome); })) {
      return { ok: false, codigo: 'agendamento_futuro', erro: 'Há um agendamento futuro com este nome. A entrada na fila fica disponível somente no dia agendado. Se não for você, fale com o Ramon.' };
    }
    var selecao = Catalogo.selecionar(state, d, remoto);
    if (!selecao.ok) return selecao;
    var versaoAtual = versaoSelecao(state, selecao.servicoIds);
    if ((d.servicosVersao || d.servicoVersao) && (d.servicosVersao || d.servicoVersao) !== versaoAtual) {
      var resumoAtual = resumoSelecao(selecao);
      resumoAtual.versao = versaoAtual;
      return { ok: false, codigo: 'servico_alterado', erro: 'Um dos serviços foi alterado enquanto você decidia. Confira o preço e a duração atuais e confirme de novo.', servico: resumoAtual, servicos: selecao.servicos.map(function (s) { return Object.assign({}, s, { versao: Catalogo.versao({ id: s.servicoId, nome: s.servicoNome, precoCentavos: s.precoCentavos, duracaoMin: s.duracaoMin }) }); }) };
    }
    if (remoto && ativos(state).some(function (e) { return e.origem !== 'painel' && nomeChave(e.nome) === nomeChave(nome); })) {
      return { ok: false, erro: 'Já existe uma solicitação ativa com esse nome.', codigo: 'ja_solicitou' };
    }
    var e = {
      id: U.uid('fil'), nome: nome, estado: origem === 'painel' ? 'na_fila' : 'aguardando_confirmacao', origem: origem,
      servicos: selecao.servicos, servicoIds: selecao.servicoIds,
      servicoId: selecao.servicoId, servicoNome: selecao.servicoNome, precoCentavos: selecao.servicos.length ? selecao.precoCentavos : null,
      duracaoMin: selecao.servicos.length ? selecao.duracaoMin : state.config.duracaoMin, chave: d.chave || null,
      criadoEm: agora.toISOString(), confirmadoEm: origem === 'painel' ? agora.toISOString() : null, iniciadoEm: null, encerradoEm: null, atendimentoId: null
    };
    state.fila.push(e);
    return { ok: true, entrada: e, repetido: false };
  }

  /** Muda o estado respeitando transições, o atendimento único e a prioridade das reservas. */
  function mudar(state, id, para, agora, op) {
    op = op || {};
    var e = lista(state).filter(function (x) { return x.id === id; })[0];
    if (!e) return { ok: false, erro: 'Cliente não encontrado na fila.' };
    if (TRANSICOES[e.estado].indexOf(para) < 0) return { ok: false, erro: 'Não é possível mudar de "' + ROTULOS[e.estado] + '" para "' + ROTULOS[para] + '".', codigo: 'transicao_invalida' };
    var ref = agoraRef(agora);
    if (para === 'na_fila') {
      if (e.servicoId && op.aceitarServico !== true && servicoMudou(state, e)) {
        return { ok: false, codigo: 'servico_mudou', erro: 'Um dos serviços deste pedido mudou ou foi desativado. Confira e confirme de novo para manter os serviços e preços originais.', original: { nome: e.servicoNome, precoCentavos: e.precoCentavos, duracaoMin: e.duracaoMin }, atual: servicoAtual(state, e) };
      }
      e.estado = 'na_fila'; e.confirmadoEm = agora.toISOString(); return { ok: true, entrada: e }; }
    if (para === 'em_atendimento') {
      if (emAtendimento(state)) return { ok: false, erro: 'Já existe um atendimento em andamento. Conclua-o antes de iniciar outro.', codigo: 'ja_em_atendimento' };
      var c = cabeAgora(reservasRelativas(state.agendamentos, ref, state.config.duracaoMin), e.duracaoMin);
      if (!c.cabe) return { ok: false, erro: 'Este atendimento (' + e.duracaoMin + ' min) invadiria a reserva confirmada das ' + c.reserva.hora + '. Agendamentos confirmados têm prioridade.', codigo: 'invade_reserva', reserva: { hora: c.reserva.hora } };
      e.estado = 'em_atendimento'; e.iniciadoEm = agora.toISOString();
      return { ok: true, entrada: e };
    }
    if (para === 'concluido') {
      var servicos = Array.isArray(e.servicos) ? e.servicos : (e.servicoId ? [{ servicoId: e.servicoId, servicoNome: e.servicoNome, precoCentavos: e.precoCentavos, duracaoMin: e.duracaoMin }] : []);
      if ((op.servicoIds && op.servicoIds.length) || op.servicoId) {
        var nova = Catalogo.selecionar(state, op, false);
        if (!nova.ok) return nova;
        servicos = nova.servicos;
      }
      var r = Finance.criarAtendimento(state, { origem: 'chegada', nome: e.nome, chave: 'fila:' + e.id, servicos: servicos }, agora);
      if (!r.ok) return r;
      var temValor = op.pagamento && op.pagamento.valor !== undefined && String(op.pagamento.valor).trim() !== '';
      if (temValor) {
        var p = Finance.registrarPagamento(state, r.atendimento.id, op.pagamento, agora);
        if (!p.ok) { state.atendimentos = state.atendimentos.filter(function (a) { return a.id !== r.atendimento.id; }); return p; }
      }
      e.estado = 'concluido'; e.encerradoEm = agora.toISOString(); e.atendimentoId = r.atendimento.id;
      return { ok: true, entrada: e, atendimento: r.atendimento };
    }
    e.estado = 'desistente'; e.encerradoEm = agora.toISOString();
    return { ok: true, entrada: e };
  }

  /* Visões no MESMO formato da API (servidor/rotas), para a demonstração. Só nome de quem está no painel; o público nunca recebe nomes. */
  function calcular(state, agora) {
    var ref = agoraRef(agora);
    var reservas = reservasRelativas(state.agendamentos, ref, state.config.duracaoMin);
    var ordem = naFilaOrdenada(state);
    var em = emAtendimento(state);
    var emRel = em ? { duracaoMin: em.duracaoMin, decorridoMin: Math.max(0, Math.floor((agora.getTime() - new Date(em.iniciadoEm).getTime()) / 60000)) } : null;
    var sim = simular({ emAtendimento: emRel, reservas: reservas, fila: ordem.map(function (e) { return { id: e.id, duracaoMin: e.duracaoMin }; }) });
    var q = qualidade({ naFila: ordem.length, emAtendimento: emRel, painelParadoMin: 0 }); // demonstração: o painel é esta mesma tela
    return { ref: ref, reservas: reservas, ordem: ordem, em: em, emRel: emRel, sim: sim, q: q };
  }
  function indice(l, id) { for (var i = 0; i < l.length; i++) if (l[i].id === id) return i; return -1; }
  function est(inicioMin) { var f = faixa(inicioMin); return { de: f.de, ate: f.ate, texto: textoFaixa(f) }; }
  function hhmm(min) { return U.hhmm(Math.min(1439, Math.max(0, min))); }
  function qa(q) { return { desatualizada: q.desatualizada, motivos: q.motivos, aviso: AVISO_ESTIMATIVA }; }

  function visaoPainel(state, agora) {
    var c = calcular(state, agora);
    var hoje = U.isoData(agora);
    var entradas = ativos(state).slice().sort(function (a, b) { return (a.confirmadoEm || '9') < (b.confirmadoEm || '9') ? -1 : 1; }).map(function (e) {
      var o = U.clone(e);
      if (e.servicoId) { var atual = servicoAtual(state, e); o.servicoMudou = servicoMudou(state, e); o.servicoAtual = atual; o.servicosAtuais = atual ? atual.servicos : []; }
      if (e.estado === 'na_fila') {
        var idx = indice(c.ordem, e.id);
        o.posicao = idx + 1;
        var item = c.sim.itens[idx];
        o.estimativa = Object.assign(est(item.inicioMin), { esperaPorReserva: item.esperouReserva });
        var cabe = cabeAgora(c.reservas, e.duracaoMin);
        o.cabeAgora = !c.em && cabe.cabe;
        o.invadeReserva = cabe.cabe ? null : cabe.reserva.hora;
      }
      if (e.estado === 'em_atendimento') { o.decorridoMin = c.emRel.decorridoMin; o.atrasoMin = Math.max(0, c.emRel.decorridoMin - e.duracaoMin); }
      return o;
    });
    var encerrados = lista(state).filter(function (e) { return (e.estado === 'concluido' || e.estado === 'desistente') && U.isoData(new Date(e.encerradoEm)) === hoje; })
      .sort(function (a, b) { return a.encerradoEm < b.encerradoEm ? 1 : -1; }).slice(0, 50).map(function (e) { return U.clone(e); });
    return {
      aberta: !!state.config.filaAberta,
      resumo: { naFila: c.ordem.length, aguardandoConfirmacao: ativos(state).filter(function (e) { return e.estado === 'aguardando_confirmacao'; }).length, emAtendimento: c.em ? 1 : 0 },
      entradas: entradas, encerradosHoje: encerrados, agendamentosFuturos: agendamentosFuturos(state, agora),
      reservas: c.reservas.map(function (r) { return { de: r.hora, ate: hhmm(U.minutos(r.hora) + (r.fim - r.ini)), data: r.data }; }),
      qr: { codigo: 'demonstracao', pronto: false, url: null, previa: null, aviso: 'Demonstração: não existe QR Code real nem fila real. Os pedidos de check-in desta demonstração são simulados neste navegador.' },
      desatualizada: c.q.desatualizada, motivos: c.q.motivos, aviso: AVISO_ESTIMATIVA, atualizadoEm: agora.toISOString()
    };
  }

  /** Consulta pública: só dados agregados e a estimativa para o serviço escolhido (nada é reservado). */
  function visaoPublica(state, agora, servicoIds) {
    var c = calcular(state, agora);
    var entrada = Array.isArray(servicoIds) ? { servicoIds: servicoIds } : { servicoId: servicoIds };
    var selecao = Catalogo.selecionar(state, entrada, false);
    if (!selecao.ok) return selecao;
    var srv = resumoSelecao(selecao);
    if (srv) srv.versao = versaoSelecao(state, selecao.servicoIds);
    var temCatalogo = Catalogo.ativos(state).length > 0;
    var durNovo = srv ? selecao.duracaoMin : (temCatalogo ? null : state.config.duracaoMin);
    var estimativa = null, semDados = null;
    if (!state.config.filaAberta) semDados = 'fila_fechada';
    else if (durNovo === null) semDados = 'escolha_servico';
    else {
      var r = simular({ emAtendimento: c.emRel, reservas: c.reservas, fila: c.ordem.map(function (e) { return { id: e.id, duracaoMin: e.duracaoMin }; }), novo: { duracaoMin: durNovo } });
      estimativa = Object.assign(est(r.novo.inicioMin), { esperaPorReserva: r.novo.esperouReserva });
    }
    var hoje = U.isoData(agora);
    return Object.assign({ ok: true, aberta: !!state.config.filaAberta, naFila: c.ordem.length, emAtendimento: !!c.em,
      reservasHoje: c.reservas.filter(function (r) { return r.data === hoje && r.fim > 0; }).slice(0, 5).map(function (r) { return { de: r.hora, ate: hhmm(U.minutos(r.hora) + (r.fim - r.ini)) }; }),
      servico: srv, servicos: selecao.servicos, estimativa: estimativa, semDados: semDados, atualizadoEm: agora.toISOString() }, qa(c.q));
  }

  /** O que a própria pessoa vê: o estado e a posição dela (sem nomes de terceiros). */
  function visaoPropria(state, agora, id) {
    var e = lista(state).filter(function (x) { return x.id === id; })[0];
    if (!e) return null;
    var c = calcular(state, agora);
    var v = { estado: e.estado, rotulo: ROTULOS[e.estado], servicos: servicosOriginais(e), servico: e.servicoNome ? { nome: e.servicoNome, precoCentavos: e.precoCentavos, duracaoMin: e.duracaoMin } : null };
    if (e.estado === 'na_fila') {
      var idx = indice(c.ordem, e.id);
      if (idx >= 0) {
        var item = c.sim.itens[idx];
        v.posicao = idx + 1; v.pessoasNaFrente = idx; v.emAtendimento = !!c.em;
        v.estimativa = Object.assign(est(item.inicioMin), { esperaPorReserva: item.esperouReserva });
      }
    }
    return Object.assign(v, qa(c.q), { atualizadoEm: agora.toISOString() });
  }

  GS.Fila = {
    ESTADOS: ESTADOS, ROTULOS: ROTULOS, TRANSICOES: TRANSICOES, ATIVOS: ATIVOS,
    MIN_ATRASO: MIN_ATRASO, ATRASO_DESATUALIZADO: ATRASO_DESATUALIZADO, PAINEL_PARADO_MIN: PAINEL_PARADO_MIN, HORIZONTE_MIN: HORIZONTE_MIN, AVISO_ESTIMATIVA: AVISO_ESTIMATIVA,
    limpar: limpar, nomeChave: nomeChave, diasEntre: diasEntre,
    reservasRelativas: reservasRelativas, primeiroLivre: primeiroLivre, cabeAgora: cabeAgora, restante: restante, simular: simular,
    faixa: faixa, fmtMin: fmtMin, textoFaixa: textoFaixa, qualidade: qualidade,
    agoraRef: agoraRef, lista: lista, ativos: ativos, agendamentosFuturos: agendamentosFuturos, naFilaOrdenada: naFilaOrdenada, emAtendimento: emAtendimento, duracaoDe: duracaoDe,
    criar: criar, mudar: mudar, visaoPainel: visaoPainel, visaoPublica: visaoPublica, visaoPropria: visaoPropria
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = GS.Fila;
})(typeof globalThis !== 'undefined' ? globalThis : this);

