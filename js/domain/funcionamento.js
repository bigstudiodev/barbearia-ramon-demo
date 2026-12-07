/* Barbearia do Ramon — funcionamento: quando o salão, a fila e os agendamentos estão abertos.
 * Funções puras (sem relógio, sem banco): o servidor passa a hora local da barbearia e o que leu do banco.
 *
 * Prioridade, da mais forte para a mais fraca:
 *   1. bloqueio de dia inteiro na data de hoje        → tudo fechado
 *   2. controle manual temporário ainda válido        → fechado / aberto (com modalidades escolhidas) / só fila e/ou agenda
 *   3. programação semanal do dia                     → salão (abre–fecha)
 *   4. limite próprio da modalidade (fila até, agendamentos até) dentro do salão aberto
 * Programação desligada = sem restrição por horário (o comportamento de antes da atualização). */
(function (root) {
  'use strict';
  var GS = (root.GS = root.GS || {});
  var HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
  var DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function isoDia(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function hhmm(d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function localStr(d) { return isoDia(d) + 'T' + hhmm(d); }
  function fimDoDia(d) { var p = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); return isoDia(p) + 'T00:00'; }
  function dentro(hm, abre, fecha) { return hm >= abre && hm < fecha; }

  function semanaVazia() {
    var s = {};
    for (var i = 0; i < 7; i++) s[i] = { ativo: false, abre: '', fecha: '', filaAte: '', agendaAte: '' };
    return s;
  }

  /** Confere a programação semanal. Devolve { ok, semana } ou { ok: false, erro, dia }. Nada é imposto: só o que o Ramon digitou. */
  function validarSemana(entrada) {
    var out = semanaVazia();
    for (var i = 0; i < 7; i++) {
      var d = entrada && entrada[i];
      if (!d || typeof d !== 'object') return { ok: false, erro: 'Dia ' + DIAS[i] + ' ausente.', dia: i };
      if (!d.ativo) continue; // dia desligado: horários descartados
      var abre = String(d.abre || ''), fecha = String(d.fecha || ''), fila = String(d.filaAte || ''), ag = String(d.agendaAte || '');
      if (!HORA_RE.test(abre) || !HORA_RE.test(fecha)) return { ok: false, erro: DIAS[i] + ': informe a hora de abrir e a de fechar.', dia: i };
      if (abre >= fecha) return { ok: false, erro: DIAS[i] + ': a hora de abrir precisa ser antes da de fechar.', dia: i };
      if (fila && (!HORA_RE.test(fila) || fila <= abre || fila > fecha)) return { ok: false, erro: DIAS[i] + ': o limite da fila deve ficar entre a abertura e o fechamento.', dia: i };
      if (ag && (!HORA_RE.test(ag) || ag <= abre || ag > fecha)) return { ok: false, erro: DIAS[i] + ': o limite dos agendamentos deve ficar entre a abertura e o fechamento.', dia: i };
      out[i] = { ativo: true, abre: abre, fecha: fecha, filaAte: fila === fecha ? '' : fila, agendaAte: ag === fecha ? '' : ag };
    }
    return { ok: true, semana: out };
  }

  /** Confere um pedido de controle manual e devolve o registro a gravar (com o fim sempre no mesmo dia). */
  function montarManual(pedido, agora) {
    var modo = pedido && pedido.modo;
    var hoje = isoDia(agora);
    if (modo === 'automatico') return { ok: true, manual: { modo: 'automatico', fila: null, agenda: null, ate: '' } };
    var bool = function (v) { return v === null || v === undefined ? null : v === true ? true : v === false ? false : undefined; };
    if (modo === 'fechado') return { ok: true, manual: { modo: 'fechado', fila: null, agenda: null, ate: fimDoDia(agora) } };
    if (modo === 'aberto') {
      var hora = String(pedido.ate || '');
      if (!HORA_RE.test(hora)) return { ok: false, erro: 'Informe até que horas o salão fica aberto (ex.: 21:00).' };
      var ate = hoje + 'T' + hora;
      if (ate <= localStr(agora)) return { ok: false, erro: 'O horário de encerramento precisa ser depois de agora.' };
      if (pedido.fila !== true && pedido.fila !== false || pedido.agenda !== true && pedido.agenda !== false) return { ok: false, erro: 'Escolha o que fica aberto: fila, agendamentos ou os dois.' };
      if (!pedido.fila && !pedido.agenda) return { ok: false, erro: 'Escolha pelo menos a fila ou os agendamentos.' };
      return { ok: true, manual: { modo: 'aberto', fila: pedido.fila, agenda: pedido.agenda, ate: ate } };
    }
    if (modo === 'modalidades') {
      var f = bool(pedido.fila), a = bool(pedido.agenda);
      if (f === undefined || a === undefined) return { ok: false, erro: 'Valor inválido para fila ou agendamentos.' };
      if (f === null && a === null) return { ok: true, manual: { modo: 'automatico', fila: null, agenda: null, ate: '' } };
      return { ok: true, manual: { modo: 'modalidades', fila: f, agenda: a, ate: fimDoDia(agora) } };
    }
    return { ok: false, erro: 'Modo de controle inválido.' };
  }

  /**
   * cfg: { ativo, semana, manual: { modo, fila, agenda, ate } }; agora: Date com a hora LOCAL da barbearia;
   * bloqueioHoje: há bloqueio de dia inteiro na data de hoje.
   * Devolve { origem, salao, fila, agenda } (cada um { aberto|aberta, motivo }) e proximaEmSeg (próxima mudança prevista hoje).
   */
  function avaliar(cfg, agora, bloqueioHoje) {
    var hm = hhmm(agora), agoraStr = localStr(agora);
    var man = cfg.manual && cfg.manual.modo && cfg.manual.modo !== 'automatico' && cfg.manual.ate && cfg.manual.ate > agoraStr ? cfg.manual : null;
    var dia = cfg.ativo ? (cfg.semana && cfg.semana[agora.getDay()]) || { ativo: false } : null;

    var progSalao = !cfg.ativo || !!(dia.ativo && dentro(hm, dia.abre, dia.fecha));
    var motivoProg = progSalao ? null : (dia.ativo ? 'fora_do_horario' : 'dia_sem_funcionamento');
    var progFila = progSalao && (!cfg.ativo || hm < (dia.filaAte || dia.fecha));
    var progAgenda = progSalao && (!cfg.ativo || hm < (dia.agendaAte || dia.fecha));

    var r = { origem: 'automatico' };
    if (bloqueioHoje) {
      r.origem = 'bloqueio';
      r.salao = { aberto: false, motivo: 'bloqueio' }; r.fila = { aberta: false, motivo: 'bloqueio' }; r.agenda = { aberta: false, motivo: 'bloqueio' };
    } else if (man && man.modo === 'fechado') {
      r.origem = 'manual';
      r.salao = { aberto: false, motivo: 'manual' }; r.fila = { aberta: false, motivo: 'manual' }; r.agenda = { aberta: false, motivo: 'manual' };
    } else if (man && man.modo === 'aberto') {
      r.origem = 'manual';
      r.salao = { aberto: true, motivo: 'manual' };
      r.fila = { aberta: !!man.fila, motivo: man.fila ? 'manual' : 'manual_fechada' };
      r.agenda = { aberta: !!man.agenda, motivo: man.agenda ? 'manual' : 'manual_fechada' };
    } else {
      if (man) r.origem = 'manual'; // modalidades: o salão segue a programação
      r.salao = { aberto: progSalao, motivo: progSalao ? 'programacao' : motivoProg };
      var porMod = function (valor, prog) {
        if (man && valor !== null && valor !== undefined) return { aberto: valor, motivo: valor ? 'manual' : 'manual_fechada' };
        return { aberto: prog, motivo: prog ? 'programacao' : (progSalao ? 'limite' : motivoProg) };
      };
      var f = porMod(man && man.fila, progFila), a = porMod(man && man.agenda, progAgenda);
      r.fila = { aberta: f.aberto, motivo: f.motivo }; r.agenda = { aberta: a.aberto, motivo: a.motivo };
    }

    // próxima mudança prevista ainda hoje (para a tela se atualizar sozinha): programação, fim do controle manual e meia-noite
    var marcas = [fimDoDia(agora)];
    if (dia && dia.ativo) [dia.abre, dia.fecha, dia.filaAte, dia.agendaAte].forEach(function (h) { if (h && h > hm) marcas.push(isoDia(agora) + 'T' + h); });
    if (man) marcas.push(man.ate);
    var prox = marcas.filter(function (m) { return m > agoraStr; }).sort()[0];
    if (prox) {
      var p = prox.split(/[-T:]/).map(Number);
      r.proximaEmSeg = Math.max(1, Math.round((new Date(p[0], p[1] - 1, p[2], p[3], p[4]).getTime() - agora.getTime()) / 1000));
    }
    return r;
  }

  var api = { DIAS: DIAS, semanaVazia: semanaVazia, validarSemana: validarSemana, montarManual: montarManual, avaliar: avaliar, localStr: localStr };
  GS.Funcionamento = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
