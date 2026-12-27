// =========================================================
// Preparação dos quadros capturados para o modelo
//
// É uma cópia fiel de processar_amostra() em
// ferramentas/preparar_dados.py. Qualquer mudança lá (quadros por amostra,
// normalização, etc.) precisa ser repetida aqui, senão o modelo recebe
// dados diferentes dos que viu no treino.
//
// Entrada: quadros no formato gravado pelo site
//   [{ t: ms, n: quantidade, maos: [{ h: "Left"|"Right"|"", p: [x,y,z, ... 63 números] }] }]
// Saída: Float32Array com 30 x 132 valores (linha a linha) ou null.
// =========================================================

export const N_PONTOS = 21;
export const QUADROS_POR_AMOSTRA = 30;       // config.QUADROS_POR_AMOSTRA
export const PRESENCA_MINIMA_SLOT = 0.30;    // config.PRESENCA_MINIMA_SLOT
export const FEATURES_POR_SLOT = N_PONTOS * 3 + 2 + 1;   // forma + pulso (x, y) + presença
export const TOTAL_FEATURES = 2 * FEATURES_POR_SLOT;     // 132

const ESQUERDA = 0;
const DIREITA = 1;

function slotDoRotulo(rotulo) {
    if (rotulo === "Left") return ESQUERDA;
    if (rotulo === "Right") return DIREITA;
    return undefined;
}

// ---------------------------------------------------------
// 1) Duas mãos em espaços fixos (esquerda e direita)
// ---------------------------------------------------------
// Devolve, para cada quadro, [pontosEsquerda | null, pontosDireita | null]
function organizarEmSlots(quadros) {

    return quadros.map(quadro => {

        const slots = [null, null];
        const maos = (quadro.maos || []).slice(0, 2).filter(m => m.p && m.p.length === N_PONTOS * 3);

        if (maos.length === 1) {

            const { h, p } = maos[0];
            let slot = slotDoRotulo(h);

            if (slot === undefined) {
                slot = p[0] < 0.5 ? ESQUERDA : DIREITA;
            }

            slots[slot] = p;

        } else if (maos.length === 2) {

            const [m1, m2] = maos;
            const s1 = slotDoRotulo(m1.h);
            const s2 = slotDoRotulo(m2.h);

            if (s1 !== undefined && s1 !== s2) {

                slots[s1] = m1.p;

                if (s2 !== undefined) {
                    slots[s2] = m2.p;
                } else {
                    slots[1 - s1] = m2.p;
                }

            } else {

                // mesmo rótulo (ou sem rótulo): a de menor x vai para a esquerda
                const [menor, maior] = m1.p[0] <= m2.p[0] ? [m1.p, m2.p] : [m2.p, m1.p];
                slots[ESQUERDA] = menor;
                slots[DIREITA] = maior;
            }
        }

        return slots;
    });
}

// ---------------------------------------------------------
// 2) Reamostragem no tempo (igual a numpy.interp)
// ---------------------------------------------------------
function interpolar(x, xp, fp) {

    const n = xp.length;

    if (x <= xp[0]) return fp[0];
    if (x >= xp[n - 1]) return fp[n - 1];

    // busca binária: último índice com xp[i] <= x
    let baixo = 0;
    let alto = n - 1;

    while (alto - baixo > 1) {
        const meio = (baixo + alto) >> 1;
        if (xp[meio] <= x) baixo = meio; else alto = meio;
    }

    const dx = xp[baixo + 1] - xp[baixo];

    if (dx === 0) return fp[baixo];

    return fp[baixo] + ((x - xp[baixo]) / dx) * (fp[baixo + 1] - fp[baixo]);
}

function espacar(inicio, fim, quantidade) {

    const saida = new Array(quantidade);

    for (let i = 0; i < quantidade; i++) {
        saida[i] = inicio + ((fim - inicio) * i) / (quantidade - 1);
    }

    saida[quantidade - 1] = fim;

    return saida;
}

