/* Barbearia do Ramon — store do painel conectado ao servidor. Mesma interface do store local (js/app/store.js), mas:
 *  - as ações são assíncronas (devolvem Promise<{ok,...}>);
 *  - o servidor é a única fonte da verdade: depois de cada ação o estado é relido do servidor;
 *  - ações idênticas em andamento são fundidas (duplo toque não envia duas vezes) e os envios levam chave de idempotência. */
(function (root) {
  'use strict';
  var GS = (root.GS = root.GS || {});

  GS.criarStoreApi = function () {
    var api = GS.criarClienteApi();
    var U = GS.Util;
    var estado = GS.State.estadoVazio();
    var filaEstado = null; // visão da fila presencial (vem de /api/admin/fila)
    var proprietarioResumo = null;
    var info = { logado: false, email: '', papel: '', verificado: false, carregado: false, carregando: false, erroCarga: null, online: root.navigator ? root.navigator.onLine !== false : true, ocupados: 0 };
    var ouvintes = [];
    var emVoo = {};

    function avisar(motivo) { ouvintes.forEach(function (f) { try { f(estado, motivo); } catch (e) { /* ignora */ } }); }

    var cargaSeq = 0, cargaAplicada = 0, emCarga = 0;
    function carregar() {
      var minha = ++cargaSeq; emCarga++;
      info.carregando = true; avisar('ocupado');
      return Promise.all([api.chamar('GET', '/api/admin/estado'), api.chamar('GET', '/api/admin/fila')]).then(function (rs) {
        var r = rs[0];
        info.carregando = --emCarga > 0;
        if (r.ok) {
          // uma recarga iniciada ANTES de outra que já foi aplicada traz um retrato mais antigo (ex.: a atualização automática
          // em voo quando o Ramon confirma um horário): entregue por último, ela desfaria a mudança na tela. Descarta.
          if (minha > cargaAplicada) {
            cargaAplicada = minha;
            estado = r.estado; info.publicacao = r.publicacao || null; info.carregado = true; info.erroCarga = null; info.online = true;
            if (rs[1].ok) filaEstado = rs[1].fila;
          }
        } else { info.erroCarga = r; if (r.rede) info.online = false; }
        avisar();
        return r;
      });
    }

    /** Só a fila (leve): usada na atualização automática da tela Fila. */
    function carregarFila() {
      return api.chamar('GET', '/api/admin/fila').then(function (r) {
        if (r.ok) { filaEstado = r.fila; info.online = true; avisar(); }
        else if (r.rede) { info.online = false; avisar(); }
        return r;
      });
    }

    var proprietarioEmVoo = null;
    function carregarProprietario() {
      if (proprietarioEmVoo) return proprietarioEmVoo; // carga inicial e entrada pela navegação não duplicam a requisição
      var p = api.chamar('GET', '/api/proprietario/resumo').then(function (r) {
        if (r.ok) { proprietarioResumo = r.resumo; info.online = true; avisar(); }
        else if (r.rede) { info.online = false; avisar(); }
        return r;
      });
      proprietarioEmVoo = p;
      var livre = function () { if (proprietarioEmVoo === p) proprietarioEmVoo = null; };
      p.then(livre, livre);
      return p;
    }

    /** Executa uma ação de escrita. Mesma chave em andamento → devolve a mesma Promise (sem duplicar). */
    function acao(chave, metodo, caminho, corpo, opcoes) {
      if (emVoo[chave]) return emVoo[chave];
      info.ocupados++; avisar('ocupado');
      var p = api.chamar(metodo, caminho, corpo, opcoes).then(function (r) {
        if (r.ok) { info.online = true; return carregar().then(function () { return r; }); }
        if (r.rede) info.online = false;
        else if (r.status === 409 || r.status === 404) return carregar().then(function () { return r; }); // outro aparelho mudou algo: mostra o estado atual
        return r;
      }).then(function (r) {
        delete emVoo[chave]; info.ocupados--;
        avisar(r.ok ? 'ocupado' : undefined); // falhou: redesenha para desfazer o que a tela mostrava (ex.: chave que não foi alterada)
        return r;
      });
      emVoo[chave] = p;
      return p;
    }

    api.assinar(function (ev) {
      if (ev === 'sessao-expirada' && info.logado) { info.logado = false; info.carregado = false; proprietarioResumo = null; estado = GS.State.estadoVazio(); avisar(); }
    });
    if (root.addEventListener) {
      root.addEventListener('online', function () { info.online = true; avisar(); if (info.logado) carregar(); });
      root.addEventListener('offline', function () { info.online = false; avisar(); });
    }

    var tokenSeguro = function () { return GS.tokenSeguro(); };
    var chaveId = function (prefixo) { return prefixo + U.uid('k').replace(/[^A-Za-z0-9_-]/g, ''); };
    var semAcao = function () { return Promise.resolve({ ok: false, erro: 'Não disponível quando conectado ao servidor.' }); };

    return {
      modo: 'api',
      estado: function () { return estado; },
      agora: function () { return U.now(); },
      assinar: function (f) { ouvintes.push(f); },
      armazenamento: function () { return 'servidor'; },
      situacao: function () { return info; },

      /* sessão */
      verificarSessao: function () {
        return api.chamar('GET', '/api/admin/sessao').then(function (r) {
          info.verificado = true;
          if (r.ok) { proprietarioResumo = null; api.definirCsrf(r.csrf); info.logado = true; info.email = r.admin.email; info.papel = r.admin.papel || ''; } else { info.logado = false; }
          if (r.rede) info.online = false;
          avisar();
          return r;
        });
      },
      entrar: function (email, senha) {
        return api.chamar('POST', '/api/admin/login', { email: email, senha: senha }).then(function (r) {
          if (!r.ok) return r;
          api.definirCsrf(r.csrf); info.logado = true; info.email = r.admin.email; info.papel = r.admin.papel || ''; info.verificado = true; info.erroCarga = null;
          return carregar().then(function () { return r; });
        });
      },
      estadoInscricao: function () { return api.chamar('GET', '/api/admin/inscricao', null, { admin: false }); },
      inscreverRamon: function (dados) { return api.chamar('POST', '/api/admin/inscricao', dados, { admin: false }); },
      sair: function () {
        return api.chamar('POST', '/api/admin/logout', {}, { admin: false }).then(function (r) {
          api.definirCsrf(null); info.logado = false; info.carregado = false; proprietarioResumo = null; estado = GS.State.estadoVazio(); avisar();
          return r;
        });
      },
      recarregar: carregar,
      recarregarFila: carregarFila,
      carregarProprietario: carregarProprietario,
      resumoProprietario: function () { return proprietarioResumo; },
      definirSituacaoCobranca: function (id, situacao) {
        return api.chamar('PUT', '/api/proprietario/cobrancas/' + encodeURIComponent(id) + '/situacao', { situacao: situacao }).then(function (r) {
          if (r.ok) { proprietarioResumo = r.resumo; avisar(); }
          return r;
        });
      },

      notificarRamon: function () { return api.chamar('POST', '/api/proprietario/notificar-ramon', {}); },

      /* fila presencial: o servidor decide estados, ordem e estimativas; aqui só vão os pedidos */
      fila: function () { return filaEstado; },
      definirFilaAberta: function (aberta) { return acao('fila-aberta', 'PUT', '/api/admin/fila/config', { aberta: !!aberta }); },
      trocarCodigoQR: function () { return acao('fila-codigo', 'POST', '/api/admin/fila/codigo', {}); },
      filaAdicionar: function (d) {
        var chave = d.chave || tokenSeguro();
        var corpo = { nome: d.nome, chave: chave };
        if (d.servicoIds && d.servicoIds.length) corpo.servicoIds = d.servicoIds;
        return acao('fila-add:' + chave, 'POST', '/api/admin/fila', corpo);
      },
      filaConfirmar: function (id, op) { return acao('fila-conf:' + id + (op && op.aceitarServico ? ':ok' : ''), 'POST', '/api/admin/fila/' + encodeURIComponent(id) + '/confirmar', op && op.aceitarServico ? { aceitarServico: true } : {}); },
      filaIniciar: function (id) { return acao('fila-ini:' + id, 'POST', '/api/admin/fila/' + encodeURIComponent(id) + '/iniciar', {}); },
      filaConcluir: function (id, p) {
        var corpo = {};
        if (p && p.valor !== undefined && String(p.valor).trim() !== '') { corpo.valor = p.valor; corpo.metodo = p.metodo; }
        if (p && p.servicoIds && p.servicoIds.length) corpo.servicoIds = p.servicoIds;
        return acao('fila-fim:' + id, 'POST', '/api/admin/fila/' + encodeURIComponent(id) + '/concluir', corpo);
      },
      filaDesistir: function (id) { return acao('fila-des:' + id, 'POST', '/api/admin/fila/' + encodeURIComponent(id) + '/desistir', {}); },

      /* configuração */
      /* avisos push (só leitura/gravação da assinatura deste aparelho; não recarrega o estado) */
      pushEstado: function (endpoint) { return api.chamar('GET', '/api/admin/push' + (endpoint ? '?endpoint=' + encodeURIComponent(endpoint) : '')); },
      pushAssinar: function (assinatura) { return api.chamar('POST', '/api/admin/push/assinar', assinatura); },
      pushCancelar: function (endpoint) { return api.chamar('POST', '/api/admin/push/cancelar', { endpoint: endpoint }); },
      definirAgendamentoAtivo: function (ativo) { return acao('cfg-ag', 'PUT', '/api/admin/config/agendamento', { ativo: !!ativo }); },
      definirFuncionamentoSemana: function (ativo, semana) { return acao('func-sem', 'PUT', '/api/admin/funcionamento/semana', { ativo: !!ativo, semana: semana }); },
      definirFuncionamentoManual: function (corpo) { return acao('func-man', 'PUT', '/api/admin/funcionamento/manual', corpo); },
      definirWhatsapp: function (texto) { return acao('cfg-wa', 'PUT', '/api/admin/config/whatsapp', { whatsapp: texto }); },
      definirInstagram: function (texto) { return acao('cfg-ig', 'PUT', '/api/admin/config/instagram', { instagram: texto }); },
      definirSemana: function (semana, duracao) { return acao('cfg-semana', 'PUT', '/api/admin/config/semana', { semana: semana, duracaoMin: Number(duracao) }); },
      adicionarBloqueio: function (d) { return acao('blq-add:' + JSON.stringify(d), 'POST', '/api/admin/bloqueios', d); },
      removerBloqueio: function (id) { return acao('blq-del:' + id, 'DELETE', '/api/admin/bloqueios/' + encodeURIComponent(id), {}); },

      /* catálogo de serviços e preços: o servidor valida e guarda; o preço digitado vai como texto em reais */
      criarServico: function (d) {
        return acao('srv-novo:' + JSON.stringify(d), 'POST', '/api/admin/servicos', { nome: d.nome, descricao: d.descricao, preco: d.preco, duracaoMin: d.duracaoMin, combinado: !!d.combinado });
      },
      atualizarServico: function (id, d) {
        return acao('srv-edit:' + id, 'PUT', '/api/admin/servicos/' + encodeURIComponent(id), { nome: d.nome, descricao: d.descricao, preco: d.preco, duracaoMin: d.duracaoMin, combinado: !!d.combinado });
      },
      definirServicoAtivo: function (id, ativo) {
        return acao('srv-ativo:' + id, 'PUT', '/api/admin/servicos/' + encodeURIComponent(id) + '/ativo', { ativo: !!ativo });
      },

      /* promoções e avisos ao cliente: o servidor valida, converte o horário no fuso da barbearia e guarda */
      criarPromocao: function (d) { return acao('prm-novo:' + JSON.stringify(d), 'POST', '/api/admin/promocoes', d); },
      atualizarPromocao: function (id, d) { return acao('prm-edit:' + id, 'PUT', '/api/admin/promocoes/' + encodeURIComponent(id), d); },
      encerrarPromocao: function (id) { return acao('prm-fim:' + id, 'POST', '/api/admin/promocoes/' + encodeURIComponent(id) + '/encerrar', {}); },
      removerPromocao: function (id) { return acao('prm-del:' + id, 'DELETE', '/api/admin/promocoes/' + encodeURIComponent(id), {}); },
      criarAviso: function (d) { return acao('avs-novo:' + JSON.stringify(d), 'POST', '/api/admin/avisos', d); },
      encerrarAviso: function (id, op) { return acao('avs-fim:' + id, 'POST', '/api/admin/avisos/' + encodeURIComponent(id) + '/encerrar', op && op.reabrir ? { reabrir: true } : {}); },
      conferirFechamento: function (d) { return api.chamar('POST', '/api/admin/fechamentos/conferir', d); }, // só leitura: não recarrega o estado
      criarFechamento: function (d) { return acao('fch-novo:' + JSON.stringify(d), 'POST', '/api/admin/fechamentos', d); },
      resultadoPromocao: function (id) { return api.chamar('GET', '/api/admin/promocoes/' + encodeURIComponent(id) + '/resultado'); },
      removerAviso: function (id) { return acao('avs-del:' + id, 'DELETE', '/api/admin/avisos/' + encodeURIComponent(id), {}); },

      /* agenda */
      criarAgendamento: function (d) {
        var chave = d.chave || chaveId('pnl');
        var corpo = { nome: d.nome, data: d.data, hora: d.hora, obs: d.obs };
        if (d.servicoIds && d.servicoIds.length) corpo.servicoIds = d.servicoIds; // só os serviços; preço e duração vêm do catálogo no servidor
        return acao('ag-novo:' + chave, 'POST', '/api/admin/agendamentos', corpo, { chave: chave });
      },
      confirmar: function (id) { return acao('ag-conf:' + id, 'POST', '/api/admin/agendamentos/' + encodeURIComponent(id) + '/confirmar', {}); },
      cancelar: function (id, quem) { return acao('ag-canc:' + id, 'POST', '/api/admin/agendamentos/' + encodeURIComponent(id) + '/cancelar', { quem: quem === 'cliente' ? 'cliente' : 'ramon' }); },
      marcarFalta: function (id) { return acao('ag-falta:' + id, 'POST', '/api/admin/agendamentos/' + encodeURIComponent(id) + '/falta', {}); },
      realizar: function (id, pagamento) {
        var corpo = pagamento && pagamento.valor !== undefined && String(pagamento.valor).trim() !== '' ? { valor: pagamento.valor, metodo: pagamento.metodo } : {};
        if (pagamento && pagamento.servicoIds && pagamento.servicoIds.length) corpo.servicoIds = pagamento.servicoIds;
        return acao('ag-real:' + id, 'POST', '/api/admin/agendamentos/' + encodeURIComponent(id) + '/realizar', corpo);
      },

      /* atendimentos e pagamentos: o servidor decide o que é receita; aqui só vão os dados digitados */
      registrarChegada: function (d) {
        var corpo = { nome: d.nome, chave: d.chave };
        if (d.valor !== undefined && String(d.valor).trim() !== '') { corpo.valor = d.valor; corpo.metodo = d.metodo; }
        if (d.servicoIds && d.servicoIds.length) corpo.servicoIds = d.servicoIds;
        return acao('chegada:' + d.chave, 'POST', '/api/admin/atendimentos', corpo);
      },
      registrarPagamento: function (atendimentoId, d) {
        return acao('pag:' + atendimentoId, 'POST', '/api/admin/atendimentos/' + encodeURIComponent(atendimentoId) + '/pagamento', { valor: d.valor, metodo: d.metodo });
      },
      desfazerPagamento: function (atendimentoId) {
        return acao('pag-desf:' + atendimentoId, 'POST', '/api/admin/atendimentos/' + encodeURIComponent(atendimentoId) + '/desfazer-pagamento', {});
      },
      anularAtendimento: function (atendimentoId) {
        return acao('at-anular:' + atendimentoId, 'POST', '/api/admin/atendimentos/' + encodeURIComponent(atendimentoId) + '/anular', {});
      },

      /* demonstração: não existe quando conectado (dados fictícios nunca vão para o banco real) */
      carregarDemonstracao: semAcao,
      limparTudo: semAcao
    };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

