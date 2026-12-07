/* Barbearia do Ramon — disponibilidade: dias/horários, bloqueios e horários livres.
 * Nada é pré-definido: sem configuração do Ramon, não existem horários. */
(function (root) {
  'use strict';
  var GS = (root.GS = root.GS || {});
  var U = GS.Util || require('../core/util.js');

  var STATUS_ATIVOS = ['pendente', 'confirmado'];

  function diaConfig(config, data) {
    var d = config.semana && config.semana[U.diaSemana(data)];
    if (!d || !d.ativo || !U.horaValida(d.inicio) || !U.horaValida(d.fim)) return null;
    if (U.minutos(d.fim) <= U.minutos(d.inicio)) return null;
    return d;
  }

  /** Duração de um atendimento: a do serviço escolhido (quando informada) ou a duração padrão de cada horário. */
  function duracaoPadrao(state, dur) { return dur >= 5 ? dur : state.config.duracaoMin; }

  function bloqueado(state, data, hora, durServico) {
    var dur = duracaoPadrao(state, durServico);
    var ini = U.minutos(hora);
    var fim = ini + dur;
    return state.bloqueios.some(function (b) {
      if (b.data !== data) return false;
      if (b.diaInteiro) return true;
      return ini < U.minutos(b.fim) && fim > U.minutos(b.inicio);
    });
  }

  /** Horário ocupado: algum agendamento ativo se sobrepõe ao período [hora, hora + duração). Cada agendamento usa a sua própria duração. */
  function ocupado(state, data, hora, ignorarId, durServico) {
    var ini = U.minutos(hora);
    var fim = ini + duracaoPadrao(state, durServico);
    return state.agendamentos.some(function (a) {
      if (a.id === ignorarId || a.data !== data || STATUS_ATIVOS.indexOf(a.status) < 0) return false;
      var aIni = U.minutos(a.hora);
      return ini < aIni + duracaoPadrao(state, a.duracaoMin) && fim > aIni;
    });
  }

  function passado(data, hora, agora) {
    if (data < U.isoData(agora)) return true;
    if (data === U.isoData(agora)) return U.minutos(hora) <= U.minutos(U.horaAgora(agora));
    return false;
  }

  /** Lista os horários do dia: [{hora, situacao: 'livre'|'ocupado'|'bloqueado'|'passado'}]. */
  function horariosDoDia(state, data, agora, durServico) {
    var d = diaConfig(state.config, data);
    var passo = state.config.duracaoMin;
    if (!d || !(passo >= 5)) return [];
    var dur = duracaoPadrao(state, durServico);
    var lista = [];
    var fim = U.minutos(d.fim);
    for (var m = U.minutos(d.inicio); m + dur <= fim; m += passo) {
      var hora = U.hhmm(m);
      var situacao = 'livre';
      if (passado(data, hora, agora)) situacao = 'passado';
      else if (bloqueado(state, data, hora, dur)) situacao = 'bloqueado';
      else if (ocupado(state, data, hora, undefined, dur)) situacao = 'ocupado';
      lista.push({ hora: hora, situacao: situacao });
    }
    return lista;
  }

  /** Verifica se um horário pode receber um novo agendamento. */
  function validarHorario(state, data, hora, agora, ignorarId, durServico) {
    if (!U.dataValida(data)) return { ok: false, erro: 'Data inválida.' };
    if (!U.horaValida(hora)) return { ok: false, erro: 'Horário inválido.' };
    var h = horariosDoDia(state, data, agora, durServico).filter(function (x) { return x.hora === hora; })[0];
    if (!h) return { ok: false, erro: 'Esse horário não está disponível para atendimento.' };
    if (h.situacao === 'passado') return { ok: false, erro: 'Esse horário já passou.' };
    if (h.situacao === 'bloqueado') return { ok: false, erro: 'Esse período está bloqueado.' };
    if (ocupado(state, data, hora, ignorarId, durServico)) return { ok: false, erro: 'Esse horário já está reservado.' };
    return { ok: true };
  }

  /** Próximas datas (a partir de hoje) com ao menos um horário livre. */
  function datasComVagas(state, agora, dias, durServico) {
    var hoje = U.isoData(agora);
    var out = [];
    for (var i = 0; i < (dias || 14); i++) {
      var data = U.somaDias(hoje, i);
      var livres = horariosDoDia(state, data, agora, durServico).filter(function (h) { return h.situacao === 'livre'; });
      if (livres.length) out.push({ data: data, livres: livres.length });
    }
    return out;
  }

  /** Agendamentos ativos que colidem com um bloqueio proposto. */
  function conflitosDoBloqueio(state, b) {
    return state.agendamentos.filter(function (a) {
      if (a.data !== b.data || STATUS_ATIVOS.indexOf(a.status) < 0) return false;
      if (b.diaInteiro) return true;
      var ini = U.minutos(a.hora);
      return ini < U.minutos(b.fim) && ini + duracaoPadrao(state, a.duracaoMin) > U.minutos(b.inicio);
    });
  }

  function adicionarBloqueio(state, dados) {
    var b = { id: U.uid('blq'), data: dados.data, diaInteiro: !!dados.diaInteiro, inicio: dados.inicio || '', fim: dados.fim || '', motivo: String(dados.motivo || '').trim().slice(0, 80) };
    if (!U.dataValida(b.data)) return { ok: false, erro: 'Informe uma data válida.' };
    if (!b.diaInteiro) {
      if (!U.horaValida(b.inicio) || !U.horaValida(b.fim)) return { ok: false, erro: 'Informe início e fim do período.' };
      if (U.minutos(b.fim) <= U.minutos(b.inicio)) return { ok: false, erro: 'O fim deve ser depois do início.' };
    }
    var repetido = state.bloqueios.some(function (x) {
      return x.data === b.data && x.diaInteiro === b.diaInteiro && x.inicio === b.inicio && x.fim === b.fim;
    });
    if (repetido) return { ok: false, erro: 'Esse bloqueio já existe.' };
    var conflitos = conflitosDoBloqueio(state, b);
    state.bloqueios.push(b);
    return { ok: true, bloqueio: b, conflitos: conflitos };
  }

  function removerBloqueio(state, id) {
    var n = state.bloqueios.length;
    state.bloqueios = state.bloqueios.filter(function (b) { return b.id !== id; });
    return state.bloqueios.length < n ? { ok: true } : { ok: false, erro: 'Bloqueio não encontrado.' };
  }

  /** Valida e grava a configuração de dias/horários. */
  function definirSemana(state, semana, duracaoMin) {
    var dur = +duracaoMin;
    if (!(dur >= 10 && dur <= 240)) return { ok: false, erro: 'Duração do atendimento inválida (10 a 240 min).' };
    for (var i = 0; i < 7; i++) {
      var d = semana[i];
      if (d && d.ativo) {
        if (!U.horaValida(d.inicio) || !U.horaValida(d.fim)) return { ok: false, erro: U.nomeDia[i] + ': informe início e fim.' };
        if (U.minutos(d.fim) <= U.minutos(d.inicio)) return { ok: false, erro: U.nomeDia[i] + ': o fim deve ser depois do início.' };
        if (U.minutos(d.fim) - U.minutos(d.inicio) < dur) return { ok: false, erro: U.nomeDia[i] + ': a janela é menor que a duração do atendimento.' };
      }
    }
    var nova = {};
    for (var j = 0; j < 7; j++) {
      var s = semana[j] || {};
      nova[j] = { ativo: !!s.ativo, inicio: s.inicio || '', fim: s.fim || '' };
    }
    state.config.semana = nova;
    state.config.duracaoMin = dur;
    return { ok: true };
  }

  GS.Schedule = {
    STATUS_ATIVOS: STATUS_ATIVOS,
    diaConfig: diaConfig,
    horariosDoDia: horariosDoDia,
    validarHorario: validarHorario,
    datasComVagas: datasComVagas,
    conflitosDoBloqueio: conflitosDoBloqueio,
    adicionarBloqueio: adicionarBloqueio,
    removerBloqueio: removerBloqueio,
    definirSemana: definirSemana
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = GS.Schedule;
})(typeof globalThis !== 'undefined' ? globalThis : this);
