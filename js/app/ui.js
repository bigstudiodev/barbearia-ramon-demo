/* Barbearia do Ramon — pequenos helpers de interface (somente navegador).
 * Constroem o DOM com textContent, sem innerHTML: nenhum texto digitado vira HTML. */
(function (root) {
  'use strict';
  var GS = (root.GS = root.GS || {});
  var doc = root.document;

  /** h('div.classe#id', {atributos, onclick}, ...filhos) */
  function h(seletor, props) {
    var m = /^([a-z0-9]+)?((?:[.#][\w-]+)*)$/i.exec(seletor);
    var el = doc.createElement((m && m[1]) || 'div');
    (m && m[2] ? m[2].match(/[.#][\w-]+/g) : []).forEach(function (t) {
      if (t[0] === '.') el.classList.add(t.slice(1)); else el.id = t.slice(1);
    });
    var iniciofilhos = 1;
    if (props && typeof props === 'object' && !(props.nodeType) && !Array.isArray(props)) {
      iniciofilhos = 2;
      Object.keys(props).forEach(function (k) {
        var v = props[k];
        if (v === null || v === undefined || v === false) return;
        if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else if (k === 'class') v.split(' ').forEach(function (c) { if (c) el.classList.add(c); });
        else if (k === 'value') el.value = v;
        else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'required' || k === 'hidden') el[k] = !!v;
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    for (var i = iniciofilhos; i < arguments.length; i++) anexar(el, arguments[i]);
    return el;
  }

  function anexar(el, filho) {
    if (filho === null || filho === undefined || filho === false) return;
    if (Array.isArray(filho)) { filho.forEach(function (f) { anexar(el, f); }); return; }
    el.appendChild(filho.nodeType ? filho : doc.createTextNode(String(filho)));
  }

  function limpar(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

  function montar(el) {
    limpar(el);
    for (var i = 1; i < arguments.length; i++) anexar(el, arguments[i]);
  }

  /** Aviso rápido no rodapé. tipo: 'ok' | 'erro' */
  function aviso(texto, tipo) {
    var area = doc.getElementById('avisos');
    if (!area) {
      area = h('div#avisos', { role: 'status', 'aria-live': 'polite' });
      doc.body.appendChild(area);
    }
    var t = h('div.aviso.' + (tipo === 'erro' ? 'aviso-erro' : 'aviso-ok'), texto);
    area.appendChild(t);
    root.setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, tipo === 'erro' ? 6000 : 3500);
  }

  /** Mostra o resultado de uma ação do store. Retorna r.ok. */
  function resultado(r, msgOk) {
    if (r && typeof r.then === 'function') return r.then(function (x) { return resultado(x, msgOk); }); // ação assíncrona (modo conectado)
    if (r && r.ok) { if (msgOk) aviso(msgOk, 'ok'); return true; }
    aviso((r && r.erro) || 'Não foi possível concluir.', 'erro');
    return false;
  }

  /** Mostra o resultado e, se deu certo, chama aoOk(resultado). Funciona com resultado imediato ou com Promise.
   * Retorna true/false, ou uma Promise<boolean> quando a ação é assíncrona (serve como retorno de botão de janela). */
  function seOk(r, msgOk, aoOk) {
    if (r && typeof r.then === 'function') {
      return r.then(function (x) {
        var ok = resultado(x, msgOk);
        if (ok && aoOk) aoOk(x);
        return ok;
      });
    }
    var ok = resultado(r, msgOk);
    if (ok && aoOk) aoOk(r);
    return ok;
  }

  /** Janela de diálogo simples. corpo: elemento; botoes: [{texto, classe, aoClicar -> false mantém aberto}] */
  function dialogo(titulo, corpo, botoes) {
    var d = h('dialog.janela', { 'aria-labelledby': 'janela-titulo' });
    var abridor = doc.activeElement; // devolve o foco ao fechar (navegação por teclado)
    var fechar = function () {
      try { d.close(); } catch (e) { /* ignora */ }
      if (d.parentNode) d.parentNode.removeChild(d);
      if (abridor && abridor.isConnected && abridor.focus) abridor.focus();
    };
    var rodape = h('div.janela-botoes');
    botoes.forEach(function (b) {
      // a ação principal ocupa a linha inteira, acima das secundárias (ver .janela-botoes no CSS)
      var principal = /btn-(prim|azul|perigo|ok)\b/.test(b.classe || '');
      rodape.appendChild(h('button.btn' + (b.classe ? '.' + b.classe.split(' ').join('.') : '') + (principal ? '.principal' : ''), {
        type: 'button',
        onclick: function (ev) {
          var res = b.aoClicar ? b.aoClicar() : undefined;
          if (res && typeof res.then === 'function') {
            // ação assíncrona: trava os botões enquanto espera (evita toque duplo) e só fecha se deu certo
            var todos = Array.prototype.slice.call(rodape.querySelectorAll('button'));
            todos.forEach(function (x) { x.disabled = true; });
            var este = ev.currentTarget; // currentTarget some depois do evento: guardar agora
            este.setAttribute('aria-busy', 'true');
            res.then(function (ok) {
              if (ok !== false) fechar();
              else { todos.forEach(function (x) { x.disabled = false; }); este.removeAttribute('aria-busy'); }
            }, function () { todos.forEach(function (x) { x.disabled = false; }); este.removeAttribute('aria-busy'); });
            return;
          }
          if (res !== false) fechar();
        }
      }, b.texto));
    });
    d.appendChild(h('h3#janela-titulo', titulo));
    d.appendChild(corpo);
    d.appendChild(rodape);
    d.addEventListener('cancel', function (e) { e.preventDefault(); fechar(); });
    doc.body.appendChild(d);
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
    var primeiro = d.querySelector('input,select,textarea');
    if (primeiro) primeiro.focus();
    return { fechar: fechar, el: d };
  }

  function confirmar(titulo, texto, textoBotao, aoConfirmar, perigo) {
    return dialogo(titulo, h('p', texto), [
      { texto: 'Voltar', classe: 'btn-sec' },
      { texto: textoBotao, classe: perigo ? 'btn-perigo' : 'btn-prim', aoClicar: aoConfirmar }
    ]);
  }

  /** Campo de formulário com rótulo. */
  function campo(rotulo, controle, ajuda) {
    return h('label.campo', h('span.campo-rotulo', rotulo), controle, ajuda ? h('span.campo-ajuda', ajuda) : null);
  }

  function opcoes(lista, atual) {
    return lista.map(function (o) {
      return h('option', { value: o[0], selected: o[0] === atual }, o[1]);
    });
  }

  /** Escolha única em botões grandes (radios nativos: setas do teclado funcionam). */
  function segmentado(rotulo, lista, atual) {
    var nome = 'seg_' + Math.random().toString(36).slice(2, 8);
    var grupo = h('div.segmentado', { role: 'radiogroup', 'aria-label': rotulo });
    lista.forEach(function (o) {
      grupo.appendChild(h('label.seg', h('input', { type: 'radio', name: nome, value: o[0], checked: o[0] === atual }), h('span', o[1])));
    });
    return {
      el: grupo,
      valor: function () { var c = grupo.querySelector('input:checked'); return c ? c.value : ''; },
      definir: function (v) { Array.prototype.forEach.call(grupo.querySelectorAll('input'), function (i) { i.checked = i.value === v; }); }
    };
  }

  /** Grupo com rótulo para controles que não são um único input (ex.: segmentado). */
  function grupo(rotulo, controle, ajuda) {
    return h('div.campo', h('span.campo-rotulo', rotulo), controle, ajuda ? h('span.campo-ajuda', ajuda) : null);
  }

  GS.UI = { h: h, limpar: limpar, montar: montar, aviso: aviso, resultado: resultado, seOk: seOk, dialogo: dialogo, confirmar: confirmar, campo: campo, opcoes: opcoes, segmentado: segmentado, grupo: grupo };
})(typeof globalThis !== 'undefined' ? globalThis : this);
