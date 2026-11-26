// NEW STAR — endpoint para o app "Bluetooth Print" (iOS/Android)
// GET /api/cupom?id=<id do pedido>  →  JSON no formato do app:
//   type 0 = texto {content, bold, align, format} · type 1 = imagem {path, align}
//   align: 0 esquerda · 1 centro · 2 direita · format: 0 normal · 2 grande
// O app é aberto pelo sistema via bprint://<esta URL> e imprime direto na térmica.

const PROJ = 'app-newstar';
const KEY = 'AIzaSyC7LOnwuHFeXBIP2usV-0x6Nd9SY51r2g4';
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJ}/databases/(default)/documents`;

function dec(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  return null;
}
function docToObj(d) {
  const o = { id: d.name.split('/').pop() };
  for (const [k, v] of Object.entries(d.fields || {})) o[k] = dec(v);
  return o;
}
async function getDoc(col, id) {
  const r = await fetch(`${BASE}/${col}/${encodeURIComponent(id)}?key=${KEY}`);
  if (!r.ok) return null;
  return docToObj(await r.json());
}
async function query(col, campo, valor) {
  const r = await fetch(`${BASE.replace(/\/documents$/, '')}/documents:runQuery?key=${KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: col }],
      where: { fieldFilter: { field: { fieldPath: campo }, op: 'EQUAL', value: { stringValue: valor } } }
    } })
  });
  const rows = await r.json();
  return rows.filter(x => x.document).map(x => docToObj(x.document));
}

