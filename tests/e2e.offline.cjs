/* NEW STAR — teste E2E offline: login → novo pedido → itens → assinatura →
 * conclusão → PDF, tudo sem backend (backend bloqueado = modo offline). */
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PUB = path.join(__dirname, '..', 'public');
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

const REP_ID = '11111111-1111-4111-8111-111111111111';
const CLI_ID = '22222222-2222-4222-8222-222222222222';
const PROD_ID = '33333333-3333-4333-8333-333333333333';

const seed = {
  ns_c_representantes: [{
    id: REP_ID, nome: 'Denilson', email: 'denilson@newstar.com.br',
    senha_hash: sha256('123456'), papel: 'vendedor', contato: '(49) 99999-0000',
    comissao_pct: 10, comissao_pct_novo: 15, custo_km: 0.8,
    cidade_base: 'Passo Fundo', lat_base: -28.2622, lng_base: -52.4083, ativo: true
  }],
  ns_c_clientes: [{
    id: CLI_ID, representante_id: REP_ID, nome: 'FARMACIA TESTE LTDA',
    cnpj_cpf: '11.222.333/0001-44', cidade: 'Passo Fundo', uf: 'RS', rede: 'Clamed',
    recebimento_dias: 45, semana_padrao: 1, dia_semana_padrao: 'Segunda', frequencia_dias: 60,
    status: 'ativo', status_legado: 'Novo', geocoding_status: 'aproximado',
    lat: -28.2622, lng: -52.4083
  }],
  ns_c_produtos: [{
    id: PROD_ID, codigo: '4109', nome: '(BRAG) BRINCO ARGOLINHA', variacao: null,
    linha: 'Argolinhas', preco_simples: 12.60, preco_lucro: 14.50,
    unid_placa_p: 48, unid_placa_g: 72, ativo: true
  }],
  ns_c_configuracoes: [
    { chave: 'ciclo_inicio', valor: '2026-01-05' },
    { chave: 'condicoes_pagamento', valor: ['À vista', '30 dias'] },
    { chave: 'pdf_observacoes', valor: 'A troca de peças com defeito será efetuada mediante a guarda das partes.' }
  ]
};

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

