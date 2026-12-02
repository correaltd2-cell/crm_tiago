/* NEW STAR — funções puras de cálculo (testáveis em Node: node tests/calc.test.js) */
(function (root) {
  'use strict';

  // ---------- Documentos ----------
  // 14 dígitos → 00.000.000/0000-00 · 11 dígitos → 000.000.000-00
  function fmtCNPJ(v) {
    const d = String(v || '').replace(/\D/g, '');
    if (d.length === 14)
      return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
    if (d.length === 11)
      return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
    return String(v || '');
  }

  // Telefone do vendedor como o cliente lê: (54) 98127-9282.
  // Aceita com ou sem o 55 do país e com ou sem o 9 do celular. Se não for um
  // telefone reconhecido, devolve exatamente o que veio — nunca inventa dígito
  // nem corta número que a gente não entendeu.
  function fmtFone(v) {
    let d = String(v == null ? '' : v).replace(/\D/g, '');
    if (!d) return '';
    if ((d.length === 12 || d.length === 13) && d.slice(0, 2) === '55') d = d.slice(2);
    if (d.length === 11) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7);
    if (d.length === 10) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6);
    if (d.length === 9) return d.slice(0, 5) + '-' + d.slice(5);
    if (d.length === 8) return d.slice(0, 4) + '-' + d.slice(4);
    return String(v == null ? '' : v);
  }
  // o telefone do VENDEDOR pode estar em contato, telefone ou celular
  // (no cliente, "contato" é o nome da pessoa — por isso esta função é só do rep)
  function foneDoRep(rep) {
    const r = rep || {};
    return fmtFone(r.contato || r.telefone || r.celular || '');
  }

  // ---------- Dinheiro ----------
  function round2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
  function fmtMoney(n) {
    return (n == null ? 0 : n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }
  // porcentagem no padrão brasileiro: vírgula decimal e no máximo 1 casa (59,45 → 59,5%)
  function fmtPct(n) {
    return (Number(n) || 0).toLocaleString('pt-BR',
      { minimumFractionDigits: 0, maximumFractionDigits: 1 }) + '%';
  }

  // ---------- Talão: cálculo de item ----------
  // unidades colocadas = placas × unidades da placa (P/G)
  // vendidas = colocadas − dev_display − dev_quebrada
  //   (pode ficar NEGATIVO: 0 placas + devolução = recolher peças antigas,
  //    o valor negativo desconta do total e vira crédito do cliente)
  // valor = vendidas × preço unitário da tabela do pedido
  function calcItem({ placas, unidPorPlaca, devDisplay, devQuebrada, precoUnit }) {
    placas = Math.max(0, parseInt(placas, 10) || 0);
    unidPorPlaca = Math.max(0, parseInt(unidPorPlaca, 10) || 0);
    devDisplay = Math.max(0, parseInt(devDisplay, 10) || 0);
    devQuebrada = Math.max(0, parseInt(devQuebrada, 10) || 0);
    const colocadas = placas * unidPorPlaca;
    const vendidas = colocadas - devDisplay - devQuebrada;
    const valor = round2(vendidas * (Number(precoUnit) || 0));
    return { colocadas, devDisplay, devQuebrada, vendidas, valor };
  }

  // Desconto/abatimento do pedido (ex.: 3% à vista na nota). O valor que vale
  // para faturamento, meta e comissão é o LÍQUIDO, depois do abatimento.
  function aplicarDesconto(totalBruto, pct) {
    totalBruto = Number(totalBruto) || 0;
    pct = Math.min(100, Math.max(0, Number(pct) || 0));
    const desconto = round2(totalBruto * pct / 100);
    return { bruto: round2(totalBruto), pct, desconto, liquido: round2(totalBruto - desconto) };
  }

  function calcTotais(itens) {
    const t = { colocadas: 0, devDisplay: 0, devQuebrada: 0, vendidas: 0, valor: 0, placas: 0 };
    for (const i of itens) {
      t.colocadas += i.unid_colocadas; t.devDisplay += i.dev_display;
      t.devQuebrada += i.dev_quebrada; t.vendidas += i.unid_vendidas;
      t.valor = round2(t.valor + Number(i.valor_total));
      // avulso é vendido por unidade, não por placa: não entra na conta de placas
      if (i.tamanho !== 'AV') t.placas += Math.max(0, parseInt(i.placas, 10) || 0);
    }
    return t;
  }

  // ---------- Total de placas usadas no pedido ----------
  // Soma TODAS as placas deixadas no cliente, sem olhar o que são: placa
  // pequena e grande somam juntas, coleções diferentes somam juntas e a MESMA
  // coleção repetida soma de novo. 2 da A + 1 da B + 3 da C + 8 de outras = 14.
  // Isto NÃO é número de itens nem de coleções — é placa física mesmo.
  // O avulso fica de fora porque é vendido por unidade, não por placa; ele
  // volta em `avulsas` para quem quiser mostrar à parte.
  function totalPlacas(itens, produtoDe) {
    const prod = produtoDe || (() => null);
    const t = { placas: 0, p: 0, g: 0, displays: 0, avulsas: 0, itens: 0, colecoes: 0 };
    const vistas = new Set();
    for (const i of (itens || [])) {
      const n = Math.max(0, parseInt(i.placas, 10) || 0);
      if (i.tamanho === 'AV') { t.avulsas += n; continue; }
      t.itens++;
      t.placas += n;
      if (i.tamanho === 'P') t.p += n; else if (i.tamanho === 'G') t.g += n;
      if (ehDisplay(prod(i.produto_id))) t.displays += n;
      if (i.produto_id) vistas.add(i.produto_id);
    }
    t.colecoes = vistas.size;
    t.temDisplay = t.displays > 0;
    return t;
  }
  // "14 PLACAS UTILIZADAS" · com display no meio o nome muda para não mentir
  function rotuloTotalPlacas(t) {
    const n = (t && t.placas) || 0;
    const nome = (t && t.temDisplay)
      ? (n === 1 ? 'PLACA/DISPLAY UTILIZADO' : 'PLACAS/DISPLAYS UTILIZADOS')
      : (n === 1 ? 'PLACA UTILIZADA' : 'PLACAS UTILIZADAS');
    return n + ' ' + nome;
  }

  // ---------- Comissão ----------
  // A porcentagem depende de QUEM é o cliente e de QUAL tabela foi usada:
  //   cliente novo (1ª compra) ......... 15%
  //   reposição · Tabela Simples ....... 10%
  //   reposição · Lucro Presumido ...... 8,5%
  //   reposição · Tabela São João ...... 8,5%
  // A comissão SEMPRE segue a tabela do pedido — nunca a de outro pedido.
  const PCT_NOVO = 15, PCT_SIMPLES = 10, PCT_LUCRO = 8.5, PCT_SAO_JOAO = 8.5;
  function pctComissao({ clienteNovo, tabela, pctNovo, pctSimples, pctLucro, pctSaoJoao }) {
    if (clienteNovo) return Number(pctNovo != null ? pctNovo : PCT_NOVO);
    if (tabela === 'saojoao') return Number(pctSaoJoao != null ? pctSaoJoao : PCT_SAO_JOAO);
    if (tabela === 'lucro') return Number(pctLucro != null ? pctLucro : PCT_LUCRO);
    return Number(pctSimples != null ? pctSimples : PCT_SIMPLES);
  }

  // Data em que a comissão CAI NO CAIXA.
  // • Clientes normais: dia 1º do mês seguinte ao da venda.
  // • Rede CLAMED (prazo próprio, 45 dias): o fechamento é no dia 15. Venda
  //   ATÉ o dia 15 cai no dia 15 do MÊS SEGUINTE; venda DEPOIS do dia 15 passa
  //   do fechamento e só cai no dia 15 de DOIS MESES depois.
  function recebimentoComissao(dataPedido, recebimentoDias) {
    const d = new Date(dataPedido + 'T12:00:00');
    if (!(Number(recebimentoDias) > 0)) {
      d.setMonth(d.getMonth() + 1, 1);
      return d.toISOString().slice(0, 10);
    }
    const meses = d.getDate() <= 15 ? 1 : 2;
    const alvo = new Date(Date.UTC(d.getFullYear(), d.getMonth() + meses, 15, 12));
    return alvo.toISOString().slice(0, 10);
  }

  function calcComissao({ valor, clienteNovo, tabela, pctNovo, pctSimples, pctLucro, pctSaoJoao, pctReposicao, dataPedido, recebimentoDias }) {
    // pctReposicao é o nome antigo do percentual da Tabela Simples
    const pct = pctComissao({ clienteNovo, tabela, pctNovo,
      pctSimples: pctSimples != null ? pctSimples : pctReposicao, pctLucro, pctSaoJoao });
    return {
      pct, valor: round2(valor * pct / 100),
      recebimentoEm: recebimentoComissao(dataPedido, recebimentoDias)
    };
  }

  // ---------- Classe = ciclo de visita (uma coisa só) ----------
  // A = 45 dias · B = 60 · C = 90 · D = 120. Não existe mais "frequência"
  // separada: a classe do cliente É o ciclo dele.
  const CICLO_CLASSE = { A: 45, B: 60, C: 90, D: 120 };
  const CLASSES = [
    ['A', 'A — a cada 45 dias'], ['B', 'B — a cada 60 dias'],
    ['C', 'C — a cada 90 dias'], ['D', 'D — a cada 120 dias']
  ];
  const classeDe = (c) => (CICLO_CLASSE[(c && c.classe) || 'B'] ? (c && c.classe) || 'B' : 'B');
  const cicloDaClasse = (cl) => CICLO_CLASSE[cl] || CICLO_CLASSE.B;
  const cicloDoCliente = (c) => cicloDaClasse(classeDe(c));

  // ---------- Potencial do cliente (pelo valor do último pedido) ----------
  // < 1.000 baixo · 1.000 a 1.500 normal · 1.500 a 2.500 alto · > 2.500 muito alto
  const POTENCIAIS = [
    ['baixo', 'Baixo', 'até R$ 1.000'],
    ['normal', 'Normal', 'R$ 1.000 a R$ 1.500'],
    ['alto', 'Alto', 'R$ 1.500 a R$ 2.500'],
    ['muito_alto', 'Muito alto', 'acima de R$ 2.500']
  ];
  function potencialCliente(valorUltimoPedido) {
    const v = Number(valorUltimoPedido);
    if (!Number.isFinite(v) || v <= 0) return null; // ainda sem pedido
    if (v < 1000) return 'baixo';
    if (v <= 1500) return 'normal';
    if (v <= 2500) return 'alto';
    return 'muito_alto';
  }
  const nomePotencial = (k) => {
    const p = POTENCIAIS.find(x => x[0] === k);
    return p ? p[1] : 'Sem pedido';
  };

  // ---------- Ciclo de 7 semanas ----------
  // Na migração o dia vem como texto ('Segunda'…'Sexta') em dia_semana_padrao
  const DIAS_SEMANA = ['', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
  function normDia(s) {
    return String(s || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/-feira$/, '').trim();
  }
  function mesmoDia(diaTexto, diaNum) { return normDia(diaTexto) === normDia(DIAS_SEMANA[diaNum]); }

  // Regra de "cliente novo" — espelho do trigger fn_calcular_comissao:
  // qualquer sinal de compra anterior (último pedido, seed da listagem,
  // status legado ≠ 'Novo' ou visita com pedido) = reposição
  function clienteJaComprou(cliente, visitasDoCliente) {
    return !!(cliente.ultimo_pedido_em ||
      cliente.seed_dias_sem_pedido != null ||
      (cliente.status_legado && cliente.status_legado !== 'Novo') ||
      (visitasDoCliente || []).some(v => v.fez_pedido && Number(v.valor_pedido) > 0));
  }

  // Classe do cliente: A = prioridade máxima, B = normal (padrão),
  // C = baixa, D = mínima. No reencaixe entram nesta ordem: A, B, C, D.
  function classeRank(cliente) {
    return { A: 0, B: 1, C: 2, D: 3 }[(cliente && cliente.classe) || 'B'] ?? 1;
  }

  // cicloInicio = segunda-feira da semana 1 (ISO yyyy-mm-dd)
  function cicloDoDia(dateISO, cicloInicio) {
    const d = new Date(dateISO + 'T12:00:00');
    const ini = new Date(cicloInicio + 'T12:00:00');
    const dias = Math.floor((d - ini) / 86400000);
    const semanas = Math.floor(dias / 7);
    const semana = ((semanas % 7) + 7) % 7 + 1;             // 1..7
    const diaSemana = (d.getDay() === 0) ? 7 : d.getDay();  // 1=seg..6=sáb, 7=dom
    return { semana, diaSemana };
  }

  // ---------- Geo ----------
  // Ticket médio: total vendido dividido pela quantidade de pedidos do período.
  // Sem pedido nenhum o ticket é 0 (e não divisão por zero).
  function ticketMedio(totalVendido, qtdPedidos) {
    const q = Number(qtdPedidos) || 0;
    if (q <= 0) return 0;
    return round2(Number(totalVendido || 0) / q);
  }

  function haversineKm(a, b) {
    const R = 6371, toRad = (x) => x * Math.PI / 180;
    const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
    const s = Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(s));
  }

  // Matriz de distâncias por haversine × fator (fallback offline)
  function matrizHaversine(pontos, fator) {
    fator = fator || 1.3;
    const n = pontos.length, m = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const d = haversineKm(pontos[i], pontos[j]) * fator;
        m[i][j] = d; m[j][i] = d;
      }
    return m;
  }

  // ---------- Otimização: Nearest Neighbor + 2-opt ----------
  // matriz inclui o ponto de partida no índice 0; retorna ordem dos índices 1..n
  function nearestNeighbor(matriz) {
    const n = matriz.length;
    const visitado = new Array(n).fill(false);
    visitado[0] = true;
    const ordem = [];
    let atual = 0;
    for (let k = 1; k < n; k++) {
      let melhor = -1, melhorD = Infinity;
      for (let j = 1; j < n; j++)
        if (!visitado[j] && matriz[atual][j] < melhorD) { melhorD = matriz[atual][j]; melhor = j; }
      visitado[melhor] = true; ordem.push(melhor); atual = melhor;
    }
    return ordem;
  }

  function comprimentoRota(matriz, ordem) {
    let d = 0, prev = 0;
    for (const i of ordem) { d += matriz[prev][i]; prev = i; }
    return d; // caminho aberto (não volta ao início)
  }

  function doisOpt(matriz, ordem) {
    ordem = ordem.slice();
    let melhorou = true;
    while (melhorou) {
      melhorou = false;
      for (let i = 0; i < ordem.length - 1; i++) {
        for (let j = i + 1; j < ordem.length; j++) {
          const nova = ordem.slice(0, i).concat(ordem.slice(i, j + 1).reverse(), ordem.slice(j + 1));
          if (comprimentoRota(matriz, nova) < comprimentoRota(matriz, ordem) - 1e-9) {
            ordem = nova; melhorou = true;
          }
        }
      }
    }
    return ordem;
  }

  function otimizarRota(matriz) {
    if (matriz.length <= 1) return { ordem: [], km: 0 };
    const ordem = doisOpt(matriz, nearestNeighbor(matriz));
    return { ordem, km: comprimentoRota(matriz, ordem) };
  }

  // Custo de desvio para inserir um ponto extra na melhor posição da rota
  function detourInsercao(matriz, ordem, idxNovo) {
    let melhor = Infinity;
    const seq = [0].concat(ordem);
    for (let p = 0; p < seq.length; p++) {
      const a = seq[p], b = seq[p + 1];
      const custo = (b === undefined)
        ? matriz[a][idxNovo]                                  // anexar no fim
        : matriz[a][idxNovo] + matriz[idxNovo][b] - matriz[a][b];
      if (custo < melhor) melhor = custo;
    }
    return melhor;
  }

  // ---------- Pernoite ----------
  // Sugerir apenas se: dist(último→base) > distMin  E
  // economia = dist(último→base) + dist(base→1º de amanhã) − dist(último→1º de amanhã) > economiaMin
  function decidirPernoite({ ultimo, base, primeiroAmanha, distMinKm, economiaMinKm, fator }) {
    fator = fator || 1.3;
    if (!ultimo || !base) return { sugerir: false };
    const dVolta = haversineKm(ultimo, base) * fator;
    if (dVolta <= distMinKm) return { sugerir: false, dVolta };
    if (!primeiroAmanha) return { sugerir: false, dVolta };
    const economia = dVolta + haversineKm(base, primeiroAmanha) * fator
      - haversineKm(ultimo, primeiroAmanha) * fator;
    return { sugerir: economia > economiaMinKm, dVolta, economia };
  }

  // ---------- Classe que aprende ----------
  // Como classe e ciclo viraram a mesma coisa, a sugestão agora é de trocar a
  // CLASSE do cliente (A/B/C/D), não uma "frequência" solta.
  // visitas: mais recentes primeiro [{fez_pedido, dev_ratio?}]
  const CICLOS = [45, 60, 90, 120];
  const classePorCiclo = (dias) =>
    (Object.keys(CICLO_CLASSE).find(k => CICLO_CLASSE[k] === dias) || 'B');
  function sugestaoFrequencia(visitasRecentes, freqAtual) {
    const ultimas = visitasRecentes.filter(v => v.realizada !== false).slice(0, 3);
    if (ultimas.length >= 3 && ultimas.every(v => !v.fez_pedido)) {
      const maior = CICLOS.find(c => c > freqAtual);
      return { tipo: 'alongar', para: maior || freqAtual, classe: classePorCiclo(maior || freqAtual),
        motivo: '3+ visitas seguidas sem pedido' };
    }
    if (ultimas.length >= 3 && ultimas.every(v => v.fez_pedido)) {
      const menores = CICLOS.filter(c => c < freqAtual);
      if (menores.length)
        return { tipo: 'encurtar', para: menores[menores.length - 1],
          classe: classePorCiclo(menores[menores.length - 1]),
          motivo: 'comprando em toda visita' };
    }
    return null;
  }

  // ---------- Regiões de roteiro (lógica do vendedor) ----------
  // O roteiro anda em BLOCOS por região — assim nenhuma região é esquecida.
  // ══════════ SUGESTÃO DE MERCADORIAS PARA A ROTA ══════════
  // O vendedor escolhe os clientes que vai visitar e o sistema olha o HISTÓRICO
  // REAL de pedidos de cada um para dizer quanto de cada mercadoria ele precisa
  // levar no carro. Nada é inventado: se o cliente nunca comprou aquela placa,
  // ela não entra na conta dele.
  //
  // Como a previsão é feita, cliente por cliente e linha por linha:
  //   • olha os últimos `pedidos` pedidos daquele cliente (padrão: 3);
  //   • para cada produto + tamanho (P, G ou avulso), tira a MÉDIA de placas
  //     que ele costuma levar, arredondada para cima (meia placa não existe);
  //   • soma a previsão de todos os clientes da rota.
  // Arredondar para cima é de propósito: faltar mercadoria na farmácia custa
  // venda, sobrar só custa espaço no carro.
  //
  // itensPorPedido: { pedidoId: [ {produto_id, tamanho, placas}, ... ] }
  // pedidosDoCliente: lista de pedidos já filtrada e ordenada do mais novo para
  //   o mais antigo (cada um com id e data).
  function sugerirMercadorias({ clientes, pedidosPorCliente, itensPorPedido, pedidos }) {
    const quantos = Math.max(1, parseInt(pedidos, 10) || 3);
    const linhas = new Map();   // chave produto|tamanho
    const porCliente = [];
    for (const cli of (clientes || [])) {
      const peds = (pedidosPorCliente[cli.id] || []).slice(0, quantos);
      const doCliente = new Map();
      for (const ped of peds) {
        for (const it of (itensPorPedido[ped.id] || [])) {
          const placas = Math.max(0, parseInt(it.placas, 10) || 0);
          if (!placas || !it.produto_id) continue;
          const tam = it.tamanho || 'P';
          const k = it.produto_id + '|' + tam;
          const a = doCliente.get(k) || { produto_id: it.produto_id, tamanho: tam, total: 0, pedidos: 0 };
          a.total += placas; a.pedidos++;
          doCliente.set(k, a);
        }
      }
      const doClienteLista = [];
      for (const a of doCliente.values()) {
        // média do que ele leva por pedido, para cima
        const media = Math.ceil(a.total / Math.max(1, Math.min(peds.length, quantos)));
        doClienteLista.push({ produto_id: a.produto_id, tamanho: a.tamanho,
          placas: media, base_total: a.total, base_pedidos: a.pedidos });
        const k = a.produto_id + '|' + a.tamanho;
        const g = linhas.get(k) || { produto_id: a.produto_id, tamanho: a.tamanho,
          sugerido: 0, clientes: [] };
        g.sugerido += media;
        g.clientes.push({ cliente_id: cli.id, nome: cli.nome, placas: media });
        linhas.set(k, g);
      }
      porCliente.push({ cliente_id: cli.id, nome: cli.nome,
        pedidos_analisados: peds.length, linhas: doClienteLista,
        placas: doClienteLista.reduce((t, l) => t + (l.tamanho === 'AV' ? 0 : l.placas), 0),
        avulsas: doClienteLista.reduce((t, l) => t + (l.tamanho === 'AV' ? l.placas : 0), 0),
        semHistorico: peds.length === 0 });
    }
    const lista = [...linhas.values()];
    return {
      linhas: lista,
      porCliente,
      totalPlacas: lista.reduce((t, l) => t + (l.tamanho === 'AV' ? 0 : l.sugerido), 0),
      totalAvulsas: lista.reduce((t, l) => t + (l.tamanho === 'AV' ? l.sugerido : 0), 0),
      clientesSemHistorico: porCliente.filter(c => c.semHistorico).length,
      pedidosPorCliente: quantos
    };
  }
  // ordena as linhas da sugestão na ordem do catálogo, P antes de G antes de avulso
  function ordenarSugestao(linhas, produtoDe) {
    const prod = produtoDe || (() => ({}));
    return (linhas || []).slice().sort((a, b) => {
      const pa = prod(a.produto_id) || {}, pb = prod(b.produto_id) || {};
      const d = ordemProduto(pa) - ordemProduto(pb);
      if (d) return d;
      const n = String(pa.nome || '').localeCompare(String(pb.nome || ''), 'pt-BR');
      if (n) return n;
      return (ORDEM_TAMANHO[a.tamanho] ?? 9) - (ORDEM_TAMANHO[b.tamanho] ?? 9);
    });
  }
  // o que vai de verdade no carro: a sugestão com as correções feitas à mão
  // (editar aqui não mexe em pedido nenhum nem baixa estoque)
  function aplicarAjustes(linhas, ajustes) {
    const aj = ajustes || {};
    return (linhas || []).map(l => {
      const k = l.produto_id + '|' + l.tamanho;
      const temManual = Object.prototype.hasOwnProperty.call(aj, k) && aj[k] !== '' && aj[k] != null;
      const levar = temManual ? Math.max(0, parseInt(aj[k], 10) || 0) : l.sugerido;
      return Object.assign({}, l, { levar, manual: temManual && levar !== l.sugerido });
    });
  }
  const totalLevar = (linhas) =>
    (linhas || []).reduce((t, l) => t + (l.tamanho === 'AV' ? 0 : (l.levar == null ? l.sugerido : l.levar)), 0);
  const totalLevarAvulsas = (linhas) =>
    (linhas || []).reduce((t, l) => t + (l.tamanho === 'AV' ? (l.levar == null ? l.sugerido : l.levar) : 0), 0);

  // ── AS ROTAS DE VERDADE, cidade por cidade ────────────────────────────────
  // O vendedor roda em 9 rotas fechadas. Antes a "região" era adivinhada pela
  // distância até um ponto no mapa — cliente sem coordenada ficava sem região
  // nenhuma. Agora quem manda é a CIDADE: é o que está no cadastro de todo
  // cliente, não depende de GPS e é exatamente como o vendedor pensa a rota.
  // Cidade repetida em estados diferentes (Barracão-RS × Barracão-PR) entra
  // com a UF, por isso o índice guarda cidade+UF.
  const ROTAS = [
    { nome: 'Passo Fundo e região', uf: 'RS', cidades: [
      'Passo Fundo', 'Mato Castelhano', 'Ibiraiaras', 'Lagoa Vermelha', 'Marau',
      'David Canabarro', 'Soledade', 'Tunas', 'Lagoão', 'Fontoura Xavier',
      'Pouso Novo', 'Gramado Xavier', 'Carazinho', 'Victor Graeff', 'Tapera',
      'Espumoso'] },
    { nome: 'Erechim e região', uf: 'RS', cidades: [
      'Erechim', 'Coxilha', 'Sertão', 'Estação', 'Getúlio Vargas', 'Erval Grande',
      'Benjamin Constant do Sul', 'Aratiba', 'Viadutos', 'Marcelino Ramos'] },
    { nome: 'Tapejara', uf: 'RS', cidades: [
      'Tapejara', 'Ibiaçá', 'Sananduva', 'Santo Expedito do Sul',
      'São José do Ouro', 'Barracão'] },
    { nome: 'Santa Rosa', uf: 'RS', cidades: [
      'Santa Rosa', 'Independência', 'Tucunduva', 'Porto Vera Cruz', 'Porto Lucena',
      'Senador Salgado Filho', 'Santo Ângelo', 'Vitória das Missões',
      'São Miguel das Missões', 'São Luiz Gonzaga', 'Santo Antônio das Missões',
      'Porto Xavier', 'Ijuí', 'Pejuçara', 'Panambi', 'Condor',
      'Santa Bárbara do Sul', 'Jóia', 'Tupanciretã', 'Capão do Cipó', 'Jaguari',
      'Mata'] },
    { nome: 'Frederico Westphalen', uf: 'RS', cidades: [
      'Frederico Westphalen', 'Caiçara', 'Vicente Dutra', 'Iraí', 'Cristal do Sul',
      'Planalto', 'Alpestre', 'Nonoai', 'Erval Seco', 'Pinhal', 'Liberato Salzano',
      'Trindade do Sul', 'Ronda Alta', 'Palmeira das Missões', 'Sarandi',
      'Coqueiros do Sul'] },
    { nome: 'Concórdia', uf: 'SC', cidades: [
      'Concórdia', 'Jaborá', 'Peritiba', 'Arabutã', 'Ipumirim', 'Seara'] },
    { nome: 'Chapecó', uf: 'SC', cidades: [
      'Chapecó', 'Cordilheira Alta', 'Xaxim', 'Arvoredo', 'Xanxerê',
      'Faxinal dos Guedes', 'Ponte Serrada', 'Passos Maia', 'Ipuaçu', 'Quilombo',
      'Irati', 'Coronel Freitas', 'Sul Brasil', 'Pinhalzinho', 'Saudades',
      'Planalto Alegre', 'Caxambu do Sul', 'Águas de Chapecó', 'São Carlos',
      'Palmitos'] },
    { nome: 'São Miguel do Oeste', uf: 'SC', cidades: [
      'São Miguel do Oeste', 'Cunha Porã', 'Maravilha',
      'Santa Terezinha do Progresso', 'Novo Horizonte', 'Campo Erê', 'Saltinho',
      'Guaraciaba', 'São José do Cedro', 'Dionísio Cerqueira', 'Barracão|PR',
      'Descanso', 'Tunápolis', 'Mondaí'] },
    { nome: 'Joaçaba', uf: 'SC', cidades: [
      'Joaçaba', 'Vargem Bonita', 'Catanduvas', 'Água Doce', 'Ouro', 'Capinzal',
      'Tangará'] }
  ];
  const ROTAS_NOMES = ROTAS.map(r => r.nome);
  // "São José do Ouro" e "sao jose do ouro" são a mesma cidade
  function normCidade(s) {
    return String(s || '').toLowerCase().normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  }
  // dois índices: um com a UF (manda) e um só pelo nome (para cadastro sem UF)
  const IDX_ROTA = new Map(), IDX_ROTA_CIDADE = new Map();
  for (const r of ROTAS) {
    for (const c of r.cidades) {
      const [nomeCidade, ufCidade] = String(c).split('|');
      const uf = (ufCidade || r.uf || '').toUpperCase();
      const chave = normCidade(nomeCidade);
      IDX_ROTA.set(chave + '|' + uf, r.nome);
      // cidade repetida em mais de uma rota vira ambígua: só resolve com a UF
      IDX_ROTA_CIDADE.set(chave, IDX_ROTA_CIDADE.has(chave) ? null : r.nome);
    }
  }
  // rota de uma cidade. Sem UF, só responde quando a cidade não se repete.
  function rotaDaCidade(cidade, uf) {
    const chave = normCidade(cidade);
    if (!chave) return null;
    const comUf = IDX_ROTA.get(chave + '|' + String(uf || '').toUpperCase());
    if (comUf) return comUf;
    return IDX_ROTA_CIDADE.get(chave) || null;
  }
  // rota do cliente: a cadastrada à mão manda; senão vale a da cidade dele
  function rotaDoCliente(c) {
    if (!c) return null;
    if (c.rota && ROTAS_NOMES.indexOf(c.rota) >= 0) return c.rota;
    return rotaDaCidade(c.cidade, c.uf);
  }
  // cidades de uma rota, para montar listas e filtros
  function cidadesDaRota(nome) {
    const r = ROTAS.find(x => x.nome === nome);
    if (!r) return [];
    return r.cidades.map(c => String(c).split('|')[0]);
  }

  const REGIOES = [
    { nome: 'Passo Fundo', lat: -28.2622, lng: -52.4083 },
    { nome: 'Santa Rosa', lat: -27.8702, lng: -54.4796 },
    { nome: 'Chapecó', lat: -27.0964, lng: -52.6183 },
    { nome: 'Joaçaba', lat: -27.1720, lng: -51.5106 },
    { nome: 'Erechim', lat: -27.6339, lng: -52.2697 },
    { nome: 'Frederico Westphalen', lat: -27.3586, lng: -53.3958 },
    { nome: 'São Miguel do Oeste', lat: -26.7242, lng: -53.5163 }
  ];
  // região = centro mais próximo; muito longe de todos (> limiteKm) = 'Fora de rota'
  // (redes/CDs de outros estados ficam no sistema mas fora do roteiro de visitas)
  function regiaoDoCliente(c, limiteKm) {
    limiteKm = limiteKm || 150;
    if (!c || c.lat == null || c.lng == null) return null;
    let melhor = null, dist = Infinity;
    for (const r of REGIOES) {
      const d = haversineKm(c, r);
      if (d < dist) { dist = d; melhor = r.nome; }
    }
    return dist <= limiteKm ? melhor : 'Fora de rota';
  }

  // Planejador: percorre as regiões da mais urgente para a menos, preenchendo
  // dias úteis (porDia clientes/dia, agrupados por proximidade dentro da região).
  // Vencimento conta da ÚLTIMA VISITA (não do último pedido).
  // Preferências do vendedor autônomo:
  //   diasTrabalho: dias da semana que ele trabalha (1=Seg..5=Sex; padrão todos)
  //   diaPertoBase: dia reservado para a região da base (ex.: 5 = sexta em Passo Fundo)
  //   baseCoord: {lat,lng} da base do vendedor (define a região "de casa")
  // Devolve atribuições {id, data, regiao, semana, dia} limitadas ao ciclo de 7 semanas.
  //   regiaoPrioritaria: região escolhida pelo vendedor para começar o roteiro
  //     (o sistema recomenda a mais urgente, mas quem decide é a pessoa)
  function planejarPorRegioes({ clientes, hoje, cicloInicio, porDia, horizonteDias,
    diasTrabalho, diaPertoBase, baseCoord, regiaoPrioritaria }) {
    porDia = porDia || 6; horizonteDias = horizonteDias || 45;
    const trabalha = (diasTrabalho && diasTrabalho.length) ? diasTrabalho : [1, 2, 3, 4, 5];
    const regiaoBase = (diaPertoBase && baseCoord) ? regiaoDoCliente(baseCoord, 1e9) : null;
    const due = (c) => {
      const base = c.ultima_visita_em || c.ultimo_pedido_em;
      if (!base) return new Date(hoje + 'T12:00:00');
      const d = new Date(base + 'T12:00:00');
      d.setDate(d.getDate() + cicloDoCliente(c));
      return d;
    };
    const hojeD = new Date(hoje + 'T12:00:00');
    const fim = new Date(hojeD); fim.setDate(fim.getDate() + horizonteDias);
    const eleg = clientes
      .filter(c => c.lat != null && (c.regiao || regiaoDoCliente(c)) !== 'Fora de rota')
      .map(c => ({ c, due: due(c), regiao: c.regiao || regiaoDoCliente(c) }))
      .filter(x => x.regiao && x.due <= fim);
    const porRegiao = {};
    for (const x of eleg) (porRegiao[x.regiao] = porRegiao[x.regiao] || []).push(x);
    for (const r of Object.keys(porRegiao))
      porRegiao[r] = porRegiao[r].sort((a, b) => a.due - b.due).map(x => x.c);
    const regioes = Object.keys(porRegiao).sort((a, b) => {
      const dueMin = (r) => Math.min.apply(null, (porRegiao[r].length ? porRegiao[r] : [null])
        .map(c => c ? +due(c) : Infinity));
      return dueMin(a) - dueMin(b);
    });
    // dias úteis (respeitando os dias de trabalho) — máx. 34 sem repetir o ciclo
    const slots = [];
    const d = new Date(hojeD); d.setDate(d.getDate() + 1);
    let vistos = 0;
    while (slots.length < 34 && vistos < 60) {
      const dw = d.getDay();
      if (dw >= 1 && dw <= 5) {
        vistos++;
        if (trabalha.includes(dw)) slots.push({ data: d.toISOString().slice(0, 10), dw });
      }
      d.setDate(d.getDate() + 1);
    }
    const montarGrupo = (fila) => {
      const grupo = [fila.shift()];
      while (grupo.length < porDia && fila.length) {
        const cx = {
          lat: grupo.reduce((s, g) => s + g.lat, 0) / grupo.length,
          lng: grupo.reduce((s, g) => s + g.lng, 0) / grupo.length
        };
        let melhor = 0, md = Infinity;
        for (let i = 0; i < fila.length; i++) {
          const dd = haversineKm(cx, fila[i]);
          if (dd < md) { md = dd; melhor = i; }
        }
        grupo.push(fila.splice(melhor, 1)[0]);
      }
      return grupo;
    };
    // a fila da região da base fica RESERVADA para os dias "perto de casa";
    // só o excedente (que não cabe nesses dias) entra na rotação normal, no fim
    let filaBase = null;
    if (regiaoBase && porRegiao[regiaoBase] && porRegiao[regiaoBase].length) {
      const capacidadeBase = slots.filter(s => s.dw === diaPertoBase).length * porDia;
      filaBase = porRegiao[regiaoBase].slice(0, capacidadeBase);
      porRegiao[regiaoBase] = porRegiao[regiaoBase].slice(capacidadeBase);
    }
    let ordem = regiaoBase
      ? regioes.filter(r => r !== regiaoBase).concat(porRegiao[regiaoBase] && porRegiao[regiaoBase].length ? [regiaoBase] : [])
      : regioes;
    // região escolhida pelo vendedor vai para a frente da rotação
    if (regiaoPrioritaria && ordem.includes(regiaoPrioritaria))
      ordem = [regiaoPrioritaria].concat(ordem.filter(r => r !== regiaoPrioritaria));
    const atribuicoes = [];
    let ri = 0, dias = 0;
    const filaDe = (reg) => porRegiao[reg] || [];
    for (const slot of slots) {
      let reg = null, fila = null;
      // dia perto de casa: puxa da fila reservada da base
      if (filaBase && slot.dw === diaPertoBase && filaBase.length) { reg = regiaoBase; fila = filaBase; }
      else {
        while (ri < ordem.length && !filaDe(ordem[ri]).length) ri++;
        if (ri < ordem.length) { reg = ordem[ri]; fila = porRegiao[reg]; }
        else if (filaBase && filaBase.length) continue; // a base espera o dia perto de casa
        else break;
      }
      if (!reg || !fila.length) continue;
      const grupo = montarGrupo(fila);
      const ciclo = cicloDoDia(slot.data, cicloInicio);
      for (const c of grupo)
        atribuicoes.push({ id: c.id, data: slot.data, regiao: reg,
          semana: ciclo.semana, dia: DIAS_SEMANA[ciclo.diaSemana] });
      dias++;
    }
    return { atribuicoes, regioes, elegiveis: eleg.length, dias,
      semDia: eleg.length - atribuicoes.length };
  }

  // ---------- Feriados ----------
  // Dia útil = segunda a sexta QUE NÃO SEJA FERIADO. Feriado em dia útil não
  // pode entrar na conta da meta: ninguém vende naquele dia.
  //
  // Aqui entram só os feriados NACIONAIS. Carnaval, Corpus Christi e a quarta
  // de cinzas são PONTO FACULTATIVO, não feriado nacional — quem quiser tratar
  // como folga cadastra em Admin → Feriados, junto com os estaduais e os
  // municipais. Assim o calendário se mantém sem mexer no código.
  //
  // A data da Paixão de Cristo muda todo ano (é a sexta antes da Páscoa), então
  // ela é CALCULADA — o app continua certo em 2027, 2028 e nos anos seguintes.
  function domingoDePascoa(ano) {
    const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
    const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mes = Math.floor((h + l - 7 * m + 114) / 31);
    const dia = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(Date.UTC(ano, mes - 1, dia));
  }
  function feriadosNacionais(ano) {
    ano = Number(ano);
    const dois = (n) => String(n).padStart(2, '0');
    const isoDe = (d) => d.getUTCFullYear() + '-' + dois(d.getUTCMonth() + 1) + '-' + dois(d.getUTCDate());
    const pascoa = domingoDePascoa(ano);
    const sextaSanta = new Date(pascoa.getTime() - 2 * 86400000);
    return [
      ano + '-01-01',        // Confraternização Universal
      isoDe(sextaSanta),     // Paixão de Cristo (sexta-feira santa)
      ano + '-04-21',        // Tiradentes
      ano + '-05-01',        // Dia do Trabalho
      ano + '-09-07',        // Independência
      ano + '-10-12',        // Nossa Senhora Aparecida
      ano + '-11-02',        // Finados
      ano + '-11-15',        // Proclamação da República
      ano + '-11-20',        // Zumbi e Consciência Negra
      ano + '-12-25'         // Natal
    ];
  }
  // aceita Set, lista de datas ISO ou lista de objetos {data: 'aaaa-mm-dd'}
  function setFeriados(extras) {
    if (extras instanceof Set) return extras;
    const s = new Set();
    for (const f of (extras || [])) {
      const iso = typeof f === 'string' ? f : (f && (f.data || f.data_feriado));
      if (iso) s.add(String(iso).slice(0, 10));
    }
    return s;
  }
  // todos os feriados que valem num ano: os nacionais + os cadastrados no app
  function feriadosDoAno(ano, extras) {
    const s = setFeriados(extras);
    for (const f of feriadosNacionais(ano)) s.add(f);
    return s;
  }
  const dois = (n) => String(n).padStart(2, '0');
  const isoDia = (a, m, d) => a + '-' + dois(m) + '-' + dois(d);
  function ehDiaUtil(a, m, d, fer) {
    const dw = new Date(a, m - 1, d).getDay();
    if (dw < 1 || dw > 5) return false;
    return !(fer && fer.has(isoDia(a, m, d)));
  }

  // ---------- Metas (mês → dia útil, % batida e projeção de ritmo) ----------
  // `feriados` é opcional em todas: sem ele a conta é só segunda a sexta,
  // exatamente como era antes.
  function diasUteisDoMes(mesISO, feriados) {
    const [a, m] = mesISO.split('-').map(Number);
    const fer = feriadosDoAno(a, feriados);
    const ultimo = new Date(a, m, 0).getDate();
    let n = 0;
    for (let i = 1; i <= ultimo; i++) if (ehDiaUtil(a, m, i, fer)) n++;
    return n;
  }
  // dias úteis do mês decorridos até o dia (inclusive)
  function diasUteisAte(diaISO, feriados) {
    const [a, m, dd] = diaISO.split('-').map(Number);
    const fer = feriadosDoAno(a, feriados);
    let n = 0;
    for (let i = 1; i <= dd; i++) if (ehDiaUtil(a, m, i, fer)) n++;
    return n;
  }
  // dias úteis que ainda restam no mês CONTANDO o dia de hoje
  // (se hoje é sábado, domingo ou feriado, sobram só os úteis daqui pra frente)
  function diasUteisRestantes(diaISO, feriados) {
    const [a, m, dd] = diaISO.split('-').map(Number);
    const fer = feriadosDoAno(a, feriados);
    const ultimo = new Date(a, m, 0).getDate();
    let n = 0;
    for (let i = dd; i <= ultimo; i++) if (ehDiaUtil(a, m, i, fer)) n++;
    return n;
  }
  // próximo dia ÚTIL depois de uma data (pula fim de semana e feriado)
  function proximoDiaUtil(diaISO, feriados) {
    const d = new Date(diaISO + 'T12:00:00');
    for (let i = 0; i < 400; i++) {
      d.setDate(d.getDate() + 1);
      const fer = feriadosDoAno(d.getFullYear(), feriados);
      if (ehDiaUtil(d.getFullYear(), d.getMonth() + 1, d.getDate(), fer))
        return isoDia(d.getFullYear(), d.getMonth() + 1, d.getDate());
    }
    return diaISO;
  }

  // ---------- Meta do dia CONGELADA ----------
  // O alvo do dia é calculado com o que estava vendido ATÉ O DIA ANTERIOR, e
  // nunca com as vendas de hoje. É isso que faz a meta NÃO MUDAR durante o dia:
  // vender mais não derruba o alvo, vender menos não o levanta. O vendedor
  // começa o dia sabendo o número e ele continua o mesmo até a virada.
  //
  // Na virada o cálculo se refaz sozinho: o que sobrou (ou faltou) do dia
  // anterior já está dentro do "vendido até ontem", então o excedente baixa a
  // necessidade dos próximos dias e a falta sobe — sempre só no PRÓXIMO dia útil.
  //
  //   metaDia = (metaMes − vendidoAteOntem) ÷ dias úteis restantes (contando hoje)
  //
  // Meta do mês já batida → alvo R$ 0,00. Nunca devolve número negativo.
  function metaDoDia({ metaMes, vendidoAteOntem, hoje, feriados, metaDiaManual }) {
    metaMes = Number(metaMes) || 0;
    vendidoAteOntem = Math.max(0, Number(vendidoAteOntem) || 0);
    const uteisRestantes = diasUteisRestantes(hoje, feriados);
    const faltaMes = round2(Math.max(0, metaMes - vendidoAteOntem));
    const manual = Number(metaDiaManual) > 0;
    const metaDia = manual ? round2(Number(metaDiaManual))
      : (faltaMes <= 0 ? 0
        : (uteisRestantes > 0 ? round2(faltaMes / uteisRestantes) : faltaMes));
    return { metaDia, uteisRestantes, faltaMes, manual, mesBatidoAntesDeHoje: faltaMes <= 0 };
  }

  // ---------- Painel da meta da EQUIPE ----------
  // A meta é UMA SÓ e as vendas dos dois vendedores somam nela. Se o Gustavo
  // vende 5.000 e o Denilson 3.000, a equipe vendeu 8.000 e é esse número que
  // abate a meta do mês E a meta do dia. Não existem duas metas diárias.
  //   metaDiaFixada: o alvo já congelado para a data (quando houver)
  function metaEquipe({ metaMes, vendidoMes, vendidoHoje, vendidoAteOntem,
    hoje, feriados, metaDiaFixada, metaDiaManual }) {
    metaMes = Number(metaMes) || 0;
    vendidoMes = round2(Number(vendidoMes) || 0);
    vendidoHoje = round2(Number(vendidoHoje) || 0);
    const base = (vendidoAteOntem == null) ? round2(vendidoMes - vendidoHoje) : vendidoAteOntem;
    const d = metaDoDia({ metaMes, vendidoAteOntem: base, hoje, feriados, metaDiaManual });
    const metaDia = (metaDiaFixada != null && metaDiaFixada !== '')
      ? round2(Math.max(0, Number(metaDiaFixada))) : d.metaDia;
    const faltaMes = round2(Math.max(0, metaMes - vendidoMes));
    const faltaHoje = round2(Math.max(0, metaDia - vendidoHoje));
    return {
      metaMes, vendidoMes, faltaMes,
      pctMes: metaMes > 0 ? round2(vendidoMes / metaMes * 100) : 0,
      metaDia, vendidoHoje, faltaHoje,
      excedenteHoje: round2(Math.max(0, vendidoHoje - metaDia)),
      pctDia: metaDia > 0 ? round2(vendidoHoje / metaDia * 100) : (vendidoHoje > 0 ? 100 : 0),
      uteisRestantes: d.uteisRestantes,
      batidaMes: metaMes > 0 && vendidoMes >= metaMes,
      batidaHoje: metaDia > 0 ? vendidoHoje >= metaDia : true,
      vendidoAteOntem: base
    };
  }

  // Meta do dia DINÂMICA: o que falta para a meta do mês dividido pelos dias
  // úteis que ainda restam (contando hoje). Vendeu bem hoje? amanhã a meta cai.
  // Ficou devendo? a meta dos dias seguintes sobe sozinha.
  function metaDinamica({ metaMes, vendidoMes, vendidoHoje, hoje, metaDiaManual, feriados }) {
    metaMes = Number(metaMes) || 0;
    vendidoMes = Number(vendidoMes) || 0;
    vendidoHoje = Number(vendidoHoje) || 0;
    const uteisRestantes = diasUteisRestantes(hoje, feriados);
    const faltaMes = round2(Math.max(0, metaMes - vendidoMes));
    // meta de hoje: manual (se o gestor fixou) ou o que falta ÷ dias úteis restantes
    const metaDia = (Number(metaDiaManual) > 0) ? round2(Number(metaDiaManual))
      : (uteisRestantes > 0 ? round2(faltaMes / uteisRestantes) : faltaMes);
    const faltaHoje = round2(Math.max(0, metaDia - vendidoHoje));
    const pctMes = metaMes > 0 ? round2(vendidoMes / metaMes * 100) : 0;
    const pctDia = metaDia > 0 ? round2(vendidoHoje / metaDia * 100) : 0;
    return { uteisRestantes, faltaMes, metaDia, faltaHoje, pctMes, pctDia,
      batidaMes: metaMes > 0 && vendidoMes >= metaMes,
      batidaHoje: metaDia > 0 && vendidoHoje >= metaDia };
  }

  function calcMeta({ metaMes, hoje, vendidoMes, metaDiaManual, feriados }) {
    const uteisTotal = diasUteisDoMes(hoje.slice(0, 7), feriados);
    const uteisDecorridos = Math.max(1, diasUteisAte(hoje, feriados));
    const uteisRestantes = diasUteisRestantes(hoje, feriados);
    // a meta do dia é dinâmica: o que falta ÷ dias úteis que sobraram
    const faltaMes = round2(Math.max(0, (metaMes || 0) - vendidoMes));
    const metaDia = (metaDiaManual > 0) ? metaDiaManual
      : (uteisRestantes > 0 ? round2(faltaMes / uteisRestantes) : faltaMes);
    const pct = metaMes > 0 ? round2(vendidoMes / metaMes * 100) : 0;
    const ritmoDia = round2(vendidoMes / uteisDecorridos);
    const projecao = round2(ritmoDia * uteisTotal);
    const projecaoPct = metaMes > 0 ? round2(projecao / metaMes * 100) : 0;
    return { uteisTotal, uteisDecorridos, uteisRestantes, faltaMes,
      metaDia, pct, ritmoDia, projecao, projecaoPct };
  }

  // ---------- Rede do cliente (para relatórios por rede) ----------
  function redeDoCliente(c) {
    if (c && c.rede) return c.rede;
    const n = String((c && c.nome) || '');
    const padroes = [
      [/clamed/i, 'Clamed'], [/agafarma/i, 'Agafarma'], [/s[ãa]o rafael/i, 'São Rafael'],
      [/asfar/i, 'Asfar'], [/fz\s*farma/i, 'FZ Farma'], [/farm[áa]cias?\s+erechim/i, 'Rede Erechim'],
      [/vida farm/i, 'Vida Farmácias'], [/associada/i, 'Associadas']
    ];
    for (const [re, nome] of padroes) if (re.test(n)) return nome;
    const m = n.match(/rede\s+([A-Za-zÀ-ú0-9&.]+)/i);
    if (m) return 'Rede ' + m[1];
    return 'Independente';
  }

  // ---------- CSV ----------
  function parseCSV(texto) {
    const sep = (texto.split('\n')[0].match(/;/g) || []).length >=
                (texto.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    const linhas = [];
    let campo = '', linha = [], aspas = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (aspas) {
        if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else aspas = false; }
        else campo += c;
      } else if (c === '"') aspas = true;
      else if (c === sep) { linha.push(campo); campo = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && texto[i + 1] === '\n') i++;
        linha.push(campo); campo = '';
        if (linha.some(x => x.trim() !== '')) linhas.push(linha);
        linha = [];
      } else campo += c;
    }
    if (campo !== '' || linha.length) { linha.push(campo); if (linha.some(x => x.trim() !== '')) linhas.push(linha); }
    return linhas;
  }

  function toCSV(linhas) {
    return linhas.map(l => l.map(v => {
      v = v == null ? '' : String(v);
      return /[";\n,]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    }).join(';')).join('\r\n');
  }

  // ── tabela de preço permitida por cliente ────────────────────────────────
  // 'ambas' (padrão) deixa o vendedor escolher entre TODAS as tabelas;
  // 'simples', 'lucro' ou 'saojoao' travam o cliente numa tabela só.
  const TABELAS_PERMITIDAS = [
    ['ambas', 'Todas — o vendedor escolhe (padrão)'],
    ['simples', 'Somente Tabela Simples'],
    ['lucro', 'Somente Lucro Presumido'],
    ['saojoao', 'Somente Tabela São João']
  ];
  const NOME_TABELA = {
    simples: 'Tabela Simples', lucro: 'Lucro Presumido', saojoao: 'Tabela São João'
  };
  const TABELAS = ['simples', 'lucro', 'saojoao'];
  const nomeTabela = (t) => NOME_TABELA[t] || NOME_TABELA.simples;

  // ── Tabela São João ──────────────────────────────────────────────────────
  // Tabela especial, com preço próprio e SÓ DOIS produtos: Brag e BRP. Nenhum
  // outro produto aparece quando ela está selecionada — quem garante isso é o
  // precoNaTabela devolvendo null para os demais.
  // O preço pode ser trocado por produto em Admin → Produtos (campo
  // preco_saojoao); sem isso valem os valores combinados aqui.
  const PRECOS_SAO_JOAO = { BRAG: 11.85, BRP: 9.21 };
  // sigla do produto = o que vem entre parênteses no começo do nome
  // ('(BRAG) BRINCO ARGOLINHA' → 'BRAG')
  function siglaProduto(produto) {
    const m = String((produto && produto.nome) || '').match(/^\s*\(([^)]+)\)/);
    return m ? m[1].trim().toUpperCase() : '';
  }
  // preço do produto NA TABELA do pedido. null = produto não existe na tabela.
  function precoNaTabela(produto, tabela) {
    if (!produto) return null;
    if (tabela === 'saojoao') {
      if (produto.preco_saojoao != null && produto.preco_saojoao !== '')
        return Number(produto.preco_saojoao);
      const p = PRECOS_SAO_JOAO[siglaProduto(produto)];
      return p == null ? null : p;
    }
    if (tabela === 'lucro') return produto.preco_lucro;
    return produto.preco_simples;
  }
  const produtoNaTabela = (produto, tabela) => precoNaTabela(produto, tabela) != null;
  // catálogo da tabela: só os produtos que têm preço nela
  function produtosDaTabela(produtos, tabela) {
    return (produtos || []).filter(p => produtoNaTabela(p, tabela));
  }

  // ---------- ordem oficial do catálogo ----------
  // O vendedor confere as placas sempre na mesma sequência. Esta lista manda
  // na tela do pedido, na ficha do cliente, no talão em PDF e no cupom — para
  // o papel sair na mesma ordem em que ele anda pela gôndola.
  const ORDEM_PRODUTOS = [
    '(BRAG) BRINCO ARGOLINHA',
    '(BRP) BRINCO PEQUENO CLASSIC',
    '(PONTO DE LUZ) PONTO DE LUZ ZIRCÔNIA',
    '(LUXO) LUXO DOURADO',
    '(LUXO) LUXO PRATA',
    '(PARIS) GARGANTILHA PARIS',
    '(PULA) PULSEIRA ADULTA',
    '(PUL) PULSEIRA INFANTIL',
    '(NEW YORK) GARGANTILHA NEW YORK',
    '(ANEL) ANEL REGULÁVEL',
    '(GIFT) GIFT COLLECTION'
  ];

  // ── produtos que vêm em DISPLAY, e não em placa ──
  // O GIFT COLLECTION é o primeiro: no balcão ele é um display de 27 (P) ou
  // 45 (G) peças. Muda SÓ a palavra na tela, no PDF e no cupom — a conta das
  // unidades, do devolvido e do valor é exatamente a mesma da placa.
  const PRODUTOS_DISPLAY = ['(GIFT) GIFT COLLECTION'];
  function ehDisplay(produto) {
    if (!produto) return false;
    if (produto.suporte) return String(produto.suporte).toLowerCase() === 'display';
    return PRODUTOS_DISPLAY.indexOf(String(produto.nome || '')) >= 0;
  }
  // rotuloSuporte(p) → 'Placa' | 'Display' · plural → 'Placas' | 'Displays'
  function rotuloSuporte(produto, plural) {
    const d = ehDisplay(produto);
    return plural ? (d ? 'Displays' : 'Placas') : (d ? 'Display' : 'Placa');
  }
  // "Placas deixadas" / "Displays deixados" — o português muda com o gênero
  function rotuloDeixadas(produto) {
    return ehDisplay(produto) ? 'Displays deixados' : 'Placas deixadas';
  }
  // quem não está na lista oficial vai depois, em ordem alfabética
  function ordemProduto(produto) {
    const i = ORDEM_PRODUTOS.indexOf((produto && produto.nome) || '');
    return i < 0 ? ORDEM_PRODUTOS.length : i;
  }
  // Dentro do mesmo produto a placa PEQUENA vem antes da GRANDE (P → G → avulso),
  // que é a ordem em que a mercadoria é conferida no balcão.
  const ORDEM_TAMANHO = { P: 0, G: 1, AV: 2 };
  function ordenarProdutos(lista) {
    return lista.slice().sort((a, b) => {
      const d = ordemProduto(a) - ordemProduto(b);
      if (d) return d;
      return String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR');
    });
  }
  // ordena os ITENS de um pedido: produto na ordem oficial, placa P antes da G
  function ordenarItens(itens, produtoDe) {
    const prod = produtoDe || (() => ({}));
    return itens.slice().sort((a, b) => {
      const pa = prod(a.produto_id) || {}, pb = prod(b.produto_id) || {};
      const d = ordemProduto(pa) - ordemProduto(pb);
      if (d) return d;
      const na = String(pa.nome || '').localeCompare(String(pb.nome || ''), 'pt-BR');
      if (na) return na;
      const ta = ORDEM_TAMANHO[a.tamanho] ?? 9, tb = ORDEM_TAMANHO[b.tamanho] ?? 9;
      return ta - tb;
    });
  }

  function tabelaPermitida(cliente) {
    const v = cliente && cliente.tabela_permitida;
    return TABELAS.indexOf(v) >= 0 ? v : 'ambas';
  }

  // lista de tabelas que o vendedor pode usar neste cliente
  function tabelasDoCliente(cliente) {
    const v = tabelaPermitida(cliente);
    return v === 'ambas' ? TABELAS.slice() : [v];
  }

  const api = {
    TABELAS_PERMITIDAS, NOME_TABELA, TABELAS, nomeTabela, tabelaPermitida, tabelasDoCliente,
    PRECOS_SAO_JOAO, siglaProduto, precoNaTabela, produtoNaTabela, produtosDaTabela,
    PCT_SAO_JOAO,
    ORDEM_PRODUTOS, ORDEM_TAMANHO, ordemProduto, ordenarProdutos, ordenarItens,
    PRODUTOS_DISPLAY, ehDisplay, rotuloSuporte, rotuloDeixadas,
    fmtCNPJ, fmtFone, foneDoRep,
    round2, fmtMoney, fmtPct, calcItem, calcTotais, aplicarDesconto, calcComissao, cicloDoDia,
    totalPlacas, rotuloTotalPlacas,
    pctComissao, recebimentoComissao, PCT_NOVO, PCT_SIMPLES, PCT_LUCRO,
    CICLO_CLASSE, CLASSES, classeDe, cicloDaClasse, cicloDoCliente,
    POTENCIAIS, potencialCliente, nomePotencial,
    DIAS_SEMANA, normDia, mesmoDia, clienteJaComprou, classeRank,
    ticketMedio,
    haversineKm, matrizHaversine, nearestNeighbor, comprimentoRota, doisOpt,
    otimizarRota, detourInsercao, decidirPernoite, sugestaoFrequencia, classePorCiclo,
    diasUteisDoMes, diasUteisAte, diasUteisRestantes, calcMeta, metaDinamica, redeDoCliente,
    feriadosNacionais, feriadosDoAno, ehDiaUtil, proximoDiaUtil, domingoDePascoa,
    metaDoDia, metaEquipe,
    REGIOES, regiaoDoCliente, planejarPorRegioes,
    ROTAS, ROTAS_NOMES, normCidade, rotaDaCidade, rotaDoCliente, cidadesDaRota,
    sugerirMercadorias, ordenarSugestao, aplicarAjustes, totalLevar, totalLevarAvulsas,
    parseCSV, toCSV, CICLOS
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NSCalc = api;
})(typeof self !== 'undefined' ? self : globalThis);