const fmtBR = (n) => 'R$ ' + Number(n || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const dataBR = (iso) => iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '';
function fmtCNPJ(v) {
  const d = String(v || '').replace(/\D/g, '');
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  return String(v || '');
}
// telefone do vendedor como o cliente lê: (54) 98127-9282
// (mesma regra do app, em public/js/calc.js — se mudar lá, mude aqui)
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

// montarLinhas é puro (testável em Node)
// ordem oficial do catalogo (mesma do app): o cupom impresso sai sempre nesta
// sequencia, e dentro do mesmo produto a placa P vem antes da G.
const ORDEM_PRODUTOS = [
  '(BRAG) BRINCO ARGOLINHA',
  '(BRP) BRINCO PEQUENO CLASSIC',
  '(PONTO DE LUZ) PONTO DE LUZ ZIRCONIA',
  '(PONTO DE LUZ) PONTO DE LUZ ZIRC\u00d4NIA',
  '(LUXO) LUXO DOURADO',
  '(LUXO) LUXO PRATA',
  '(PARIS) GARGANTILHA PARIS',
  '(PULA) PULSEIRA ADULTA',
  '(PUL) PULSEIRA INFANTIL',
  '(NEW YORK) GARGANTILHA NEW YORK',
  '(ANEL) ANEL REGUL\u00c1VEL',
  '(GIFT) GIFT COLLECTION'
];
const ORDEM_TAMANHO = { P: 0, G: 1, AV: 2 };
// GIFT COLLECTION vem em DISPLAY, nao em placa (mesma copia que esta no app)
const PRODUTOS_DISPLAY = ['(GIFT) GIFT COLLECTION'];
function ehDisplay(p) {
  if (!p) return false;
  if (p.suporte) return String(p.suporte).toLowerCase() === 'display';
  return PRODUTOS_DISPLAY.indexOf(String(p.nome || '')) >= 0;
}
function rotuloSuporte(p) { return ehDisplay(p) ? 'Display' : 'Placa'; }
function ordemProduto(p) {
  const i = ORDEM_PRODUTOS.indexOf((p && p.nome) || '');
  return i < 0 ? ORDEM_PRODUTOS.length : i;
}
function ordenarItens(itens, produtos) {
  const de = (id) => produtos.find(p => p.id === id) || {};
  return itens.slice().sort((a, b) => {
    const pa = de(a.produto_id), pb = de(b.produto_id);
    const d = ordemProduto(pa) - ordemProduto(pb);
    if (d) return d;
    const n = String(pa.nome || '').localeCompare(String(pb.nome || ''), 'pt-BR');
    if (n) return n;
    return (ORDEM_TAMANHO[a.tamanho] != null ? ORDEM_TAMANHO[a.tamanho] : 9) -
      (ORDEM_TAMANHO[b.tamanho] != null ? ORDEM_TAMANHO[b.tamanho] : 9);
  });
}

function montarLinhas({ pedido, itens, cliente, rep, produtos, observacoes, baseURL }) {
  const L = [];
  const t = (content, o) => L.push(Object.assign({ type: 0, content, bold: 0, align: 0, format: 0 }, o));
  const negativo = Number(pedido.total_valor) < 0;
  const fone = fmtFone(rep.contato || rep.telefone || rep.celular || '');
  const prodDe = (id) => produtos.find(p => p.id === id) || {};
  itens = ordenarItens(itens, produtos);

  t('NEW STAR', { bold: 1, align: 1, format: 2 });
  t('APP DO VENDEDOR', { align: 1 });
  t(negativo ? 'RECOLHIMENTO - CREDITO DO CLIENTE' : 'TALAO DE PEDIDO', { align: 1 });
  t('--------------------------------', { align: 1 });
  t('Pedido no ' + (pedido.numero || 'PENDENTE'), { bold: 1, format: 1 });
  t('Data: ' + dataBR(pedido.data_pedido));
  t('Vendedor: ' + (rep.nome || ''));
  if (fone) t('Contato: ' + fone);
  t('Cond. pgto: ' + (pedido.condicao_pagamento || '-'));
  t('--------------------------------', { align: 1 });
  t(cliente.nome || '', { bold: 1 });
  if (cliente.cnpj_cpf) t('CNPJ/CPF: ' + fmtCNPJ(cliente.cnpj_cpf));
  const cid = [cliente.cidade, cliente.uf].filter(Boolean).join(' - ');
  if (cid) t(cid);
  t('--------------------------------', { align: 1 });
  for (const it of itens) {
    const p = prodDe(it.produto_id);
    t((p.codigo ? p.codigo + ' ' : '') + (p.nome || '') + (p.variacao ? ' (' + p.variacao + ')' : ''), { bold: 1 });
    t(it.tamanho === 'AV'
      ? 'Avulso: ' + it.unid_colocadas + ' un'
      : rotuloSuporte(p) + ' ' + it.tamanho + ' x' + it.placas + ' = ' + it.unid_colocadas + ' un');
    // no CUPOM a devolucao se chama TROCA (no PDF continua "Devolvido")
    t('Qtd. trocada: ' + it.dev_display + ' | Qtd. quebrada: ' + it.dev_quebrada);
    t('Qtd. vendida: ' + it.unid_vendidas + ' | Valor unit.: ' + fmtBR(it.preco_unit));
    t('TOTAL ' + fmtBR(it.valor_total), { bold: 1, align: 2 });
    t(' ');
  }
  t('--------------------------------', { align: 1 });
  t('Colocadas: ' + pedido.total_unid_colocadas + ' | Trocadas: ' + pedido.total_unid_dev_display);
  t('Quebradas: ' + pedido.total_unid_dev_quebrada + ' | Vendidas: ' + pedido.total_unid_vendidas);
  t((negativo ? 'CREDITO ' : 'TOTAL ') + fmtBR(pedido.total_valor), { bold: 1, align: 2, format: 1 });
  if (observacoes) t(observacoes);
  t('--------------------------------', { align: 1 });
  // O cupom NAO leva o nome de quem recebeu nem a assinatura: os dois ficam
  // guardados no pedido, dentro do app. Aqui vai so a confirmacao do recebimento.
  t('RECEBIMENTO CONFIRMADO', { bold: 1, align: 1 });
  t('Pedido recebido e registrado digitalmente no aplicativo do vendedor.', { align: 1 });
  t(cliente.nome || '', { bold: 1, align: 1 });
  t(' ');
  t(' ');
  return L;
}

module.exports = async (req, res) => {
  try {
    const id = (req.query && req.query.id) || '';
    if (!id) return res.status(400).json([{ type: 0, content: 'Pedido nao informado.', bold: 1, align: 1, format: 0 }]);
    const pedido = await getDoc('pedidos', id);
    if (!pedido) return res.status(404).json([{ type: 0, content: 'Pedido nao encontrado.', bold: 1, align: 1, format: 0 }]);
    const [itens, cliente, rep, produtosDocs, cfg] = await Promise.all([
      query('pedido_itens', 'pedido_id', id),
      getDoc('clientes', pedido.cliente_id),
      getDoc('representantes', pedido.representante_id),
      fetch(`${BASE}/produtos?pageSize=300&key=${KEY}`).then(r => r.json()),
      getDoc('configuracoes', 'pdf_observacoes')
    ]);
    const produtos = (produtosDocs.documents || []).map(docToObj);
    const proto = (req.headers['x-forwarded-proto'] || 'https');
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const linhas = montarLinhas({
      pedido, itens, cliente: cliente || {}, rep: rep || {}, produtos,
      observacoes: (cfg && cfg.valor) || '', baseURL: proto + '://' + host
    });
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(linhas);
  } catch (e) {
    res.status(500).json([{ type: 0, content: 'Erro ao montar o cupom: ' + e.message, bold: 1, align: 1, format: 0 }]);
  }
};
module.exports.montarLinhas = montarLinhas;
