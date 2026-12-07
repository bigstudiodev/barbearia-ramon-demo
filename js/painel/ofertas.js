/* Barbearia do Ramon — painel: tela Promoções e avisos.
 * Tudo o que o Ramon fazia por fora (tabela de Natal, oferta do dia, "hoje fecho mais cedo") passa a ser feito aqui:
 *  - promoção relâmpago: começa agora e termina sozinha;
 *  - promoção ou tabela de época com início e fim: o site muda o preço na hora certa e volta ao normal sozinho;
 *  - avisos no topo do site;
 *  - imagem da tabela pronta para compartilhar, com os mesmos preços do site. */
(function (root) {
  'use strict';
  var GS = root.GS, U = GS.Util, UI = GS.UI, h = UI.h, P = GS.Painel, Prom = GS.Promocoes;

  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function quando(iso) { var d = new Date(iso); return p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()); }
  function localDe(d) { return Prom.isoParaLocal(d.toISOString()); }
  function servicosBase(store) { return GS.Catalogo.ativos(store.estado()).slice().sort(function (a, b) { return a.nome.toLowerCase() < b.nome.toLowerCase() ? -1 : 1; }); }
  function nomeServico(store, id) { var s = GS.Catalogo.achar(store.estado(), id); return s ? s.nome : 'Serviço removido'; }
  function promocoes(store) { return (store.estado().promocoes || []).slice(); }
  function avisos(store) { return (store.estado().avisos || []).slice(); }

  /** Preço com desconto em %, arredondado para baixo em R$ 1 quando passar de R$ 20 (preço "de vitrine"). */
  function comDesconto(cent, pct) {
    var v = Math.round(cent * (100 - pct) / 100);
    return v >= 2000 ? Math.floor(v / 100) * 100 : Math.max(100, Math.round(v / 50) * 50);
  }

  /* ---------------- o que o cliente vê agora ---------------- */
  function cartaoAgora(store) {
    var agora = store.agora();
    var ativas = Prom.ativas(promocoes(store), agora);
    var avs = Prom.avisosAtivos(avisos(store), agora);
    var itens = [];
    ativas.forEach(function (p) {
      itens.push(h('li.item.borda-v.oferta-ativa' + (p.relampago ? '.relampago' : ''),
        h('div.item-topo', h('span.item-titulo', p.titulo), h('span.selo.' + (p.relampago ? 'pendente' : 'realizado'), p.relampago ? 'Relâmpago' : 'Valendo agora')),
        h('div.item-meta', 'Termina em ' + Prom.falta(p.fim, agora) + ' (' + quando(p.fim) + ') · ' + (p.itens || []).map(function (i) { return nomeServico(store, i.servicoId) + ' ' + U.brl(i.precoCentavos); }).join(' · ')),
        h('div.acoes', h('button.btn.btn-sec.btn-peq.divulgar-btn', { type: 'button', onclick: function () { P.compartilharTabela(store, p); } }, 'Divulgar'),
          botaoResultado(store, p), botaoEncerrarPromo(store, p)),
        caixaResultado(p)));
    });
    avs.forEach(function (a) {
      var fch = a.bloqueioId;
      itens.push(h('li.item.borda-v' + (fch ? '.oferta-fechamento' : ''),
        h('div.item-topo', h('span.item-titulo', a.texto), h('span.selo.' + (fch ? 'pendente' : 'confirmado'), fch ? 'Agenda fechada' : 'Aviso no site')),
        h('div.item-meta', fch ? 'A agenda não aceita reservas nesse período' + (a.fechamento && a.fechamento.tipo !== 'fechado' ? ' e a fila fecha junto' : '') + '. Sai do site sozinho depois do dia.'
          : a.fim ? 'Sai do site em ' + quando(a.fim) : 'Fica no site até você encerrar'),
        h('div.acoes', h('button.btn.btn-sec.btn-peq.divulgar-btn', { type: 'button', onclick: function () { P.divulgarAviso(store, a); } }, 'Divulgar'), botaoEncerrarAviso(store, a))));
    });
    return h('section.cartao.azul',
      h('div.cartao-topo', h('h2', 'Agora no site'),
        h('button.btn.btn-sec.btn-peq', { type: 'button', onclick: function () { P.compartilharTabela(store, null); } }, 'Divulgar tabela')),
      itens.length ? h('ul.lista', itens) : P.vazio('Nenhuma promoção ou aviso no site agora. Os preços que aparecem são os normais do catálogo.'));
  }

  function botaoEncerrarPromo(store, p) {
    return h('button.btn.btn-cancelar.btn-peq', { type: 'button', onclick: function () {
      UI.confirmar('Encerrar promoção', '"' + p.titulo + '" sai do site agora e os preços voltam ao normal. Quem já reservou mantém o preço da promoção.', 'Encerrar agora',
        function () { return UI.resultado(store.encerrarPromocao(p.id), 'Promoção encerrada. Preços normais no site.'); }, true);
    } }, 'Encerrar agora');
  }
  function botaoEncerrarAviso(store, a) {
    if (a.bloqueioId) {
      return h('button.btn.btn-cancelar.btn-peq', { type: 'button', onclick: function () {
        UI.dialogo('Desfazer fechamento', h('p', 'A barbearia vai abrir normalmente nesse período? Reabrindo, a agenda volta a aceitar reservas e o aviso sai do site.'), [
          { texto: 'Voltar', classe: 'btn-sec' },
          { texto: 'Só tirar o aviso', classe: 'btn-sec', aoClicar: function () { return UI.resultado(store.encerrarAviso(a.id), 'Aviso retirado. A agenda continua fechada nesse período.'); } },
          { texto: 'Reabrir a agenda', classe: 'btn-prim', aoClicar: function () { return UI.resultado(store.encerrarAviso(a.id, { reabrir: true }), 'Agenda reaberta e aviso retirado.'); } }
        ]);
      } }, 'Desfazer');
    }
    return h('button.btn.btn-cancelar.btn-peq', { type: 'button', onclick: function () {
      UI.confirmar('Tirar aviso do site', 'O aviso deixa de aparecer para os clientes agora.', 'Tirar do site',
        function () { return UI.resultado(store.encerrarAviso(a.id), 'Aviso retirado do site.'); }, true);
    } }, 'Tirar do site');
  }

  /* ---------------- escolha de serviços com preço ---------------- */
  /** Lista de serviços com caixa de marcar e campo de preço. iniciais: [{servicoId, precoCentavos}]. */
  function tabelaPrecos(store, prefixo, iniciais) {
    var linhas = servicosBase(store).map(function (s) {
      var ini = (iniciais || []).filter(function (i) { return i.servicoId === s.id; })[0];
      var marcar = h('input', { type: 'checkbox', checked: !!ini, 'aria-label': 'Incluir ' + s.nome });
      var preco = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value: P.valorEmCampo(ini ? ini.precoCentavos : s.precoCentavos), 'aria-label': 'Preço na promoção — ' + s.nome });
      if (prefixo) { P.lembrar(prefixo + s.id + '.on', marcar); P.lembrar(prefixo + s.id + '.preco', preco); }
      var linha = h('label.oferta-linha', marcar, h('span.oferta-nome', h('strong', s.nome), h('small', 'Normal: ' + U.brl(s.precoCentavos))), preco);
      var pintar = function () { linha.classList.toggle('marcada', marcar.checked); preco.disabled = !marcar.checked; };
      marcar.addEventListener('change', pintar);
      preco.addEventListener('focus', function () { if (!marcar.checked) { marcar.checked = true; pintar(); } });
      pintar();
      return { s: s, marcar: marcar, preco: preco, pintar: pintar, linha: linha };
    });
    var pct = h('input', { type: 'number', inputmode: 'numeric', min: '1', max: '90', step: '1', placeholder: '%', 'aria-label': 'Desconto em porcentagem' });
    var aplicar = h('button.btn.btn-sec.btn-peq', { type: 'button', onclick: function () {
      var n = parseInt(pct.value, 10);
      if (!(n >= 1 && n <= 90)) { UI.aviso('Informe um desconto entre 1% e 90%.', 'erro'); return; }
      var algum = linhas.some(function (l) { return l.marcar.checked; });
      linhas.forEach(function (l) {
        if (!algum) l.marcar.checked = true;
        if (l.marcar.checked) { l.preco.value = P.valorEmCampo(comDesconto(l.s.precoCentavos, n)); l.preco.dispatchEvent(new root.Event('input', { bubbles: true })); }
        l.pintar();
      });
    } }, 'Aplicar desconto');
    return {
      el: h('div.oferta-tabela',
        linhas.length ? linhas.map(function (l) { return l.linha; }) : P.vazio('Cadastre serviços em Configurações → Serviços e preços.'),
        linhas.length ? h('div.oferta-desconto', h('span.muted.pequeno', 'Atalho: desconto de'), pct, aplicar) : null),
      ler: function () { return linhas.filter(function (l) { return l.marcar.checked; }).map(function (l) { return { servicoId: l.s.id, preco: l.preco.value }; }); },
      vazia: !linhas.length
    };
  }

  /* ---------------- programada (época, semana, feriado) ---------------- */
  function camposProgramada(store, ini, prefixo) {
    var lem = function (k, el) { return prefixo ? P.lembrar(prefixo + k, el) : el; };
    var agora = store.agora();
    var titulo = lem('titulo', h('input', { type: 'text', maxlength: '40', autocomplete: 'off', placeholder: 'Ex.: Especial de Natal', value: ini.titulo || '' }));
    var inicio = lem('ini', h('input', { type: 'datetime-local', value: ini.inicio ? Prom.isoParaLocal(ini.inicio) : localDe(agora).slice(0, 11) + '00:00' }));
    var fimPadrao = new Date(agora.getTime() + 7 * 86400000); fimPadrao.setHours(23, 59, 0, 0);
    var fim = lem('fim', h('input', { type: 'datetime-local', value: ini.fim ? Prom.isoParaLocal(ini.fim) : localDe(fimPadrao) }));
    var tab = tabelaPrecos(store, prefixo ? prefixo + 's.' : null, ini.itens || []);
    return {
      el: h('div', UI.campo('Nome da promoção', titulo, 'Aparece como selo no site e na imagem. Ex.: Especial de Natal, Dia dos Pais, Black Friday.'),
        h('div.linha-campos.datas', UI.campo('Começa', inicio), UI.campo('Termina', fim)),
        UI.grupo('Serviços e preço no período', tab.el, 'Pode ser desconto ou uma tabela de época (até mais cara). Fora do período, vale o preço normal.')),
      ler: function () { return { titulo: titulo.value, inicio: inicio.value, fim: fim.value, itens: tab.ler() }; },
      vazia: tab.vazia
    };
  }

  /* ---------------- nova promoção: um formulário só, agora (relâmpago) ou com data ---------------- */
  var DURACOES = [['30', '30 min'], ['60', '1 hora'], ['120', '2 horas'], ['180', '3 horas'], ['dia', 'Até o fim do dia']];
  var QUANDO = [['agora', 'Agora (relâmpago)'], ['data', 'Com data marcada']];
  function cartaoNova(store) {
    var agora = store.agora();
    var quandoSeg = P.lembrarSeg('ofr.nova.quando', UI.segmentado('Quando vale', QUANDO, 'agora'));
    var titulo = P.lembrar('ofr.nova.titulo', h('input', { type: 'text', maxlength: '40', autocomplete: 'off', placeholder: 'Ex.: Especial de Natal' }));
    var dur = P.lembrarSeg('ofr.nova.dur', UI.segmentado('Duração', DURACOES, '60'));
    var inicio = P.lembrar('ofr.nova.ini', h('input', { type: 'datetime-local', value: localDe(agora).slice(0, 11) + '00:00' }));
    var fimPadrao = new Date(agora.getTime() + 7 * 86400000); fimPadrao.setHours(23, 59, 0, 0);
    var fim = P.lembrar('ofr.nova.fim', h('input', { type: 'datetime-local', value: localDe(fimPadrao) }));
    var tab = tabelaPrecos(store, 'ofr.nova.s.', []);
    var blocoAgora = UI.grupo('Quanto tempo', dur.el, 'Começa na hora, aparece no site com contagem regressiva e termina sozinha.');
    var blocoData = h('div.linha-campos.datas', UI.campo('Começa', inicio), UI.campo('Termina', fim));
    var ajudaData = h('p.campo-ajuda', 'Natal, fim de ano, Dia dos Pais: no dia o site troca os preços e no fim volta ao normal. Pode ser desconto ou tabela de época (até mais cara).');
    var botao = h('button.btn.btn-prim', { type: 'button' });
    var relampago = function () { return quandoSeg.valor() !== 'data'; };
    var pintar = function () {
      var r = relampago();
      blocoAgora.hidden = !r; blocoData.hidden = r; ajudaData.hidden = r;
      titulo.placeholder = r ? 'Ex.: Promoção relâmpago' : 'Ex.: Especial de Natal';
      botao.textContent = r ? 'Começar agora' : 'Programar promoção';
    };
    quandoSeg.el.addEventListener('change', pintar);
    botao.addEventListener('click', function () {
      var nome = titulo.value.trim();
      if (relampago()) {
        var d = dur.valor();
        var min = d === 'dia' ? Math.max(15, Math.min(720, Math.floor((new Date(store.agora()).setHours(23, 59, 0, 0) - store.agora().getTime()) / 60000))) : parseInt(d, 10);
        UI.seOk(store.criarPromocao({ titulo: nome || 'Promoção relâmpago', relampago: true, duracaoMin: min, itens: tab.ler() }), 'Promoção relâmpago no ar!', function () { P.esquecer('ofr.nova.'); P.reabrir(); });
      } else {
        UI.seOk(store.criarPromocao({ titulo: nome, inicio: inicio.value, fim: fim.value, itens: tab.ler() }), 'Promoção programada.', function () { P.esquecer('ofr.nova.'); P.reabrir(); });
      }
    });
    pintar();
    return h('section.cartao.vermelho.nova-promocao',
      h('h2', 'Nova promoção'),
      UI.grupo('Quando vale', quandoSeg.el),
      UI.campo('Nome que o cliente vê', titulo, 'Vira o selo no site e na imagem.'),
      blocoAgora, blocoData, ajudaData,
      UI.grupo('Serviços e preço na promoção', tab.el),
      tab.vazia ? null : botao);
  }

  function editarPromocao(store, p) {
    var f = camposProgramada(store, p, null);
    UI.dialogo('Editar promoção', h('div', f.el, h('p.muted.pequeno', 'Quem já reservou mantém o preço que viu.')), [
      { texto: 'Voltar', classe: 'btn-sec' },
      { texto: 'Salvar alterações', classe: 'btn-prim', aoClicar: function () { return UI.seOk(store.atualizarPromocao(p.id, f.ler()), 'Promoção atualizada.'); } }
    ]);
  }

  /* ---------------- resultado de cada promoção ---------------- */
  var caixas = {};
  function caixaResultado(p) { var c = h('div.resultado-promo', { hidden: true, 'aria-live': 'polite' }); caixas[p.id] = c; return c; }
  function botaoResultado(store, p) {
    return h('button.btn.btn-sec.btn-peq', { type: 'button', 'aria-expanded': 'false', onclick: function (ev) {
      var bt = ev.currentTarget, cx = caixas[p.id];
      if (!cx) return;
      if (!cx.hidden) { cx.hidden = true; bt.setAttribute('aria-expanded', 'false'); return; }
      cx.hidden = false; bt.setAttribute('aria-expanded', 'true');
      UI.montar(cx, h('p.muted.pequeno', 'Calculando…'));
      Promise.resolve(store.resultadoPromocao(p.id)).then(function (r) {
        if (!r || !r.ok) { UI.montar(cx, h('p.muted.pequeno', (r && r.erro) || 'Não foi possível calcular agora.')); return; }
        UI.montar(cx, resumoResultado(r));
      });
    } }, 'Resultado');
  }
  function resumoResultado(r) {
    var x = r.resultado, pend = r.pendentes || {}, linhas = [];
    if (!x.atendimentos) linhas.push(h('p', 'Nenhum atendimento com o preço desta promoção ainda.'));
    else {
      linhas.push(h('div.resultado-numeros',
        h('div', h('strong', String(x.atendimentos)), h('span', x.atendimentos === 1 ? 'atendimento' : 'atendimentos')),
        h('div', h('strong', U.brl(x.recebidoCentavos)), h('span', 'recebido nos serviços da promoção')),
        x.diferencaCentavos ? h('div', h('strong', U.brl(Math.abs(x.diferencaCentavos))), h('span', x.diferencaCentavos > 0 ? 'de desconto dado' : 'a mais que o preço normal')) : null));
      if (x.valorCentavos > x.recebidoCentavos) linhas.push(h('p.muted.pequeno', U.brl(x.valorCentavos - x.recebidoCentavos) + ' ainda sem pagamento registrado.'));
    }
    if (pend.reservas || pend.fila) linhas.push(h('p.muted.pequeno', 'Ainda por atender com o preço da promoção: ' + [pend.reservas ? pend.reservas + (pend.reservas === 1 ? ' reserva' : ' reservas') : '', pend.fila ? pend.fila + ' na fila' : ''].filter(Boolean).join(' e ') + '.'));
    if (r.comparacao) linhas.push(h('p.pequeno', 'Pedidos feitos durante a promoção (reservas e fila): ' + r.comparacao.noPeriodo + '. Nos mesmos dias e horários das 4 semanas anteriores, a média foi ' + String(r.comparacao.mediaAnterior).replace('.', ',') + '.'));
    linhas.push(h('p.campo-ajuda', 'Conta quem reservou ou entrou na fila enquanto a promoção valia. É um retrato do período, não prova sozinho que a promoção trouxe os clientes.'));
    return h('div', linhas);
  }

  /* ---------------- repetir (mesmas datas no próximo ano, mesmos serviços e preços) ---------------- */
  function repetirPromocao(store, p) {
    var est = store.estado(), sug = Prom.sugerirRepeticao(p, store.agora());
    var problemas = Prom.avisosRepeticao(p, est.servicos || []);
    var fora = problemas.map(function (x) { return x.servicoId; });
    sug.itens = sug.itens.filter(function (i) { return fora.indexOf(i.servicoId) < 0; });
    var f = camposProgramada(store, sug, null);
    var dicas = problemas.map(function (x) { return h('li', x.texto); });
    sug.itens.forEach(function (i) {
      var sv = GS.Catalogo.achar(est, i.servicoId);
      if (sv && i.precoCentavos === sv.precoCentavos) dicas.push(h('li', sv.nome + ': o preço normal agora é ' + U.brl(sv.precoCentavos) + ', igual ao da promoção. Confira se quer outro valor.'));
    });
    UI.dialogo('Repetir "' + p.titulo + '"', h('div', dicas.length ? h('ul.dicas-repetir', dicas) : null, f.el, h('p.muted.pequeno', 'Confira as datas e os preços. Nada vai para o site antes de você salvar.')), [
      { texto: 'Voltar', classe: 'btn-sec' },
      { texto: 'Programar de novo', classe: 'btn-prim', aoClicar: function () { return UI.seOk(store.criarPromocao(f.ler()), 'Promoção programada de novo.'); } }
    ]);
  }
  P.repetirPromocao = repetirPromocao;

  function cartaoLista(store) {
    var agora = store.agora();
    var lista = promocoes(store).filter(function (p) { return Prom.situacao(p, agora) !== 'ativa'; }).sort(function (a, b) {
      var ord = { ativa: 0, agendada: 1, encerrada: 2 };
      var sa = Prom.situacao(a, agora), sb = Prom.situacao(b, agora);
      return ord[sa] - ord[sb] || new Date(b.inicio) - new Date(a.inicio);
    });
    var classe = { ativa: 'realizado', agendada: 'confirmado', encerrada: 'sem-receita' };
    return h('section.cartao',
      h('h2', 'Programadas e encerradas'),
      lista.length ? h('ul.lista', lista.map(function (p) {
        var sit = Prom.situacao(p, agora);
        return h('li.item' + (sit === 'encerrada' ? '.apagado' : ''),
          h('div.item-topo', h('span.item-titulo', p.titulo), h('span.acoes', p.relampago ? h('span.selo.pendente', 'Relâmpago') : null, h('span.selo.' + classe[sit], Prom.ROTULOS[sit]))),
          h('div.item-meta', quando(p.inicio) + ' até ' + quando(p.fim) + ' · ' + (p.itens || []).map(function (i) { return nomeServico(store, i.servicoId) + ' ' + U.brl(i.precoCentavos); }).join(' · ')),
          h('div.acoes',
            sit !== 'encerrada' ? h('button.btn.btn-sec.btn-peq.divulgar-btn', { type: 'button', onclick: function () { P.compartilharTabela(store, p); } }, 'Divulgar') : null,
            sit === 'encerrada' ? botaoResultado(store, p) : null,
            sit === 'encerrada' && !p.relampago ? h('button.btn.btn-sec.btn-peq', { type: 'button', onclick: function () { repetirPromocao(store, p); } }, 'Repetir') : null,
            sit !== 'encerrada' && !p.relampago ? h('button.btn.btn-sec.btn-peq', { type: 'button', onclick: function () { editarPromocao(store, p); } }, 'Editar') : null,
            sit !== 'encerrada' ? botaoEncerrarPromo(store, p) : null,
            sit !== 'ativa' ? h('button.btn.btn-sec.btn-peq', { type: 'button', onclick: function () {
              UI.confirmar('Excluir promoção', 'Apaga "' + p.titulo + '" da lista. Reservas e atendimentos já feitos não mudam.', 'Excluir',
                function () { return UI.resultado(store.removerPromocao(p.id), 'Promoção excluída.'); }, true);
            } }, 'Excluir') : null),
          sit === 'encerrada' ? caixaResultado(p) : null);
      })) : P.vazio('Nada programado. As promoções que valem agora aparecem em "Agora no site".'));
  }

  /* ---------------- avisos ---------------- */
  var MODELOS = ['Novidade: agora aceitamos Pix.', 'Horário especial de fim de ano: confira os dias abertos.', 'Agenda da semana quase cheia: garanta seu horário.'];
  var ESTILOS = [['info', 'Informação'], ['destaque', 'Destaque'], ['alerta', 'Importante']];
  var TIPOS_AVISO = [['recado', 'Recado'], ['fechado', 'Fechado o dia'], ['mais_cedo', 'Fecha mais cedo'], ['mais_tarde', 'Abre mais tarde']];
  function dataLocalStr(d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }

  function mostrarConflitos(conflitos) {
    if (!conflitos || !conflitos.length) return;
    UI.dialogo('Clientes já marcados', h('div',
      h('p', conflitos.length === 1 ? 'Um cliente já tinha horário nesse período:' : conflitos.length + ' clientes já tinham horário nesse período:'),
      h('ul.lista-simples', conflitos.map(function (c) { return h('li', c.hora + ' · ' + c.nome + (c.status === 'pendente' ? ' (pedido ainda não confirmado)' : '')); })),
      h('p.muted.pequeno', 'As reservas continuam como estão: o sistema não cancela ninguém sozinho. Avise cada cliente e remarque ou cancele pela Agenda.')), [
      { texto: 'Abrir a Agenda', classe: 'btn-sec', aoClicar: function () { root.location.hash = '#agenda'; return true; } },
      { texto: 'Entendi', classe: 'btn-prim' }
    ]);
  }

  /** Fechamento: o aviso e o bloqueio da agenda saem da mesma ação (o texto é gerado, não digitado). */
  function blocoFechamento(store, tipoSeg) {
    var amanha = new Date(store.agora().getTime() + 86400000);
    var data = P.lembrar('ofr.avs.fch.data', h('input', { type: 'date', value: dataLocalStr(amanha), min: dataLocalStr(store.agora()), 'aria-label': 'Dia' }));
    var hora = P.lembrar('ofr.avs.fch.hora', h('input', { type: 'time', value: '17:00', step: '900', 'aria-label': 'Horário' }));
    var campoHora = UI.campo('Horário', hora);
    var previa = h('p.previa-aviso', { 'aria-live': 'polite' });
    var conflitos = h('div.conflitos-fechamento', { 'aria-live': 'polite' });
    var dados = function () { return { tipo: tipoSeg.valor(), data: data.value, hora: hora.value }; };
    var seq = 0;
    var atualizar = function () {
      var d = dados();
      if (d.tipo === 'recado') return;
      campoHora.hidden = d.tipo === 'fechado';
      campoHora.querySelector('.campo-rotulo').textContent = d.tipo === 'mais_tarde' ? 'Abre às' : 'Fecha às';
      var v = Prom.validarFechamento(d, store.agora());
      previa.textContent = v.ok ? 'No site: "' + v.aviso.texto + '"' : v.erro;
      previa.classList.toggle('erro', !v.ok);
      UI.limpar(conflitos);
      if (!v.ok || !store.conferirFechamento) return;
      var n = ++seq;
      Promise.resolve(store.conferirFechamento(d)).then(function (r) {
        if (n !== seq || !r || !r.ok) return;
        UI.montar(conflitos, r.conflitos.length ? h('p.alerta-conflito', (r.conflitos.length === 1 ? '1 cliente já marcado' : r.conflitos.length + ' clientes já marcados') + ' nesse período: ' + r.conflitos.map(function (c) { return c.hora + ' ' + c.nome; }).join(', ') + '. As reservas continuam; você avisa e remarca.') : h('p.muted.pequeno', 'Nenhum cliente marcado nesse período.'));
      });
    };
    [data, hora].forEach(function (el) { el.addEventListener('change', atualizar); el.addEventListener('input', atualizar); });
    tipoSeg.el.addEventListener('change', atualizar);
    var botao = h('button.btn.btn-prim', { type: 'button', onclick: function () {
      Promise.resolve(store.criarFechamento(dados())).then(function (r) {
        if (!r || !r.ok) { UI.aviso((r && r.erro) || 'Não foi possível fechar.', 'erro'); return; }
        UI.aviso('Agenda fechada e aviso no site.', 'ok');
        var c = r.conflitos || [];
        P.esquecer('ofr.avs.'); P.reabrir();
        mostrarConflitos(c);
      });
    } }, 'Fechar e avisar');
    var el = h('div.bloco-fechamento',
      h('p.muted.pequeno', 'A agenda deixa de aceitar reservas nesse período' + ' e o aviso aparece no site na hora, saindo sozinho depois do dia. Fechando mais cedo ou abrindo mais tarde, a fila fecha junto.'),
      h('div.linha-campos.datas', UI.campo('Dia', data), campoHora), previa, conflitos, botao);
    return { el: el, atualizar: atualizar };
  }

  function cartaoAvisos(store) {
    var agora = store.agora();
    var tipo = P.lembrarSeg('ofr.avs.tipo', UI.segmentado('O que avisar', TIPOS_AVISO, 'recado'));
    var texto = P.lembrar('ofr.avs.texto', h('textarea', { maxlength: '160', rows: '2', placeholder: 'Ex.: Novidade: agora aceitamos Pix.' }));
    var conta = h('span.campo-ajuda', (texto.value || '').length + '/160');
    texto.addEventListener('input', function () { conta.textContent = texto.value.length + '/160'; });
    var estilo = P.lembrarSeg('ofr.avs.estilo', UI.segmentado('Tipo', ESTILOS, 'destaque'));
    var inicio = P.lembrar('ofr.avs.ini', h('input', { type: 'datetime-local', 'aria-label': 'Começa' }));
    var fim = P.lembrar('ofr.avs.fim', h('input', { type: 'datetime-local', 'aria-label': 'Termina' }));
    var lista = avisos(store).filter(function (a) { return !Prom.avisosAtivos([a], agora).length; }).sort(function (a, b) { return new Date(b.inicio) - new Date(a.inicio); });
    var recado = h('div.bloco-recado',
      h('div.oferta-modelos', { role: 'group', 'aria-label': 'Modelos de aviso' }, MODELOS.map(function (m) {
        return h('button.modelo-aviso', { type: 'button', onclick: function () { texto.value = m; texto.dispatchEvent(new root.Event('input', { bubbles: true })); texto.focus(); } }, m);
      })),
      h('label.campo', h('span.campo-rotulo', 'Aviso'), texto, conta),
      UI.grupo('Tipo', estilo.el),
      h('div.linha-campos.datas', UI.campo('Começa (vazio = agora)', inicio), UI.campo('Termina (opcional)', fim)),
      h('button.btn.btn-prim', { type: 'button', onclick: function () {
        UI.seOk(store.criarAviso({ texto: texto.value, estilo: estilo.valor(), inicio: inicio.value || null, fim: fim.value || null }), 'Aviso publicado no site.', function () { P.esquecer('ofr.avs.'); P.reabrir(); });
      } }, 'Publicar aviso'));
    var fch = blocoFechamento(store, tipo);
    var pintar = function () { var r = tipo.valor() === 'recado'; recado.hidden = !r; fch.el.hidden = r; if (!r) fch.atualizar(); };
    tipo.el.addEventListener('change', pintar);
    pintar();
    return h('section.cartao.cartao-avisos',
      h('h2', 'Avisos para os clientes'),
      h('p.muted.pequeno', 'Recado no topo do site. Para feriado ou horário diferente, escolha o fechamento: a agenda fecha junto e o aviso nunca contradiz o sistema.'),
      UI.grupo('O que avisar', tipo.el),
      recado, fch.el,
      lista.length ? h('h3.sub-titulo.mt-l', 'Agendados e encerrados') : null,
      lista.length ? h('ul.lista', lista.map(function (a) {
        var ativo = Prom.avisosAtivos([a], agora).length > 0, futuro = new Date(a.inicio) > agora;
        return h('li.item' + (!ativo && !futuro ? '.apagado' : ''),
          h('div.item-topo', h('span.item-titulo', a.texto), h('span.selo.' + (ativo ? 'realizado' : futuro ? 'confirmado' : 'sem-receita'), ativo ? 'No site' : futuro ? 'Agendado' : 'Encerrado')),
          h('div.item-meta', (Prom.ESTILOS[a.estilo] || a.estilo) + ' · desde ' + quando(a.inicio) + (a.fim ? ' até ' + quando(a.fim) : ' · sem data para sair')),
          h('div.acoes', ativo || futuro ? botaoEncerrarAviso(store, a) : null,
            h('button.btn.btn-sec.btn-peq', { type: 'button', onclick: function () {
              UI.confirmar('Excluir aviso', 'Apaga o aviso da lista.', 'Excluir', function () { return UI.resultado(store.removerAviso(a.id), 'Aviso excluído.'); }, true);
            } }, 'Excluir')));
      })) : null);
  }

  /* ---------------- datas fortes: lembrete para não deixar passar ---------------- */
  var CHAVE_DISPENSA = 'gs.lembretes.dispensados';
  P.lembretesDispensados = function () { try { return JSON.parse(root.localStorage.getItem(CHAVE_DISPENSA) || '[]'); } catch (e) { return []; } };
  P.dispensarLembrete = function (id) { try { var l = P.lembretesDispensados(); l.push(id); root.localStorage.setItem(CHAVE_DISPENSA, JSON.stringify(l.slice(-20))); } catch (e) { /* sem armazenamento: o lembrete volta, sem prejuízo */ } };
  P.lembreteData = function (store) { return Prom.lembrete(promocoes(store), store.agora(), P.lembretesDispensados()); };

  function novaParaData(store, lb) {
    var dia = new Date(Prom.localParaIso(lb.data + 'T12:00'));
    var ini = new Date(Math.max(store.agora().getTime(), dia.getTime() - 7 * 86400000)); ini.setHours(0, 0, 0, 0);
    if (ini < store.agora()) ini = store.agora();
    var f = camposProgramada(store, { titulo: 'Especial de ' + lb.nome, inicio: ini.toISOString(), fim: Prom.localParaIso(lb.data + 'T23:59'), itens: [] }, null);
    UI.dialogo('Promoção para ' + lb.nome, h('div', f.el, h('p.muted.pequeno', 'Sugestão: a semana até a data. Ajuste o que quiser.')), [
      { texto: 'Voltar', classe: 'btn-sec' },
      { texto: 'Programar', classe: 'btn-prim', aoClicar: function () { return UI.seOk(store.criarPromocao(f.ler()), 'Promoção programada para ' + lb.nome + '.'); } }
    ]);
  }

  function cartaoLembrete(store) {
    var lb = P.lembreteData(store);
    if (!lb) return null;
    return h('section.cartao.lembrete-data',
      h('div.item-topo', h('h2', lb.nome + (lb.faltam === 0 ? ' é hoje' : lb.faltam === 1 ? ' é amanhã' : ' em ' + lb.faltam + ' dias')), h('span.selo.pendente', 'Data forte')),
      h('p.muted.pequeno', lb.anterior ? 'No ano passado você fez "' + lb.anterior.titulo + '". Dá para repetir com um toque e só conferir datas e preços.' : 'Ainda não tem promoção para essa data. Programe agora e o site muda sozinho no dia.'),
      h('div.acoes',
        lb.anterior ? h('button.btn.btn-prim.btn-peq', { type: 'button', onclick: function () { repetirPromocao(store, lb.anterior); } }, 'Repetir a do ano passado') : null,
        h('button.btn.btn-' + (lb.anterior ? 'sec' : 'prim') + '.btn-peq', { type: 'button', onclick: function () { novaParaData(store, lb); } }, 'Criar promoção'),
        h('button.btn.btn-sec.btn-peq', { type: 'button', onclick: function () { P.dispensarLembrete(lb.id); P.reabrir(); } }, 'Agora não')));
  }

  P.vistas.ofertas = function (store) {
    var aj = P.ajuda('ofertas', 'promoções e avisos', [
      h('p', 'Tudo o que você divulgava por fora agora sai daqui, e o site muda sozinho.'),
      P.itensAjuda([
        'Relâmpago: começa na hora e termina sozinha. Boa para horário vazio.',
        'Com data: programe Natal, fim de ano ou datas especiais. No dia, o site troca os preços; no fim, volta ao normal.',
        'Imagem para divulgar: gera a tabela com a marca da barbearia para o WhatsApp e o Instagram, com os mesmos preços do site.',
        'Avisos: recado no topo do site, como feriado ou horário especial.',
        'Histórico: quem reservou durante a promoção mantém o preço que viu.']),
      P.exemplo('Especial de Natal, de 01/12 até 01/01, com o corte a R$ 50,00.')]);
    return h('div.pilha',
      h('div.cartao-topo', h('div', h('h1', 'Promoções e avisos'), h('div.sub', 'Mudou aqui, mudou no site')), aj.botao), aj.corpo,
      cartaoLembrete(store),
      cartaoAgora(store),
      h('div.grade-topo', cartaoNova(store), cartaoAvisos(store)),
      cartaoLista(store));
  };
})(window);
