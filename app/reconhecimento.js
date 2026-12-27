// =========================================================
// Reconhecimento de sinais no navegador
//
// Fluxo: Reconhecer sinal → contagem → gravação → análise → resultado.
// A gravação termina sozinha quando as mãos saem da imagem, ou pelo botão.
// A mesma preparação dos dados do treino (preparacao.js) é aplicada aos
// quadros, e o modelo (modelo.js) devolve a probabilidade de cada sinal.
// =========================================================

import { prepararAmostra, QUADROS_POR_AMOSTRA, TOTAL_FEATURES } from "./preparacao.js";
import { carregarModelo, classificar } from "./modelo.js";

// ---------------------------------------------------------
// CONFIGURAÇÕES
// ---------------------------------------------------------

const URL_MODELO = "./model";
const URL_TFJS = "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js";

const SEGUNDOS_CONTAGEM = 3;

// Abaixo desta confiança o sistema diz que não tem certeza
const LIMIAR_CONFIANCA = 0.5;

// Mínimo de quadros com mão para tentar reconhecer
const MIN_QUADROS_COM_MAO = 8;

// Parada automática: depois de pelo menos MIN_QUADROS_PARA_PARADA quadros
// com mão, encerra quando passar PARADA_SEM_MAO_MS sem nenhuma mão
const MIN_QUADROS_PARA_PARADA = 10;
const PARADA_SEM_MAO_MS = 1000;

// Segurança: nenhuma gravação passa deste tempo
const DURACAO_MAXIMA_MS = 8000;

const CHAVE_FALA = "libras_falar_resultado";

// ---------------------------------------------------------
// AUXILIARES
// ---------------------------------------------------------

const porId = id => document.getElementById(id);

function formatarTempo(ms) {
    const total = Math.floor(ms / 1000);
    const minutos = String(Math.floor(total / 60)).padStart(2, "0");
    const segundos = String(total % 60).padStart(2, "0");
    return `${minutos}:${segundos}`;
}

function carregarScript(url) {

    return new Promise((resolve, reject) => {

        if (window.tf) {
            resolve();
            return;
        }

        const elemento = document.createElement("script");
        elemento.src = url;
        elemento.async = true;
        elemento.onload = () => resolve();
        elemento.onerror = () => reject(new Error("Não foi possível carregar o TensorFlow.js (verifique a internet)."));
        document.head.appendChild(elemento);
    });
}

// ---------------------------------------------------------
// FALA (síntese de voz do navegador)
// ---------------------------------------------------------

function falaDisponivel() {
    return "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
}

function falar(texto) {

    if (!falaDisponivel()) {
        return false;
    }

    window.speechSynthesis.cancel();

    const fala = new SpeechSynthesisUtterance(texto);
    fala.lang = "pt-BR";
    fala.rate = 0.95;

    const vozes = window.speechSynthesis.getVoices();
    const voz = vozes.find(v => v.lang.toLowerCase() === "pt-br") ||
        vozes.find(v => v.lang.toLowerCase().startsWith("pt"));

    if (voz) {
        fala.voice = voz;
    }

    window.speechSynthesis.speak(fala);

    return true;
}

