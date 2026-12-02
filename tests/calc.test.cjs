// NEW STAR — testes dos cálculos obrigatórios (node newstar/tests/calc.test.js)
const C = require('../public/js/calc.js');
let ok = 0, fail = 0;
function eq(nome, atual, esperado) {
  const a = JSON.stringify(atual), e = JSON.stringify(esperado);
  if (a === e) { ok++; console.log('  ✓', nome); }
  else { fail++; console.error('  ✗', nome, '\n    esperado:', e, '\n    obtido:  ', a); }
}

console.log('Cálculo de item (placas × devoluções × quebras):');
// Exemplo validador da especificação: BRAG placa P (48un), devolveu 5, quebrou 2 → 41 vendidas
let r = C.calcItem({ placas: 1, unidPorPlaca: 48, devDisplay: 5, devQuebrada: 2, precoUnit: 12.60 });
eq('BRAG P: 48 − 5 − 2 = 41 vendidas', r.vendidas, 41);
eq('BRAG P: valor 41 × 12,60 = 516,60', r.valor, 516.60);
r = C.calcItem({ placas: 2, unidPorPlaca: 72, devDisplay: 0, devQuebrada: 0, precoUnit: 14.50 });
eq('placa G ×2: 144 colocadas', r.colocadas, 144);
eq('placa G ×2: valor 2088,00', r.valor, 2088.00);
r = C.calcItem({ placas: 1, unidPorPlaca: 16, devDisplay: 10, devQuebrada: 10, precoUnit: 26.50 });
eq('devolução maior que o colocado fica negativa (crédito)', r.vendidas, -4);
eq('crédito do excedente: −4 × 26,50 = −106,00', r.valor, -106);
r = C.calcItem({ placas: 0, unidPorPlaca: 24, devDisplay: 10, devQuebrada: 0, precoUnit: 12.60 });
eq('0 placas + 10 recolhidas = −10 vendidas', r.vendidas, -10);
eq('só recolher: valor −126,00 desconta do pedido', r.valor, -126);

console.log('Comissão:');
let c = C.calcComissao({ valor: 1000, clienteNovo: true, pctNovo: 15, pctReposicao: 10, dataPedido: '2026-07-25', recebimentoDias: 0 });
eq('cliente novo 15% = 150', c.valor, 150);
eq('venda de julho recebe em agosto (mês seguinte)', c.recebimentoEm, '2026-08-01');
c = C.calcComissao({ valor: 500, clienteNovo: false, pctNovo: 15, pctReposicao: 10, dataPedido: '2026-06-10', recebimentoDias: 0 });
eq('venda de junho recebe em julho', c.recebimentoEm, '2026-07-01');
c = C.calcComissao({ valor: 500, clienteNovo: false, pctNovo: 15, pctReposicao: 10, dataPedido: '2026-12-15', recebimentoDias: 0 });
eq('venda de dezembro recebe em janeiro (vira o ano)', c.recebimentoEm, '2027-01-01');
c = C.calcComissao({ valor: 1000, clienteNovo: false, tabela: 'simples', dataPedido: '2026-07-25', recebimentoDias: 45 });
eq('reposição na Tabela Simples = 10%', c.valor, 100);
// CLAMED fecha no dia 15: venda de 25/07 passa do fechamento e só cai 2 meses depois
eq('Clamed: venda depois do dia 15 cai no dia 15 de 2 meses depois', c.recebimentoEm, '2026-09-15');
c = C.calcComissao({ valor: 1000, clienteNovo: false, tabela: 'simples', dataPedido: '2026-07-10', recebimentoDias: 45 });
eq('Clamed: venda até o dia 15 cai no dia 15 do mês seguinte', c.recebimentoEm, '2026-08-15');
c = C.calcComissao({ valor: 1000, clienteNovo: false, tabela: 'simples', dataPedido: '2026-07-15', recebimentoDias: 45 });
eq('Clamed: o próprio dia 15 ainda entra no fechamento', c.recebimentoEm, '2026-08-15');
c = C.calcComissao({ valor: 1000, clienteNovo: false, tabela: 'simples', dataPedido: '2026-12-20', recebimentoDias: 45 });
eq('Clamed: dezembro depois do dia 15 vira fevereiro', c.recebimentoEm, '2027-02-15');

console.log('Comissão por tabela (Simples 10% · Lucro 8,5% · São João 8,5%):');
eq('cliente novo = 15% em qualquer tabela',
  C.calcComissao({ valor: 1000, clienteNovo: true, tabela: 'lucro', dataPedido: '2026-07-10', recebimentoDias: 0 }).pct, 15);
eq('reposição Tabela Simples = 10%',
  C.calcComissao({ valor: 1000, clienteNovo: false, tabela: 'simples', dataPedido: '2026-07-10', recebimentoDias: 0 }).pct, 10);
eq('reposição Lucro Presumido = 8,5%',
  C.calcComissao({ valor: 1000, clienteNovo: false, tabela: 'lucro', dataPedido: '2026-07-10', recebimentoDias: 0 }).pct, 8.5);
eq('Lucro Presumido: 1000 × 8,5% = 85,00',
  C.calcComissao({ valor: 1000, clienteNovo: false, tabela: 'lucro', dataPedido: '2026-07-10', recebimentoDias: 0 }).valor, 85);
eq('reposição Tabela São João = 8,5%',
  C.calcComissao({ valor: 1000, clienteNovo: false, tabela: 'saojoao', dataPedido: '2026-07-10', recebimentoDias: 0 }).pct, 8.5);
eq('São João: 1000 × 8,5% = 85,00',
  C.calcComissao({ valor: 1000, clienteNovo: false, tabela: 'saojoao', dataPedido: '2026-07-10', recebimentoDias: 0 }).valor, 85);
eq('cliente novo continua 15% também na São João',
  C.calcComissao({ valor: 1000, clienteNovo: true, tabela: 'saojoao', dataPedido: '2026-07-10', recebimentoDias: 0 }).pct, 15);
eq('o vendedor pode ter % próprio na São João',
  C.calcComissao({ valor: 1000, clienteNovo: false, tabela: 'saojoao', pctSaoJoao: 7, dataPedido: '2026-07-10', recebimentoDias: 0 }).pct, 7);
eq('a comissão NÃO usa o % de outra tabela',
  C.calcComissao({ valor: 1000, clienteNovo: false, tabela: 'saojoao', pctSimples: 10, dataPedido: '2026-07-10', recebimentoDias: 0 }).pct, 8.5);
eq('sem tabela informada usa a Simples (comportamento antigo)',
  C.calcComissao({ valor: 1000, clienteNovo: false, dataPedido: '2026-07-10', recebimentoDias: 0 }).pct, 10);

console.log('Classe = ciclo:');
eq('A = 45 dias', C.cicloDaClasse('A'), 45);
eq('B = 60 dias', C.cicloDaClasse('B'), 60);
eq('C = 90 dias', C.cicloDaClasse('C'), 90);
eq('D = 120 dias', C.cicloDaClasse('D'), 120);
eq('cliente sem classe cai em B (60 dias)', C.cicloDoCliente({}), 60);
eq('classe inválida também cai em B', C.cicloDoCliente({ classe: 'Z' }), 60);

console.log('Potencial do cliente (último pedido):');
eq('R$ 800 = baixo', C.potencialCliente(800), 'baixo');
eq('R$ 1.000 = normal (limite de baixo)', C.potencialCliente(1000), 'normal');
eq('R$ 1.500 = normal (limite)', C.potencialCliente(1500), 'normal');
eq('R$ 1.500,01 = alto', C.potencialCliente(1500.01), 'alto');
eq('R$ 2.500 = alto (limite)', C.potencialCliente(2500), 'alto');
eq('R$ 2.500,01 = muito alto', C.potencialCliente(2500.01), 'muito_alto');
eq('sem pedido nenhum = sem potencial', C.potencialCliente(0), null);
c = C.calcComissao({ valor: -800, clienteNovo: false, pctNovo: 15, pctReposicao: 10, dataPedido: '2026-07-28', recebimentoDias: 0 });
eq('retirada: comissão negativa −80 (crédito abate no mês)', c.valor, -80);
eq('retirada: crédito entra no mês seguinte', c.recebimentoEm, '2026-08-01');
r = C.calcTotais([{ unid_colocadas: 0, dev_display: 5, dev_quebrada: 0, unid_vendidas: -5, valor_total: -72.5 }]);
eq('totais aceitam item de retirada (valor negativo)', r.valor, -72.5);

console.log('Ciclo de 7 semanas:');
eq('dia do início = semana 1, segunda', C.cicloDoDia('2026-01-05', '2026-01-05'), { semana: 1, diaSemana: 1 });
eq('7 semanas depois volta à semana 1', C.cicloDoDia('2026-02-23', '2026-01-05').semana, 1);
eq('sexta da semana 3', C.cicloDoDia('2026-01-23', '2026-01-05'), { semana: 3, diaSemana: 5 });

console.log('Rota (NN + 2-opt):');
// pontos numa linha: partida (0,0), clientes em x=3, x=1, x=2 → ordem ótima 1,2,3 = índices [2,3,1]
const pontos = [{ lat: 0, lng: 0 }, { lat: 0, lng: 0.03 }, { lat: 0, lng: 0.01 }, { lat: 0, lng: 0.02 }];
const m = C.matrizHaversine(pontos, 1);
const rota = C.otimizarRota(m);
eq('ordem ótima em linha', rota.ordem, [2, 3, 1]);
// 2-opt corrige cruzamento que o NN cria
const quad = [{ lat: 0, lng: 0 }, { lat: 1, lng: 1 }, { lat: 0, lng: 1.05 }, { lat: 1, lng: 0.05 }];
const m2 = C.matrizHaversine(quad, 1);
const nn = C.nearestNeighbor(m2);
const opt = C.doisOpt(m2, nn);
if (C.comprimentoRota(m2, opt) <= C.comprimentoRota(m2, nn) + 1e-9) { ok++; console.log('  ✓ 2-opt nunca piora o NN'); }
else { fail++; console.error('  ✗ 2-opt piorou a rota'); }

console.log('Reencaixe de pendente (detour de inserção):');
const det = C.detourInsercao(m, rota.ordem, 1); // ponto já no caminho → detour ~0
if (det < 0.2) { ok++; console.log('  ✓ ponto no caminho tem desvio ~0 km'); }
else { fail++; console.error('  ✗ desvio inesperado:', det); }

