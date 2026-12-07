/* Barbearia do Ramon — painel: tela Fila (atendimento presencial).
 * Ramon vê quem pediu para entrar na fila (pedido de entrada, aguardando confirmação), quem está na fila, quem está em atendimento e as reservas confirmadas,
 * que têm prioridade. Todo estado é decidido pelo servidor; estimativas são faixas, nunca horários garantidos. */
(function (root) {
  'use strict';
  var GS = root.GS, U = GS.Util, UI = GS.UI, h = UI.h, P = GS.Painel;
  var modoApi = GS.MODO === 'api';

  function servicoTexto(e) { return e.servicoNome ? e.servicoNome + ' (' + U.brl(e.precoCentavos) + ')' : 'Sem serviço específico'; }
  function minutosDesde(store, iso) { return Math.max(0, Math.round((store.agora().getTime() - new Date(iso).getTime()) / 60000)); }
  function ha(min) { return min < 1 ? 'agora há pouco' : 'há ' + GS.Fila.fmtMin(min); }

  function adicionarCliente(store) {
    var nome = h('input', { type: 'text', maxlength: '60', autocomplete: 'off', placeholder: 'Nome ou apelido', 'aria-label': 'Cliente' });
    var servico = P.servicosAtivos(store).length ? P.seletorServicos(store, []) : null;
    var chave = GS.tokenSeguro(); // reenviar após falha de rede não duplica
    var d = UI.dialogo('Adicionar cliente à fila',
      h('div', UI.campo('Cliente', nome, 'Nome ou apelido. Quem está aqui e não tem celular entra por aqui.'),
        servico ? UI.grupo('Serviços', servico.el) : null),
      [{ texto: 'Voltar', classe: 'btn-sec' },
        { texto: 'Adicionar à fila', classe: 'btn-prim', aoClicar: function () {
          return UI.seOk(store.filaAdicionar({ nome: nome.value, servicoIds: servico ? servico.ids() : [], chave: chave }), 'Cliente adicionado à fila.');
        } }]);
    nome.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); var b = d.el.querySelector('.btn-prim'); if (b) b.click(); } });
  }

  /** Só na demonstração: simula o que o QR Code faria (pedido que aguarda confirmação). Nada real é criado. */
  function simularCheckin(store) {
    var nome = h('input', { type: 'text', maxlength: '60', autocomplete: 'off', placeholder: 'Ex.: João', 'aria-label': 'Cliente' });
    var servico = P.servicosAtivos(store).length ? P.seletorServicos(store, []) : null;
    UI.dialogo('Simular pedido por QR Code',
      h('div', h('p.muted.pequeno', 'Demonstração: simula alguém que leu o QR Code. O pedido fica aguardando a sua confirmação. Nada real é criado.'),
        UI.campo('Cliente (fictício)', nome), servico ? UI.grupo('Serviços', servico.el) : null),
      [{ texto: 'Voltar', classe: 'btn-sec' },
        { texto: 'Simular pedido', classe: 'btn-azul', aoClicar: function () {
          return UI.seOk(store.filaSolicitar({ nome: nome.value, servicoIds: servico ? servico.ids() : [], chave: GS.tokenSeguro() }), 'Pedido simulado: aguardando confirmação.');
        } }]);
  }

  function mostrarQR(store, f) {
    var q = f.qr, texto = q.url || q.previa;
    var corpo = h('div.qr-dialogo');
    if (!texto) {
      corpo.appendChild(h('p', q.aviso || 'QR Code indisponível.'));
    } else {
      corpo.appendChild(h('p.muted', 'O QR Code é opcional: o cliente também pode pedir entrada direto no site. Em qualquer caminho, o pedido só entra na fila depois que você confirmar a presença.'));
      corpo.appendChild(h('div.qr-area' + (q.pronto ? '' : '.qr-previa'), GS.QR.desenhar(root.document, texto, { rotulo: 'QR Code da entrada na fila' }), q.pronto ? null : h('span.qr-selo', 'SÓ TESTE')));
      corpo.appendChild(h('p.qr-endereco.pequeno', texto));
      if (q.aviso) corpo.appendChild(h('div.fila-alerta', { role: 'alert' }, q.aviso));
    }
    var botoes = [{ texto: 'Fechar', classe: 'btn-sec' }];
    if (texto && q.pronto) botoes.push({ texto: 'Imprimir', classe: 'btn-azul', aoClicar: function () { root.print(); return false; } });
    if (modoApi && texto) {
      botoes.push({ texto: 'Trocar código', classe: 'btn-sec', aoClicar: function () {
        UI.confirmar('Trocar o código do QR', 'Os QR Codes antigos (impressos ou compartilhados) deixam de valer na hora. Pedidos já feitos continuam aguardando a sua confirmação.', 'Trocar código',
          function () { return UI.resultado(store.trocarCodigoQR(), 'Código trocado. Mostre o novo QR Code.'); }, true);
        return false;
      } });
    }
    UI.dialogo('QR Code do balcão', corpo, botoes);
  }

  var descSrv = function (s) { return s.nome + ' — ' + U.brl(s.precoCentavos) + ' · ' + s.duracaoMin + ' min'; };
  function quando(r, fn) { return r && typeof r.then === 'function' ? r.then(fn) : fn(r); }

  /** O serviço do pedido mudou (ou foi desativado) desde que o cliente pediu: o Ramon precisa validar de novo. O pedido mantém o serviço e o preço ORIGINAIS. */
  function dialogoServicoMudou(store, e, original, atual) {
    var originais = Array.isArray(original) ? original : (e.servicos || []);
    UI.dialogo('Os serviços mudaram desde o pedido',
      h('div', h('p', 'O pedido de ' + e.nome + ' foi feito com: ', h('strong', originais.length ? originais.map(function (s) { return descSrv({ nome: s.nome || s.servicoNome, precoCentavos: s.precoCentavos, duracaoMin: s.duracaoMin }); }).join(' + ') : e.servicoNome), '.'),
        h('p.muted', 'Se você confirmar, o pedido mantém os serviços, o preço e a duração originais. Para outra seleção ou preço, recuse e inclua o cliente de novo.')),
      [{ texto: 'Voltar', classe: 'btn-sec' },
        { texto: 'Confirmar com os serviços do pedido', classe: 'btn-azul', aoClicar: function () {
          return UI.seOk(store.filaConfirmar(e.id, { aceitarServico: true }), 'Presença confirmada: entrou na fila.');
        } }]);
  }

  function confirmarPresenca(store, e) {
    if (e.servicoMudou) { dialogoServicoMudou(store, e, null, e.servicosAtuais); return; }
    quando(store.filaConfirmar(e.id), function (r) {
      if (r && r.ok === false && r.codigo === 'servico_mudou') { dialogoServicoMudou(store, e, r.original, r.atual); return false; } // mudou depois de a tela carregar
      return UI.resultado(r, 'Presença confirmada: entrou na fila.');
    });
  }

  function aguardando(store, e) {
    return h('li.item.borda-a',
      h('div.item-topo', h('span', h('span.item-titulo', e.nome)), h('span.selo.pendente', 'Pedido de entrada')),
      h('div.item-meta.fila-servico-pedido', h('strong', 'Serviço pedido: '), e.servicoNome ? descSrv({ nome: e.servicoNome, precoCentavos: e.precoCentavos, duracaoMin: e.duracaoMin }) : 'sem serviço específico (duração padrão de ' + e.duracaoMin + ' min)'),
      h('div.item-meta', 'pediu ' + ha(minutosDesde(store, e.criadoEm)) + (e.origem === 'qr' ? ' · pedido pelo QR Code' : (e.origem === 'site' ? ' · pedido pelo site' : ''))),
      e.servicoMudou ? h('div.fila-alerta-linha', { role: 'alert' }, 'O serviço mudou ou foi desativado desde o pedido: você vai precisar validar de novo ao confirmar.') : null,
      h('p.muted.pequeno', 'O pedido não comprova presença. Confirme só se a pessoa está aí.'),
      h('div.acoes.acoes-agenda',
        h('button.btn.btn-azul.btn-peq.acao-principal', { type: 'button', onclick: function () { confirmarPresenca(store, e); } }, 'Confirmar presença'),
        h('button.btn.btn-cancelar.btn-peq', { type: 'button', onclick: function () {
          UI.confirmar('Recusar pedido', e.nome + ' não está no local? O pedido é encerrado, sem atendimento e sem receita.', 'Recusar pedido',
            function () { return UI.resultado(store.filaDesistir(e.id), 'Pedido encerrado.'); }, true);
        } }, 'Não está aqui')));
  }

  function concluir(store, e) {
    var atuais = (e.servicos || []).map(function (s) { return { id: s.servicoId || s.id, nome: s.servicoNome || s.nome, precoCentavos: s.precoCentavos, duracaoMin: s.duracaoMin }; });
    if (!atuais.length && e.servicoId) atuais = [{ id: e.servicoId, nome: e.servicoNome, precoCentavos: e.precoCentavos, duracaoMin: e.duracaoMin }];
    P.pedirPagamento('Concluir atendimento', e.nome + ' — ' + servicoTexto(e) + '. Informe o pagamento ou deixe pendente.',
      function (v, m, ids) { return store.filaConcluir(e.id, { valor: v, metodo: m, servicoIds: ids }); },
      { servicos: store, servicosAtuais: atuais,
        deixarPendente: function (ids) { return UI.resultado(store.filaConcluir(e.id, ids.length ? { servicoIds: ids } : undefined), 'Atendimento concluído, pendente de pagamento.'); } });
  }

  function desistiu(store, e, texto) {
    UI.confirmar('Registrar desistência', (texto || e.nome + ' desistiu?') + ' O registro fica no histórico, sem atendimento e sem receita.', 'Registrar desistência',
      function () { return UI.resultado(store.filaDesistir(e.id), 'Desistência registrada.'); }, true);
  }

  function emAtendimento(store, e) {
    var atraso = e.atrasoMin || 0;
    return h('li.item.borda-a',
      h('div.item-topo', h('span', h('span.item-titulo', e.nome)), h('span.selo.confirmado', 'Em atendimento')),
      h('div.item-meta', servicoTexto(e) + ' · começou ' + ha(e.decorridoMin || 0) + ' · previsto ' + GS.Fila.fmtMin(e.duracaoMin)),
      atraso > 0 ? h('div.fila-alerta-linha', { role: 'status' }, 'Passou ' + GS.Fila.fmtMin(atraso) + ' do previsto. As estimativas já consideram o atraso.') : null,
      h('div.acoes.acoes-agenda',
        h('button.btn.btn-concluir.btn-peq.acao-principal', { type: 'button', onclick: function () { concluir(store, e); } }, 'Concluir atendimento'),
        h('button.btn.btn-cancelar.btn-peq', { type: 'button', onclick: function () { desistiu(store, e, e.nome + ' desistiu durante o atendimento?'); } }, 'Desistiu')));
  }

  function naFila(store, e, f) {
    var emCurso = f.resumo.emAtendimento > 0;
    // o aviso de "há atendimento em andamento" aparece uma vez só, acima da lista; aqui fica apenas o motivo específico desta pessoa
    var bloqueio = e.invadeReserva ? 'Não cabe antes da reserva confirmada das ' + e.invadeReserva + ' (reservas têm prioridade).' : null;
    var iniciar = h('button.btn.btn-azul.btn-peq.acao-principal', { type: 'button', disabled: emCurso || !!bloqueio, onclick: function () {
      if (emCurso || bloqueio) return; // a ação desabilitada nunca executa
      UI.resultado(store.filaIniciar(e.id), 'Atendimento iniciado.');
    } }, 'Iniciar atendimento');
    return h('li.item.borda-v',
      h('div.item-topo', h('span', h('span.item-hora', '#' + e.posicao), h('span.item-titulo', e.nome)), e.posicao === 1 ? h('span.selo.realizado', 'Próximo') : h('span.selo.pendente', 'Na fila')),
      h('div.item-meta', servicoTexto(e) + ' · ' + GS.Fila.fmtMin(e.duracaoMin) + (e.estimativa ? ' · espera estimada: ' + e.estimativa.texto : '')),
      bloqueio ? h('div.fila-alerta-linha', { role: 'status' }, bloqueio) : null,
      h('div.acoes.acoes-agenda', iniciar,
        h('button.btn.btn-cancelar.btn-peq', { type: 'button', onclick: function () { desistiu(store, e); } }, 'Desistiu')));
  }

  function agendamentoFuturo(a) {
    var confirmado = a.status === 'confirmado';
    return h('li.item.borda-a',
      h('div.item-topo',
        h('span', h('span.item-hora', U.dataBRCurta(a.data) + ' · ' + a.hora), h('span.item-titulo', a.nome)),
        h('span.selo.' + (confirmado ? 'confirmado' : 'pendente'), confirmado ? 'Confirmado' : 'Aguardando confirmação')),
      a.servicoNome ? h('div.item-meta', a.servicoNome + ' · ' + GS.Fila.fmtMin(a.duracaoMin)) : null,
      h('p.muted.pequeno', 'Separado da fila por chegada. A entrada presencial fica disponível somente no dia agendado.'));
  }

  P.vistas.fila = function (store) {
    var f = store.fila();
    var cab = h('div', h('h1', 'Fila'), h('div.sub', 'Atendimento presencial · a espera é uma estimativa, não uma garantia'));
    if (!f) return h('div.pilha', cab, P.vazio('Carregando a fila…'));

    var ajCheckin = P.ajuda('fila-checkin', 'a entrada na fila', [
      h('p', 'Entrada aberta: o cliente pode pedir para entrar na fila pelo site ou pelo QR Code do balcão. Fechada: ninguém consegue pedir.'),
      h('p', 'Adicionar cliente: coloca na fila quem já está ao seu lado, sem precisar de pedido.'),
      h('p', 'QR Code do balcão: mostre ou imprima para o cliente apontar o celular.')]);
    var ajEsperando = P.ajuda('fila-aguardando', 'os pedidos de entrada', [
      h('p', 'São pessoas que pediram para entrar na fila pelo celular. Pedir não garante lugar: a pessoa só entra na fila depois que você confirmar.'),
      P.itensAjuda(['Confirmar presença: a pessoa está aí e entra na fila.', 'Não está aqui: encerra o pedido, sem cobrança.']),
      P.exemplo('Maria pediu pelo site, mas você não a viu na barbearia: toque em Não está aqui.')]);
    var ajAtendendo = P.ajuda('fila-atendimento', 'o atendimento em andamento', [
      h('p', 'É o cliente que está na cadeira agora. Quando terminar, toque em Concluir atendimento e informe o pagamento (ou deixe pendente).'),
      h('p', 'Se a pessoa for embora no meio, toque em Desistiu: o atendimento é encerrado, sem cobrança.')]);
    var ajNaFila = P.ajuda('fila-nafila', 'a fila', [
      h('p', 'Clientes confirmados, na ordem em que chegaram. O primeiro aparece como "Próximo".'),
      P.itensAjuda(['Iniciar atendimento: libera quando não há atendimento em andamento. Se um horário reservado estiver chegando, o botão avisa quando não der tempo.', 'Desistiu: a pessoa saiu da fila. O registro fica no histórico, sem cobrança.'])]);
    var ajReservas = P.ajuda('fila-reservas', 'os agendamentos confirmados', [
      h('p', 'Horários já confirmados na Agenda têm prioridade: o atendimento por chegada não ocupa esses horários.')]);
    var ajFuturos = P.ajuda('fila-agendamentos-futuros', 'os agendamentos futuros', [
      h('p', 'Reservas de outros dias ficam separadas da fila por chegada.'),
      h('p', 'O cliente só pode solicitar entrada na fila quando chegar o dia marcado.')]);
    var sw = P.chave('Entrada na fila aberta (site e QR Code)', f.aberta, function (chk) {
      UI.seOk(store.definirFilaAberta(chk.checked), chk.checked ? 'Entrada na fila aberta.' : 'Entrada na fila fechada.');
    }, true);
    var controles = h('section.cartao.azul', P.topoCartao('Entrada na fila', ajCheckin), h('div.fila-controles',
      h('div.fila-chave', sw.el, h('div', h('div.muted.pequeno', f.aberta ? 'Aberto: pedidos pelo site ou pelo QR Code aguardam a sua confirmação.' : 'Fechado: ninguém consegue pedir entrada, nem pelo site nem pelo QR Code.'))),
      h('div.acoes',
        h('button.btn.btn-prim', { type: 'button', onclick: function () { adicionarCliente(store); } }, 'Adicionar cliente'),
        h('button.btn.btn-sec', { type: 'button', onclick: function () { mostrarQR(store, f); } }, 'QR Code do balcão'),
        modoApi ? null : h('button.btn.btn-sec', { type: 'button', onclick: function () { simularCheckin(store); } }, 'Simular pedido (demo)'))));

    var esperando = f.entradas.filter(function (e) { return e.estado === 'aguardando_confirmacao'; });
    var atendendo = f.entradas.filter(function (e) { return e.estado === 'em_atendimento'; });
    var fila = f.entradas.filter(function (e) { return e.estado === 'na_fila'; });
    var futuros = f.agendamentosFuturos || [];

    var alerta = f.desatualizada
      ? h('div.fila-alerta', { role: 'alert' }, h('strong', 'As estimativas podem estar desatualizadas. '), GS.filaTextos.motivos(f.motivos).join(' '))
      : null;

    var numeros = h('div.numeros.tres',
      P.numero(String(f.resumo.naFila), 'Na fila', true),
      P.numero(String(f.resumo.aguardandoConfirmacao), 'Pedidos de entrada'),
      P.numero(String(f.resumo.emAtendimento || 0), 'Em atendimento'));

    var encerrados = f.encerradosHoje;
    return h('div.pilha', cab, controles, numeros, alerta,
      h('section.cartao.azul', P.topoCartao('Pedidos de entrada', ajEsperando),
        esperando.length ? h('ul.lista', esperando.map(function (e) { return aguardando(store, e); })) : P.vazio('Nenhum pedido de entrada.')),
      h('section.cartao', P.topoCartao('Em atendimento', ajAtendendo),
        atendendo.length ? h('ul.lista', atendendo.map(function (e) { return emAtendimento(store, e); })) : P.vazio('Nenhum atendimento em andamento.')),
      h('section.cartao.vermelho', P.topoCartao('Na fila', ajNaFila),
        fila.length ? [f.resumo.emAtendimento > 0 ? h('div.fila-alerta-linha.aviso-unico', { role: 'status' }, 'Conclua o atendimento em andamento para iniciar outro.') : null,
          h('ul.lista', fila.map(function (e) { return naFila(store, e, f); }))] : P.vazio('A fila está vazia.')),
      h('section.cartao#agendamentos-futuros', P.topoCartao('Agendamentos futuros', ajFuturos),
        futuros.length ? h('ul.lista', futuros.map(agendamentoFuturo)) : P.vazio('Nenhum agendamento futuro ativo.')),
      h('section.cartao', P.topoCartao('Agendamentos confirmados (têm prioridade)', ajReservas),
        f.reservas.length
          ? h('ul.lista', f.reservas.map(function (r) { return h('li.item.borda-a', h('span.item-hora', r.de + '–' + r.ate), h('span.item-meta', ' reservado: atendimento presencial não pode invadir')); }))
          : P.vazio('Nenhuma reserva confirmada nas próximas 12 horas.')),
      h('details.cartao.hist-fila', h('summary', 'Encerrados hoje (' + encerrados.length + ')'),
        encerrados.length ? h('ul.lista', encerrados.map(function (e) {
          return h('li.item.apagado', h('div.item-topo', h('span', h('span.item-titulo', e.nome)), h('span.acoes', h('span.selo.' + (e.estado === 'concluido' ? 'realizado' : 'sem-receita'), GS.Fila.ROTULOS[e.estado]), e.estado === 'desistente' ? h('span.selo.sem-receita', 'Sem receita') : null)),
            h('div.item-meta', servicoTexto(e)));
        })) : P.vazio('Nada encerrado hoje.')),
      h('div.nota', GS.Fila.AVISO_ESTIMATIVA + ' Agendamentos confirmados têm prioridade nos horários reservados. Desistência, recusa e ausência não geram receita; só atendimento concluído e pago.'));
  };
})(window);

