/* Barbearia do Ramon — store: único ponto de acesso aos dados pela interface.
 * Toda alteração passa por executar(): aplica numa cópia, só grava se der certo
 * (nada fica pela metade) e avisa os assinantes. Para ligar um backend no futuro,
 * basta trocar o adaptador de armazenamento (ver core/storage.js). */
(function (root) {
  'use strict';
  var GS = (root.GS = root.GS || {});
  var U = GS.Util || require('../core/util.js');
  var St = GS.State || require('../domain/state.js');
  var Agenda = GS.Agenda || require('../domain/agenda.js');
  var Schedule = GS.Schedule || require('../domain/schedule.js');
  var Catalogo = GS.Catalogo || require('../domain/catalogo.js');
  var Finance = GS.Finance || require('../domain/finance.js');
  var Fila = GS.Fila || require('../domain/fila.js');
  var Prom = GS.Promocoes || require('../domain/promocoes.js');

  var CHAVE = 'barbeariaramon.demo.v1';

  function criarStore(opcoes) {
    opcoes = opcoes || {};
    var storage = opcoes.storage || GS.Storage.auto(CHAVE);
    var relogio = opcoes.relogio || function () { return U.now(); };
    var estado = St.normalizar(storage.carregar());
    var ouvintes = [];

    function avisar() { ouvintes.forEach(function (f) { try { f(estado); } catch (e) { /* ignora */ } }); }

    function recarregar() {
      estado = St.normalizar(storage.carregar());
      avisar();
    }

    /** Aplica fn(copia, agora) -> {ok,...}. Grava e notifica só se ok. */
    function executar(fn) {
      var copia = U.clone(estado);
      var r = fn(copia, relogio());
      if (r && r.ok) {
        var problemas = Agenda.verificarConsistencia(copia);
        if (problemas.length) return { ok: false, erro: 'Operação recusada por inconsistência: ' + problemas[0] };
        try { storage.salvar(copia); } catch (e) { return { ok: false, erro: 'Não foi possível salvar neste navegador.' }; }
        estado = copia;
        avisar();
      }
      return r;
    }

    var api = {
      estado: function () { return estado; },
      agora: relogio,
      assinar: function (f) { ouvintes.push(f); },
      recarregar: recarregar,
      armazenamento: function () { return storage.nome; },

      // leitura pública para o site: dias com vagas e horários livres (mesma forma que a API devolve)
      vagas: function (servicoIds) {
        var agora = relogio();
        var ids = Array.isArray(servicoIds) ? servicoIds : (servicoIds ? [servicoIds] : []);
        var sel = Catalogo.selecionar(estado, { servicoIds: ids }, false);
        var dur = sel.ok && sel.servicos.length ? sel.duracaoMin : undefined;
        if (!sel.ok) return { carregando: false, carregado: true, erro: sel.erro, datas: [], indisponivel: true };
        var datas = Schedule.datasComVagas(estado, agora, 14, dur).map(function (d) {
          return { data: d.data, livres: Schedule.horariosDoDia(estado, d.data, agora, dur).filter(function (x) { return x.situacao === 'livre'; }).map(function (x) { return x.hora; }) };
        });
        return { carregando: false, carregado: true, erro: null, datas: datas };
      },

      // fila presencial (demonstração: tudo fictício e só neste navegador; nenhuma fila real é criada)
      fila: function () { return Fila.visaoPainel(estado, relogio()); },
      filaPublica: function (servicoIds) { return Fila.visaoPublica(estado, relogio(), servicoIds); },
      filaMinha: function (id) { return Fila.visaoPropria(estado, relogio(), id); },
      definirFilaAberta: function (aberta) { return executar(function (s) { s.config.filaAberta = !!aberta; return { ok: true }; }); },
      filaAdicionar: function (d) { return executar(function (s, agora) { return Fila.criar(s, { nome: d.nome, servicoIds: d.servicoIds, chave: d.chave, origem: 'painel' }, agora); }); },
      filaSolicitar: function (d) { return executar(function (s, agora) { return Fila.criar(s, { nome: d.nome, servicoIds: d.servicoIds, servicosVersao: d.servicosVersao, chave: d.chave, origem: d.origem === 'qr' ? 'qr' : 'site' }, agora); }); },
      filaConfirmar: function (id, op) { return executar(function (s, agora) { return Fila.mudar(s, id, 'na_fila', agora, { aceitarServico: !!(op && op.aceitarServico) }); }); },
      filaIniciar: function (id) { return executar(function (s, agora) { return Fila.mudar(s, id, 'em_atendimento', agora); }); },
      filaConcluir: function (id, pagamento) { return executar(function (s, agora) { return Fila.mudar(s, id, 'concluido', agora, { pagamento: pagamento, servicoIds: pagamento && pagamento.servicoIds }); }); },
      filaDesistir: function (id) { return executar(function (s, agora) { return Fila.mudar(s, id, 'desistente', agora); }); },

      // catálogo de serviços e preços (administrado pelo Ramon)
      criarServico: function (dados) {
        return executar(function (s, agora) { return Catalogo.criar(s, dados, agora); });
      },
      atualizarServico: function (id, dados) {
        return executar(function (s) { return Catalogo.atualizar(s, id, dados); });
      },
      definirServicoAtivo: function (id, ativo) {
        return executar(function (s) { return Catalogo.definirAtivo(s, id, ativo); });
      },

      // promoções, tabelas temporárias e avisos ao cliente
      criarPromocao: function (d) { return executar(function (s, agora) { return Prom.criarPromocao(s, d, agora); }); },
      atualizarPromocao: function (id, d) { return executar(function (s, agora) { return Prom.atualizarPromocao(s, id, d, agora); }); },
      encerrarPromocao: function (id) { return executar(function (s, agora) { return Prom.encerrarPromocao(s, id, agora); }); },
      removerPromocao: function (id) { return executar(function (s) { return Prom.removerPromocao(s, id); }); },
      criarAviso: function (d) { return executar(function (s, agora) { return Prom.criarAviso(s, d, agora); }); },
      encerrarAviso: function (id, op) {
        return executar(function (s, agora) {
          var a = (s.avisos || []).filter(function (x) { return x.id === id; })[0];
          if (op && op.reabrir && a && a.bloqueioId) { // desfaz o fechamento: tira o bloqueio da agenda e o aviso
            s.bloqueios = s.bloqueios.filter(function (b) { return b.id !== a.bloqueioId; });
            return Prom.removerAviso(s, id);
          }
          return Prom.encerrarAviso(s, id, agora);
        });
      },
      conferirFechamento: function (d) {
        var v = Prom.validarFechamento(d, relogio());
        if (!v.ok) return v;
        return { ok: true, aviso: v.aviso, conflitos: Schedule.conflitosDoBloqueio(estado, v.bloqueio).map(function (a) { return { id: a.id, nome: a.nome, hora: a.hora, status: a.status }; }) };
      },
      criarFechamento: function (d) {
        var conflitos = [];
        var r = executar(function (s, agora) {
          var v = Prom.validarFechamento(d, agora);
          if (!v.ok) return v;
          var b = Schedule.adicionarBloqueio(s, v.bloqueio);
          if (!b.ok) return b.erro === 'Esse bloqueio já existe.' ? { ok: false, erro: 'Esse fechamento já está marcado na agenda.' } : b;
          conflitos = (b.conflitos || []).map(function (a) { return { id: a.id, nome: a.nome, hora: a.hora, status: a.status }; });
          if (!Array.isArray(s.avisos)) s.avisos = [];
          var aviso = { id: U.uid('avs'), texto: v.aviso.texto, estilo: v.aviso.estilo, inicio: agora.toISOString(), fim: Prom.localParaIso(v.aviso.fimLocal), criadoEm: agora.toISOString(),
            tipo: v.fechamento.tipo, bloqueioId: b.bloqueio.id, fechamento: v.fechamento };
          s.avisos.push(aviso);
          return { ok: true, aviso: aviso };
        });
        if (r.ok) r.conflitos = conflitos;
        return r;
      },
      resultadoPromocao: function (id) {
        var p = (estado.promocoes || []).filter(function (x) { return x.id === id; })[0];
        if (!p) return { ok: false, erro: 'Promoção não encontrada.' };
        var ats = (estado.atendimentos || []).map(function (a) { return { servicos: a.servicos, anulado: !!a.anuladoEm, pagamento: a.pagamento }; });
        var marcada = function (x) { return (x.servicos || []).some(function (s) { return String(s.promocaoId) === String(id); }); };
        var comparacao = null, jan = Prom.janelasComparacao(p);
        if (jan.length && new Date(p.fim) <= relogio()) {
          var conta = function (ini, fim) { // pedidos (reservas + fila) feitos na janela, como no servidor
            var em = function (x) { return x.criadoEm >= ini && x.criadoEm < fim; };
            return (estado.agendamentos || []).filter(em).length + (estado.fila || []).filter(em).length;
          };
          comparacao = { noPeriodo: conta(p.inicio, p.fim), mediaAnterior: Math.round(jan.reduce(function (n, j) { return n + conta(j.inicio, j.fim); }, 0) / jan.length * 10) / 10 };
        }
        return { ok: true, resultado: Prom.resultado(id, ats),
          pendentes: { reservas: (estado.agendamentos || []).filter(function (a) { return (a.status === 'pendente' || a.status === 'confirmado') && marcada(a); }).length,
            fila: (estado.fila || []).filter(function (e) { return ['aguardando_confirmacao', 'na_fila', 'em_atendimento'].indexOf(e.estado) >= 0 && marcada(e); }).length },
          comparacao: comparacao };
      },
      removerAviso: function (id) { return executar(function (s) { return Prom.removerAviso(s, id); }); },

      // configuração
      definirAgendamentoAtivo: function (ativo) {
        return executar(function (s) { s.config.agendamentoAtivo = !!ativo; return { ok: true }; });
      },
      definirWhatsapp: function (texto) {
        var d = U.soDigitos(texto);
        if (d && (d.length < 10 || d.length > 15)) return { ok: false, erro: 'Número inválido. Use DDI + DDD + número (somente dígitos).' };
        return executar(function (s) { s.config.whatsapp = d; return { ok: true }; });
      },
      definirInstagram: function (texto) {
        var v = String(texto || '').trim();
        if (v && !/^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._]+\/?$/.test(v)) return { ok: false, erro: 'Informe o link completo do perfil no Instagram.' };
        return executar(function (s) { s.config.instagram = v; return { ok: true }; });
      },
      definirSemana: function (semana, duracao) {
        return executar(function (s) { return Schedule.definirSemana(s, semana, duracao); });
      },
      adicionarBloqueio: function (dados) {
        return executar(function (s) { return Schedule.adicionarBloqueio(s, dados); });
      },
      removerBloqueio: function (id) {
        return executar(function (s) {
          var r = Schedule.removerBloqueio(s, id);
          if (r.ok && Array.isArray(s.avisos)) s.avisos = s.avisos.filter(function (a) { return a.bloqueioId !== id; }); // como no banco: o aviso do fechamento sai junto
          return r;
        });
      },

      // agenda
      criarAgendamento: function (dados) {
        return executar(function (s, agora) { return Agenda.criar(s, dados, agora); });
      },
      confirmar: function (id) {
        return executar(function (s, agora) { return Agenda.mudarStatus(s, id, 'confirmado', agora); });
      },
      cancelar: function (id, quem) {
        var para = quem === 'cliente' ? 'cancelado_cliente' : 'cancelado_ramon';
        return executar(function (s, agora) { return Agenda.mudarStatus(s, id, para, agora); });
      },
      marcarFalta: function (id) {
        return executar(function (s, agora) { return Agenda.mudarStatus(s, id, 'falta', agora); });
      },
      realizar: function (id, pagamento) {
        return executar(function (s, agora) { return Agenda.realizar(s, id, pagamento, agora); });
      },

      // atendimentos e pagamentos
      registrarChegada: function (dados) {
        return executar(function (s, agora) { return Finance.registrarChegada(s, dados, agora); });
      },
      registrarPagamento: function (atendimentoId, dados) {
        return executar(function (s, agora) { return Finance.registrarPagamento(s, atendimentoId, dados, agora); });
      },
      desfazerPagamento: function (atendimentoId) {
        return executar(function (s, agora) { return Finance.desfazerPagamento(s, atendimentoId, agora); });
      },
      anularAtendimento: function (atendimentoId) {
        return executar(function (s, agora) { return Finance.anularAtendimento(s, atendimentoId, agora); });
      },

      // demonstração
      carregarDemonstracao: function () {
        var novo = St.dadosDemonstracao(relogio());
        try { storage.salvar(novo); } catch (e) { return { ok: false, erro: 'Não foi possível salvar neste navegador.' }; }
        estado = novo;
        avisar();
        return { ok: true };
      },
      limparTudo: function () {
        estado = St.estadoVazio();
        try { storage.salvar(estado); } catch (e) { /* segue em memória */ }
        avisar();
        return { ok: true };
      }
    };
    return api;
  }

  GS.criarStore = criarStore;
  if (typeof module !== 'undefined' && module.exports) module.exports = { criarStore: criarStore };
})(typeof globalThis !== 'undefined' ? globalThis : this);