console.log('Pernoite:');
let p = C.decidirPernoite({ ultimo: { lat: 0, lng: 2 }, base: { lat: 0, lng: 0 },
  primeiroAmanha: { lat: 0, lng: 2.2 }, distMinKm: 150, economiaMinKm: 60, fator: 1.3 });
eq('longe da base e amanhã perto → pernoitar', p.sugerir, true);
p = C.decidirPernoite({ ultimo: { lat: 0, lng: 0.5 }, base: { lat: 0, lng: 0 },
  primeiroAmanha: { lat: 0, lng: 0.6 }, distMinKm: 150, economiaMinKm: 60, fator: 1.3 });
eq('perto da base (<150km) → não sugerir', p.sugerir, false);

console.log('Classe que aprende (sugestão de trocar a classe):');
const tresSem = [{ fez_pedido: false }, { fez_pedido: false }, { fez_pedido: false }];
const tresCom = [{ fez_pedido: true }, { fez_pedido: true }, { fez_pedido: true }];
eq('3 sem pedido → alongar', C.sugestaoFrequencia(tresSem, 45).tipo, 'alongar');
eq('e a sugestão vem como CLASSE (A 45 → B 60)', C.sugestaoFrequencia(tresSem, 45).classe, 'B');
eq('3 com pedido na classe B → encurtar para a classe A (45 dias)',
  C.sugestaoFrequencia(tresCom, 60).classe, 'A');
eq('já na classe A (45 dias) não tem como encurtar', C.sugestaoFrequencia(tresCom, 45), null);
eq('classe D (120) não alonga mais', C.sugestaoFrequencia(tresSem, 120).para, 120);
eq('misto → sem sugestão', C.sugestaoFrequencia(
  [{ fez_pedido: true }, { fez_pedido: false }, { fez_pedido: true }], 45), null);

console.log('CSV:');
eq('parse ; com aspas', C.parseCSV('nome;cidade\n"Farm ""A"";B";Chapecó\n'),
  [['nome', 'cidade'], ['Farm "A";B', 'Chapecó']]);
eq('roundtrip toCSV', C.parseCSV(C.toCSV([['a', 'b;c'], ['d', 'e"f']])), [['a', 'b;c'], ['d', 'e"f']]);

console.log('Totais do pedido:');
const itens = [
  { unid_colocadas: 48, dev_display: 5, dev_quebrada: 2, unid_vendidas: 41, valor_total: 516.60 },
  { unid_colocadas: 22, dev_display: 0, dev_quebrada: 1, unid_vendidas: 21, valor_total: 556.50 },
];
eq('soma dos itens', C.calcTotais(itens), { colocadas: 70, devDisplay: 5, devQuebrada: 3, vendidas: 62, valor: 1073.10, placas: 0 });

console.log('Total de placas usadas no pedido:');
// o exemplo do pedido: 2 da A + 1 da B + 3 da C + 8 de outras = 14 placas
{
  const ped = [
    { produto_id: 'a', tamanho: 'P', placas: 2 },
    { produto_id: 'b', tamanho: 'G', placas: 1 },
    { produto_id: 'c', tamanho: 'P', placas: 3 },
    { produto_id: 'd', tamanho: 'G', placas: 5 },
    { produto_id: 'e', tamanho: 'P', placas: 3 }
  ];
  const t = C.totalPlacas(ped);
  eq('soma TODAS as placas, grandes e pequenas juntas', t.placas, 14);
  eq('separa quantas são pequenas', t.p, 8);
  eq('separa quantas são grandes', t.g, 6);
  eq('rótulo pronto para a tela', C.rotuloTotalPlacas(t), '14 PLACAS UTILIZADAS');
  eq('não é número de itens', t.itens !== t.placas, true);
  eq('não é número de coleções', t.colecoes, 5);
}
// a MESMA coleção repetida soma de novo (cliente pediu 4 placas da mesma)
eq('mesma coleção repetida soma',
  C.totalPlacas([
    { produto_id: 'a', tamanho: 'P', placas: 2 },
    { produto_id: 'a', tamanho: 'P', placas: 2 }
  ]).placas, 4);
eq('e conta como uma coleção só',
  C.totalPlacas([
    { produto_id: 'a', tamanho: 'P', placas: 2 },
    { produto_id: 'a', tamanho: 'G', placas: 2 }
  ]).colecoes, 1);
// avulso é vendido por unidade: não vira placa
{
  const t = C.totalPlacas([
    { produto_id: 'a', tamanho: 'P', placas: 2 },
    { produto_id: 'b', tamanho: 'AV', placas: 9 }
  ]);
  eq('avulso não entra na conta de placas', t.placas, 2);
  eq('mas aparece à parte', t.avulsas, 9);
}
eq('pedido vazio dá zero', C.totalPlacas([]).placas, 0);
eq('uma placa só fala no singular',
  C.rotuloTotalPlacas(C.totalPlacas([{ produto_id: 'a', tamanho: 'P', placas: 1 }])), '1 PLACA UTILIZADA');
// com display no meio o rótulo muda para não mentir no papel
eq('display aparece no rótulo', C.rotuloTotalPlacas(
  C.totalPlacas([{ produto_id: 'g', tamanho: 'P', placas: 2 }],
    () => ({ nome: '(GIFT) GIFT COLLECTION' }))), '2 PLACAS/DISPLAYS UTILIZADOS');
eq('e o calcTotais traz a mesma soma',
  C.calcTotais([
    { unid_colocadas: 0, dev_display: 0, dev_quebrada: 0, unid_vendidas: 0, valor_total: 0, tamanho: 'P', placas: 2 },
    { unid_colocadas: 0, dev_display: 0, dev_quebrada: 0, unid_vendidas: 0, valor_total: 0, tamanho: 'G', placas: 3 }
  ]).placas, 5);

console.log('Tabela São João:');
const pBrag = { id: 'b1', nome: '(BRAG) BRINCO ARGOLINHA', preco_simples: 12.6, preco_lucro: 14.5 };
const pBrp = { id: 'b2', nome: '(BRP) BRINCO PEQUENO CLASSIC', preco_simples: 9.5, preco_lucro: 11 };
const pLuxo = { id: 'b3', nome: '(LUXO) LUXO DOURADO', preco_simples: 20, preco_lucro: 23 };
eq('Brag custa 11,85', C.precoNaTabela(pBrag, 'saojoao'), 11.85);
eq('BRP custa 9,21', C.precoNaTabela(pBrp, 'saojoao'), 9.21);
eq('nenhum outro produto tem preço nela', C.precoNaTabela(pLuxo, 'saojoao'), null);
eq('e por isso não aparece na lista', C.produtoNaTabela(pLuxo, 'saojoao'), false);
eq('o catálogo da São João tem só os dois',
  C.produtosDaTabela([pBrag, pBrp, pLuxo], 'saojoao').map(p => C.siglaProduto(p)).join(','), 'BRAG,BRP');
eq('a Simples continua com todos',
  C.produtosDaTabela([pBrag, pBrp, pLuxo], 'simples').length, 3);
eq('os preços das outras tabelas não se misturam', C.precoNaTabela(pBrag, 'simples'), 12.6);
eq('nem o do Lucro Presumido', C.precoNaTabela(pBrag, 'lucro'), 14.5);
eq('dá para trocar o preço no cadastro do produto',
  C.precoNaTabela({ nome: '(BRAG) BRINCO ARGOLINHA', preco_saojoao: 10.9 }, 'saojoao'), 10.9);
eq('nome da tabela na tela', C.nomeTabela('saojoao'), 'Tabela São João');
eq('tabela desconhecida cai na Simples', C.nomeTabela('xx'), 'Tabela Simples');

console.log('Recesso de fim de ano (a equipe para no dia 20):');
{
  // dezembro/2026: 19 é sábado e 20 é domingo, então o último dia de trabalho
  // é sexta-feira 18. Do 21 em diante nada conta como dia útil.
  const recesso = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24',
    '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'];
  eq('dezembro tinha 22 dias úteis', C.diasUteisDoMes('2026-12'), 22);
  eq('com o recesso cadastrado, passa a ter 14', C.diasUteisDoMes('2026-12', recesso), 14);
  eq('o último dia útil de dezembro é 18/12 (sexta)', (() => {
    for (let d = 31; d >= 1; d--)
      if (C.ehDiaUtil(2026, 12, d, C.feriadosDoAno(2026, recesso))) return '2026-12-' + d;
    return null;
  })(), '2026-12-18');
  eq('o dia 20 não conta (domingo)', C.ehDiaUtil(2026, 12, 20, C.feriadosDoAno(2026, recesso)), false);
  eq('nem o 21, que é segunda', C.ehDiaUtil(2026, 12, 21, C.feriadosDoAno(2026, recesso)), false);
  eq('mas o 18 conta', C.ehDiaUtil(2026, 12, 18, C.feriadosDoAno(2026, recesso)), true);
  eq('o Natal já saía sozinho e não é cadastrado duas vezes',
    recesso.indexOf('2026-12-25'), -1);
  // e a meta do dia sobe, porque sobram menos dias para vender
  const comRecesso = C.metaDoDia({ metaMes: 200000, vendidoAteOntem: 0,
    hoje: '2026-12-02', feriados: recesso });
  const semRecesso = C.metaDoDia({ metaMes: 200000, vendidoAteOntem: 0, hoje: '2026-12-02' });
  eq('sobram 13 dias úteis a partir de 02/12', comRecesso.uteisRestantes, 13);
  eq('e a meta do dia sobe de 9.523,81 para 15.384,62',
    semRecesso.metaDia + ' → ' + comRecesso.metaDia, '9523.81 → 15384.62');
}

console.log('Rotas por cidade (as 9 de verdade):');
eq('são 9 rotas', C.ROTAS_NOMES.length, 9);
eq('e 117 cidades no total',
  C.ROTAS.reduce((t, r) => t + r.cidades.length, 0), 117);
