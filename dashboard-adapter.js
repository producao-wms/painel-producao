(function () {
  "use strict";

  const source = window.DADOS_PRODUCAO;
  if (!source || source.schemaVersion !== 1) {
    throw new Error("Atualize o dados.js executando a macro da planilha.");
  }

  const informacoes = source.informacoes || {};
  const usuarios = informacoes.usuarios || [];
  const lojas = informacoes.lojas || [];
  const parametrosUrl = new URLSearchParams(window.location.search);
  const pessoas = new Map(
    usuarios.map((item) => [codigo(item.usuario), item])
  );

  function normalizarTurno(valor) {
    return String(valor || "")
      .trim()
      .toUpperCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  function dataValida(data) {
    const partes = String(data || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!partes) return false;
    const valor = new Date(Date.UTC(+partes[1], +partes[2] - 1, +partes[3]));
    return valor.getUTCFullYear() === +partes[1] &&
      valor.getUTCMonth() === +partes[2] - 1 &&
      valor.getUTCDate() === +partes[3];
  }

  function somarDias(data, quantidade) {
    const partes = data.split("-").map(Number);
    const valor = new Date(Date.UTC(partes[0], partes[1] - 1, partes[2]));
    valor.setUTCDate(valor.getUTCDate() + quantidade);
    return valor.toISOString().slice(0, 10);
  }

  function segundosDoDia(hora) {
    const partes = String(hora || "").match(/^(\d{2}):(\d{2}):(\d{2})$/);
    if (!partes) return null;
    const horas = Number(partes[1]);
    const minutos = Number(partes[2]);
    const segundos = Number(partes[3]);
    if (horas > 23 || minutos > 59 || segundos > 59) return null;
    return horas * 3600 + minutos * 60 + segundos;
  }

  function usuarioCadastrado(usuario) {
    const chave = codigo(usuario);
    return Boolean(chave) && pessoas.has(chave);
  }

  const empilhadoresOriginais = source.empilhadores || {};
  const registrosOriginais = [
    ...(source.separadores || []),
    ...(empilhadoresOriginais.movimentacoes || []),
    ...(empilhadoresOriginais.extracoes || []),
    ...(source.crossdocking || []),
    ...(source.puxadores || []),
    ...(source.reabastecimento || [])
  ];
  const datasOperacionais = [
    ...(source.separadores || []),
    ...(empilhadoresOriginais.movimentacoes || []),
    ...(empilhadoresOriginais.extracoes || []),
    ...(source.crossdocking || [])
  ]
    .map((registro) => String(registro.data || ""))
    .filter(dataValida)
    .sort();
  const dataSolicitada = parametrosUrl.get("data") || "";
  const dataSelecionada = dataValida(dataSolicitada)
    ? dataSolicitada
    : (datasOperacionais[datasOperacionais.length - 1] || "");
  const turnoSolicitado = parametrosUrl.get("turno") || "TODOS";
  const turnosValidos = ["TODOS", "MANHÃ", "TARDE", "NOITE"];
  const turnoSelecionado = turnosValidos.includes(turnoSolicitado)
    ? turnoSolicitado
    : "TODOS";
  const filtrarNoite = normalizarTurno(turnoSelecionado) === "NOITE";

  function registroNoPeriodo(registro) {
    if (!dataSelecionada) return false;
    const segundos = segundosDoDia(registro.hora);
    if (segundos === null) return false;
    return (registro.data === dataSelecionada && segundos >= 22 * 3600) ||
      (registro.data === somarDias(dataSelecionada, 1) &&
        segundos <= 7 * 3600 + 30 * 60);
  }

  function registroNoDiaOuTurnoNoturno(registro) {
    return filtrarNoite
      ? registroNoPeriodo(registro)
      : registro.data === dataSelecionada;
  }

  const separadoresOriginais = (source.separadores || [])
    .filter(registroNoDiaOuTurnoNoturno)
    .filter((item) => usuarioCadastrado(item.usuario));
  const movimentos = (empilhadoresOriginais.movimentacoes || [])
    .filter(registroNoDiaOuTurnoNoturno)
    .filter((item) => usuarioCadastrado(item.usuario));
  const extracoes = (empilhadoresOriginais.extracoes || [])
    .filter(registroNoDiaOuTurnoNoturno)
    .filter((item) => usuarioCadastrado(item.usuario));
  const puxadoresOriginais = (source.puxadores || [])
    .filter(registroNoDiaOuTurnoNoturno)
    .filter((item) => usuarioCadastrado(item.usuario));
  const crossdockingOriginais = (source.crossdocking || [])
    .filter(registroNoDiaOuTurnoNoturno)
    .filter((item) => usuarioCadastrado(item.usuario));
  const reabastecimentoOriginais = (source.reabastecimento || [])
    .filter(registroNoDiaOuTurnoNoturno)
    .filter((item) => usuarioCadastrado(item.usuario));

  window.dataOperacaoSelecionada = dataSelecionada;
  window.filtroTurnoSelecionado = turnoSelecionado;
  const informacoesDisponiveis = usuarios.length > 0;
  const lojasPorCodigo = new Map(
    lojas.map((item) => [codigo(item.loja), item])
  );

  function codigo(valor) {
    return String(valor || "").trim().toUpperCase();
  }

  function perfil(usuario) {
    return pessoas.get(codigo(usuario)) || {
      usuario: String(usuario || "").trim() || "SEM USUÁRIO",
      nome: "Usuário sem cadastro",
      funcao: "NÃO INFORMADA",
      turno: ""
    };
  }

  function dataPt(data) {
    const partes = String(data || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return partes ? `${partes[3]}/${partes[2]}/${partes[1]}` : "";
  }

  function dataHora(data, hora) {
    const dia = dataPt(data);
    const horario = String(hora || "").trim();
    return dia && horario ? `${dia} ${horario}` : "";
  }

  function quantidade(valor) {
    const numero = Number(valor);
    return Number.isFinite(numero) ? numero : 0;
  }

  function evento(usuario, funcao, producao, origem, data, hora, extras) {
    const cadastro = perfil(usuario);
    return Object.assign({
      usuario: cadastro.usuario,
      nome: cadastro.nome,
      funcao: funcao || cadastro.funcao,
      producao: quantidade(producao),
      origem: origem || "",
      datahora: dataHora(data, hora),
      obs: ""
    }, extras || {});
  }

  function detalhesTimeline(registro) {
    return {
      picking: registro.picking || registro.posicaoDestino || registro.loja || "",
      ot: registro.ot || registro.documento || "",
      material: registro.material || "",
      descricao: registro.descricao || ""
    };
  }

  function agregarPorUsuario(registros, valor, unidade) {
    const mapa = new Map();
    registros.forEach((registro) => {
      const cadastro = perfil(registro.usuario);
      const chave = codigo(cadastro.usuario);
      if (!mapa.has(chave)) {
        mapa.set(chave, {
          usuario: cadastro.usuario,
          nome: cadastro.nome,
          funcao: cadastro.funcao,
          producao: 0,
          bipagem: 0,
          otsUnicas: new Set(),
          unidade: unidade
        });
      }
      const item = mapa.get(chave);
      item.producao += quantidade(valor(registro));
      item.bipagem += 1;
      if (registro.ot) item.otsUnicas.add(String(registro.ot));
    });
    return Array.from(mapa.values())
      .map((item) => ({
        usuario: item.usuario,
        nome: item.nome,
        funcao: item.funcao,
        producao: item.producao,
        bipagem: item.bipagem,
        ots: item.otsUnicas.size,
        unidade: item.unidade
      }))
      .sort((a, b) => b.producao - a.producao);
  }

  function adicionarHistorico(mapa, registro, unidade, valor) {
    if (!registro.data) return;
    const cadastro = perfil(registro.usuario);
    const chave = `${codigo(cadastro.usuario)}|${registro.data}|${unidade}`;
    if (!mapa.has(chave)) {
      mapa.set(chave, {
        usuario: cadastro.usuario,
        nome: cadastro.nome,
        data_operacao: dataPt(registro.data),
        semana_operacional: semanaIso(registro.data),
        unidade: unidade,
        producao: 0,
        bipagem: 0
      });
    }
    const item = mapa.get(chave);
    item.producao += quantidade(valor);
    if (unidade === "CAIXAS") item.bipagem += 1;
  }

  function semanaIso(data) {
    const partes = String(data || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!partes) return "";
    const dia = new Date(Date.UTC(+partes[1], +partes[2] - 1, +partes[3]));
    dia.setUTCDate(dia.getUTCDate() + 4 - (dia.getUTCDay() || 7));
    const inicioAno = new Date(Date.UTC(dia.getUTCFullYear(), 0, 1));
    const semana = Math.ceil(((dia - inicioAno) / 86400000 + 1) / 7);
    return `${dia.getUTCFullYear()}-S${String(semana).padStart(2, "0")}`;
  }

  const crossdocking = crossdockingOriginais.map((item) => {
    const loja = lojasPorCodigo.get(codigo(item.loja));
    return Object.assign({}, item, {
      responsavel: perfil(item.usuario).usuario,
      nomeResponsavel: perfil(item.usuario).nome,
      dataPicking: dataPt(item.data),
      nomeLoja: loja ? loja.nome : ""
    });
  });
  const reabastecimento = reabastecimentoOriginais.map((item) => {
    const cadastro = perfil(item.usuario);
    return Object.assign({}, item, {
      nome: cadastro.nome,
      funcao: cadastro.funcao,
      dataHora: dataHora(item.data, item.hora)
    });
  });
  const ehEmpilhador = (usuario) =>
    String(perfil(usuario).funcao || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase()
      .includes("EMPILHADEIRA");
  const extracoesEmpilhadores = extracoes.filter((item) =>
    ehEmpilhador(item.usuario)
  );

  const empRegistros = new Map();
  function somarEmpilhador(registro, origem) {
    const cadastro = perfil(registro.usuario);
    const chave = codigo(cadastro.usuario);
    if (!empRegistros.has(chave)) {
      empRegistros.set(chave, {
        usuario: cadastro.usuario,
        nome: cadastro.nome,
        funcao: cadastro.funcao,
        producao: 0,
        wms: 0,
        get: 0,
        unidade: "PALLETS"
      });
    }
    const item = empRegistros.get(chave);
    item.producao += 1;
    item[origem.toLowerCase()] += 1;
  }
  movimentos.forEach((item) => somarEmpilhador(item, "WMS"));
  reabastecimento.forEach((item) => somarEmpilhador(item, "GET"));
  const empilhadores = Array.from(empRegistros.values())
    .sort((a, b) => b.producao - a.producao);

  const extracoesPorUsuario = new Map();
  extracoesEmpilhadores.forEach((item) => {
    const cadastro = perfil(item.usuario);
    const chave = codigo(cadastro.usuario);
    if (!extracoesPorUsuario.has(chave)) {
      extracoesPorUsuario.set(chave, {
        usuario: cadastro.usuario,
        nome: cadastro.nome,
        quantidade: 0,
        linhas: 0
      });
    }
    const agregado = extracoesPorUsuario.get(chave);
    agregado.quantidade += quantidade(item.quantidade);
    agregado.linhas += 1;
  });

  const zerados = new Map();
  const zeradosDetalhados = [];
  function somarZerados(registro) {
    const cadastro = perfil(registro.usuario);
    const chave = codigo(cadastro.usuario);
    const atual = zerados.get(chave);
    zerados.set(chave, {
      usuario: cadastro.usuario,
      zerados: (atual ? atual.zerados : 0) + quantidade(registro.zerada)
    });
  }
  function adicionarZeradoDetalhado(registro, origem) {
    const valorZerado = quantidade(registro.zerada);
    if (valorZerado <= 0) return;
    const cadastro = perfil(registro.usuario);
    zeradosDetalhados.push({
      usuario: cadastro.usuario,
      nome: cadastro.nome,
      zerados: valorZerado,
      material: registro.material || "",
      descricao: registro.descricao || "",
      ot: registro.ot || registro.documento || "",
      picking: registro.picking || "",
      origem: origem,
      tipoDeposito: registro.tipoDeposito || "",
      dataHora: dataHora(registro.data, registro.hora)
    });
  }
  separadoresOriginais.forEach(somarZerados);
  movimentos.forEach(somarZerados);
  crossdocking.forEach(somarZerados);
  separadoresOriginais.forEach((item) => adicionarZeradoDetalhado(item, "SEPARAÇÃO"));
  movimentos.forEach((item) => adicionarZeradoDetalhado(item, "EMPILHADEIRA"));
  crossdocking.forEach((item) => adicionarZeradoDetalhado(item, "CROSSDOCKING"));

  const eventos = [];
  const historico = new Map();
  separadoresOriginais.forEach((item) => {
    eventos.push(evento(item.usuario, perfil(item.usuario).funcao || "SEPARADOR",
      item.quantidade, "WMS", item.data, item.hora, detalhesTimeline(item)));
    adicionarHistorico(historico, item, "CAIXAS", item.quantidade);
  });
  movimentos.forEach((item) => {
    eventos.push(evento(item.usuario, "OPERADOR DE EMPILHADEIRA", 1,
      "WMS", item.data, item.hora, detalhesTimeline(item)));
    adicionarHistorico(historico, item, "PALLETS", 1);
  });
  reabastecimento.forEach((item) => {
    eventos.push(evento(item.usuario, "OPERADOR DE EMPILHADEIRA", 1,
      "GET", item.data, item.hora, detalhesTimeline(item)));
    adicionarHistorico(historico, item, "PALLETS", 1);
  });
  puxadoresOriginais.forEach((item) => {
    eventos.push(evento(item.usuario, "PUXADORES", 1,
      "ZLO019", item.data, item.hora, detalhesTimeline(item)));
  });
  crossdocking.forEach((item) => {
    eventos.push(evento(item.usuario, "CROSSDOCKING", item.quantidade,
      "WMS", item.data, item.hora, detalhesTimeline(item)));
  });
  const timelineEventos = Array.isArray(source.hrParada)
    ? source.hrParada
      .filter(registroNoDiaOuTurnoNoturno)
      .filter((item) => usuarioCadastrado(item.usuario))
      .map((item) => {
        const cadastro = perfil(item.usuario);
        return {
          usuario: cadastro.usuario,
          nome: item.nome || cadastro.nome,
          funcao: item.funcao || cadastro.funcao,
          origem: item.origem || "",
          picking: item.picking || "",
          ot: item.ot || "",
          material: item.material || "",
          descricao: item.descricao || "",
          datahora: dataHora(item.data, item.hora),
          producao: quantidade(item.producao),
          intervalo: item.intervalo || "",
          intervaloAjustado: item.intervaloAjustado || "",
          obs: item.obs || "",
          turno: item.turno || cadastro.turno
        };
      })
    : null;

  const dashboardData = {
    usuarios: usuarios,
    lojas: lojas,
    producao: {
      separadores: agregarPorUsuario(separadoresOriginais,
        (item) => item.quantidade, "CAIXAS"),
      empilhadores: empilhadores
    },
    tmpEventos: eventos,
    timelineEventos: timelineEventos,
    base: Array.from(zerados.values()),
    zeradosDetalhados: zeradosDetalhados,
    crossdocking: crossdocking,
    histProducao: Array.isArray(source.historico) && source.historico.length > 0
      ? source.historico
        .filter((item) => usuarioCadastrado(item.usuario))
        .map((item) => {
        const cadastro = perfil(item.usuario);
        const data = item.data || "";
        return Object.assign({}, item, {
          usuario: cadastro.usuario,
          nome: item.nome || cadastro.nome,
          data_operacao: item.data_operacao || dataPt(data),
          semana_operacional: item.semana_operacional || semanaIso(data)
        });
        })
      : Array.from(historico.values()),
    feriados: [],
    ultimaAtualizacao: String(source.geradoEm || ""),
    extracoesEmpilhadores: Array.from(extracoesPorUsuario.values())
      .sort((a, b) => b.quantidade - a.quantidade),
    reabastecimento: reabastecimento
  };

  window.dados = dashboardData;

  if (!informacoesDisponiveis) {
    const aviso = document.getElementById("avisoInformacoes");
    if (aviso) {
      aviso.hidden = false;
      aviso.innerText = "Atualize a macro e gere novamente o dados.js para carregar nomes, turnos e lojas.";
    }
    if (typeof document.querySelectorAll === "function") {
      document.querySelectorAll(".btn-turno").forEach((botao) => {
        if (botao.dataset.turno !== "TODOS") {
          botao.disabled = true;
          botao.title = "Disponível após exportar a aba INFORMAÇÕES.";
        }
      });
    }
  }

  function escapar(valor) {
    return String(valor == null ? "" : valor).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function pertenceAoTurno(usuario) {
    return typeof window.usuarioPertenceAoTurno !== "function" ||
      window.usuarioPertenceAoTurno(usuario);
  }

  const menuExtracoes = document.getElementById("menuExtracoes");
  if (menuExtracoes) {
    menuExtracoes.onclick = () => {
      const lista = dashboardData.extracoesEmpilhadores
        .filter((item) => pertenceAoTurno(item.usuario));
      const linhas = lista.map((item) =>
        `<tr><td>${escapar(item.usuario)}</td><td>${escapar(item.nome)}</td>` +
        `<td>${item.linhas.toLocaleString("pt-BR")}</td>` +
        `<td class="producao">${item.quantidade.toLocaleString("pt-BR")}</td></tr>`
      );
      const total = lista.reduce((soma, item) => soma + item.quantidade, 0);
      linhas.push(`<tr style="background:#113d9a;font-weight:bold;">` +
        `<td colspan="3" style="color:white;">Total extraído (O=916)</td>` +
        `<td style="color:white;">${total.toLocaleString("pt-BR")}</td></tr>`);
      abrirModalOperacional("EXTRAÇÕES DOS EMPILHADORES — TIPO 916",
        `<table><thead><tr><th>Usuário</th><th>Nome</th><th>Linhas</th>` +
        `<th>Quantidade extraída</th></tr></thead><tbody>${linhas.join("")}</tbody></table>`);
    };
  }
  const menuReabastecimento = document.getElementById("menuReabastecimento");
  if (menuReabastecimento) {
    menuReabastecimento.onclick = () => {
      const lista = reabastecimento
        .filter((item) => pertenceAoTurno(item.usuario));
      const linhas = lista.map((item) =>
        `<tr><td>${escapar(item.ot)}</td><td>${escapar(item.itemOT)}</td>` +
        `<td>${escapar(item.material)}</td><td>${escapar(item.descricao)}</td>` +
        `<td>${escapar(item.usuario)}</td><td>${escapar(item.nome)}</td>` +
        `<td>${escapar(item.posicaoDestino)}</td><td>${escapar(item.ud)}</td>` +
        `<td>${escapar(item.dataHora)}</td></tr>`
      );
      linhas.push(`<tr style="background:#113d9a;font-weight:bold;">` +
        `<td colspan="8" style="color:white;">Total de itens OT (linhas)</td>` +
        `<td style="color:white;">${lista.length.toLocaleString("pt-BR")}</td></tr>`);
      abrirModalOperacional("REABASTECIMENTO DOS EMPILHADORES — ZGETWM003",
        `<table><thead><tr><th>OT</th><th>Item OT</th><th>Material</th>` +
        `<th>Descrição</th><th>Usuário</th><th>Nome</th><th>Posição destino</th>` +
        `<th>UD do pallet</th><th>Data/hora</th></tr></thead>` +
        `<tbody>${linhas.join("")}</tbody></table>`);
    };
  }

  function abrirModalOperacional(titulo, tabela) {
    const conteudo = document.getElementById("conteudoModal");
    const modal = document.getElementById("modal");
    if (!conteudo || !modal) return;
    conteudo.innerHTML = `<div class="modal-titulo">${titulo}</div>${tabela}`;
    modal.style.display = "block";
    const sidebar = document.getElementById("sidebar");
    if (sidebar) sidebar.classList.add("hidden");
  }

  window.atualizarResumoOperacional = function () {
    const extracoesFiltradas = extracoesEmpilhadores.filter((item) =>
      window.usuarioPertenceAoTurno
        ? window.usuarioPertenceAoTurno(item.usuario)
        : true
    );
    const totalExtracoes = extracoesFiltradas.reduce(
      (soma, item) => soma + quantidade(item.quantidade), 0
    );
    const reabFiltrado = reabastecimento.filter((item) =>
      window.usuarioPertenceAoTurno
        ? window.usuarioPertenceAoTurno(item.usuario)
        : true
    );
    const cardExtracoes = document.getElementById("totalExtracoes");
    const cardReabastecimento = document.getElementById("totalReabastecimento");
    if (cardExtracoes) cardExtracoes.innerText = totalExtracoes.toLocaleString("pt-BR");
    if (cardReabastecimento) cardReabastecimento.innerText =
      reabFiltrado.length.toLocaleString("pt-BR");
  };

  window.atualizarResumoOperacional();
})();
