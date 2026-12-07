/* Barbearia do Ramon — utilitários puros (datas, dinheiro, ids). Sem dependências. */
(function (root) {
  'use strict';
  var GS = (root.GS = root.GS || {});

  var seq = 0;

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  var Util = {
    /** Relógio injetável (testes substituem). */
    now: function () { return new Date(); },

    uid: function (prefixo) {
      seq += 1;
      var rnd = Math.random().toString(36).slice(2, 8);
      return (prefixo || 'id') + '_' + Date.now().toString(36) + seq.toString(36) + rnd;
    },

    clone: function (obj) { return JSON.parse(JSON.stringify(obj)); },

    /** Date -> 'YYYY-MM-DD' (fuso local). */
    isoData: function (d) {
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    },

    /** 'YYYY-MM-DD' -> Date local (meio-dia, evita problemas de DST). */
    dataDeIso: function (iso) {
      var p = String(iso).split('-');
      return new Date(+p[0], +p[1] - 1, +p[2], 12, 0, 0, 0);
    },

    dataValida: function (iso) {
      if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
      var d = Util.dataDeIso(iso);
      return Util.isoData(d) === iso;
    },

    somaDias: function (iso, n) {
      var d = Util.dataDeIso(iso);
      d.setDate(d.getDate() + n);
      return Util.isoData(d);
    },

    /** 0 = domingo ... 6 = sábado */
    diaSemana: function (iso) { return Util.dataDeIso(iso).getDay(); },

    horaValida: function (hhmm) {
      return typeof hhmm === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm);
    },

    /** 'HH:MM' -> minutos desde 00:00 */
    minutos: function (hhmm) {
      var p = hhmm.split(':');
      return +p[0] * 60 + +p[1];
    },

    hhmm: function (min) { return pad(Math.floor(min / 60)) + ':' + pad(min % 60); },

    horaAgora: function (d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); },

    nomeDia: ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'],
    nomeDiaCurto: ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'],

    dataBR: function (iso) {
      var p = iso.split('-');
      return p[2] + '/' + p[1] + '/' + p[0];
    },

    dataBRCurta: function (iso) {
      var p = iso.split('-');
      return Util.nomeDiaCurto[Util.diaSemana(iso)] + ', ' + p[2] + '/' + p[1];
    },

    /** Centavos (inteiro) -> 'R$ 1.234,50' */
    brl: function (centavos) {
      var neg = centavos < 0;
      var v = Math.abs(Math.round(centavos));
      var reais = Math.floor(v / 100);
      var cent = v % 100;
      var s = String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
      return (neg ? '-' : '') + 'R$ ' + s + ',' + pad(cent);
    },

    /** Texto digitado ('35', '35,50', 'R$ 1.234,50') -> centavos, ou null se inválido/<=0. */
    parseBRL: function (texto) {
      if (typeof texto === 'number') texto = String(texto);
      if (typeof texto !== 'string') return null;
      var s = texto.replace(/[^\d,.]/g, '');
      if (!s) return null;
      if (s.indexOf(',') >= 0) {
        s = s.replace(/\./g, '').replace(',', '.');
      } else if (/^\d+\.\d{1,2}$/.test(s)) {
        /* ponto decimal */
      } else {
        s = s.replace(/\./g, '');
      }
      if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
      var c = Math.round(parseFloat(s) * 100);
      return isFinite(c) && c > 0 ? c : null;
    },

    soDigitos: function (s) { return String(s || '').replace(/\D/g, ''); }
  };

  GS.Util = Util;
  if (typeof module !== 'undefined' && module.exports) module.exports = Util;
})(typeof globalThis !== 'undefined' ? globalThis : this);
