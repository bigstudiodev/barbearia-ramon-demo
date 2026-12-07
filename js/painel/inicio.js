/* Barbearia do Ramon — painel: tela Início. A ação mais frequente (registrar atendimento por chegada) vem primeiro. */
(function (root) {
  'use strict';
  var GS = root.GS, U = GS.Util, UI = GS.UI, h = UI.h, P = GS.Painel;

  /** Cartões "Fila por chegada" (estado real da fila) e "Agenda online" (agendamentos abertos). compacto: só título no celular. */
  P.cartoesDeModo = function (store, compacto) {
    var est = store.estado();
    var algumDia = Object.keys(est.config.semana).some(function (k) { return est.config.semana[k].ativo; });
    var sw = P.chave('Agendamentos abertos', est.config.agendamentoAtivo, function (chk) {
      var r = store.definirAgendamentoAtivo(chk.checked);
      UI.seOk(r, chk.checked ? 'Agendamentos abertos no site.' : 'Agendamentos fechados no site.', function () {
        if (chk.checked && !algumDia) UI.aviso('Defina os dias e horários em Configurações; sem isso o site não mostra horários.', 'erro');
      });
    }, true);
    var fila = store.fila && store.fila(), filaAberta = !!(fila && fila.aberta);
    var cls = compacto ? '.compacto' : '';
    return h('div.modos',
      h('div.cartao.vermelho.modo' + cls,
        h('div.modo-info', GS.icone('pessoas'),
          h('div', h('h3', 'Fila por chegada'), h('div.sub2', 'Atendimento por ordem de chegada'),
            h('p.modo-desc', 'Os clientes chegam e são atendidos na ordem do dia. Abra e feche a fila na tela Fila.'))),
        !fila ? null : filaAberta ? h('span.selo.realizado', 'Fila aberta') : h('span.selo.pendente', 'Fila fechada')),
      h('div.cartao.azul.modo' + cls,
        h('div.modo-info', GS.icone('calendario'),
          h('div', h('h3', 'Agenda online'), h('div.sub2', 'Agendamentos pelo site'),
            h('p.modo-desc', 'Ligue quando quiser: em datas especiais, dias de movimento ou quando preferir organizar a agenda.'))),
        sw.el));
  };

  /** Atalho para Promoções e avisos (uma linha no quadro Agora): oferta, tabela e recado ao cliente sem sair do sistema. */
  function atalhoDivulgar(store) {
    var est = store.estado(), agora = store.agora();
    var n = GS.Promocoes ? GS.Promocoes.ativas(est.promocoes || [], agora).length + GS.Promocoes.avisosAtivos(est.avisos || [], agora).length : 0;
    return h('a.btn.btn-sec.btn-bloco.divulgar', { href: '#ofertas' }, GS.icone('oferta'), h('span', 'Promoções e avisos' + (n ? ' · ' + n + ' no site' : '')));
  }

  P.vistas.inicio = function (store) {
    var est = store.estado();
    var hoje = P.hoje(store);
    var gHoje = GS.Finance.ganhos(est, hoje, hoje);
    var pend = GS.Finance.pendentesDePagamento(est);
    var agHoje = GS.Agenda.doDia(est, hoje).filter(function (a) { return GS.Schedule.STATUS_ATIVOS.indexOf(a.status) >= 0; });
    var aguardando = GS.Agenda.aguardandoConfirmacao(est);

    // --- registro rápido de atendimento por chegada ---
    var nome = P.lembrar('inicio.nome', h('input', { type: 'text', maxlength: '60', autocomplete: 'off', placeholder: 'Ex.: João', enterkeyhint: 'next' }));
    var valor = P.lembrar('inicio.valor', h('input', { type: 'text', inputmode: 'decimal', placeholder: 'Ex.: 40,00', autocomplete: 'off', enterkeyhint: 'done' }));
    var metodo = P.lembrarSeg('inicio.metodo', UI.segmentado('Forma de pagamento', P.METODOS_BOTOES, ''));
    // serviço (só aparece se houver serviços ativos no catálogo): escolher preenche o valor, que o Ramon pode ajustar
    var ativos = P.servicosAtivos(store);
    var iniciais = Array.isArray(P.rascunho['inicio.servicos']) ? P.rascunho['inicio.servicos'] : [];
    var servico = ativos.length ? P.seletorServicos(store, iniciais, function (sel, total) {
      P.rascunho['inicio.servicos'] = sel.map(function (s) { return s.id; });
      if (sel.length) { valor.value = P.valorEmCampo(total.precoCentavos); valor.dispatchEvent(new root.Event('input', { bubbles: true })); }
    }) : null;
    if (!('inicio.chave' in P.rascunho)) P.rascunho['inicio.chave'] = U.uid('chv'); // protege contra duplo toque
    var form = h('form', { novalidate: true, onsubmit: function (ev) {
      ev.preventDefault();
      var temValor = valor.value.trim() !== '';
      var enviado = { nome: nome.value, valor: valor.value, metodo: metodo.valor(), servicos: servico ? servico.ids().join(',') : '' };
      var r = store.registrarChegada({ nome: nome.value, valor: temValor ? valor.value : undefined, metodo: metodo.valor(), chave: P.rascunho['inicio.chave'], servicoIds: servico ? servico.ids() : [] });
      UI.seOk(r, temValor ? 'Atendimento registrado e pago.' : 'Atendimento registrado, pendente de pagamento.', function () {
        // só limpa o formulário quando o registro foi salvo E nada novo foi digitado enquanto o envio estava em andamento
        var R = P.rascunho;
        var igual = (R['inicio.nome'] || '') === enviado.nome && (R['inicio.valor'] || '') === enviado.valor && (R['inicio.metodo'] || '') === enviado.metodo && (R['inicio.servicos'] || []).join(',') === enviado.servicos;
        if (igual) P.esquecer('inicio.'); else delete R['inicio.chave']; // nova chave para o próximo registro
        P.reabrir();
        var novo = root.document.querySelector('#vista form input[type=text]');
        if (igual && novo) novo.focus(); // pronto para o próximo cliente
      });
    } },
      UI.campo('Cliente', nome),
      servico ? UI.grupo('Serviços', servico.el) : null,
      UI.campo('Valor recebido (R$)', valor, 'Deixe vazio se ainda não recebeu.'),
      UI.grupo('Forma de pagamento', metodo.el),
      h('button.btn.btn-prim.btn-bloco.btn-grande', { type: 'submit' }, 'Registrar atendimento'));

    var agendaHoje = agHoje.length
      ? h('ul.lista', agHoje.map(function (a) {
        return h('li.item.borda-a', h('div.item-topo',
          h('span', h('span.item-hora', a.hora), h('span.item-titulo', a.nome), a.servicoNome ? h('span.item-meta', ' · ' + a.servicoNome) : null), P.selo(a.status)));
      }))
      : P.vazio('Nenhum agendamento ativo para hoje.');

    var avisos = [];
    if (!est.config.whatsapp) {
      avisos.push(h('div.nota', 'O botão do WhatsApp ainda não aparece no site. Informe o número em ', h('a', { href: '#config', onclick: function () { P.ui.abertas.dados = true; } }, 'Configurações → Dados da barbearia'), '.'));
    }

    // ---- "Agora": o que precisa da atenção do Ramon hoje, cada linha com um botão para a tela certa (linhas curtas e compactas) ----
    var fila = store.fila ? store.fila() : null;
    var entradas = fila && fila.entradas ? fila.entradas : [];
    var esperando = entradas.filter(function (e) { return e.estado === 'aguardando_confirmacao'; });
    var atendendo = entradas.filter(function (e) { return e.estado === 'em_atendimento'; })[0] || null;
    var horaAgora = U.horaAgora(store.agora());
    var proximo = agHoje.filter(function (a) { return a.status === 'confirmado' && a.hora >= horaAgora; }).sort(function (a, b) { return a.hora < b.hora ? -1 : 1; })[0] || null;
    var plural = function (n, um, varios) { return n + ' ' + (n === 1 ? um : varios); };
    var linhas = [];
    var linha = function (classeSelo, rotuloSelo, texto, rotuloBotao, href) {
      linhas.push(h('li.agora-linha', h('span.agora-texto', h('span.selo.' + classeSelo, rotuloSelo), ' ', texto),
        h('a.btn.btn-azul.btn-peq', { href: href }, rotuloBotao)));
    };
    if (esperando.length) linha('pendente', 'Pedido de entrada', plural(esperando.length, 'pessoa quer', 'pessoas querem') + ' entrar na fila.', 'Abrir fila', '#fila');
    if (atendendo) linha('confirmado', 'Em atendimento', atendendo.nome + ' está na cadeira.', 'Abrir fila', '#fila');
    if (aguardando.length) linha('pendente', 'Aguardando confirmação', plural(aguardando.length, 'pedido de horário', 'pedidos de horário') + '.', 'Abrir agenda', '#agenda');
    if (proximo) linha('confirmado', 'Confirmado', 'Próximo horário: ' + proximo.hora + ' — ' + proximo.nome + '.', 'Abrir agenda', '#agenda');
    var ofertasAgora = GS.Promocoes ? GS.Promocoes.ativas(est.promocoes || [], store.agora()) : [];
    if (ofertasAgora.length) linha('realizado', ofertasAgora[0].relampago ? 'Relâmpago' : 'Promoção', ofertasAgora[0].titulo + ' no site por mais ' + GS.Promocoes.falta(ofertasAgora[0].fim, store.agora()) + '.', 'Ver promoções', '#ofertas');
    var lb = P.lembreteData ? P.lembreteData(store) : null; // data forte chegando sem promoção programada
    if (lb) linha('pendente', 'Data forte', lb.nome + (lb.faltam === 0 ? ' é hoje' : lb.faltam === 1 ? ' é amanhã' : ' em ' + lb.faltam + ' dias') + ': ' + (lb.anterior ? 'repita a do ano passado.' : 'programe a promoção.'), 'Programar', '#ofertas');
    if (pend.length) linha('pendente', 'Pagamento pendente', plural(pend.length, 'atendimento sem pagamento', 'atendimentos sem pagamento') + '.', 'Ver pendentes', '#ganhos');

    var ajAgora = P.ajuda('inicio-agora', 'o quadro Agora', [
      h('p', 'Este quadro mostra o que precisa da sua atenção hoje. Cada linha tem um botão que leva direto à tela certa.'),
      h('p', 'Quando não há nada pendente, aparece "Tudo em dia".'),
      P.exemplo('"2 pessoas querem entrar na fila": toque em Abrir fila e confirme só quem realmente chegou.')]);
    var cartaoAgora = h('section.cartao.vermelho.agora', P.topoCartao('Agora', ajAgora),
      linhas.length ? h('ul.agora-lista', linhas) : P.vazio('Tudo em dia. Nada precisa da sua atenção agora.'),
      atalhoDivulgar(store),
      h('div.agora-ganhos', h('span.agora-ganhos-rotulo', 'Ganhos de hoje'), h('strong', U.brl(gHoje.totalCentavos)),
        h('span.muted.pequeno', gHoje.quantidade + (gHoje.quantidade === 1 ? ' atendimento pago' : ' atendimentos pagos'))));

    var ajRegistro = P.ajuda('inicio-registro', 'registrar atendimento', [
      h('p', 'Use para anotar o atendimento de quem chegou sem agendar: informe o nome, escolha o serviço e a forma de pagamento e toque em Registrar atendimento.'),
      h('p', 'Ao escolher o serviço, o valor é preenchido sozinho. Você pode mudar (por exemplo, se deu desconto).'),
      h('p', 'Se ainda não recebeu, deixe o valor vazio. O atendimento fica como pagamento pendente e só entra nos ganhos quando você registrar o pagamento.'),
      P.exemplo('o cliente chegou, cortou e pagou R$ 40,00 no Pix: escreva o nome, escolha o corte, confira o valor e toque em Pix.')]);
    var ajAgendaHoje = P.ajuda('inicio-agenda', 'a agenda de hoje', [
      h('p', 'Mostra os horários marcados para hoje. "Aguardando confirmação" ainda não está reservado; "Confirmado" já está.'),
      h('p', 'Para confirmar, cancelar ou registrar falta, toque em Abrir agenda.')]);
    var ajPendentes = P.ajuda('inicio-pendentes', 'os pagamentos pendentes', [
      h('p', 'São atendimentos já feitos em que você ainda não registrou o pagamento. Toque em Registrar pagamento quando receber.'),
      h('p', 'Enquanto estiver pendente, o valor ainda não conta nos ganhos.')]);

    // o registro vem primeiro (no celular fica inteiro na primeira tela); o Agora vem logo abaixo, na mesma coluna
    return h('div.pilha',
      h('div', h('h1', 'Início'), h('div.sub', U.nomeDia[U.diaSemana(hoje)] + ', ' + U.dataBR(hoje))),
      h('div.grade.grade-topo',
        h('section.cartao.vermelho.registro', P.topoCartao('Atendimento por chegada', ajRegistro), form),
        h('div.pilha',
          cartaoAgora,
          h('section.cartao.azul.agenda-hoje', P.topoCartao('Agenda de hoje', ajAgendaHoje), agendaHoje,
            h('p.mt-m.agenda-hoje-acao', h('a.btn.btn-sec.btn-peq', { href: '#agenda' }, 'Ver agenda completa'))))),
      P.cartoesDeModo(store, true),
      avisos,
      h('section.cartao', P.topoCartao('Pendentes de pagamento', ajPendentes), P.listaPendentes(store, 3)));
  };
})(window);

