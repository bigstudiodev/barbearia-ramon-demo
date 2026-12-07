/* Barbearia do Ramon — peças da fila presencial usadas pelo site e pelo painel: código secreto do cliente e textos de estimativa.
 * As estimativas são SEMPRE apresentadas como faixa, com aviso, e dizem quando não há dados suficientes ou estão desatualizadas. */
(function (root) {
  'use strict';
  var GS = (root.GS = root.GS || {});

  /** Código secreto de 192 bits gerado no navegador (serve de acompanhamento do cliente e de chave de idempotência). */
  GS.tokenSeguro = function () {
    var c = root.crypto || root.msCrypto;
    var a = new Uint8Array(24);
    if (c && c.getRandomValues) c.getRandomValues(a);
    else throw new Error('Este navegador não gera códigos seguros.');
    var s = '';
    for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
    return root.btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };

  var SEM_DADOS = {
    fila_fechada: 'A fila não está recebendo clientes agora, então não há estimativa.',
    escolha_servico: 'Escolha um serviço para ver a estimativa de espera.'
  };
  var MOTIVOS = {
    painel_parado: 'O painel do Ramon não dá sinal há alguns minutos.',
    atendimento_atrasado: 'O atendimento em andamento passou bastante do tempo previsto.'
  };

  /** Texto principal da estimativa para uma consulta/visão (nunca um horário garantido). */
  GS.filaTextos = {
    semDados: function (codigo) { return SEM_DADOS[codigo] || 'Não há dados suficientes para estimar.'; },
    motivos: function (lista) { return (lista || []).map(function (m) { return MOTIVOS[m] || 'Os dados podem estar desatualizados.'; }); },
    espera: function (est) {
      return 'Espera estimada: ' + est.texto + (est.esperaPorReserva ? '. Há agendamentos confirmados no caminho: eles têm prioridade.' : '.');
    }
  };

  /** Bloco de estimativa reutilizável. v: consulta pública ou visão própria. */
  GS.filaBloco = function (v, opcoes) {
    var h = GS.UI.h;
    opcoes = opcoes || {};
    var partes = [];
    if (v.semDados) partes.push(h('p.fila-semdados', { role: 'status' }, GS.filaTextos.semDados(v.semDados)));
    else if (v.estimativa) partes.push(h('p.fila-espera', { role: 'status' }, h('strong', opcoes.rotulo || 'Espera estimada: '), v.estimativa.texto + (v.estimativa.esperaPorReserva ? '. Há agendamentos confirmados no caminho: eles têm prioridade.' : '.')));
    if (v.desatualizada) {
      partes.push(h('div.fila-alerta', { role: 'alert' }, h('strong', 'Estimativa possivelmente desatualizada. '),
        GS.filaTextos.motivos(v.motivos).join(' '), ' Confirme com o Ramon.'));
    }
    partes.push(h('p.fila-aviso', opcoes.avisoCurto ? 'Estimativa, não é garantia.' : v.aviso));
    return h('div.fila-bloco', partes);
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
