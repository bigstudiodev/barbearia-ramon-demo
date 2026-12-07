/* Barbearia do Ramon — painel: foto (logo) que o Ramon vê no topo do painel.
 * Fica guardada SÓ neste aparelho (localStorage), reduzida a 256×256. Não é enviada ao servidor e não muda nada na Área do Cliente. */
(function (root) {
  'use strict';
  var GS = root.GS, UI = GS.UI, h = UI.h, P = GS.Painel, doc = root.document;
  var CHAVE = 'gs.painel.foto', PADRAO = '../assets/logo/barbearia-ramon-logo.png', LADO = 256;

  function ler() { try { var v = root.localStorage.getItem(CHAVE); return v && v.indexOf('data:image/') === 0 ? v : null; } catch (e) { return null; } }
  function aplicar() {
    var img = doc.querySelector('.logo-painel img');
    if (img) img.src = ler() || PADRAO;
  }
  function guardar(dados) {
    try { if (dados) root.localStorage.setItem(CHAVE, dados); else root.localStorage.removeItem(CHAVE); } catch (e) { return false; }
    aplicar();
    return true;
  }
  /** Recorta o centro em quadrado e reduz: a foto ocupa pouco e nunca distorce. */
  function reduzir(arquivo) {
    return new Promise(function (ok) {
      if (!arquivo || !/^image\//.test(arquivo.type)) return ok({ ok: false, erro: 'Escolha um arquivo de imagem.' });
      var url = root.URL.createObjectURL(arquivo), img = new root.Image();
      img.onload = function () {
        var lado = Math.min(img.naturalWidth, img.naturalHeight), c = doc.createElement('canvas');
        c.width = c.height = LADO;
        c.getContext('2d').drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, LADO, LADO);
        root.URL.revokeObjectURL(url);
        ok(guardar(c.toDataURL('image/jpeg', 0.85)) ? { ok: true } : { ok: false, erro: 'Não foi possível guardar a foto neste aparelho.' });
      };
      img.onerror = function () { root.URL.revokeObjectURL(url); ok({ ok: false, erro: 'Não foi possível abrir essa imagem.' }); };
      img.src = url;
    });
  }

  function cartao() {
    var entrada = h('input.so-leitor', { type: 'file', accept: 'image/*', id: 'foto-painel-arquivo', 'aria-label': 'Escolher a foto do painel' });
    entrada.addEventListener('change', function () {
      var arq = entrada.files && entrada.files[0];
      if (arq) UI.seOk(reduzir(arq), 'Foto do painel trocada.', function () { P.reabrir(); });
    });
    return h('div.bloco.foto-painel',
      h('h3', 'Foto do painel'),
      h('div.foto-painel-linha',
        h('img.foto-painel-previa', { src: ler() || PADRAO, alt: 'Foto atual do painel' }),
        h('div.acoes',
          h('button.btn.btn-azul.btn-peq', { type: 'button', onclick: function () { entrada.click(); } }, 'Trocar foto'),
          ler() ? h('button.btn.btn-sec.btn-peq', { type: 'button', onclick: function () { guardar(null); UI.seOk({ ok: true }, 'Foto original restaurada.'); P.reabrir(); } }, 'Voltar à original') : null)),
      entrada,
      h('p.muted.pequeno', 'É a imagem que aparece no topo deste painel. Fica guardada só neste aparelho e não muda nada no site que os clientes veem.'));
  }

  P.foto = { aplicar: aplicar, cartao: cartao };
  aplicar();
})(window);