// ---------------------------------------------------------
// RECONHECEDOR
// ---------------------------------------------------------
// opcoes.aoMudarEstado: chamada quando o reconhecedor passa a (ou deixa de) estar ocupado
export function criarReconhecedor(video, opcoes = {}) {

    // Elementos do painel
    const botaoIniciar = porId("recStart");
    const botaoParar = porId("recStop");
    const textoParar = porId("recStopText");
    const selo = porId("recModelBadge");
    const caixaResultado = porId("recResult");
    const palavra = porId("recWord");
    const barra = porId("recBar");
    const barraPreenchida = porId("recFill");
    const detalhe = porId("recDetail");
    const listaTop = porId("recTop");
    const mensagem = porId("recMessage");
    const caixaFala = porId("recSpeak");
    const botaoRepetir = porId("recRepeat");

    // Elementos da câmera (compartilhados com a coleta)
    const container = porId("cameraContainer");
    const contagemTela = porId("countdownOverlay");
    const contagemRotulo = porId("countdownLabel");
    const contagemNumero = porId("countdownNumber");
    const chipGravando = porId("recChip");
    const cronometro = porId("recTimer");

    // Estado: "parado" | "contando" | "gravando" | "analisando"
    let estado = "parado";
    let cameraAtiva = false;
    let coletaOcupada = false;

    let promessaModelo = null;
    let modelo = null;
    let descricao = null;

    let quadros = [];
    let inicio = 0;
    let quadrosComMao = 0;
    let ultimaMao = 0;
    let intervaloContagem = null;
    let intervaloCronometro = null;

    let ultimaFala = "";

    // -----------------------------------------------------
    // Interface
    // -----------------------------------------------------

    function avisarEstado() {
        if (typeof opcoes.aoMudarEstado === "function") {
            opcoes.aoMudarEstado();
        }
    }

    function atualizarBotoes() {

        const ocupado = estado !== "parado";

        botaoIniciar.disabled = !cameraAtiva || coletaOcupada || ocupado;
        botaoParar.disabled = estado !== "contando" && estado !== "gravando";
        textoParar.textContent = estado === "contando" ? "Cancelar" : "Finalizar";

        caixaFala.disabled = !falaDisponivel();
        botaoRepetir.disabled = !ultimaFala || !falaDisponivel();
    }

    function definirSelo(texto, tipo) {
        selo.textContent = texto;
        selo.classList.toggle("is-active", tipo === "ok");
        selo.classList.toggle("is-error", tipo === "erro");
    }

    function definirMensagem(texto) {
        if (mensagem.textContent !== texto) {
            mensagem.textContent = texto;
        }
    }

    function mudarEstado(novo) {
        estado = novo;
        atualizarBotoes();
        avisarEstado();
    }

    function limparResultado() {
        caixaResultadoVisivel(false);
        ultimaFala = "";
        atualizarBotoes();
    }

    function caixaResultadoVisivel(visivel) {
        caixaResultado.hidden = !visivel;
    }

    // -----------------------------------------------------
    // Modelo
    // -----------------------------------------------------

    function prepararModelo() {

        if (promessaModelo) {
            return promessaModelo;
        }

        definirSelo("Carregando modelo...", "");

        promessaModelo = (async () => {

            await carregarScript(URL_TFJS);

            const carregado = await carregarModelo(window.tf, URL_MODELO);

            const [T, F] = carregado.descricao.entrada;

            if (T !== QUADROS_POR_AMOSTRA || F !== TOTAL_FEATURES) {
                throw new Error(
                    `O modelo espera entrada ${T}x${F}, mas o site gera ` +
                    `${QUADROS_POR_AMOSTRA}x${TOTAL_FEATURES}.`
                );
            }

            // Primeira previsão "de aquecimento" (o WebGL compila na primeira vez)
            await classificar(window.tf, carregado.modelo, new Float32Array(T * F), [T, F]);

            modelo = carregado.modelo;
            descricao = carregado.descricao;

            definirSelo("Modelo pronto", "ok");
            definirMensagem("Modelo carregado. Clique em Reconhecer sinal.");

            return true;

        })().catch(erro => {

            console.error("Modelo:", erro);

            const semArquivo = /não encontrado/i.test(erro.message);

            definirSelo(semArquivo ? "Sem modelo" : "Erro no modelo", "erro");

            definirMensagem(
                semArquivo
                    ? "Modelo não encontrado. Treine e rode: python treino/exportar_para_web.py"
                    : erro.message
            );

            promessaModelo = null;

            return false;
        });

        return promessaModelo;
    }

    // -----------------------------------------------------
    // Fluxo: contagem → gravação → análise
    // -----------------------------------------------------

    async function iniciar() {

        if (estado !== "parado" || !cameraAtiva || coletaOcupada) {
            return;
        }

        limparResultado();

        if (window.speechSynthesis) {
            window.speechSynthesis.cancel();
        }

        const pronto = await prepararModelo();

        if (!pronto) {
            return;
        }

        // A câmera pode ter sido desligada enquanto o modelo carregava
        if (!cameraAtiva) {
            return;
        }

        mudarEstado("contando");

        let restante = SEGUNDOS_CONTAGEM;

        contagemRotulo.textContent = "Prepare o sinal";
        contagemNumero.textContent = restante;
        container.classList.add("counting");
        contagemTela.hidden = false;

        definirMensagem(`Prepare o sinal. A gravação começa em ${restante}...`);

        intervaloContagem = setInterval(() => {

            restante--;

            if (restante <= 0) {
                encerrarContagem();
                comecarGravacao();
                return;
            }

            contagemNumero.textContent = restante;

        }, 1000);
    }

    function encerrarContagem() {

        clearInterval(intervaloContagem);
        intervaloContagem = null;

        container.classList.remove("counting");
        contagemTela.hidden = true;
    }

    function comecarGravacao() {

        quadros = [];
        quadrosComMao = 0;
        inicio = performance.now();
        ultimaMao = inicio;

        container.classList.add("recording");
        chipGravando.hidden = false;
        cronometro.textContent = "00:00";

        intervaloCronometro = setInterval(() => {
            cronometro.textContent = formatarTempo(performance.now() - inicio);
        }, 500);

        mudarEstado("gravando");

        definirMensagem(
            "Faça o sinal. A gravação termina sozinha quando você baixar as mãos."
        );
    }

    function pararGravacaoVisual() {

        clearInterval(intervaloCronometro);
        intervaloCronometro = null;

        container.classList.remove("recording");
        chipGravando.hidden = true;
    }

    // Chamada a cada quadro processado pelo MediaPipe
    function aoDetectar(resultado) {

        if (estado !== "gravando") {
            return;
        }

        const agora = performance.now();

        const maos = resultado.landmarks.slice(0, 2).map((pontos, indice) => {

            const coordenadas = [];

            for (const ponto of pontos) {
                coordenadas.push(
                    Number(ponto.x.toFixed(6)),
                    Number(ponto.y.toFixed(6)),
                    Number(ponto.z.toFixed(6))
                );
            }

            return {
                h: resultado.handedness?.[indice]?.[0]?.categoryName || "",
                p: coordenadas
            };
        });

        quadros.push({ t: Math.round(agora - inicio), n: maos.length, maos });

        if (maos.length > 0) {
            quadrosComMao++;
            ultimaMao = agora;
        }

        const semMao = agora - ultimaMao;

        const terminouGesto =
            quadrosComMao >= MIN_QUADROS_PARA_PARADA && semMao >= PARADA_SEM_MAO_MS;

        if (terminouGesto || agora - inicio >= DURACAO_MAXIMA_MS) {
            finalizar();
        }
    }

    async function finalizar() {

        if (estado === "contando") {
            cancelar("Reconhecimento cancelado.");
            return;
        }

        if (estado !== "gravando") {
            return;
        }

        pararGravacaoVisual();
        mudarEstado("analisando");
        definirMensagem("Analisando o sinal...");

        try {

            const { dados, info } = prepararAmostra(
                quadros,
                video.videoWidth,
                video.videoHeight
            );

            if (!dados || info.quadros_com_mao < MIN_QUADROS_COM_MAO) {

                mostrarFalha(
                    "Poucas mãos detectadas. Deixe as mãos bem visíveis " +
                    "durante todo o sinal e tente de novo."
                );

                return;
            }

            const probabilidades = await classificar(
                window.tf, modelo, dados, descricao.entrada
            );

            mostrarResultado(probabilidades);

        } catch (erro) {

            console.error("Reconhecimento:", erro);

            mostrarFalha("Não foi possível analisar o sinal: " + erro.message);

        } finally {

            mudarEstado("parado");
        }
    }

    function cancelar(texto) {

        encerrarContagem();
        pararGravacaoVisual();

        quadros = [];

        if (estado !== "parado") {
            mudarEstado("parado");
        }

        if (texto) {
            definirMensagem(texto);
        }
    }

    // -----------------------------------------------------
    // Resultado
    // -----------------------------------------------------

    function mostrarFalha(texto) {

        palavra.textContent = "Não foi possível reconhecer";
        palavra.classList.add("is-uncertain");
        barra.hidden = true;
        detalhe.textContent = texto;
        listaTop.replaceChildren();
        caixaResultadoVisivel(true);

        ultimaFala = "";
        definirMensagem(texto);
    }

    function mostrarResultado(probabilidades) {

        const ordenadas = probabilidades
            .map((p, i) => ({ p, i }))
            .sort((a, b) => b.p - a.p);

        const melhor = ordenadas[0];
        const rotulo = descricao.rotulos[melhor.i];
        const porcentagem = Math.round(melhor.p * 100);
        const confiante = melhor.p >= LIMIAR_CONFIANCA;

        palavra.classList.toggle("is-uncertain", !confiante);
        palavra.textContent = confiante ? rotulo : "Não tenho certeza";

        barra.hidden = false;
        barraPreenchida.style.width = `${porcentagem}%`;
        barra.setAttribute("aria-valuenow", porcentagem);

        detalhe.textContent = confiante
            ? `Confiança: ${porcentagem}%`
            : `Confiança baixa (${porcentagem}%). Tente de novo com as mãos ` +
              "bem visíveis e boa iluminação.";

        listaTop.replaceChildren(
            ...ordenadas.slice(0, 3).map(item => {
                const linha = document.createElement("li");
                linha.textContent =
                    `${descricao.rotulos[item.i]} · ${Math.round(item.p * 100)}%`;
                return linha;
            })
        );

        caixaResultadoVisivel(true);

        if (confiante) {

            ultimaFala = rotulo;

            definirMensagem(`Sinal reconhecido: ${rotulo}. Confiança ${porcentagem}%.`);

            if (caixaFala.checked) {
                falar(rotulo);
            }

        } else {

            ultimaFala = "";

            definirMensagem(
                `Não tenho certeza. O mais provável seria ${rotulo} (${porcentagem}%).`
            );
        }
    }

    // -----------------------------------------------------
    // Eventos e interface com o resto da página
    // -----------------------------------------------------

    botaoIniciar.addEventListener("click", iniciar);
    botaoParar.addEventListener("click", finalizar);

    botaoRepetir.addEventListener("click", () => {
        if (ultimaFala) {
            falar(ultimaFala);
        }
    });

    caixaFala.addEventListener("change", () => {
        try {
            localStorage.setItem(CHAVE_FALA, caixaFala.checked ? "1" : "0");
        } catch (erro) {
            // armazenamento indisponível: segue sem lembrar a escolha
        }
        if (!caixaFala.checked && window.speechSynthesis) {
            window.speechSynthesis.cancel();
        }
    });

    try {
        caixaFala.checked = localStorage.getItem(CHAVE_FALA) !== "0";
    } catch (erro) {
        // armazenamento indisponível
    }

    if (!falaDisponivel()) {
        caixaFala.checked = false;
        porId("recVoiceBox").hidden = true;
    }

    atualizarBotoes();

    return {

        prepararModelo,

        aoDetectar,

        // Verdadeiro enquanto contagem, gravação ou análise estão em andamento
        ocupado: () => estado !== "parado",

        // O resto da página informa se a câmera está ligada e se a coleta está ocupada
        sincronizar({ camera, coletaEmAndamento }) {

            const mudouCamera = cameraAtiva !== camera;

            cameraAtiva = camera;
            coletaOcupada = coletaEmAndamento;

            if (mudouCamera && !camera) {
                cancelar();
                definirMensagem("Ative a câmera para reconhecer sinais.");
            } else if (mudouCamera && camera && modelo) {
                definirMensagem("Câmera ativa. Clique em Reconhecer sinal.");
            }

            atualizarBotoes();
        },

        cancelar
    };
}
