/* Barbearia do Ramon — logo.
 * A logo definitiva é o arquivo original assets/logo/barbearia-ramon-logo.png, exibido sem alteração.
 * Se o arquivo faltar, mostra um espaço reservado (nunca uma logo alternativa). */
(function (root) {
  'use strict';
  var doc = root.document;
  function reservar(img) {
    var slot = img.parentNode;
    if (!slot || slot.classList.contains('pendente')) return;
    slot.classList.add('pendente');
    slot.setAttribute('role', 'img');
    slot.setAttribute('aria-label', 'Logo da Barbearia do Ramon pendente');
    slot.textContent = 'LOGO DEFINITIVA PENDENTE — adicionar assets/logo/barbearia-ramon-logo.png';
  }
  Array.prototype.forEach.call(doc.querySelectorAll('.logo-slot img'), function (img) {
    img.addEventListener('error', function () { reservar(img); });
    if (img.complete && img.naturalWidth === 0) reservar(img);
  });
})(window);