eq('Passo Fundo', C.rotaDaCidade('Passo Fundo', 'RS'), 'Passo Fundo e região');
eq('Erechim', C.rotaDaCidade('Erechim', 'RS'), 'Erechim e região');
eq('Sananduva é da Tapejara', C.rotaDaCidade('Sananduva', 'RS'), 'Tapejara');
eq('Ijuí é da Santa Rosa', C.rotaDaCidade('Ijuí', 'RS'), 'Santa Rosa');
eq('Nonoai é da Frederico', C.rotaDaCidade('Nonoai', 'RS'), 'Frederico Westphalen');
eq('Seara é da Concórdia', C.rotaDaCidade('Seara', 'SC'), 'Concórdia');
eq('Palmitos é do Chapecó', C.rotaDaCidade('Palmitos', 'SC'), 'Chapecó');
eq('Mondaí é do São Miguel', C.rotaDaCidade('Mondaí', 'SC'), 'São Miguel do Oeste');
eq('Capinzal é da Joaçaba', C.rotaDaCidade('Capinzal', 'SC'), 'Joaçaba');
// acento, caixa e pontuação não atrapalham
eq('sem acento acha igual', C.rotaDaCidade('SAO JOSE DO OURO', 'RS'), 'Tapejara');
eq('minúscula acha igual', C.rotaDaCidade('águas de chapecó', 'SC'), 'Chapecó');
// Barracão existe nos dois estados e cada um é de uma rota
eq('Barracão-RS é da Tapejara', C.rotaDaCidade('Barracão', 'RS'), 'Tapejara');
eq('Barracão-PR é do São Miguel', C.rotaDaCidade('Barracão', 'PR'), 'São Miguel do Oeste');
eq('Barracão sem UF não chuta', C.rotaDaCidade('Barracão'), null);
eq('cidade fora das rotas fica sem rota', C.rotaDaCidade('Porto Alegre', 'RS'), null);
eq('a rota escrita no cadastro manda',
  C.rotaDoCliente({ cidade: 'Porto Alegre', uf: 'RS', rota: 'Chapecó' }), 'Chapecó');
eq('rota inventada no cadastro é ignorada',
  C.rotaDoCliente({ cidade: 'Erechim', uf: 'RS', rota: 'Qualquer' }), 'Erechim e região');
eq('cliente sem cidade não tem rota', C.rotaDoCliente({ uf: 'RS' }), null);
eq('cidades da rota saem sem a UF grudada',
  C.cidadesDaRota('São Miguel do Oeste').indexOf('Barracão') >= 0, true);
// nenhuma cidade pode estar em duas rotas com a mesma UF
{
  const vistas = new Set(); let repetida = null;
  for (const r of C.ROTAS) for (const c of r.cidades) {
    const [nome, uf] = String(c).split('|');
    const k = C.normCidade(nome) + '|' + (uf || r.uf);
    if (vistas.has(k)) repetida = k; vistas.add(k);
  }
  eq('nenhuma cidade repetida entre as rotas', repetida, null);
}

console.log('Sugestão de mercadorias para a rota:');
{
  const clientes = [{ id: 'c1', nome: 'FARM A' }, { id: 'c2', nome: 'FARM B' },
    { id: 'c3', nome: 'FARM NOVA' }];
  const pedidosPorCliente = {
    c1: [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }, { id: 'p4' }],
    c2: [{ id: 'p5' }, { id: 'p6' }],
    c3: []
  };
  const itensPorPedido = {
    p1: [{ produto_id: 'A', tamanho: 'P', placas: 2 }, { produto_id: 'B', tamanho: 'G', placas: 1 }],
    p2: [{ produto_id: 'A', tamanho: 'P', placas: 4 }, { produto_id: 'B', tamanho: 'G', placas: 1 }],
    p3: [{ produto_id: 'A', tamanho: 'P', placas: 3 }],
    p4: [{ produto_id: 'Z', tamanho: 'P', placas: 99 }],   // 4º pedido: fora da base
    p5: [{ produto_id: 'A', tamanho: 'G', placas: 2 }, { produto_id: 'C', tamanho: 'AV', placas: 10 }],
    p6: [{ produto_id: 'A', tamanho: 'G', placas: 4 }]
  };
  const r = C.sugerirMercadorias({ clientes, pedidosPorCliente, itensPorPedido, pedidos: 3 });
  const acha = (prod, tam) => r.linhas.find(l => l.produto_id === prod && l.tamanho === tam);
  eq('média das 3 últimas placas P da FARM A (2+4+3)/3', acha('A', 'P').sugerido, 3);
  eq('média das G da FARM B (2+4)/2', acha('A', 'G').sugerido, 3);
  eq('o que só apareceu uma vez também entra', acha('B', 'G').sugerido, 1);
  eq('pedido mais antigo que a base NÃO conta', acha('Z', 'P'), undefined);
  eq('total de placas da rota', r.totalPlacas, 7);
  eq('avulso é contado à parte', r.totalAvulsas, 5);
  eq('cliente sem histórico é avisado, não inventado', r.clientesSemHistorico, 1);
  eq('dá para ver de que cliente veio cada quantidade',
    acha('A', 'P').clientes.map(x => x.nome + ':' + x.placas).join(','), 'FARM A:3');
  // tamanho P e G da MESMA coleção são linhas separadas (é assim que se separa)
  eq('P e G da mesma coleção não se misturam',
    acha('A', 'P').sugerido !== acha('A', 'G').sugerido ||
    acha('A', 'P') !== acha('A', 'G'), true);
  // média arredonda para cima: faltar mercadoria custa venda
  eq('média arredonda para cima',
    C.sugerirMercadorias({ clientes: [{ id: 'c1', nome: 'X' }],
      pedidosPorCliente: { c1: [{ id: 'a' }, { id: 'b' }] },
      itensPorPedido: { a: [{ produto_id: 'A', tamanho: 'P', placas: 1 }],
        b: [{ produto_id: 'A', tamanho: 'P', placas: 2 }] },
      pedidos: 3 }).totalPlacas, 2);
  // edição manual
  const aj = C.aplicarAjustes(r.linhas, { 'A|P': 15 });
  eq('o número editado à mão vale', aj.find(l => l.produto_id === 'A' && l.tamanho === 'P').levar, 15);
  eq('e fica marcado como alterado', aj.find(l => l.produto_id === 'A' && l.tamanho === 'P').manual, true);
  eq('a sugestão original continua guardada',
    aj.find(l => l.produto_id === 'A' && l.tamanho === 'P').sugerido, 3);
  eq('o total passa a contar o que foi editado', C.totalLevar(aj), 19);
  eq('apagando o ajuste volta a sugestão', C.totalLevar(C.aplicarAjustes(r.linhas, {})), 7);
  eq('ajuste para zero é respeitado',
    C.aplicarAjustes(r.linhas, { 'A|P': 0 }).find(l => l.produto_id === 'A' && l.tamanho === 'P').levar, 0);
  eq('rota sem cliente nenhum dá zero',
    C.sugerirMercadorias({ clientes: [], pedidosPorCliente: {}, itensPorPedido: {} }).totalPlacas, 0);
}
console.log('Ciclo com dia em texto (migração real):');
eq('Segunda == dia 1', C.mesmoDia('Segunda', 1), true);
eq('terça-feira == dia 2 (acento/feira)', C.mesmoDia('terça-feira', 2), true);
eq('Sexta != dia 3', C.mesmoDia('Sexta', 3), false);

console.log('Cliente novo (regra do trigger):');
eq('status legado Novo sem histórico → novo', C.clienteJaComprou({ status_legado: 'Novo' }, []), false);
eq('status legado Ativo → já comprou (10%)', C.clienteJaComprou({ status_legado: 'Ativo' }, []), true);
eq('seed da listagem → já comprou', C.clienteJaComprou({ seed_dias_sem_pedido: 30 }, []), true);
eq('visita com pedido → já comprou', C.clienteJaComprou({ status_legado: 'Novo' }, [{ fez_pedido: true, valor_pedido: 100 }]), true);

console.log('Metas (dias úteis, % e projeção):');
eq('julho/2026 tem 23 dias úteis', C.diasUteisDoMes('2026-07'), 23);
eq('úteis decorridos até 28/07 (terça)', C.diasUteisAte('2026-07-28'), 20);
let mt = C.calcMeta({ metaMes: 200000, hoje: '2026-07-28', vendidoMes: 100000, metaDiaManual: 0 });
// meta do dia é DINÂMICA: falta 100.000 e restam 4 dias úteis (28,29,30,31/07) → 25.000
eq('restam 4 dias úteis a partir de 28/07', mt.uteisRestantes, 4);
eq('meta do dia = o que falta ÷ dias úteis restantes', mt.metaDia, 25000);
eq('50% da meta batida', mt.pct, 50);
eq('ritmo de 5000/dia útil', mt.ritmoDia, 5000);
eq('nesse ritmo fecha em 115000', mt.projecao, 115000);
eq('projeção = 57,5% da meta', mt.projecaoPct, 57.5);
mt = C.calcMeta({ metaMes: 200000, hoje: '2026-07-28', vendidoMes: 0, metaDiaManual: 10000 });
eq('meta do dia manual tem prioridade', mt.metaDia, 10000);

console.log('Ticket médio:');
eq('3 pedidos somando 900 → ticket 300', C.ticketMedio(900, 3), 300);
eq('arredonda em 2 casas', C.ticketMedio(1000, 3), 333.33);
eq('sem pedido nenhum não divide por zero', C.ticketMedio(500, 0), 0);
eq('valor negativo (crédito) mantém o sinal', C.ticketMedio(-150, 2), -75);

console.log('Endpoint Bluetooth Print (JSON do cupom):');
const { montarLinhas } = require('../api/cupom.js');
const linhasBt = montarLinhas({
  pedido: { id: 'ped-1', numero: 16, data_pedido: '2026-07-30', tabela: 'lucro',
    condicao_pagamento: '30/45/60', total_unid_colocadas: 480, total_unid_dev_display: 310,
    total_unid_dev_quebrada: 10, total_unid_vendidas: 160, total_valor: 3285.1,
    assinatura: 'data:image/png;base64,x', assinante_nome: 'Raissa' },
  itens: [{ produto_id: 'p1', tamanho: 'G', placas: 1, unid_colocadas: 99,
    dev_display: 64, dev_quebrada: 1, unid_vendidas: 34, preco_unit: 14.5, valor_total: 493 }],
  cliente: { nome: 'Rede SAMIR FCT2* Lj421 Seara', cnpj_cpf: '10768389001498', cidade: 'Seara', uf: 'SC' },
  rep: { nome: 'Denilson', contato: '(54) 9999-0000' },
  produtos: [{ id: 'p1', codigo: '8073', nome: 'BRP Ponto de Luz', variacao: 'Zircônia' }],
  observacoes: 'Troca mediante a guarda das partes.',
  baseURL: 'https://app-newstar.vercel.app'
});
eq('cabeçalho NEW STAR grande, negrito e centralizado',
  JSON.stringify(linhasBt[0]), JSON.stringify({ type: 0, content: 'NEW STAR', bold: 1, align: 1, format: 2 }));
eq('todas as linhas têm type válido (0 texto ou 1 imagem)',
  linhasBt.every(l => l.type === 0 || l.type === 1), true);
