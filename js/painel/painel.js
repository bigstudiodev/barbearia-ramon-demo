/* Barbearia do Ramon — painel: navegação (Início, Agenda, Ganhos, Configurações) e renderização.
 * Modo "demo": dados fictícios guardados no navegador (store local).
 * Modo "api": dados no servidor; exige login e mostra carregamento, erro de rede e sessão expirada. */
(function (root) {
  'use strict';
  var GS = root.GS, UI = GS.UI, h = UI.h, P = GS.Painel;
  var doc = root.document;
  var modoApi = GS.MODO === 'api';

  var ROTAS = [
    ['proprietario', 'Área do proprietário', 'config', 'proprietario'],
    ['inicio', 'Início', 'inicio'],
    ['agenda', 'Agenda', 'calendario'],
    ['fila', 'Fila', 'pessoas'],
    ['ganhos', 'Ganhos', 'ganhos'],
    ['config', 'Configurações', 'config']
  ];
  var TITULOS = { proprietario: 'Área do proprietário', inicio: 'Início', agenda: 'Agenda', fila: 'Fila', ganhos: 'Ganhos', ofertas: 'Promoções e avisos', config: 'Configurações' };

  var store = modoApi ? GS.criarStoreApi() : GS.criarStore();
  var vista = doc.getElementById('vista');
  var menu = doc.getElementById('menu');

  // elementos exclusivos da demonstração somem no modo conectado, e vice-versa
  Array.prototype.forEach.call(doc.querySelectorAll('[data-so-demo]'), function (e) { e.hidden = modoApi; });

  function rotaAtual() {
    var r = (root.location.hash || '').replace('#', '');
    var papel = modoApi && store.situacao ? store.situacao().papel : '';
    if (!r) return papel === 'proprietario' ? 'proprietario' : 'inicio';
    if (r === 'proprietario' && papel !== 'proprietario') return 'inicio';
    return P.vistas[r] ? r : (papel === 'proprietario' ? 'proprietario' : 'inicio');
  }

  function desenharMenu(atual) {
    var papel = modoApi && store.situacao ? store.situacao().papel : '';
    function item(r) { return h('a', { href: '#' + r[0], 'aria-current': r[0] === atual ? 'page' : null }, GS.icone(r[2]), h('span', r[1])); }
    // barra inferior: só as áreas operacionais; a Área do proprietário tem acesso próprio (topo no celular, primeiro item da lateral no computador)
    UI.montar(menu, ROTAS.filter(function (r) { return !r[3]; }).map(item));
    var prop = doc.getElementById('acesso-prop');
    if (prop) {
      var rp = ROTAS.filter(function (r) { return r[3] && r[3] === papel; });
      UI.montar(prop, rp.map(item));
      prop.hidden = !rp.length;
    }
  }

  /* ---------------- telas do modo conectado: carregando, erro, login ---------------- */
  function telaCarregando(texto) {
    return h('div.tela-estado', { role: 'status' }, h('div.spinner', { 'aria-hidden': 'true' }), h('p', texto || 'Carregando…'));
  }

  function telaErroCarga(sit) {
    return h('div.tela-estado', { role: 'alert' },
      h('h2', sit.erroCarga && sit.erroCarga.rede ? 'Sem conexão' : 'Não foi possível carregar'),
      h('p', (sit.erroCarga && sit.erroCarga.erro) || 'Tente novamente.'),
      h('button.btn.btn-azul', { type: 'button', onclick: function () { store.recarregar(); } }, 'Tentar novamente'));
  }

  function telaLogin() {
    var email = h('input', { type: 'email', name: 'email', autocomplete: 'username', required: true, inputmode: 'email', autocapitalize: 'none', spellcheck: 'false', maxlength: '254' });
    var senha = h('input', { type: 'password', name: 'senha', autocomplete: 'current-password', required: true, maxlength: '200' });
    var erro = h('p.erro-form', { role: 'alert', hidden: true });
    var botao = h('button.btn.btn-prim.btn-bloco.btn-grande', { type: 'submit' }, 'Entrar');
    var enviando = false;
    var area = h('div.login-area');
    var apresentacao = h('section.login-apresentacao',
      h('span.logo-slot.login-logo', h('img', { src: '../assets/logo/barbearia-ramon-logo.png', alt: '' })),
      h('p.login-eyebrow', 'Barbearia do Ramon · BARBEARIA'),
      h('h2', 'Controle o dia com clareza.'),
      h('p', 'Fila, agenda e recebimentos reunidos em um painel simples para a rotina da barbearia.'),
      h('ul.login-beneficios',
        h('li', 'Acesso exclusivo e protegido'),
        h('li', 'Dados sincronizados com segurança'),
        h('li', 'Feito para usar no celular')));
    var form = h('form.cartao-login', { novalidate: true, onsubmit: function (ev) {
      ev.preventDefault();
      if (enviando) return;
      if (!email.value.trim() || !senha.value) { erro.hidden = false; erro.textContent = 'Informe o e-mail e a senha.'; return; }
      enviando = true; botao.disabled = true; botao.textContent = 'Entrando…'; erro.hidden = true;
      store.entrar(email.value, senha.value).then(function (r) {
        enviando = false;
        if (r.ok) { if (r.admin && r.admin.papel === 'proprietario') root.location.hash = '#proprietario'; return; }
        botao.disabled = false; botao.textContent = 'Entrar';
        erro.hidden = false;
        erro.textContent = r.codigo === 'conta_bloqueada' || r.codigo === 'muitas_requisicoes'
          ? r.erro : (r.rede ? r.erro : (r.erro || 'Não foi possível entrar.'));
        senha.value = '';
        senha.focus();
      });
    } },
      h('p.login-selo', 'Acesso restrito'),
      h('h1', 'Entrar no painel'),
      h('p.login-subtitulo', 'Entre com seu acesso para cuidar da operação da Barbearia do Ramon.'),
      UI.campo('E-mail', email),
      UI.campo('Senha ou chave pessoal', senha),
      erro, botao,
      h('p.pequeno.mt-m', h('a', { href: '../index.html' }, 'Voltar ao site')));
    area.appendChild(apresentacao);
    area.appendChild(form);
    store.estadoInscricao().then(function (r) {
      if (!r.ok || !r.disponivel || !area.isConnected) return;
      var abrir = h('button.btn.btn-sec.btn-bloco.mt-m', { type: 'button', onclick: function () {
        abrir.remove();
        var convite=h('input',{type:'password',name:'convite',required:true,autocomplete:'off',maxlength:'200'});
        var novoEmail=h('input',{type:'email',name:'email',required:true,autocomplete:'username',maxlength:'254'});
        var novaSenha=h('input',{type:'password',name:'senha',required:true,autocomplete:'new-password',minlength:'12',maxlength:'200'});
        var msg=h('p.erro-form',{role:'alert',hidden:true});
        var cadastrar=h('button.btn.btn-prim.btn-bloco',{type:'submit'},'Criar acesso do Ramon');
        var cadastro=h('form.cartao-login.mt-m',{novalidate:true,onsubmit:function(ev){ev.preventDefault();cadastrar.disabled=true;msg.hidden=true;
          store.inscreverRamon({convite:convite.value,email:novoEmail.value,senha:novaSenha.value}).then(function(res){
            cadastrar.disabled=false;if(res.ok){UI.montar(cadastro,h('h2','Cadastro concluído'),h('p','Seu acesso foi criado. Entre acima com seu e-mail e senha.'));return;}
            msg.hidden=false;msg.textContent=res.erro||'Não foi possível concluir o cadastro.';novaSenha.value='';
          });
        }},h('h2','Ativar acesso do Ramon'),h('p.muted','Use o convite temporário enviado pelo proprietário. Não existe cadastro público.'),
        UI.campo('Convite de uso único',convite),UI.campo('Seu e-mail',novoEmail),UI.campo('Crie sua senha',novaSenha),msg,cadastrar);
        area.appendChild(cadastro); convite.focus();
      }},'Inscrever-se');
      area.appendChild(abrir);
    });
    root.setTimeout(function () { email.focus(); }, 0);
    return area;
  }

  /** Encerra a sessão deste aparelho (revoga no servidor). Usada pelo botão Sair de Configurações → Conta e acesso. */
  function sair() {
    var sujo = P.sujo(['inicio.', 'cfg.']);
    var fazer = function () { P.esquecer(''); store.sair().then(function () { root.location.hash = '#inicio'; }); };
    if (sujo.length) {
      UI.dialogo('Alterações não salvas', h('p', 'Há alterações não salvas. Se sair agora, elas serão descartadas.'),
        [{ texto: 'Continuar no painel', classe: 'btn-azul' }, { texto: 'Descartar e sair', classe: 'btn-sec btn-texto-perigo', aoClicar: fazer }]);
    } else fazer();
  }
  P.sair = sair;

  /** Carga das cobranças na ENTRADA direta na Área do proprietário (acesso direto, F5, login inicial): a navegação pelo menu já pede em P.entrar,
   *  mas nesses casos não há navegação. Pede enquanto o resumo não existir; o STORE mantém uma única requisição em andamento, então carga inicial e
   *  navegação não duplicam. Se a carga falhar, a tela se recupera no próximo redesenho (a atualização automática), sem laço: o redesenho que a
   *  própria falha provoca encontra a requisição ainda em andamento e não pede outra. */
  function garantirProprietario(rota, sit, foco) {
    if (rota !== 'proprietario' || !sit || !sit.logado || sit.papel !== 'proprietario' || !store.carregarProprietario) return;
    if (foco) return; // entrou pela navegação: P.entrar já pede
    if (store.resumoProprietario && store.resumoProprietario()) return;
    store.carregarProprietario();
  }

  /** Redesenha a tela atual, preservando a posição de rolagem. */
  function desenhar(foco) {
    var rota = rotaAtual();
    var y = root.scrollY;
    var controles = function () { return Array.prototype.slice.call(vista.querySelectorAll('input,select,textarea,button,summary')); };
    var idxFoco = foco ? -1 : controles().indexOf(doc.activeElement); // mantém o foco do teclado no mesmo controle
    var sit = modoApi ? store.situacao() : null;
    if (modoApi) garantirProprietario(rota, sit, foco);
    if (foco && P.entrar && P.entrar[rota]) P.entrar[rota](store); // entrar numa tela pelo menu (não num redesenho): ela recomeça do começo, ex.: Agenda em hoje
    doc.body.classList.toggle('sem-sessao', !!sit && !sit.logado);
    if (modoApi && sit.logado && !P.avisos.iniciado()) P.avisos.iniciar(store);
    if (modoApi) { vista.setAttribute('aria-busy', sit.ocupados > 0 || sit.carregando ? 'true' : 'false'); }
    desenharMenu(rota);

    var conteudo;
    if (modoApi && !sit.verificado) conteudo = telaCarregando('Verificando acesso…');
    else if (modoApi && !sit.logado) {
      // não refaz o formulário de login se ele já está na tela (preserva o que foi digitado)
      if (vista.querySelector('.login-area')) return;
      conteudo = telaLogin();
    }
    else if (modoApi && !sit.carregado) conteudo = sit.erroCarga ? telaErroCarga(sit) : telaCarregando('Carregando dados…');
    else {
      conteudo = P.vistas[rota](store);
      // pagamento pendente / app inativo: o Ramon vê em todas as telas (a conta BIG STUDIO tem a própria área)
      var pub = modoApi && sit.papel !== 'proprietario' ? sit.publicacao : null;
      if (pub && pub.pendente) {
        conteudo = h('div', h('div.aviso-rede.aviso-pagamento' + (pub.suspenso ? '.bloqueado' : ''), { id: 'aviso-pagamento', role: 'alert' },
          h('span', h('strong', pub.suspenso ? 'APP INATIVO POR PAGAMENTO PENDENTE. ' : 'PAGAMENTO PENDENTE. '),
            pub.suspenso ? 'O site está fora do ar para os clientes: ninguém consegue agendar nem entrar na fila. Fale com a BIG STUDIO para regularizar e reativar.'
              : 'O app ficará inativo' + (pub.suspenderEm ? ' a partir de ' + P.formatarData(pub.suspenderEm) : '') + ' se o pagamento não for regularizado. Fale com a BIG STUDIO.')), conteudo);
      }
      if (modoApi && !sit.online) {
        conteudo = h('div', h('div.aviso-rede', { role: 'status' }, h('span', 'Sem conexão com o servidor. O que aparece aqui pode estar desatualizado e as ações não serão enviadas.'),
          h('button.btn.btn-sec.btn-peq', { type: 'button', onclick: function () { store.recarregar(); } }, 'Tentar novamente')), conteudo);
      }
    }
    UI.montar(vista, conteudo);
    if (idxFoco >= 0 && controles()[idxFoco]) controles()[idxFoco].focus({ preventScroll: true });
    doc.title = TITULOS[rota] + (sit && sit.papel === 'proprietario' ? ' — BIG STUDIO — Barbearia do Ramon' : ' — Painel do barbeiro — Barbearia do Ramon');
    if (foco) {
      vista.focus({ preventScroll: true });
      root.scrollTo(0, 0);
      doc.getElementById('anuncio').textContent = TITULOS[rota]; // leitores de tela anunciam a tela nova
    } else { root.scrollTo(0, y); }
  }

  P.reabrir = function () { desenhar(false); };

  // Aviso antes de descartar: sair de uma tela com alterações não salvas pergunta primeiro.
  var PREFIXOS = { inicio: ['inicio.'], config: ['cfg.'], ofertas: ['ofr.'] };
  var ROTULOS_SUJO = { 'inicio.': 'registro de atendimento', 'cfg.dia': 'horários', 'cfg.dur': 'horários', 'cfg.blq': 'bloqueio', 'cfg.func': 'horários de funcionamento', 'cfg.whats': 'WhatsApp', 'cfg.instagram': 'Instagram' };
  var rotaVigente = rotaAtual();
  var liberada = null;
  function descreverSujo(chaves) {
    var nomes = [];
    chaves.forEach(function (k) {
      var chaveRotulo = Object.keys(ROTULOS_SUJO).filter(function (p) { return k.indexOf(p) === 0; })[0];
      var n = chaveRotulo ? ROTULOS_SUJO[chaveRotulo] : 'formulário';
      if (nomes.indexOf(n) < 0) nomes.push(n);
    });
    return nomes.join(', ');
  }
  root.addEventListener('hashchange', function () {
    var nova = rotaAtual();
    if (liberada === nova) { liberada = null; rotaVigente = nova; desenhar(true); return; }
    if (nova === rotaVigente) return; // volta programática ao ficar na tela
    var sujo = P.sujo(PREFIXOS[rotaVigente] || []);
    if (sujo.length) {
      root.location.hash = '#' + rotaVigente; // permanece na tela enquanto pergunta
      UI.dialogo('Alterações não salvas',
        h('p', 'Há alterações não salvas em: ' + descreverSujo(sujo) + '. Se sair agora, elas serão descartadas.'),
        [{ texto: 'Continuar editando', classe: 'btn-azul' },
          { texto: 'Descartar e sair', classe: 'btn-sec btn-texto-perigo', aoClicar: function () {
            (PREFIXOS[rotaVigente] || []).forEach(P.esquecer);
            liberada = nova; root.location.hash = '#' + nova;
          } }]);
      return;
    }
    rotaVigente = nova;
    desenhar(true);
  });
  // fechar ou recarregar a página com alterações não salvas também pergunta
  root.addEventListener('beforeunload', function (e) {
    if (P.sujo(['inicio.', 'cfg.']).length) { e.preventDefault(); e.returnValue = ''; }
  });

  store.assinar(function (_estado, motivo) {
    if (motivo === 'ocupado') { // só o indicador de atividade: sem redesenhar a tela
      var sit = store.situacao && store.situacao();
      if (sit) vista.setAttribute('aria-busy', sit.ocupados > 0 || sit.carregando ? 'true' : 'false');
      doc.body.classList.toggle('ocupado', !!sit && (sit.ocupados > 0 || sit.carregando));
      return;
    }
    desenhar(false);
  });

  if (modoApi) {
    // a sessão pode expirar enquanto a tela está aberta: o login volta a aparecer (rascunhos ficam guardados)
    store.verificarSessao().then(function (r) {
      if (r.ok) return store.recarregar();
      desenhar(false);
      return null;
    });
    desenhar(false);
    // atualização automática: pedidos do site, pedidos de entrada na fila e mudanças feitas em outro aparelho aparecem sozinhos.
    // Na tela Fila a cada 10 s (leve); nas demais, o estado completo a cada 30 s. Pausa com a aba escondida, com janela aberta,
    // com alguém digitando ou com algo expandido, para nunca atrapalhar quem está usando o painel.
    var tique = 0;
    root.setInterval(function () {
      var sit = store.situacao();
      if (doc.hidden || !sit.logado || !sit.carregado || sit.ocupados || sit.carregando) return;
      if (doc.querySelector('dialog.janela')) return;
      var a = doc.activeElement;
      if (a && vista.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
      tique++;
      if (rotaAtual() === 'fila') store.recarregarFila();
      else if (tique % 3 === 0 && !vista.querySelector('details[open].hist')) store.recarregar();
    }, 10000);
    // dados de outros aparelhos (pedidos novos do site): atualiza ao voltar para a aba
    doc.addEventListener('visibilitychange', function () {
      var sit = store.situacao();
      if (!doc.hidden && sit.logado && !sit.ocupados) store.recarregar();
    });
  } else {
    // mudanças feitas em outra aba (por exemplo, pedidos vindos do site de demonstração)
    root.addEventListener('storage', function () { store.recarregar(); });
    desenhar(false);
  }
  root.GSApp = { store: store, modo: modoApi ? 'api' : 'demo' };
  if (!modoApi) root.GSDemo = { store: store };
})(window);
