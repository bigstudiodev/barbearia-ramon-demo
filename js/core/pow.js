/* Barbearia do Ramon — prova de trabalho (anti-abuso do agendamento público, sem serviços externos).
 * O servidor emite um desafio assinado; o navegador acha um "nonce" tal que SHA-256(desafio + ':' + nonce) comece com N bits zero.
 * Custa uma fração de segundo a uma pessoa e encarece pedidos automáticos em massa. Funciona no navegador e em Node (testes). */
(function (root) {
  'use strict';
  var GS = (root.GS = root.GS || {});

  var K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);

  /** SHA-256 síncrono de um texto ASCII/UTF-8 curto. Devolve Uint32Array(8). */
  function sha256(texto) {
    var bytes = [];
    for (var i = 0; i < texto.length; i++) {
      var c = texto.charCodeAt(i);
      if (c < 128) bytes.push(c);
      else if (c < 2048) bytes.push(192 | (c >> 6), 128 | (c & 63));
      else bytes.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));
    }
    var len = bytes.length;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    var bits = len * 8;
    for (var s = 7; s >= 0; s--) bytes.push(s > 3 ? 0 : (bits >>> (s * 8)) & 255);
    var h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    var w = new Uint32Array(64);
    for (var off = 0; off < bytes.length; off += 64) {
      for (var t = 0; t < 16; t++) w[t] = (bytes[off + t * 4] << 24) | (bytes[off + t * 4 + 1] << 16) | (bytes[off + t * 4 + 2] << 8) | bytes[off + t * 4 + 3];
      for (t = 16; t < 64; t++) {
        var x = w[t - 15], y = w[t - 2];
        var s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        var s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      var a = h[0], b = h[1], cc = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (t = 0; t < 64; t++) {
        var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        var ch = (e & f) ^ (~e & g);
        var t1 = (hh + S1 + ch + K[t] + w[t]) | 0;
        var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        var mj = (a & b) ^ (a & cc) ^ (b & cc);
        var t2 = (S0 + mj) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0; d = cc; cc = b; b = a; a = (t1 + t2) | 0;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + cc) | 0; h[3] = (h[3] + d) | 0;
      h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
    }
    return h;
  }

  function zerosIniciais(h) {
    var n = 0;
    for (var i = 0; i < 8; i++) {
      var v = h[i] >>> 0;
      if (v === 0) { n += 32; continue; }
      return n + Math.clz32(v);
    }
    return n;
  }

  function valido(desafio, nonce, bits) { return zerosIniciais(sha256(desafio + ':' + nonce)) >= bits; }

  /** Resolve o desafio em lotes (não trava a tela). Devolve Promise<string nonce>. */
  function resolver(desafio, bits) {
    return new Promise(function (ok, falha) {
      var n = 0;
      function lote() {
        var fim = n + 3000;
        try {
          for (; n < fim; n++) { if (valido(desafio, n, bits)) { ok(String(n)); return; } }
        } catch (e) { falha(e); return; }
        root.setTimeout(lote, 0);
      }
      lote();
    });
  }

  GS.Pow = { sha256: sha256, zerosIniciais: zerosIniciais, valido: valido, resolver: resolver };
  if (typeof module !== 'undefined' && module.exports) module.exports = GS.Pow;
})(typeof globalThis !== 'undefined' ? globalThis : this);