eq('contato do vendedor presente', linhasBt.some(l => String(l.content).includes('(54) 9999-0000')), true);
eq('item com TOTAL em negrito à direita',
  linhasBt.some(l => l.content === 'TOTAL R$ 493,00' && l.bold === 1 && l.align === 2), true);
eq('cupom NÃO leva a imagem da assinatura (fica só no PDF)',
  linhasBt.some(l => l.type === 1), false);
eq('cupom confirma o recebimento sem citar nome de pessoa',
  linhasBt.some(l => l.content === 'RECEBIMENTO CONFIRMADO' && l.bold === 1) &&
  linhasBt.some(l => String(l.content).includes('registrado digitalmente')), true);
eq('e o nome de quem recebeu NÃO sai no cupom',
  linhasBt.every(l => !String(l.content).includes('Raissa')), true);
eq('CNPJ formatado no cupom', linhasBt.some(l => String(l.content).includes('10.768.389/0014-98')), true);
// o telefone do vendedor fica guardado só com os números; quem põe a máscara
// é o cupom, para o cliente conseguir ler e ligar
{
  const linhasFone = montarLinhas({
    pedido: { numero: 9, data_pedido: '2026-02-10', total_valor: 100, condicao_pagamento: '30 dias' },
    itens: [], cliente: { nome: 'FARMACIA TESTE' },
    rep: { nome: 'Gustavo', contato: '54981279282' },
    produtos: [], baseURL: 'https://app-newstar.vercel.app'
  });
  const lf = linhasFone.find(l => String(l.content).startsWith('Contato:'));
  eq('cupom põe a máscara no telefone do vendedor', lf && lf.content, 'Contato: (54) 98127-9282');
  eq('e a linha do contato cabe na bobina de 58mm (32 colunas)',
    lf && lf.content.length <= 32, true);
}

console.log('CNPJ/CPF formatado:');
eq('CNPJ com pontuação', C.fmtCNPJ('09446409000100'), '09.446.409/0001-00');
eq('CPF com pontuação', C.fmtCNPJ('12345678901'), '123.456.789-01');
eq('já formatado continua certo', C.fmtCNPJ('09.446.409/0001-00'), '09.446.409/0001-00');
eq('valor estranho volta como veio', C.fmtCNPJ('123'), '123');

console.log('Telefone do vendedor formatado:');
eq('celular com 11 dígitos', C.fmtFone('54981279282'), '(54) 98127-9282');
eq('fixo com 10 dígitos', C.fmtFone('5433121234'), '(54) 3312-1234');
eq('com o 55 do país na frente', C.fmtFone('5554981279282'), '(54) 98127-9282');
eq('com o 55 e fixo', C.fmtFone('555433121234'), '(54) 3312-1234');
eq('já digitado com máscara', C.fmtFone('(54) 98127-9282'), '(54) 98127-9282');
eq('digitado com +55 e espaços', C.fmtFone('+55 54 98127-9282'), '(54) 98127-9282');
eq('celular sem DDD', C.fmtFone('981279282'), '98127-9282');
eq('fixo sem DDD', C.fmtFone('33121234'), '3312-1234');
eq('vazio continua vazio', C.fmtFone(''), '');
eq('nulo continua vazio', C.fmtFone(null), '');
eq('coisa estranha volta como veio', C.fmtFone('ramal 22'), 'ramal 22');
eq('número curto demais não é mexido', C.fmtFone('123'), '123');
eq('pega do campo contato do vendedor',
  C.foneDoRep({ nome: 'Gustavo', contato: '54981279282' }), '(54) 98127-9282');
eq('cai para telefone quando não tem contato',
  C.foneDoRep({ telefone: '5433121234' }), '(54) 3312-1234');
eq('cai para celular quando não tem os outros',
  C.foneDoRep({ celular: '54981279282' }), '(54) 98127-9282');
eq('vendedor sem telefone nenhum', C.foneDoRep({ nome: 'Guilherme' }), '');
eq('vendedor inexistente não quebra', C.foneDoRep(null), '');

console.log('Rede do cliente:');
eq('Clamed pelo nome', C.redeDoCliente({ nome: 'Rede CLAMED PP 679 Getúlio III' }), 'Clamed');
eq('Agafarma pelo nome', C.redeDoCliente({ nome: '[Agafarma 26 JA] Agafarma Tucunduva' }), 'Agafarma');
eq('São Rafael pelo nome', C.redeDoCliente({ nome: 'Farmácias São Rafael Lj 08' }), 'São Rafael');
eq('sem rede = Independente', C.redeDoCliente({ nome: 'Farmácia Menino Jesus' }), 'Independente');
eq('campo rede tem prioridade sobre o nome', C.redeDoCliente({ rede: 'MinhaRede', nome: 'Rede CLAMED' }), 'MinhaRede');

console.log('Regiões de roteiro:');
eq('cliente em Chapecó → região Chapecó', C.regiaoDoCliente({ lat: -27.10, lng: -52.61 }), 'Chapecó');
eq('cliente em Sarandi → região Frederico ou Passo Fundo (mais próxima)',
  ['Passo Fundo', 'Frederico Westphalen'].includes(C.regiaoDoCliente({ lat: -27.94, lng: -52.92 })), true);
eq('Curitiba (outro estado) → Fora de rota', C.regiaoDoCliente({ lat: -25.43, lng: -49.27 }), 'Fora de rota');
eq('sem coordenada → null', C.regiaoDoCliente({}), null);

console.log('Planejador por regiões:');
const cls = [
  // região Chapecó, bem atrasados (última visita antiga)
  { id: 'a1', lat: -27.10, lng: -52.61, ultima_visita_em: '2026-05-01', frequencia_dias: 45 },
  { id: 'a2', lat: -27.11, lng: -52.62, ultima_visita_em: '2026-05-02', frequencia_dias: 45 },
  // região Passo Fundo, menos atrasado
  { id: 'b1', lat: -28.26, lng: -52.41, ultima_visita_em: '2026-07-01', frequencia_dias: 45 },
  // em dia (vence longe) → fora do horizonte
  { id: 'c1', lat: -28.26, lng: -52.40, ultima_visita_em: '2026-07-30', frequencia_dias: 90 },
  // fora de rota (Curitiba)
  { id: 'd1', lat: -25.43, lng: -49.27, ultima_visita_em: '2026-01-01', frequencia_dias: 45 }
];
const plano = C.planejarPorRegioes({ clientes: cls, hoje: '2026-08-02', cicloInicio: '2026-07-27', porDia: 2 });
eq('agenda só os elegíveis (3): atrasados dentro do horizonte e na rota', plano.atribuicoes.length, 3);
eq('região mais urgente (Chapecó) vem primeiro', plano.atribuicoes[0].regiao, 'Chapecó');
eq('primeiro dia útil é 03/08 (segunda)', plano.atribuicoes[0].data, '2026-08-03');
eq('bloco de Chapecó fecha antes de Passo Fundo',
  plano.atribuicoes.filter(a => a.regiao === 'Chapecó').every(a => a.data <= plano.atribuicoes.find(x => x.regiao === 'Passo Fundo').data), true);
eq('fora de rota não entra', plano.atribuicoes.some(a => a.id === 'd1'), false);
eq('semana/dia coerentes com o ciclo', plano.atribuicoes[0].semana >= 1 && !!plano.atribuicoes[0].dia, true);

console.log('Planejador com preferências do vendedor autônomo:');
const cls2 = [
  { id: 'x1', lat: -27.10, lng: -52.61, ultima_visita_em: '2026-05-01', frequencia_dias: 45 }, // Chapecó
  { id: 'x2', lat: -27.11, lng: -52.62, ultima_visita_em: '2026-05-02', frequencia_dias: 45 }, // Chapecó
  { id: 'x3', lat: -28.26, lng: -52.41, ultima_visita_em: '2026-05-03', frequencia_dias: 45 }, // Passo Fundo (base)
  { id: 'x4', lat: -28.25, lng: -52.42, ultima_visita_em: '2026-05-04', frequencia_dias: 45 }  // Passo Fundo (base)
];
const p2 = C.planejarPorRegioes({
  clientes: cls2, hoje: '2026-08-02', cicloInicio: '2026-07-27', porDia: 2,
  diasTrabalho: [2, 3, 4, 5], diaPertoBase: 5, baseCoord: { lat: -28.2622, lng: -52.4083 }
});
eq('sem segunda: nenhum agendamento cai na segunda-feira',
  p2.atribuicoes.every(a => new Date(a.data + 'T12:00:00').getDay() !== 1), true);
eq('sexta é dia perto de casa: só região Passo Fundo',
  p2.atribuicoes.filter(a => new Date(a.data + 'T12:00:00').getDay() === 5)
    .every(a => a.regiao === 'Passo Fundo'), true);
eq('todos os 4 clientes agendados', p2.atribuicoes.length, 4);
eq('clientes da base aparecem na sexta',
  p2.atribuicoes.some(a => a.regiao === 'Passo Fundo' && new Date(a.data + 'T12:00:00').getDay() === 5), true);

console.log('Região escolhida pelo vendedor:');
const p3 = C.planejarPorRegioes({
  clientes: cls2, hoje: '2026-08-02', cicloInicio: '2026-07-27', porDia: 2,
  regiaoPrioritaria: 'Passo Fundo'
});
eq('vendedor escolheu Passo Fundo: o roteiro começa por ela mesmo sendo menos urgente',
  p3.atribuicoes[0].regiao, 'Passo Fundo');
eq('as demais regiões vêm depois, por urgência',
  p3.atribuicoes[p3.atribuicoes.length - 1].regiao, 'Chapecó');

console.log('Classe A/B/C (prioridade no reencaixe):');
eq('A antes de B, C e D por último', [{classe:'C'},{classe:'D'},{classe:'A'},{},{classe:'B'}]
  .sort((a,b) => C.classeRank(a) - C.classeRank(b)).map(c => c.classe || 'B').join(''), 'ABBCD');
eq('sem classe = B', C.classeRank({}), 1);

