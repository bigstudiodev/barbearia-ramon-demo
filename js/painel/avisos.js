/* Barbearia do Ramon — painel: avisos de novos pedidos (notificação push) neste aparelho. Só no modo conectado.
 * Um único estado alimenta o sininho do topo e o card de Configurações. */
(function (root) {
  'use strict';
  var GS = root.GS, UI = GS.UI, P = GS.Painel;
  var nav = root.navigator;
  var suporte = !!(nav.serviceWorker && root.PushManager && root.Notification);
  var est = { fase: 'verificando', chave: null, sub: null };
  var ouvintes = {};
  var iniciado = false, ocupado = false;

  function mudar(novo) { est = novo; Object.keys(ouvintes).forEach(function (k) { ouvintes[k](); }); }
  function chaveEmBytes(b64) {
    var s = (b64 + '===='.slice(b64.length % 4)).replace(/-/g, '+').replace(/_/g, '/');
    var bin = root.atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function registro() { return nav.serviceWorker.register('sw.js', { scope: '/painel/' }).then(function () { return nav.serviceWorker.ready; }); }

  /** Descobre o estado deste aparelho (uma vez por sessão do painel; depois só quando algo muda). */
  function verificar(store) {
    iniciado = true;
    if (!suporte) return mudar({ fase: 'sem_suporte' });
    if (root.Notification.permission === 'denied') return mudar({ fase: 'bloqueado' });
    registro().then(function (reg) {
      return reg.pushManager.getSubscription().then(function (sub) {
        return store.pushEstado(sub && sub.endpoint).then(function (r) {
          if (!r.ok) return mudar({ fase: 'erro', msg: r.erro });
          if (!r.ativo) return mudar({ fase: 'desligado_servidor' });
          if (sub && r.inscrito) return mudar({ fase: 'ativo', chave: r.chave, sub: sub });
          mudar({ fase: 'desativado', chave: r.chave, sub: null });
        });
      });
    }).catch(function () { mudar({ fase: 'erro', msg: 'Não foi possível preparar os avisos neste navegador.' }); });
  }

  function ativar(store) {
    return root.Notification.requestPermission().then(function (perm) {
      if (perm !== 'granted') { verificar(store); return { ok: false, erro: 'Sem permissão do navegador para mostrar avisos.' }; }
      return registro().then(function (reg) {
        return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveEmBytes(est.chave) });
      }).then(function (sub) { return store.pushAssinar(sub.toJSON()); });
    }).catch(function () { return { ok: false, erro: 'Não foi possível ligar os avisos neste aparelho.' }; });
  }

  function desativar(store) {
    var endpoint = est.sub.endpoint;
    return est.sub.unsubscribe().then(function () { return store.pushCancelar(endpoint); })
      .catch(function () { return { ok: false, erro: 'Não foi possível desligar os avisos neste aparelho.' }; });
  }

  /** Liga ou desliga neste aparelho. Mostra o resultado e atualiza o sininho e o card. */
  function alternar(store) {
    if (ocupado) return;
    var f = est.fase;
    if (f === 'ativo' || f === 'desativado') {
      ocupado = true; mudar(est);
      (f === 'ativo' ? desativar(store) : ativar(store)).then(function (r) {
        ocupado = false;
        UI.seOk(r, f === 'ativo' ? 'Avisos desligados neste aparelho.' : 'Avisos ligados neste aparelho.');
        verificar(store);
      });
    } else if (f === 'erro') { mudar({ fase: 'verificando' }); verificar(store); }
    else UI.seOk({ ok: false, erro: P.avisos.texto() });
  }

  var TEXTOS = {
    verificando: 'Verificando os avisos deste aparelho…',
    sem_suporte: 'Este navegador não recebe avisos. No iPhone, instale o painel na tela inicial e abra por lá.',
    bloqueado: 'Os avisos estão bloqueados neste aparelho. Libere nas configurações do navegador para este site.',
    desligado_servidor: 'Os avisos ainda não foram ligados no servidor. Fale com quem cuida do sistema.',
    desativado: 'Avisos desligados neste aparelho.',
    ativo: 'Avisos ligados neste aparelho.'
  };

  P.avisos = {
    iniciado: function () { return iniciado; },
    iniciar: verificar,
    estado: function () { return { fase: est.fase, ocupado: ocupado }; },
    texto: function () { return est.fase === 'erro' ? (est.msg || 'Não foi possível verificar os avisos.') : TEXTOS[est.fase]; },
    alternar: alternar,
    ouvir: function (chave, f) { ouvintes[chave] = f; } // uma função por chave: redesenhar uma tela não acumula ouvintes
  };
})(window);
