/* Barbearia do Ramon — área principal exclusiva da BIG STUDIO. */
(function (root) {
  'use strict';
  var GS = root.GS, UI = GS.UI, h = UI.h, P = GS.Painel, U = GS.Util;

  var SO_DATA = /^(\d{4})-(\d{2})-(\d{2})$/;
  /** 'AAAA-MM-DD' é uma data CIVIL (ex.: o vencimento): é formatada como está, SEM fuso (new Date('2026-11-15') é meia-noite UTC e viraria 14/11 em São Paulo).
   *  Qualquer outro valor é um INSTANTE (timestamp, ex.: pagoEm, suspender_em) e continua sendo mostrado no fuso de São Paulo. */
  function data(v) {
    if (!v) return '—';
    var m = SO_DATA.exec(String(v));
    if (m) return m[3] + '/' + m[2] + '/' + m[1];
    var d = new Date(v);
    return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  }
  P.formatarData = data;
  function situacao(c) {
    return c.situacao === 'paga' ? ['realizado', 'Paga'] : c.situacao === 'cancelada' ? ['sem-receita', 'Cancelada'] : c.situacao === 'liberada_manual' ? ['pendente', 'Liberada manualmente'] : ['pendente', 'Pendente'];
  }

  P.entrar = P.entrar || {};
  P.entrar.proprietario = function (store) { if (store.carregarProprietario) store.carregarProprietario(); };
  P.vistas.proprietario = function (store) {
    var r = store.resumoProprietario && store.resumoProprietario();
    if (!r) return h('div.pilha', h('div', h('h1', 'Área do proprietário'), h('div.sub', 'BIG STUDIO')), h('div.tela-estado', { role: 'status' }, h('div.spinner'), h('p', 'Carregando cobranças…')));
    var ctrl = r.controle || {};
    var cobrancas = r.cobrancas || [];
    // cobrança futura (o mês dela ainda não começou) não é pendência: o aviso só vale a partir do dia 1º do mês da cobrança
    var emAviso = !!ctrl.possui_pendencia && !!ctrl.aviso_a_partir && new Date(ctrl.atualizado_em) >= new Date(ctrl.aviso_a_partir);
    var futura = !!ctrl.possui_pendencia && !emAviso && !ctrl.suspenso;
    return h('div.pilha',
      h('div', h('h1', 'Área do proprietário'), h('div.sub', 'BIG STUDIO · administração técnica e financeira')),
      h('section.cartao.' + (ctrl.suspenso ? 'vermelho' : emAviso ? 'amarelo' : 'verde'),
        h('h2', ctrl.suspenso ? 'Site suspenso' : emAviso ? 'Regularização pendente' : 'Tudo regularizado'),
        h('p', ctrl.suspenso ? 'O site público está temporariamente indisponível. O painel e os dados permanecem preservados.' : emAviso ? 'O site continua ativo durante o prazo. A suspensão está prevista para ' + data(ctrl.suspender_em) + '.' : futura ? 'Nenhuma cobrança em atraso. A próxima, se não for paga, suspende o site em ' + data(ctrl.suspender_em) + '.' : 'Nenhuma cobrança pendente impede a publicação.'),
        (emAviso || ctrl.suspenso) ? h('div.acoes', h('button.btn.btn-azul.btn-peq', { type: 'button', onclick: function () {
          UI.resultado(store.notificarRamon().then(function (r) {
            if (!r.ok) return r;
            if (!r.pushAtivo) return { ok: false, erro: 'Os avisos push ainda não estão ligados no servidor. O Ramon vê o aviso ao abrir o painel.' };
            if (!r.enviados) return { ok: false, erro: 'Nenhum aparelho do Ramon está com os avisos ligados. Ele vê o aviso ao abrir o painel.' };
            return r;
          }), 'Aviso de pagamento enviado ao Ramon.');
        } }, 'Notificar Ramon sobre o pagamento')) : null,
        (emAviso || ctrl.suspenso) ? h('p.muted.pequeno', 'O Ramon vê o aviso de pagamento no painel dele. Os clientes só veem que o app ficará fora do ar, sem o motivo.') : null),
      h('section.cartao', h('h2', 'Cobranças'),
        h('p.muted.pequeno', 'Esta área é exclusiva da BIG STUDIO. Ramon vê apenas o aviso de pagamento pendente, sem valores nem controles de publicação.'),
        h('ul.lista', cobrancas.map(function (c) {
          var s = situacao(c);
          return h('li.item',
            h('div.item-topo', h('span.item-titulo', c.descricao), h('span.selo.' + s[0], s[1])),
            h('div.item-meta', U.brl(c.valorCentavos) + ' · vencimento ' + data(c.venceEm)),
            h('div.acoes',
              c.situacao !== 'paga' ? h('button.btn.btn-ok.btn-peq', { type: 'button', onclick: function () { UI.resultado(store.definirSituacaoCobranca(c.id, 'paga'), 'Pagamento confirmado.'); } }, 'Confirmar pagamento') : null,
              c.situacao === 'pendente' ? h('button.btn.btn-sec.btn-peq', { type: 'button', onclick: function () { UI.resultado(store.definirSituacaoCobranca(c.id, 'liberada_manual'), 'Acesso liberado manualmente.'); } }, 'Liberar sem pagamento') : null,
              c.situacao !== 'pendente' ? h('button.btn.btn-sec.btn-peq', { type: 'button', onclick: function () { UI.resultado(store.definirSituacaoCobranca(c.id, 'pendente'), 'Cobrança marcada como pendente.'); } }, 'Marcar pendente') : null));
        }))),
      h('section.cartao', h('h2', 'Operação da Barbearia do Ramon'), h('p', 'Fila, agenda, ganhos e configurações continuam disponíveis no menu. Esta área é a página principal da conta BIG STUDIO, sem retirar o acesso operacional.')));
  };
})(window);
