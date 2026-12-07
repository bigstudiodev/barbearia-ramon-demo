/* Barbearia do Ramon — catálogo de serviços e preços (administrado pelo Ramon).
 * Regras:
 *  - Nada vem pré-cadastrado: sem serviços cadastrados, o catálogo fica vazio e tudo funciona como antes.
 *  - Serviço combinado é um item único do catálogo (nome, preço e duração próprios).
 *  - Serviços não são apagados, só desativados; desativado some do site e não pode ser reservado.
 *  - Reservas e atendimentos guardam uma CÓPIA (nome, preço e duração) do serviço no momento: mudar o preço depois
 *    nunca altera o histórico.
 *  - Promoção valendo (js/domain/promocoes.js) muda o preço copiado para novas reservas; o preço base do catálogo não muda.
 *  - Valores em centavos (inteiros). */
(function (root) {
  'use strict';
  var GS = (root.GS = root.GS || {});
  var U = GS.Util || require('../core/util.js');

  var LIMITES = { nomeMax: 60, descricaoMax: 140, precoMaxCentavos: 100000000, duracaoMin: 10, duracaoMax: 480 };

  function limpo(s) { return String(s === undefined || s === null ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim(); }

  /** Valida e normaliza os dados digitados. preco: texto ('40', '40,50') ou precoCentavos (inteiro). */
  function validar(dados) {
    dados = dados || {};
    var nome = limpo(dados.nome);
    if (!nome) return { ok: false, campo: 'nome', erro: 'Informe o nome do serviço.' };
    if (nome.length > LIMITES.nomeMax) return { ok: false, campo: 'nome', erro: 'O nome deve ter no máximo ' + LIMITES.nomeMax + ' caracteres.' };
    var descricao = limpo(dados.descricao);
    if (descricao.length > LIMITES.descricaoMax) return { ok: false, campo: 'descricao', erro: 'A descrição deve ter no máximo ' + LIMITES.descricaoMax + ' caracteres.' };
    var cent;
    if (typeof dados.precoCentavos === 'number') cent = dados.precoCentavos;
    else if (typeof dados.preco === 'string' || (typeof dados.preco === 'number' && isFinite(dados.preco) && dados.preco > 0 && dados.preco < 1e9)) {
      if (typeof dados.preco === 'string' && !/^\s*(R\$)?\s*[0-9.,]+\s*$/.test(dados.preco)) cent = null;
      else cent = U.parseBRL(dados.preco);
    }
    if (!(typeof cent === 'number') || Math.round(cent) !== cent || !(cent > 0) || cent > LIMITES.precoMaxCentavos) {
      return { ok: false, campo: 'preco', erro: 'Informe um preço válido, maior que zero.' };
    }
    var dur = typeof dados.duracaoMin === 'string' && /^\d{1,4}$/.test(dados.duracaoMin) ? parseInt(dados.duracaoMin, 10) : dados.duracaoMin;
    if (typeof dur !== 'number' || Math.round(dur) !== dur || dur < LIMITES.duracaoMin || dur > LIMITES.duracaoMax) {
      return { ok: false, campo: 'duracaoMin', erro: 'A duração deve ficar entre ' + LIMITES.duracaoMin + ' e ' + LIMITES.duracaoMax + ' minutos.' };
    }
    return { ok: true, servico: { nome: nome, descricao: descricao, precoCentavos: cent, duracaoMin: dur, combinado: dados.combinado === true } };
  }

  function lista(state) { return Array.isArray(state.servicos) ? state.servicos : []; }
  function achar(state, id) { return lista(state).filter(function (s) { return s.id === id; })[0]; }
  function ativos(state) { return lista(state).filter(function (s) { return s.ativo; }); }
  function nomeEmUso(state, nome, ignorarId) {
    var n = nome.toLowerCase();
    return lista(state).some(function (s) { return s.id !== ignorarId && s.nome.toLowerCase() === n; });
  }

  /** Cópia que reservas e atendimentos guardam. */
  function copia(s) { return { servicoId: s.id, servicoNome: s.nome, precoCentavos: s.precoCentavos, duracaoMin: s.duracaoMin }; }

  /** Normaliza uma seleção simples ou múltipla e devolve cópias imutáveis do catálogo. */
  function selecionar(state, dados, obrigatorio, agora) {
    dados = dados || {};
    var ids = Array.isArray(dados.servicoIds) ? dados.servicoIds.slice() : (dados.servicoId ? [dados.servicoId] : []);
    ids = ids.map(String).filter(function (id, i, a) { return id && a.indexOf(id) === i; });
    if (ids.length > 20) return { ok: false, erro: 'Escolha no máximo 20 serviços.' };
    var itens = [];
    for (var i = 0; i < ids.length; i++) {
      var s = achar(state, ids[i]);
      if (!s) return { ok: false, erro: 'Serviço não encontrado.', codigo: 'nao_encontrado' };
      if (!s.ativo) return { ok: false, erro: 'Esse serviço não está disponível.', codigo: 'servico_indisponivel' };
      var cp = copia(s);
      // promoção valendo agora (tabela temporária, relâmpago): a cópia guarda o preço vigente, como no servidor
      var Prom = GS.Promocoes;
      if (Prom && Array.isArray(state.promocoes) && state.promocoes.length) {
        var vig = Prom.vigente(state.promocoes, s.id, agora || U.now());
        if (vig && vig.precoCentavos !== cp.precoCentavos) {
          cp.promocaoId = String(vig.promocao.id); cp.precoNormalCentavos = cp.precoCentavos; // marca para medir o resultado
          cp.precoCentavos = vig.precoCentavos;
        }
      }
      itens.push(cp);
    }
    if (!itens.length && obrigatorio && ativos(state).length) return { ok: false, erro: 'Escolha pelo menos um serviço.', codigo: 'servico_obrigatorio' };
    var preco = itens.reduce(function (n, s) { return n + s.precoCentavos; }, 0);
    var duracao = itens.reduce(function (n, s) { return n + s.duracaoMin; }, 0);
    if (preco > LIMITES.precoMaxCentavos) return { ok: false, erro: 'O valor total dos serviços ultrapassa o limite permitido.' };
    if (duracao > LIMITES.duracaoMax) return { ok: false, erro: 'A duração total dos serviços deve ficar em até ' + LIMITES.duracaoMax + ' minutos.' };
    return { ok: true, servicos: itens, servicoIds: ids, precoCentavos: preco, duracaoMin: duracao,
      servicoId: itens.length ? itens[0].servicoId : null,
      servicoNome: itens.length ? itens.map(function (s) { return s.servicoNome; }).join(' + ') : null };
  }

  function criar(state, dados, agora) {
    var v = validar(dados);
    if (!v.ok) return v;
    if (nomeEmUso(state, v.servico.nome, null)) return { ok: false, campo: 'nome', erro: 'Já existe um serviço com esse nome.' };
    if (!Array.isArray(state.servicos)) state.servicos = [];
    var s = { id: U.uid('srv'), nome: v.servico.nome, descricao: v.servico.descricao, precoCentavos: v.servico.precoCentavos, duracaoMin: v.servico.duracaoMin, combinado: v.servico.combinado, ativo: true, criadoEm: agora.toISOString() };
    state.servicos.push(s);
    return { ok: true, servico: s };
  }

  function atualizar(state, id, dados) {
    var s = achar(state, id);
    if (!s) return { ok: false, erro: 'Serviço não encontrado.' };
    var v = validar(dados);
    if (!v.ok) return v;
    if (nomeEmUso(state, v.servico.nome, id)) return { ok: false, campo: 'nome', erro: 'Já existe um serviço com esse nome.' };
    s.nome = v.servico.nome; s.descricao = v.servico.descricao; s.precoCentavos = v.servico.precoCentavos; s.duracaoMin = v.servico.duracaoMin; s.combinado = v.servico.combinado;
    return { ok: true, servico: s };
  }

  function definirAtivo(state, id, ativo) {
    var s = achar(state, id);
    if (!s) return { ok: false, erro: 'Serviço não encontrado.' };
    s.ativo = !!ativo;
    return { ok: true, servico: s };
  }

  /** Identificador da "versão" do serviço (nome, preço e duração): muda se o Ramon alterar qualquer um. Serve só para avisar o cliente
   *  de que o que ele viu mudou; o preço e a duração aplicados vêm SEMPRE do servidor, nunca desta marca. */
  function versao(s) {
    var t = [s.id, s.nome, s.precoCentavos, s.duracaoMin].join('|'), h = 0x811c9dc5;
    for (var i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return ('00000000' + h.toString(16)).slice(-8);
  }

  GS.Catalogo = { versao: versao, LIMITES: LIMITES, validar: validar, lista: lista, achar: achar, ativos: ativos, copia: copia, selecionar: selecionar, criar: criar, atualizar: atualizar, definirAtivo: definirAtivo };
  if (typeof module !== 'undefined' && module.exports) module.exports = GS.Catalogo;
})(typeof globalThis !== 'undefined' ? globalThis : this);