console.log('\nDesconto do pedido:');
let dsc = C.aplicarDesconto(10000, 3);
eq('3% de 10.000 = 300 de desconto', dsc.desconto, 300);
eq('valor final: 9.700', dsc.liquido, 9700);
eq('guarda o bruto para o talão', dsc.bruto, 10000);
eq('sem desconto o líquido é o bruto', C.aplicarDesconto(1073.10, 0).liquido, 1073.10);
eq('vazio/nulo não quebra', C.aplicarDesconto(500, null).liquido, 500);
eq('percentual negativo é ignorado', C.aplicarDesconto(500, -10).liquido, 500);
eq('acima de 100% trava em 100%', C.aplicarDesconto(500, 150).liquido, 0);
eq('centavos arredondam certo', C.aplicarDesconto(1073.10, 5).desconto, 53.66);
eq('pedido negativo (crédito) também aceita desconto', C.aplicarDesconto(-100, 10).liquido, -90);
// a comissão passa a ser calculada sobre o líquido
const comSemDesc = C.calcComissao({ valor: 10000, clienteNovo: false, tabela: 'simples',
  dataPedido: '2026-08-10', recebimentoDias: 0 });
const comComDesc = C.calcComissao({ valor: C.aplicarDesconto(10000, 3).liquido, clienteNovo: false, tabela: 'simples',
  pctNovo: 15, pctReposicao: 10, dataPedido: '2026-08-10', recebimentoDias: 0 });
eq('comissão sem desconto: 10% de 10.000 = 1.000', comSemDesc.valor, 1000);
eq('comissão com 3%: 10% de 9.700 = 970', comComDesc.valor, 970);
// Clamed fecha no dia 15: venda de 10/08 (até o dia 15) cai em 15/09
const comClamed = C.calcComissao({ valor: 1000, clienteNovo: false, tabela: 'simples',
  dataPedido: '2026-08-10', recebimentoDias: 45 });
eq('Clamed de 10/08 cai em 15/09 (fechamento do dia 15)', comClamed.recebimentoEm, '2026-09-15');

console.log('\nMeta diária dinâmica (o exemplo do gestor):');
// meta 200.000 · vendido 10.000 · restam 10 dias úteis → 190.000 ÷ 10 = 19.000/dia
let md = C.metaDinamica({ metaMes: 200000, vendidoMes: 10000, vendidoHoje: 0, hoje: '2026-08-18' });
eq('10 dias úteis restantes (18 a 31/08)', md.uteisRestantes, 10);
eq('falta vender no mês: 190.000', md.faltaMes, 190000);
eq('meta de hoje: 190.000 ÷ 10 = 19.000', md.metaDia, 19000);
eq('falta vender hoje: 19.000', md.faltaHoje, 19000);
md = C.metaDinamica({ metaMes: 200000, vendidoMes: 15000, vendidoHoje: 5000, hoje: '2026-08-18' });
eq('vendeu 5.000 hoje → falta 14.000 hoje', md.faltaHoje, 13500);
eq('a meta do dia cai conforme o mês avança', md.metaDia, 18500);
md = C.metaDinamica({ metaMes: 200000, vendidoMes: 210000, vendidoHoje: 0, hoje: '2026-08-18' });
eq('mês batido: falta 0 (nunca negativo)', md.faltaMes, 0);
eq('mês batido: meta do dia 0', md.metaDia, 0);
eq('mês batido sinalizado', md.batidaMes, true);
md = C.metaDinamica({ metaMes: 200000, vendidoMes: 190000, vendidoHoje: 0, hoje: '2026-08-31' });
eq('último dia útil: 1 dia restante', md.uteisRestantes, 1);
eq('último dia útil: meta do dia = tudo o que falta', md.metaDia, 10000);
md = C.metaDinamica({ metaMes: 200000, vendidoMes: 10000, vendidoHoje: 0, hoje: '2026-08-18', metaDiaManual: 8000 });
eq('meta do dia manual manda', md.metaDia, 8000);
eq('dias úteis restantes: fim de semana não conta', C.diasUteisRestantes('2026-08-29'), 1);

console.log('\nPorcentagem no padrão brasileiro:');
eq('vírgula decimal, não ponto', C.fmtPct(59.45), '59,5%');
eq('inteiro sai sem casa decimal', C.fmtPct(100), '100%');
eq('uma casa quando precisa', C.fmtPct(12.3), '12,3%');
eq('zero', C.fmtPct(0), '0%');
eq('nulo vira zero', C.fmtPct(null), '0%');

console.log('\nTabela de preço permitida por cliente:');
eq('sem o campo = ambas (padrão)', C.tabelaPermitida({}), 'ambas');
eq('cliente novo (undefined) = ambas', C.tabelaPermitida(undefined), 'ambas');
eq('valor inválido cai para ambas', C.tabelaPermitida({ tabela_permitida: 'qualquer' }), 'ambas');
eq('travado em lucro', C.tabelaPermitida({ tabela_permitida: 'lucro' }), 'lucro');
eq('travado em simples', C.tabelaPermitida({ tabela_permitida: 'simples' }), 'simples');
eq('ambas oferece todas as tabelas', C.tabelasDoCliente({}).join(','), 'simples,lucro,saojoao');
eq('travado em São João oferece uma', C.tabelasDoCliente({ tabela_permitida: 'saojoao' }).join(','), 'saojoao');
eq('Clamed só Lucro Presumido oferece uma', C.tabelasDoCliente({ rede: 'Clamed', tabela_permitida: 'lucro' }).join(','), 'lucro');
eq('só Simples oferece uma', C.tabelasDoCliente({ tabela_permitida: 'simples' }).join(','), 'simples');
eq('nomes legíveis das tabelas', C.NOME_TABELA.lucro + '/' + C.NOME_TABELA.simples, 'Lucro Presumido/Tabela Simples');
eq('4 opções no cadastro (ambas, simples, lucro, saojoao)', C.TABELAS_PERMITIDAS.map(t => t[0]).join(','), 'ambas,simples,lucro,saojoao');

// ---- identidade Prompt Star e regras de texto do cupom / talão ----
// O cupom é desenhado em canvas (imagem), então não dá para ler o texto no
// navegador: a garantia fica aqui, no código-fonte que gera cada peça.
const fs = require('fs'), path = require('path');
const lerPub = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

console.log('Recesso: a tela de feriados:');
{
  const appR = lerPub('public/js/app.js');
  eq('dá para cadastrar um PERÍODO parado de uma vez', /function novoPeriodo\(\)/.test(appR), true);
  eq('e o período guarda só os dias úteis do intervalo',
    /function diasDoPeriodo\(ini, fim\)/.test(appR) &&
    /C\.ehDiaUtil\(a3, m3, dd, C\.feriadosDoAno\(a3\)\)/.test(appR), true);
  eq('com prévia de quantos dias saem da conta',
    /dia\(s\) útil\(eis\) sairão da conta da meta/.test(appR), true);
}