// ---------------------------------------------------------
// 3) Normalização: pulso na origem, tamanho unitário, proporções reais
// ---------------------------------------------------------
function normalizar(bruto, largura, altura) {

    // bruto: [quadro][63]  ->  [quadro][63]
    return bruto.map(pontos => {

        const px = new Float64Array(N_PONTOS * 3);

        for (let k = 0; k < N_PONTOS; k++) {
            px[k * 3] = pontos[k * 3] * largura;
            px[k * 3 + 1] = pontos[k * 3 + 1] * altura;
            px[k * 3 + 2] = pontos[k * 3 + 2] * largura;
        }

        const dx = px[9 * 3] - px[0];
        const dy = px[9 * 3 + 1] - px[1];
        const dz = px[9 * 3 + 2] - px[2];
        const escala = Math.max(Math.sqrt(dx * dx + dy * dy + dz * dz), 1e-6);

        const saida = new Float64Array(N_PONTOS * 3);

        for (let k = 0; k < N_PONTOS; k++) {
            saida[k * 3] = (px[k * 3] - px[0]) / escala;
            saida[k * 3 + 1] = (px[k * 3 + 1] - px[1]) / escala;
            saida[k * 3 + 2] = (px[k * 3 + 2] - px[2]) / escala;
        }

        return saida;
    });
}

// ---------------------------------------------------------
// Função principal
// ---------------------------------------------------------
// Devolve { dados: Float32Array(30*132) | null, info }
export function prepararAmostra(quadros, largura, altura) {

    const slots = organizarEmSlots(quadros);
    const total = slots.length;

    const comAlguma = slots.map(s => s[0] !== null || s[1] !== null);
    const quadrosComMao = comAlguma.filter(Boolean).length;

    if (quadrosComMao === 0) {
        return { dados: null, info: { motivo: "nenhuma mão", quadros_com_mao: 0 } };
    }

    // Apara o início e o fim sem mão
    const primeiro = comAlguma.indexOf(true);
    const ultimo = total - 1 - comAlguma.slice().reverse().indexOf(true);

    const recorte = slots.slice(primeiro, ultimo + 1);
    const tempos = quadros.slice(primeiro, ultimo + 1).map(q => q.t);

    const alvo = tempos[tempos.length - 1] > tempos[0]
        ? espacar(tempos[0], tempos[tempos.length - 1], QUADROS_POR_AMOSTRA)
        : new Array(QUADROS_POR_AMOSTRA).fill(tempos[0]);

    const saida = new Float32Array(QUADROS_POR_AMOSTRA * TOTAL_FEATURES);
    const ativos = [false, false];

    for (const slot of [ESQUERDA, DIREITA]) {

        const indicesPresentes = [];

        recorte.forEach((s, i) => {
            if (s[slot] !== null) indicesPresentes.push(i);
        });

        const proporcao = indicesPresentes.length / recorte.length;
        const ativo = proporcao >= PRESENCA_MINIMA_SLOT && indicesPresentes.length > 0;

        ativos[slot] = ativo;

        if (!ativo) continue;

        const xp = indicesPresentes.map(i => tempos[i]);

        // reamostra cada uma das 63 colunas
        const bruto = alvo.map(() => new Float64Array(N_PONTOS * 3));

        for (let coluna = 0; coluna < N_PONTOS * 3; coluna++) {

            const fp = indicesPresentes.map(i => recorte[i][slot][coluna]);

            alvo.forEach((instante, f) => {
                bruto[f][coluna] = interpolar(instante, xp, fp);
            });
        }

        const forma = normalizar(bruto, largura, altura);
        const inicio = slot * FEATURES_POR_SLOT;

        for (let f = 0; f < QUADROS_POR_AMOSTRA; f++) {

            const base = f * TOTAL_FEATURES + inicio;

            for (let c = 0; c < N_PONTOS * 3; c++) {
                saida[base + c] = forma[f][c];
            }

            saida[base + 63] = bruto[f][0];    // pulso x
            saida[base + 64] = bruto[f][1];    // pulso y
            saida[base + 65] = 1;              // presente
        }
    }

    return {
        dados: saida,
        info: {
            quadros_usados: ultimo - primeiro + 1,
            quadros_com_mao: quadrosComMao,
            mao_esquerda: ativos[ESQUERDA],
            mao_direita: ativos[DIREITA]
        }
    };
}
