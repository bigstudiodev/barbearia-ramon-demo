/* Barbearia do Ramon — painel: tela Configurações.
 * Tudo o que é digitado e ainda não foi salvo fica em rascunho (P.lembrar) e não se perde se a tela for redesenhada. */
(function (root) {
  'use strict';
  var GS = root.GS, U = GS.Util, UI = GS.UI, h = UI.h, P = GS.Painel;

  function cartaoWhatsapp(store) {
    var est = store.estado();
    var campo = P.lembrar('cfg.whats', h('input', { type: 'tel', inputmode: 'tel', value: est.config.whatsapp, placeholder: 'Ex.: 5500912345678', autocomplete: 'off' }));
    var instagram = P.lembrar('cfg.instagram', h('input', { type: 'url', value: est.config.instagram || '', placeholder: 'https://instagram.com/seuperfil', autocomplete: 'off' }));
    return h('div.bloco.bloco-whats', h('h3', 'WhatsApp'),
      h('p.muted.pequeno', 'Número com o 55 do Brasil e o DDD, só números (ex.: 5511912345678). Aparece no site como botão. Nada é enviado automaticamente.'),
      est.config.whatsapp ? null : h('p.pequeno.alerta-texto', 'Ainda não informado: o botão do WhatsApp não aparece no site.'),
      UI.campo('Número do Ramon', campo),
      h('button.btn.btn-prim', { type: 'button', onclick: function () {
        var vazio = !campo.value.trim();
        UI.seOk(store.definirWhatsapp(campo.value), vazio ? 'WhatsApp removido.' : 'WhatsApp salvo.', function () { P.esquecer('cfg.whats'); });
      } }, 'Salvar WhatsApp'),
      h('h3.sub-titulo', 'Instagram'),
      h('p.muted.pequeno', 'Link completo do perfil. O botão só aparece no site quando o endereço é válido.'),
      UI.campo('Perfil no Instagram', instagram),
      h('button.btn.btn-prim', { type: 'button', onclick: function () {
        var vazio = !instagram.value.trim();
        UI.seOk(store.definirInstagram(instagram.value), vazio ? 'Instagram removido.' : 'Instagram salvo.', function () { P.esquecer('cfg.instagram'); });
      } }, 'Salvar Instagram'));
  }

  /* ---- Avisos de novos pedidos neste aparelho (notificação push; só no modo conectado) ---- */
  function cartaoAvisos(store) {
    var A = P.avisos;
    var texto = h('p.muted.pequeno');
    var botao = h('button.btn.btn-prim', { type: 'button' });
    function pintar() {
      var e = A.estado();
      texto.textContent = A.texto();
      var ligado = e.fase === 'ativo';
      botao.hidden = !(ligado || e.fase === 'desativado' || e.fase === 'erro');
      botao.textContent = e.fase === 'erro' ? 'Tentar novamente' : (ligado ? 'Desativar avisos' : 'Ativar avisos neste aparelho');
      botao.disabled = e.ocupado;
    }
    botao.onclick = function () { A.alternar(store); };
    A.ouvir('cartao', pintar);
    if (!A.iniciado()) A.iniciar(store);
    pintar();
    return h('div.bloco.bloco-avisos', h('h3', 'Avisos de novos pedidos'),
      h('p.muted.pequeno', 'Quando um cliente pedir fila ou agendamento pelo site, chega um aviso neste aparelho. O aviso não mostra o nome do cliente. Também dá para ligar e desligar pelo sininho no topo. No iPhone, instale o painel na tela inicial (Compartilhar → Adicionar à Tela de Início) antes de ativar.'),
      texto, botao);
  }

  /* ---- Serviços e preços ---- */

  /** Campos do formulário de serviço. prefixo: guarda rascunho (formulário de cadastro); sem prefixo (janela de edição) não guarda. */
  function camposServico(ini, prefixo) {
    var lem = function (k, el) { return prefixo ? P.lembrar(prefixo + k, el) : el; };
    var nome = lem('nome', h('input', { type: 'text', maxlength: '60', autocomplete: 'off', placeholder: 'Nome do serviço', value: ini.nome || '' }));
    var preco = lem('preco', h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: 'Ex.: 40,00', value: ini.precoCentavos ? P.valorEmCampo(ini.precoCentavos) : '' }));
    var dur = lem('dur', h('input', { type: 'number', inputmode: 'numeric', min: '10', max: '480', step: '5', value: String(ini.duracaoMin || 30) }));
    var desc = lem('desc', h('input', { type: 'text', maxlength: '140', autocomplete: 'off', placeholder: 'Opcional', value: ini.descricao || '' }));
    var comb = P.chave('Serviço combinado', !!ini.combinado, function () {}, true);
    if (prefixo) P.lembrar(prefixo + 'comb', comb.input);
    return {
      el: h('div', UI.campo('Nome do serviço', nome),
        h('div.linha-campos', UI.campo('Preço (R$)', preco), UI.campo('Duração (minutos)', dur)),
        h('div.linha-chave', comb.el, h('span', 'Serviço combinado (vários serviços em um só item)')),
        UI.campo('Descrição', desc, 'Opcional. Ex.: o que está incluído no combinado.')),
      ler: function () { return { nome: nome.value, preco: preco.value, duracaoMin: dur.value, descricao: desc.value, combinado: comb.input.checked }; }
    };
  }

  function editarServico(store, s) {
    var f = camposServico(s, null);
    UI.dialogo('Editar serviço', h('div', f.el,
      h('p.muted.pequeno', 'Mudar o preço vale para novas reservas e atendimentos. O que já foi registrado mantém o preço da época.')),
    [{ texto: 'Voltar', classe: 'btn-sec' },
      { texto: 'Salvar alterações', classe: 'btn-prim', aoClicar: function () { return UI.seOk(store.atualizarServico(s.id, f.ler()), 'Serviço atualizado.'); } }]);
  }

  function cartaoServicos(store) {
    var est = store.estado();
    var f = camposServico({}, 'cfg.srv.');
    var lista = GS.Catalogo.lista(est).slice().sort(function (a, b) {
      if (a.ativo !== b.ativo) return a.ativo ? -1 : 1;
      return a.nome.toLowerCase() < b.nome.toLowerCase() ? -1 : 1;
    });
    return h('div.bloco',
      h('p.muted.pequeno', 'Cadastre o que você oferece, com preço e duração. Os serviços ativos aparecem no site com o preço e podem ser escolhidos no agendamento. Nada vem cadastrado: só vale o que você informar.'),
      f.el,
      h('button.btn.btn-prim', { type: 'button', onclick: function () {
        UI.seOk(store.criarServico(f.ler()), 'Serviço cadastrado.', function () { P.esquecer('cfg.srv'); P.reabrir(); });
      } }, 'Adicionar serviço'),
      h('p.muted.pequeno', 'Preço especial por um período (Natal, oferta relâmpago) não precisa mexer aqui: use ', h('a', { href: '#ofertas' }, 'Promoções e avisos'), '. O preço normal volta sozinho no fim.'),
      h('h3.sub-titulo', 'Serviços cadastrados'),
      lista.length ? h('ul.lista', lista.map(function (s) {
        return h('li.item' + (s.ativo ? '' : '.apagado'),
          h('div.item-topo', h('span', h('span.item-titulo', s.nome)),
            h('span.acoes', s.combinado ? h('span.selo.confirmado', 'Combinado') : null, s.ativo ? h('span.selo.realizado', 'Ativo') : h('span.selo.sem-receita', 'Desativado'))),
          h('div.item-meta', U.brl(s.precoCentavos) + ' · ' + s.duracaoMin + ' min' + (s.descricao ? ' · ' + s.descricao : '')),
          h('div.acoes',
            h('button.btn.btn-sec.btn-peq', { type: 'button', onclick: function () { editarServico(store, s); } }, 'Editar'),
            s.ativo
              ? h('button.btn.btn-sec.btn-peq', { type: 'button', onclick: function () {
                UI.confirmar('Desativar serviço', s.nome + ' deixa de aparecer no site e não poderá ser escolhido em novas reservas. Reservas e atendimentos já registrados continuam como estão.', 'Desativar',
                  function () { return UI.resultado(store.definirServicoAtivo(s.id, false), 'Serviço desativado.'); }, false);
              } }, 'Desativar')
              : h('button.btn.btn-ok.btn-peq', { type: 'button', onclick: function () { UI.resultado(store.definirServicoAtivo(s.id, true), 'Serviço ativado.'); } }, 'Ativar')));
      })) : P.vazio('Nenhum serviço cadastrado. Enquanto não houver, o site não mostra preços e o agendamento segue sem escolha de serviço.'));
  }

  function cartaoSemana(store) {
    var est = store.estado();
    var duracao = P.lembrar('cfg.dur', h('select', UI.opcoes([['15', '15 min'], ['20', '20 min'], ['30', '30 min'], ['40', '40 min'], ['45', '45 min'], ['60', '60 min'], ['90', '90 min']], String(est.config.duracaoMin))));
    var linhas = [];
    var ctrl = [];
    // segunda a domingo
    [1, 2, 3, 4, 5, 6, 0].forEach(function (d) {
      var c = est.config.semana[d];
      var ini = P.lembrar('cfg.dia' + d + '.ini', h('input', { type: 'time', value: c.inicio, 'aria-label': U.nomeDia[d] + ' início' }));
      var fim = P.lembrar('cfg.dia' + d + '.fim', h('input', { type: 'time', value: c.fim, 'aria-label': U.nomeDia[d] + ' fim' }));
      var horas = h('div.horas', UI.campo('Início', ini), UI.campo('Fim', fim));
      var sw = P.chave('Atender ' + U.nomeDia[d], c.ativo, function (chk) { horas.hidden = !chk.checked; }, true);
      P.lembrar('cfg.dia' + d + '.ativo', sw.input);
      horas.hidden = !sw.input.checked;
      ctrl[d] = { ativo: sw.input, ini: ini, fim: fim };
      linhas.push(h('div.dia-linha',
        h('div.dia-topo', sw.el, h('span.dia-nome', U.nomeDia[d])),
        horas));
    });
    return h('div.bloco',
      h('p.muted.pequeno', 'Aqui ficam os horários que o cliente pode reservar: dias, horário de cada dia e duração. Sem isso, nenhum horário aparece. Esta lista vale só para reservas. Quando o salão abre e fecha fica na lista de cima, em Salão.'),
      UI.campo('Duração de cada horário', duracao), linhas,
      h('button.btn.btn-azul.mt-l', { type: 'button', onclick: function () {
        var semana = {};
        for (var d = 0; d < 7; d++) semana[d] = { ativo: ctrl[d].ativo.checked, inicio: ctrl[d].ini.value, fim: ctrl[d].fim.value };
        UI.seOk(store.definirSemana(semana, duracao.value), 'Dias e horários salvos.', function () { P.esquecer('cfg.dia'); P.esquecer('cfg.dur'); });
      } }, 'Salvar dias e horários'));
  }

  /* ---- Horários e funcionamento: estado de agora, controle manual e programação semanal (só no modo conectado) ---- */
  var DIAS_FUNC = [1, 2, 3, 4, 5, 6, 0];
  var ORIGEM_TXT = { automatico: 'Seguindo a programação semanal', manual: 'Controle manual temporário', bloqueio: 'Bloqueio de dia inteiro hoje' };
  function horaDe(local) { return local ? local.slice(11) : ''; }

  function textoOrigem(f) {
    var a = f.atual, m = f.manual;
    if (a.origem === 'manual') {
      var ate = horaDe(m.ate);
      return 'Controle manual' + (ate && ate !== '00:00' ? ' até ' + ate : ' até o fim do dia') + '. Depois volta ao automático.';
    }
    if (a.origem === 'bloqueio') return ORIGEM_TXT.bloqueio + ': a fila e os agendamentos ficam fechados. Veja em Bloqueios.';
    return f.ativo ? ORIGEM_TXT.automatico + '.' : 'Programação semanal desligada: valem só os interruptores da fila e da agenda online.';
  }

  function cartaoEstadoFuncionamento(f) {
    var a = f.atual;
    var item = function (rotulo, aberto) { return h('li.situacao-item', h('span', rotulo), h('span.selo.' + (aberto ? 'realizado' : 'sem-receita'), aberto ? 'Aberto' : 'Fechado')); };
    return h('div.bloco',
      h('h3', 'Agora'),
      h('ul.situacao-lista', item('Salão', a.salao.aberto), item('Fila', a.fila.aberta), item('Agendamentos', a.agenda.aberta)),
      h('p.pequeno' + (a.origem === 'automatico' ? '.muted' : '.alerta-texto'), { role: 'status' }, textoOrigem(f)));
  }

  function cartaoControleManual(store, f) {
    var ate = P.lembrar('cfg.func.ate', h('input', { type: 'time', 'aria-label': 'Fica aberto até' }));
    var fila = P.chave('Fila', true, function () {}, true), agenda = P.chave('Agendamentos', true, function () {}, true);
    P.lembrar('cfg.func.fila', fila.input); P.lembrar('cfg.func.agenda', agenda.input);
    var envia = function (corpo, ok) { UI.seOk(store.definirFuncionamentoManual(corpo), ok, function () { P.esquecer('cfg.func.ate'); }); };
    var manualAtivo = f.manual.modo !== 'automatico' && f.atual.origem === 'manual';
    var lado = function (rotulo, aberto, campo) {
      return h('div.linha-chave', h('span', rotulo + ': ' + (aberto ? 'aberta' : 'fechada')), h('button.btn.btn-sec.btn-peq', { type: 'button', onclick: function () {
        var corpo = { modo: 'modalidades', fila: f.manual.modo === 'modalidades' ? f.manual.fila : null, agenda: f.manual.modo === 'modalidades' ? f.manual.agenda : null };
        corpo[campo] = !aberto;
        envia(corpo, aberto ? rotulo + ' fechada até o fim do dia.' : rotulo + ' reaberta até o fim do dia.');
      } }, aberto ? 'Fechar' : 'Reabrir'));
    };
    return h('div.bloco',
      h('h3', 'Controle manual'),
      h('p.muted.pequeno', 'Para situações do dia. Vale só para hoje e não muda a programação semanal.'),
      h('div.acoes',
        h('button.btn.btn-sec', { type: 'button', onclick: function () {
          UI.confirmar('Fechar salão agora', 'A fila e os agendamentos deixam de aceitar novos pedidos até o fim do dia. Quem já está na fila e as reservas existentes continuam.', 'Fechar agora',
            function () { return UI.resultado(store.definirFuncionamentoManual({ modo: 'fechado' }), 'Salão fechado até o fim do dia.'); }, false);
        } }, 'Fechar salão agora'),
        manualAtivo ? h('button.btn.btn-azul', { type: 'button', onclick: function () { envia({ modo: 'automatico' }, 'Voltou ao automático.'); } }, 'Voltar ao automático') : null),
      h('h3.sub-titulo', 'Funcionar além do horário'),
      h('p.muted.pequeno', 'Reabre hoje até a hora escolhida. Marque o que fica aberto.'),
      UI.campo('Fica aberto até', ate),
      h('div.linha-chave', fila.el, h('span', 'Fila')),
      h('div.linha-chave', agenda.el, h('span', 'Agendamentos')),
      h('button.btn.btn-prim', { type: 'button', onclick: function () {
        envia({ modo: 'aberto', ate: ate.value, fila: fila.input.checked, agenda: agenda.input.checked }, 'Aberto até as ' + ate.value + '.');
      } }, 'Abrir até essa hora'),
      h('h3.sub-titulo', 'Só uma modalidade'),
      lado('Fila', f.atual.fila.aberta, 'fila'),
      lado('Agendamentos', f.atual.agenda.aberta, 'agenda'));
  }

  function cartaoProgramacaoSemanal(store, f) {
    var geral = P.chave('Usar a programação semanal', f.ativo, function () {}, true);
    P.lembrar('cfg.func.geral', geral.input);
    var ctrl = {};
    var linhas = DIAS_FUNC.map(function (d) {
      var c = f.semana[d];
      var campo = function (chave, rotulo, valor) { return UI.campo(rotulo, P.lembrar('cfg.func.d' + d + '.' + chave, h('input', { type: 'time', value: valor || '', 'aria-label': U.nomeDia[d] + ' ' + rotulo }))); };
      var abre = campo('abre', 'Salão abre', c.abre), fecha = campo('fecha', 'Salão fecha', c.fecha), fila = campo('fila', 'Fila até', c.filaAte), ag = campo('ag', 'Agendamentos até', c.agendaAte);
      var horas = h('div.horas-func', h('div.linha-campos', abre, fecha), h('div.linha-campos', fila, ag), h('p.muted.pequeno', 'Deixe "Fila até" e "Agendamentos até" vazios para valer até o fechamento.'));
      var sw = P.chave('Funciona ' + U.nomeDia[d], c.ativo, function (chk) { horas.hidden = !chk.checked; }, true);
      P.lembrar('cfg.func.d' + d + '.ativo', sw.input);
      horas.hidden = !sw.input.checked;
      ctrl[d] = { ativo: sw.input, abre: abre.querySelector('input'), fecha: fecha.querySelector('input'), fila: fila.querySelector('input'), ag: ag.querySelector('input') };
      return h('div.dia-linha', h('div.dia-topo', sw.el, h('span.dia-nome', U.nomeDia[d])), horas);
    });
    return h('div.bloco',
      h('h3', 'Programação semanal'),
      h('p.muted.pequeno', 'Cada dia tem os seus horários. Fora deles, o site mostra "ESTAMOS FECHADOS" na fila e nos agendamentos, e ninguém consegue pedir. Quem já está na fila e as reservas existentes não são afetados.'),
      h('div.linha-chave', geral.el, h('span', 'Usar a programação semanal')),
      linhas,
      h('button.btn.btn-azul.mt-l', { type: 'button', onclick: function () {
        var semana = {};
        for (var d = 0; d < 7; d++) semana[d] = { ativo: ctrl[d].ativo.checked, abre: ctrl[d].abre.value, fecha: ctrl[d].fecha.value, filaAte: ctrl[d].fila.value, agendaAte: ctrl[d].ag.value };
        UI.seOk(store.definirFuncionamentoSemana(geral.input.checked, semana), 'Programação semanal salva.', function () { P.esquecer('cfg.func.d'); P.esquecer('cfg.func.geral'); });
      } }, 'Salvar programação'));
  }

  /* ---- Conta e acesso: quem está logado, situação da conexão e Sair. É o único lugar do painel que mostra o e-mail. ---- */
  function cartaoConta(store) {
    var sit = store.situacao();
    return h('div.bloco',
      h('p.conta-linha', sit.online ? h('span.ponto.on', { 'aria-hidden': 'true' }) : h('span.ponto.off', { 'aria-hidden': 'true' }), h('strong', sit.online ? 'Conectado ao servidor' : 'Sem conexão com o servidor')),
      h('p.conta-texto', 'Entrou como ', h('strong.conta-email', sit.email)),
      h('p.muted.pequeno', 'Sair encerra o acesso neste aparelho e invalida a sessão no servidor. Para voltar, é preciso informar e-mail e senha.'),
      h('button.btn.btn-sec', { type: 'button', onclick: function () { P.sair(); } }, 'Sair'));
  }

  function conteudoFuncionamento(store) {
    var f = store.estado().funcionamento;
    if (GS.MODO !== 'api' || !f) return [h('div.bloco', h('p.muted.pequeno', 'Os horários de funcionamento ficam disponíveis quando o painel está conectado ao servidor.'))];
    return [
      h('p.muted.pequeno', 'Aqui você define quando o salão abre e fecha e até que horas a fila e os agendamentos aceitam novos pedidos. Esta lista vale para o salão inteiro. Os horários que o cliente pode reservar ficam na lista de baixo, em Agenda.'),
      ajudaSecao('funcionamento-horarios', 'os horários de funcionamento', [
        h('p', 'O servidor confere o dia da semana e a hora no fuso de São Paulo. Fora do horário, ninguém novo entra na fila nem pede agendamento pelo site, mas os cartões continuam visíveis com o aviso "ESTAMOS FECHADOS".'),
        h('p', 'Prioridade: bloqueio de dia inteiro, depois o controle manual de hoje, depois a programação semanal e, por fim, o limite próprio da fila e dos agendamentos.'),
        P.exemplo('abre às 9h, agendamentos até 18h30, fila até 19h, fecha às 19h.')]),
      cartaoEstadoFuncionamento(f), cartaoControleManual(store, f), cartaoProgramacaoSemanal(store, f)];
  }

  function cartaoBloqueios(store) {
    var est = store.estado();
    var data = P.lembrar('cfg.blq.data', h('input', { type: 'date', min: P.hoje(store) }));
    var ini = P.lembrar('cfg.blq.ini', h('input', { type: 'time' }));
    var fim = P.lembrar('cfg.blq.fim', h('input', { type: 'time' }));
    var motivo = P.lembrar('cfg.blq.motivo', h('input', { type: 'text', maxlength: '80', placeholder: 'Opcional' }));
    var periodo = h('div.linha-campos', UI.campo('Das', ini), UI.campo('Às', fim));
    var inteiro = P.chave('Bloquear o dia inteiro', false, function (chk) { periodo.hidden = chk.checked; }, true);
    P.lembrar('cfg.blq.inteiro', inteiro.input);
    periodo.hidden = inteiro.input.checked;
    var lista = est.bloqueios.slice().sort(function (a, b) { return (a.data + a.inicio) < (b.data + b.inicio) ? -1 : 1; });
    return h('div.bloco',
      h('p.muted.pequeno', 'Horários bloqueados não aparecem para agendamento. Agendamentos já existentes não são cancelados automaticamente.'),
      UI.campo('Dia', data),
      h('div.linha-chave', inteiro.el, h('span', 'Bloquear o dia inteiro')),
      periodo, UI.campo('Motivo', motivo),
      h('button.btn.btn-prim', { type: 'button', onclick: function () {
        var r = store.adicionarBloqueio({ data: data.value, diaInteiro: inteiro.input.checked, inicio: ini.value, fim: fim.value, motivo: motivo.value });
        UI.seOk(r, 'Período bloqueado.', function (res) {
          P.esquecer('cfg.blq');
          var n = Array.isArray(res.conflitos) ? res.conflitos.length : (res.conflitos || 0); // a API devolve a quantidade
          if (n) UI.aviso(n + ' agendamento(s) já existente(s) caem nesse período. Cancele-os na Agenda, se precisar.', 'erro');
        });
      } }, 'Bloquear período'),
      h('h3.sub-titulo', 'Períodos bloqueados'),
      lista.length ? h('ul.lista', lista.map(function (b) {
        return h('li.item', h('div.item-topo',
          h('span', h('span.item-titulo', U.dataBRCurta(b.data)), ' · ' + (b.diaInteiro ? 'dia inteiro' : b.inicio + '–' + b.fim) + (b.motivo ? ' · ' + b.motivo : '')),
          h('button.btn.btn-sec.btn-peq', { type: 'button', onclick: function () { UI.resultado(store.removerBloqueio(b.id), 'Bloqueio removido.'); } }, 'Remover')));
      })) : P.vazio('Nenhum período bloqueado.'));
  }

  function cartaoDemo(store) {
    var est = store.estado();
    var temDados = est.agendamentos.length || est.atendimentos.length || est.bloqueios.length;
    var sujo = P.sujo(['inicio.', 'cfg.']).length > 0;
    var aviso = sujo ? ' Alterações não salvas serão descartadas.' : '';
    return h('div.bloco.bloco-demo', h('h3', 'Demonstração'),
      h('p.muted.pequeno', 'Esta versão é uma demonstração. Os dados ficam só neste navegador e são todos fictícios. Os exemplos não representam serviços, preços ou horários reais.'),
      h('div.acoes',
        h('button.btn.btn-azul', { type: 'button', onclick: function () {
          var carregar = function () { P.esquecer(''); return UI.resultado(store.carregarDemonstracao(), 'Dados fictícios carregados.'); };
          if (temDados) UI.confirmar('Carregar exemplos', 'Isso substitui os dados atuais da demonstração por dados fictícios de exemplo.' + aviso, 'Carregar exemplos', carregar, true);
          else carregar();
        } }, 'Carregar dados fictícios'),
        h('button.btn.btn-perigo', { type: 'button', onclick: function () {
          UI.confirmar('Apagar dados da demonstração', 'Apaga tudo o que está guardado neste navegador para a demonstração (agenda, atendimentos, ganhos, configurações). Não afeta nenhum outro arquivo.' + aviso, 'Apagar tudo',
            function () { P.esquecer(''); return UI.resultado(store.limparTudo(), 'Dados da demonstração apagados.'); }, true);
        } }, 'Apagar dados da demonstração')),
      h('p.muted.pequeno.mt-m', 'Armazenamento: ' + (store.armazenamento() === 'localStorage' ? 'localStorage deste navegador.' : 'somente memória (o navegador bloqueou o armazenamento; os dados somem ao recarregar).')));
  }

  function resumos(est) {
    var dias = Object.keys(est.config.semana).filter(function (k) { return est.config.semana[k].ativo; }).length;
    var srv = GS.Catalogo.lista(est);
    var nAtivos = srv.filter(function (s) { return s.ativo; }).length;
    var nOff = srv.length - nAtivos;
    var contatos = est.config.whatsapp && est.config.instagram ? 'WhatsApp e Instagram informados'
      : est.config.whatsapp ? 'Só WhatsApp informado'
        : est.config.instagram ? 'Só Instagram informado' : 'WhatsApp e Instagram não informados';
    return {
      srv: srv.length ? nAtivos + (nAtivos === 1 ? ' ativo' : ' ativos') + (nOff ? ' · ' + nOff + (nOff === 1 ? ' desativado' : ' desativados') : '') : 'Nenhum serviço cadastrado',
      horfunc: !est.funcionamento ? 'Disponível com o servidor' : (est.funcionamento.atual.salao.aberto ? 'Salão aberto' : 'Salão fechado') + ' · ' + (est.funcionamento.atual.origem === 'manual' ? 'controle manual' : est.funcionamento.atual.origem === 'bloqueio' ? 'dia bloqueado' : est.funcionamento.ativo ? 'programação semanal' : 'programação desligada'),
      func: est.config.agendamentoAtivo ? 'Agendamentos abertos' : 'Agendamentos fechados · chegada sempre ativa',
      hor: dias ? dias + (dias === 1 ? ' dia' : ' dias') + ' · ' + est.config.duracaoMin + ' min por horário' : 'Nenhum dia definido',
      blq: est.bloqueios.length ? est.bloqueios.length + (est.bloqueios.length === 1 ? ' período bloqueado' : ' períodos bloqueados') : 'Nenhum período bloqueado',
      dados: contatos
    };
  }

  /** Ajuda de uma seção: fica no começo do corpo (nunca no título), para o clique do título só abrir ou fechar a seção. */
  /** Resumo da seção unificada: salão (se conectado) · agenda online · dias da agenda. */
  function resumoFuncionamento(r, est) {
    var partes = [];
    if (est.funcionamento) partes.push(est.funcionamento.atual.salao.aberto ? 'Salão aberto' : 'Salão fechado');
    partes.push(est.config.agendamentoAtivo ? 'Agenda online ligada' : 'Agenda online desligada');
    partes.push(r.hor);
    return partes.join(' · ');
  }

  function ajudaSecao(id, titulo, filhos) { return P.ajudaSolta(P.ajuda('cfg-' + id, titulo, filhos)); }

  /** Situação atual do que o cliente vê no site, em palavras simples. */
  function cartaoSituacao(store, est) {
    var fila = store.fila ? store.fila() : null;
    var filaAberta = fila ? !!fila.aberta : !!est.config.filaAberta;
    var nServ = GS.Catalogo.lista(est).filter(function (s) { return s.ativo; }).length;
    var item = function (rotulo, classe, texto) { return h('li.situacao-item', h('span', rotulo), h('span.selo.' + classe, texto)); };
    var aj = P.ajuda('cfg-site', 'o que aparece no site', [
      h('p', 'Esta lista mostra o que o cliente consegue ver ou fazer no site agora.'),
      P.itensAjuda(['Serviços: só os ativos aparecem, com preço e duração.', 'Agendamentos: se estiverem abertos, o site mostra o botão de agendar e os horários livres. Fechados, o cliente só vê a fila.', 'Entrada na fila: aberta, o cliente pode pedir para entrar na fila. Fechada, ele só consulta.', 'WhatsApp: com o número informado, o site mostra o botão para falar com você.']),
      h('p', 'Para mudar qualquer item, abra a seção correspondente logo abaixo.')]);
    return h('section.cartao.azul.situacao-site', P.topoCartao('O que aparece no site', aj),
      h('ul.situacao-lista',
        item('Serviços', nServ ? 'realizado' : 'sem-receita', nServ ? nServ + (nServ === 1 ? ' no site' : ' no site') : 'Nenhum no site'),
        item('Agendamentos', est.config.agendamentoAtivo ? 'realizado' : 'sem-receita', est.config.agendamentoAtivo ? 'Abertos' : 'Fechados'),
        item('Entrada na fila', filaAberta ? 'realizado' : 'sem-receita', filaAberta ? 'Aberta' : 'Fechada'),
        item('WhatsApp', est.config.whatsapp ? 'realizado' : 'pendente', est.config.whatsapp ? 'Informado' : 'Não informado'),
        item('Instagram', est.config.instagram ? 'realizado' : 'pendente', est.config.instagram ? 'Informado' : 'Não informado')));
  }

  P.vistas.config = function (store) {
    var est = store.estado();
    var r = resumos(est);
    r.conta = GS.MODO === 'api' && store.situacao ? (store.situacao().online ? 'Conectado' : 'Sem conexão') : '';
    return h('div.pilha',
      h('div', h('h1', 'Configurações'), h('div.sub', 'Serviços, horários e dados da barbearia')),
      h('div.secoes',
        // só no modo conectado: a demonstração (sem servidor) não tem horário de funcionamento
        // Uma seção só para "quando a barbearia atende": salão (abre/fecha), agenda online (liga/desliga) e os horários da agenda.
        P.secao('funcionamento', 'Horários e funcionamento', resumoFuncionamento(r, est), [
          (function () {
            var aj = P.ajuda('cfg-funcionamento', 'horários e funcionamento', [
              h('p', 'Salão: o horário em que o salão abre e fecha (só no sistema conectado). Fechado, o site não aceita entrada na fila nem novos agendamentos.'),
              h('p', 'Agenda online: o interruptor mostra ou esconde o botão de agendar no site. A fila por chegada continua funcionando como sempre.'),
              h('p', 'Horários da agenda: os dias em que você atende com hora marcada e os horários que o cliente pode reservar. O cliente só reserva se o salão estiver aberto e a agenda online ligada.'),
              P.exemplo('salão de segunda a sábado, das 9h às 19h; agenda de segunda a sexta, das 9h às 18h, com horários de 30 minutos.')]);
            return h('div.ajuda-solta', h('div.linha-ajuda', h('p.muted.pequeno', 'Tudo sobre quando você atende, num lugar só.'), aj.botao), aj.corpo);
          })(),
          // o mais usado primeiro: ligar/desligar a agenda online; depois o horário do salão e os horários da agenda
          h('div.sub-secao', h('h3', 'Fila e agenda online'), P.cartoesDeModo(store, true)),
          GS.MODO === 'api' && est.funcionamento ? h('div.sub-secao', h('h3', 'Salão: quando abre e fecha'), conteudoFuncionamento(store)) : null,
          h('div.sub-secao#sub-horarios', h('h3', 'Agenda: horários que o cliente pode reservar'), cartaoSemana(store))
        ], ['cfg.func', 'cfg.dia', 'cfg.dur']),
        P.secao('servicos', 'Serviços e preços', r.srv, [
          ajudaSecao('servicos', 'serviços e preços', [
            h('p', 'Cadastre o que você oferece, com preço e duração. Os serviços ativos aparecem no site com o preço e podem ser escolhidos na fila e no agendamento.'),
            h('p', 'Mudar o preço vale para novas reservas e atendimentos. O que já foi registrado mantém o preço da época.'),
            h('p', 'Desativar esconde o serviço do site sem apagar o histórico.'),
            P.exemplo('Corte, R$ 40,00, 30 minutos.')]),
          cartaoServicos(store)], ['cfg.srv']),
        P.secao('bloqueios', 'Bloqueios', r.blq, [
          ajudaSecao('bloqueios', 'os bloqueios', [
            h('p', 'Use para folga, almoço ou compromisso. O horário bloqueado deixa de aparecer para agendamento.'),
            h('p', 'Agendamentos que já existiam nesse período não são cancelados sozinhos: cancele-os na Agenda, se precisar.'),
            P.exemplo('quinta, das 12h às 14h, motivo: almoço.')]),
          cartaoBloqueios(store)], ['cfg.blq']),
        P.secao('dados', 'Dados da barbearia', r.dados, [
          ajudaSecao('dados', 'os dados da barbearia', [
            h('p', 'WhatsApp: informe o número com o 55 do Brasil e o DDD, só números (exemplo: 5511912345678). Ele aparece no site como um botão para o cliente falar com você. Nada é enviado automaticamente.'),
            h('p', 'Sem WhatsApp ou Instagram válido, o respectivo botão não aparece no site.')])
        ].concat(GS.MODO === 'api' ? [cartaoWhatsapp(store), cartaoAvisos(store)] : [cartaoWhatsapp(store), cartaoDemo(store)]), ['cfg.whats', 'cfg.instagram']),
        P.foto ? P.secao('foto', 'Foto do painel', 'Só neste aparelho', [
          ajudaSecao('foto', 'a foto do painel', [
            h('p', 'Troque aqui a imagem que aparece no topo do painel. A foto escolhida é recortada em quadrado e reduzida.'),
            h('p', 'Ela fica guardada só neste aparelho: em outro celular ou computador o painel mostra a logo original. Não muda nada no site que os clientes veem. Para desfazer, use "Voltar à original".')]),
          P.foto.cartao()], []) : null,
        GS.MODO === 'api' ? P.secao('conta', 'Conta e acesso', r.conta, [cartaoConta(store)], []) : null),
      cartaoSituacao(store, est), // fica depois das seções: as ações frequentes continuam à vista no celular
      h('div.nota', GS.MODO === 'api'
        ? 'Conectado ao servidor: os dados ficam guardados no banco de dados do sistema e o acesso a este painel exige login.'
        : 'Sem login: este painel de demonstração não tem autenticação nem proteção. Em uma versão real, o acesso será restrito ao Ramon, com os dados em um banco de dados protegido.'));
  };
})(window);