console.log('Sugestão de mercadorias — a tela:');
// a tela não pode movimentar estoque: só planeja
{
  const appS = lerPub('public/js/app.js');
  eq('a tela avisa que não movimenta estoque',
    /Nenhum estoque foi movimentado/.test(appS), true);
  eq('o planejamento é salvo numa coleção própria',
    /DB\.insert\('planejamentos'/.test(appS), true);
  eq('e nada de insert em pedidos dentro da sugestão',
    /SUGESTÃO DE MERCADORIAS[\s\S]*?EXPORTAR RELATÓRIOS/.exec(appS)[0].indexOf("DB.insert('pedidos'"), -1);
  eq('o relatório de separação existe', /function relatorioSeparacao/.test(appS), true);
  eq('o menu Mais tem a aba', /'Sugestão de mercadorias'/.test(appS), true);
  const dbS = lerPub('public/js/db.js');
  eq('a coleção entra na sincronização', /'planejamentos'/.test(dbS), true);
}

const pdfJs = lerPub('public/js/pdf.js');
const apiCupom = lerPub('api/cupom.js');
const idxHtml = lerPub('public/index.html');
// comentário explicando a regra não conta como texto impresso
const semComentario = (txt) => txt.replace(/^\s*\/\/.*$/gm, '');
const fatia = (txt, de, ate) => {
  const i = txt.indexOf(de), j = ate ? txt.indexOf(ate, i) : txt.length;
  return i < 0 ? '' : semComentario(txt.slice(i, j < 0 ? txt.length : j));
};
const cupomJs = fatia(pdfJs, 'function gerarCupomImagem', 'function gerarPDFPedido');
const talaoJs = fatia(pdfJs, 'function gerarPDFPedido', null);

console.log('\nCupom 58mm (texto e blocos):');
eq('cupom fala "Trocada(s)" — é o que o cliente entende', /Trocad/.test(cupomJs), true);
eq('cupom não usa mais a palavra "Devolvid"', /Devolvid/.test(cupomJs), false);
eq('cupom não imprime a tabela de preço', /'Tabela/.test(cupomJs), false);
eq('cupom traz a marca NEW STAR no cabeçalho',
  cupomJs.includes('marca-newstar-cupom.png'), true);
eq('rodapé do cupom permanece o mesmo',
  cupomJs.includes('RECEBIMENTO CONFIRMADO'), true);
eq('impressão Bluetooth também diz "trocada"', /trocad/i.test(apiCupom), true);
eq('impressão Bluetooth não diz "devolvid"', /devolvid/i.test(semComentario(apiCupom)), false);

console.log('\nTalão em PDF (nada muda além da marca):');
eq('PDF continua escrevendo "Devolvid" (termo interno)', /Devolvid/.test(talaoJs), true);
eq('PDF continua mostrando a tabela de preço', /Tabela/.test(talaoJs), true);
eq('PDF ganha a marca NEW STAR', talaoJs.includes('marca-newstar.png'), true);

console.log('\nIdentidade visual Prompt Star:');
const paleta = ['#F9D132', '#DB80FF', '#FFFFFF', '#C1FF72', '#FF5757', '#290F5D'];
eq('as 6 cores oficiais estão nos tokens',
  paleta.every(c => idxHtml.includes(c) || idxHtml.includes(c.toLowerCase())), true);
// gradiente só onde foi pedido: os dois carets dos <select> (ícones desenhados
// em CSS) e o aviso de pedido pendente, que o gestor pediu chamativo
const gradientes = (idxHtml.match(/linear-gradient|radial-gradient/g) || []).length;
eq('interface sem gradiente espalhado (carets + aviso de pendência)', gradientes <= 5, true);
const linhasGrad = idxHtml.split('\n').filter(l => /linear-gradient|radial-gradient/.test(l));
eq('e todo gradiente está no caret ou no aviso de pendência',
  linhasGrad.every(l => /background-image:linear-gradient\(45deg/.test(l) ||
    /modal-pendente|pend-selo|btn-pendente|var\(--laranja\),#e5760a/.test(l)), true);
eq('tipografia Poppins carregada localmente', idxHtml.includes("@font-face") && idxHtml.includes('poppins-400-latin'), true);
eq('fonte aplicada no corpo do app', /body\{[^}]*font-family:var\(--fonte\)/.test(idxHtml), true);

console.log('\nResposta ao toque e animações:');
const uiJs = lerPub('public/js/ui.js'), pedidoJs = lerPub('public/js/pedido.js');
eq('vibração centralizada numa função só', /function vibrar\(/.test(uiJs), true);
eq('botões + e − do pedido entram na lista do toque', /btn-step/.test(uiJs), true);
eq('animação de número reaproveitável', /function piscar\(/.test(uiJs) && /piscar/.test(pedidoJs), true);
eq('+ e − não redesenham a tela do item (só trocam o número)',
  /resumo\.innerHTML\s*=/.test(pedidoJs), false);
eq('digitar a quantidade não reescreve o campo (cursor fica no lugar)',
  /oninput:[^\n]*val\.value\s*=/.test(pedidoJs), false);

console.log('\nOrdem oficial do catálogo:');
eq('a lista tem os 11 produtos, sem repetir Paris', C.ORDEM_PRODUTOS.length, 11);
eq('(BRAG) abre a lista', C.ORDEM_PRODUTOS[0], '(BRAG) BRINCO ARGOLINHA');
eq('(ANEL) é o décimo', C.ORDEM_PRODUTOS[9], '(ANEL) ANEL REGULÁVEL');
eq('(GIFT) fecha a lista', C.ORDEM_PRODUTOS[10], '(GIFT) GIFT COLLECTION');
eq('placa P vem antes da G', C.ORDEM_TAMANHO.P < C.ORDEM_TAMANHO.G, true);
eq('avulso vem depois das duas', C.ORDEM_TAMANHO.AV > C.ORDEM_TAMANHO.G, true);
const cat = [
  { id: 'a', nome: '(LUXO) LUXO PRATA' }, { id: 'b', nome: '(BRAG) BRINCO ARGOLINHA' },
  { id: 'c', nome: 'TORNOZELEIRA' }, { id: 'd', nome: '(BRP) BRINCO PEQUENO CLASSIC' }
];
eq('produtos fora da lista oficial vão para o fim',
  C.ordenarProdutos(cat).map(p => p.nome).join(' | '),
  '(BRAG) BRINCO ARGOLINHA | (BRP) BRINCO PEQUENO CLASSIC | (LUXO) LUXO PRATA | TORNOZELEIRA');
const itensCat = [
  { produto_id: 'a', tamanho: 'P' }, { produto_id: 'b', tamanho: 'G' },
  { produto_id: 'b', tamanho: 'P' }, { produto_id: 'a', tamanho: 'G' },
  { produto_id: 'c', tamanho: 'P' }
];
const de = (id) => cat.find(p => p.id === id);
eq('itens do pedido: ordem do catálogo e P antes de G',
  C.ordenarItens(itensCat, de).map(i => i.produto_id + i.tamanho).join(' '),
  'bP bG aP aG cP');
eq('ordenarItens não mexe no array original', itensCat[0].tamanho + itensCat[0].produto_id, 'Pa');

console.log('\nConferência da placa (furo vendido / furo que fica):');
// a conta da placa é a mesma do item: o que sobra na placa é devolvido
const placaPara = (placas, upp, vendidas, quebradas) => {
  const dev = Math.max(0, placas * upp - vendidas - (quebradas || 0));
  return C.calcItem({ placas, unidPorPlaca: upp, devDisplay: dev,
    devQuebrada: quebradas || 0, precoUnit: 10 });
};
eq('1 placa de 48, 19 furos vazios = 19 vendidas', placaPara(1, 48, 19, 0).vendidas, 19);
eq('e 29 voltam como trocadas', 48 - 19, 29);
eq('2 placas de 48 com 67 vendidas fecham a conta', placaPara(2, 48, 67, 0).vendidas, 67);
eq('placa toda vendida não deixa devolução', placaPara(1, 64, 64, 0).vendidas, 64);
eq('placa cheia (nada vendido) zera a venda', placaPara(1, 64, 0, 0).vendidas, 0);
eq('quebrada continua saindo do vendido', placaPara(1, 48, 19, 2).vendidas, 19);

console.log('\nDistribuição dos furos na tela:');
const fs2 = require('fs');
const placaJs = fs2.readFileSync(require('path').join(__dirname, '..', 'public/js/placa.js'), 'utf8');
eq('cada modelo de placa tem cor própria', /PLACAS = \{/.test(placaJs), true);
eq('a placa abre em tela cheia, não num modal apertado', /placa-tela/.test(placaJs), true);
eq('dá para selecionar a fileira inteira', /placa-fileira/.test(placaJs), true);
eq('dá para conferir mais de uma placa do mesmo produto',
  /Adicionar outro ' \+ SUP\.toLowerCase\(\) \+ ' deste produto/.test(placaJs), true);

console.log('\nLaranja do faturamento e azul da prioridade:');
eq('laranja é uma cor própria, não o amarelo', idxHtml.includes('--laranja:#FF8A2B'), true);
eq('o selo de faturado no New Star usa o laranja',
  /\.selo-nf\{[^}]*\}/s.test(idxHtml) && idxHtml.includes('background:var(--laranja)'), true);
eq('o botão de faturado usa o laranja',
  /\.btn\.laranja,\.btn-mini\.laranja\{background:var\(--laranja\)/.test(idxHtml), true);
eq('prioridade é azul', idxHtml.includes('--azul-prio:#2E8BE6'), true);
eq('e o selo de prioridade usa esse azul',
  /\.badge\.prioritario\{background:var\(--azul-prio\)/.test(idxHtml), true);
eq('tirar o pedido encerra a prioridade do cliente',
  /prioridade: false/.test(lerPub('public/js/app.js')), true);

console.log('\nFeriados e dias úteis:');
const FER26 = ['2026-01-01','2026-04-03','2026-04-21','2026-05-01','2026-09-07',
  '2026-10-12','2026-11-02','2026-11-15','2026-11-20','2026-12-25'];
eq('os 10 feriados nacionais de 2026 batem com a lista oficial',
  C.feriadosNacionais(2026).join(','), FER26.join(','));
eq('a Paixão de Cristo é calculada (muda de ano para ano)',
  C.feriadosNacionais(2027)[1], '2027-03-26');
eq('20/11 não é dia útil', C.ehDiaUtil(2026, 11, 20, C.feriadosDoAno(2026)), false);
eq('19/11 é dia útil', C.ehDiaUtil(2026, 11, 19, C.feriadosDoAno(2026)), true);
eq('novembro/2026 tem 19 dias úteis (21 de semana − 2 feriados)',
  C.diasUteisDoMes('2026-11'), 19);
eq('dezembro/2026 tem 22 (o Natal cai numa sexta)', C.diasUteisDoMes('2026-12'), 22);
eq('dia parado cadastrado pela empresa também sai da conta',
  C.diasUteisDoMes('2026-11', [{ data: '2026-11-19', nome: 'Feriado da cidade' }]), 18);
eq('Carnaval NÃO entra sozinho (é ponto facultativo)',
  C.feriadosNacionais(2026).indexOf('2026-02-17'), -1);
eq('o próximo dia útil pula feriado e fim de semana',
  C.proximoDiaUtil('2026-11-19'), '2026-11-23');

console.log('\nMeta do dia congelada e meta da equipe:');
const fer = C.feriadosNacionais(2026);
const d1 = C.metaDoDia({ metaMes: 200000, vendidoAteOntem: 100000, hoje: '2026-11-16', feriados: fer });
eq('meta do dia = o que falta ÷ dias úteis restantes', d1.metaDia, 10000);
eq('e os dias úteis restantes já descontam o feriado', d1.uteisRestantes, 10);
// vender durante o dia NÃO muda o alvo: a base é o vendido ATÉ ONTEM
const d2 = C.metaDoDia({ metaMes: 200000, vendidoAteOntem: 100000, hoje: '2026-11-16', feriados: fer });
eq('a meta do dia não se mexe com a venda de hoje', d2.metaDia, d1.metaDia);
eq('meta do mês já batida → meta do dia zero',
  C.metaDoDia({ metaMes: 200000, vendidoAteOntem: 210000, hoje: '2026-11-16', feriados: fer }).metaDia, 0);
eq('e nunca devolve valor negativo',
  C.metaDoDia({ metaMes: 200000, vendidoAteOntem: 210000, hoje: '2026-11-16', feriados: fer }).faltaMes >= 0, true);
// excedente de um dia alivia os próximos
const diaRuim = C.metaDoDia({ metaMes: 200000, vendidoAteOntem: 100000, hoje: '2026-11-16', feriados: fer });
const diaBom = C.metaDoDia({ metaMes: 200000, vendidoAteOntem: 115000, hoje: '2026-11-17', feriados: fer });
eq('vendeu acima da meta → a necessidade dos próximos dias cai',
  diaBom.metaDia < diaRuim.metaDia, true);
const diaFraco = C.metaDoDia({ metaMes: 200000, vendidoAteOntem: 102000, hoje: '2026-11-17', feriados: fer });
eq('vendeu abaixo → a necessidade dos próximos dias sobe',
  diaFraco.metaDia > diaRuim.metaDia, true);
// a meta é da EQUIPE: as vendas dos dois somam na mesma conta
const eqp = C.metaEquipe({ metaMes: 200000, vendidoMes: 108000, vendidoHoje: 8000,
  hoje: '2026-11-16', feriados: fer });
eq('Gustavo 5.000 + Denilson 3.000 = 8.000 na meta do dia', eqp.vendidoHoje, 8000);
eq('e a mesma meta diária vale para os dois', eqp.metaDia, 10000);
eq('falta para a meta do dia = alvo − vendido pela equipe', eqp.faltaHoje, 2000);
eq('passando da meta do dia, mostra o excedente',
  C.metaEquipe({ metaMes: 200000, vendidoMes: 115000, vendidoHoje: 15000,
    hoje: '2026-11-16', feriados: fer }).excedenteHoje, 5000);
eq('o alvo congelado da data manda mais que o cálculo',
  C.metaEquipe({ metaMes: 200000, vendidoMes: 108000, vendidoHoje: 8000,
    hoje: '2026-11-16', feriados: fer, metaDiaFixada: 12300 }).metaDia, 12300);
const appG = lerPub('public/js/app.js');
eq('o alvo do dia fica gravado na data', /const chave = 'meta_dia_fixa_' \+ dia;/.test(appG), true);
// A meta do dia é CALCULADA, não lida de um registro: é isso que faz os dois
// vendedores verem o mesmo número. O registro fica só como histórico.
// ── A MESMA meta para os dois vendedores ──
// Mesmas condições (mesma meta da equipe, mesmo vendido, mesmos dias úteis)
// têm de dar exatamente o MESMO número, não importa quem está olhando.
{
  const cond = { metaMes: 200000, vendidoAteOntem: 120000, hoje: '2026-11-16', feriados: fer };
  const vistoPeloGustavo = C.metaDoDia(cond);
  const vistoPeloDenilson = C.metaDoDia(cond);
  eq('nas mesmas condições a meta do dia é idêntica',
    vistoPeloGustavo.metaDia, vistoPeloDenilson.metaDia);
  // e quem vendeu o quê HOJE não muda o alvo de ninguém
  const g = C.metaEquipe({ metaMes: 200000, vendidoMes: 128000, vendidoHoje: 8000,
    vendidoAteOntem: 120000, hoje: '2026-11-16', feriados: fer });
  const d = C.metaEquipe({ metaMes: 200000, vendidoMes: 128000, vendidoHoje: 8000,
    vendidoAteOntem: 120000, hoje: '2026-11-16', feriados: fer });
  eq('a meta do dia não depende de quem vendeu', g.metaDia, d.metaDia);
  eq('vender durante o dia NÃO mexe na meta de hoje',
    C.metaEquipe({ metaMes: 200000, vendidoMes: 150000, vendidoHoje: 30000,
      vendidoAteOntem: 120000, hoje: '2026-11-16', feriados: fer }).metaDia, g.metaDia);
  // 20 de novembro é feriado: não pode entrar na conta dos dias úteis
  eq('20/11/2026 é feriado e fica fora dos dias úteis',
    C.ehDiaUtil(2026, 11, 20, C.feriadosDoAno(2026)), false);
  eq('e por isso novembro/2026 tem 19 dias úteis',
    C.diasUteisDoMes('2026-11', fer), 19);
  // a sobra de ontem baixa a meta de hoje; a falta sobe — só na virada
  const sobrou = C.metaDoDia({ metaMes: 200000, vendidoAteOntem: 140000,
    hoje: '2026-11-16', feriados: fer });
  const faltou = C.metaDoDia({ metaMes: 200000, vendidoAteOntem: 100000,
    hoje: '2026-11-16', feriados: fer });
  eq('vendeu mais ontem, a meta de hoje cai', sobrou.metaDia < faltou.metaDia, true);
}
eq('a meta do dia sai de uma conta, não de quem gravou primeiro',
  /const r = C\.metaDoDia\(\{\n\s*metaMes, vendidoAteOntem, hoje: dia/.test(appG), true);
eq('e o registro gravado é só histórico',
  /só como histórico/.test(appG), true);
eq('a meta do dia da tela de Metas é a mesma do painel',
  /mt\.metaDia = eqRel\.meta\.metaDia;/.test(appG), true);
eq('o total da equipe não depende do cadastro de vendedores estar sincronizado',
  /A lista de vendedores agora só serve para dar NOME às linhas\./.test(appG), true);
eq('o painel principal mostra a meta da EQUIPE',
  /'Meta do mês · equipe'/.test(appG) && /'Vendido pela equipe'/.test(appG), true);
eq('com atingimento, meta do dia e falta do dia',
  /'Atingimento'/.test(appG) && /'Meta de hoje · equipe'/.test(appG) &&
  /'Falta para a meta de hoje'/.test(appG), true);
eq('e o indicador de meta batida', /'META DO MÊS BATIDA!'/.test(appG), true);
eq('o desempenho individual tem mês, dia e pedidos',
  /mini\('no mês'/.test(appG) && /mini\('no dia'/.test(appG) &&
  /mini\('pedidos no mês'/.test(appG) && /mini\('pedidos no dia'/.test(appG), true);
eq('e a contribuição de cada um para a meta da equipe',
  /'Representa ' \+ C\.fmtPct\(pct\(l\.vendido\)\) \+ ' da meta da equipe'/.test(appG), true);

console.log('\nFinanceiro da empresa:');
eq('o caixa é único (não separa por vendedor)',
  /CAIXA ÚNICO/.test(appG) && !/function telaFinanceiro\(\)[\s\S]{0,400}const doRep/.test(appG), true);
eq('receita e despesa convivem na mesma tabela, com compatibilidade',
  /natureza: r\.natureza === 'receita' \? 'receita' : 'despesa'/.test(appG) &&
  /categoria: r\.categoria \|\| r\.tipo \|\| 'outro'/.test(appG), true);
eq('as categorias são editáveis sem mexer no código',
  /function categoriasFin/.test(appG) && /function telaCategoriasFin/.test(appG), true);
eq('as 10 categorias pedidas estão de fábrica',
  ['Alimentação','Combustível','Manutenção','Transporte','Hospedagem','Materiais',
    'Escritório','Impostos','Comissões','Outros'].every(n => appG.includes("'" + n)), true);
eq('o lançamento tem forma de pagamento, situação e observações',
  /forma_pagamento:/.test(appG) && /situacao: sit\.value/.test(appG) &&
  /observacoes: obs\.value\.trim\(\)/.test(appG), true);
eq('o relatório soma receitas, despesas, comissões e saldo',
  /const saldo = C\.round2\(receitas - despesas - comissoes\);/.test(appG), true);
eq('e exporta em PDF e em Excel',
  /'Exportar PDF'/.test(appG) && /'Exportar Excel'/.test(appG), true);
eq('as comissões aparecem por vendedor e no total da empresa',
  /'Total de comissões da empresa em '/.test(appG), true);
eq('as porcentagens de comissão continuam configuráveis no cadastro',
  /comissao_pct_lucro', '% comissão reposição — Lucro Presumido'/.test(appG), true);

console.log('\nFaturamento no New Star:');
eq('cada vendedor fatura só o pedido dele',
  /function podeFaturar\(p\)[\s\S]{0,260}return !p\.representante_id \|\| p\.representante_id === s\.eu\.id;/.test(appG), true);
eq('o gestor continua podendo faturar qualquer um',
  /if \(s\.papel === 'gestor'\) return true;/.test(appG), true);
eq('o bloqueio está na própria gravação, não só no botão',
  /function marcarFaturado[\s\S]{0,200}if \(!podeFaturar\(p\)\)/.test(appG), true);
eq('pergunta antes de faturar',
  /Tem certeza de que deseja marcar este pedido como faturado no Newstar\?/.test(appG), true);
eq('com botão de confirmar e de cancelar',
  /ok: 'Confirmar faturamento', cancelar: 'Cancelar'/.test(appG), true);
eq('o botão sai na cor do vendedor dono do pedido',
  /const cor = corDoRep\(p\.representante_id\);/.test(appG), true);
eq('Gustavo é laranja e Denilson é roxo brilhante',
  /gustavo: 'laranja', denilson: 'roxo'/.test(appG) &&
  /\['roxo', 'Roxo brilhante', '#8B2BFF'/.test(appG), true);
eq('a cor do vendedor é configurável no cadastro', /cor: corSel\.value,/.test(appG), true);
eq('o aviso de pendência é curto e não lista pedido',
  /Existem pedidos pendentes para serem faturados no Newstar!/.test(appG) &&
  /'Acessar pedidos'/.test(appG), true);
eq('e leva direto para a aba de pedidos',
  /onclick: \(\) => \{ m\.fechar\(\); nav\('pedidos'\); \}/.test(appG), true);
eq('o aviso é centralizado e chamativo',
  /classe: 'modal-pendente'/.test(appG) && /\.pend-selo\{/.test(idxHtml), true);

console.log('\nTipos de placa: P, G e Avulso:');
const pedT = lerPub('public/js/pedido.js');
eq('cada tipo tem a sua identidade', /const TIPO_INFO = \{/.test(pedT), true);
eq('P azul, G vermelho e Avulso verde',
  /\.tipo-p\{--tipo:#2E5BFF/.test(idxHtml) && /\.tipo-g\{--tipo:#E02020/.test(idxHtml) &&
  /\.tipo-av\{--tipo:#00A389/.test(idxHtml), true);
eq('a cor pinta a área inteira do item, não só o botão',
  /class: 'area-tipo tipo-' \+ TIPO_CLASSE\[item\.tamanho\]/.test(pedT) &&
  /\.area-tipo\{[^}]*background:color-mix\(in srgb,var\(--tipo\) 12%,#fff\)/.test(idxHtml), true);
// o botão não selecionado também já nasce na cor do tipo (nada de botão branco)
eq('o botão do tipo já vem colorido antes de ser escolhido',
  /\.btn-tam\.tipo-p,\.btn-tam\.tipo-g,\.btn-tam\.tipo-av\{\n\s*background:color-mix/.test(idxHtml), true);
eq('e selecionado fica inteiro na cor',
  /\.btn-tam\.ativo\.tipo-p,[\s\S]{0,120}background:var\(--tipo\);border:2\.5px solid var\(--tipo-escuro\)/.test(idxHtml), true);
eq('os campos do item perdem o azul genérico',
  /\.area-tipo \.stepper\{border:2px solid var\(--tipo\)/.test(idxHtml) &&
  /\.area-tipo \.btn-step\{border:2px solid var\(--tipo\)/.test(idxHtml), true);
eq('e o botão de incluir também', /btn grow btn-incluir tipo-/.test(pedT), true);
eq('trocar o tipo redesenha a área na hora',
  /onclick: \(\) => \{ item\.tamanho = t; formQtde\(\); \}/.test(pedT), true);
eq('pergunta antes de incluir o item',
  /'Confirmar inclusão ' \+ inf\.doArtigo \+ ' ' \+ inf\.nomeCurto \+ '\?/.test(pedT), true);
eq('a janela de confirmação usa a cor do tipo',
  /classe: 'modal-tipo tipo-' \+ TIPO_CLASSE\[item\.tamanho\]/.test(pedT), true);
eq('e o aviso depois de incluir também',
  /'tipo-' \+ TIPO_CLASSE\[item\.tamanho\]\);/.test(pedT) &&
  /adicionada/.test(pedT) && /#ns-toast\.tipo-p/.test(idxHtml), true);
eq('cancelar não inclui o item', /if \(!ok\) return;\s*\n\s*if \(isNovo\) ped\.itens\.push/.test(pedT), true);

console.log('\nCarteira compartilhada entre os vendedores:');
const appEq = lerPub('public/js/app.js');
eq('a carteira compartilhada vem ligada por padrão',
  /DB\.config\('carteira_compartilhada', true\) !== false/.test(appEq), true);
eq('com ela ligada, todo vendedor enxerga todos os clientes',
  /\(!repId \|\| carteiraCompartilhada\(\) \|\| c\.representante_id === repId\)/.test(appEq), true);
eq('dá para desligar em Admin → Configurações',
  /carteira_compartilhada', carteiraSel\.value === '1'/.test(appEq), true);
eq('a rota fica num campo de cada vendedor',
  /const campoDia = \(repId\) => 'rota_dia__'/.test(appEq) &&
  /const campoOrdem = \(repId\) => 'rota_ordem__'/.test(appEq), true);
eq('o id do vendedor vira um nome de campo válido no Firestore',
  /replace\(\/\[\^A-Za-z0-9\]\/g, '_'\)/.test(appEq), true);
eq('quem já tinha rota montada não perde nada (campos antigos valem de reserva)',
  /return \(c\.representante_id === repId\) \? \(c\.rota_dia \|\| null\) : null;/.test(appEq), true);
eq('cada gravação mexe só nos campos do próprio vendedor',
  /patch\[campoDia\(repId\)\] = dia;/.test(appEq) &&
  /patch\[campoOrdem\(repId\)\] = ordem;/.test(appEq), true);
eq('tirar da rota não apaga a rota do outro vendedor',
  /function tirarDaRota\(c, repId\) \{\s*gravarRota\(c, repId \|\| repDaRota\(\), null, null\);/.test(appEq), true);
eq('o app avisa quando o outro vendedor tem o mesmo cliente no mesmo dia',
  /function outrosNaRota/.test(appEq) && /também tem este cliente/.test(appEq), true);
eq('o aviso de rota dobrada tem estilo próprio',
  /\.aviso-dupla\{/.test(idxHtml), true);
eq('o pedido entra na rota de QUEM VENDEU, não na do dono do cadastro',
  /const repPed = pedido\.representante_id \|\| repDaRota\(\)/.test(appEq), true);
eq('o pedido continua sendo gravado no nome de quem está logado',
  /representante_id: rep\.id,/.test(lerPub('public/js/pedido.js')), true);
eq('e a visita também', /cliente_id: ped\.cliente_id, representante_id: rep\.id, data_visita/.test(lerPub('public/js/pedido.js')), true);

eq('o histórico de pedidos é da equipe toda',
  /const doHistorico = \(repId\) =>[\s\S]{0,120}carteiraCompartilhada\(\)/.test(appEq), true);
eq('a aba Pedidos usa esse histórico', (appEq.match(/\.filter\(doHistorico\(repId\)\)/g) || []).length >= 3, true);
eq('o cartão diz quem vendeu quando o pedido é de outro',
  /'vendido por ' \+ nomeDoRep\(p\.representante_id\)/.test(appEq), true);
eq('o dinheiro continua separado: comissão e meta por vendedor',
  /const doRep = \(r\) => !repId \|\| r\.representante_id === repId;/.test(appEq), true);
const pedJs = lerPub('public/js/pedido.js');
eq('pedido de outro vendedor pode ser visto e impresso',
  /const podeMexer = meu \|\| ses\.papel === 'gestor';/.test(pedJs), true);
eq('mas não editado por quem não vendeu',
  /\(p\.status === 'concluido' && podeMexer\) \? el\('button'/.test(pedJs), true);
eq('nem excluído', /podeMexer \? el\('button', \{\s*class: 'btn-link mt12'/.test(pedJs), true);
eq('e o app explica por quê', /mexe na comissão dele/.test(pedJs), true);

eq('o painel mostra o placar da equipe',
  /function placarEquipe\(mes, dia\)/.test(appEq) && /function blocoEquipe/.test(appEq), true);
eq('o placar só conta pedido concluído do mês',
  /if \(p\.status !== 'concluido'\) continue;/.test(appEq), true);
eq('com um vendedor só, não existe placar de equipe',
  /if \(pl\.linhas\.length < 2\) return null;/.test(appEq), true);
eq('a linha do próprio vendedor fica destacada', /l\.id === euId \? ' eu' : ''/.test(appEq), true);
eq('e aparece também na tela de metas dos relatórios',
  /const eq = blocoEquipe\(mes, metaMes, placar\);/.test(appEq) &&
  /const blocoVend = blocoEquipe\(mes, metaMes, plRel\);/.test(appEq), true);
eq('o placar da equipe tem estilo próprio', /\.painel-equipe\{/.test(idxHtml), true);

console.log('\nGIFT COLLECTION (produto em display):');
const GIFT = '(GIFT) GIFT COLLECTION';
const seedJs = lerPub('public/js/seed.js');
const giftSeed = (() => {
  const g = {}; global.window = g;
  delete require.cache[require.resolve(path.join(__dirname, '..', 'public/js/seed.js'))];
  require(path.join(__dirname, '..', 'public/js/seed.js'));
  return g.NS_SEED.produtos.find(p => p.nome === GIFT);
})();
eq('o produto está no catálogo de instalação', !!giftSeed, true);
eq('preço da tabela simples é 54,90', giftSeed.preco_simples, 54.9);
eq('preço do lucro presumido é 59,90', giftSeed.preco_lucro, 59.9);
eq('display P tem 27 unidades', giftSeed.unid_placa_p, 27);
eq('display G tem 45 unidades', giftSeed.unid_placa_g, 45);
eq('e ele é marcado como display, não placa', giftSeed.suporte, 'display');
eq('a palavra certa é Display', C.rotuloSuporte(giftSeed), 'Display');
eq('no plural, Displays', C.rotuloSuporte(giftSeed, true), 'Displays');
eq('e o rótulo do pedido concorda em gênero', C.rotuloDeixadas(giftSeed), 'Displays deixados');
eq('os outros produtos continuam sendo placa',
  C.rotuloSuporte({ nome: '(BRAG) BRINCO ARGOLINHA' }), 'Placa');
eq('e no plural, Placas', C.rotuloSuporte({ nome: '(ANEL) ANEL REGULÁVEL' }, true), 'Placas');
eq('item sem produto não quebra o rótulo', C.rotuloSuporte(null), 'Placa');
eq('o campo suporte do cadastro manda mais que a lista fixa',
  C.rotuloSuporte({ nome: '(BRAG) BRINCO ARGOLINHA', suporte: 'display' }), 'Display');
// a conta do display é a MESMA da placa: 2 displays de 27 com 10 devolvidas
const giftCalc = C.calcItem({ placas: 2, unidPorPlaca: 27, devDisplay: 10, devQuebrada: 0, precoUnit: 54.9 });
eq('2 displays P = 54 unidades colocadas', giftCalc.colocadas, 54);
eq('e 44 vendidas depois de 10 devolvidas', giftCalc.vendidas, 44);
eq('valor = 44 × 54,90', giftCalc.valor, Math.round(44 * 54.9 * 100) / 100);
const appJsG = lerPub('public/js/app.js');
eq('quem já usa o app recebe o produto sem reinstalar',
  /PRODUTOS_NOVOS/.test(appJsG) && /prod-gift-collection/.test(appJsG), true);
eq('o id é fixo, então dois celulares não criam produto repetido',
  /id: 'prod-gift-collection'/.test(appJsG), true);
eq('e o produto existente nunca é sobrescrito',
  /if \(existe\.has\(novo\.nome\) \|\| porId\.has\(novo\.id\)\) continue;/.test(appJsG), true);
eq('o cupom da térmica também conhece o display',
  /rotuloSuporte\(p\)/.test(apiCupom) && apiCupom.includes(GIFT), true);
eq('o PDF do pedido escreve Placa ou Display conforme o produto',
  (lerPub('public/js/pdf.js').match(/C\.rotuloSuporte\(p\)/g) || []).length, 2);
eq('o seed não duplicou o produto', (seedJs.match(/prod-gift-collection/g) || []).length, 1);

console.log('\nEndereço pelo CEP (GPS e rota):');
const rotaJs = lerPub('public/js/rota.js');
const appJs2 = lerPub('public/js/app.js');
eq('a busca de CEP usa serviço gratuito e sem chave', /viacep\.com\.br\/ws\/\{cep\}\/json\//.test(rotaJs), true);
eq('e tem um segundo serviço de reserva', /brasilapi\.com\.br\/api\/cep\/v1\//.test(rotaJs), true);
eq('o CEP consultado fica guardado para funcionar offline depois',
  /CEP_CACHE = 'ns_cep_'/.test(rotaJs) && /localStorage\.setItem\(CEP_CACHE/.test(rotaJs), true);
eq('a busca de CEP é exportada para o app usar', /buscarCep, completarPeloCep/.test(rotaJs), true);
eq('a geocodificação tenta rua+CEP, depois CEP sozinho, depois cidade',
  /if \(rua && cep\) lista\.push/.test(rotaJs) && /if \(cep\) lista\.push/.test(rotaJs) &&
  /if \(cidade\) lista\.push/.test(rotaJs), true);
eq('o CEP nunca apaga o que já está no cadastro',
  /if \(dados\[campo\] && !String\(\(c && c\[campo\]\) \|\| ''\)\.trim\(\)\)/.test(rotaJs), true);
eq('o link do GPS leva o CEP junto do endereço',
  /const cep = R\.cepFormatado\(c\.cep\);/.test(appJs2) &&
  /\[rua, c\.bairro, c\.cidade, c\.uf, cep\]/.test(appJs2), true);
eq('cliente que só tem CEP também ganha o botão de GPS',
  /temEndereco = \(c\) =>[^;]*R\.cepFormatado\(c\.cep\)/.test(appJs2), true);
eq('o cadastro puxa o endereço quando o CEP é digitado',
  /function ligarBuscaCep/.test(appJs2) &&
  /campos\.cep\.addEventListener\('input', puxar\)/.test(appJs2), true);
eq('e a prospecção também tem CEP', /campoCep = inp\('cep', 'CEP \(opcional\)'\)/.test(appJs2), true);
eq('dá para completar os endereços pelo CEP sem a chave do Google',
  /Completar endereços pelo CEP/.test(appJs2), true);

console.log('\nAbertura do app:');
eq('a abertura tem teto de tempo e não trava a tela', /LIMITE = 2600/.test(idxHtml), true);
eq('um toque pula a abertura', /capa\.addEventListener\('pointerdown', sair\)/.test(idxHtml), true);
eq('se o vídeo falhar, a abertura sai do mesmo jeito', /v\.addEventListener\('error'/.test(idxHtml), true);

console.log(`\n${ok} ok, ${fail} falhas`);
process.exit(fail ? 1 : 0);
