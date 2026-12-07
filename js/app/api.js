/* Barbearia do Ramon — cliente HTTP da API. Trata tempo esgotado, falta de conexão e erros do servidor com mensagens claras.
 * Nunca lança exceção: devolve sempre {ok:true,...} ou {ok:false, erro, codigo, rede?, status?}. */
(function (root) {
  'use strict';
  var GS = (root.GS = root.GS || {});

  GS.criarClienteApi = function (opcoes) {
    opcoes = opcoes || {};
    var base = opcoes.base || GS.API_BASE || ''; // GS.API_BASE: ponto de configuração para PWA/app (ver docs/PWA-E-CAPACITOR.md)
    var csrf = null;
    var ouvintes = [];

    function avisar(evento) { ouvintes.forEach(function (f) { try { f(evento); } catch (e) { /* ignora */ } }); }

    function chamar(metodo, caminho, corpo, o) {
      o = o || {};
      var ctl = typeof root.AbortController === 'function' ? new root.AbortController() : null;
      var temporizador = ctl ? root.setTimeout(function () { ctl.abort(); }, o.timeoutMs || 15000) : null;
      var headers = { Accept: 'application/json' };
      if (metodo !== 'GET') headers['Content-Type'] = 'application/json';
      if (csrf && metodo !== 'GET') headers['X-CSRF-Token'] = csrf;
      if (o.chave) headers['Idempotency-Key'] = o.chave;
      if (o.cabecalhos) Object.keys(o.cabecalhos).forEach(function (k) { headers[k] = o.cabecalhos[k]; });
      return root.fetch(base + caminho, {
        method: metodo, headers: headers, credentials: 'same-origin', cache: 'no-store',
        body: metodo === 'GET' ? undefined : JSON.stringify(corpo || {}),
        signal: ctl ? ctl.signal : undefined
      }).then(function (r) {
        return r.json().catch(function () { return null; }).then(function (json) {
          if (r.ok) return json || { ok: true };
          var erro = { ok: false, status: r.status, codigo: json && json.codigo, erro: (json && json.erro) || 'Não foi possível concluir (erro ' + r.status + ').' };
          if (json && json.tentarEmSeg) erro.tentarEmSeg = json.tentarEmSeg;
          if (json && json.servico) erro.servico = json.servico;                       // serviço atual (servico_alterado)
          if (json && json.original) { erro.original = json.original; erro.atual = json.atual; } // servico_mudou
          if (r.status === 401 && o.admin !== false && caminho !== '/api/admin/login' && caminho !== '/api/admin/sessao') avisar('sessao-expirada');
          // 503 por suspensão do site é resposta do servidor (com mensagem própria), não falha de rede: o site público se atualiza e mostra a suspensão
          if (r.status === 503 && erro.codigo !== 'site_temporariamente_indisponivel') { erro.rede = true; erro.erro = 'O servidor está indisponível no momento. Tente novamente em instantes.'; }
          if (r.status === 429 && !erro.erro) erro.erro = 'Muitas tentativas. Aguarde um pouco.';
          return erro;
        });
      }, function (e) {
        var tempo = e && e.name === 'AbortError';
        return {
          ok: false, rede: true, codigo: tempo ? 'tempo_esgotado' : 'sem_conexao',
          erro: tempo ? 'A resposta demorou demais. Confira a conexão e tente de novo: o pedido não será duplicado.'
            : 'Sem conexão com o servidor. Confira a internet e tente de novo.'
        };
      }).then(function (res) { if (temporizador) root.clearTimeout(temporizador); return res; });
    }

    return {
      chamar: chamar,
      definirCsrf: function (t) { csrf = t || null; },
      assinar: function (f) { ouvintes.push(f); }
    };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
