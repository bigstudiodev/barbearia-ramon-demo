/* Barbearia do Ramon — promoções, tabelas temporárias e avisos ao cliente (administrados pelo Ramon).
 * Regras:
 *  - Uma promoção tem título (o selo que o cliente vê, ex.: "Especial de Natal"), início, fim e o preço de cada serviço incluído.
 *    O preço pode ser menor (desconto) ou maior (tabela de época) que o normal: vale o que o Ramon informar.
 *  - Fora do período, vale o preço normal do catálogo, sem ninguém precisar lembrar de desligar.
 *  - Promoção relâmpago: começa na hora e dura poucas horas; tem prioridade sobre as demais.
 *  - Duas promoções no mesmo serviço e no mesmo momento: vale a relâmpago; depois, a que começou por último.
 *  - Reservas e atendimentos guardam o preço vigente no momento (cópia): o fim da promoção nunca altera o histórico.
 *  - Aviso ao cliente: recado curto no topo do site, com início e, se quiser, fim.
 *  - Horários: no formulário, data e hora locais ('AAAA-MM-DDTHH:MM'); no estado, instantes ISO.
 *  - Valores em centavos (inteiros). */
(function (root) {
  'use strict';
  var GS = (root.GS = root.GS || {});
  var U = GS.Util || require('../core/util.js');

  var LIMITES = {
    tituloMin: 3, tituloMax: 40, itensMax: 50, diasMax: 120,
    relampagoMin: 15, relampagoMax: 720,
    avisoMin: 3, avisoMax: 160,
    precoMaxCentavos: 100000000
  };
  var ESTILOS = { info: 'Informação', destaque: 'Destaque', alerta: 'Importante' };
  var LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

  function limpo(s) { return String(s === undefined || s === null ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim(); }

  /** 'AAAA-MM-DDTHH:MM' válido (data existente, hora 00:00–23:59)? Devolve o texto normalizado ou null. */
  function localValido(s) {
    var m = LOCAL_RE.exec(String(s || '').trim());
    if (!m) return null;
    var a = +m[1], me = +m[2], d = +m[3], h = +m[4], mi = +m[5];
    if (a < 2000 || a > 2100 || me < 1 || me > 12 || d < 1 || h > 23 || mi > 59) return null;
    var dt = new Date(Date.UTC(a, me - 1, d));
    if (dt.getUTCMonth() !== me - 1) return null; // 31/02 etc.
    return m[0];
  }
  /** Minutos entre dois horários locais (só para conferir duração; o fuso não muda a diferença). */
  function minutosEntre(a, b) {
    var x = LOCAL_RE.exec(a), y = LOCAL_RE.exec(b);
    return (Date.UTC(+y[1], +y[2] - 1, +y[3], +y[4], +y[5]) - Date.UTC(+x[1], +x[2] - 1, +x[3], +x[4], +x[5])) / 60000;
  }
  /** Horário local do navegador -> instante ISO (usado pela demonstração; o servidor converte no fuso da barbearia). */
  function localParaIso(s) {
    var m = LOCAL_RE.exec(s);
    return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).toISOString();
  }
  /** Instante -> 'AAAA-MM-DDTHH:MM' no horário local do navegador (preenche campos de edição). */
  function isoParaLocal(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function preco(v) {
    if (typeof v === 'number') return Math.round(v) === v ? v : null;
    if (typeof v !== 'string' || !/^\s*(R\$)?\s*[0-9.,]+\s*$/.test(v)) return null;
    return U.parseBRL(v);
  }

  /** Valida o que o Ramon digitou. Relâmpago: só título, itens e duração (começa agora). */
  function validarPromocao(d) {
    d = d || {};
    var titulo = limpo(d.titulo);
    if (titulo.length < LIMITES.tituloMin || titulo.length > LIMITES.tituloMax) {
      return { ok: false, campo: 'titulo', erro: 'Dê um nome à promoção, de ' + LIMITES.tituloMin + ' a ' + LIMITES.tituloMax + ' letras (ex.: Especial de Natal).' };
    }
    var brutos = Array.isArray(d.itens) ? d.itens : [];
    if (brutos.length > LIMITES.itensMax) return { ok: false, campo: 'itens', erro: 'Serviços demais na mesma promoção.' };
    var itens = [], vistos = {};
    for (var i = 0; i < brutos.length; i++) {
      var it = brutos[i] || {};
      var sid = limpo(it.servicoId);
      if (!sid || !/^[A-Za-z0-9_-]{1,40}$/.test(sid)) return { ok: false, campo: 'itens', erro: 'Serviço inválido na promoção.' };
      if (vistos[sid]) continue;
      var c = preco(it.precoCentavos !== undefined ? it.precoCentavos : it.preco);
      if (typeof c !== 'number' || !(c > 0) || c > LIMITES.precoMaxCentavos) return { ok: false, campo: 'itens', servicoId: sid, erro: 'Informe um preço válido, maior que zero, para cada serviço marcado.' };
      vistos[sid] = true;
      itens.push({ servicoId: sid, precoCentavos: c });
    }
    if (!itens.length) return { ok: false, campo: 'itens', erro: 'Marque pelo menos um serviço e informe o preço da promoção.' };
    if (d.relampago === true) {
      var dur = typeof d.duracaoMin === 'string' && /^\d{1,4}$/.test(d.duracaoMin) ? parseInt(d.duracaoMin, 10) : d.duracaoMin;
      if (typeof dur !== 'number' || Math.round(dur) !== dur || dur < LIMITES.relampagoMin || dur > LIMITES.relampagoMax) {
        return { ok: false, campo: 'duracaoMin', erro: 'A promoção relâmpago dura de 15 minutos a 12 horas.' };
      }
      return { ok: true, promocao: { titulo: titulo, relampago: true, duracaoMin: dur, itens: itens } };
    }
    var ini = localValido(d.inicio), fim = localValido(d.fim);
    if (!ini) return { ok: false, campo: 'inicio', erro: 'Informe a data e a hora de início.' };
    if (!fim) return { ok: false, campo: 'fim', erro: 'Informe a data e a hora de término.' };
    var m = minutosEntre(ini, fim);
    if (m <= 0) return { ok: false, campo: 'fim', erro: 'O término precisa ser depois do início.' };
    if (m > LIMITES.diasMax * 1440) return { ok: false, campo: 'fim', erro: 'Uma promoção pode durar no máximo ' + LIMITES.diasMax + ' dias.' };
    return { ok: true, promocao: { titulo: titulo, relampago: false, inicio: ini, fim: fim, itens: itens } };
  }

  function validarAviso(d) {
    d = d || {};
    var texto = limpo(d.texto);
    if (texto.length < LIMITES.avisoMin || texto.length > LIMITES.avisoMax) {
      return { ok: false, campo: 'texto', erro: 'Escreva o aviso com até ' + LIMITES.avisoMax + ' caracteres.' };
    }
    var estilo = ESTILOS[d.estilo] ? d.estilo : null;
    if (!estilo) return { ok: false, campo: 'estilo', erro: 'Escolha o tipo do aviso.' };
    var ini = d.inicio ? localValido(d.inicio) : null;
    if (d.inicio && !ini) return { ok: false, campo: 'inicio', erro: 'Data e hora de início inválidas.' };
    var fim = d.fim ? localValido(d.fim) : null;
    if (d.fim && !fim) return { ok: false, campo: 'fim', erro: 'Data e hora de término inválidas.' };
    if (ini && fim && minutosEntre(ini, fim) <= 0) return { ok: false, campo: 'fim', erro: 'O término precisa ser depois do início.' };
    return { ok: true, aviso: { texto: texto, estilo: estilo, inicio: ini, fim: fim } };
  }

  function ms(x) { var t = x instanceof Date ? x.getTime() : new Date(x).getTime(); return isNaN(t) ? NaN : t; }
  function lista(state, chave) { return state && Array.isArray(state[chave]) ? state[chave] : []; }

  /** 'agendada' | 'ativa' | 'encerrada' */
  function situacao(p, agora) {
    var t = ms(agora);
    if (t < ms(p.inicio)) return 'agendada';
    if (t >= ms(p.fim)) return 'encerrada';
    return 'ativa';
  }
  var ROTULOS = { agendada: 'Agendada', ativa: 'Valendo agora', encerrada: 'Encerrada' };

  /** Ordem de prioridade: relâmpago primeiro, depois a que começou por último (e, empatado, a criada por último). */
  function prioridade(a, b) {
    if (!!a.relampago !== !!b.relampago) return a.relampago ? -1 : 1;
    var d = ms(b.inicio) - ms(a.inicio);
    if (d) return d;
    return String(b.id).localeCompare(String(a.id), 'en', { numeric: true });
  }

  function ativas(promocoes, agora) {
    return (promocoes || []).filter(function (p) { return situacao(p, agora) === 'ativa'; }).sort(prioridade);
  }

  /** Promoção que vale agora para o serviço, com o preço dela. null = vale o preço normal. */
  function vigente(promocoes, servicoId, agora) {
    var at = ativas(promocoes, agora);
    for (var i = 0; i < at.length; i++) {
      var it = (at[i].itens || []).filter(function (x) { return String(x.servicoId) === String(servicoId); })[0];
      if (it) return { precoCentavos: it.precoCentavos, promocao: at[i] };
    }
    return null;
  }

  /** Cópias dos serviços com o preço que vale agora. Em promoção: precoNormalCentavos e promocao {id, titulo, fim, relampago}. */
  function aplicar(servicos, promocoes, agora) {
    return (servicos || []).map(function (s) {
      var v = vigente(promocoes, s.id, agora);
      if (!v || v.precoCentavos === s.precoCentavos) return s;
      var c = {};
      for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k)) c[k] = s[k];
      c.precoNormalCentavos = s.precoCentavos;
      c.precoCentavos = v.precoCentavos;
      c.promocao = { id: String(v.promocao.id), titulo: v.promocao.titulo, fim: v.promocao.fim, relampago: !!v.promocao.relampago };
      return c;
    });
  }

  function avisosAtivos(avisos, agora) {
    var t = ms(agora);
    return (avisos || []).filter(function (a) { return ms(a.inicio) <= t && (!a.fim || t < ms(a.fim)); })
      .sort(function (a, b) { return ms(b.inicio) - ms(a.inicio); });
  }

  /** "termina em 1h 20min" / "termina em 3 dias" — para o contador do site. */
  function falta(fim, agora) {
    var s = Math.max(0, Math.floor((ms(fim) - ms(agora)) / 1000));
    var d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    if (d >= 2) return d + ' dias';
    if (d === 1) return '1 dia e ' + h + 'h';
    if (h) return h + 'h ' + (m < 10 ? '0' : '') + m + 'min';
    if (m) return m + 'min';
    return 'menos de 1 min';
  }

  /** 'até 01/01' ou, terminando hoje, 'hoje às 18h' — para a faixa do site (mesmo formato de hora dos avisos). */
  function validade(p, agora) {
    var f = new Date(p.fim), a = agora ? new Date(agora) : new Date();
    var p2 = function (n) { return (n < 10 ? '0' : '') + n; };
    if (f.toDateString() === a.toDateString()) return 'hoje às ' + f.getHours() + 'h' + (f.getMinutes() ? p2(f.getMinutes()) : '');
    return p2(f.getDate()) + '/' + p2(f.getMonth() + 1);
  }

  /* -------- escrita no estado local (demonstração). O servidor tem as próprias rotas com as mesmas regras. -------- */

  function servicoExiste(state, id) { return (state.servicos || []).some(function (s) { return s.id === id; }); }

  function criarPromocao(state, dados, agora) {
    var v = validarPromocao(dados);
    if (!v.ok) return v;
    var p = v.promocao;
    for (var i = 0; i < p.itens.length; i++) if (!servicoExiste(state, p.itens[i].servicoId)) return { ok: false, campo: 'itens', erro: 'Serviço não encontrado.' };
    var ini, fim;
    if (p.relampago) { ini = agora.toISOString(); fim = new Date(agora.getTime() + p.duracaoMin * 60000).toISOString(); }
    else {
      ini = localParaIso(p.inicio); fim = localParaIso(p.fim);
      if (ms(fim) <= ms(agora)) return { ok: false, campo: 'fim', erro: 'O término já passou. Escolha uma data futura.' };
    }
    if (!Array.isArray(state.promocoes)) state.promocoes = [];
    var nova = { id: U.uid('prm'), titulo: p.titulo, relampago: p.relampago, inicio: ini, fim: fim, itens: p.itens, criadoEm: agora.toISOString() };
    state.promocoes.push(nova);
    return { ok: true, promocao: nova };
  }

  function achar(state, chave, id) { return lista(state, chave).filter(function (x) { return x.id === id; })[0]; }

  function atualizarPromocao(state, id, dados, agora) {
    var atual = achar(state, 'promocoes', id);
    if (!atual) return { ok: false, erro: 'Promoção não encontrada.' };
    var v = validarPromocao(Object.assign({}, dados, { relampago: false }));
    if (!v.ok) return v;
    for (var i = 0; i < v.promocao.itens.length; i++) if (!servicoExiste(state, v.promocao.itens[i].servicoId)) return { ok: false, campo: 'itens', erro: 'Serviço não encontrado.' };
    var fim = localParaIso(v.promocao.fim);
    if (ms(fim) <= ms(agora)) return { ok: false, campo: 'fim', erro: 'O término já passou. Para encerrar agora, use "Encerrar agora".' };
    atual.titulo = v.promocao.titulo; atual.inicio = localParaIso(v.promocao.inicio); atual.fim = fim; atual.itens = v.promocao.itens; atual.relampago = false;
    return { ok: true, promocao: atual };
  }

  function encerrar(state, chave, id, agora) {
    var x = achar(state, chave, id);
    if (!x) return { ok: false, erro: chave === 'promocoes' ? 'Promoção não encontrada.' : 'Aviso não encontrado.' };
    var t = agora.toISOString();
    if (ms(x.inicio) > ms(agora)) x.inicio = t; // ainda não tinha começado: encerra sem nunca ter valido
    if (!x.fim || ms(x.fim) > ms(agora)) x.fim = t;
    return { ok: true };
  }

  function remover(state, chave, id) {
    var antes = lista(state, chave).length;
    state[chave] = lista(state, chave).filter(function (x) { return x.id !== id; });
    return state[chave].length === antes ? { ok: false, erro: 'Não encontrado.' } : { ok: true };
  }

  function criarAviso(state, dados, agora) {
    var v = validarAviso(dados);
    if (!v.ok) return v;
    var a = v.aviso;
    var ini = a.inicio ? localParaIso(a.inicio) : agora.toISOString();
    var fim = a.fim ? localParaIso(a.fim) : null;
    if (fim && ms(fim) <= ms(agora)) return { ok: false, campo: 'fim', erro: 'O término já passou. Escolha uma data futura.' };
    if (fim && ms(fim) <= ms(ini)) return { ok: false, campo: 'fim', erro: 'O término precisa ser depois do início.' };
    if (!Array.isArray(state.avisos)) state.avisos = [];
    var novo = { id: U.uid('avs'), texto: a.texto, estilo: a.estilo, inicio: ini, fim: fim, criadoEm: agora.toISOString() };
    state.avisos.push(novo);
    return { ok: true, aviso: novo };
  }

  /* ======================= fechamento: o aviso e a agenda saem da mesma ação ======================= */
  var FECHAMENTOS = { fechado: 'Fechado o dia inteiro', mais_cedo: 'Fecha mais cedo', mais_tarde: 'Abre mais tarde' };
  var DATA_RE = /^(\d{4})-(\d{2})-(\d{2})$/, HORA_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function dataLocal(d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function somaDiasData(data, n) { var m = DATA_RE.exec(data); var d = new Date(+m[1], +m[2] - 1, +m[3] + n, 12); return dataLocal(d); }
  function dm(data) { var m = DATA_RE.exec(data); return m[3] + '/' + m[2]; }
  function horaTexto(h) { var m = HORA_RE.exec(h); return +m[1] + 'h' + (m[2] === '00' ? '' : m[2]); }

  /** Texto do aviso gerado a partir do fechamento (nunca digitado à mão, para não contradizer a agenda). */
  function textoFechamento(f, agora) {
    var hoje = dataLocal(agora ? new Date(agora) : new Date());
    var quando = f.data === hoje ? 'Hoje' : f.data === somaDiasData(hoje, 1) ? 'Amanhã' : 'Dia ' + dm(f.data);
    var rot = quando === 'Hoje' || quando === 'Amanhã' ? quando + ' (' + dm(f.data) + ')' : quando;
    if (f.tipo === 'fechado') return rot + ' a barbearia ' + (quando === 'Hoje' ? 'está' : 'estará') + ' fechada.';
    quando = rot;
    if (f.tipo === 'mais_cedo') return quando + ' fechamos mais cedo, às ' + horaTexto(f.hora) + '.';
    return quando + ' abrimos mais tarde, às ' + horaTexto(f.hora) + '.';
  }

  /** { tipo, data 'YYYY-MM-DD', hora 'HH:MM' } → bloqueio da agenda + aviso. A data vai de hoje até 120 dias. */
  function validarFechamento(d, agora) {
    d = d || {};
    if (!FECHAMENTOS[d.tipo]) return { ok: false, campo: 'tipo', erro: 'Escolha o tipo de fechamento.' };
    if (!DATA_RE.test(String(d.data || ''))) return { ok: false, campo: 'data', erro: 'Escolha o dia.' };
    var hoje = dataLocal(agora ? new Date(agora) : new Date());
    if (d.data < hoje) return { ok: false, campo: 'data', erro: 'Esse dia já passou.' };
    if (d.data > somaDiasData(hoje, LIMITES.diasMax)) return { ok: false, campo: 'data', erro: 'Escolha um dia nos próximos ' + LIMITES.diasMax + ' dias.' };
    var hora = d.tipo === 'fechado' ? null : String(d.hora || '');
    if (hora !== null && !HORA_RE.test(hora)) return { ok: false, campo: 'hora', erro: 'Informe o horário.' };
    if (hora === '00:00' || hora === '23:59') return { ok: false, campo: 'hora', erro: 'Escolha um horário dentro do expediente.' };
    var f = { tipo: d.tipo, data: d.data, hora: hora };
    var bloqueio = d.tipo === 'fechado' ? { data: d.data, diaInteiro: true, inicio: '', fim: '' }
      : d.tipo === 'mais_cedo' ? { data: d.data, diaInteiro: false, inicio: hora, fim: '23:59' }
      : { data: d.data, diaInteiro: false, inicio: '00:00', fim: hora };
    bloqueio.motivo = FECHAMENTOS[d.tipo];
    return { ok: true, fechamento: f, bloqueio: bloqueio,
      aviso: { texto: textoFechamento(f, agora), estilo: d.tipo === 'fechado' ? 'alerta' : 'destaque', fimLocal: somaDiasData(d.data, 1) + 'T00:00' } };
  }

  /* ======================= divulgação: imagem + texto pronto + link ======================= */
  function brl(c) { return 'R$ ' + (c / 100).toFixed(2).replace('.', ',').replace(/,00$/, ''); }
  /**
   * Texto que acompanha a imagem. canal 'whatsapp' leva o link; 'instagram' não aceita link clicável na legenda → "link na bio".
   * servicos: já com o preço vigente (aplicar). promo: a promoção divulgada, ou null para a tabela do dia.
   */
  function textoDivulgacao(op) {
    var promo = op.promo, agora = op.agora ? new Date(op.agora) : new Date();
    var itens = (op.servicos || []).filter(function (s) { return !promo || (s.promocao && String(s.promocao.id) === String(promo.id)); });
    var linhas = [];
    if (promo) {
      linhas.push((promo.relampago ? '⚡ ' : '✂️ ') + promo.titulo.toUpperCase());
      linhas.push(promo.relampago ? 'Só até ' + validade(promo, agora).replace(/^hoje às /, '') + '!' : 'Válido até ' + validade(promo, agora) + '.');
    } else linhas.push('✂️ Tabela de preços');
    linhas.push('');
    itens.slice(0, 12).forEach(function (s) {
      var antes = s.precoNormalCentavos && s.precoNormalCentavos > s.precoCentavos ? ' (era ' + brl(s.precoNormalCentavos) + ')' : '';
      linhas.push('• ' + s.nome + ': ' + brl(s.precoCentavos) + antes);
    });
    linhas.push('');
    if (op.canal === 'instagram') linhas.push('Agende ou entre na fila pelo link na bio.');
    else linhas.push('Agende ou entre na fila: ' + (op.link || ''));
    return linhas.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  function textoDivulgacaoAviso(a, op) {
    return a.texto + '\n\n' + (op.canal === 'instagram' ? 'Mais informações no link da bio.' : 'Agende ou entre na fila: ' + (op.link || ''));
  }

  /* ======================= resultado de uma promoção ======================= */
  /**
   * atendimentos no formato do domínio: { servicos: [{ precoCentavos, precoNormalCentavos?, promocaoId? }], anulado?, pagamento?: { valorCentavos } }.
   * Conta só os itens marcados com a promoção (a marca é gravada na cópia do serviço quando o cliente reserva ou entra na fila).
   */
  function resultado(promocaoId, atendimentos) {
    var r = { atendimentos: 0, servicos: 0, valorCentavos: 0, normalCentavos: 0, diferencaCentavos: 0, recebidoCentavos: 0 };
    (atendimentos || []).forEach(function (a) {
      if (a.anulado) return;
      var its = (a.servicos || []).filter(function (s) { return s.promocaoId !== undefined && String(s.promocaoId) === String(promocaoId); });
      if (!its.length) return;
      r.atendimentos++;
      its.forEach(function (s) {
        r.servicos++; r.valorCentavos += s.precoCentavos;
        r.normalCentavos += s.precoNormalCentavos || s.precoCentavos;
      });
      if (a.pagamento && a.pagamento.valorCentavos) {
        var tab = (a.servicos || []).reduce(function (n, s) { return n + (s.precoCentavos || 0); }, 0);
        var parte = its.reduce(function (n, s) { return n + s.precoCentavos; }, 0);
        r.recebidoCentavos += tab ? Math.round(a.pagamento.valorCentavos * parte / tab) : 0;
      }
    });
    r.diferencaCentavos = r.normalCentavos - r.valorCentavos; // > 0: desconto concedido; < 0: tabela de época acima do normal
    return r;
  }
  /** Janelas das 4 semanas anteriores com o mesmo dia da semana e horário (só para promoções de até 7 dias). */
  function janelasComparacao(p) {
    var ini = ms(p.inicio), fim = ms(p.fim);
    if (!(fim > ini) || fim - ini > 7 * 86400000) return [];
    return [1, 2, 3, 4].map(function (k) { return { inicio: new Date(ini - k * 7 * 86400000).toISOString(), fim: new Date(fim - k * 7 * 86400000).toISOString() }; });
  }

  /* ======================= repetir e lembrar ======================= */
  function somaAnos(iso, n) { var d = new Date(iso); d.setFullYear(d.getFullYear() + n); return d.toISOString(); }
  /** Mesmas datas no próximo ano em que a promoção ainda não terminou. */
  function sugerirRepeticao(p, agora) {
    var n = 1, t = ms(agora);
    while (ms(somaAnos(p.fim, n)) <= t && n < 10) n++;
    var ini = somaAnos(p.inicio, n);
    if (ms(ini) < t) ini = new Date(t).toISOString();
    return { titulo: p.titulo, inicio: ini, fim: somaAnos(p.fim, n), itens: (p.itens || []).map(function (i) { return { servicoId: i.servicoId, precoCentavos: i.precoCentavos }; }) };
  }
  /** Itens que eram desconto e hoje já não são (o preço normal baixou até o preço da promoção ou abaixo). */
  function avisosRepeticao(p, servicos) {
    return (p.itens || []).map(function (i) {
      var s = (servicos || []).filter(function (x) { return String(x.id) === String(i.servicoId); })[0];
      if (!s) return { servicoId: i.servicoId, texto: 'Um serviço desta promoção não existe mais e ficou de fora.' };
      if (!s.ativo) return { servicoId: i.servicoId, texto: s.nome + ' está desativado e ficou de fora.' };
      return null;
    }).filter(Boolean);
  }

  function pascoa(ano) { // algoritmo de Meeus/Jones/Butcher
    var a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    var h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    var mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(ano, mes - 1, dia, 12);
  }
  function enesimoDia(ano, mes, diaSemana, n) { var d = new Date(ano, mes - 1, 1, 12); while (d.getDay() !== diaSemana) d.setDate(d.getDate() + 1); d.setDate(d.getDate() + 7 * (n - 1)); return d; }
  /** Datas fortes do ano para barbearia (data local 'YYYY-MM-DD'). */
  function datasFortes(ano) {
    var carnaval = pascoa(ano); carnaval.setDate(carnaval.getDate() - 47);
    var bf = enesimoDia(ano, 11, 4, 4); bf.setDate(bf.getDate() + 1);
    return [
      { chave: 'carnaval', nome: 'Carnaval', data: dataLocal(carnaval) },
      { chave: 'pais', nome: 'Dia dos Pais', data: dataLocal(enesimoDia(ano, 8, 0, 2)) },
      { chave: 'black-friday', nome: 'Black Friday', data: dataLocal(bf) },
      { chave: 'natal', nome: 'Natal', data: ano + '-12-25' },
      { chave: 'ano-novo', nome: 'Fim de ano', data: ano + '-12-31' }
    ];
  }
  /**
   * Próxima data forte nos próximos `dias` (padrão 15) que ainda não tem promoção cobrindo o dia nem foi dispensada.
   * dispensadas: lista de 'chave-ano'. Devolve { chave, nome, data, faltam, id, anterior } ou null. anterior = promoção do ano passado para repetir.
   */
  function lembrete(promocoes, agora, dispensadas, dias) {
    var a = new Date(agora), hoje = dataLocal(a), lim = somaDiasData(hoje, dias || 15);
    var lista = datasFortes(a.getFullYear()).concat(datasFortes(a.getFullYear() + 1));
    for (var i = 0; i < lista.length; i++) {
      var d = lista[i];
      if (d.data < hoje || d.data > lim) continue;
      var id = d.chave + '-' + d.data.slice(0, 4);
      if ((dispensadas || []).indexOf(id) >= 0) continue;
      var inicioDia = ms(localParaIso(d.data + 'T00:00')), fimDia = inicioDia + 86400000;
      var coberta = (promocoes || []).some(function (p) { return !p.relampago && ms(p.inicio) < fimDia && ms(p.fim) > inicioDia; });
      if (coberta) continue;
      var umAno = inicioDia - 365 * 86400000;
      var anterior = (promocoes || []).filter(function (p) { return !p.relampago && ms(p.inicio) < umAno + 20 * 86400000 && ms(p.fim) > umAno - 20 * 86400000; })
        .sort(function (x, y) { return Math.abs(ms(x.inicio) - umAno) - Math.abs(ms(y.inicio) - umAno); })[0] || null;
      var faltam = Math.round((ms(localParaIso(d.data + 'T12:00')) - ms(localParaIso(hoje + 'T12:00'))) / 86400000);
      return { chave: d.chave, nome: d.nome, data: d.data, faltam: faltam, id: id, anterior: anterior };
    }
    return null;
  }

  GS.Promocoes = {
    FECHAMENTOS: FECHAMENTOS, validarFechamento: validarFechamento, textoFechamento: textoFechamento,
    textoDivulgacao: textoDivulgacao, textoDivulgacaoAviso: textoDivulgacaoAviso,
    resultado: resultado, janelasComparacao: janelasComparacao,
    sugerirRepeticao: sugerirRepeticao, avisosRepeticao: avisosRepeticao, datasFortes: datasFortes, lembrete: lembrete,
    LIMITES: LIMITES, ESTILOS: ESTILOS, ROTULOS: ROTULOS,
    localValido: localValido, localParaIso: localParaIso, isoParaLocal: isoParaLocal, minutosEntre: minutosEntre,
    validarPromocao: validarPromocao, validarAviso: validarAviso,
    situacao: situacao, prioridade: prioridade, ativas: ativas, vigente: vigente, aplicar: aplicar, avisosAtivos: avisosAtivos, falta: falta, validade: validade,
    criarPromocao: criarPromocao, atualizarPromocao: atualizarPromocao,
    encerrarPromocao: function (s, id, agora) { return encerrar(s, 'promocoes', id, agora); },
    removerPromocao: function (s, id) { return remover(s, 'promocoes', id); },
    criarAviso: criarAviso,
    encerrarAviso: function (s, id, agora) { return encerrar(s, 'avisos', id, agora); },
    removerAviso: function (s, id) { return remover(s, 'avisos', id); }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = GS.Promocoes;
})(typeof globalThis !== 'undefined' ? globalThis : this);
