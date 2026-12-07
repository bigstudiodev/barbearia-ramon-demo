/* Barbearia do Ramon — store do SITE público no modo conectado. Só enxerga o que a API pública entrega:
 * configuração de contato, serviços ativos com preço e horários livres (sem nomes de clientes, sem valores recebidos).
 * Pedidos de agendamento levam chave de idempotência. Preço e duração do serviço NUNCA são enviados: o servidor usa os do catálogo. */
(function (root) {
  'use strict';
  var GS = (root.GS = root.GS || {});

  GS.criarStorePublico = function () {
    var api = GS.criarClienteApi();
    var U = GS.Util;
    var cfg = { agendamentoAtivo: false, whatsapp: '', instagram: '', funcionamento: { salaoAberto: true, filaAberta: true, agendaAberta: true }, publicacao: { avisoAtivo: false, suspenso: false, suspenderEm: null } };
    var servicos = [];
    var promocoes = []; // promoções valendo agora (título e término), para o selo e o contador do site
    var avisos = [];    // avisos do Ramon ao cliente, já filtrados pelo servidor
    var filaPor = {};    // consulta de espera por serviço ('' = sem serviço): { carregando, carregado, erro, dados }
    var vagasPor = {};   // id do serviço ('' = sem serviço) -> { carregando, carregado, erro, datas }
    var erroGeral = null;
    var carregouBase = false;
    var ouvintes = [];
    var emVoo = null;
    var desafio = null; // desafio de prova de trabalho já pedido (e sendo resolvido em segundo plano)

    function atraso(ms) { return new Promise(function (ok) { root.setTimeout(ok, ms); }); }
    function chaveV(ids) { return Array.isArray(ids) ? ids.map(String).join(',') : (ids ? String(ids) : ''); }

    /** Pede o desafio e começa a resolvê-lo enquanto a pessoa preenche o formulário. */
    function preparar() {
      if (desafio && Date.now() - desafio.em < 10 * 60 * 1000) return desafio.pronto;
      var p = { em: Date.now() };
      p.pronto = api.chamar('GET', '/api/publico/desafio', null, { admin: false }).then(function (r) {
        if (!r.ok) { if (desafio === p) desafio = null; return r; } // falha (ex.: sem rede): não guarda o erro, a próxima tentativa pede de novo
        p.em = Date.now();
        p.token = r.token; p.minMs = r.minMs;
        return GS.Pow.resolver(r.token, r.bits).then(function (nonce) { p.nonce = nonce; return { ok: true }; });
      });
      desafio = p;
      return p.pronto;
    }

    function avisar(motivo) { ouvintes.forEach(function (f) { try { f(motivo); } catch (e) { /* ignora */ } }); }

    function textoErro(r) {
      return r.rede ? 'Não foi possível carregar os horários. Confira sua conexão.' : 'Não foi possível carregar as informações agora.';
    }

    function buscarVagas(k) {
      var caminho = '/api/publico/disponibilidade' + (k ? '?servicos=' + encodeURIComponent(k) : '');
      return api.chamar('GET', caminho, null, { admin: false }).then(function (r) {
        var atual = vagasPor[k] || { carregando: false, carregado: false, erro: null, datas: [] };
        if (r.ok) vagasPor[k] = { carregando: false, carregado: true, erro: null, datas: r.datas || [] };
        else if (r.status === 404) vagasPor[k] = { carregando: false, carregado: false, erro: 'Esse serviço não está mais disponível.', datas: [], indisponivel: true };
        else vagasPor[k] = { carregando: false, carregado: atual.carregado, erro: textoErro(r), datas: atual.datas };
        return r;
      });
    }

    function buscarFila(k) {
      return api.chamar('GET', '/api/publico/fila' + (k ? '?servicos=' + encodeURIComponent(k) : ''), null, { admin: false }).then(function (r) {
        var atual = filaPor[k] || { carregando: false, carregado: false, erro: null, dados: null };
        if (r.ok) filaPor[k] = { carregando: false, carregado: true, erro: null, dados: r };
        else if (r.status === 404) filaPor[k] = { carregando: false, carregado: false, erro: 'Esse serviço não está mais disponível.', dados: null, indisponivel: true };
        else filaPor[k] = { carregando: false, carregado: atual.carregado, erro: r.rede ? 'Sem conexão: a espera mostrada pode estar desatualizada.' : 'Não foi possível atualizar a espera agora.', dados: atual.dados };
        return r;
      });
    }

    function carregar() {
      if (emVoo) return emVoo;
      Object.keys(vagasPor).forEach(function (k) { vagasPor[k].carregando = true; });
      avisar();
      if (!vagasPor['']) vagasPor[''] = { carregando: true, carregado: false, erro: null, datas: [] };
      emVoo = Promise.all([
        api.chamar('GET', '/api/publico/config', null, { admin: false }),
        api.chamar('GET', '/api/publico/servicos', null, { admin: false })
      ].concat(Object.keys(vagasPor).map(buscarVagas))).then(function (rs) {
        var falha = rs.filter(function (r) { return !r.ok && r.status !== 404; })[0];
        if (falha) {
          // mantém o que já estava na tela, se houver, e avisa com clareza
          erroGeral = textoErro(falha);
        } else {
          erroGeral = null;
          cfg = { agendamentoAtivo: !!rs[0].agendamentoAtivo, whatsapp: rs[0].whatsapp || '', instagram: rs[0].instagram || '', funcionamento: rs[0].funcionamento || cfg.funcionamento, publicacao: rs[0].publicacao || { avisoAtivo: false, suspenso: false, suspenderEm: null } };
          servicos = rs[1].servicos || [];
          promocoes = rs[1].promocoes || [];
          avisos = rs[0].avisos || [];
          carregouBase = true;
        }
        Object.keys(vagasPor).forEach(function (k) { vagasPor[k].carregando = false; });
        emVoo = null;
        avisar();
        return rs;
      });
      return emVoo;
    }

    return {
      modo: 'api',
      estado: function () { return { config: cfg, servicos: servicos, promocoesAtivas: promocoes, avisosAtivos: avisos }; },
      /** Horários livres para o serviço escolhido (ou, sem serviço, os horários padrão). Busca na primeira vez. */
      vagas: function (servicoIds) {
        var k = chaveV(servicoIds);
        if (!vagasPor[k]) {
          vagasPor[k] = { carregando: true, carregado: false, erro: null, datas: [] };
          buscarVagas(k).then(function () { avisar(); });
        }
        var v = vagasPor[k];
        return { carregando: v.carregando, carregado: v.carregado && carregouBase, erro: v.erro, datas: v.datas, indisponivel: !!v.indisponivel };
      },
      /** Consulta de espera (não reserva nada). Busca na primeira vez; use atualizarFila() para renovar. */
      fila: function (servicoIds) {
        var k = chaveV(servicoIds);
        if (!filaPor[k]) { filaPor[k] = { carregando: true, carregado: false, erro: null, dados: null }; buscarFila(k).then(function () { avisar('fila'); }); }
        return filaPor[k];
      },
      atualizarFila: function () { return Promise.all(Object.keys(filaPor).map(buscarFila)).then(function () { avisar('fila'); }); },
      /** Pedido de check-in (só entra na fila depois da confirmação do Ramon). token: código secreto gerado no navegador. */
      checkin: function (d) {
        return preparar().then(function (ok) {
          var p = desafio;
          if (!ok.ok) { desafio = null; return ok; }
          return atraso(Math.max(0, (p.minMs || 0) + 150 - (Date.now() - p.em))).then(function () {
            desafio = null;
            var corpo = { nome: d.nome, codigo: d.codigo, token: d.token, desafio: p.token, nonce: p.nonce, contato_extra: d.contatoExtra || '' };
            if (d.servicoIds && d.servicoIds.length) corpo.servicoIds = d.servicoIds; // só os identificadores; preço e duração vêm do servidor
            if (d.servicosVersao) corpo.servicosVersao = d.servicosVersao;
            return api.chamar('POST', '/api/publico/fila/checkin', corpo, { admin: false });
          });
        });
      },
      filaMinha: function (token) { return api.chamar('GET', '/api/publico/fila/minha', null, { admin: false, cabecalhos: { 'X-Fila-Token': token } }); },
      filaDesistir: function (token) { return api.chamar('POST', '/api/publico/fila/desistir', {}, { admin: false, cabecalhos: { 'X-Fila-Token': token } }); },
      acompanharAgendamento: function (token) { return api.chamar('GET', '/api/publico/acompanhamento/agendamento', null, { admin: false, cabecalhos: { 'X-Acompanhamento-Token': token } }); },
      situacao: function () { return { erro: erroGeral, carregando: !!emVoo, carregado: carregouBase }; },
      agora: function () { return U.now(); },
      assinar: function (f) { ouvintes.push(f); },
      recarregar: carregar,
      armazenamento: function () { return 'servidor'; },
      prepararDesafio: preparar,
      /** Envia o pedido junto com a prova de trabalho. Cada desafio vale uma vez: depois de usar, o próximo é pedido de novo. */
      criarAgendamento: function (d) {
        return preparar().then(function (ok) {
          var p = desafio;
          if (!ok.ok) { desafio = null; return ok; }
          // respeita o tempo mínimo humano desde a emissão do desafio
          return atraso(Math.max(0, (p.minMs || 0) + 150 - (Date.now() - p.em))).then(function () {
            desafio = null;
            var corpo = { nome: d.nome, data: d.data, hora: d.hora, obs: d.obs, desafio: p.token, nonce: p.nonce, contato_extra: d.contatoExtra || '' };
            if (d.servicoIds && d.servicoIds.length) corpo.servicoIds = d.servicoIds; // só os serviços escolhidos; preço e duração vêm do servidor
            return api.chamar('POST', '/api/publico/agendamentos', corpo, { chave: d.chave, admin: false });
          });
        });
      }
    };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

