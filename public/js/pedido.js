/* NEW STAR — Módulo B: Talão de Pedido Digital
 * Fluxo: Cliente → Tabela → Placas/Produtos (dev. Display/Quebrada) →
 * Conferência → Assinatura → Concluído → PDF/Compartilhar/Imprimir */
(function () {
  'use strict';
  const { $, el, escH, toast, modal, confirmar, dataBR, hojeISO, ico, icoHTML, rot, repor,
    piscar, texto } = window.NSUI;
  const C = window.NSCalc, DB = window.NSDB;

  const precoDe = (p, tabela) => C.precoNaTabela(p, tabela);
  // total de placas do pedido (P + G, todas as coleções, repetidas inclusive)
  const placasDoPedido = (itens) => C.totalPlacas(itens, (id) => DB.byId('produtos', id));
  const nomeProd = (p) => p.nome + (p.variacao ? ' (' + p.variacao + ')' : '');
  // itens do pedido na ordem oficial do catálogo (placa P antes da G)
  const ordenarItensPed = (itens) => C.ordenarItens(itens, (id) => DB.byId('produtos', id));

  function sessao() { return window.NSApp.sessao(); }

  // ---------- identidade visual de cada tipo de item ----------
  // Placa P, Placa G e Avulso têm cores COMPLETAMENTE diferentes. Já aconteceu
  // de lançar placa pequena no lugar da grande e o prejuízo vir depois, então
  // aqui a cor pinta o botão, a faixa do item, os campos e até a janela de
  // confirmação — dá para ver o tipo sem ler nada.
  const TIPO_CLASSE = { P: 'p', G: 'g', AV: 'av' };
  const TIPO_INFO = {
    P: {
      sigla: 'P', nomeCurto: 'Placa P', doArtigo: 'da', o: 'a', adicionado: 'adicionada',
      nome: (prod) => (window.NSCalc.rotuloSuporte(prod) + ' PEQUENA').toUpperCase()
    },
    G: {
      sigla: 'G', nomeCurto: 'Placa G', doArtigo: 'da', o: 'a', adicionado: 'adicionada',
      nome: (prod) => (window.NSCalc.rotuloSuporte(prod) + ' GRANDE').toUpperCase()
    },
    AV: {
      sigla: 'AV', nomeCurto: 'Avulso', doArtigo: 'do', o: 'o', adicionado: 'adicionado',
      nome: () => 'AVULSO — UNIDADES SOLTAS'
    }
  };

  // triângulo de alerta = cliente com pendência aberta ou observação interna anotada
  function temAlertaCliente(clienteId) {
    return DB.all('pendencias').some(p => p.cliente_id === clienteId && !p.resolvida_em) ||
      DB.all('cliente_notas').some(n => n.cliente_id === clienteId);
  }

  // ============ NOVO PEDIDO (wizard) — também edita um pedido concluído ============
  function novo(clientePre, pedidoExistente) {
    const editando = !!pedidoExistente;
    const ped = editando ? {
      id: pedidoExistente.id, cliente_id: pedidoExistente.cliente_id,
      data: pedidoExistente.data_pedido, tabela: pedidoExistente.tabela,
      condicao_pagamento: pedidoExistente.condicao_pagamento,
      itens: ordenarItensPed(DB.all('pedido_itens').filter(i => i.pedido_id === pedidoExistente.id)
        .map(i => Object.assign({}, i))),
      obs: pedidoExistente.observacoes || '',
      desconto_pct: Number(pedidoExistente.desconto_pct || 0),
      assinatura: pedidoExistente.assinatura || null,
      assinante_nome: pedidoExistente.assinante_nome || null,
      deixou_display: !!pedidoExistente.deixou_display,
      material_deixado: pedidoExistente.material_deixado || ''
    } : {
      id: DB.uuid(), cliente_id: clientePre ? clientePre.id : null,
      data: hojeISO(), tabela: null, condicao_pagamento: null,
      itens: [], obs: '', assinatura: null, desconto_pct: 0
    };
    const m = modal(el('div'), {
      titulo: editando ? 'Editar Pedido nº ' + (pedidoExistente.numero || '') : 'Novo Pedido',
      full: true, bloqueado: true
    });
    if (editando) passoItens(); else passoCliente();

    // ---- Passo 1: cliente (busca parcial CNPJ / nome / cidade) ----
    function passoCliente() {
      if (ped.cliente_id) return passoTabela();
      const lista = el('div', { class: 'lista lista-busca' });
      const busca = el('input', {
        class: 'input big', placeholder: 'Buscar por CNPJ, nome ou cidade…',
        oninput: render
      });
      function render() {
        const q = busca.value.trim().toLowerCase();
        const qNum = q.replace(/\D/g, '');
        lista.innerHTML = '';
        const cls = DB.all('clientes').filter(c => c.status !== 'inativo').filter(c => {
          if (!q) return true;
          return (c.nome || '').toLowerCase().includes(q) ||
            (c.cidade || '').toLowerCase().includes(q) ||
            (qNum && (c.cnpj_cpf || '').replace(/\D/g, '').includes(qNum));
        }).slice(0, 40);
        for (const c of cls) {
          lista.appendChild(el('button', {
            class: 'item-lista', onclick: () => { ped.cliente_id = c.id; passoTabela(); }
          },
            el('strong', null, temAlertaCliente(c.id) ? ico('alerta', 'ic-aviso') : null, c.nome),
            el('span', { class: 'sub' }, [c.cidade, c.uf].filter(Boolean).join(' - ') +
              (c.cnpj_cpf ? ' · ' + C.fmtCNPJ(c.cnpj_cpf) : '') + (c.rede ? ' · ' + c.rede : ''))));
        }
        if (!cls.length) lista.appendChild(el('p', { class: 'vazio' }, 'Nenhum cliente encontrado.'));
      }
      render();
      corpo(el('div', null, el('div', { class: 'busca-produto' }, busca), lista));
      // no celular o teclado não sobe sozinho — a lista de clientes aparece
      // inteira e o vendedor toca no campo quando quiser procurar
      window.NSUI.focoSuave(busca, 50);
    }

    // ---- Passo 2: tabela de preço (o prazo fica para a conferência) ----
    function passoTabela() {
      const cli = DB.byId('clientes', ped.cliente_id);
      // o cadastro do cliente manda: se ele é só Simples ou só Lucro, só essa aparece
      const permitidas = C.tabelasDoCliente(cli);
      const so1 = permitidas.length === 1;
      if (so1) ped.tabela = permitidas[0];
      const btn = (tab, rot, desc) => el('button', {
        class: 'card-escolha' + (ped.tabela === tab ? ' ativo' : ''),
        onclick: () => { ped.tabela = tab; passoItens(); }
      }, el('strong', null, rot), el('span', { class: 'sub' }, desc));
      corpo(el('div', null,
        cabecalhoCliente(cli),
        el('h3', { class: 'mt12' }, 'Tabela de preço do pedido'),
        so1 ? el('p', { class: 'sub mt4' },
          `Este cliente é ${C.NOME_TABELA[permitidas[0]]} — definido no cadastro.`) : null,
        el('div', { class: 'col gap8 mt8' },
          permitidas.includes('simples')
            ? btn('simples', 'Tabela Simples', 'Preços da tabela Simples · comissão 10%') : null,
          permitidas.includes('lucro')
            ? btn('lucro', 'Tabela Lucro Presumido', 'Preços Lucro Presumido · comissão 8,5%') : null,
          // Tabela São João: especial, com preço próprio e só dois produtos
          permitidas.includes('saojoao')
            ? btn('saojoao', 'Tabela São João',
              'Só Brag e BRP, com preço especial · comissão 8,5%') : null),
        el('button', { class: 'btn-link mt8', onclick: () => { ped.cliente_id = null; passoCliente(); } }, rot('setaEsq', 'trocar cliente'))));
    }

    // ---- Passo 3: itens ----
    function passoItens() {
      const cli = DB.byId('clientes', ped.cliente_id);
      const wrap = el('div');
      // id do produto que acabou de entrar/ser editado: só ele ganha a animação
      let destaqueItem = null;
      let totalAnterior = null;
      const render = () => {
        wrap.innerHTML = '';
        wrap.appendChild(cabecalhoCliente(cli, ped));
        const listEl = el('div', { class: 'col gap8 mt8' });
        ped.itens.forEach((it, idx) => {
          const p = DB.byId('produtos', it.produto_id);
          listEl.appendChild(el('div', { class: 'card-item' + (it.id && it.id === destaqueItem ? ' entrando' : '') },
            el('div', { class: 'row space' },
              el('strong', null, (p.codigo ? p.codigo + ' · ' : '') + nomeProd(p)),
              el('button', { class: 'btn-icon', onclick: () => { ped.itens.splice(idx, 1); render(); }, 'aria-label': 'Remover produto' }, ico('lixeira'))),
            el('div', { class: 'sub' },
              (it.tamanho === 'AV'
                ? `Avulso · ${it.unid_colocadas} un`
                : `${C.rotuloSuporte(p)} ${it.tamanho} ×${it.placas} = ${it.unid_colocadas} un`) +
              ` · dev.display ${it.dev_display} · quebrada ${it.dev_quebrada}`),
            el('div', { class: 'row space mt4' },
              el('span', null, it.unid_vendidas < 0
                ? `${-it.unid_vendidas} recolhidas × ${C.fmtMoney(it.preco_unit)}`
                : `${it.unid_vendidas} vendidas × ${C.fmtMoney(it.preco_unit)}`),
              el('strong', null, C.fmtMoney(it.valor_total))),
            el('button', { class: 'btn-link', onclick: () => formItem(it, idx) }, 'editar')));
        });
        const tot = C.calcTotais(ped.itens);
        wrap.appendChild(listEl);
        wrap.appendChild(el('button', { class: 'btn btn-sec big mt12 w100', onclick: () => formItem(null) }, '+ Adicionar produto'));
        const totVal = el('strong', null, C.fmtMoney(tot.valor));
        wrap.appendChild(el('div', { class: 'total-bar mt12' },
          el('span', null, `${tot.vendidas} un vendidas · ` +
            C.rotuloTotalPlacas(placasDoPedido(ped.itens)).toLowerCase()), totVal));
        // transição discreta no total só quando ele realmente mudou
        if (totalAnterior != null && totalAnterior !== tot.valor) piscar(totVal);
        totalAnterior = tot.valor;
        destaqueItem = null;
        wrap.appendChild(el('div', { class: 'row gap8 mt12' },
          el('button', { class: 'btn btn-sec grow', onclick: passoTabela }, rot('setaEsq', 'Voltar')),
          el('button', {
            class: 'btn grow', disabled: ped.itens.length ? null : '',
            onclick: passoConferencia
          }, 'Conferir', ico('setaDir'))));
      };
      render();
      corpo(wrap);

      // ---- formulário de um item ----
      function formItem(item, idx) {
        const isNovo = !item;
        item = item || { produto_id: null, tamanho: 'P', placas: 1, dev_display: 0, dev_quebrada: 0 };
        const box = el('div');
        const mi = modal(box, { titulo: isNovo ? 'Adicionar produto' : 'Editar produto' });

        function selecionarProduto() {
          box.innerHTML = '';
          const busca = el('input', { class: 'input big', placeholder: 'Buscar produto ou código…', oninput: rend });
          // campo grudado no topo + lista logo abaixo: no Android o resultado
          // cai dentro do campo de visão, acima do teclado
          const caixaBusca = el('div', { class: 'busca-produto' }, busca);
          const lista = el('div', { class: 'lista lista-busca' });
          function rend() {
            const q = busca.value.trim().toLowerCase();
            lista.innerHTML = '';
            let achou = 0;
            // só produtos ATIVOS e com preço na tabela escolhida (inativos não aparecem)
            const ativos = DB.all('produtos').filter(p =>
              p.ativo !== false && String(p.ativo) !== 'false' && p.status !== 'inativo' &&
              precoDe(p, ped.tabela) != null);
            // quem casa com a busca vem primeiro (código/começo do nome antes do meio)
            const rank = (p) => {
              if (!q) return 3;
              const cod = String(p.codigo || '').toLowerCase(), nome = nomeProd(p).toLowerCase();
              if (cod === q) return 0;
              if (cod.startsWith(q) || nome.startsWith(q)) return 1;
              return 2;
            };
            ativos
              .filter(p => !q || nomeProd(p).toLowerCase().includes(q) || String(p.codigo || '').toLowerCase().includes(q))
              .sort((a, b) => rank(a) - rank(b) ||
                C.ordemProduto(a) - C.ordemProduto(b) ||
                String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'))
              .forEach(p => {
                achou++;
                const preco = precoDe(p, ped.tabela);
                const semPreco = preco == null;
                const semUnid = p.unid_placa_p == null || p.unid_placa_g == null;
                lista.appendChild(el('button', {
                  class: 'item-lista' + (semPreco ? ' desabilitado' : ''),
                  onclick: () => {
                    if (semPreco) return toast('Produto sem preço na tabela escolhida — cadastre no Admin → Produtos.', 'erro');
                    if (semUnid) { item.tamanho = 'AV'; }
                    // trocou de produto: as devoluções contadas eram do produto
                    // ANTERIOR e não valem mais aqui — voltam a zero.
                    if (item.produto_id && item.produto_id !== p.id) {
                      item.dev_display = 0; item.dev_quebrada = 0;
                    }
                    item.produto_id = p.id; formQtde();
                  }
                },
                  el('strong', null, (p.codigo ? p.codigo + ' · ' : '') + nomeProd(p)),
                  el('span', { class: 'sub' }, (semUnid ? 'unidades por placa a cadastrar · '
                    : `${C.rotuloSuporte(p)} P=${p.unid_placa_p}un · G=${p.unid_placa_g}un · `) +
                    (semPreco ? 'preço a cadastrar' : C.fmtMoney(preco)))));
              });
            // a Tabela São João tem só Brag e BRP: avisa em vez de deixar vazio
            if (!achou) lista.appendChild(el('p', { class: 'vazio' },
              ped.tabela === 'saojoao'
                ? 'A Tabela São João tem só Brag e BRP. Para vender outro produto, ' +
                  'volte e escolha a Tabela Simples ou o Lucro Presumido.'
                : 'Nenhum produto com esse nome ou código.'));
          }
          rend();
          box.appendChild(caixaBusca); box.appendChild(lista);
          // resultado sempre visível: rola a lista e o modal para o topo a cada
          // busca e remede a tela, porque o teclado pode ter acabado de abrir
          busca.addEventListener('input', () => {
            lista.scrollTop = 0;
            if (box.parentElement) box.parentElement.scrollTop = 0;
            window.NSUI.medirTela();
          });
          // ao tocar no campo o teclado sobe: remede e leva o campo para o topo
          busca.addEventListener('focus', () => {
            setTimeout(() => {
              window.NSUI.medirTela();
              if (box.parentElement) box.parentElement.scrollTop = 0;
            }, 320);
          });
          // no celular NÃO abre o teclado sozinho: a lista de produtos aparece
          // inteira primeiro e o vendedor toca no campo só se quiser procurar
          window.NSUI.focoSuave(busca, 60);
        }

        function formQtde() {
          const p = DB.byId('produtos', item.produto_id);
          const preco = precoDe(p, ped.tabela);
          // AV = venda avulsa (por unidade, sem placa inteira)
          const avulso = item.tamanho === 'AV';
          const uppDe = () => avulso ? 1 : (item.tamanho === 'P' ? p.unid_placa_p : p.unid_placa_g);
          box.innerHTML = '';
          const resumo = el('div', { class: 'calc-live mt8' });
          const stepper = (label, key, min) => {
            const val = el('input', {
              class: 'input num', type: 'number', inputmode: 'numeric',
              min: String(min), value: String(item[key]),
              'aria-label': label,
              // digitação: grava e recalcula na hora, sem reescrever o campo
              // (reescrever tiraria o cursor do vendedor no meio do número)
              oninput: () => { item[key] = Math.max(min, parseInt(val.value, 10) || min); atualiza(); }
            });
            // + e − mexem só no número e no cálculo — o resto da tela fica parado
            const passo = (delta) => {
              item[key] = Math.max(min, (item[key] || 0) + delta);
              val.value = item[key];
              piscar(val, 'qtde-muda');
              atualiza();
            };
            return el('div', { class: 'stepper' },
              el('span', { class: 'stepper-label' }, label),
              el('div', { class: 'row gap4' },
                el('button', { class: 'btn-step', 'aria-label': 'Diminuir ' + label, onclick: () => passo(-1) }, '−'),
                val,
                el('button', { class: 'btn-step', 'aria-label': 'Aumentar ' + label, onclick: () => passo(1) }, '+')));
          };
          // Cada tipo tem a SUA cor, e ela pinta a área inteira do item — não só
          // o botãozinho. Trocar o tipo muda tudo na hora: é assim que o vendedor
          // vê, de longe, que está lançando a placa G e não a P.
          const tamBtn = (t, rot2, indisponivel) => el('button', {
            class: 'btn-tam tipo-' + TIPO_CLASSE[t] + (item.tamanho === t ? ' ativo' : ''),
            disabled: indisponivel ? '' : null,
            onclick: () => { item.tamanho = t; formQtde(); }
          }, el('span', { class: 'btn-tam-sigla' }, TIPO_INFO[t].sigla),
            el('span', { class: 'btn-tam-rot' }, rot2));
          const tamBtns = [
            tamBtn('P', (p.unid_placa_p ?? '—') + ' un', p.unid_placa_p == null),
            tamBtn('G', (p.unid_placa_g ?? '—') + ' un', p.unid_placa_g == null),
            tamBtn('AV', 'por unidade', false)
          ];

          // o resumo é montado UMA vez; cada toque no + / − troca só os números.
          // Antes a caixa inteira era reescrita a cada clique e piscava na tela.
          const vColocadas = el('strong', null, ''), vDisplay = el('strong', null, ''),
            vQuebrada = el('strong', null, ''), vVendidas = el('strong', null, ''),
            vConta = el('span', null, ''), vValor = el('strong', null, '');
          const avisoBox = el('div');
          resumo.append(
            el('div', { class: 'row space' }, el('span', null, 'Unidades colocadas'), vColocadas),
            el('div', { class: 'row space' }, el('span', null, '− Devolvidas (display)'), vDisplay),
            el('div', { class: 'row space' }, el('span', null, '− Quebradas'), vQuebrada),
            el('div', { class: 'row space destaque' }, el('span', null, '= Vendidas'), vVendidas),
            el('div', { class: 'row space destaque' }, vConta, vValor),
            avisoBox);

          function atualiza() {
            const upp = uppDe();
            const r = C.calcItem({
              placas: item.placas, unidPorPlaca: upp,
              devDisplay: item.dev_display, devQuebrada: item.dev_quebrada, precoUnit: preco
            });
            texto(vColocadas, r.colocadas);
            texto(vDisplay, item.dev_display);
            texto(vQuebrada, item.dev_quebrada);
            texto(vVendidas, r.vendidas);
            texto(vConta, `${r.vendidas} × ${C.fmtMoney(preco)}`, false);
            texto(vValor, C.fmtMoney(r.valor));
            const aviso = r.vendidas < 0
              ? '<div class="aviso">' + icoHTML('retorno', 'ic-sm') + ' Recolhendo ' + (-r.vendidas) +
                ' un — crédito de ' + C.fmtMoney(-r.valor) + ' descontado do total do pedido.</div>'
              : '';
            if (avisoBox.innerHTML !== aviso) avisoBox.innerHTML = aviso;
          }
          atualiza();

          // ── as duas ferramentas de conferência, ao lado do nome do produto ──
          // Calculadora: a conta do balcão ("4 fileiras × 8") sem sair do pedido.
          // Placa: a conferência visual, que faz a conta sozinha.
          const refazStepper = () => formQtde();
          const btnCalc = el('button', {
            class: 'btn-ferramenta', 'aria-label': 'Calculadora',
            title: 'Calculadora — lança o resultado no devolvido',
            onclick: () => window.NSPlaca.calculadora({
              rotuloLancar: 'Lançar no devolvido',
              aoLancar: (n) => {
                item.dev_display = n;
                refazStepper();
                toast(n + ' un lançadas em Devolvida — Display.');
              }
            })
          }, ico('calculadora'));
          const supNome = C.rotuloSuporte(p).toLowerCase();      // placa ou display
          const btnPlaca = el('button', {
            class: 'btn-ferramenta placa', 'aria-label': 'Conferir ' + (C.ehDisplay(p) ? 'o ' : 'a ') + supNome,
            title: 'Conferir ' + (C.ehDisplay(p) ? 'o ' : 'a ') + supNome + ' — marque o que foi vendido',
            disabled: avulso ? '' : null,
            onclick: () => window.NSPlaca.conferir({
              produto: p, tamanho: item.tamanho, unidPorPlaca: uppDe(),
              placas: Math.max(1, item.placas || 1),
              // já conferido antes = o que estava como vendido neste item
              vendidasIniciais: Math.max(0,
                (Math.max(1, item.placas || 1) * uppDe()) - (item.dev_display || 0) - (item.dev_quebrada || 0)),
              aoConcluir: ({ placas, vendidas, unidPorPlaca }) => {
                // o que sobra na placa é o que volta: devolvida/trocada.
                // as quebradas ficam por conta do vendedor, no campo próprio.
                item.placas = placas;
                item.dev_display = Math.max(0, placas * unidPorPlaca - vendidas - (item.dev_quebrada || 0));
                refazStepper();
                toast(vendidas + ' un vendidas em ' + placas + ' ' +
                  (placas > 1 ? C.rotuloSuporte(p, true) : C.rotuloSuporte(p)).toLowerCase() + '.');
              }
            })
          }, ico('placa'));

          box.appendChild(el('div', { class: 'area-tipo tipo-' + TIPO_CLASSE[item.tamanho] },
            el('div', { class: 'faixa-tipo' },
              el('span', { class: 'faixa-tipo-sigla' }, TIPO_INFO[item.tamanho].sigla),
              el('span', null, TIPO_INFO[item.tamanho].nome(p)),
              el('span', { class: 'faixa-tipo-un' }, item.tamanho === 'AV'
                ? 'unidades soltas' : uppDe() + ' un por ' + C.rotuloSuporte(p).toLowerCase())),
            el('div', { class: 'row space gap8' },
              el('strong', { class: 'grow' }, (p.codigo ? p.codigo + ' · ' : '') + nomeProd(p)),
              el('div', { class: 'row gap4' }, btnCalc, btnPlaca)),
            el('div', { class: 'sub' }, `Preço (${C.nomeTabela(ped.tabela)}): ${C.fmtMoney(preco)}`),
            el('div', { class: 'row gap8 mt12' }, tamBtns),
            el('div', { class: 'col gap8 mt12' },
              stepper(avulso ? 'Unidades avulsas' : C.rotuloDeixadas(p) + ' (0 = só recolher)', 'placas', 0),
              stepper('Devolvida — Display', 'dev_display', 0),
              stepper('Devolvida — Quebrada', 'dev_quebrada', 0)),
            resumo,
            el('div', { class: 'row gap8 mt12' },
              el('button', { class: 'btn btn-sec grow', onclick: selecionarProduto }, rot('setaEsq', 'Produto')),
              el('button', {
                class: 'btn grow btn-incluir tipo-' + TIPO_CLASSE[item.tamanho], onclick: async () => {
                  const upp = uppDe();
                  const r = C.calcItem({
                    placas: item.placas, unidPorPlaca: upp,
                    devDisplay: item.dev_display, devQuebrada: item.dev_quebrada, precoUnit: preco
                  });
                  const feito = {
                    id: item.id || DB.uuid(), produto_id: p.id, tamanho: item.tamanho,
                    placas: item.placas, unid_por_placa: upp, unid_colocadas: r.colocadas,
                    dev_display: item.dev_display, dev_quebrada: item.dev_quebrada,
                    unid_vendidas: r.vendidas, preco_unit: preco, valor_total: r.valor
                  };
                  // Confirmação com a COR do tipo: antes de entrar no pedido, o
                  // vendedor confere na própria janela se é P, G ou avulso.
                  const inf = TIPO_INFO[item.tamanho];
                  const resumoItem = el('div', { class: 'conf-item tipo-' + TIPO_CLASSE[item.tamanho] },
                    el('div', { class: 'row space' },
                      el('span', null, 'Colocadas'), el('strong', null, r.colocadas + ' un')),
                    el('div', { class: 'row space' },
                      el('span', null, 'Devolvida / quebrada'),
                      el('strong', null, item.dev_display + ' / ' + item.dev_quebrada)),
                    el('div', { class: 'row space' },
                      el('span', null, 'Vendidas'), el('strong', null, r.vendidas + ' un')),
                    el('div', { class: 'row space destaque' },
                      el('span', null, 'Total'), el('strong', null, C.fmtMoney(r.valor))));
                  const ok = await confirmar(
                    'Confirmar inclusão ' + inf.doArtigo + ' ' + inf.nomeCurto + '?\n' + nomeProd(p),
                    {
                      titulo: isNovo ? 'Adicionar ao pedido' : 'Salvar alteração',
                      ok: isNovo ? 'Confirmar inclusão' : 'Confirmar alteração',
                      cancelar: 'Cancelar', centro: true,
                      classe: 'modal-tipo tipo-' + TIPO_CLASSE[item.tamanho],
                      okClasse: 'btn-incluir tipo-' + TIPO_CLASSE[item.tamanho],
                      detalhe: resumoItem
                    });
                  if (!ok) return;
                  if (isNovo) ped.itens.push(feito); else ped.itens[idx] = feito;
                  // ordem oficial do catálogo, com a placa P antes da G: o que
                  // o vendedor vê aqui é o que sai no talão e no cupom
                  ped.itens = ordenarItensPed(ped.itens);
                  destaqueItem = feito.id; // só este card entra animado
                  mi.fechar(); render();
                  // aviso curto, na cor do tipo, sem travar o trabalho
                  toast(TIPO_INFO[item.tamanho].nomeCurto + ' ' +
                    (isNovo ? TIPO_INFO[item.tamanho].adicionado : 'atualizad' + TIPO_INFO[item.tamanho].o) +
                    ' com sucesso!', 'tipo-' + TIPO_CLASSE[item.tamanho]);
                }
              }, isNovo ? 'Adicionar' : 'Salvar'))));
        }

        if (item.produto_id) formQtde(); else selecionarProduto();
      }
    }

    // ---- Passo 4: conferência (prazo obrigatório entra AQUI, no final) ----
    function passoConferencia() {
      const cli = DB.byId('clientes', ped.cliente_id);
      const rep = sessao().rep;
      const tot = C.calcTotais(ped.itens);
      const obsIn = el('textarea', { class: 'input', rows: '2', placeholder: 'Observações do pedido (opcional)' }, ped.obs || '');
      const prazoIn = el('input', {
        class: 'input big', placeholder: 'Prazo… ex.: 7 dias, 30 dias, 30/60',
        value: ped.condicao_pagamento || cli.condicao_pagamento_padrao || ''
      });
      // data do pedido editável: pedido esquecido de ontem entra na data certa
      const dataIn = el('input', { class: 'input big', type: 'date', value: ped.data || hojeISO() });
      const descIn = el('input', {
        class: 'input big', type: 'number', inputmode: 'decimal', step: '0.01', min: '0', max: '100',
        placeholder: '0', value: ped.desconto_pct || ''
      });
      const descResumo = el('div', { class: 'desc-resumo' });
      const atualizaDesc = () => {
        const d = C.aplicarDesconto(tot.valor, descIn.value);
        descResumo.innerHTML = '';
        if (!d.pct) { descResumo.appendChild(el('span', { class: 'sub' }, 'Sem desconto — vale o valor cheio.')); return; }
        descResumo.appendChild(el('div', { class: 'row space' },
          el('span', null, 'Valor do pedido'), el('strong', null, C.fmtMoney(d.bruto))));
        descResumo.appendChild(el('div', { class: 'row space' },
          el('span', null, 'Desconto de ' + C.fmtPct(d.pct)), el('strong', { class: 'menos' }, '− ' + C.fmtMoney(d.desconto))));
        descResumo.appendChild(el('div', { class: 'row space total' },
          el('span', null, 'Valor final'), el('strong', null, C.fmtMoney(d.liquido))));
      };
      descIn.addEventListener('input', atualizaDesc);
      const chkDisplay = el('input', { type: 'checkbox' });
      if (ped.deixou_display) chkDisplay.checked = true;
      const materialIn = el('input', {
        class: 'input', placeholder: 'Material deixado (ex.: 1 display de balcão, 2 placas mostruário)',
        value: ped.material_deixado || ''
      });
      const linhas = ped.itens.map(it => {
        const p = DB.byId('produtos', it.produto_id);
        return `<tr><td>${escH(p.codigo || '')}</td><td>${escH(nomeProd(p))}</td><td class="c">${it.tamanho}</td>` +
          `<td class="c">${it.placas}</td><td class="c">${it.unid_colocadas}</td><td class="c">${it.dev_display}</td>` +
          `<td class="c">${it.dev_quebrada}</td><td class="c">${it.unid_vendidas}</td>` +
          `<td class="r">${C.fmtMoney(it.preco_unit)}</td><td class="r"><strong>${C.fmtMoney(it.valor_total)}</strong></td></tr>`;
      }).join('');
      corpo(el('div', null,
        el('h3', null, 'Conferência'),
        tot.valor < 0 ? el('div', { class: 'aviso mt4' }, ico('retorno', 'ic-sm'),
          ' Pedido NEGATIVO — o valor vira CRÉDITO do cliente.') : null,
        el('div', { class: 'sub mt4' },
          `${cli.nome} · ${dataBR(ped.data)} · Vendedor: ${rep.nome}` +
          (C.foneDoRep(rep) ? ' (' + C.foneDoRep(rep) + ')' : '') + ' · ' +
          C.nomeTabela(ped.tabela) +
          (ped.condicao_pagamento ? ' · ' + ped.condicao_pagamento : '')),
        el('div', { class: 'tabela-scroll mt8' , html:
          `<table class="tabela"><thead><tr><th>Cód</th><th>Produto</th><th>Tam</th><th>Placas</th>` +
          `<th>Coloc.</th><th>Dev.Disp</th><th>Dev.Queb</th><th>Vend.</th><th>Preço</th><th>Total</th></tr></thead>` +
          `<tbody>${linhas}</tbody></table>` }),
        // TOTAL DE PLACAS: soma de todas as placas deixadas, P e G juntas,
        // coleções diferentes e repetidas somando na mesma conta
        (() => {
          const tp = placasDoPedido(ped.itens);
          return el('div', { class: 'placas-total mt8' },
            el('div', { class: 'placas-total-num' }, 'TOTAL: ' + C.rotuloTotalPlacas(tp)),
            el('div', { class: 'placas-total-det' },
              tp.p + ' pequena(s) · ' + tp.g + ' grande(s)' +
              (tp.temDisplay ? ' · ' + tp.displays + ' em display' : '') +
              (tp.avulsas ? ' · ' + tp.avulsas + ' un avulsa(s), fora da conta de placas' : '')));
        })(),
        (() => {
          const d = C.aplicarDesconto(tot.valor, ped.desconto_pct);
          return el('div', { class: 'total-bar mt8' },
            el('span', null, `${tot.colocadas} colocadas · ${tot.devDisplay} display · ` +
              `${tot.devQuebrada} quebradas · ${tot.vendidas} vendidas` +
              (d.pct ? ' · desconto ' + C.fmtPct(d.pct) : '')),
            el('strong', null, C.fmtMoney(d.liquido)));
        })(),
        // cada informação do fechamento numa caixa própria, com cor e rótulo
        // grandes — antes era campo branco em cima de campo branco
        el('div', { class: 'campo-box azul mt12' },
          el('div', { class: 'campo-box-tit' }, 'Data do pedido'),
          dataIn,
          el('p', { class: 'campo-box-ajuda' },
            'Esqueceu de lançar ontem? Troque a data — o pedido entra na meta e na comissão do dia certo.')),
        el('div', { class: 'campo-box ouro mt12' },
          el('div', { class: 'campo-box-tit' }, 'Condição de pagamento (prazo)',
            el('span', { class: 'obrig' }, 'obrigatório')),
          prazoIn,
          cli.condicao_pagamento_padrao ? el('p', { class: 'campo-box-ajuda' },
            'Último prazo deste cliente: ' + cli.condicao_pagamento_padrao) : null),
        el('div', { class: 'campo-box verde mt12' },
          el('div', { class: 'campo-box-tit' }, 'Desconto no pedido (%)',
            el('span', { class: 'so-interno' }, 'entra na nota')),
          descIn,
          descResumo,
          el('p', { class: 'campo-box-ajuda' },
            'Ex.: 3 para 3% de desconto à vista. O valor final (já com o abatimento) ' +
            'é o que conta no faturamento, na meta e na comissão.')),
        el('div', { class: 'campo-box roxo mt12' },
          el('div', { class: 'campo-box-tit' }, 'Material deixado no cliente'),
          el('label', { class: 'row gap8 chk-grande' }, chkDisplay,
            el('span', null, 'Deixei display/mostruário neste cliente')),
          el('div', { class: 'mt8' }, materialIn)),
        el('div', { class: 'campo-box cinza mt12' },
          el('div', { class: 'campo-box-tit' }, 'Observações internas',
            el('span', { class: 'so-interno' }, 'só no sistema')),
          obsIn,
          el('p', { class: 'campo-box-ajuda' },
            'Isto NÃO sai no talão, no PDF nem no cupom — é só para você e o gestor.')),
        editando ? el('p', { class: 'sub mt8' },
          'A assinatura já colhida será mantida — as alterações só recalculam valores e comissão.') : null,
        el('div', { class: 'row gap8 mt12' },
          el('button', { class: 'btn btn-sec grow', onclick: () => { guardar(); passoItens(); } }, rot('setaEsq', 'Itens')),
          el('button', { class: 'btn grow', onclick: () => {
            guardar();
            if (!ped.condicao_pagamento) {
              prazoIn.focus();
              return toast('Escreva a CONDIÇÃO DE PAGAMENTO (prazo) antes de ' + (editando ? 'salvar' : 'assinar') + '.', 'erro');
            }
            salvarConcluido();
          } }, editando ? rot('salvar', 'Salvar alterações')
            : rot('check', 'Concluir pedido')))));

      atualizaDesc();
      function guardar() {
        ped.obs = obsIn.value;
        ped.desconto_pct = Math.min(100, Math.max(0, Number(descIn.value) || 0));
        ped.condicao_pagamento = prazoIn.value.trim();
        ped.deixou_display = chkDisplay.checked;
        ped.material_deixado = materialIn.value.trim();
        if (dataIn.value && /^\d{4}-\d{2}-\d{2}$/.test(dataIn.value)) ped.data = dataIn.value;
      }
    }

    // ---- Passo 5: assinatura ----
    // ---- Persistência + integração com o Módulo A ----
    function salvarConcluido() {
      const tot = C.calcTotais(ped.itens);
      const rep = sessao().rep;
      const cli = DB.byId('clientes', ped.cliente_id);
      const agora = new Date().toISOString();
      // desconto do pedido: daqui para a frente vale o LÍQUIDO — é ele que entra
      // no faturamento, na meta e na comissão
      const desc = C.aplicarDesconto(tot.valor, ped.desconto_pct);

      // 1) pedido rascunho → 2) itens → 3) visita → 4) concluir (ordem respeitada pela fila offline;
      // no servidor o trigger de conclusão recalcula tudo e reaproveita a visita do dia)
      if (editando) {
        // edição: mantém número, assinatura e a % de comissão original —
        // só os itens/valores/prazo são regravados e recalculados
        DB.removeWhere('pedido_itens', i => i.pedido_id === ped.id);
      } else {
        const numero = DB.all('pedidos').reduce((m, p) => Math.max(m, Number(p.numero) || 0), 0) + 1;
        DB.insert('pedidos', {
          id: ped.id, numero, cliente_id: ped.cliente_id, representante_id: rep.id,
          data_pedido: ped.data, tabela: ped.tabela, condicao_pagamento: ped.condicao_pagamento,
          deixou_display: !!ped.deixou_display, material_deixado: ped.material_deixado || null,
          status: 'rascunho', observacoes: ped.obs || null
        });
      }
      for (const it of ped.itens) DB.insert('pedido_itens', Object.assign({}, it, { pedido_id: ped.id }));

      // % de cliente novo: na edição preserva a % original da visita;
      // pedido negativo (recolhimento) nunca usa % de cliente novo
      const visOriginal = editando ? DB.all('visitas').find(v => v.pedido_id === ped.id) : null;
      const pctNovoRep = (rep.comissao_pct_novo != null) ? Number(rep.comissao_pct_novo) : 15;
      let clienteNovo;
      if (desc.liquido < 0) clienteNovo = false;
      else if (visOriginal && visOriginal.comissao_pct != null)
        clienteNovo = Number(visOriginal.comissao_pct) === pctNovoRep;
      else clienteNovo = !C.clienteJaComprou(cli,
        DB.all('visitas').filter(v => v.cliente_id === ped.cliente_id));
      // a % depende da tabela do pedido: Simples 10% · Lucro Presumido 8,75%
      // (cliente novo continua 15% em qualquer tabela)
      const com = C.calcComissao({
        valor: desc.liquido, clienteNovo, tabela: ped.tabela,
        pctNovo: rep.comissao_pct_novo, pctSimples: rep.comissao_pct,
        pctLucro: rep.comissao_pct_lucro, pctSaoJoao: rep.comissao_pct_saojoao,
        dataPedido: ped.data, recebimentoDias: cli.recebimento_dias || 0
      });
      // reaproveita a visita do dia só se ela ainda não carrega OUTRO pedido:
      // 2ª venda ao mesmo cliente no mesmo dia ganha visita própria, com
      // comissão independente (excluir uma não apaga a comissão da outra)
      const visitaHoje = DB.all('visitas').find(v => v.cliente_id === ped.cliente_id &&
        v.data_visita === ped.data && (!v.pedido_id || v.pedido_id === ped.id));
      const visitaBody = {
        realizada: true, fez_pedido: true, pedido_id: ped.id, valor_pedido: desc.liquido,
        data_visita: ped.data,
        comissao_pct: com.pct, comissao_valor: com.valor, comissao_recebimento_em: com.recebimentoEm
      };
      visitaBody.produtos = Array.from(new Set(ped.itens.map(i => i.produto_id)));
      let visitaId;
      if (visitaHoje) { DB.update('visitas', visitaHoje.id, visitaBody); visitaId = visitaHoje.id; }
      else visitaId = DB.insert('visitas', Object.assign({
        cliente_id: ped.cliente_id, representante_id: rep.id, data_visita: ped.data
      }, visitaBody)).id;

      DB.update('pedidos', ped.id, {
        status: 'concluido',
        data_pedido: ped.data,
        tabela: ped.tabela, condicao_pagamento: ped.condicao_pagamento,
        deixou_display: !!ped.deixou_display, material_deixado: ped.material_deixado || null,
        total_unid_colocadas: tot.colocadas, total_unid_dev_display: tot.devDisplay,
        total_unid_dev_quebrada: tot.devQuebrada, total_unid_vendidas: tot.vendidas,
        total_bruto: desc.bruto, desconto_pct: desc.pct, desconto_valor: desc.desconto,
        total_valor: desc.liquido, assinatura: ped.assinatura,
        assinado_em: editando ? (pedidoExistente.assinado_em || agora) : agora,
        assinante_nome: ped.assinante_nome || null,
        visita_id: visitaId, observacoes: ped.obs || null
      });

      // espelho local do que os triggers fazem no servidor
      // (o prazo usado vira o prazo padrão deste cliente; pedido só de
      //  recolhimento — total ≤ 0 — não conta como compra)
      const proxima = (() => { const d = new Date(ped.data + 'T12:00:00'); d.setDate(d.getDate() + (cli.frequencia_dias || 60)); return d.toISOString().slice(0, 10); })();
      const patchCli = {
        condicao_pagamento_padrao: ped.condicao_pagamento || cli.condicao_pagamento_padrao || null,
        ultima_visita_em: ped.data, proxima_visita_prevista: proxima
      };
      if (desc.liquido > 0) patchCli.ultimo_pedido_em = ped.data;
      // material deixado fica marcado na ficha (para relatórios e recolha futura)
      if (ped.deixou_display) patchCli.display_no_cliente = true;
      if (ped.material_deixado) patchCli.material_no_cliente = ped.material_deixado;
      // atendeu, o selo de prioridade sai: ele marca quem ainda PRECISA de visita
      if (cli.prioridade) { patchCli.prioridade = false; patchCli.prioridade_atendida_em = ped.data; }
      DB.update('clientes', cli.id, patchCli);
      DB.all('pendencias').filter(p => p.cliente_id === cli.id && !p.resolvida_em)
        .forEach(p => DB.update('pendencias', p.id, { resolvida_em: agora }));
      // só itens vendidos (valor positivo) marcam a linha como "trabalhada"
      const linhas = new Set(ped.itens.filter(i => Number(i.valor_total) > 0).map(i => i.produto_id));
      const jaTem = new Set(DB.all('cliente_produtos').filter(cp => cp.cliente_id === cli.id).map(cp => cp.produto_id));
      for (const pid of linhas) if (!jaTem.has(pid))
        DB.insert('cliente_produtos', { id: cli.id + '_' + pid, cliente_id: cli.id, produto_id: pid, representante_id: rep.id });

      m.fechar();
      const txtDesc = desc.pct ? ' (desconto de ' + C.fmtPct(desc.pct) + ' já abatido)' : '';
      toast(editando
        ? 'Pedido atualizado! Novo total ' + C.fmtMoney(desc.liquido) + txtDesc + ' · comissão recalculada (' + com.pct + '% = ' + C.fmtMoney(com.valor) + ').'
        : com.valor < 0
          ? 'Pedido concluído com CRÉDITO de ' + C.fmtMoney(Math.abs(desc.liquido)) + ' ao cliente (comissão abatida em ' + C.fmtMoney(Math.abs(com.valor)) + ').'
          : 'Pedido concluído! Comissão de ' + com.pct + '% (' + C.fmtMoney(com.valor) + ') registrada' + txtDesc + '.');
      const salvo = DB.byId('pedidos', ped.id);
      abrir(salvo.id, true);
      if (window.NSApp.aoConcluirPedido) window.NSApp.aoConcluirPedido(salvo);
    }

    // O cabeçalho mostra CNPJ e deixa CORRIGIR O CADASTRO sem sair do pedido:
    // dá para perceber o CNPJ errado só no fim e arrumar ali mesmo.
    function cabecalhoCliente(cli, p) {
      const box = el('div', { class: 'chip-cliente' });
      const pintar = () => {
        const c = DB.byId('clientes', cli.id) || cli;
        repor(box,
          el('div', { class: 'row space w100' },
            el('strong', null, temAlertaCliente(c.id) ? ico('alerta', 'ic-aviso') : null,
              c.nome_fantasia || c.nome),
            el('button', {
              class: 'btn-mini', onclick: () => window.NSApp.editarCliente(c.id, () => pintar())
            }, rot('lapis', 'Editar cadastro'))),
          c.cnpj_cpf ? el('div', { class: 'cnpj-chip mt4' },
            el('span', { class: 'cnpj-rot' },
              String(c.cnpj_cpf).replace(/\D/g, '').length === 11 ? 'CPF' : 'CNPJ'),
            C.fmtCNPJ(c.cnpj_cpf))
            : el('div', { class: 'sub-aviso mt4' }, ico('alerta', 'ic-sm'), 'Sem CNPJ no cadastro'),
          el('span', { class: 'sub mt4' }, [c.cidade, c.uf].filter(Boolean).join(' - ') +
            (p && p.tabela ? ' · ' + C.nomeTabela(p.tabela) : '')));
      };
      pintar();
      return box;
    }
    function corpo(conteudo) {
      m.body.innerHTML = '';
      m.body.appendChild(conteudo);
      m.body.appendChild(el('button', {
        class: 'btn-link mt16', onclick: async () => {
          if (await confirmar(editando ? 'Descartar as alterações? O pedido continua como estava.' : 'Descartar este pedido?')) m.fechar();
        }
      }, editando ? 'Descartar alterações' : 'Cancelar pedido'));
    }
  }

  // A assinatura é gravada no pedido, viaja para o servidor e fica no aparelho.
  // Em PNG, na resolução da tela do celular, passava de 100 KB e enchia o
  // armazenamento local. Aqui ela é reduzida e gravada em JPEG (~20 KB), com
  // fundo branco — o traço continua nítido no talão.
  function comprimirAssinatura(canvas) {
    const LARG = 1000;
    const larg = Math.min(canvas.width, LARG) || 1;
    const alt = Math.max(1, Math.round(canvas.height * (larg / (canvas.width || 1))));
    const c2 = document.createElement('canvas');
    c2.width = larg; c2.height = alt;
    const x2 = c2.getContext('2d');
    x2.fillStyle = '#ffffff'; x2.fillRect(0, 0, larg, alt);
    x2.drawImage(canvas, 0, 0, larg, alt);
    return c2.toDataURL('image/jpeg', 0.82);
  }

  // ============ OBSERVAÇÃO DO PEDIDO ============
  // Observação é informação interna e importante: abre em vermelho, grande,
  // para ser lida antes de entregar.
  function verObservacao(p) {
    modal(el('div', null,
      el('div', { class: 'obs-box' },
        el('div', { class: 'obs-tit' }, el('span', { class: 'obs-emoji' }, '⚠️'), 'Observação do pedido'),
        el('p', { class: 'obs-texto' }, p.observacoes || '')),
      el('p', { class: 'sub mt8' },
        'Anotação interna do pedido nº ' + (p.numero || '—') + '. ' +
        'Não sai no cupom nem no talão do cliente.')),
      { titulo: 'Observação' });
  }

  // ============ INFORMAR QUEM RECEBEU ============
  // Registro digital do recebimento: fica gravado no pedido e pode ser
  // consultado depois. No cupom de 58 mm não sai o nome, só a confirmação.
  function informarRecebedor(pedidoId, cliente, aoSalvar, aoFechar) {
    const p = DB.byId('pedidos', pedidoId) || {};
    let salvo = false;
    const inp = el('input', {
      class: 'input big', placeholder: 'Nome de quem recebeu a mercadoria',
      value: p.assinante_nome || (cliente && cliente.contato) || ''
    });
    const m = modal(el('div', null,
      el('p', { class: 'sub' }, 'Quem recebeu a mercadoria em ' +
        ((cliente && (cliente.nome_fantasia || cliente.nome)) || 'no cliente') + '?'),
      el('div', { class: 'mt8' }, inp),
      el('p', { class: 'campo-box-ajuda mt4' },
        'O nome fica guardado no pedido como comprovante de recebimento. ' +
        'No cupom de 58 mm sai apenas a confirmação de que o recebimento foi registrado.'),
      el('button', {
        class: 'btn big w100 mt12', onclick: () => {
          const nome = inp.value.trim();
          if (!nome) return toast('Escreva o nome de quem recebeu.', 'erro');
          DB.update('pedidos', pedidoId, {
            assinante_nome: nome, recebido_em: new Date().toISOString()
          });
          toast('Recebimento registrado: ' + nome + '.');
          salvo = true; m.fechar();
          if (aoSalvar) aoSalvar();
        }
      }, rot('check', 'Salvar recebimento')),
      p.assinante_nome ? el('button', {
        class: 'btn-link mt8', onclick: () => {
          DB.update('pedidos', pedidoId, { assinante_nome: null, recebido_em: null });
          toast('Registro de recebimento apagado.');
          salvo = true; m.fechar();
          if (aoSalvar) aoSalvar();
        }
      }, 'apagar o registro') : null),
      { titulo: 'Informar quem recebeu', onClose: () => { if (!salvo && aoFechar) aoFechar(); } });
    setTimeout(() => inp.focus(), 60);
  }

  // ============ COLETAR ASSINATURA (tela cheia) ============
  // Usada no fim do processo, na tela do pedido pronto. Recebe o nome de quem
  // assina e devolve o PNG da assinatura em `aoConfirmar`.
  function coletarAssinatura({ nome, cliente, aoConfirmar }) {
    const cvF = el('canvas');
    const area = el('div', { class: 'area' }, cvF);
    const tela = el('div', { class: 'assina-full' },
      el('div', { class: 'topo' },
        el('strong', null, 'Assinatura' + (nome ? ' de ' + nome : '')),
        el('div', { class: 'sub' }, (cliente && cliente.nome) || '')),
      area,
      el('div', { class: 'acoes' },
        el('button', { class: 'btn btn-sec grow', onclick: () => { st.length = 0; pinta(); } }, 'Limpar'),
        el('button', { class: 'btn btn-sec grow', onclick: () => { liberarTela(); } }, 'Cancelar'),
        el('button', {
          class: 'btn grow', onclick: () => {
            if (!st.length || st.every(x => x.length < 2)) return toast('Colete a assinatura antes de confirmar.', 'erro');
            const png = comprimirAssinatura(cvF);
            liberarTela();
            if (aoConfirmar) aoConfirmar(png);
          }
        }, rot('check', 'Confirmar assinatura'))));
    document.body.appendChild(tela);

    // Tela cheia e, onde o navegador deixa, orientação travada em paisagem.
    // Nada de girar a interface por CSS: com a tela rotacionada o retângulo
    // que o navegador devolve vinha transformado e o traço saía deslocado.
    let tr = null;
    (async () => {
      try {
        if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
        if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape');
      } catch (e) { /* iOS não deixa travar: o cliente vira o aparelho na mão */ }
      medirCanvas();
    })();

    // ao virar o aparelho, o quadro é remedido — menos no meio de um traço
    const reajustar = () => { if (!tr) medirCanvas(); };
    window.addEventListener('resize', reajustar);
    window.addEventListener('orientationchange', reajustar);

    function liberarTela() {
      window.removeEventListener('resize', reajustar);
      window.removeEventListener('orientationchange', reajustar);
      try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) {}
      try { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen(); } catch (e) {}
      tela.remove();
    }

    const cx = cvF.getContext('2d');
    const st = [];
    const dpr = window.devicePixelRatio || 1;
    function medirCanvas() {
      const r = area.getBoundingClientRect();
      if (!r.width || !r.height) return;
      cvF.width = Math.round(r.width * dpr); cvF.height = Math.round(r.height * dpr);
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      pinta();
    }
    setTimeout(medirCanvas, 40);
    function pinta() {
      cx.clearRect(0, 0, cvF.width, cvF.height);
      cx.lineWidth = 3.2; cx.lineCap = 'round'; cx.lineJoin = 'round'; cx.strokeStyle = '#16233b';
      for (const linha of st) {
        cx.beginPath();
        linha.forEach((pt, i) => i ? cx.lineTo(pt.x, pt.y) : cx.moveTo(pt.x, pt.y));
        cx.stroke();
      }
    }
    // ponto do dedo → coordenada dentro do canvas, direto, sem transformação
    const posF = (e) => {
      const r = cvF.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    cvF.addEventListener('pointerdown', (e) => { e.preventDefault(); cvF.setPointerCapture(e.pointerId); tr = [posF(e)]; st.push(tr); });
    cvF.addEventListener('pointermove', (e) => { if (tr) { tr.push(posF(e)); pinta(); } });
    const fimF = () => { tr = null; };
    cvF.addEventListener('pointerup', fimF); cvF.addEventListener('pointercancel', fimF);
  }

  // ============ PEDIDO CONCLUÍDO / HISTÓRICO ============
  async function gerarPDF(pedidoId) {
    const p = DB.byId('pedidos', pedidoId);
    const itens = DB.all('pedido_itens').filter(i => i.pedido_id === pedidoId);
    const cliente = DB.byId('clientes', p.cliente_id) || {};
    const rep = DB.byId('representantes', p.representante_id) || {};
    const observacoes = DB.config('pdf_observacoes', '');
    return window.NSPDF.gerarPDFPedido({ pedido: p, itens, cliente, rep, produtos: DB.all('produtos'), observacoes });
  }

  // Cupom para mini impressoras térmicas Bluetooth (bobina 58mm) — sai como
  // IMAGEM (formato nativo desses apps; o PDF era rasterizado de forma
  // instável e a impressão cortava no meio)
  async function gerarCupom(pedidoId) {
    const p = DB.byId('pedidos', pedidoId);
    const itens = DB.all('pedido_itens').filter(i => i.pedido_id === pedidoId);
    const cliente = DB.byId('clientes', p.cliente_id) || {};
    const rep = DB.byId('representantes', p.representante_id) || {};
    const observacoes = DB.config('pdf_observacoes', '');
    // escala da letra do cupom (Configurações) — Android às vezes encolhe a imagem
    const escala = Number(DB.config('cupom_escala', 1.2)) || 1.2;
    return window.NSPDF.gerarCupomImagem({ pedido: p, itens, cliente, rep, produtos: DB.all('produtos'), observacoes, escala });
  }

  function abrirBlob(blob, nomeArq) {
    const url = URL.createObjectURL(blob);
    const w = window.open(url, '_blank');
    if (!w) window.NSUI.baixar(blob, nomeArq);
    // ao voltar da aba do arquivo a página podia ficar preta até arrastar a tela
    setTimeout(() => window.NSUI.destravarTela(), 120);
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function abrir(pedidoId, recemConcluido) {
    const p = DB.byId('pedidos', pedidoId);
    if (!p) return;
    const cli = DB.byId('clientes', p.cliente_id) || {};
    // Na carteira compartilhada todo mundo VÊ o pedido de todo mundo (é o
    // histórico da farmácia), mas MEXER só pode quem vendeu — ou o gestor.
    // Editar o pedido do outro mudaria a comissão dele.
    const ses = sessao() || {};
    const meu = !p.representante_id || !ses.rep || p.representante_id === ses.rep.id;
    const podeMexer = meu || ses.papel === 'gestor';
    const vendedorDele = (DB.byId('representantes', p.representante_id) || {}).nome || 'outro vendedor';
    // faturar no New Star: cada vendedor fatura só o que ele mesmo tirou
    const podeNS = window.NSApp.podeFaturar(p);
    const itens = DB.all('pedido_itens').filter(i => i.pedido_id === pedidoId);
    const nomeArq = 'pedido-' + (p.numero || String(p.id).slice(0, 8)) + '.pdf';
    // ÚLTIMO passo do processo: coletar a assinatura. O botão muda de cara
    // depois que a assinatura entra no pedido.
    // Registro digital de quem recebeu a mercadoria: o nome é colhido DEPOIS do
    // fechamento do pedido e fica guardado no pedido. No cupom sai só a
    // confirmação de que o recebimento foi registrado.
    const btnRecebeu = el('button', { onclick: () => informarRecebedor(pedidoId, cli, () => {
      mAbrir.fechar(); abrir(pedidoId);
    }) });
    (function pintarBotaoRecebeu() {
      const nome = (p.assinante_nome || '').trim();
      // assinatura já coletada e nome ainda em branco = é ESTE o próximo passo:
      // o botão vem destacado para ninguém tocar na prancheta por engano
      const aVez = !nome && !!p.assinatura;
      btnRecebeu.className = 'btn big' + (nome ? ' btn-sec recebido-ok' : (aVez ? ' btn-recebeu-vez' : ' btn-sec'));
      btnRecebeu.replaceChildren(
        ico(nome ? 'checkCirculo' : 'usuario'),
        el('span', null, nome ? 'Recebido por: ' + nome : 'Informar quem recebeu'));
    })();

    // abre a prancheta de assinatura e, assim que ela entra no pedido, emenda
    // direto no passo seguinte: informar quem recebeu
    function assinarAgora() {
      const atual = DB.byId('pedidos', pedidoId) || p;
      coletarAssinatura({
        nome: atual.assinante_nome || cli.contato || '',
        cliente: cli,
        aoConfirmar: (png) => {
          DB.update('pedidos', pedidoId, { assinatura: png, assinado_em: new Date().toISOString() });
          toast('Assinatura salva no pedido.');
          mAbrir.fechar();
          // passo 3 do processo: quem recebeu. Só puxa sozinho se o nome ainda
          // não foi informado — a assinatura coletada nunca se perde, e saindo
          // da janela do nome o pedido reabre igual.
          const depois = DB.byId('pedidos', pedidoId) || {};
          if ((depois.assinante_nome || '').trim()) abrir(pedidoId);
          else informarRecebedor(pedidoId, cli, () => abrir(pedidoId), () => abrir(pedidoId));
        }
      });
    }
    const btnAssinar = el('button', { onclick: async () => {
      const atual = DB.byId('pedidos', pedidoId) || p;
      // A assinatura JÁ COLETADA não é refeita num toque: um encostão no botão
      // mandava o vendedor de volta para a prancheta no meio do fechamento.
      if (atual.assinatura) {
        const refazer = await confirmar(
          'A assinatura deste pedido já foi coletada. Quer coletar de novo?', {
            titulo: 'Assinatura já coletada',
            detalhe: 'Só precisa refazer se a assinatura saiu errada. ' +
              'Para informar quem recebeu, use o botão "Informar quem recebeu".',
            ok: 'Coletar de novo', cancelar: 'Deixar como está'
          });
        if (!refazer) return;
      }
      assinarAgora();
    } });
    (function pintarBotaoAssinar() {
      const temAss = !!p.assinatura;
      btnAssinar.className = 'btn-assinar' + (temAss ? ' coletada' : '');
      btnAssinar.replaceChildren(
        ico(temAss ? 'checkCirculo' : 'assinatura'),
        el('span', null, temAss ? 'ASSINATURA COLETADA' : 'COLETAR ASSINATURA'));
    })();

    const acoes = el('div', { class: 'col gap8 mt12' },
      el('button', { class: 'btn big', onclick: async () => {
        abrirBlob(await gerarPDF(pedidoId), nomeArq);
      } }, rot('documento', 'Visualizar PDF')),
      el('button', { class: 'btn big btn-sec', onclick: async () => {
        const blob = await gerarPDF(pedidoId);
        const file = new File([blob], nomeArq, { type: 'application/pdf' });
        const foi = await window.NSUI.compartilharArquivo(file, 'Pedido New Star');
        if (!foi) { window.NSUI.baixar(blob, nomeArq); toast('PDF baixado (compartilhamento não suportado neste navegador).'); }
      } }, rot('compartilhar', 'Compartilhar PDF')),
      el('button', { class: 'btn big btn-cupom', onclick: async () => {
        const blob = await gerarCupom(pedidoId);
        const nomeCupom = 'cupom-' + (p.numero || String(p.id).slice(0, 8)) + '.png';
        const file = new File([blob], nomeCupom, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] }))
          toast('Escolha o app da impressora na lista de compartilhar.');
        // compartilharArquivo devolve a tela ao normal quando o app de
        // impressão fecha — antes disso a página ficava preta no iPhone
        const foi = await window.NSUI.compartilharArquivo(file, 'Cupom New Star');
        if (!foi) abrirBlob(blob, nomeCupom);
      } }, rot('impressora', 'Imprimir cupom 58mm')),
      (p.status === 'concluido' && podeMexer) ? el('button', { class: 'btn big btn-sec', onclick: () => {
        mAbrir.fechar();
        novo(null, p);
      } }, rot('lapis', 'Editar pedido (itens, prazo, devoluções)')) : null,
      (p.status === 'concluido' && !podeMexer) ? el('p', { class: 'sub aviso-outro' },
        'Pedido de ' + vendedorDele + '. Dá para ver e imprimir; editar, excluir ou faturar ' +
        'no New Star só ' + vendedorDele + ' ou o gestor, porque mexe na comissão dele.') : null,
      // controle do faturamento no New Star (sistema de fora).
      // Só o vendedor que tirou o pedido fatura — quem barra é o NSApp.
      podeNS ? el('button', {
        class: 'btn big btn-faturar-grande' + (p.faturado_ns ? ' feito' : ''),
        style: '--cor-rep:' + window.NSApp.corDoRep(p.representante_id) +
          ';--cor-rep-texto:' + window.NSApp.corTextoRep(p.representante_id),
        onclick: async () => {
          const ok = await window.NSApp.confirmarFaturamento(pedidoId);
          if (!ok) return;
          mAbrir.fechar(); abrir(pedidoId);
        }
      }, rot('notaFiscal', p.faturado_ns ? 'Faturado no New Star ✓' : 'Marcar como faturado no New Star')) : null,
      // observação do pedido: fica no vermelho, perto de imprimir e assinar,
      // para ninguém entregar a mercadoria sem ler o que foi combinado
      (p.observacoes || '').trim() ? el('button', {
        class: 'btn big btn-obs', onclick: () => verObservacao(p)
      }, el('span', { class: 'obs-emoji' }, '⚠️'), el('span', null, 'Ver observação do pedido')) : null,
      // A ordem na tela é a ordem do processo: primeiro a assinatura de quem
      // recebeu, depois o nome dessa pessoa. Invertido, o vendedor tocava na
      // prancheta quando queria era escrever o nome.
      btnAssinar,
      btnRecebeu);

    const linhas = itens.map(it => {
      const pr = DB.byId('produtos', it.produto_id) || {};
      return `<tr><td>${escH(pr.codigo || '')}</td><td>${escH(nomeProd(pr))}</td><td class="c">${it.tamanho}</td>` +
        `<td class="c">${it.placas}</td><td class="c">${it.unid_colocadas}</td><td class="c">${it.dev_display}</td>` +
        `<td class="c">${it.dev_quebrada}</td><td class="c">${it.unid_vendidas}</td><td class="r">${C.fmtMoney(it.valor_total)}</td></tr>`;
    }).join('');

    const mAbrir = modal(el('div', null,
      // A assinatura virou o último passo: o pedido já fica concluído sem ela.
      recemConcluido ? el('div', { class: 'sucesso-banner' }, ico('checkCirculo'),
        p.assinatura ? 'Pedido concluído e assinado!'
          : 'Pedido concluído! Falta só coletar a assinatura, no botão roxo lá embaixo.') : null,
      el('div', { class: 'sub' }, `Pedido nº ${p.numero || 'PENDENTE (aguardando sync)'} · ${dataBR(p.data_pedido)} · ` +
        (Number(p.total_valor) < 0 ? 'CRÉDITO · ' : '') +
        `${p.status.toUpperCase()} · ${C.nomeTabela(p.tabela)}` +
        (p.condicao_pagamento ? ' · ' + p.condicao_pagamento : '')),
      (() => {
        const rp = DB.byId('representantes', p.representante_id) || {};
        const fone = C.foneDoRep(rp);
        return el('div', { class: 'sub mt4' }, ico('usuario', 'ic-sm'), ' Vendedor: ' + (rp.nome || '—') +
          (fone ? ' · ' + fone : ' · sem telefone no cadastro (Admin → Vendedores)'));
      })(),
      el('h3', { class: 'mt8' }, cli.nome || '—'),
      el('div', { class: 'tabela-scroll mt8', html:
        `<table class="tabela"><thead><tr><th>Cód</th><th>Produto</th><th>Tam</th><th>Placas</th><th>Coloc.</th>` +
        `<th>Dev.Disp</th><th>Dev.Queb</th><th>Vend.</th><th>Total</th></tr></thead><tbody>${linhas}</tbody></table>` }),
      Number(p.desconto_pct) > 0 ? el('div', { class: 'sub mt8' },
        'Subtotal ' + C.fmtMoney(Number(p.total_bruto || 0)) +
        ' · desconto de ' + C.fmtPct(Number(p.desconto_pct)) +
        ' (−' + C.fmtMoney(Number(p.desconto_valor || 0)) + ')') : null,
      (() => {
        const tp = placasDoPedido(itens);
        return el('div', { class: 'placas-total mt8' },
          el('div', { class: 'placas-total-num' }, 'TOTAL: ' + C.rotuloTotalPlacas(tp)),
          el('div', { class: 'placas-total-det' },
            tp.p + ' pequena(s) · ' + tp.g + ' grande(s)' +
            (tp.temDisplay ? ' · ' + tp.displays + ' em display' : '') +
            (tp.avulsas ? ' · ' + tp.avulsas + ' un avulsa(s), fora da conta de placas' : '')));
      })(),
      el('div', { class: 'total-bar mt8' },
        el('span', null, Number(p.total_valor) < 0
          ? `crédito do cliente (${p.total_unid_vendidas} un líquidas)`
          : `${p.total_unid_vendidas} un vendidas` + (Number(p.desconto_pct) > 0 ? ' · já com desconto' : '')),
        el('strong', null, C.fmtMoney(Number(p.total_valor)))),
      p.assinatura ? el('div', { class: 'mt8 assinatura-preview' },
        el('img', { src: p.assinatura, alt: 'Assinatura do cliente' }),
        el('div', { class: 'sub c' }, 'Assinatura vinculada ao pedido')) : null,
      acoes,
      podeMexer ? el('button', {
        class: 'btn-link mt12', style: 'color:#ef7076', onclick: async () => {
          if (!(await confirmar('Excluir o pedido nº ' + (p.numero || '—') + ' de ' + (cli.nome || '—') +
            '? Isso remove os itens, desfaz o vínculo com a visita e a comissão.'))) return;
          DB.removeWhere('pedido_itens', (i) => i.pedido_id === p.id);
          const vis = DB.all('visitas').find(v => v.pedido_id === p.id);
          if (vis) DB.update('visitas', vis.id, {
            fez_pedido: false, valor_pedido: 0, pedido_id: null,
            comissao_pct: null, comissao_valor: null, comissao_recebimento_em: null, produtos: null
          });
          DB.remove('pedidos', p.id);
          if (window.NSApp.recalcularCicloCliente) window.NSApp.recalcularCicloCliente(p.cliente_id);
          mAbrir.fechar();
          toast('Pedido excluído.');
          if (window.NSApp.aoConcluirPedido) window.NSApp.aoConcluirPedido();
        }
      }, rot('lixeira', 'Excluir pedido')) : null
    ), { titulo: 'Pedido ' + (p.numero ? 'nº ' + p.numero : '') });
  }

  window.NSPedido = { novo, abrir, gerarPDF, gerarCupom, verObservacao };
})();