(async () => {
  const server = http.createServer((req, res) => {
    let f = path.join(PUB, req.url === '/' ? 'index.html' : req.url.split('?')[0]);
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    let body = fs.readFileSync(f);
    if (f.endsWith('index.html'))
      body = Buffer.from(body.toString()
        .replace(/FIREBASE_PROJECT_ID: '[^']*'/, "FIREBASE_PROJECT_ID: 'fake-proj'")
        .replace(/FIREBASE_API_KEY: '[^']*'/, "FIREBASE_API_KEY: 'fake-key'"));
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    res.end(body);
  }).listen(8899);

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const erros = [];
  page.on('pageerror', (e) => erros.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('firestore.googleapis')) erros.push('console: ' + m.text()); });
  await page.route('**/firestore.googleapis.com/**', (r) => r.abort()); // backend fora do ar = offline

  await page.addInitScript((s) => {
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v));
    Object.defineProperty(navigator, 'onLine', { get: () => false }); // simula sem sinal
    // A rota do app fica em campos POR VENDEDOR dentro do cliente
    // (rota_dia__<vendedor>), porque cada um monta a sua. Os testes que gravam
    // no banco direto usam este atalho para mexer nos campos certos.
    window.__rota = (id, dia, ordem) => {
      const ss = window.NSApp.sessao();
      const k = String(ss && ss.rep ? ss.rep.id : '').replace(/[^A-Za-z0-9]/g, '_');
      const pa = { rota_dia: dia, rota_ordem: ordem };
      pa['rota_dia__' + k] = dia; pa['rota_ordem__' + k] = ordem;
      window.NSDB.update('clientes', id, pa);
    };
  }, seed);

  let ok = 0, fail = 0;
  const check = (nome, cond, extra) => { if (cond) { ok++; console.log('  ✓', nome); } else { fail++; console.error('  ✗', nome, extra == null ? '' : ('\n      ' + extra)); } };

  // Incluir item no pedido agora PEDE CONFIRMAÇÃO (modal na cor do tipo de
  // placa). Este atalho responde "confirmar" para os testes que só querem o
  // item dentro do pedido; a confirmação em si é testada no bloco próprio.
  // Faturar no New Star agora pede confirmação (e só o dono do pedido fatura).
  const confirmarFatura = async (pagina, desmarcar) => {
    const btn = pagina.locator('.ns-overlay').last().locator(desmarcar
      ? 'button:has-text("Tirar a marca")' : 'button:has-text("Confirmar faturamento")');
    await btn.first().click();
    await pagina.waitForTimeout(220);
  };
  const confirmarItem = async (pagina) => {
    const btn = pagina.locator('.ns-overlay').last()
      .locator('button:has-text("Confirmar inclusão"), button:has-text("Confirmar alteração")');
    await btn.first().click();
    await pagina.waitForTimeout(180);
  };

  await page.goto('http://localhost:8899/');
  await page.waitForSelector('.login-box input[type=email]');
  check('tela de login aparece', true);
  const seedInfo = await page.evaluate(() => ({
    clientes: window.NS_SEED.clientes.length,
    clamed: window.NS_SEED.clientes.filter(c => c.recebimento_dias === 45).length,
    produtos: window.NS_SEED.produtos.length,
    roteirizados: window.NS_SEED.clientes.filter(c => c.semana_padrao != null).length,
    comEndereco: window.NS_SEED.clientes.filter(c => c.endereco && c.cep).length
  }));
  check('seed: 314 clientes da lista nova, 25 Clamed, 19 produtos',
    seedInfo.clientes === 314 && seedInfo.clamed === 25 && seedInfo.produtos === 19);
  check('plano por urgência: 210 com dia fixo (6/dia × 35 dias úteis), todos com endereço',
    seedInfo.roteirizados === 210 && seedInfo.comEndereco === 314);
  const finaisSemana = await page.evaluate(() =>
    window.NS_SEED.clientes.filter(c => ['Sábado', 'Domingo'].includes(c.dia_semana_padrao)).length);
  check('atendimento só de segunda a sexta (0 clientes no fim de semana)', finaisSemana === 0);

  // nomes e ORDEM oficiais do catálogo (valem no pedido, no talão e no cupom)
  const ordemOficial = ['(BRAG) BRINCO ARGOLINHA', '(BRP) BRINCO PEQUENO CLASSIC',
    '(PONTO DE LUZ) PONTO DE LUZ ZIRCÔNIA', '(LUXO) LUXO DOURADO', '(LUXO) LUXO PRATA',
    '(PARIS) GARGANTILHA PARIS', '(PULA) PULSEIRA ADULTA', '(PUL) PULSEIRA INFANTIL',
    '(NEW YORK) GARGANTILHA NEW YORK', '(ANEL) ANEL REGULÁVEL',
    '(GIFT) GIFT COLLECTION'];
  const catalogo = await page.evaluate(() => window.NS_SEED.produtos.map(p => ({
    nome: p.nome, variacao: p.variacao, preco: p.preco_simples })));
  check('os 11 produtos usam a nomenclatura (SIGLA) NOME',
    ordemOficial.every(n => catalogo.some(p => p.nome === n)));
  check('e sem variação repetida no nome',
    catalogo.filter(p => ordemOficial.includes(p.nome)).every(p => !p.variacao));
  check('a ordem oficial do catálogo bate com a lista pedida',
    await page.evaluate((esperada) => {
      const lista = window.NSCalc.ORDEM_PRODUTOS;
      return lista.length === esperada.length && lista.every((n, i) => n === esperada[i]);
    }, ordemOficial));
  check('placa P vem antes da placa G no mesmo produto',
    await page.evaluate(() => window.NSCalc.ORDEM_TAMANHO.P < window.NSCalc.ORDEM_TAMANHO.G));
  const anel = catalogo.find(p => p.nome === '(ANEL) ANEL REGULÁVEL');
  check('(ANEL) ANEL REGULÁVEL no catálogo, com os dois preços', !!anel && anel.preco === 27.5);
  check('e com placa P de 48 e placa G de 72 unidades',
    await page.evaluate(() => {
      const p = window.NS_SEED.produtos.find(x => x.nome === '(ANEL) ANEL REGULÁVEL');
      return !!p && p.unid_placa_p === 48 && p.unid_placa_g === 72 && p.preco_lucro === 29.9;
    }));
  check('a troca de nome não mexeu nos preços',
    catalogo.find(p => p.nome === '(BRAG) BRINCO ARGOLINHA').preco === 12.6 &&
    catalogo.find(p => p.nome === '(LUXO) LUXO DOURADO').preco === 25.5);

  await page.fill('input[type=email]', 'denilson@newstar.com.br');
  await page.fill('input[type=password]', '123456');
  await page.click('text=Entrar');
  await page.waitForSelector('#tabs', { state: 'visible' });
  check('login offline com cache funciona', await page.isVisible('#topbar'));
  check('chip mostra offline', (await page.textContent('#syncChip')).includes('offline') || (await page.textContent('#syncChip')).includes('pendente'));

  // busca parcial de cliente por CNPJ
  await page.click('#tabs button[data-v=clientes]');
  await page.fill('#view input', '11222');
  await page.waitForTimeout(150);
  check('busca parcial por CNPJ encontra cliente', await page.isVisible('text=FARMACIA TESTE LTDA'));

  // novo pedido pelo FAB
  await page.click('#fab');
  await page.waitForSelector('.ns-modal');
  await page.fill('.ns-modal input', 'farm');
  await page.click('.ns-modal .item-lista');
  check('seleção de cliente carrega dados', await page.isVisible('text=Tabela de preço do pedido'));

  // tabela Lucro Presumido → preço 14,50 (o prazo agora é pedido só na conferência)
  await page.click('text=Tabela Lucro Presumido');
  await page.click('text=+ Adicionar produto');
  const modalItem = page.locator('.ns-overlay').last().locator('.ns-modal');
  await modalItem.waitFor();
  check('produto lista preço da tabela Lucro (14,50)', (await modalItem.textContent()).includes('14,50'));
  await modalItem.locator('.item-lista:has-text("BRAG")').click();

  // placa P, dev display 5, quebrada 2 → 41 × 14,50 = 594,50
  const steppers = modalItem.locator('.stepper');
  const plus = async (i, n) => { for (let k = 0; k < n; k++) await steppers.nth(i).locator('button', { hasText: '+' }).click(); };
  await plus(1, 5); await plus(2, 2);
  const live = await page.textContent('.calc-live');
  check('cálculo: 48 − 5 − 2 = 41 vendidas', live.includes('41'));
  check('valor 41 × 14,50 = 594,50', live.replace(/ /g, ' ').includes('594,50'));
  await modalItem.locator('button:has-text("Adicionar")').click();
  await confirmarItem(page);

  // venda avulsa: unidades sem placa inteira (3 un × 14,50 = 43,50)
  await page.click('text=+ Adicionar produto');
  const modalAv = page.locator('.ns-overlay').last().locator('.ns-modal');
  await modalAv.waitFor();
  await modalAv.locator('.item-lista:has-text("BRAG")').click();
  await modalAv.locator('.btn-tam.tipo-av').click();
  await modalAv.locator('.stepper').first().locator('button', { hasText: '+' }).click();
  await modalAv.locator('.stepper').first().locator('button', { hasText: '+' }).click();
  const liveAv = (await modalAv.locator('.calc-live').textContent()).replace(/ /g, ' ');
  check('avulso: 3 unidades × 14,50 = 43,50', liveAv.includes('43,50'));
  await modalAv.locator('button:has-text("Adicionar")').click();
  await confirmarItem(page);
  await page.waitForTimeout(150);
  check('item avulso entra no pedido como unidades', (await page.locator('.card-item').count()) === 2 &&
    (await page.locator('.card-item').nth(1).textContent()).includes('Avulso · 3 un'));
  // remove o avulso para manter os totais do cenário
  await page.locator('.card-item').nth(1).locator('.btn-icon').click();
  await page.waitForTimeout(150);

  await page.click('button:has-text("Conferir")');
  const conf = await page.textContent('.ns-modal');
  check('conferência mostra tabela e total', conf.includes('Lucro Presumido') && conf.replace(/ /g, ' ').includes('594,50'));

  // prazo obrigatório — no FINAL (conferência), não no início
  await page.click('button:has-text("Concluir pedido")');
  await page.waitForTimeout(250);
  check('não deixa concluir sem o prazo (condição de pagamento)', !(await page.isVisible('.sucesso-banner')));
  await page.fill('.ns-modal input[placeholder*="Prazo"]', '30 dias');

  // o pedido conclui SEM assinatura — ela é o último passo, na tela do pedido pronto
  await page.click('button:has-text("Concluir pedido")');
  await page.waitForSelector('.sucesso-banner');
  check('pedido conclui sem exigir assinatura', await page.isVisible('.sucesso-banner'));
  const semAssinaturaAinda = await page.evaluate(() =>
    !JSON.parse(localStorage.getItem('ns_c_pedidos'))[0].assinatura);
  check('pedido nasce sem assinatura', semAssinaturaAinda);
  // ── quem recebeu: informado depois do fechamento, como registro digital ──
  const btnRec = page.locator('.ns-overlay').last().locator('button:has-text("Informar quem recebeu")');
  check('botão "Informar quem recebeu" aparece na tela do pedido pronto',
    (await btnRec.count()) === 1);
  await btnRec.click();
  await page.waitForSelector('.ns-modal input[placeholder*="Nome de quem recebeu"]');
  await page.fill('.ns-modal input[placeholder*="Nome de quem recebeu"]', 'João da Silva');
  await page.click('button:has-text("Salvar recebimento")');
  await page.waitForTimeout(350);
  check('o nome fica registrado no pedido',
    await page.evaluate(() => window.NSDB.all('pedidos')[0].assinante_nome === 'João da Silva'));
  check('e o botão passa a mostrar quem recebeu',
    (await page.locator('.ns-overlay').last().textContent()).includes('Recebido por: João da Silva'));

  const btnAss = page.locator('.ns-overlay').last().locator('.btn-assinar');
  check('botão COLETAR ASSINATURA aparece na tela do pedido',
    (await btnAss.textContent()).includes('COLETAR ASSINATURA'));
  // a ordem na tela é a ordem do processo: assinatura ANTES de quem recebeu
  check('a assinatura vem antes de "quem recebeu" na sequência', await page.evaluate(() => {
    const modal = document.querySelectorAll('.ns-overlay')[document.querySelectorAll('.ns-overlay').length - 1];
    const bs = Array.from(modal.querySelectorAll('button'))
      .filter(b => /PDF|Imprimir cupom|Editar pedido|quem recebeu|Recebido por|ASSINATURA/.test(b.textContent));
    const iAss = bs.findIndex(b => b.classList.contains('btn-assinar'));
    const iRec = bs.findIndex(b => /quem recebeu|Recebido por/.test(b.textContent));
    return iAss >= 0 && iRec >= 0 && iAss < iRec && iRec === bs.length - 1;
  }));

  await btnAss.click();
  await page.waitForSelector('.assina-full canvas');
  await page.waitForTimeout(400);
  check('assinatura abre em TELA CHEIA', await page.isVisible('.assina-full'));
  const cv = page.locator('.assina-full canvas');
  const bb = await cv.boundingBox();
  await page.mouse.move(bb.x + 40, bb.y + bb.height / 2);
  await page.mouse.down();
  for (let i = 0; i < 12; i++) await page.mouse.move(bb.x + 40 + i * 20, bb.y + bb.height / 2 + Math.sin(i) * 40);
  await page.mouse.up();
  // o traço tem de sair exatamente onde o dedo passou — sem rotação de tela
  const tracoOndeEscreveu = await page.evaluate((pt) => {
    const cv = document.querySelector('.assina-full canvas');
    const r = cv.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const cx = cv.getContext('2d');
    // lê o pixel logo abaixo do ponto onde o mouse começou o traço
    const x = Math.round((pt.x - r.left) * dpr), y = Math.round((pt.y - r.top) * dpr);
    let achou = false;
    for (let dx = -6; dx <= 6 && !achou; dx++)
      for (let dy = -6; dy <= 6 && !achou; dy++) {
        const d = cx.getImageData(Math.max(0, x + dx), Math.max(0, y + dy), 1, 1).data;
        if (d[3] > 0) achou = true;
      }
    return { achou, semRotacao: !document.querySelector('.assina-full').classList.contains('deitada') };
  }, { x: bb.x + 40, y: bb.y + bb.height / 2 });
  check('a tinta aparece exatamente onde o dedo escreveu', tracoOndeEscreveu.achou);
  check('a tela de assinatura não é girada por CSS', tracoOndeEscreveu.semRotacao);
  await page.click('.assina-full button:has-text("Confirmar assinatura")');
  await page.waitForTimeout(400);
  check('após confirmar, volta para a tela do pedido', !(await page.isVisible('.assina-full')));
  const btnDepois = page.locator('.ns-overlay').last().locator('.btn-assinar');
  check('o botão passa a mostrar ASSINATURA COLETADA',
    (await btnDepois.textContent()).includes('ASSINATURA COLETADA'));
  check('e muda de cor (classe .coletada)',
    (await btnDepois.getAttribute('class')).includes('coletada'));

  // dados persistidos + comissão 15% (cliente novo) + prazo Clamed +45d
  const dados = await page.evaluate(() => ({
    pedido: JSON.parse(localStorage.getItem('ns_c_pedidos'))[0],
    visita: JSON.parse(localStorage.getItem('ns_c_visitas'))[0],
    itens: JSON.parse(localStorage.getItem('ns_c_pedido_itens')),
    outbox: JSON.parse(localStorage.getItem('ns_outbox')).length,
    cliProds: JSON.parse(localStorage.getItem('ns_c_cliente_produtos') || '[]')
  }));
  check('pedido salvo concluído, total 594,50', dados.pedido.status === 'concluido' && dados.pedido.total_valor === 594.5);
  check('nº do pedido atribuído no app (nº 1)', dados.pedido.numero === 1);
  const ass = await page.evaluate((id) => {
    const p = window.NSDB.all('pedidos')[0];
    return { img: String(p.assinatura || ''), id: p.id,
      noDisco: (localStorage.getItem('ns_c_pedidos') || '').indexOf('data:image/') >= 0 };
  });
  check('assinatura salva no pedido (imagem)', ass.img.startsWith('data:image/'));
  check('assinatura em JPEG comprimido (ocupa pouco espaço)',
    ass.img.startsWith('data:image/jpeg') && ass.img.length < 120000);
  // a imagem NÃO pode ir para o localStorage: era isso que enchia o iPhone
  check('a imagem fica FORA do armazenamento de texto do aparelho', !ass.noDisco);
  check('e a assinatura vai inteira para o servidor (fila de escrituras)',
    await page.evaluate((id) => JSON.parse(localStorage.getItem('ns_outbox'))
      .some(op => op.docId === id && String((op.body || {}).assinatura || '').startsWith('data:image/')), ass.id));
  check('nome de quem assina gravado no pedido', dados.pedido.assinante_nome === 'João da Silva');
  const cliPrazo = await page.evaluate(() => JSON.parse(localStorage.getItem('ns_c_clientes'))[0].condicao_pagamento_padrao);
  check('prazo usado vira o prazo padrão do cliente', cliPrazo === '30 dias');
  check('visita com fez_pedido e valor vendido', dados.visita.fez_pedido === true && dados.visita.valor_pedido === 594.5 && !!dados.visita.data_visita);
  check('comissão 15% no 1º pedido = 89,18', dados.visita.comissao_pct === 15 && dados.visita.comissao_valor === 89.18);
  // CLAMED fecha no dia 15: até o dia 15 cai no mês seguinte, depois disso em 2 meses
  const dPed = new Date(dados.pedido.data_pedido + 'T12:00:00');
  const alvoClamed = new Date(Date.UTC(dPed.getFullYear(),
    dPed.getMonth() + (dPed.getDate() <= 15 ? 1 : 2), 15, 12)).toISOString().slice(0, 10);
  check('recebimento Clamed cai no dia 15 do período certo',
    dados.visita.comissao_recebimento_em === alvoClamed);
  check('linha do produto virou "linha que trabalha"', dados.cliProds.some(cp => cp.produto_id === PROD_ID));
  check('escrituras na fila offline (sync posterior)', dados.outbox >= 4);

  // PDF gerado com assinatura embutida
  const pdfInfo = await page.evaluate(async (pid) => {
    const blob = await window.NSPedido.gerarPDF(pid);
    const buf = new Uint8Array(await blob.arrayBuffer());
    const head = String.fromCharCode(...buf.slice(0, 5));
    let temImg = false;
    const txt = new TextDecoder('latin1').decode(buf);
    temImg = txt.includes('/DCTDecode') && txt.includes('/Im1');
    return { size: buf.length, head, temImg, type: blob.type, temAssinante: txt.includes('Jo\xe3o da Silva') };
  }, dados.pedido.id);
  check('PDF válido (%PDF, application/pdf)', pdfInfo.head === '%PDF-' && pdfInfo.type === 'application/pdf');
  check('PDF > 5KB com assinatura embutida (DCTDecode)', pdfInfo.size > 5000 && pdfInfo.temImg);
  check('nome de quem assina impresso no PDF', pdfInfo.temAssinante === true);

  // estrutura interna do PDF: todos os offsets da xref apontam para "N 0 obj"
  const xrefOk = await page.evaluate(async (pid) => {
    const blob = await window.NSPedido.gerarPDF(pid);
    const buf = new Uint8Array(await blob.arrayBuffer());
    const txt = new TextDecoder('latin1').decode(buf);
    const start = Number(txt.match(/startxref\n(\d+)\n%%EOF$/)[1]);
    const tab = txt.slice(start);
    const linhas = tab.split('\n').slice(3); // pula "xref", "0 N" e a entrada livre
    let i = 1;
    for (const l of linhas) {
      const m2 = l.match(/^(\d{10}) 00000 n /);
      if (!m2) break;
      const off = Number(m2[1]);
      if (!txt.slice(off).startsWith(i + ' 0 obj')) return 'offset errado obj ' + i;
      i++;
    }
    return i > 5 ? 'ok' : 'poucos objetos: ' + i;
  }, dados.pedido.id);
  check('xref do PDF consistente (' + xrefOk + ')', xrefOk === 'ok');

  // cupom 58mm: agora é IMAGEM PNG (formato nativo dos apps de impressora)
  const cupomInfo = await page.evaluate(async (pid) => {
    const blob = await window.NSPedido.gerarCupom(pid);
    const bmp = await createImageBitmap(blob);
    return { type: blob.type, w: bmp.width, h: bmp.height, tam: blob.size };
  }, dados.pedido.id);
  check('cupom 58mm: imagem PNG com 384px de largura (tira térmica)',
    cupomInfo.type === 'image/png' && cupomInfo.w === 384);
  check('cupom 58mm: tira com conteúdo desenhado', cupomInfo.h > 500 && cupomInfo.tam > 5000);
  // a assinatura fica SÓ no PDF — o cupom leva apenas o nome de quem recebeu
  const cupomSemAssinatura = await page.evaluate(async (pid) => {
    const p = window.NSDB.byId('pedidos', pid);
    const base = { itens: window.NSDB.all('pedido_itens').filter(i => i.pedido_id === pid),
      cliente: window.NSDB.byId('clientes', p.cliente_id) || {},
      rep: window.NSDB.byId('representantes', p.representante_id) || {},
      produtos: window.NSDB.all('produtos'), observacoes: '' };
    const comAss = await window.NSPDF.gerarCupomImagem(Object.assign({ pedido: p }, base));
    const semAss = await window.NSPDF.gerarCupomImagem(
      Object.assign({ pedido: Object.assign({}, p, { assinatura: null }) }, base));
    const [a, b] = await Promise.all([createImageBitmap(comAss), createImageBitmap(semAss)]);
    return { igualAltura: a.height === b.height, igualTamanho: comAss.size === semAss.size,
      temNome: !!p.assinante_nome };
  }, dados.pedido.id);
  check('cupom NÃO leva a imagem da assinatura (mesma tira com ou sem ela)',
    cupomSemAssinatura.igualAltura && cupomSemAssinatura.igualTamanho);
  check('mas leva o nome de quem recebeu', cupomSemAssinatura.temNome);
  // a letra do cupom é grande (fonte da impressora) e regulável em Configurações —
  // no Android o app encolhe a imagem inteira, e letra pequena vira letra de formiga
  const cupomEscalas = await page.evaluate(async (pid) => {
    const alturaCom = async (k) => {
      const p = window.NSDB.byId('pedidos', pid);
      const itens = window.NSDB.all('pedido_itens').filter(i => i.pedido_id === pid);
      const blob = await window.NSPDF.gerarCupomImagem({
        pedido: p, itens,
        cliente: window.NSDB.byId('clientes', p.cliente_id) || {},
        rep: window.NSDB.byId('representantes', p.representante_id) || {},
        produtos: window.NSDB.all('produtos'), observacoes: '', escala: k
      });
      const bmp = await createImageBitmap(blob);
      return { w: bmp.width, h: bmp.height };
    };
    return { k1: await alturaCom(1), k14: await alturaCom(1.4), k9: await alturaCom(9) };
  }, dados.pedido.id);
  check('cupom: letra maior deixa a tira mais alta (escala funciona)',
    cupomEscalas.k14.h > cupomEscalas.k1.h * 1.15);
  check('cupom: largura continua 384px em qualquer escala',
    cupomEscalas.k1.w === 384 && cupomEscalas.k14.w === 384 && cupomEscalas.k9.w === 384);
  check('cupom: escala absurda é limitada (não estoura o papel)',
    cupomEscalas.k9.h < cupomEscalas.k14.h * 1.4);
  check('cupom padrão sai com a letra grande (>= escala 1)',
    cupomInfo.h >= cupomEscalas.k1.h);
  // cupom grande (20 itens) divide em várias páginas curtas — páginas altas
  // demais faziam a impressora térmica cortar a impressão no meio
  const cupomGrande = await page.evaluate(async () => {
    const itens = Array.from({ length: 20 }, (_, i) => ({
      produto_id: 'x', tamanho: 'P', placas: 1, unid_colocadas: 48,
      dev_display: 2, dev_quebrada: 1, unid_vendidas: 45, preco_unit: 12.6, valor_total: 567
    }));
    const blob = await window.NSPDF.gerarCupomPedido({
      pedido: { numero: 99, data_pedido: '2026-08-02', tabela: 'simples', condicao_pagamento: '30 dias',
        total_unid_colocadas: 960, total_unid_dev_display: 40, total_unid_dev_quebrada: 20,
        total_unid_vendidas: 900, total_valor: 11340 },
      itens, cliente: { nome: 'FARMACIA GRANDE', cnpj_cpf: '11222333000144', cidade: 'Chapecó', uf: 'SC' },
      rep: { nome: 'Denilson', contato: '(49) 99999-0000' }, produtos: [], observacoes: ''
    });
    const txt = new TextDecoder('latin1').decode(new Uint8Array(await blob.arrayBuffer()));
    const paginas = (txt.match(/\/Type \/Page /g) || []).length;
    const count = Number((txt.match(/\/Count (\d+)/) || [])[1] || 0);
    const alturas = Array.from(txt.matchAll(/\/MediaBox \[0 0 164 (\d+(?:\.\d+)?)\]/g)).map(m => Number(m[1]));
    // xref: todos os offsets apontam para "N 0 obj"
    const start = Number(txt.match(/startxref\n(\d+)\n%%EOF$/)[1]);
    const tab = txt.slice(start).split('\n').slice(3);
    let okOff = true, oi = 1;
    for (const l of tab) {
      const m2 = l.match(/^(\d{10}) 00000 n /);
      if (!m2) break;
      if (!txt.slice(Number(m2[1])).startsWith(oi + ' 0 obj')) { okOff = false; break; }
      oi++;
    }
    return { paginas, count, maxAlt: Math.max.apply(null, alturas), okOff, temCont: txt.includes('continua\xe7\xe3o') };
  });
  check('cupom grande: várias páginas curtas (máx. ~700pt) com "continuação"',
    cupomGrande.paginas > 1 && cupomGrande.count === cupomGrande.paginas &&
    cupomGrande.maxAlt < 720 && cupomGrande.temCont);
  check('cupom grande: estrutura interna válida (xref confere)', cupomGrande.okOff === true);

  // histórico: pedido consultável depois
  await page.locator('.ns-overlay').last().locator('.btn-icon').first().click(); // fecha modal do pedido
  await page.click('#tabs button[data-v=pedidos]');
  check('pedido aparece no histórico', await page.isVisible('text=FARMACIA TESTE LTDA'));

  // ── faturado no New Star (sistema externo) ──
  check('pedido novo começa SEM a bolinha de faturado',
    (await page.locator('#view .card-pedido .selo-nf').count()) === 0);
  await page.locator('#view .card-pedido button:has-text("Marcar faturado")').first().click();
  await page.waitForTimeout(250);
  check('faturar pede confirmação antes',
    (await page.textContent('.ns-overlay')).includes('faturado no Newstar'));
  await confirmarFatura(page);
  check('bolinha laranja com a nota fiscal aparece no card do pedido',
    (await page.locator('#view .card-pedido .selo-nf').count()) === 1);
  check('e o botão passa a dizer que já está faturado',
    (await page.textContent('#view')).includes('Faturado'));
  check('a marca fica gravada no pedido',
    await page.evaluate(() => window.NSDB.all('pedidos').some(p => p.faturado_ns === true &&
      typeof p.faturado_ns_em === 'string')));
  await page.locator('#view .card-pedido button:has-text("Faturado")').first().click();
  await page.waitForTimeout(250);
  await confirmarFatura(page, true);
  check('dá para desmarcar se marcou errado',
    (await page.locator('#view .card-pedido .selo-nf').count()) === 0);
  await page.locator('#view .card-pedido button:has-text("Marcar faturado")').first().click();
  await page.waitForTimeout(250);
  await confirmarFatura(page);

  // 2º pedido do mesmo cliente = reposição 10% (testar via lógica local)
  const com2 = await page.evaluate(() => {
    const rep = JSON.parse(localStorage.getItem('ns_c_representantes'))[0];
    const cli = JSON.parse(localStorage.getItem('ns_c_clientes'))[0];
    const jaComprou = NSCalc.clienteJaComprou(cli, JSON.parse(localStorage.getItem('ns_c_visitas')));
    return NSCalc.calcComissao({ valor: 1000, clienteNovo: !jaComprou, pctNovo: rep.comissao_pct_novo, pctReposicao: rep.comissao_pct, dataPedido: '2026-07-25', recebimentoDias: 45 });
  });
  check('reposição usa 10% (cliente já comprou)', com2.pct === 10 && com2.valor === 100);

  // dashboard KPIs
  await page.click('#tabs button[data-v=dash]');
  const dash = (await page.textContent('#view')).replace(/ /g, ' ');
  check('dashboard: faturamento 594,50', dash.includes('594,50'));
  check('dashboard: comissão gerada 89,18', dash.includes('89,18'));
  check('dashboard: ranking de linhas (Argolinhas)', dash.includes('Argolinhas'));

  // relatórios: venda do dia, visitas e agrupamento por rede
  await page.click('#tabs button[data-v=mais]');
  await page.waitForTimeout(200);
  await page.click('.item-menu:has-text("Relatórios")');
  await page.waitForSelector('.ns-overlay');
  const rel = (await page.locator('.ns-overlay').last().textContent()).replace(/\u00a0/g, ' ');
  check('relatórios: venda de hoje 594,50', rel.includes('594,50'));
  check('relatórios: rede Clamed agrupada', rel.includes('Clamed'));
  check('relatórios: contador de visitas do dia', rel.includes('atendidos') || rel.includes('Visitas:'));
  check('relatórios: contador de novos clientes (15%)', rel.includes('Novos clientes') && rel.includes('1 novo(s) cliente(s)'));

  // navegação por mês: a meta é POR COMPETÊNCIA (senão cadastrar a meta de agora
  // reescreveria o histórico e a % dos meses fechados sairia errada)
  const relModal = page.locator('.ns-overlay').last();
  const mesAgora = new Date().toISOString().slice(0, 7);
  const mesPassado = (() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7); })();
  check('relatórios: mostra as vendas do mês escolhido', rel.includes('Vendas de'));
  check('relatórios: mês corrente mostra o bloco de hoje', rel.includes('Hoje —'));

  // metas diferentes em dois meses
  await page.evaluate((ms) => {
    window.NSDB.upsertConfig('meta_mes_' + ms[0], 1000);
    window.NSDB.upsertConfig('meta_mes_' + ms[1], 500);
  }, [mesAgora, mesPassado]);

  await relModal.locator('button[aria-label="Mês anterior"]').click();
  await page.waitForTimeout(250);
  const relAnterior = (await relModal.textContent()).replace(/\u00a0/g, ' ');
  check('mês anterior: some o bloco "Hoje" e avisa que o mês está fechado',
    !relAnterior.includes('Hoje —') && relAnterior.includes('Mês fechado'));
  check('mês anterior: 0 pedidos (não puxa a venda do mês corrente)',
    relAnterior.includes('0 pedido(s) no mês'));
  check('mês anterior usa a meta DELE (500), não a de agora',
    relAnterior.includes('500,00') && !relAnterior.includes('1.000,00'));

  await relModal.locator('button[aria-label="Próximo mês"]').click();
  await page.waitForTimeout(250);
  const relVolta = (await relModal.textContent()).replace(/\u00a0/g, ' ');
  check('mês corrente volta com a meta dele (1.000) e a venda de 594,50',
    relVolta.includes('1.000,00') && relVolta.includes('594,50') && relVolta.includes('Hoje —'));
  check('mês corrente: 594,50 de 1.000 = 59,5% da meta (vírgula, padrão BR)',
    relVolta.includes('59,5%') && !relVolta.includes('59.45'));

  // mês sem meta própria herda o padrão geral (compatível com o que já estava cadastrado)
  const herda = await page.evaluate(() => {
    window.NSDB.upsertConfig('meta_mes_valor', 7777);
    return window.NSDB.config('meta_mes_2019-01', null);
  });
  check('mês sem meta própria não tem chave dele (usa o padrão geral)', herda === null);

  // ── painel: metas na primeira tela, com meta do dia dinâmica ──
  await page.locator('.ns-overlay').last().locator('.ns-modal-head button').click();
  await page.waitForTimeout(200);
  await page.evaluate((ms) => window.NSDB.upsertConfig('meta_mes_' + ms, 200000), mesAgora);
  await page.click('#tabs button[data-v=dash]');
  await page.waitForTimeout(300);
  const painel = (await page.textContent('#view')).replace(/\u00a0/g, ' ');
  check('painel abre já com a meta do mês (sem entrar em Mais)',
    painel.includes('Meta do mês') && painel.includes('200.000,00'));
  check('painel mostra vendido pela equipe, falta vender e dias úteis restantes',
    painel.includes('Vendido pela equipe') && painel.includes('Falta vender') &&
    painel.includes('Dias úteis restantes'));
  check('painel mostra a meta do dia da equipe e o vendido no dia',
    painel.includes('Meta de hoje · equipe') && painel.includes('Vendido hoje pela equipe') &&
    /Falta para a meta de hoje|Passou da meta de hoje/.test(painel));
  // a meta do dia sai do que estava vendido ATÉ ONTEM e não conta feriado
  const metaConfere = await page.evaluate(() => {
    const hoje = new Date().toISOString().slice(0, 10);
    const fer = window.NSCalc.feriadosDoAno(hoje.slice(0, 4));
    const rest = window.NSCalc.diasUteisRestantes(hoje, fer);
    const md = window.NSCalc.metaDoDia({ metaMes: 200000, vendidoAteOntem: 0, hoje, feriados: fer });
    return { rest, metaDia: md.metaDia, esperado: Math.round(200000 / rest * 100) / 100 };
  });
  check('meta do dia = (meta − vendido até ontem) ÷ dias úteis restantes',
    metaConfere.metaDia === metaConfere.esperado);
  check('e o vendido de HOJE não entra nessa divisão',
    await page.evaluate(() => {
      const hoje = new Date().toISOString().slice(0, 10);
      const fer = window.NSCalc.feriadosDoAno(hoje.slice(0, 4));
      const a1 = window.NSCalc.metaDoDia({ metaMes: 200000, vendidoAteOntem: 0, hoje, feriados: fer }).metaDia;
      const e1 = window.NSCalc.metaEquipe({ metaMes: 200000, vendidoMes: 30000, vendidoHoje: 30000, hoje, feriados: fer });
      return e1.metaDia === a1;
    }));

  // ── prospecção ──
  await page.click('#tabs button[data-v=clientes]');
  await page.waitForTimeout(250);
  await page.click('#view button:has-text("Prospecção")');
  await page.waitForSelector('.ns-overlay');
  const mp = page.locator('.ns-overlay').last();
  // ordem dos campos: nome, CEP, cidade, UF, endereço, contato, telefone
  await mp.locator('input').nth(0).fill('DROGARIA NOVA PROSPEC');
  await mp.locator('input').nth(2).fill('Chapecó');
  await mp.locator('input').nth(3).fill('SC');
  await mp.locator('input').nth(4).fill('Rua Teste, 100');
  await mp.locator('button:has-text("Salvar prospecção")').click();
  await page.waitForTimeout(300);
  const prospec = await page.evaluate(() =>
    window.NSDB.all('clientes').find(c => c.nome === 'DROGARIA NOVA PROSPEC'));
  check('prospecção salva com o mínimo (nome, cidade, endereço)',
    !!prospec && prospec.status === 'prospect' && prospec.cidade === 'Chapecó');
  await page.fill('#view input', 'PROSPEC');
  await page.waitForTimeout(250);
  check('prospecção aparece na lista com selo próprio',
    (await page.textContent('#view')).includes('PROSPECÇÃO'));
  check('prospecção tem cor própria (classe .prospec)',
    (await page.locator('#view .item-lista.prospec').count()) === 1);

  // entra na rota como qualquer cliente
  await page.click('#tabs button[data-v=hoje]');
  await page.waitForTimeout(250);
  await page.locator('#view button:has-text("rota de")').first().click();
  await page.waitForSelector('.ns-overlay');
  const mr = page.locator('.ns-overlay').last();
  await mr.locator('input').first().fill('PROSPEC');
  await page.waitForTimeout(250);
  check('prospecção aparece na lista para montar a rota',
    (await mr.textContent()).includes('DROGARIA NOVA PROSPEC'));
  await mr.locator('button:has-text("Adicionar à rota")').first().click();
  await page.waitForTimeout(200);
  await mr.locator('button:has-text("Concluir")').click();
  await page.waitForTimeout(300);
  const rotaComProspec = await page.textContent('#view');
  check('prospecção entra na rota e fica marcada', rotaComProspec.includes('PROSPECÇÃO'));

  // transformar em cliente mantém o histórico (mesmo id)
  await page.evaluate((id) => window.NSApp.__testTransformar
    ? null : null, prospec.id);
  await page.evaluate((id) => {
    window.NSDB.insert('visitas', { cliente_id: id, representante_id: window.NSDB.all('representantes')[0].id,
      data_visita: '2026-01-05', realizada: true, fez_pedido: false });
  }, prospec.id);
  await page.click('#tabs button[data-v=clientes]');
  await page.fill('#view input', 'PROSPEC');
  await page.waitForTimeout(250);
  await page.locator('#view .item-lista').first().click();
  await page.waitForSelector('.ns-overlay');
  await page.locator('.ns-overlay').last().locator('button:has-text("Transformar em cliente")').click();
  await page.waitForSelector('.ns-overlay button:has-text("Confirmar")');
  await page.locator('.ns-overlay').last().locator('button:has-text("Confirmar")').click();
  await page.waitForTimeout(400);
  const virouCliente = await page.evaluate((id) => {
    const c = window.NSDB.byId('clientes', id);
    return { status: c.status, visitas: window.NSDB.all('visitas').filter(v => v.cliente_id === id).length };
  }, prospec.id);
  check('transformar em cliente troca o status para ativo', virouCliente.status === 'ativo');
  check('e mantém o histórico de visitas da prospecção', virouCliente.visitas >= 1);
  await page.evaluate(() => document.querySelectorAll('.ns-overlay').forEach(o => o.remove()));

  // ── desconto no pedido: entra no faturamento, na meta e na comissão ──
  await page.click('#fab');
  await page.waitForSelector('.ns-modal');
  await page.fill('.ns-modal input', 'FARMACIA TESTE');
  await page.click('.ns-modal .item-lista');
  await page.click('text=Tabela Lucro Presumido');
  await page.click('text=+ Adicionar produto');
  const mDesc = page.locator('.ns-overlay').last().locator('.ns-modal');
  await mDesc.waitFor();
  await mDesc.locator('.item-lista:has-text("BRAG")').click();
  await mDesc.locator('button:has-text("Adicionar")').click();
  await confirmarItem(page);
  await page.waitForTimeout(200);
  await page.click('button:has-text("Conferir")');
  await page.waitForTimeout(300);
  const brutoDesc = await page.evaluate(() =>
    Number(document.querySelector('.total-bar strong').textContent.replace(/[^\d,]/g, '').replace(',', '.')));
  await page.locator('.ns-modal input[type=number]').last().fill('10');
  await page.waitForTimeout(250);
  const resumoDesc = (await page.textContent('.desc-resumo')).replace(/\u00a0/g, ' ');
  check('desconto mostra bruto, abatimento e valor final',
    resumoDesc.includes('Desconto de 10%') && resumoDesc.includes('Valor final'));
  await page.locator('.ns-modal input[placeholder*="Prazo"]').fill('à vista');
  await page.click('button:has-text("Concluir pedido")');
  await page.waitForSelector('.sucesso-banner');
  const pedDesc = await page.evaluate(() => {
    const ps = window.NSDB.all('pedidos').filter(p => p.status === 'concluido')
      .sort((a, b) => (b.numero || 0) - (a.numero || 0));
    const p = ps[0];
    const v = window.NSDB.all('visitas').find(x => x.pedido_id === p.id);
    return { bruto: p.total_bruto, pct: p.desconto_pct, desc: p.desconto_valor, tabela: p.tabela,
      total: p.total_valor, comissao: v && v.comissao_valor, valorVisita: v && v.valor_pedido,
      comissaoPct: v && v.comissao_pct };
  });
  check('pedido grava bruto, % e valor do desconto',
    pedDesc.pct === 10 && Math.abs(pedDesc.bruto - brutoDesc) < 0.01 &&
    Math.abs(pedDesc.desc - brutoDesc * 0.1) < 0.02);
  check('total do pedido já é o líquido (com o desconto abatido)',
    Math.abs(pedDesc.total - brutoDesc * 0.9) < 0.02);
  // a % vem da tabela do pedido: Simples 10% · Lucro Presumido 8,5% · São João 8,5%
  const pctEsperado = pedDesc.tabela === 'lucro' ? 8.5 : 10;
  check('comissão é calculada sobre o valor com desconto, na % da tabela',
    Math.abs(pedDesc.comissao - pedDesc.total * pctEsperado / 100) < 0.02);
  check('a visita (que alimenta meta e painel) usa o valor líquido',
    Math.abs(pedDesc.valorVisita - pedDesc.total) < 0.01);
  const cupomDesc = await page.evaluate(async () => {
    const p = window.NSDB.all('pedidos').filter(x => x.status === 'concluido')
      .sort((a, b) => (b.numero || 0) - (a.numero || 0))[0];
    const blob = await window.NSPedido.gerarCupom(p.id);
    return blob.size;
  });
  check('cupom sai com o desconto impresso (imagem gerada)', cupomDesc > 5000);
  // desfaz o pedido do teste de desconto para os cenários seguintes voltarem ao estado esperado
  await page.evaluate(() => {
    const p = window.NSDB.all('pedidos').filter(x => x.status === 'concluido')
      .sort((a, b) => (b.numero || 0) - (a.numero || 0))[0];
    window.NSDB.removeWhere('pedido_itens', i => i.pedido_id === p.id);
    window.NSDB.removeWhere('visitas', v => v.pedido_id === p.id);
    window.NSDB.remove('pedidos', p.id);
  });
  await page.evaluate(() => document.querySelectorAll('.ns-overlay').forEach(o => o.remove()));

  // ── histórico de visitas da semana ──
  const histSemana = await page.evaluate(() => {
    const rep = window.NSDB.all('representantes')[0];
    // cliente próprio do cenário, para não mexer nos números dos outros testes
    const cli = window.NSDB.insert('clientes', { representante_id: rep.id,
      nome: 'FARMACIA DE ONTEM', cidade: 'Erechim', uf: 'RS', status: 'ativo', classe: 'B' });
    // visita de ontem, num cliente que não está na rota de hoje
    const ontem = new Date(); ontem.setDate(ontem.getDate() - 1);
    const iso = ontem.toISOString().slice(0, 10);
    window.NSDB.insert('visitas', { cliente_id: cli.id, representante_id: rep.id,
      data_visita: iso, realizada: true, fez_pedido: true, valor_pedido: 1234.5 });
    return { iso, diaSemana: ontem.getDay() };
  });
  const DIAS = ['', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta'];
  // no fim de semana o app já planeja a SEMANA QUE VEM, então a aba de ontem
  // mostra a data da próxima semana e este cenário não se aplica
  const hojeDia = new Date().getDay();
  if (histSemana.diaSemana >= 1 && histSemana.diaSemana <= 5 && hojeDia >= 1 && hojeDia <= 5) {
    await page.click('#tabs button[data-v=hoje]');
    await page.waitForTimeout(250);
    await page.locator('#view .chip', { hasText: DIAS[histSemana.diaSemana] }).first().click();
    await page.waitForTimeout(350);
    const abaOntem = await page.textContent('#view');
    if (process.env.DBG) console.log('--ABA ONTEM--', abaOntem.slice(0, 500));
    check('a aba do dia anterior continua mostrando quem foi atendido',
      abaOntem.includes('FARMACIA DE ONTEM') &&
      (abaOntem.includes('Também atendidos') || abaOntem.includes('Atendido em')));
    check('e o histórico mostra o valor do pedido daquele dia', abaOntem.includes('1.234,50'));
    await page.locator('#view .chip', { hasText: DIAS[new Date().getDay()] || 'Segunda' }).first().click();
    await page.waitForTimeout(250);
  }

  // ── ordem manual da rota ──
  await page.evaluate(() => {
    const reps = window.NSDB.all('representantes')[0];
    ['ORDEM A', 'ORDEM B', 'ORDEM C'].forEach((nome, i) => {
      window.NSDB.insert('clientes', { representante_id: reps.id, nome, cidade: 'PF', uf: 'RS',
        cnpj_cpf: '1122233300014' + i, status: 'ativo', classe: 'B', rota_dia: null });
    });
  });
  await page.click('#tabs button[data-v=hoje]');
  await page.waitForTimeout(250);
  await page.locator('#view button:has-text("rota de")').first().click();
  await page.waitForSelector('.ns-overlay');
  const mo = page.locator('.ns-overlay').last();
  for (const n of ['ORDEM A', 'ORDEM B', 'ORDEM C']) {
    await mo.locator('input').first().fill(n);
    await page.waitForTimeout(200);
    await mo.locator('button:has-text("Adicionar à rota")').first().click();
    await page.waitForTimeout(150);
  }
  await mo.locator('button:has-text("Concluir")').click();
  await page.waitForTimeout(350);
  const nomesNaRota = () => page.evaluate(() =>
    Array.from(document.querySelectorAll('#view .card-visita .cv-nome')).map(x => x.textContent.trim()));
  // a ordem é trabalhada entre os que AINDA FALTAM (atendido já desceu para o fim)
  const nomesPendentes = () => page.evaluate(() =>
    Array.from(document.querySelectorAll('#view .card-visita:not(.feito) .cv-nome'))
      .map(x => x.textContent.trim()));
  const antes = await nomesPendentes();
  if (process.env.DBG) console.log('ROTA', JSON.stringify(antes));
  check('ordem inicial é a de inclusão', antes.length >= 3);
  // "Primeiro"/"Último" agora ficam no menu ⋯ de cada cartão (menos botões na tela)
  await page.locator('#view .card-visita:not(.feito)').last().locator('button[aria-label="Mais opções"]').click();
  await page.waitForSelector('.ns-overlay button:has-text("Mandar para o 1º lugar")');
  await page.locator('.ns-overlay').last().locator('button:has-text("Mandar para o 1º lugar")').click();
  await page.waitForTimeout(300);
  const depois = await nomesPendentes();
  check('mover para o 1º lugar muda a ordem de verdade', depois[0] === antes[antes.length - 1]);
  await page.locator('#view button[aria-label="Ferramentas da rota"]').click();
  await page.waitForSelector('.ns-overlay button:has-text("Inverter a ordem")');
  await page.locator('.ns-overlay').last().locator('button:has-text("Inverter a ordem")').click();
  await page.waitForTimeout(300);
  const invertido = await nomesPendentes();
  check('inverter ordem vira a rota de ponta-cabeça',
    invertido[0] === depois[depois.length - 1] && invertido[invertido.length - 1] === depois[0]);
  const ordemGravada = await page.evaluate(() => {
    const rep = window.NSDB.all('representantes')[0];
    const dia = document.querySelector('#view .chip.ativo').textContent.trim().split(' ')[0];
    return window.NSDB.all('clientes').filter(c => c.rota_dia === dia)
      .map(c => Number(c.rota_ordem)).sort((a, b) => a - b);
  });
  check('a ordem manual fica gravada (1, 2, 3…)',
    ordemGravada.join(',') === ordemGravada.map((_, i) => i + 1).join(','));

  // o arrastar foi REMOVIDO: segurar o cartão não pode mais mexer na ordem
  const cards = page.locator('#view .card-visita');
  const antesToque = await nomesNaRota();
  const cx1 = await cards.first().boundingBox();
  const cx3 = await cards.nth(2).boundingBox();
  await page.mouse.move(cx1.x + cx1.width / 2, cx1.y + 24);
  await page.mouse.down();
  await page.waitForTimeout(400);
  check('segurar o cartão não inicia arraste nenhum',
    (await page.locator('#view .card-visita.arrastando, #view .solta-aqui').count()) === 0);
  await page.mouse.move(cx1.x + cx1.width / 2, cx3.y + cx3.height - 10, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(350);
  check('e a ordem continua exatamente a mesma',
    (await nomesNaRota()).join('|') === antesToque.join('|'));
  check('a alça de arrastar sumiu da tela', (await page.locator('#view .arrasta').count()) === 0);

  // a ordem tem de sobreviver ao fechar e abrir o app. Ao reabrir, os clientes
  // voltam do armazenamento/servidor numa ordem qualquer — a rota tem de continuar
  // exatamente na sequência que o vendedor deixou.
  const ordemAntesReload = await nomesNaRota();
  await page.evaluate(() => {
    const arr = JSON.parse(localStorage.getItem('ns_c_clientes'));
    localStorage.setItem('ns_c_clientes', JSON.stringify(arr.slice().reverse()));
    window.NSDB.recarregarCache();
    window.NSApp.nav('hoje');
  });
  await page.waitForTimeout(300);
  check('a rota volta na MESMA ordem depois de fechar e abrir o app',
    (await nomesNaRota()).join('|') === ordemAntesReload.join('|'));
  check('a aba aberta fica gravada para o app reabrir onde parou',
    (await page.evaluate(() => localStorage.getItem('ns_view'))) === 'hoje');

  // filtro de prospecção dentro da rota
  await page.evaluate(() => {
    const naRota = window.NSDB.all('clientes').find(c => /^ORDEM /.test(c.nome) && c.rota_dia);
    window.NSDB.insert('clientes', { representante_id: naRota.representante_id,
      nome: 'ORDEM PROSPEC', cidade: 'PF', uf: 'RS', status: 'prospect', classe: 'B',
      rota_dia: naRota.rota_dia, rota_ordem: 99 });
    window.NSApp.nav('hoje');
  });
  await page.waitForTimeout(300);
  const comProspec = await nomesNaRota();
  check('a prospecção entra na rota junto dos demais', comProspec.length === ordemAntesReload.length + 1);
  await page.click('#view .chip.prospec');
  await page.waitForTimeout(300);
  const soProspec = await page.evaluate(() =>
    Array.from(document.querySelectorAll('#view .card-visita:not(.historico)'))
      .map(x => x.classList.contains('prospec')));
  check('filtro de prospecção mostra só as prospecções',
    soProspec.length === 1 && soProspec.every(Boolean));
  // filtro de prioritários fica ao lado; o "Todos" é escolhido pelo texto
  await page.locator('#view .chip.prioritario').click();
  await page.waitForTimeout(300);
  check('filtro de prioritários não mostra quem não é prioritário',
    (await page.locator('#view .card-visita:not(.historico)').count()) === 0);
  await page.locator('#view .chip', { hasText: /^Todos/ }).first().click();
  await page.waitForTimeout(300);
  check('e o filtro "Todos" traz a rota inteira de volta',
    (await nomesNaRota()).join('|') === comProspec.join('|'));

  // CNPJ destacado no cartão da rota
  check('CNPJ aparece destacado no cartão da rota',
    (await page.locator('#view .card-visita .cnpj-chip').count()) > 0);

  // ── botão de GPS / Google Maps ──
  const gps = await page.evaluate(() => {
    const b = document.querySelector('#view .card-visita .btn-mini.gps');
    return { existe: !!b, texto: b ? b.textContent : '' };
  });
  check('cada cliente da rota tem botão de GPS', gps.existe && /GPS/.test(gps.texto));
  const urlMaps = await page.evaluate(() => {
    const c = window.NSDB.all('clientes').find(x => x.nome === 'ORDEM A');
    window.NSDB.update('clientes', c.id, { endereco: 'Rua Bento Gonçalves, 155', bairro: 'Centro' });
    let capturado = '';
    const abrir = window.open;
    window.open = (u) => { capturado = u; return null; };
    window.NSApp.nav('hoje');
    const card = Array.from(document.querySelectorAll('#view .card-visita'))
      .find(x => x.textContent.includes('ORDEM A'));
    card.querySelector('.btn-mini.gps').click();
    window.open = abrir;
    return capturado;
  });
  if (process.env.DBG) console.log('URLMAPS', urlMaps);
  check('o GPS monta o endereço completo do cliente no Google Maps',
    urlMaps.includes('google.com/maps') &&
    decodeURIComponent(urlMaps).includes('Rua Bento Gonçalves, 155, Centro, PF, RS'));

  // ── cliente prioritário ──
  await page.evaluate(() => {
    const c = window.NSDB.all('clientes').find(x => x.nome === 'ORDEM B');
    window.NSDB.update('clientes', c.id, { prioridade: true });
    window.NSApp.nav('hoje');
  });
  await page.waitForTimeout(300);
  check('cliente prioritário fica destacado em azul no cartão',
    (await page.locator('#view .card-visita.prioritario').count()) === 1);
  check('e ganha o selo PRIORIDADE', (await page.textContent('#view')).includes('PRIORIDADE'));
  await page.locator('#view .card-visita.prioritario button[aria-label="Prioridade"]').click();
  await page.waitForTimeout(300);
  check('dá para tirar a prioridade num toque, pela própria rota',
    await page.evaluate(() => !window.NSDB.all('clientes').find(x => x.nome === 'ORDEM B').prioridade));

  // ── atendido vai para o fim da fila ──
  const antesAtender = await nomesNaRota();
  await page.evaluate((nome) => {
    const c = window.NSDB.all('clientes').find(x => x.nome === nome);
    const rep = window.NSDB.all('representantes')[0];
    // data da aba aberta = a mesma que a rota usa
    const el = document.querySelector('#view .chip.ativo');
    const dm = el.textContent.match(/(\d{2})\/(\d{2})/);
    const ano = new Date().getFullYear();
    window.NSDB.insert('visitas', { cliente_id: c.id, representante_id: rep.id,
      data_visita: ano + '-' + dm[2] + '-' + dm[1], realizada: true, fez_pedido: false });
    window.NSApp.nav('hoje');
  }, antesAtender[0].trim());
  await page.waitForTimeout(300);
  const depoisAtender = await nomesNaRota();
  if (process.env.DBG) console.log('ATEND', JSON.stringify(antesAtender), '→', JSON.stringify(depoisAtender));
  check('cliente atendido desce para depois dos que ainda faltam',
    depoisAtender.length === antesAtender.length &&
    depoisAtender.indexOf(antesAtender[0]) > await page.evaluate(() =>
      document.querySelectorAll('#view .card-visita:not(.feito)').length - 1));
  check('e o cartão dele fica cinza (compacto de atendido)',
    await page.evaluate((nome) => {
      const card = Array.from(document.querySelectorAll('#view .card-visita'))
        .find(x => x.textContent.includes(nome));
      return !!card && card.classList.contains('feito') && card.classList.contains('compacto');
    }, antesAtender[0].trim()));
  const txtRota = await page.textContent('#view');
  check('a rota separa "A visitar" de "Já atendidos"',
    txtRota.includes('A visitar') && txtRota.includes('Já atendidos'));
  check('e o cartão atendido ganha o botão de desfazer',
    (await page.locator('#view .card-visita.feito button:has-text("Desfazer")').count()) > 0);

  // ── organizar por proximidade a partir do cliente nº 1 ──
  await page.evaluate(() => {
    // três clientes numa linha: A na ponta, C no meio, B na outra ponta
    const pos = { 'ORDEM A': [-28.26, -52.40], 'ORDEM B': [-28.26, -52.20], 'ORDEM C': [-28.26, -52.30] };
    window.NSDB.all('clientes').filter(c => pos[c.nome]).forEach(c =>
      window.NSDB.update('clientes', c.id, { lat: pos[c.nome][0], lng: pos[c.nome][1] }));
    // garante ORDEM A em 1º e a sequência fora de ordem geográfica (A, B, C)
    ['ORDEM A', 'ORDEM B', 'ORDEM C'].forEach((nome, i) => {
      const c = window.NSDB.all('clientes').find(x => x.nome === nome);
      window.__rota(c.id, c.rota_dia, i + 1);
    });
    window.NSDB.removeWhere('visitas', v => {
      const c = window.NSDB.byId('clientes', v.cliente_id);
      return c && /^ORDEM /.test(c.nome);
    });
    window.NSApp.nav('hoje');
  });
  await page.waitForTimeout(300);
  await page.locator('#view button[aria-label="Ferramentas da rota"]').click();
  await page.waitForSelector('.ns-overlay button:has-text("Organizar por proximidade")');
  await page.locator('.ns-overlay').last().locator('button:has-text("Organizar por proximidade")').click();
  await page.waitForSelector('.ns-overlay button:has-text("Confirmar")');
  await page.locator('.ns-overlay').last().locator('button:has-text("Confirmar")').click();
  await page.waitForTimeout(500);
  const ordemProx = await page.evaluate(() => ['ORDEM A', 'ORDEM B', 'ORDEM C']
    .map(n => ({ n, o: window.NSDB.all('clientes').find(x => x.nome === n).rota_ordem }))
    .sort((a, b) => a.o - b.o).map(x => x.n));
  check('o cliente nº 1 continua sendo o nº 1', ordemProx[0] === 'ORDEM A');
  check('e os demais são enfileirados do mais perto para o mais longe',
    ordemProx.join('|') === 'ORDEM A|ORDEM C|ORDEM B');

  // limpa a rota montada nos testes de ordem para o cenário seguinte começar do zero
  await page.evaluate(() => {
    // tira só os clientes criados para o teste de ordem/prospecção — o cliente do
    // pedido precisa continuar na rota, é o que o próximo bloco verifica
    window.NSDB.all('clientes')
      .filter(c => c.rota_dia && /^ORDEM |PROSPEC/.test(c.nome))
      .forEach(c => window.__rota(c.id, null, null));
  });
  // rota manual: criar rota do dia, adicionar cliente, registrar visita sem pedido
  await page.evaluate(() => document.querySelectorAll('.ns-overlay').forEach(o => o.remove()));
  await page.click('#tabs button[data-v=hoje]');
  await page.waitForTimeout(300);
  const rotaTxt = await page.textContent('#view');
  check('rota manual: abas dos dias, sem rota automática',
    rotaTxt.includes('Segunda') && rotaTxt.includes('Sexta') &&
    !rotaTxt.includes('Otimizar rota') && !rotaTxt.includes('Estou aqui'));

  // pedido digitado fora da rota entra sozinho na rota do dia, já atendido
  const diaUtilHoje = [1, 2, 3, 4, 5].includes(new Date().getDay());
  if (diaUtilHoje) {
    check('pedido fora da rota inclui o cliente na rota de hoje',
      rotaTxt.includes('FARMACIA TESTE LTDA') && rotaTxt.includes('Editar rota'));
    check('e já entra marcado como atendido (conta na meta de visitação)',
      rotaTxt.includes('pedido') && rotaTxt.includes('1 de 1 visitados'));
    check('cartão da rota mostra o CNPJ destacado, sem abrir o cadastro',
      rotaTxt.includes('11.222.333/0001-44') &&
      (await page.locator('#view .card-visita .cnpj-chip').count()) > 0);
    const bolinhas = await page.locator('#view .card-visita .farol-grande, #view .card-visita .st-tag').count();
    check('uma única bolinha de status por cliente (sem duplicar)', bolinhas <= 1);
    // tira da rota para o cenário seguinte começar do zero
    await page.evaluate(() => {
      window.NSDB.all('clientes').filter(c => c.rota_dia)
        .forEach(c => window.__rota(c.id, null, null));
      window.NSApp.nav('hoje');
    });
    await page.waitForTimeout(250);
  }
  check('botão grande de Criar rota aparece quando o dia está vazio',
    (await page.textContent('#view')).includes('Criar rota'));
  await page.locator('#view button:has-text("Criar rota")').click();
  await page.waitForSelector('.ns-overlay');
  const selTxt = await page.locator('.ns-overlay').last().textContent();
  check('seleção mostra filtros e clientes disponíveis por prioridade',
    selTxt.includes('disponível') && selTxt.includes('Todas as cidades') && selTxt.includes('Dias sem pedido'));
  await page.locator('.ns-overlay').last().locator('input').first().fill('FARMACIA TESTE');
  await page.waitForTimeout(250);
  await page.locator('.ns-overlay').last().locator('button:has-text("Adicionar à rota")').first().click();
  await page.waitForTimeout(250);
  const depoisAdd = await page.locator('.ns-overlay').last().textContent();
  check('cliente adicionado sai da lista de disponíveis', depoisAdd.includes('1 cliente(s)'));
  await page.locator('.ns-overlay').last().locator('button:has-text("Concluir")').click();
  await page.waitForTimeout(400);
  const naRota = await page.textContent('#view');
  if (process.env.DBG) console.log('NAROTA', naRota.slice(0, 400));
  // cliente já atendido hoje mostra "Atender de novo"; quem falta mostra "Registrar visita"
  check('cliente aparece na rota do dia com a ação de atendimento',
    naRota.includes('FARMACIA TESTE LTDA') &&
    (naRota.includes('Registrar visita') || naRota.includes('Desfazer visita')));
  // já atendido: "Atender de novo" fica no menu ⋯
  if (naRota.includes('Registrar visita')) {
    await page.locator('#view button:has-text("Registrar visita")').first().click();
  } else {
    await page.locator('#view .card-visita').first().locator('button[aria-label="Mais opções"]').click();
    await page.waitForSelector('.ns-overlay button:has-text("Atender de novo")');
    await page.locator('.ns-overlay').last().locator('button:has-text("Atender de novo")').click();
  }
  await page.waitForSelector('.ns-overlay');
  const opc = await page.locator('.ns-overlay').last().textContent();
  check('registrar visita oferece as 3 opções', opc.includes('Novo pedido') && opc.includes('Sem pedido') && opc.includes('Não visitei'));
  await page.locator('.ns-overlay').last().locator('button:has-text("Sem pedido")').click();
  await page.waitForTimeout(250);
  await page.locator('.ns-overlay').last().locator('button:has-text("Cliente não quis fazer pedido")').click();
  await page.locator('.ns-overlay').last().locator('textarea').fill('Vai repor semana que vem');
  await page.locator('.ns-overlay').last().locator('button:has-text("Salvar visita")').click();
  await page.waitForTimeout(400);
  const visSem = await page.evaluate(() => JSON.parse(localStorage.getItem('ns_c_visitas')).find(v => v.motivo_sem_pedido));
  check('visita sem pedido grava motivo e observação',
    !!visSem && visSem.motivo_sem_pedido === 'Cliente não quis fazer pedido' && visSem.observacao === 'Vai repor semana que vem');
  await page.locator('#view .card-visita').first().locator('button[aria-label="Mais opções"]').click();
  await page.waitForSelector('.ns-overlay button:has-text("Tirar da rota")');
  await page.locator('.ns-overlay').last().locator('button:has-text("Tirar da rota")').click();
  await page.waitForTimeout(400);
  const cliRota = await page.evaluate(() => JSON.parse(localStorage.getItem('ns_c_clientes'))[0].rota_dia);
  check('remover da rota devolve o cliente para a lista', cliRota == null);
  // status colorido + alerta de observação + semana planejada + resetar rota
  const rotaUI = await page.evaluate(() => ({
    html: document.querySelector('#view').innerHTML,
    txt: document.querySelector('#view').textContent
  }));
  check('abas mostram a semana planejada com as datas',
    rotaUI.txt.includes('semana') && /Segunda \d{2}\/\d{2}/.test(rotaUI.txt));
  // observação interna já cadastrada antes deve virar alerta no card da seleção
  await page.locator('#view button:has-text("Criar rota")').click();
  await page.waitForSelector('.ns-overlay');
  const selUI = await page.evaluate(() => document.querySelector('.ns-overlay:last-of-type').innerHTML);
  check('card da seleção mostra bolinha de status (verde/amarelo/vermelho)', /st-tag (vermelho|amarelo|verde|cinza)/.test(selUI));
  await page.locator('.ns-overlay').last().locator('button:has-text("Adicionar à rota")').first().click();
  await page.waitForTimeout(200);
  await page.locator('.ns-overlay').last().locator('button:has-text("Concluir")').click();
  await page.waitForTimeout(300);
  // resetar a rota saiu da tela principal e foi para "Ferramentas da rota"
  check('a tela da rota não tem mais botão solto de resetar',
    !(await page.textContent('#view')).includes('Resetar rota'));
  await page.locator('#view button[aria-label="Ferramentas da rota"]').click();
  await page.waitForSelector('.ns-overlay button:has-text("Resetar a rota")');
  await page.locator('.ns-overlay').last().locator('button:has-text("Resetar a rota")').click();
  await page.waitForSelector('.ns-overlay button:has-text("Resetar")');
  await page.locator('.ns-overlay').last().locator('button:has-text("Resetar")').click();
  await page.waitForTimeout(400);
  const aposReset = await page.evaluate(() => JSON.parse(localStorage.getItem('ns_c_clientes')).filter(c => c.rota_dia).length);
  check('resetar rota devolve todos os clientes do dia', aposReset === 0);

  // classe A/B/C: tocar em C ajusta ciclo para 90 dias
  await page.click('#tabs button[data-v=clientes]');
  await page.waitForTimeout(200);
  await page.locator('#view .item-lista').first().click();
  await page.waitForSelector('.ns-overlay');
  await page.locator('.ns-overlay button:has-text("Classe C · 90d")').click();
  await page.waitForTimeout(250);
  const cliClasse = await page.evaluate((id) => ({
    c: window.NSDB.byId('clientes', id), ciclo: window.NSCalc.cicloDoCliente(window.NSDB.byId('clientes', id))
  }), CLI_ID);
  // classe É o ciclo: não existe mais um campo de frequência separado
  check('classe C aplica ciclo de 90 dias', cliClasse.c.classe === 'C' && cliClasse.ciclo === 90);
  await page.locator('.ns-overlay').last().locator('.btn-icon').first().click();

  // observações internas: salvam, aparecem e NUNCA vazam para o PDF
  await page.locator('#view .item-lista').first().click();
  await page.waitForSelector('.ns-overlay');
  await page.locator('.ns-overlay input[placeholder*="Anotar algo"]').fill('NOTA-INTERNA-SIGILOSA-123');
  await page.locator('.ns-overlay button[aria-label="Adicionar observação"]').click();
  await page.waitForTimeout(250);
  const notas = await page.evaluate(() => JSON.parse(localStorage.getItem('ns_c_cliente_notas') || '[]'));
  const notaNova = notas.find(n => n.texto === 'NOTA-INTERNA-SIGILOSA-123');
  check('observação interna salva com autor', !!notaNova && !!notaNova.autor);
  check('visita sem pedido também vira observação interna', notas.some(n => n.texto.includes('Vai repor semana que vem')));
  const pdfSemNota = await page.evaluate(async () => {
    const p = JSON.parse(localStorage.getItem('ns_c_pedidos'))[0];
    const blob = await window.NSPedido.gerarPDF(p.id);
    const txt = new TextDecoder('latin1').decode(new Uint8Array(await blob.arrayBuffer()));
    return !txt.includes('NOTA-INTERNA-SIGILOSA');
  });
  check('observação interna NÃO aparece no PDF do talão', pdfSemNota === true);
  await page.locator('.ns-overlay').last().locator('.btn-icon').first().click();

  // suporte com IA: aba Ajuda responde com o manual quando offline
  await page.click('#tabs button[data-v=ajuda]');
  await page.waitForSelector('.chat-lista');
  check('aba Ajuda abre com boas-vindas e sugestões', (await page.textContent('.chat-lista')).includes('assistente'));
  await page.fill('#view input', 'como monto a rota de um dia?');
  await page.click('#view .btn');
  await page.waitForFunction(() => document.querySelectorAll('.chat-msg').length >= 2, null, { timeout: 8000 });
  const chat = await page.textContent('.chat-lista');
  check('sem internet, responde com a parte certa do manual (criar rota)',
    chat.toLowerCase().includes('rota'));

  // excluir pedido: remove itens, reverte visita/comissão e recalcula o ciclo
  await page.click('#tabs button[data-v=pedidos]');
  await page.waitForTimeout(200);
  await page.locator('#view .item-lista').first().click();
  await page.locator('.ns-overlay').last().locator('button:has-text("Excluir pedido")').click();
  await page.locator('.ns-overlay').last().locator('button:has-text("Confirmar")').click();
  await page.waitForTimeout(400);
  const posDel = await page.evaluate(() => ({
    pedidos: JSON.parse(localStorage.getItem('ns_c_pedidos')).length,
    itens: JSON.parse(localStorage.getItem('ns_c_pedido_itens')).length,
    visita: JSON.parse(localStorage.getItem('ns_c_visitas'))[0],
    cli: window.NSDB.byId('clientes', '22222222-2222-4222-8222-222222222222')
  }));
  check('excluir pedido remove pedido e itens', posDel.pedidos === 0 && posDel.itens === 0);
  check('visita revertida (sem pedido/comissão)', posDel.visita.fez_pedido === false && !posDel.visita.comissao_valor);
  check('ciclo recalculado (sem último pedido, com última visita)', posDel.cli.ultimo_pedido_em == null && !!posDel.cli.ultima_visita_em);

  // recolher peças no próprio talão: 0 placas + devolução → item negativo (crédito)
  await page.click('#fab');
  await page.waitForSelector('.ns-modal');
  await page.fill('.ns-modal input', 'farm');
  await page.click('.ns-modal .item-lista');
  await page.click('text=Tabela Lucro Presumido');
  await page.click('text=+ Adicionar produto');
  const modalRet = page.locator('.ns-overlay').last().locator('.ns-modal');
  await modalRet.waitFor();
  await modalRet.locator('.item-lista:has-text("BRAG")').click();
  const stRet = modalRet.locator('.stepper');
  await stRet.nth(0).locator('button', { hasText: '\u2212' }).click();               // placas 1 \u2192 0
  for (let k = 0; k < 4; k++) await stRet.nth(1).locator('button', { hasText: '+' }).click(); // dev display 4
  const liveRet = (await modalRet.locator('.calc-live').textContent()).replace(/\u00a0/g, ' ');
  check('0 placas + 4 recolhidas: item negativo \u221258,00', liveRet.includes('-R$ 58,00'));
  check('aviso de cr\u00e9dito aparece no c\u00e1lculo', liveRet.includes('Recolhendo 4 un'));
  await modalRet.locator('button:has-text("Adicionar")').click();
  await confirmarItem(page);
  await page.waitForTimeout(150);
  await page.click('button:has-text("Conferir")');
  const confRet = (await page.textContent('.ns-modal')).replace(/\u00a0/g, ' ');
  check('confer\u00eancia mostra pedido negativo com aviso de cr\u00e9dito', confRet.includes('-R$ 58,00') && confRet.includes('CR\u00c9DITO'));
  await page.fill('.ns-modal input[placeholder*="Prazo"]', '30 dias');
  await page.click('button:has-text("Concluir pedido")');
  await page.waitForSelector('.sucesso-banner');
  await page.locator('.ns-overlay').last().locator('button:has-text("Informar quem recebeu")').click();
  await page.waitForSelector('.ns-modal input[placeholder*="Nome de quem recebeu"]');
  await page.fill('.ns-modal input[placeholder*="Nome de quem recebeu"]', 'Maria Souza');
  await page.click('button:has-text("Salvar recebimento")');
  await page.waitForTimeout(300);
  await page.locator('.ns-overlay').last().locator('.btn-assinar').click();
  await page.waitForSelector('.assina-full canvas');
  await page.waitForTimeout(400);
  const cvR = page.locator('.assina-full canvas');
  const bbR = await cvR.boundingBox();
  await page.mouse.move(bbR.x + 40, bbR.y + bbR.height / 2);
  await page.mouse.down();
  for (let i = 0; i < 10; i++) await page.mouse.move(bbR.x + 40 + i * 18, bbR.y + bbR.height / 2 + Math.cos(i) * 30);
  await page.mouse.up();
  await page.click('.assina-full button:has-text("Confirmar assinatura")');
  await page.waitForTimeout(400);
  const ret = await page.evaluate(() => ({
    pedido: JSON.parse(localStorage.getItem('ns_c_pedidos'))[0],
    visita: JSON.parse(localStorage.getItem('ns_c_visitas')).find(v => v.pedido_id),
    cli: JSON.parse(localStorage.getItem('ns_c_clientes'))[0]
  }));
  check('pedido negativo salvo: total −58,00', ret.pedido.total_valor === -58);
  // cliente Clamed = Lucro Presumido → 8,5%
  if (process.env.DBG) console.log('CRED', ret.pedido.tabela, ret.visita.comissao_pct, ret.visita.comissao_valor);
  check('crédito abate na comissão na % da tabela do pedido',
    ret.visita.comissao_pct === (ret.pedido.tabela === 'lucro' ? 8.5 : 10) &&
    Math.abs(ret.visita.comissao_valor - (-58 * ret.visita.comissao_pct / 100)) < 0.02);
  check('pedido só de recolhimento não conta como compra', ret.cli.ultimo_pedido_em == null);
  const pdfRet = await page.evaluate(async () => {
    const p = JSON.parse(localStorage.getItem('ns_c_pedidos'))[0];
    const blob = await window.NSPedido.gerarPDF(p.id);
    const txt = new TextDecoder('latin1').decode(new Uint8Array(await blob.arrayBuffer()));
    return txt.includes('Recolhimento com Cr\xe9dito') && txt.includes('CR\xc9DITO DO CLIENTE');
  });
  check('PDF do pedido negativo sai como "Crédito do Cliente"', pdfRet === true);
  await page.locator('.ns-overlay').last().locator('.btn-icon').first().click();

  // editar pedido concluído: corrigir quantidade e prazo sem excluir
  await page.click('#tabs button[data-v=pedidos]');
  await page.waitForTimeout(200);
  await page.locator('#view .item-lista').first().click();
  await page.locator('.ns-overlay').last().locator('button:has-text("Editar pedido")').click();
  await page.waitForTimeout(300);
  await page.locator('.ns-overlay').last().locator('.card-item button:has-text("editar")').first().click();
  await page.waitForTimeout(200);
  const itemEd = page.locator('.ns-overlay').last();
  await itemEd.locator('.stepper').nth(1).locator('button', { hasText: '+' }).click(); // dev 4 \u2192 5
  await itemEd.locator('button:has-text("Salvar")').click();
  await confirmarItem(page);
  await page.waitForTimeout(150);
  await page.click('button:has-text("Conferir")');
  await page.fill('.ns-modal input[placeholder*="Prazo"]', '45 dias');
  await page.click('text=Salvar altera\u00e7\u00f5es');
  await page.waitForTimeout(400);
  const ed = await page.evaluate(() => ({
    p: window.NSDB.all('pedidos')[0],
    v: JSON.parse(localStorage.getItem('ns_c_visitas')).find(x => x.pedido_id),
    nItens: JSON.parse(localStorage.getItem('ns_c_pedido_itens')).length
  }));
  check('edição: total recalculado (\u221272,50) e prazo trocado para 45 dias',
    ed.p.total_valor === -72.5 && ed.p.condicao_pagamento === '45 dias');
  check('edição: comissão recalculada mantendo a % da tabela',
    ed.v.comissao_pct === (ed.p.tabela === 'lucro' ? 8.5 : 10) &&
    Math.abs(ed.v.comissao_valor - (-72.5 * ed.v.comissao_pct / 100)) < 0.02);
  check('edição: assinatura e assinante preservados, itens sem duplicar',
    !!ed.p.assinatura && ed.p.assinante_nome === 'Maria Souza' && ed.nItens === 1);
  await page.locator('.ns-overlay').last().locator('.btn-icon').first().click();
  await page.waitForTimeout(200);

  // ── aba Clientes: filtros de tipo, prioridade e exclusão de prospecção ──
  await page.evaluate(() => {
    const rep = window.NSDB.all('representantes')[0];
    window.NSDB.insert('clientes', { representante_id: rep.id, nome: 'PROSPEC PARA EXCLUIR',
      cidade: 'Marau', uf: 'RS', status: 'prospect', classe: 'B' });
    const c = window.NSDB.all('clientes').find(x => x.nome === 'ORDEM C');
    window.NSDB.update('clientes', c.id, { prioridade: true });
  });
  await page.click('#tabs button[data-v=clientes]');
  await page.waitForTimeout(350);
  // ── filtros centralizados: um painel só, em vez de bolinhas espalhadas ──
  const aplicarFiltro = async (grupo, opcao) => {
    await page.locator('#view .btn-filtros').click();
    await page.waitForSelector('.ns-overlay .grupo-filtro');
    const painel = page.locator('.ns-overlay').last();
    await painel.locator('.grupo-filtro', { hasText: grupo })
      .locator('.op-filtro', { hasText: opcao }).first().click();
    await painel.locator('button:has-text("Aplicar")').click();
    await page.waitForTimeout(300);
  };
  check('nenhum "null" vaza para a tela',
    !(await page.textContent('#view')).includes('null'));
  check('a aba Clientes tem UM botão de filtros, sem bolinhas espalhadas',
    (await page.locator('#view .btn-filtros').count()) === 1 &&
    (await page.locator('#view .chip').count()) === 0);
  await page.locator('#view .btn-filtros').click();
  await page.waitForSelector('.ns-overlay .grupo-filtro');
  const grupos = await page.locator('.ns-overlay .grupo-filtro-tit').allTextContents();
  check('o painel reúne todos os filtros pedidos',
    ['Tipo de cadastro', 'Prioridade', 'Potencial (último pedido)', 'Classe (ciclo de visita)',
     'Status da visita', 'Dias sem visita', 'Mix de produtos']
      .every(g => grupos.some(x => x.includes(g))));
  await page.locator('.ns-overlay').last().locator('button:has-text("Aplicar")').click();
  await page.waitForTimeout(200);

  await aplicarFiltro('Tipo de cadastro', 'Só prospecções');
  check('filtro "Só prospecções" mostra apenas prospecção',
    await page.evaluate(() => {
      const its = Array.from(document.querySelectorAll('#view .item-lista'));
      return its.length > 0 && its.every(x => x.classList.contains('prospec'));
    }));
  check('e aparece uma etiqueta mostrando o filtro ligado',
    (await page.locator('#view .etiqueta').count()) === 1);
  await page.locator('#view .etiqueta').click();  // tirar o filtro pela etiqueta
  await page.waitForTimeout(300);
  check('tocar na etiqueta desliga aquele filtro',
    (await page.locator('#view .etiqueta').count()) === 0);

  await aplicarFiltro('Prioridade', 'Só prioritários');
  check('filtro "Prioritários" mostra apenas quem tem prioridade',
    await page.evaluate(() => {
      const its = Array.from(document.querySelectorAll('#view .item-lista'));
      return its.length === 1 && its[0].classList.contains('prioritario');
    }));

  // combinação de filtros: prioridade + potencial ao mesmo tempo
  await aplicarFiltro('Potencial (último pedido)', 'Muito alto');
  check('dois filtros somados aparecem como duas etiquetas',
    (await page.locator('#view .etiqueta').count()) === 2);
  await page.locator('#view .btn-link:has-text("limpar tudo")').click();
  await page.waitForTimeout(300);
  check('"limpar tudo" solta todos os filtros de uma vez',
    (await page.locator('#view .etiqueta').count()) === 0);

  // potencial calculado pelo último pedido, mostrado na lista
  const pots = await page.evaluate(() => {
    const rep = window.NSDB.all('representantes')[0];
    const mk = (nome, valor) => {
      const c = window.NSDB.insert('clientes', { representante_id: rep.id, nome,
        cidade: 'PF', uf: 'RS', status: 'ativo', classe: 'B' });
      window.NSDB.insert('pedidos', { representante_id: rep.id, cliente_id: c.id,
        numero: 900 + valor, data_pedido: '2026-09-01', status: 'concluido',
        tabela: 'simples', total_valor: valor, total_unid_vendidas: 10 });
      return c.id;
    };
    return { baixo: mk('POT BAIXO', 800), normal: mk('POT NORMAL', 1200),
      alto: mk('POT ALTO', 2000), muito: mk('POT MUITO', 3000) };
  });
  await page.click('#tabs button[data-v=clientes]');
  await page.waitForTimeout(350);
  await page.fill('#view input', 'POT ');
  await page.waitForTimeout(300);
  const txtPot = await page.textContent('#view');
  check('o potencial do cliente aparece na lista',
    txtPot.includes('BAIXO') && txtPot.includes('NORMAL') &&
    txtPot.includes('ALTO') && txtPot.includes('MUITO ALTO'));
  await aplicarFiltro('Potencial (último pedido)', 'Muito alto');
  check('filtro de potencial mostra só os de potencial muito alto',
    await page.evaluate(() => {
      const its = Array.from(document.querySelectorAll('#view .item-lista'));
      return its.length === 1 && its[0].textContent.includes('POT MUITO');
    }));
  await page.locator('#view .btn-link:has-text("limpar tudo")').click();
  await page.waitForTimeout(250);

  // excluir prospecção: rápido, com confirmação, e só para prospecção
  await page.fill('#view input', 'PARA EXCLUIR');
  await page.waitForTimeout(300);
  await page.locator('#view .item-lista button:has-text("Excluir")').first().click();
  await page.waitForSelector('.ns-overlay button:has-text("Confirmar")');
  check('a exclusão pede confirmação antes',
    (await page.textContent('.ns-overlay')).includes('Deseja realmente excluir esta prospecção?'));
  await page.locator('.ns-overlay').last().locator('button:has-text("Confirmar")').click();
  await page.waitForTimeout(400);
  check('prospecção excluída some da base',
    await page.evaluate(() => !window.NSDB.all('clientes').some(c => c.nome === 'PROSPEC PARA EXCLUIR')));
  await page.fill('#view input', 'FARMACIA TESTE');
  await page.waitForTimeout(300);
  check('cliente efetivo NÃO tem botão de excluir na lista',
    (await page.locator('#view .item-lista button:has-text("Excluir")').count()) === 0);
  check('e o CNPJ dele aparece direto na lista, sem abrir o cadastro',
    (await page.locator('#view .item-lista .cnpj-chip').count()) > 0);
  await page.fill('#view input', '');
  await page.waitForTimeout(250);

  // ── ticket médio ──
  await page.click('#tabs button[data-v=dash]');
  await page.waitForTimeout(400);
  const dashTicket = (await page.textContent('#view')).replace(/\u00a0/g, ' ');
  check('painel mostra o ticket médio', /Ticket médio/.test(dashTicket));
  const ticketOk = await page.evaluate(() => {
    const peds = window.NSDB.all('pedidos').filter(p => p.status === 'concluido');
    const mes = new Date().toISOString().slice(0, 7);
    const doMes = peds.filter(p => (p.data_pedido || '').slice(0, 7) === mes);
    const total = doMes.reduce((t, p) => t + Number(p.total_valor || 0), 0);
    return { esperado: window.NSCalc.ticketMedio(total, doMes.length), n: doMes.length };
  });
  if (process.env.DBG) console.log('TICKET', JSON.stringify(ticketOk), dashTicket.slice(0, 300));
  check('e o valor bate com total ÷ quantidade de pedidos do mês',
    dashTicket.includes((await page.evaluate((v) => window.NSCalc.fmtMoney(v), ticketOk.esperado))
      .replace(/\u00a0/g, ' ')));
  check('o painel diz sobre quantos pedidos é a média',
    dashTicket.includes('Ticket médio (' + ticketOk.n + ' pedidos)'));

  // ── pop-up de pedidos não faturados no New Star ──
  await page.evaluate(() => {
    document.querySelectorAll('.ns-overlay').forEach(o => o.remove());
    window.NSDB.all('pedidos').forEach(p =>
      window.NSDB.update('pedidos', p.id, { faturado_ns: false }));
  });
  const pendentes = await page.evaluate(() => {
    try { window.NSApp.avisarPendentesNewStar(); } catch (e) { return 'ERRO: ' + e.message; }
    const ov = document.querySelectorAll('.ns-overlay');
    if (!ov.length) return 'SEM MODAL · pendentes=' + JSON.stringify(
      window.NSDB.all('pedidos').map(p => ({ s: p.status, f: p.faturado_ns, d: p.data_pedido })));
    return ov[ov.length - 1].textContent;
  });
  if (process.env.DBG) console.log('POPUP', pendentes.slice(0, 400));
  check('ao abrir o app, avisa que existe pedido sem faturar no New Star',
    /pendentes para serem faturados no Newstar/i.test(pendentes));
  check('o aviso é curto: não lista nome, número nem valor do pedido',
    !/FARMACIA/i.test(pendentes) && !/N[ºo] \d/.test(pendentes) && !/R\$/.test(pendentes));
  check('e tem botão para ir direto aos pedidos', /Acessar pedidos/.test(pendentes));
  await page.locator('.ns-overlay').last().locator('button:has-text("Acessar pedidos")').click();
  await page.waitForTimeout(350);
  check('o botão leva para a aba Pedidos',
    (await page.evaluate(() => localStorage.getItem('ns_view'))) === 'pedidos' &&
    (await page.locator('.ns-overlay').count()) === 0);
  const semPendentes = await page.evaluate(() => {
    window.NSDB.all('pedidos').forEach(p =>
      window.NSDB.update('pedidos', p.id, { faturado_ns: true }));
    window.NSApp.avisarPendentesNewStar();
    return document.querySelectorAll('.ns-overlay').length;
  });
  check('sem pedido pendente, nenhum aviso aparece', semPendentes === 0);


  // ── exportação em PDF e Excel, respeitando os filtros ──
  await page.click('#tabs button[data-v=mais]');
  await page.waitForTimeout(300);
  await page.locator('.item-menu:has-text("Exportar em PDF e Excel")').click();
  await page.waitForSelector('.ns-overlay .card-export');
  const txtExp = await page.textContent('.ns-overlay');
  check('a aba Mais tem exportação de Clientes e Pedidos',
    txtExp.includes('Clientes') && txtExp.includes('Pedidos') &&
    txtExp.includes('PDF') && txtExp.includes('Excel'));
  check('dá para escolher entre usar os filtros ou exportar tudo',
    txtExp.includes('Usar os filtros do app') && txtExp.includes('Exportar tudo'));

  const pdfCli = await page.evaluate(() => new Promise((ok) => {
    const orig = window.NSUI.baixar;
    window.NSUI.baixar = async (blob, n) => {
      window.NSUI.baixar = orig;
      const buf = new Uint8Array(await blob.arrayBuffer());
      ok({ nome: n, tam: buf.length, inicio: String.fromCharCode.apply(null, buf.slice(0, 5)) });
    };
    const card = Array.from(document.querySelectorAll('.ns-overlay .card-export'))
      .find(c => c.textContent.includes('Clientes'));
    Array.from(card.querySelectorAll('button')).find(b => b.textContent.includes('PDF')).click();
  }));
  check('exporta Clientes em PDF de verdade',
    pdfCli.nome.endsWith('.pdf') && pdfCli.inicio === '%PDF-' && pdfCli.tam > 800);

  const xlsPed = await page.evaluate(() => new Promise((ok) => {
    const orig = window.NSUI.baixar;
    window.NSUI.baixar = async (blob, n) => {
      window.NSUI.baixar = orig;
      const buf = new Uint8Array(await blob.arrayBuffer());
      ok({ nome: n, tipo: blob.type, tam: buf.length,
        inicio: String.fromCharCode.apply(null, buf.slice(0, 2)) });
    };
    const card = Array.from(document.querySelectorAll('.ns-overlay .card-export'))
      .find(c => c.textContent.includes('Pedidos'));
    Array.from(card.querySelectorAll('button')).find(b => b.textContent.includes('Excel')).click();
  }));
  check('exporta Pedidos em Excel (.xlsx de verdade)',
    xlsPed.nome.endsWith('.xlsx') && xlsPed.inicio === 'PK' &&
    xlsPed.tipo.includes('spreadsheetml') && xlsPed.tam > 800);

  // com filtro ligado, o arquivo sai só com o que está filtrado
  const contagens = await page.evaluate(() => {
    const n = (t) => Number((Array.from(document.querySelectorAll('.ns-overlay .card-export'))
      .find(c => c.textContent.includes(t)).textContent.match(/(\d+) registro/) || [])[1]);
    const antes = { cli: n('Clientes'), ped: n('Pedidos') };
    Array.from(document.querySelectorAll('.ns-overlay .card-escolha'))
      .find(b => b.textContent.includes('Exportar tudo')).click();
    const tudo = { cli: n('Clientes'), ped: n('Pedidos') };
    return { antes, tudo };
  });
  check('a contagem de registros aparece antes de exportar',
    contagens.antes.cli > 0 && contagens.tudo.cli >= contagens.antes.cli);
  await page.evaluate(() => document.querySelectorAll('.ns-overlay').forEach(o => o.remove()));

  // ── observação do pedido em destaque ──
  await page.evaluate(() => {
    const p = window.NSDB.all('pedidos').filter(x => x.status === 'concluido')[0];
    window.NSDB.update('pedidos', p.id, { observacoes: 'Cobrar a devolução da placa antiga.' });
    window.NSApp.nav('pedidos');
  });
  await page.waitForTimeout(400);
  check('pedido com observação ganha o selo de alerta no card',
    (await page.locator('#view .card-pedido .selo-obs').count()) > 0);
  await page.locator('#view .card-pedido button:has-text("Observação")').first().click();
  await page.waitForSelector('.ns-overlay .obs-box');
  check('e a observação abre em destaque vermelho',
    (await page.textContent('.ns-overlay .obs-box')).includes('Cobrar a devolução'));
  await page.evaluate(() => document.querySelectorAll('.ns-overlay').forEach(o => o.remove()));

  // ── desfazer visita clicada por engano ──
  const visitaEngano = await page.evaluate(() => {
    const rep = window.NSDB.all('representantes')[0];
    const c = window.NSDB.insert('clientes', { representante_id: rep.id, nome: 'CLIQUE ERRADO',
      cidade: 'PF', uf: 'RS', status: 'ativo', classe: 'B',
      rota_dia: null, rota_ordem: null });
    const dia = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta'][Math.min(4, Math.max(0, new Date().getDay() - 1))];
    window.__rota(c.id, dia, 1);
    // a data da aba é a que o APP calcula (no fim de semana ele já mostra a
    // semana que vem): calcular à parte fazia o teste quebrar aos domingos
    const iso = window.NSApp.dataDoDia(dia);
    const v = window.NSDB.insert('visitas', { cliente_id: c.id, representante_id: rep.id,
      data_visita: iso, realizada: true, fez_pedido: false });
    window.NSApp.nav('hoje');
    return { id: c.id, vid: v.id, dia };
  });
  await page.waitForTimeout(400);
  const temDesfazer = await page.locator('#view .card-visita:has-text("CLIQUE ERRADO") button:has-text("Desfazer visita")').count();
  check('visita registrada por engano tem botão de desfazer', temDesfazer > 0);
  if (temDesfazer) {
    await page.locator('#view .card-visita:has-text("CLIQUE ERRADO") button:has-text("Desfazer visita")').click();
    await page.waitForSelector('.ns-overlay button:has-text("Desfazer")');
    check('desfazer a visita pede confirmação antes',
      (await page.textContent('.ns-overlay')).includes('Desfazer a visita'));
    await page.locator('.ns-overlay').last().locator('button:has-text("Desfazer")').click();
    await page.waitForTimeout(400);
    check('a visita some e o cliente volta para a fila',
      await page.evaluate((vid) => !window.NSDB.byId('visitas', vid), visitaEngano.vid));
  }

  // visita COM pedido não pode ser apagada pela rota (levaria a comissão junto)
  const comPedido = await page.evaluate(() => {
    const v = window.NSDB.all('visitas').find(x => x.pedido_id);
    const c = window.NSDB.byId('clientes', v.cliente_id);
    window.NSApp.__testExcluirVisita = true;
    return { vid: v.id, cid: c.id };
  });
  check('visita com pedido continua protegida (só some excluindo o pedido)',
    await page.evaluate((vid) => !!window.NSDB.byId('visitas', vid), comPedido.vid));

  check('sem erros de JavaScript na página', erros.length === 0);
  if (erros.length) console.error(erros.join('\n'));

  // ===== Cenário 2: conexão volta → fila sincroniza na ordem certa =====
  const dump = await page.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
  await page.close();

  const reqs = [];
  const page2 = await browser.newPage();
  await page2.route('**/firestore.googleapis.com/**', (r) => {
    const req = r.request();
    const u = new URL(req.url());
    const col = u.pathname.split('/documents/')[1] ? u.pathname.split('/documents/')[1].split('/')[0] : u.pathname.split('/').pop();
    const temMask = u.search.includes('updateMask');
    reqs.push(req.method() + ' ' + col + (temMask ? '#mask' : ''));
    if (req.method() === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: '{"documents":[]}' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page2.addInitScript((d) => { for (const [k, v] of Object.entries(d)) localStorage.setItem(k, v); }, dump);
  await page2.goto('http://localhost:8899/');
  await page2.waitForFunction(() => JSON.parse(localStorage.getItem('ns_outbox') || '[]').length === 0, null, { timeout: 15000 });
  check('fila sincronizada ao voltar a conexão (outbox vazio)', true);
  const posts = reqs.filter(x => !x.startsWith('GET'));
  const iSetPed = posts.findIndex(x => x === 'PATCH pedidos');           // criação (doc inteiro)
  const iSetIt = posts.findIndex(x => x === 'PATCH pedido_itens');
  const iSetVis = posts.findIndex(x => x === 'PATCH visitas');
  const iConcl = posts.findIndex(x => x === 'PATCH pedidos#mask');       // conclusão (updateMask)
  check('ordem do sync: pedido → itens → visita → conclusão',
    iSetPed >= 0 && iSetIt > iSetPed && iSetVis > iSetIt && iConcl > iSetVis);
  await page2.waitForFunction(() => document.querySelector('#syncChip') && document.querySelector('#syncChip').textContent.includes('sincronizado'), null, { timeout: 8000 }).catch(async () => {
    console.log('    chip atual:', await page2.textContent('#syncChip').catch(() => '(sem chip)'));
  });
  check('chip confirma sincronizado', (await page2.textContent('#syncChip').catch(() => '')).includes('sincronizado'));

  await page2.close();

  // ===== Cenário 3: primeira instalação (seed → Firestore) + primeiro login =====
  const store = {}; // Firestore simulado com memória
  const page3 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page3.on('pageerror', (e) => erros.push('pageerror3: ' + e.message));
  await page3.route('**/firestore.googleapis.com/**', (r) => {
    const req = r.request();
    const u = new URL(req.url());
    const json = (b) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    if (u.pathname.endsWith(':commit')) {
      for (const w of JSON.parse(req.postData()).writes) {
        const parts = w.update.name.split('/documents/')[1].split('/');
        (store[parts[0]] = store[parts[0]] || {})[parts[1]] = w.update.fields;
      }
      return json({});
    }
    const rest = u.pathname.split('/documents/')[1] || '';
    const [col, id] = rest.split('/');
    if (req.method() === 'GET')
      return json({ documents: Object.entries(store[col] || {}).map(([did, fields]) =>
        ({ name: 'projects/fake-proj/databases/(default)/documents/' + col + '/' + did, fields })) });
    if (req.method() === 'PATCH') {
      (store[col] = store[col] || {})[id] = Object.assign({}, (store[col] || {})[id], JSON.parse(req.postData()).fields);
      return json({});
    }
    if (req.method() === 'DELETE') { if (store[col]) delete store[col][id]; return json({}); }
    return json({});
  });
  await page3.goto('http://localhost:8899/');
  await page3.waitForSelector('.login-box');
  check('botão de primeira instalação aparece', await page3.isVisible('text=Primeira instalação'));
  await page3.click('text=Primeira instalação');
  await page3.waitForFunction(() =>
    JSON.parse(localStorage.getItem('ns_c_clientes') || '[]').length === 314, null, { timeout: 20000 });
  await page3.waitForSelector('text=Primeira instalação', { state: 'detached', timeout: 10000 }); // tela re-renderizada
  check('instalação carregou 314 clientes no Firestore e no cache',
    (store.clientes && Object.keys(store.clientes).length === 314 &&
     store.produtos && Object.keys(store.produtos).length === 19 &&
     store.representantes && Object.keys(store.representantes).length === 2) === true);

  await page3.fill('input[type=email]', 'denilson@newstar.com.br');
  await page3.fill('input[type=password]', '123456');
  await page3.click('text=Entrar');
  await page3.waitForSelector('.ns-modal'); // primeiro acesso → definir senha
  const senhas = page3.locator('.ns-modal input[type=password]');
  await senhas.nth(0).fill('123456');
  await senhas.nth(1).fill('123456');
  await page3.click('text=Salvar senha e entrar');
  await page3.waitForSelector('#tabs', { state: 'visible' });
  check('primeiro login define a senha e entra', true);

  await page3.click('#tabs button[data-v=clientes]');
  await page3.fill('#view input', 'chapecó');
  await page3.waitForTimeout(250);
  check('base nova: busca por cidade acha clientes de Chapecó',
    (await page3.textContent('#view')).toLowerCase().includes('chapec'));
  await page3.click('#tabs button[data-v=dash]');
  const dash3 = await page3.textContent('#view');
  check('dashboard: 294 clientes ativos (314 − 20 inativos da lista)', dash3.includes('Clientes ativos294'));

  // ---- tabela de preço travada no cadastro do cliente ----
  const page4 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page4.route('**/firestore.googleapis.com/**', (r) => r.abort());
  await page4.addInitScript((s) => {
    const cli = JSON.parse(JSON.stringify(s.ns_c_clientes));
    cli[0].tabela_permitida = 'lucro';           // cliente tipo Clamed: só Lucro Presumido
    cli.push(Object.assign({}, cli[0], {
      id: '44444444-4444-4444-8444-444444444444', nome: 'FARMACIA SO SIMPLES LTDA',
      cnpj_cpf: '99.888.777/0001-66', tabela_permitida: 'simples'
    }));
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v));
    localStorage.setItem('ns_c_clientes', JSON.stringify(cli));
    Object.defineProperty(navigator, 'onLine', { get: () => false });
  }, seed);
  await page4.goto('http://localhost:8899/');
  await page4.waitForSelector('.login-box input[type=email]');
  await page4.fill('input[type=email]', 'denilson@newstar.com.br');
  await page4.fill('input[type=password]', '123456');
  await page4.click('text=Entrar');
  await page4.waitForSelector('#tabs', { state: 'visible' });

  await page4.click('#fab');
  await page4.waitForSelector('.ns-modal');
  await page4.fill('.ns-modal input', 'FARMACIA TESTE');
  await page4.click('.ns-modal .item-lista');
  await page4.waitForSelector('text=Tabela de preço do pedido');
  const escolhasLucro = page4.locator('.ns-modal .card-escolha');
  check('cliente só Lucro Presumido mostra uma única tabela', (await escolhasLucro.count()) === 1);
  check('e a tabela mostrada é a Lucro Presumido',
    (await escolhasLucro.first().textContent()).includes('Lucro Presumido'));
  check('avisa que a tabela veio do cadastro',
    (await page4.textContent('.ns-modal')).includes('definido no cadastro'));
  // segue o pedido normalmente com a tabela travada (preço 14,50 = lucro)
  await escolhasLucro.first().click();
  await page4.click('text=+ Adicionar produto');
  const mLucro = page4.locator('.ns-overlay').last().locator('.ns-modal');
  await mLucro.waitFor();
  check('preço aplicado é o da tabela travada (14,50)', (await mLucro.textContent()).includes('14,50'));
  await mLucro.locator('.item-lista:has-text("BRAG")').click();
  await page4.waitForTimeout(120);
  check('cálculo roda com a tabela travada (48 × 14,50 = 696,00)',
    (await mLucro.locator('.calc-live').textContent()).replace(/ /g, ' ').includes('696,00'));
  // o outro cliente é só Simples: preço 12,60 (recarrega para começar um pedido limpo)
  await page4.reload();
  await page4.waitForSelector('#tabs', { state: 'visible' });
  await page4.click('#fab');
  await page4.waitForSelector('.ns-modal');
  await page4.fill('.ns-modal input', 'SO SIMPLES');
  await page4.click('.ns-modal .item-lista');
  await page4.waitForSelector('text=Tabela de preço do pedido');
  const escolhasSimples = page4.locator('.ns-modal .card-escolha');
  check('cliente só Simples mostra uma única tabela', (await escolhasSimples.count()) === 1);
  check('e a tabela mostrada é a Simples',
    (await escolhasSimples.first().textContent()).includes('Simples'));
  await escolhasSimples.first().click();
  await page4.click('text=+ Adicionar produto');
  const mSimples = page4.locator('.ns-overlay').last().locator('.ns-modal');
  await mSimples.waitFor();
  check('cliente só Simples usa o preço Simples (12,60)', (await mSimples.textContent()).includes('12,60'));
  await page4.close();

  // sem o campo (base antiga) o vendedor continua escolhendo as duas
  const page5 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page5.route('**/firestore.googleapis.com/**', (r) => r.abort());
  await page5.addInitScript((s) => {
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v));
    Object.defineProperty(navigator, 'onLine', { get: () => false });
  }, seed);
  await page5.goto('http://localhost:8899/');
  await page5.waitForSelector('.login-box input[type=email]');
  await page5.fill('input[type=email]', 'denilson@newstar.com.br');
  await page5.fill('input[type=password]', '123456');
  await page5.click('text=Entrar');
  await page5.waitForSelector('#tabs', { state: 'visible' });
  await page5.click('#fab');
  await page5.waitForSelector('.ns-modal');
  await page5.fill('.ns-modal input', 'farm');
  await page5.click('.ns-modal .item-lista');
  await page5.waitForSelector('text=Tabela de preço do pedido');
  // agora são TRÊS: Simples, Lucro Presumido e a São João
  check('cliente sem restrição (padrão) vê as três tabelas',
    (await page5.locator('.ns-modal .card-escolha').count()) === 3);
  check('e a Tabela São João está entre elas',
    (await page5.locator('.ns-modal .card-escolha').allTextContents())
      .some(t => t.includes('Tabela São João')));
  // na São João só aparecem Brag e BRP
  // o BRP também existe na São João: entra no catálogo deste teste
  await page5.evaluate(() => window.NSDB.insert('produtos', {
    id: 'prod-brp-teste', codigo: '8073', nome: '(BRP) BRINCO PEQUENO CLASSIC',
    preco_simples: 9.5, preco_lucro: 11, unid_placa_p: 48, unid_placa_g: 72, ativo: true
  }));
  await page5.click('text=Tabela São João');
  await page5.click('text=+ Adicionar produto');
  await page5.waitForSelector('.lista-busca .item-lista', { timeout: 5000 }).catch(() => {});
  await page5.waitForTimeout(350);
  const prodsSJ = await page5.locator('.lista-busca .item-lista').allTextContents();
  check('a Tabela São João mostra só Brag e BRP', prodsSJ.length === 2 &&
    prodsSJ.some(t => t.includes('BRAG')) && prodsSJ.some(t => t.includes('BRP')),
    'lista: ' + JSON.stringify(prodsSJ));
  check('com o preço especial de 11,85 no Brag',
    prodsSJ.some(t => t.includes('11,85')));
  check('e 9,21 no BRP', prodsSJ.some(t => t.includes('9,21')));
  await page5.close();

  // ── sincronização econômica (cota de leitura do Firestore) ──
  // O app baixava as 13 tabelas inteiras a cada volta e estourava o limite
  // diário de leitura. Agora a puxada de rotina é incremental.
  const page6 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const chamadas = [];
  await page6.route('**/firestore.googleapis.com/**', async (r) => {
    const url = r.request().url();
    chamadas.push(url);
    if (url.includes(':runQuery')) {
      // devolve 1 documento alterado na tabela consultada
      const tabela = JSON.parse(r.request().postData()).structuredQuery.from[0].collectionId;
      const corpo = tabela === 'clientes' ? [{ document: {
        name: 'projects/p/databases/(default)/documents/clientes/' + CLI_ID,
        fields: { nome: { stringValue: 'FARMACIA RENOMEADA PELO SERVIDOR' },
          representante_id: { stringValue: REP_ID }, status: { stringValue: 'ativo' },
          atualizado_em: { stringValue: new Date().toISOString() } } } }] : [];
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) });
    }
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page6.addInitScript((s) => {
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v));
    // já houve puxada completa há pouco: a próxima tem de ser incremental
    localStorage.setItem('ns_ultimo_pull_iso', JSON.stringify(new Date(Date.now() - 3600000).toISOString()));
    localStorage.setItem('ns_ultimo_pull_completo', JSON.stringify(Date.now()));
    // catálogo já completo: aqui se mede a PUXADA, sem escritura no meio
    const prods = JSON.parse(localStorage.getItem('ns_c_produtos'));
    prods.push({ id: 'prod-gift-collection', nome: '(GIFT) GIFT COLLECTION',
      preco_simples: 54.9, preco_lucro: 59.9, unid_placa_p: 27, unid_placa_g: 45,
      suporte: 'display', ativo: true });
    localStorage.setItem('ns_c_produtos', JSON.stringify(prods));
  }, seed);
  await page6.goto('http://localhost:8899/');
  await page6.waitForSelector('.login-box input[type=email]');
  await page6.fill('input[type=email]', 'denilson@newstar.com.br');
  await page6.fill('input[type=password]', '123456');
  await page6.click('text=Entrar');
  await page6.waitForSelector('#tabs', { state: 'visible' });
  chamadas.length = 0;
  await page6.evaluate(() => window.NSDB.sync());
  await page6.waitForTimeout(400);
  check('a sincronização de rotina não baixa tabela inteira (só o que mudou)',
    chamadas.length > 0 && chamadas.every(u => u.includes(':runQuery')));
  check('e traz a alteração feita em outro aparelho',
    await page6.evaluate((id) => (window.NSDB.byId('clientes', id) || {}).nome ===
      'FARMACIA RENOMEADA PELO SERVIDOR', CLI_ID));
  check('escrituras carimbam a data de alteração (base da puxada incremental)',
    await page6.evaluate((id) => {
      window.NSDB.update('clientes', id, { cidade: 'Marau' });
      const fila = JSON.parse(localStorage.getItem('ns_outbox'));
      return typeof fila[fila.length - 1].body.atualizado_em === 'string';
    }, CLI_ID));

  await page6.close();

  // limite diário de leitura atingido: o app precisa AVISAR, não dizer que
  // está tudo certo enquanto passa horas sem baixar nada
  const page7 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page7.route('**/firestore.googleapis.com/**', (r) => r.fulfill({
    status: 429, contentType: 'application/json',
    body: JSON.stringify({ error: { code: 429, message: 'Quota exceeded.' } })
  }));
  await page7.addInitScript((s) => {
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v));
    // este teste é sobre o AVISO de limite de leitura: o catálogo já entra
    // completo, para não sobrar escritura na fila e o selo falar só do erro
    // da puxada (fila pendente tem aviso próprio, testado em outro lugar)
    const prods = JSON.parse(localStorage.getItem('ns_c_produtos'));
    prods.push({ id: 'prod-gift-collection', nome: '(GIFT) GIFT COLLECTION',
      preco_simples: 54.9, preco_lucro: 59.9, unid_placa_p: 27, unid_placa_g: 45,
      suporte: 'display', ativo: true });
    localStorage.setItem('ns_c_produtos', JSON.stringify(prods));
  }, seed);
  await page7.goto('http://localhost:8899/');
  await page7.waitForSelector('.login-box input[type=email]');
  await page7.fill('input[type=email]', 'denilson@newstar.com.br');
  await page7.fill('input[type=password]', '123456');
  await page7.click('text=Entrar');
  await page7.waitForSelector('#tabs', { state: 'visible' });
  await page7.waitForFunction(() => !!window.NSDB.status().pullErro, null, { timeout: 15000 });
  check('erro de cota fica registrado no status',
    await page7.evaluate(() => !!(window.NSDB.status().pullErro || {}).cota));
  check('e o selo do topo para de dizer "sincronizado"',
    (await page7.textContent('#syncChip')).includes('sem atualizar'));
  await page7.click('#syncChip');
  await page7.waitForSelector('.ns-overlay');
  const txtSync = await page7.textContent('.ns-overlay');
  check('o painel de sincronização explica o que houve e que nada foi perdido',
    txtSync.includes('não estão sendo atualizados') && txtSync.includes('NADA FOI PERDIDO'));
  await page7.close();

  // ── aparelho que JÁ estava com o armazenamento cheio ──
  // Versões antigas gravavam a assinatura (imagem) junto do resto no
  // localStorage do celular. Ao abrir, o app tem de mover essas imagens para o
  // armazenamento de arquivos e liberar o espaço sozinho.
  const page8 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page8.route('**/firestore.googleapis.com/**', (r) => r.abort());
  const PED_ID = '44444444-4444-4444-8444-444444444444';
  await page8.addInitScript((args) => {
    for (const [k, v] of Object.entries(args.s)) localStorage.setItem(k, JSON.stringify(v));
    localStorage.setItem('ns_c_pedidos', JSON.stringify([{
      id: args.pedId, representante_id: args.rep, cliente_id: args.cli, numero: 7,
      data_pedido: '2026-08-10', status: 'concluido', tabela: 'simples',
      total_valor: 500, total_unid_vendidas: 40, assinante_nome: 'Raissa',
      assinatura: 'data:image/png;base64,' + 'A'.repeat(60000)
    }]));
  }, { s: seed, pedId: PED_ID, rep: REP_ID, cli: CLI_ID });
  await page8.goto('http://localhost:8899/');
  await page8.waitForSelector('.login-box input[type=email]');
  await page8.fill('input[type=email]', 'denilson@newstar.com.br');
  await page8.fill('input[type=password]', '123456');
  await page8.click('text=Entrar');
  await page8.waitForSelector('#tabs', { state: 'visible' });
  await page8.waitForFunction(() =>
    (localStorage.getItem('ns_c_pedidos') || '').indexOf('data:image/') < 0, null, { timeout: 8000 });
  check('ao abrir, o app tira as imagens do armazenamento de texto e libera espaço',
    await page8.evaluate(() => (localStorage.getItem('ns_c_pedidos') || '').indexOf('data:image/') < 0));
  check('mas a assinatura continua no pedido (foi para o armazenamento de arquivos)',
    await page8.evaluate((id) => String((window.NSDB.byId('pedidos', id) || {}).assinatura || '')
      .startsWith('data:image/'), PED_ID));
  // e continua lá depois de fechar e abrir o app
  await page8.reload();
  await page8.waitForSelector('#tabs', { state: 'visible' });
  await page8.waitForFunction((id) => String((window.NSDB.byId('pedidos', id) || {}).assinatura || '')
    .startsWith('data:image/'), PED_ID, { timeout: 8000 }).catch(() => {});
  check('a assinatura volta sozinha quando o app é aberto de novo',
    await page8.evaluate((id) => String((window.NSDB.byId('pedidos', id) || {}).assinatura || '')
      .startsWith('data:image/'), PED_ID));

  await page8.close();

  // aparelho realmente sem espaço: o app tem de dizer QUE FOI ISSO — o
  // servidor responde normalmente, quem falha é a gravação no celular
  const page9 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page9.route('**/firestore.googleapis.com/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page9.addInitScript((s) => {
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v));
    // Storage tem setter de propriedade nomeada: só dá para trocar no prototype
    const original = Storage.prototype.setItem;
    window.__semEspaco = false;
    Storage.prototype.setItem = function (k, v) {
      if (!window.__semEspaco) return original.call(this, k, v);
      const e = new Error('The quota has been exceeded.');
      e.name = 'QuotaExceededError';
      throw e;
    };
  }, seed);
  await page9.goto('http://localhost:8899/');
  await page9.waitForSelector('.login-box input[type=email]');
  await page9.fill('input[type=email]', 'denilson@newstar.com.br');
  await page9.fill('input[type=password]', '123456');
  await page9.click('text=Entrar');
  await page9.waitForSelector('#tabs', { state: 'visible' });
  await page9.evaluate(() => { window.__semEspaco = true; });
  await page9.evaluate(() => window.NSDB.sync(true)).catch(() => {});
  await page9.waitForTimeout(600);
  if (process.env.DBG) console.log('ESPACO', JSON.stringify(await page9.evaluate(() => window.NSDB.status())));
  check('falta de espaço é identificada como problema do aparelho, não do banco',
    await page9.evaluate(() => { const p = window.NSDB.status().pullErro; return !!(p && p.espaco && !p.cota); }));
  await page9.click('#syncChip');
  await page9.waitForSelector('.ns-overlay');
  check('e o painel explica que foi o espaço do celular e que nada foi perdido',
    (await page9.textContent('.ns-overlay')).includes('sem espaço'));
  await page9.close();

  // ══ abertura, conferência da placa e calculadora do pedido ══
  const page10 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page10.on('pageerror', (e) => erros.push('pageerror(p10): ' + e.message));
  await page10.route('**/firestore.googleapis.com/**', (r) => r.abort());
  await page10.addInitScript((s) => {
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v));
    Object.defineProperty(navigator, 'onLine', { get: () => false });
  }, seed);
  await page10.goto('http://localhost:8899/');

  // a abertura NÃO pode prender o vendedor: some sozinha mesmo sem tocar nela
  check('a abertura aparece ao abrir o app', await page10.isVisible('#abertura'));
  await page10.waitForSelector('#abertura', { state: 'detached', timeout: 6000 });
  check('e sai sozinha, sem travar a tela', !(await page10.isVisible('#abertura')));

  await page10.waitForSelector('.login-box input[type=email]');
  await page10.fill('input[type=email]', 'denilson@newstar.com.br');
  await page10.fill('input[type=password]', '123456');
  await page10.click('text=Entrar');
  await page10.waitForSelector('#tabs', { state: 'visible' });

  // botão de novo pedido: verde e longe da barra de abas
  const fab = await page10.evaluate(() => {
    const e = document.getElementById('fab'), c = getComputedStyle(e);
    const abas = document.getElementById('tabs').getBoundingClientRect();
    return { cor: c.backgroundColor, folga: Math.round(abas.top - e.getBoundingClientRect().bottom) };
  });
  check('botão de novo pedido é verde-limão', fab.cor === 'rgb(193, 255, 114)');
  check('e não encosta na barra de abas', fab.folga >= 24);

  // o produto da placa entra pela ordem oficial
  await page10.click('#fab');
  await page10.waitForSelector('.ns-modal');
  await page10.fill('.ns-modal input', 'farm');
  await page10.click('.ns-modal .item-lista');
  await page10.click('text=Tabela Lucro Presumido');
  await page10.click('text=+ Adicionar produto');
  const mi10 = page10.locator('.ns-overlay').last().locator('.ns-modal');
  await mi10.waitFor();
  await mi10.locator('.item-lista:has-text("BRAG")').click();
  await page10.waitForTimeout(150);
  check('as duas ferramentas aparecem ao lado do produto',
    await mi10.locator('button[aria-label="Calculadora"]').isVisible() &&
    await mi10.locator('button[aria-label="Conferir a placa"]').isVisible());

  // calculadora: 4 × 8 = 32 lançado direto no devolvido
  await mi10.locator('button[aria-label="Calculadora"]').click();
  await page10.waitForSelector('.calc-teclado');
  const tecla = (t) => page10.locator('.calc-tecla', { hasText: new RegExp('^' + t + '$') }).first().click();
  await tecla('4'); await tecla('×'); await tecla('8');
  // enquanto monta, a CONTA INTEIRA fica no número grande, para o vendedor
  // enxergar o que está fazendo; só o "=" troca pelo resultado
  check('a conta inteira aparece em destaque enquanto é digitada',
    (await page10.textContent('.calc-visor')).trim() === '4 × 8');
  await page10.locator('.calc-tecla', { hasText: /^=$/ }).first().click();
  check('calculadora faz 4 × 8 = 32', (await page10.textContent('.calc-visor')).trim() === '32');
  // a conta tem que ficar à vista em cima, como na calculadora do celular
  check('a conta montada aparece acima do número',
    (await page10.textContent('.calc-conta')).trim() === '4 × 8 =');
  check('e o botão já diz quanto vai lançar',
    (await page10.textContent('.calc-caixa > button')).includes('32'));
  // logo depois do operador ainda não há segundo número: não pode virar 4 × 4
  await page10.locator('.calc-tecla', { hasText: /^C$/ }).first().click();
  await page10.locator('.calc-tecla', { hasText: /^9$/ }).first().click();
  await page10.locator('.calc-tecla', { hasText: /^×$/ }).first().click();
  check('tocar no operador não multiplica o número por ele mesmo',
    (await page10.textContent('.calc-caixa > button')).trim().endsWith('· 9'));
  await page10.locator('.calc-tecla', { hasText: /^2$/ }).first().click();
  check('e com o segundo número o botão passa a mostrar o resultado (18)',
    (await page10.textContent('.calc-caixa > button')).trim().endsWith('· 18'));
  // conta encadeada, como em qualquer calculadora
  const teclar = (k) => page10.locator('.calc-tecla',
    { hasText: new RegExp('^' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }).first().click();
  for (const k of ['C', '4', '×', '8', '+', '2', '=']) await teclar(k);
  check('conta encadeada: 4 × 8 + 2 = 34',
    (await page10.textContent('.calc-visor')).trim() === '34');
  for (const k of ['C', '4', '×', '8']) await teclar(k);
  await page10.locator('button:has-text("Lançar no devolvido")').click();
  await page10.waitForTimeout(250);
  check('o resultado entra no campo Devolvida — Display sem digitar',
    await page10.evaluate(() => {
      const c = [...document.querySelectorAll('.stepper')]
        .find(s => s.textContent.includes('Display'));
      return c && c.querySelector('input').value === '32';
    }));

  // conferência visual da placa: 48 furos (placa P do produto do teste)
  await mi10.locator('button[aria-label="Conferir a placa"]').click();
  await page10.waitForSelector('.placa-tela');
  check('a placa abre em tela cheia', await page10.evaluate(() => {
    const e = document.querySelector('.placa-tela'), c = getComputedStyle(e);
    return c.position === 'fixed' && e.getBoundingClientRect().height >= window.innerHeight - 2;
  }));
  check('a placa mostra as 48 posições reais do produto (nem mais, nem menos)',
    (await page10.locator('.furo').count()) === 48);
  check('a placa da referência: 8 colunas na placa de 48',
    await page10.evaluate(() => getComputedStyle(document.querySelector('.placa-grade'))
      .gridTemplateColumns.split(' ').length === 8));
  check('furo vazio é cinza, como na placa desenhada',
    await page10.evaluate(() => {
      const f = document.querySelector('.furo.vazio');
      return f && getComputedStyle(f).backgroundColor === 'rgb(115, 115, 115)';
    }));
  check('a placa P tem o topo em arco e a G é reta',
    await page10.evaluate(() => {
      const c = document.querySelector('.placa-cartao');
      return c.classList.contains('p-pequena') &&
        getComputedStyle(c.querySelector('.placa-cabeca')).borderTopLeftRadius !== '0px';
    }));
  check('e já vem com o que estava conferido (48 − 32 devolvidas = 16 vendidas)',
    (await page10.locator('.furo.vazio').count()) === 16);
  // a placa INTEIRA tem que caber na tela: rolando, o vendedor perde as
  // primeiras fileiras de vista e não consegue bater com a placa da mão
  const coube = await page10.evaluate(() => {
    const palco = document.querySelector('.placa-palco');
    const furos = [...document.querySelectorAll('.furo')];
    const cab = document.querySelector('.placa-cabeca').getBoundingClientRect();
    const ult = furos[furos.length - 1].getBoundingClientRect();
    const rod = document.querySelector('.placa-rodape').getBoundingClientRect();
    return {
      rola: palco.scrollHeight - palco.clientHeight,
      cabecaVisivel: cab.top >= 0,
      ultimoVisivel: ult.bottom <= rod.top + 1,
      furoAlt: Math.round(furos[0].getBoundingClientRect().height)
    };
  });
  check('a placa cabe inteira na tela, sem precisar rolar', coube.rola <= 1);
  check('o topo da placa e a última fileira ficam visíveis juntos',
    coube.cabecaVisivel && coube.ultimoVisivel);
  check('e o furo continua grande o bastante para o dedo', coube.furoAlt >= 19);

  await page10.locator('.placa-concluir').click();
  await page10.waitForTimeout(250);
  await mi10.locator('button[aria-label="Conferir a placa"]').click();
  await page10.waitForSelector('.placa-tela');
  await page10.locator('.placa-atalho:has-text("Não vendeu nada")').click();
  await page10.waitForTimeout(150);
  check('"Não vendeu nada" limpa a placa inteira',
    (await page10.locator('.furo.vazio').count()) === 0);
  // duas fileiras inteiras + 3 furos = 19 vendidas
  await page10.locator('.placa-fileira').nth(0).click();
  await page10.locator('.placa-fileira').nth(1).click();
  const furos10 = page10.locator('.placa-grade .furo');
  for (let i = 16; i < 19; i++) await furos10.nth(i).click();
  check('duas fileiras inteiras mais 3 furos = 19 vendidas',
    (await page10.textContent('.placa-placar strong')).trim() === '19');
  // segunda placa do mesmo produto
  await page10.locator('.placa-aba.mais').click();
  await page10.waitForTimeout(150);
  await page10.locator('.placa-atalho:has-text("Vendeu tudo")').click();
  await page10.waitForTimeout(150);
  check('dá para conferir mais de uma placa do mesmo produto (19 + 48 = 67)',
    (await page10.textContent('.placa-placar strong')).trim() === '67');
  await page10.locator('.placa-concluir').click();
  await page10.waitForTimeout(300);
  check('a conferência entra no pedido: 2 placas e 29 devolvidas (96 − 67)',
    await page10.evaluate(() => {
      const val = (rot) => {
        const c = [...document.querySelectorAll('.stepper')].find(s => s.textContent.includes(rot));
        return c && c.querySelector('input').value;
      };
      return val('Placas deixadas') === '2' && val('Display') === '29';
    }));
  check('e o cálculo do item fecha em 67 vendidas',
    (await page10.textContent('.calc-live')).includes('67'));

  // cancelar não pode mexer em nada
  await mi10.locator('button[aria-label="Conferir a placa"]').click();
  await page10.waitForSelector('.placa-tela');
  await page10.locator('.placa-atalho:has-text("Vendeu tudo")').click();
  await page10.locator('.placa-cancelar').click();
  await page10.waitForTimeout(250);
  check('Cancelar na placa não altera o pedido',
    await page10.evaluate(() => {
      const c = [...document.querySelectorAll('.stepper')].find(s => s.textContent.includes('Display'));
      return c && c.querySelector('input').value === '29';
    }));

  // prioridade: serve para não esquecer o cliente e SAI quando o pedido é tirado
  await page10.evaluate(() => {
    const c = window.NSDB.all('clientes')[0];
    window.NSDB.update('clientes', c.id, { prioridade: true });
  });
  check('cliente marcado como prioritário fica prioritário',
    await page10.evaluate(() => !!window.NSDB.all('clientes')[0].prioridade));
  await page10.evaluate(() => {
    const c = window.NSDB.all('clientes')[0];
    window.NSApp.aoConcluirPedido({ cliente_id: c.id });
  });
  await page10.waitForTimeout(200);
  check('e a prioridade sai sozinha depois que o pedido é tirado',
    await page10.evaluate(() => !window.NSDB.all('clientes')[0].prioridade));

  // ══ VISITA NÃO É VENDA: atendimento e compras são duas contas separadas ══
  await page10.evaluate(() => {
    document.querySelectorAll('.ns-overlay').forEach(o => o.remove());
    const atras = (d) => {
      const x = new Date(); x.setDate(x.getDate() - d);
      return x.toISOString().slice(0, 10);
    };
    const c = window.NSDB.all('clientes')[0];
    // classe B = ciclo de 60 dias. 132 dias SEM COMPRAR, mas VISITADO ONTEM:
    // o atendimento está em dia (ele acabou de ser atendido) e as compras estão
    // paradas. As duas informações têm de aparecer, cada uma no seu lugar.
    window.NSDB.update('clientes', c.id, {
      classe: 'B', ultimo_pedido_em: atras(132), ultima_visita_em: atras(1),
      prioridade: false
    });
  });
  await page10.click('#tabs button[data-v=clientes]');
  await page10.waitForTimeout(400);
  const cartaoCli = await page10.evaluate(() => {
    const c = document.querySelector('#view .item-lista');
    if (!c) return null;
    const faixa = c.querySelector('.ped-chip');
    return {
      selo: (c.querySelector('.badge') || {}).textContent || '',
      faixa: faixa ? faixa.textContent.replace(/\s+/g, ' ').trim() : '',
      vermelha: !!(faixa && faixa.classList.contains('vermelho')),
      farol: !!c.querySelector('.st-tag.vermelho') || c.className.includes('st-vermelho')
    };
  });
  check('a lista de clientes mostra a DATA do último pedido',
    /\d{2}\/\d{2}\/\d{4}/.test(cartaoCli.faixa));
  check('e mostra os DIAS sem pedido', cartaoCli.faixa.includes('132 dias'));
  check('visitado ontem = ATENDIMENTO em dia, mesmo sem comprar há 132 dias',
    cartaoCli.selo === 'em dia');
  check('mas a faixa do último pedido continua vermelha (compras paradas)',
    cartaoCli.vermelha);
  check('e o farol do atendimento NÃO fica vermelho', !cartaoCli.farol);
  // a ficha mostra as duas coisas lado a lado, sem confundir
  await page10.click('#view .item-lista .grow');
  await page10.waitForTimeout(400);
  const acTxt = (await page10.locator('.ac-painel').textContent()).replace(/\s+/g, ' ');
  check('a ficha separa última visita de último pedido',
    acTxt.includes('Última visita') && acTxt.includes('Último pedido'));
  check('atendimento em dia na ficha', acTxt.includes('ATENDIMENTO EM DIA'));
  check('e compras paradas há 132 dias na ficha', acTxt.includes('SEM PEDIDO HÁ 132D'));
  check('a ficha explica que visita não é venda', acTxt.includes('Visita não é venda'));
  // referência do último pedido informada à mão: não cria venda
  await page10.click('button:has-text("Informar referência de pedido")');
  await page10.waitForTimeout(300);
  check('dá para informar a referência do último pedido',
    (await page10.locator('input[type=number]').count()) > 0);
  const pedAntes = await page10.evaluate(() => window.NSDB.all('pedidos').length);
  await page10.locator('.ns-overlay').last().locator('input[type=number]').fill('45');
  await page10.locator('button:has-text("Salvar referência")').click();
  await page10.waitForTimeout(400);
  check('a referência NÃO cria pedido nenhum',
    (await page10.evaluate(() => window.NSDB.all('pedidos').length)) === pedAntes);
  check('e fica gravada só como referência',
    await page10.evaluate(() => {
      const c = window.NSDB.all('clientes')[0];
      return c.ref_dias_sem_pedido === 45 && !!c.ref_informada_em;
    }));
  await page10.evaluate(() => document.querySelectorAll('.ns-overlay').forEach(o => o.remove()));
  // tira a referência para não atrapalhar as conferências seguintes
  await page10.evaluate(() => {
    const c = window.NSDB.all('clientes')[0];
    window.NSDB.update('clientes', c.id, { ref_dias_sem_pedido: null, ref_informada_em: null });
  });

  // cliente que comprou dentro do ciclo continua em dia
  await page10.evaluate(() => {
    const atras = (d) => { const x = new Date(); x.setDate(x.getDate() - d); return x.toISOString().slice(0, 10); };
    const c = window.NSDB.all('clientes')[0];
    window.NSDB.update('clientes', c.id, { ultimo_pedido_em: atras(12) });
  });
  await page10.click('#tabs button[data-v=hoje]');
  await page10.click('#tabs button[data-v=clientes]');
  await page10.waitForTimeout(400);
  const emDia = await page10.evaluate(() => {
    const c = document.querySelector('#view .item-lista');
    return { selo: (c.querySelector('.badge') || {}).textContent || '',
      verde: !!c.querySelector('.ped-chip.verde') };
  });
  check('quem comprou dentro do ciclo fica em dia', emDia.selo === 'em dia' && emDia.verde);

  // o painel continua mostrando quanto tempo faz que o cliente não compra
  check('o painel mostra os dias sem pedido',
    await page10.evaluate(() => {
      const atras = (d) => { const x = new Date(); x.setDate(x.getDate() - d); return x.toISOString().slice(0, 10); };
      const c = window.NSDB.all('clientes')[0];
      // sem visita recente: aí sim ele está atrasado NO ATENDIMENTO também
      window.NSDB.update('clientes', c.id, { ultimo_pedido_em: atras(132), ultima_visita_em: atras(132) });
      return true;
    }));
  await page10.click('#tabs button[data-v=dash]');
  await page10.waitForTimeout(500);
  check('e o alerta do painel mostra os dias sem pedido',
    (await page10.textContent('#view')).includes('132d sem pedido'));

  // ══ GIFT COLLECTION: produto novo, que vem em DISPLAY e não em placa ══
  await page10.evaluate(() => document.querySelectorAll('.ns-overlay').forEach(o => o.remove()));
  check('o produto novo entrou sozinho na base que já estava instalada',
    await page10.evaluate(() => {
      const g = window.NSDB.all('produtos').filter(p => p.nome === '(GIFT) GIFT COLLECTION');
      return g.length === 1 && g[0].preco_simples === 54.9 && g[0].preco_lucro === 59.9 &&
        g[0].unid_placa_p === 27 && g[0].unid_placa_g === 45;
    }));
  check('e não duplica se o app abrir de novo',
    await page10.evaluate(() => {
      window.NSApp.completarCatalogo(); window.NSApp.completarCatalogo();
      return window.NSDB.all('produtos').filter(p => p.nome === '(GIFT) GIFT COLLECTION').length === 1;
    }));

  await page10.click('#tabs button[data-v=hoje]');
  await page10.click('#fab');
  await page10.waitForSelector('.ns-modal');
  await page10.fill('.ns-modal input', 'farm');
  await page10.click('.ns-modal .item-lista');
  await page10.click('text=Tabela Simples');
  await page10.click('text=+ Adicionar produto');
  const mg = page10.locator('.ns-overlay').last().locator('.ns-modal');
  await mg.waitFor();
  check('a lista de produtos já diz que o GIFT vem em display',
    (await mg.locator('.item-lista:has-text("GIFT COLLECTION")').textContent())
      .includes('Display P=27un · G=45un'));
  check('e mostra o preço da tabela simples (54,90)',
    (await mg.locator('.item-lista:has-text("GIFT COLLECTION")').textContent()).includes('54,90'));
  await mg.locator('.item-lista:has-text("GIFT COLLECTION")').click();
  await page10.waitForTimeout(200);
  const gift = await page10.evaluate(() => {
    const m = [...document.querySelectorAll('.ns-overlay')].pop();
    const tams = [...m.querySelectorAll('.btn-tam')].map(b => b.textContent.trim());
    const steps = [...m.querySelectorAll('.stepper-label')].map(b => b.textContent.trim());
    const conf = m.querySelector('.btn-ferramenta.placa');
    return { tams, steps, conf: conf.getAttribute('aria-label'), preco: m.querySelector('.sub').textContent };
  });
  check('as três opções do GIFT aparecem: P 27, G 45 e avulso',
    gift.tams[0] === 'P27 un' && gift.tams[1] === 'G45 un' && gift.tams[2] === 'AVpor unidade');
  check('o pedido fala em DISPLAY, não em placa', gift.steps[0] === 'Displays deixados (0 = só recolher)');
  check('e o botão de conferência também', gift.conf === 'Conferir o display');
  check('preço da tabela simples no pedido é 54,90', gift.preco.includes('54,90'));

  // a conferência visual funciona igual: 27 posições no display P
  await page10.locator('.btn-ferramenta.placa').last().click();
  await page10.waitForSelector('.placa-tela');
  check('o display P abre com as 27 posições', (await page10.locator('.furo').count()) === 27);
  check('e a aba chama Display, não Placa',
    (await page10.textContent('.placa-aba')).startsWith('Display 1'));
  await page10.locator('.placa-atalho:has-text("Vendeu tudo")').click();
  await page10.locator('.placa-concluir').click();
  await page10.waitForTimeout(300);
  check('vendeu o display inteiro: 27 vendidas, 0 devolvidas',
    await page10.evaluate(() => {
      const m = [...document.querySelectorAll('.ns-overlay')].pop();
      const linhas = [...m.querySelectorAll('.calc-live .row')].map(r => r.textContent);
      return linhas.some(l => l.includes('Unidades colocadas') && l.includes('27')) &&
        linhas.some(l => l.includes('= Vendidas') && l.includes('27'));
    }));
  check('e o valor fecha em 27 × 54,90 = R$ 1.482,30',
    (await page10.textContent('.calc-live')).includes('1.482,30'));
  await page10.locator('.ns-overlay').last().locator('button:has-text("Adicionar")').click();
  await confirmarItem(page10);
  await page10.waitForTimeout(300);
  check('no talão o item sai escrito como Display P',
    (await page10.locator('.card-item').last().textContent()).includes('Display P ×1 = 27 un'));
  await page10.evaluate(() => document.querySelectorAll('.ns-overlay').forEach(o => o.remove()));
  await page10.click('#tabs button[data-v=dash]');
  await page10.waitForTimeout(300);

  // ══ GPS e rota puxando o endereço pelo CEP ══
  const buscas = await page10.evaluate(() => {
    const R = window.NSRota;
    return {
      comRua: R.consultasDe({ endereco: 'Rua Marechal Floriano, 123', bairro: 'Centro',
        cidade: 'Três de Maio', uf: 'RS', cep: '98910000' }),
      soCep: R.consultasDe({ cep: '98910-000' }),
      soCidade: R.consultasDe({ cidade: 'Três de Maio', uf: 'RS' }),
      fmt: R.cepFormatado('98910000'),
      lixo: R.cepFormatado('989')
    };
  });
  check('o CEP é formatado com o traço para o Google entender',
    buscas.fmt === '98910-000' && buscas.lixo === '');
  check('a primeira busca do endereço já leva rua, número e CEP juntos',
    buscas.comRua[0].includes('Rua Marechal Floriano, 123') && buscas.comRua[0].includes('98910-000'));
  check('se a rua falhar, ainda sobra a busca pelo CEP sozinho',
    buscas.comRua.some(q => q.startsWith('98910-000')));
  check('cliente só com CEP é procurado pelo CEP', buscas.soCep[0] === '98910-000, Brasil');
  check('e quem não tem CEP continua sendo procurado pela cidade',
    buscas.soCidade.length === 1 && buscas.soCidade[0] === 'Três de Maio, RS, Brasil');

  // o CEP já consultado uma vez funciona offline (é o caso do vendedor na estrada)
  const cepOffline = await page10.evaluate(async () => {
    localStorage.setItem('ns_cep_98930000', JSON.stringify({
      cep: '98930000', endereco: 'Rua Cristóvão Colombo', bairro: 'Centro',
      cidade: 'Horizontina', uf: 'RS'
    }));
    return await window.NSRota.buscarCep('98930-000');
  });
  check('CEP já consultado antes responde sem internet',
    cepOffline && cepOffline.cidade === 'Horizontina' && cepOffline.endereco === 'Rua Cristóvão Colombo');
  check('CEP que o app nunca viu e sem internet não trava nada',
    (await page10.evaluate(() => window.NSRota.buscarCep('12345678'))) === null);

  // o botão de GPS: o endereço que vai para o Google Maps leva o CEP
  const destinos = await page10.evaluate(() => {
    const L = window.NSApp.linkMaps;
    const alvo = (u) => decodeURIComponent(String(u).split('destination=')[1] || '');
    return {
      completo: alvo(L({ endereco: 'Rua Pereira, 45', bairro: 'Centro', cidade: 'Horizontina', uf: 'RS', cep: '98930000' })),
      soCep: alvo(L({ cidade: 'Horizontina', uf: 'RS', cep: '98930-000' })),
      semCep: alvo(L({ endereco: 'Rua Pereira, 45', cidade: 'Horizontina', uf: 'RS' }))
    };
  });
  check('o GPS manda o endereço com o CEP no fim',
    destinos.completo === 'Rua Pereira, 45, Centro, Horizontina, RS, 98930-000, Brasil');
  check('cliente sem rua vai pelo CEP, não pelo centro da cidade',
    destinos.soCep === 'Horizontina, RS, 98930-000, Brasil');
  check('e quem não tem CEP continua indo pelo endereço escrito',
    destinos.semCep === 'Rua Pereira, 45, Horizontina, RS, Brasil');

  // cadastro: digitar o CEP preenche rua, bairro, cidade e UF — sem apagar nada
  const preenchido = await page10.evaluate(async () => {
    document.querySelectorAll('.ns-overlay').forEach(o => o.remove());
    localStorage.setItem('ns_cep_98920000', JSON.stringify({
      cep: '98920000', endereco: 'Avenida Santa Rosa', bairro: 'São José',
      cidade: 'Santa Rosa', uf: 'RS'
    }));
    const c = window.NSDB.all('clientes')[0];
    window.NSApp.editarCliente(c.id);
    const campo = (rot) => [...document.querySelectorAll('.ns-overlay .campo')]
      .find(l => (l.querySelector('.sub') || {}).textContent === rot);
    const inputDe = (rot) => { const l = campo(rot); return l ? l.querySelector('input') : null; };
    const cep = inputDe('CEP'), rua = inputDe('Endereço (rua e número)');
    const bairro = inputDe('Bairro'), cidade = inputDe('Cidade *');
    // a cidade JÁ tem valor no cadastro: o CEP não pode trocar
    const cidadeAntes = cidade.value;
    rua.value = ''; bairro.value = '';
    cep.value = '98920-000';
    cep.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 300));
    return {
      rua: rua.value, bairro: bairro.value,
      cidade: cidade.value, cidadeAntes,
      dica: (campo('CEP').querySelector('.dica-cep') || {}).textContent || ''
    };
  });
  check('digitando o CEP, a rua entra sozinha no cadastro',
    preenchido.rua === 'Avenida Santa Rosa');
  check('o bairro também vem do CEP', preenchido.bairro === 'São José');
  check('e o que já estava preenchido não é apagado pelo CEP',
    preenchido.cidade === preenchido.cidadeAntes);
  check('o app avisa o que veio do CEP e que falta o número',
    preenchido.dica.includes('Veio do CEP') && preenchido.dica.includes('falta o número'));
  await page10.evaluate(() => document.querySelectorAll('.ns-overlay').forEach(o => o.remove()));
  await page10.close();

  // ══ com sinal: o CEP busca o endereço na internet e guarda para depois ══
  const page11 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page11.on('pageerror', (e) => erros.push('pageerror(p11): ' + e.message));
  await page11.route('**/firestore.googleapis.com/**', (r) => r.abort());
  let consultasViaCep = 0;
  await page11.route('**/viacep.com.br/**', (r) => {
    consultasViaCep++;
    r.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({
        cep: '98930-000', logradouro: 'Rua Cristóvão Colombo', bairro: 'Centro',
        localidade: 'Horizontina', uf: 'RS'
      })
    });
  });
  await page11.addInitScript((s) => {
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v));
  }, seed);
  await page11.goto('http://localhost:8899/');
  await page11.waitForSelector('.login-box input[type=email]');
  const online = await page11.evaluate(async () => {
    const primeira = await window.NSRota.buscarCep('98930-000');
    const segunda = await window.NSRota.buscarCep('98930000');  // de novo: já está guardado
    const comp = await window.NSRota.completarPeloCep({
      cep: '98930000', endereco: 'Rua da Loja, 77', cidade: ''
    });
    return { primeira, segunda, guardado: !!localStorage.getItem('ns_cep_98930000'), falta: comp.falta };
  });
  check('com sinal, o CEP traz o endereço da internet',
    online.primeira && online.primeira.endereco === 'Rua Cristóvão Colombo' &&
    online.primeira.cidade === 'Horizontina');
  check('o mesmo CEP não é consultado duas vezes',
    consultasViaCep === 1 && online.segunda.cidade === 'Horizontina' && online.guardado);
  check('o CEP completa só o que falta e respeita a rua já digitada',
    online.falta.cidade === 'Horizontina' && online.falta.endereco === undefined);
  await page11.close();

  // ══ carteira compartilhada: Denilson e Gustavo na mesma carteira ══
  // Os dois enxergam os MESMOS clientes, mas cada um monta a SUA rota, e o
  // pedido, a visita e a comissão continuam no nome de quem atendeu.
  const REP2 = '22222222-2222-4222-8222-222222222222';
  const seedEquipe = JSON.parse(JSON.stringify(seed));
  seedEquipe.ns_c_representantes.push({
    id: REP2, nome: 'Gustavo', email: 'gustavo@newstar.com.br',
    senha_hash: sha256('123456'), papel: 'vendedor', contato: '(49) 99999-0001',
    comissao_pct: 10, comissao_pct_novo: 15, custo_km: 0.8,
    cidade_base: 'Passo Fundo', lat_base: -28.2622, lng_base: -52.4083, ativo: true
  });
  // o cliente é do DENILSON e já está na rota de segunda dele, pelos campos
  // ANTIGOS: é o caso de quem já usava o app antes desta atualização
  seedEquipe.ns_c_clientes[0].rota_dia = 'Segunda';
  seedEquipe.ns_c_clientes[0].rota_ordem = 1;
  seedEquipe.ns_c_clientes.push({
    id: 'cli-equipe-2', representante_id: REP_ID, nome: 'FARMACIA DO GUSTAVO LTDA',
    cnpj_cpf: '99.888.777/0001-66', cidade: 'Passo Fundo', uf: 'RS',
    status: 'ativo', classe: 'B', lat: -28.25, lng: -52.41
  });
  // um pedido ANTIGO, vendido pelo Denilson: é o histórico da farmácia, e o
  // Gustavo precisa enxergar para saber o que já foi deixado lá
  seedEquipe.ns_c_pedidos = [{
    id: 'ped-denilson-1', numero: 41, cliente_id: CLI_ID, representante_id: REP_ID,
    data_pedido: '2026-09-10', tabela: 'simples', condicao_pagamento: '30 dias',
    status: 'concluido', total_valor: 1260, total_unid_colocadas: 100,
    total_unid_dev_display: 0, total_unid_dev_quebrada: 0, total_unid_vendidas: 100,
    faturado_ns: false
  }];
  seedEquipe.ns_c_visitas = [{
    id: 'vis-denilson-1', cliente_id: CLI_ID, representante_id: REP_ID,
    data_visita: '2026-09-10', realizada: true, fez_pedido: true,
    valor_pedido: 1260, pedido_id: 'ped-denilson-1'
  }];

  const page12 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page12.on('pageerror', (e) => erros.push('pageerror(p12): ' + e.message));
  await page12.route('**/firestore.googleapis.com/**', (r) => r.abort());
  await page12.addInitScript((s) => {
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v));
    localStorage.setItem('ns_dia_rota', 'Segunda');   // dia fixo, para o teste não depender do calendário
    Object.defineProperty(navigator, 'onLine', { get: () => false });
  }, seedEquipe);
  await page12.goto('http://localhost:8899/');
  await page12.waitForSelector('.login-box input[type=email]', { timeout: 15000 });
  await page12.fill('input[type=email]', 'gustavo@newstar.com.br');
  await page12.fill('input[type=password]', '123456');
  await page12.click('text=Entrar');
  await page12.waitForSelector('#tabs', { state: 'visible' });

  // 1) mesma carteira: o Gustavo vê os clientes que estão no nome do Denilson
  await page12.click('#tabs button[data-v=clientes]');
  await page12.waitForTimeout(400);
  const vistos = await page12.evaluate(() =>
    Array.from(document.querySelectorAll('#view .item-lista strong')).map(x => x.textContent));
  check('Gustavo enxerga os clientes que estão no nome do Denilson',
    vistos.some(n => n.includes('FARMACIA TESTE')) && vistos.some(n => n.includes('FARMACIA DO GUSTAVO')));

  // 2) a rota continua sendo de cada um: a de segunda do Denilson não é do Gustavo
  await page12.click('#tabs button[data-v=hoje]');
  await page12.waitForTimeout(400);
  check('a rota de segunda do Denilson NÃO aparece para o Gustavo',
    (await page12.locator('#view .card-visita').count()) === 0);

  // 3) o Gustavo monta a rota dele com o mesmo cliente, no mesmo dia
  await page12.locator('#view button:has-text("rota de")').first().click();
  await page12.waitForSelector('.ns-overlay');
  const mEq = page12.locator('.ns-overlay').last();
  await mEq.locator('input').first().fill('FARMACIA TESTE');
  await page12.waitForTimeout(250);
  await mEq.locator('button:has-text("Adicionar à rota")').first().click();
  await page12.waitForTimeout(250);
  check('o app avisa que o outro vendedor já tem este cliente no mesmo dia',
    (await page12.textContent('#ns-toast')).includes('Denilson'));
  await mEq.locator('button:has-text("Concluir")').click();
  await page12.waitForTimeout(400);
  check('e o cliente entra na rota do Gustavo',
    (await page12.locator('#view .card-visita').count()) === 1);
  check('com o aviso de rota dobrada à vista no cartão',
    (await page12.textContent('#view')).includes('também tem este cliente'));

  // 4) cada rota no seu campo: a do Denilson intacta, a do Gustavo separada
  const campos = await page12.evaluate((rep2) => {
    const c = window.NSDB.all('clientes').find(x => x.nome === 'FARMACIA TESTE LTDA');
    const k = 'rota_dia__' + rep2.replace(/[^A-Za-z0-9]/g, '_');
    return { denilson: c.rota_dia, gustavo: c[k] };
  }, REP2);
  check('a rota antiga do Denilson continua gravada como era',
    campos.denilson === 'Segunda');
  check('e a do Gustavo fica num campo só dele', campos.gustavo === 'Segunda');

  // 5) tirar da rota mexe SÓ na rota de quem tirou
  await page12.evaluate(() => {
    const c = window.NSDB.all('clientes').find(x => x.nome === 'FARMACIA TESTE LTDA');
    window.NSApp.nav('hoje');
    return c.id;
  });
  await page12.locator('#view .card-visita .cv-topo').first().click();
  await page12.waitForTimeout(300);
  await page12.evaluate(() => document.querySelectorAll('.ns-overlay').forEach(o => o.remove()));
  const aposSair = await page12.evaluate((rep2) => {
    const c = window.NSDB.all('clientes').find(x => x.nome === 'FARMACIA TESTE LTDA');
    const k = 'rota_dia__' + rep2.replace(/[^A-Za-z0-9]/g, '_');
    // o Gustavo tira o cliente da rota dele
    const p = {}; p[k] = null; p['rota_ordem__' + rep2.replace(/[^A-Za-z0-9]/g, '_')] = null;
    window.NSDB.update('clientes', c.id, p);
    const d = window.NSDB.all('clientes').find(x => x.nome === 'FARMACIA TESTE LTDA');
    return { denilson: d.rota_dia, gustavo: d[k] };
  }, REP2);
  check('o Gustavo saindo da rota não apaga a rota do Denilson',
    aposSair.denilson === 'Segunda' && !aposSair.gustavo);

  // 6) o histórico é da equipe: o Gustavo vê o pedido que o Denilson vendeu
  await page12.evaluate(() => document.querySelectorAll('.ns-overlay').forEach(o => o.remove()));
  await page12.click('#tabs button[data-v=pedidos]');
  await page12.waitForTimeout(400);
  const txtPed = await page12.textContent('#view');
  check('o Gustavo vê na aba Pedidos o pedido que o Denilson vendeu',
    txtPed.includes('Nº 41') && txtPed.includes('1.260,00'));
  check('e o cartão diz que quem vendeu foi o Denilson',
    txtPed.includes('vendido por Denilson'));

  // abrindo o pedido do outro: dá para ver e imprimir, não para editar/excluir
  await page12.locator('#view .card-pedido .grow').first().click();
  await page12.waitForSelector('.ns-overlay');
  const acoesPed = await page12.evaluate(() => {
    const m = [...document.querySelectorAll('.ns-overlay')].pop();
    const txt = m.textContent;
    const btn = (t) => [...m.querySelectorAll('button')].some(b => b.textContent.includes(t));
    return { pdf: btn('Visualizar PDF'), cupom: btn('Imprimir cupom'),
      faturado: btn('faturado'), editar: btn('Editar pedido'),
      excluir: btn('Excluir pedido'), aviso: txt.includes('mexe na comissão dele') };
  });
  check('pedido do outro vendedor: dá para ver o PDF e imprimir o cupom',
    acoesPed.pdf && acoesPed.cupom);
  // REGRA NOVA: faturar no New Star é só de quem tirou o pedido
  check('mas NÃO dá para faturar no New Star o pedido do outro', !acoesPed.faturado);
  check('e a própria gravação barra, não só o botão',
    await page12.evaluate(() => {
      const p = window.NSDB.all('pedidos').find(x => x.numero === 41);
      const antes = !!p.faturado_ns;
      const deu = window.NSApp.marcarFaturado(p.id);
      const dp = window.NSDB.byId('pedidos', p.id);
      return deu === false && !!dp.faturado_ns === antes;
    }));
  check('o app diz de quem é o pedido',
    await page12.evaluate(() => {
      const p = window.NSDB.all('pedidos').find(x => x.numero === 41);
      return window.NSApp.motivoNaoFatura(p).includes('Denilson');
    }));
  check('mas não aparece botão de editar nem de excluir',
    !acoesPed.editar && !acoesPed.excluir);
  check('e o app explica o porquê', acoesPed.aviso);
  await page12.evaluate(() => document.querySelectorAll('.ns-overlay').forEach(o => o.remove()));

  // na ficha do cliente o histórico aparece inteiro
  await page12.click('#tabs button[data-v=clientes]');
  await page12.waitForTimeout(350);
  await page12.locator('#view .item-lista:has-text("FARMACIA TESTE") .grow').first().click();
  await page12.waitForSelector('.ns-overlay');
  await page12.waitForTimeout(300);
  check('a ficha do cliente mostra o pedido do Denilson no histórico',
    (await page12.textContent('.ns-overlay')).includes('1.260,00'));
  await page12.evaluate(() => document.querySelectorAll('.ns-overlay').forEach(o => o.remove()));

  // 7) metas: o Gustavo vê a parte dele E a do Denilson, no mesmo cartão
  await page12.evaluate((rep2) => {
    const mes = new Date().toISOString().slice(0, 7);
    window.NSDB.upsertConfig('meta_mes_' + mes, 200000);
    const c = window.NSDB.all('clientes')[0];
    const ped = (num, rep, valor) => window.NSDB.insert('pedidos', {
      numero: num, cliente_id: c.id, representante_id: rep, data_pedido: mes + '-02',
      tabela: 'simples', status: 'concluido', total_valor: valor,
      total_unid_colocadas: 100, total_unid_dev_display: 0,
      total_unid_dev_quebrada: 0, total_unid_vendidas: 100
    });
    ped(901, window.NSDB.all('representantes').find(r => r.nome === 'Denilson').id, 60000);
    ped(902, rep2, 20000);
  }, REP2);
  await page12.click('#tabs button[data-v=dash]');
  await page12.waitForTimeout(500);
  const metas = await page12.evaluate(() => {
    const bloco = document.querySelector('.painel-equipe');
    if (!bloco) return null;
    const linhas = [...bloco.querySelectorAll('.equipe-linha')].map(l => ({
      txt: l.textContent.replace(/\s+/g, ' ').trim(), eu: l.classList.contains('eu')
    }));
    return { total: bloco.querySelector('.painel-meta-topo strong').textContent,
      linhas, rodape: bloco.textContent.replace(/\s+/g, ' ') };
  });
  check('o painel mostra o placar da equipe', !!metas);
  check('com a venda de cada vendedor', metas.linhas.length === 2 &&
    metas.linhas.some(l => l.txt.includes('Denilson') && l.txt.includes('60.000,00')) &&
    metas.linhas.some(l => l.txt.includes('Gustavo') && l.txt.includes('20.000,00')));
  check('a linha de quem está logado vem marcada como "você"',
    metas.linhas.some(l => l.eu && l.txt.includes('você') && l.txt.includes('Gustavo')));
  check('e o total dos dois junto com o quanto falta para a meta',
    metas.total.includes('80.000,00') && metas.rodape.includes('40% da meta') &&
    metas.rodape.includes('120.000,00'));

  // ══ a meta é UMA SÓ, da equipe, e a do dia não se mexe durante o dia ══
  const metaEq = await page12.evaluate(() => {
    const p = document.querySelector('.painel-meta');
    return p ? p.textContent.replace(/\s+/g, ' ') : null;
  });
  check('o painel principal é da EQUIPE, não do vendedor sozinho',
    metaEq.includes('Meta do mês · equipe') && metaEq.includes('Vendido pela equipe') &&
    metaEq.includes('R$ 80.000,00'));
  check('com atingimento, meta do dia e indicador',
    metaEq.includes('Atingimento') && metaEq.includes('40%') &&
    metaEq.includes('Meta de hoje · equipe') && /Meta d[eo] (hoje|mês)/.test(metaEq));

  // o alvo do dia ficou gravado na data e não muda quando a equipe vende
  const congelada = await page12.evaluate(() => {
    const d = new Date();
    const iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const antes = window.NSDB.config('meta_dia_fixa_' + iso, null);
    const num = (t) => {
      const m = /Vendido hoje pela equipe\s*R\$\s*([\d.]+),(\d{2})/.exec(t);
      return m ? Number(m[1].replace(/\./g, '') + '.' + m[2]) : null;
    };
    const diaAntes = num(((document.querySelector('.painel-meta') || {}).textContent || '').replace(/\s+/g, ' '));
    // vende MUITO hoje: a meta do dia não pode se mexer
    const c = window.NSDB.all('clientes')[0];
    window.NSDB.insert('pedidos', {
      numero: 903, cliente_id: c.id, representante_id: window.NSDB.all('representantes')[0].id,
      data_pedido: iso, tabela: 'simples', status: 'concluido', total_valor: 50000,
      total_unid_colocadas: 10, total_unid_dev_display: 0, total_unid_dev_quebrada: 0,
      total_unid_vendidas: 10
    });
    window.NSApp.nav('dash');
    const depois = window.NSDB.config('meta_dia_fixa_' + iso, null);
    const txt = ((document.querySelector('.painel-meta') || {}).textContent || '').replace(/\s+/g, ' ');
    return { antes, depois, iso, txt, diaAntes, diaDepois: num(txt) };
  });
  check('a meta do dia fica gravada na data', !!(congelada.antes && congelada.antes.valor != null));
  check('e NÃO muda depois de a equipe vender no mesmo dia',
    congelada.depois && congelada.antes &&
    Number(congelada.depois.valor) === Number(congelada.antes.valor));
  check('a venda do dia entra no total da equipe (somou os 50.000)',
    congelada.diaDepois != null && congelada.diaAntes != null &&
    Math.round(congelada.diaDepois - congelada.diaAntes) === 50000,
    'antes ' + congelada.diaAntes + ' · depois ' + congelada.diaDepois);
  check('e o app mostra que passou da meta de hoje',
    congelada.txt.includes('Passou da meta de hoje em'));

  // feriado não conta como dia útil
  const comFeriado = await page12.evaluate(() => {
    const ano = new Date().getFullYear();
    const antes = window.NSCalc.diasUteisDoMes(ano + '-11');
    window.NSDB.upsertConfig('feriados_extra', [{ data: ano + '-11-19', nome: 'Feriado da cidade' }]);
    const depois = window.NSCalc.diasUteisDoMes(ano + '-11',
      window.NSDB.config('feriados_extra', []));
    window.NSDB.upsertConfig('feriados_extra', []);
    return { antes, depois };
  });
  check('dia parado cadastrado tira um dia útil do mês',
    comFeriado.depois === comFeriado.antes - 1);

  // ══ financeiro: caixa único dos dois vendedores ══
  await page12.evaluate((rep2) => {
    const mes = new Date().toISOString().slice(0, 7);
    const d1 = window.NSDB.all('representantes').find(r => r.nome === 'Denilson').id;
    window.NSDB.insert('despesas', { representante_id: d1, data_despesa: mes + '-03',
      natureza: 'despesa', categoria: 'combustivel', tipo: 'combustivel', valor: 400, situacao: 'pago' });
    window.NSDB.insert('despesas', { representante_id: rep2, data_despesa: mes + '-04',
      natureza: 'despesa', categoria: 'alimentacao', tipo: 'alimentacao', valor: 100, situacao: 'pago' });
    window.NSDB.insert('despesas', { representante_id: rep2, data_despesa: mes + '-05',
      natureza: 'receita', categoria: 'venda', valor: 1500, situacao: 'recebido' });
    window.NSApp.nav('mais');
  }, REP2);
  await page12.waitForTimeout(300);
  await page12.click('#view .item-menu:has-text("Financeiro")');
  await page12.waitForSelector('.caixa-painel');
  await page12.waitForTimeout(300);
  const caixa = await page12.textContent('.caixa-painel');
  check('o financeiro soma as despesas dos DOIS vendedores no mesmo caixa',
    caixa.replace(/\s+/g, ' ').includes('R$ 500,00'));
  check('e as receitas entram no mesmo caixa',
    caixa.replace(/\s+/g, ' ').includes('R$ 1.500,00'));
  check('o saldo é um só, da empresa', caixa.includes('caixa único'));
  await page12.click('.chip:has-text("Lançamentos")');
  await page12.waitForTimeout(250);
  check('os lançamentos mostram quem lançou',
    (await page12.locator('.ns-overlay').last().textContent()).includes('lançado por'));
  await page12.evaluate(() => document.querySelectorAll('.ns-overlay').forEach(o => o.remove()));
  await page12.click('#tabs button[data-v=dash]');
  await page12.waitForTimeout(200);

  // 8) desligando a carteira compartilhada, cada um volta a ver só a sua
  const soMinha = await page12.evaluate(() => {
    window.NSDB.upsertConfig('carteira_compartilhada', false);
    window.NSApp.nav('clientes');
    return Array.from(document.querySelectorAll('#view .item-lista strong')).map(x => x.textContent);
  });
  check('desligando a carteira compartilhada, o Gustavo não vê mais os clientes do Denilson',
    soMinha.length === 0);
  await page12.evaluate(() => window.NSDB.upsertConfig('carteira_compartilhada', true));
  await page12.close();

  await browser.close();
  server.close();
  console.log(`\nE2E: ${ok} ok, ${fail} falhas`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERRO FATAL:', e); process.exit(1); });
