/* Barbearia do Ramon — adaptadores de armazenamento.
 * Interface: { carregar(): object|null, salvar(obj): void, limpar(): void }
 * Nesta demonstração: localStorage do navegador (dados fictícios) ou memória.
 * Na evolução: trocar por um adaptador que fale com API/banco de dados. */
(function (root) {
  'use strict';
  var GS = (root.GS = root.GS || {});

  function memoria() {
    var dado = null;
    return {
      nome: 'memoria',
      carregar: function () { return dado ? JSON.parse(dado) : null; },
      salvar: function (obj) { dado = JSON.stringify(obj); },
      limpar: function () { dado = null; }
    };
  }

  function local(chave) {
    return {
      nome: 'localStorage',
      carregar: function () {
        try {
          var raw = root.localStorage.getItem(chave);
          return raw ? JSON.parse(raw) : null;
        } catch (e) { return null; }
      },
      salvar: function (obj) { root.localStorage.setItem(chave, JSON.stringify(obj)); },
      limpar: function () { try { root.localStorage.removeItem(chave); } catch (e) { /* ignora */ } },
      chave: chave
    };
  }

  /** localStorage se disponível; senão memória (a página segue funcionando, sem persistir). */
  function auto(chave) {
    try {
      var t = '__gs_teste__';
      root.localStorage.setItem(t, '1');
      root.localStorage.removeItem(t);
      return local(chave);
    } catch (e) {
      return memoria();
    }
  }

  GS.Storage = { memoria: memoria, local: local, auto: auto };
  if (typeof module !== 'undefined' && module.exports) module.exports = GS.Storage;
})(typeof globalThis !== 'undefined' ? globalThis : this);
