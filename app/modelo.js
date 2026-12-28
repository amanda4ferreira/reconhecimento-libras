// =========================================================
// Carrega o modelo treinado (exportado por treino/exportar_para_web.py)
// e faz a classificação no navegador com TensorFlow.js.
//
// Arquivos em app/model/:
//   modelo.json  arquitetura, formas dos pesos, classes e um autoteste
//   pesos.bin    pesos em float32, na ordem de model.get_weights() do Keras
//
// Não usa o conversor oficial do TensorFlow.js (que não instala no Windows):
// a arquitetura é montada aqui e os pesos são colocados na ordem.
// =========================================================

// Entrada fixa usada no autoteste (igual à do exportador em Python)
export function entradaDeAutoteste(quadros, caracteristicas) {

    const dados = new Float32Array(quadros * caracteristicas);

    for (let i = 0; i < dados.length; i++) {
        dados[i] = 0.5 * Math.sin(0.01 * i);
    }

    return dados;
}

function ativacao(nome) {
    return nome === "linear" || !nome ? undefined : nome;
}

function criarCamada(tf, c, primeira, entrada) {

    const base = primeira ? { inputShape: entrada } : {};

    // Os pesos são substituídos pelos treinados logo depois, então não vale
    // calcular valores iniciais (o padrão "ortogonal" das redes GRU/LSTM é
    // muito lento no navegador e deixava o site em "Carregando modelo...").
    const semSorteio = { kernelInitializer: "zeros", recurrentInitializer: "zeros" };

    switch (c.tipo) {

        case "GRU":
            return tf.layers.gru({
                ...base,
                ...semSorteio,
                units: c.unidades,
                activation: ativacao(c.ativacao) || "tanh",
                recurrentActivation: c.ativacao_recorrente || "sigmoid",
                returnSequences: Boolean(c.retornar_sequencias)
            });

        case "LSTM":
            return tf.layers.lstm({
                ...base,
                ...semSorteio,
                units: c.unidades,
                activation: ativacao(c.ativacao) || "tanh",
                recurrentActivation: c.ativacao_recorrente || "sigmoid",
                returnSequences: Boolean(c.retornar_sequencias)
            });

        case "Dense":
            return tf.layers.dense({
                ...base,
                units: c.unidades,
                activation: ativacao(c.ativacao)
            });

        case "Conv1D":
            return tf.layers.conv1d({
                ...base,
                filters: c.filtros,
                kernelSize: c.tamanho_kernel,
                strides: c.passo || 1,
                padding: c.padding || "valid",
                activation: ativacao(c.ativacao)
            });

        case "MaxPooling1D":
            return tf.layers.maxPooling1d({
                ...base,
                poolSize: c.tamanho,
                strides: c.passo || c.tamanho
            });

        case "GlobalAveragePooling1D":
            return tf.layers.globalAveragePooling1d(base);

        case "GlobalMaxPooling1D":
            return tf.layers.globalMaxPooling1d(base);

        case "Flatten":
            return tf.layers.flatten(base);

        case "Dropout":
            return tf.layers.dropout({ ...base, rate: c.taxa || 0 });

        default:
            throw new Error(`Camada não suportada no navegador: ${c.tipo}`);
    }
}

// Monta o modelo a partir da descrição e do buffer de pesos
export function montarModelo(tf, descricao, buffer) {

    if (descricao.versao !== 1) {
        throw new Error("Versão do formato do modelo não suportada.");
    }

    const modelo = tf.sequential();

    descricao.camadas.forEach((c, i) => {
        modelo.add(criarCamada(tf, c, i === 0, descricao.entrada));
    });

    const esperados = modelo.getWeights().map(w => w.shape);

    if (esperados.length !== descricao.pesos.length) {
        throw new Error(
            `O modelo tem ${esperados.length} conjuntos de pesos, ` +
            `mas o arquivo traz ${descricao.pesos.length}.`
        );
    }

    let posicao = 0;

    const tensores = descricao.pesos.map((p, i) => {

        if (JSON.stringify(esperados[i]) !== JSON.stringify(p.forma)) {
            throw new Error(
                `Forma inesperada no peso ${i}: arquivo ${JSON.stringify(p.forma)}, ` +
                `modelo ${JSON.stringify(esperados[i])}.`
            );
        }

        const tamanho = p.forma.reduce((a, b) => a * b, 1);
        const valores = new Float32Array(buffer, posicao, tamanho);

        posicao += tamanho * 4;

        return tf.tensor(valores.slice(), p.forma, "float32");
    });

    if (posicao !== buffer.byteLength) {
        throw new Error("O arquivo de pesos tem um tamanho diferente do esperado.");
    }

    modelo.setWeights(tensores);
    tensores.forEach(t => t.dispose());

    return modelo;
}

// Probabilidades de cada classe para uma amostra (Float32Array de T*F)
export async function classificar(tf, modelo, dados, entrada) {

    const probabilidades = tf.tidy(() => {
        const x = tf.tensor3d(dados, [1, entrada[0], entrada[1]]);
        return modelo.predict(x);
    });

    const saida = await probabilidades.data();
    probabilidades.dispose();

    return Array.from(saida);
}

// Confere se o modelo carregado dá o mesmo resultado que o Keras
export async function conferirAutoteste(tf, modelo, descricao) {

    if (!descricao.autoteste) {
        return;
    }

    const [T, F] = descricao.entrada;
    const obtido = await classificar(tf, modelo, entradaDeAutoteste(T, F), descricao.entrada);

    const diferenca = Math.max(
        ...obtido.map((v, i) => Math.abs(v - descricao.autoteste.saida[i]))
    );

    if (!(diferenca < 1e-3)) {
        throw new Error(
            "O modelo carregado não confere com o treinado " +
            `(diferença ${diferenca.toExponential(1)}). Exporte o modelo de novo.`
        );
    }
}

export async function carregarModelo(tf, urlBase) {

    const [resposta, respostaPesos] = await Promise.all([
        fetch(`${urlBase}/modelo.json`),
        fetch(`${urlBase}/pesos.bin`)
    ]);

    if (!resposta.ok || !respostaPesos.ok) {
        throw new Error("Modelo não encontrado em app/model/.");
    }

    const descricao = await resposta.json();
    const buffer = await respostaPesos.arrayBuffer();

    const modelo = montarModelo(tf, descricao, buffer);

    await conferirAutoteste(tf, modelo, descricao);

    return { modelo, descricao };
}