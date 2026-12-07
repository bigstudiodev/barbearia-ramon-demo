/* Barbearia do Ramon — complemento da proteção contra cópia acidental dos textos de interface.
 * O bloqueio principal é CSS (user-select: none em css/base.css). Este arquivo só impede o "copiar/recortar" convencional quando o foco NÃO está
 * num campo editável. Não desliga o menu de contexto, não mexe em teclado, foco ou leitores de tela. NÃO é proteção de dados: informações
 * enviadas ao navegador continuam acessíveis por outros meios (ferramentas do navegador, capturas); a proteção real está nas permissões do servidor. */
(function (root) {
  'use strict';
  var doc = root.document;
  function editavel(el) {
    for (; el && el.nodeType === 1; el = el.parentElement) {
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable) return true;
    }
    return false;
  }
  ['copy', 'cut'].forEach(function (nome) {
    doc.addEventListener(nome, function (ev) { if (!editavel(doc.activeElement) && !editavel(ev.target)) ev.preventDefault(); }, true);
  });
})(window);
