/* Barbearia do Ramon — gerador de QR Code (modo byte, correção de erros M, versões 1 a 10), sem dependências e sem enviar nada para fora.
 * Serve para o QR do balcão (check-in presencial). Texto até 213 bytes (UTF-8). A conferência contra uma biblioteca de referência
 * está em tests/qr.test.js. Algoritmo padrão ISO/IEC 18004: codificação, Reed–Solomon, posicionamento, máscaras e informação de formato. */
(function (root) {
  'use strict';
  var GS = (root.GS = root.GS || {});

  var ECC_POR_BLOCO = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];  // nível M, por versão
  var NUM_BLOCOS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];               // nível M, por versão
  var VERSAO_MAX = 10;

  function utf8(texto) {
    if (typeof TextEncoder !== 'undefined') return Array.prototype.slice.call(new TextEncoder().encode(texto));
    var s = unescape(encodeURIComponent(texto)), r = [];
    for (var i = 0; i < s.length; i++) r.push(s.charCodeAt(i));
    return r;
  }

  function bit(x, i) { return ((x >>> i) & 1) !== 0; }

  function modulosDeDados(v) {
    var r = (16 * v + 128) * v + 64;
    if (v >= 2) {
      var n = Math.floor(v / 7) + 2;
      r -= (25 * n - 10) * n - 55;
      if (v >= 7) r -= 36;
    }
    return r;
  }
  function codewordsDeDados(v) { return Math.floor(modulosDeDados(v) / 8) - ECC_POR_BLOCO[v] * NUM_BLOCOS[v]; }

  function posicoesAlinhamento(v) {
    if (v === 1) return [];
    var n = Math.floor(v / 7) + 2, tam = v * 4 + 17;
    var passo = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2;
    var r = [6];
    for (var pos = tam - 7; r.length < n; pos -= passo) r.splice(1, 0, pos);
    return r;
  }

  /* ---- Reed–Solomon sobre GF(256), polinômio 0x11D ---- */
  function mulGF(x, y) {
    var z = 0;
    for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; }
    return z;
  }
  function divisorRS(grau) {
    var r = []; for (var i = 0; i < grau; i++) r.push(0);
    r[grau - 1] = 1;
    var raiz = 1;
    for (var k = 0; k < grau; k++) {
      for (var j = 0; j < r.length; j++) {
        r[j] = mulGF(r[j], raiz);
        if (j + 1 < r.length) r[j] ^= r[j + 1];
      }
      raiz = mulGF(raiz, 0x02);
    }
    return r;
  }
  function restoRS(dados, divisor) {
    var r = divisor.map(function () { return 0; });
    dados.forEach(function (b) {
      var fator = b ^ r.shift();
      r.push(0);
      divisor.forEach(function (c, i) { r[i] ^= mulGF(c, fator); });
    });
    return r;
  }

  function codewordsComEcc(dados, v) {
    var nb = NUM_BLOCOS[v], eccLen = ECC_POR_BLOCO[v];
    var brutos = Math.floor(modulosDeDados(v) / 8);
    var curtos = nb - (brutos % nb), lenCurto = Math.floor(brutos / nb);
    var blocos = [], div = divisorRS(eccLen);
    for (var i = 0, k = 0; i < nb; i++) {
      var n = lenCurto - eccLen + (i < curtos ? 0 : 1);
      var dat = dados.slice(k, k + n); k += n;
      var ecc = restoRS(dat, div);
      if (i < curtos) dat.push(0);
      blocos.push(dat.concat(ecc));
    }
    var saida = [];
    for (var c = 0; c < blocos[0].length; c++) {
      for (var j = 0; j < blocos.length; j++) {
        if (c !== lenCurto - eccLen || j >= curtos) saida.push(blocos[j][c]);
      }
    }
    return saida;
  }

  function criar(texto, opcoes) {
    opcoes = opcoes || {};
    var bytes = utf8(String(texto));
    var v = 0, bitsDados = 0;
    for (var ver = 1; ver <= VERSAO_MAX; ver++) {
      var cont = ver < 10 ? 8 : 16;
      bitsDados = 4 + cont + bytes.length * 8;
      if (bytes.length < (1 << cont) && bitsDados <= codewordsDeDados(ver) * 8) { v = ver; break; }
    }
    if (!v) throw new Error('Texto longo demais para o QR Code (máximo de 213 bytes).');

    var bits = [];
    var empurra = function (valor, n) { for (var i = n - 1; i >= 0; i--) bits.push((valor >>> i) & 1); };
    empurra(0x4, 4);
    empurra(bytes.length, v < 10 ? 8 : 16);
    bytes.forEach(function (b) { empurra(b, 8); });
    var capacidade = codewordsDeDados(v) * 8;
    empurra(0, Math.min(4, capacidade - bits.length));
    empurra(0, (8 - (bits.length % 8)) % 8);
    for (var pad = 0xEC; bits.length < capacidade; pad ^= 0xEC ^ 0x11) empurra(pad, 8);
    var dados = [];
    for (var i = 0; i < bits.length; i += 8) {
      var b = 0; for (var j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      dados.push(b);
    }
    var codewords = codewordsComEcc(dados, v);

    var tam = v * 4 + 17;
    var mod = [], func = [];
    for (var y = 0; y < tam; y++) { mod.push(new Array(tam).fill(false)); func.push(new Array(tam).fill(false)); }
    var set = function (x, y2, cor) { mod[y2][x] = cor; func[y2][x] = true; };

    for (var t = 0; t < tam; t++) { set(6, t, t % 2 === 0); set(t, 6, t % 2 === 0); }
    var localizador = function (cx, cy) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var d = Math.max(Math.abs(dx), Math.abs(dy)), xx = cx + dx, yy = cy + dy;
        if (xx >= 0 && xx < tam && yy >= 0 && yy < tam) set(xx, yy, d !== 2 && d !== 4);
      }
    };
    localizador(3, 3); localizador(tam - 4, 3); localizador(3, tam - 4);
    var al = posicoesAlinhamento(v), na = al.length;
    for (var a = 0; a < na; a++) for (var c2 = 0; c2 < na; c2++) {
      if ((a === 0 && c2 === 0) || (a === 0 && c2 === na - 1) || (a === na - 1 && c2 === 0)) continue;
      for (var dy2 = -2; dy2 <= 2; dy2++) for (var dx2 = -2; dx2 <= 2; dx2++) set(al[a] + dx2, al[c2] + dy2, Math.max(Math.abs(dx2), Math.abs(dy2)) !== 1);
    }
    var formato = function (mascara) {
      var d = (0 << 3) | mascara; // nível M = 00
      var rem = d;
      for (var k = 0; k < 10; k++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var bf = ((d << 10) | rem) ^ 0x5412;
      for (var q = 0; q <= 5; q++) set(8, q, bit(bf, q));
      set(8, 7, bit(bf, 6)); set(8, 8, bit(bf, 7)); set(7, 8, bit(bf, 8));
      for (var q2 = 9; q2 < 15; q2++) set(14 - q2, 8, bit(bf, q2));
      for (var q3 = 0; q3 < 8; q3++) set(tam - 1 - q3, 8, bit(bf, q3));
      for (var q4 = 8; q4 < 15; q4++) set(8, tam - 15 + q4, bit(bf, q4));
      set(8, tam - 8, true);
    };
    formato(0); // reserva a área de formato
    if (v >= 7) {
      var rv = v;
      for (var k2 = 0; k2 < 12; k2++) rv = (rv << 1) ^ ((rv >>> 11) * 0x1F25);
      var bv = (v << 12) | rv;
      for (var q5 = 0; q5 < 18; q5++) {
        var cor = bit(bv, q5), p = tam - 11 + (q5 % 3), r = Math.floor(q5 / 3);
        set(p, r, cor); set(r, p, cor);
      }
    }

    // dados em zigue-zague
    var idx = 0;
    for (var dir = tam - 1; dir >= 1; dir -= 2) {
      if (dir === 6) dir = 5;
      for (var vert = 0; vert < tam; vert++) for (var jj = 0; jj < 2; jj++) {
        var x = dir - jj, sobe = ((dir + 1) & 2) === 0, yv = sobe ? tam - 1 - vert : vert;
        if (!func[yv][x] && idx < codewords.length * 8) { mod[yv][x] = bit(codewords[idx >>> 3], 7 - (idx & 7)); idx++; }
      }
    }

    var aplicar = function (m) {
      for (var yy = 0; yy < tam; yy++) for (var xx = 0; xx < tam; xx++) {
        var inv;
        switch (m) {
          case 0: inv = (xx + yy) % 2 === 0; break;
          case 1: inv = yy % 2 === 0; break;
          case 2: inv = xx % 3 === 0; break;
          case 3: inv = (xx + yy) % 3 === 0; break;
          case 4: inv = (Math.floor(xx / 3) + Math.floor(yy / 2)) % 2 === 0; break;
          case 5: inv = (xx * yy) % 2 + (xx * yy) % 3 === 0; break;
          case 6: inv = ((xx * yy) % 2 + (xx * yy) % 3) % 2 === 0; break;
          default: inv = ((xx + yy) % 2 + (xx * yy) % 3) % 2 === 0;
        }
        if (!func[yy][xx] && inv) mod[yy][xx] = !mod[yy][xx];
      }
    };

    var addHist = function (len, h) { if (h[0] === 0) len += tam; h.pop(); h.unshift(len); };
    var contaPadroes = function (h) {
      var n = h[1];
      var core = n > 0 && h[2] === n && h[3] === n * 3 && h[4] === n && h[5] === n;
      return (core && h[0] >= n * 4 && h[6] >= n ? 1 : 0) + (core && h[6] >= n * 4 && h[0] >= n ? 1 : 0);
    };
    var termina = function (corAtual, lenAtual, h) {
      if (corAtual) { addHist(lenAtual, h); lenAtual = 0; }
      lenAtual += tam; addHist(lenAtual, h);
      return contaPadroes(h);
    };
    var penalidade = function () {
      var res = 0, y3, x3;
      for (y3 = 0; y3 < tam; y3++) {
        var cor3 = false, run = 0, h = [0, 0, 0, 0, 0, 0, 0];
        for (x3 = 0; x3 < tam; x3++) {
          if (mod[y3][x3] === cor3) { run++; if (run === 5) res += 3; else if (run > 5) res++; }
          else { addHist(run, h); if (!cor3) res += contaPadroes(h) * 40; cor3 = mod[y3][x3]; run = 1; }
        }
        res += termina(cor3, run, h) * 40;
      }
      for (x3 = 0; x3 < tam; x3++) {
        var cor4 = false, run2 = 0, h2 = [0, 0, 0, 0, 0, 0, 0];
        for (y3 = 0; y3 < tam; y3++) {
          if (mod[y3][x3] === cor4) { run2++; if (run2 === 5) res += 3; else if (run2 > 5) res++; }
          else { addHist(run2, h2); if (!cor4) res += contaPadroes(h2) * 40; cor4 = mod[y3][x3]; run2 = 1; }
        }
        res += termina(cor4, run2, h2) * 40;
      }
      for (y3 = 0; y3 < tam - 1; y3++) for (x3 = 0; x3 < tam - 1; x3++) {
        var cc = mod[y3][x3];
        if (cc === mod[y3][x3 + 1] && cc === mod[y3 + 1][x3] && cc === mod[y3 + 1][x3 + 1]) res += 3;
      }
      var escuros = 0;
      mod.forEach(function (l) { l.forEach(function (c) { if (c) escuros++; }); });
      var total = tam * tam;
      res += (Math.ceil(Math.abs(escuros * 20 - total * 10) / total) - 1) * 10;
      return res;
    };

    var melhor = -1;
    if (typeof opcoes.mascara === 'number') melhor = opcoes.mascara;
    else {
      var minPen = Infinity;
      for (var m = 0; m < 8; m++) {
        aplicar(m); formato(m);
        var pen = penalidade();
        if (pen < minPen) { melhor = m; minPen = pen; }
        aplicar(m);
      }
    }
    aplicar(melhor); formato(melhor);
    return { versao: v, mascara: melhor, tamanho: tam, modulos: mod };
  }

  /** Desenha o QR num elemento <svg> (sem innerHTML). margem em módulos (padrão: 4, o mínimo do padrão). */
  function desenhar(doc, texto, opcoes) {
    opcoes = opcoes || {};
    var q = criar(texto), margem = opcoes.margem === undefined ? 4 : opcoes.margem, n = q.tamanho + margem * 2;
    var ns = 'http://www.w3.org/2000/svg';
    var svg = doc.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + n + ' ' + n);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', opcoes.rotulo || 'QR Code');
    svg.setAttribute('shape-rendering', 'crispEdges');
    var fundo = doc.createElementNS(ns, 'rect');
    fundo.setAttribute('width', n); fundo.setAttribute('height', n); fundo.setAttribute('fill', '#ffffff');
    svg.appendChild(fundo);
    var d = '';
    for (var y = 0; y < q.tamanho; y++) for (var x = 0; x < q.tamanho; x++) if (q.modulos[y][x]) d += 'M' + (x + margem) + ' ' + (y + margem) + 'h1v1h-1z';
    var path = doc.createElementNS(ns, 'path');
    path.setAttribute('d', d); path.setAttribute('fill', '#000000');
    svg.appendChild(path);
    return svg;
  }

  GS.QR = { criar: criar, desenhar: desenhar, VERSAO_MAX: VERSAO_MAX };
  if (typeof module !== 'undefined' && module.exports) module.exports = GS.QR;
})(typeof globalThis !== 'undefined' ? globalThis : this);
