import {
    FilesetResolver,
    HandLandmarker,
    DrawingUtils
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";

import {
    armazenamentoPersistente,
    salvarAmostra,
    listarAmostras,
    apagarAmostrasDoParticipante
} from "./armazenamento.js";

import { criarReconhecedor } from "./reconhecimento.js";

// ELEMENTOS DA CÂMERA
const video = document.getElementById("video");
const canvas = document.getElementById("outputCanvas");
const ctx = canvas.getContext("2d");

const cameraContainer = document.getElementById("cameraContainer");
const cameraStatus = document.getElementById("cameraStatus");
const cameraStatusText = document.getElementById("cameraStatusText");
const cameraMessage = document.getElementById("cameraMessage");

const handChip = document.getElementById("handChip");
const handChipText = document.getElementById("handChipText");
const recChip = document.getElementById("recChip");
const recTimer = document.getElementById("recTimer");
const signOverlay = document.getElementById("signOverlay");
const signOverlayText = document.getElementById("signOverlayText");
const countdownOverlay = document.getElementById("countdownOverlay");
const countdownLabel = document.getElementById("countdownLabel");
const countdownNumber = document.getElementById("countdownNumber");

const startCameraButton = document.getElementById("startCamera");
const stopCameraButton = document.getElementById("stopCamera");

// ELEMENTOS DA DETECÇÃO
const recognitionStatus = document.getElementById("recognitionStatus");
const handSummary = document.getElementById("handSummary");
const detectionBadge = document.getElementById("detectionBadge");
const resultTitle = document.getElementById("resultTitle");
const resultDescription = document.getElementById("resultDescription");
const resultIndicator = document.getElementById("resultIndicator");

// ELEMENTOS DA COLETA
const captureCard = document.querySelector(".capture-card");
const participantId = document.getElementById("participantId");
const signLabel = document.getElementById("signLabel");

const progressLabel = document.getElementById("progressLabel");
const progressTotal = document.getElementById("progressTotal");
const progressBar = document.getElementById("progressBar");
const progressFill = document.getElementById("progressFill");

const frameCounter = document.getElementById("frameCounter");
const emptyCounter = document.getElementById("emptyCounter");
const emptyBox = document.getElementById("emptyBox");

const reviewBox = document.getElementById("reviewBox");
const reviewTitle = document.getElementById("reviewTitle");
const reviewDetail = document.getElementById("reviewDetail");
const saveSampleButton = document.getElementById("saveSample");
const discardSampleButton = document.getElementById("discardSample");

const startCaptureButton = document.getElementById("startCapture");
const stopCaptureButton = document.getElementById("stopCapture");
const stopCaptureText = document.getElementById("stopCaptureText");
const downloadCsvButton = document.getElementById("downloadCsv");
const clearDataButton = document.getElementById("clearData");

const captureMessage = document.getElementById("captureMessage");

// ---------------------------------------------------------
// CONFIGURAÇÕES DA COLETA
// ---------------------------------------------------------

// Meta de amostras válidas por sinal (para cada participante)
const META_AMOSTRAS = 20;

// Segundos de contagem regressiva antes de gravar
const SEGUNDOS_CONTAGEM = 3;

// Critérios para considerar uma amostra válida
const MIN_QUADROS = 20;
const LIMITE_QUADROS_SEM_MAO = 0.2;

const CHAVE_PARTICIPANTE = "libras_participante";

// Reconhecimento do sinal (modelo treinado rodando no navegador)
const reconhecedor = criarReconhecedor(video, {
    aoMudarEstado: () => atualizarControles()
});

// CATEGORIAS AUTOMÁTICAS DOS SINAIS (preenchidas sozinhas no CSV)
const categoriasSinais = {
    "Medicamento": "farmacia",
    "Medicina": "farmacia",
    "Comprar": "farmacia",
    "Pagar": "farmacia",
    "Dinheiro": "farmacia",

    "Hospital": "saude",
    "Médico (doutor)": "saude",
    "Enfermeira": "saude",
    "Sangue": "saude",
    "Doente": "saude",
    "Tosse": "saude",
    "Dor de cabeça": "saude",
    "Dor de garganta": "saude",

    "Banana": "supermercado",
    "Batata": "supermercado",
    "Café": "supermercado",
    "Carne": "supermercado",
    "Leite": "supermercado",
    "Feijões": "supermercado",
    "Tomate": "supermercado"
};

// ---------------------------------------------------------
// ESTADO
// ---------------------------------------------------------

// MediaPipe
let cameraStream = null;
let handLandmarker = null;
let drawingUtils = null;
let animationFrameId = null;
let lastVideoTime = -1;

// Fluxo da coleta: "parado" → "contando" → "gravando" → "revisando" → "parado"
let estado = "parado";

let quadrosAtuais = [];
let framesSemMao = 0;
let inicioCaptura = null;
let amostraPendente = null;

let intervaloCronometro = null;
let intervaloContagem = null;

// Amostras já guardadas do participante atual
let contagens = {};        // sinal → quantidade de amostras válidas
let ultimoIndice = {};     // sinal → maior número de amostra já usado
let totalSalvas = 0;       // todas as amostras guardadas (válidas ou não)
let versaoCarga = 0;

// Interface
let ultimaQuantidadeMaos = -1;

// ---------------------------------------------------------
// AUXILIARES DE INTERFACE
// ---------------------------------------------------------

// Só escreve no DOM quando o texto muda (evita que leitores de tela
// anunciem a mesma mensagem 30 vezes por segundo).
function definirTexto(elemento, texto) {
    if (elemento.textContent !== texto) {
        elemento.textContent = texto;
    }
}

function definirStatusCamera(texto, ativa) {
    definirTexto(cameraStatusText, texto);
    cameraStatus.classList.toggle("active", ativa);
}

function formatarTempo(milissegundos) {
    const totalSegundos = Math.floor(milissegundos / 1000);
    const minutos = String(Math.floor(totalSegundos / 60)).padStart(2, "0");
    const segundos = String(totalSegundos % 60).padStart(2, "0");
    return `${minutos}:${segundos}`;
}

function atualizarCronometro() {
    recTimer.textContent = formatarTempo(performance.now() - inicioCaptura);
}

function proximaAmostra(sinal) {
    return (ultimoIndice[sinal] || 0) + 1;
}

// Liga e desliga botões e campos conforme o estado atual
function atualizarControles() {

    const camera = Boolean(cameraStream);
    const ocupado = estado !== "parado" || reconhecedor.ocupado();
    const emContagemOuGravacao =
        estado === "contando" || estado === "gravando";

    participantId.disabled = ocupado;
    signLabel.disabled = ocupado;

    startCaptureButton.disabled = !camera || ocupado;
    stopCaptureButton.disabled = !emContagemOuGravacao;

    stopCaptureText.textContent =
        estado === "contando" ? "Cancelar" : "Finalizar captura";

    downloadCsvButton.disabled = totalSalvas === 0;
    clearDataButton.disabled = totalSalvas === 0 || ocupado;

    reviewBox.hidden = estado !== "revisando";

    reconhecedor.sincronizar({
        camera,
        coletaEmAndamento: estado !== "parado"
    });
}

function atualizarQuadrosSemMao() {

    emptyCounter.textContent = framesSemMao;

    const total = quadrosAtuais.length;

    const muitos = total >= 10 &&
        framesSemMao / total > LIMITE_QUADROS_SEM_MAO;

    emptyBox.classList.toggle("has-warning", muitos);
}

function zerarContadoresDeQuadros() {
    quadrosAtuais = [];
    framesSemMao = 0;
    frameCounter.textContent = "0";
    atualizarQuadrosSemMao();
}

// ---------------------------------------------------------
// PROGRESSO POR SINAL
// ---------------------------------------------------------

function atualizarProgresso() {

    const sinais = [...signLabel.options];

    let totalValidas = 0;

    for (const opcao of sinais) {

        const quantidade = contagens[opcao.value] || 0;

        totalValidas += Math.min(quantidade, META_AMOSTRAS);

        opcao.textContent = quantidade >= META_AMOSTRAS
            ? `${opcao.value} · ✓ ${quantidade}/${META_AMOSTRAS}`
            : `${opcao.value} · ${quantidade}/${META_AMOSTRAS}`;
    }

    const atual = contagens[signLabel.value] || 0;
    const porcentagem = Math.min(100, (atual / META_AMOSTRAS) * 100);

    progressLabel.textContent =
        `${atual} de ${META_AMOSTRAS} amostras deste sinal`;

    progressTotal.textContent =
        `Total: ${totalValidas}/${sinais.length * META_AMOSTRAS}`;

    progressFill.style.width = porcentagem + "%";
    progressFill.classList.toggle("is-complete", atual >= META_AMOSTRAS);

    progressBar.setAttribute("aria-valuenow", Math.min(atual, META_AMOSTRAS));
}

async function recarregarContagens() {

    const versao = ++versaoCarga;
    const id = obterIdParticipante();

    const novasContagens = {};
    const novosIndices = {};
    let novoTotal = 0;

    if (id) {

        const amostras = await listarAmostras(id);

        for (const amostra of amostras) {

            novoTotal++;

            novosIndices[amostra.label] = Math.max(
                novosIndices[amostra.label] || 0,
                amostra.sample_index
            );

            if (amostra.valid) {
                novasContagens[amostra.label] =
                    (novasContagens[amostra.label] || 0) + 1;
            }
        }
    }

    // Ignora respostas antigas se o ID mudou no meio do caminho
    if (versao !== versaoCarga) {
        return;
    }

    contagens = novasContagens;
    ultimoIndice = novosIndices;
    totalSalvas = novoTotal;

    atualizarProgresso();
    atualizarControles();
}

// ---------------------------------------------------------
// MÃOS DETECTADAS
// ---------------------------------------------------------

// Atualiza textos e indicadores quando a quantidade de mãos muda
function atualizarInterfaceMaos(quantidade) {

    if (quantidade === ultimaQuantidadeMaos) {
        return;
    }

    ultimaQuantidadeMaos = quantidade;

    handChip.classList.toggle("has-hands", quantidade > 0);

    if (quantidade === 0) {

        handChipText.textContent = "Nenhuma mão";
        recognitionStatus.textContent = "Detecção ativa";
        handSummary.textContent = "Nenhuma mão detectada";
        detectionBadge.textContent = "Procurando";
        detectionBadge.classList.remove("is-active", "is-error");

        cameraMessage.textContent =
            "Posicione suas mãos dentro da área da câmera.";

        resultTitle.textContent = "Aguardando sinal...";

        resultDescription.textContent =
            "A câmera está ativa. Apresente um sinal com as mãos " +
            "visíveis ou use o painel Reconhecer sinal.";

        resultIndicator.classList.remove("active");

        return;
    }

    const textoMaos = quantidade === 1
        ? "1 mão detectada"
        : quantidade + " mãos detectadas";

    handChipText.textContent = quantidade === 1 ? "1 mão" : quantidade + " mãos";
    recognitionStatus.textContent = "Detecção ativa";
    handSummary.textContent = textoMaos;
    detectionBadge.textContent = "Detectando";
    detectionBadge.classList.add("is-active");
    detectionBadge.classList.remove("is-error");

    cameraMessage.textContent =
        "Mãos detectadas! Acompanhando os pontos em tempo real.";

    resultTitle.textContent = "Mãos detectadas";

    resultDescription.textContent =
        "O MediaPipe identificou " + quantidade +
        (quantidade === 1 ? " mão na imagem." : " mãos na imagem.") +
        " Use o painel Reconhecer sinal para identificar o sinal.";

    resultIndicator.classList.add("active");
}

// INICIALIZAR MEDIAPIPE
async function inicializarMediaPipe() {

    if (handLandmarker) {
        return;
    }

    cameraMessage.textContent =
        "Carregando o sistema de detecção de mãos...";

    const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
    );

    handLandmarker = await HandLandmarker.createFromOptions(vision, {

        baseOptions: {
            modelAssetPath:
                "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",

            delegate: "GPU"
        },

        runningMode: "VIDEO",
        numHands: 2,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5
    });

    drawingUtils = new DrawingUtils(ctx);

    console.log("MediaPipe inicializado com sucesso!");
}

// ---------------------------------------------------------
// CÂMERA
// ---------------------------------------------------------

async function ativarCamera() {

    try {

        startCameraButton.disabled = true;

        await inicializarMediaPipe();

        cameraMessage.textContent =
            "Solicitando acesso à câmera...";

        cameraStream = await navigator.mediaDevices.getUserMedia({

            video: {
                facingMode: "user",
                width: { ideal: 1280 },
                height: { ideal: 720 }
            },

            audio: false
        });

        video.srcObject = cameraStream;

        await video.play();

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;

        cameraContainer.classList.add("video-active");

        definirStatusCamera("Câmera ativa", true);

        cameraMessage.textContent =
            "Câmera ativa! Posicione suas mãos diante dela.";

        recognitionStatus.textContent = "Detecção ativa";
        handSummary.textContent = "Procurando mãos...";
        detectionBadge.textContent = "Ativa";
        detectionBadge.classList.add("is-active");
        detectionBadge.classList.remove("is-error");

        ultimaQuantidadeMaos = -1;
        handChipText.textContent = "Procurando...";
        handChip.classList.remove("has-hands");

        resultTitle.textContent = "Aguardando sinal...";

        resultDescription.textContent =
            "As mãos são detectadas em tempo real. " +
            "Use o painel Reconhecer sinal para identificar a palavra.";

        resultIndicator.classList.add("active");

        stopCameraButton.disabled = false;

        lastVideoTime = -1;

        atualizarControles();

        detectarMaos();

        // Carrega o modelo de reconhecimento em segundo plano
        reconhecedor.prepararModelo();

    } catch (erro) {

        console.error("Erro ao iniciar:", erro);

        cameraMessage.textContent =
            "Não foi possível iniciar: " + obterMensagemErro(erro);

        if (cameraStream) {
            cameraStream.getTracks().forEach(track => track.stop());
            cameraStream = null;
        }

        video.srcObject = null;

        startCameraButton.disabled = false;
        stopCameraButton.disabled = true;

        detectionBadge.textContent = "Indisponível";
        detectionBadge.classList.remove("is-active");
        detectionBadge.classList.add("is-error");
        recognitionStatus.textContent = "Erro ao iniciar detecção";

        atualizarControles();
    }
}

// DETECTAR MÃOS EM TEMPO REAL
function detectarMaos() {

    if (!cameraStream) {
        return;
    }

    if (!handLandmarker || video.readyState < 2) {
        animationFrameId = requestAnimationFrame(detectarMaos);
        return;
    }

    if (video.currentTime !== lastVideoTime) {

        lastVideoTime = video.currentTime;

        const resultado = handLandmarker.detectForVideo(
            video,
            performance.now()
        );

        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const quantidadeMaos = resultado.landmarks.length;

        // DESENHAR PONTOS E CONEXÕES
        for (const landmarks of resultado.landmarks) {

            drawingUtils.drawConnectors(
                landmarks,
                HandLandmarker.HAND_CONNECTIONS,
                {
                    color: "#168653",
                    lineWidth: 4
                }
            );

            drawingUtils.drawLandmarks(
                landmarks,
                {
                    color: "#ffffff",
                    fillColor: "#168653",
                    lineWidth: 2,
                    radius: 5
                }
            );
        }

        // ATUALIZAR INTERFACE (somente quando a quantidade de mãos muda)
        atualizarInterfaceMaos(quantidadeMaos);

        // REGISTRAR QUADRO SE ESTIVER GRAVANDO
        if (estado === "gravando") {
            registrarQuadro(resultado);
        }

        // REGISTRAR QUADRO SE ESTIVER RECONHECENDO UM SINAL
        reconhecedor.aoDetectar(resultado);
    }

    animationFrameId = requestAnimationFrame(detectarMaos);
}

function desativarCamera() {

    if (estado === "contando") {
        cancelarContagem();
    }

    // Se estiver gravando, a amostra vai para revisão (não se perde)
    if (estado === "gravando") {
        finalizarCaptura();
    }

    if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
    }

    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
    }

    video.srcObject = null;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    cameraContainer.classList.remove("video-active");

    definirStatusCamera("Câmera desligada", false);

    cameraMessage.textContent =
        "A câmera foi desativada.";

    recognitionStatus.textContent =
        "Detecção não iniciada";

    handSummary.textContent =
        "Nenhuma mão detectada";

    detectionBadge.textContent =
        "Aguardando";
    detectionBadge.classList.remove("is-active", "is-error");

    ultimaQuantidadeMaos = -1;
    handChipText.textContent = "0 mãos";
    handChip.classList.remove("has-hands");

    resultTitle.textContent =
        "Aguardando sinal...";

    resultDescription.textContent =
        "Ative a câmera e apresente suas mãos para iniciar a detecção.";

    resultIndicator.classList.remove("active");

    startCameraButton.disabled = false;
    stopCameraButton.disabled = true;

    if (estado === "parado") {
        captureMessage.textContent = totalSalvas > 0
            ? "Dados preservados. Você ainda pode baixar o CSV."
            : "Ative a câmera para iniciar a coleta.";
    }

    atualizarControles();
}

// ---------------------------------------------------------
// ID DO PARTICIPANTE
// ---------------------------------------------------------

// Apenas letras, números, _ e -
function obterIdParticipante() {
    return participantId.value
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, "");
}

function salvarParticipante() {
    try {
        localStorage.setItem(CHAVE_PARTICIPANTE, participantId.value.trim());
    } catch (erro) {
        // armazenamento indisponível: segue sem lembrar o ID
    }
}

function restaurarParticipante() {
    try {
        participantId.value =
            localStorage.getItem(CHAVE_PARTICIPANTE) || "";
    } catch (erro) {
        // armazenamento indisponível
    }
}

// ---------------------------------------------------------
// FLUXO DA COLETA
// ---------------------------------------------------------

// 1) Valida os campos e começa a contagem regressiva
function iniciarCaptura() {

    if (!cameraStream) {

        captureMessage.textContent =
            "Ative a câmera antes de iniciar a captura.";

        return;
    }

    if (!signLabel.value) {

        captureMessage.textContent =
            "Selecione um sinal antes de iniciar.";

        return;
    }

    if (!obterIdParticipante()) {

        participantId.classList.add("is-invalid");
        participantId.focus();

        captureMessage.textContent =
            "Informe o ID do participante antes de iniciar.";

        return;
    }

    participantId.classList.remove("is-invalid");

    iniciarContagem();
}

function iniciarContagem() {

    estado = "contando";

    let restante = SEGUNDOS_CONTAGEM;

    countdownLabel.textContent = `Prepare o sinal: ${signLabel.value}`;
    countdownNumber.textContent = restante;
    cameraContainer.classList.add("counting");
    countdownOverlay.hidden = false;

    captureMessage.textContent =
        `Prepare o sinal "${signLabel.value}". A gravação começa em ${restante}...`;

    atualizarControles();

    intervaloContagem = setInterval(() => {

        restante--;

        if (restante <= 0) {
            encerrarContagem();
            comecarGravacao();
            return;
        }

        countdownNumber.textContent = restante;

    }, 1000);
}

function encerrarContagem() {

    clearInterval(intervaloContagem);
    intervaloContagem = null;

    cameraContainer.classList.remove("counting");
    countdownOverlay.hidden = true;
}

function cancelarContagem() {

    encerrarContagem();

    estado = "parado";

    captureMessage.textContent = "Contagem cancelada.";

    atualizarControles();
}

// 2) Grava os quadros
function comecarGravacao() {

    estado = "gravando";

    zerarContadoresDeQuadros();

    inicioCaptura = performance.now();

    cameraContainer.classList.add("recording");
    captureCard.classList.add("is-recording");
    recChip.hidden = false;
    signOverlay.hidden = false;

    signOverlayText.textContent =
        `${signLabel.value} · amostra ${proximaAmostra(signLabel.value)}`;

    atualizarCronometro();
    intervaloCronometro = setInterval(atualizarCronometro, 500);

    captureMessage.textContent =
        `Gravando o sinal "${signLabel.value}". ` +
        "Clique em Finalizar quando terminar.";

    atualizarControles();
}

// REGISTRAR OS PONTOS DE UM QUADRO
function registrarQuadro(resultado) {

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

    quadrosAtuais.push({
        t: Math.round(performance.now() - inicioCaptura),
        n: maos.length,
        maos
    });

    if (maos.length === 0) {
        framesSemMao++;
    }

    frameCounter.textContent = quadrosAtuais.length;
    atualizarQuadrosSemMao();
}

// 3) Finaliza a gravação e abre a revisão da amostra
function finalizarCaptura() {

    // Durante a contagem, o botão funciona como "Cancelar"
    if (estado === "contando") {
        cancelarContagem();
        return;
    }

    if (estado !== "gravando") {
        return;
    }

    const duracao = Math.round(performance.now() - inicioCaptura);

    estado = "revisando";

    clearInterval(intervaloCronometro);
    intervaloCronometro = null;
    cameraContainer.classList.remove("recording");
    captureCard.classList.remove("is-recording");
    recChip.hidden = true;
    signOverlay.hidden = true;

    amostraPendente = montarAmostra(duracao);

    mostrarRevisao(amostraPendente);

    atualizarControles();
}

// Monta a amostra e aplica os critérios de validação
function montarAmostra(duracao) {

    const sinal = signLabel.value;
    const participante = obterIdParticipante();
    const indice = proximaAmostra(sinal);

    const total = quadrosAtuais.length;
    const proporcaoSemMao = total > 0 ? framesSemMao / total : 1;

    const motivos = [];

    if (total < MIN_QUADROS) {
        motivos.push(`poucos quadros (${total}, mínimo ${MIN_QUADROS})`);
    }

    if (proporcaoSemMao > LIMITE_QUADROS_SEM_MAO) {
        motivos.push(
            `${Math.round(proporcaoSemMao * 100)}% dos quadros sem mão`
        );
    }

    return {
        id: `${participante}__${sinal}__${Date.now()}`,
        participant_id: participante,
        label: sinal,
        category: categoriasSinais[sinal] || "outros",
        sample_index: indice,
        recorded_at: new Date().toISOString(),
        duration_ms: duracao,
        video_width: video.videoWidth,
        video_height: video.videoHeight,
        valid: motivos.length === 0,
        motivos,
        frames_sem_mao: framesSemMao,
        quadros: quadrosAtuais
    };
}

function mostrarRevisao(amostra) {

    const total = amostra.quadros.length;

    const porcentagem = total > 0
        ? Math.round((amostra.frames_sem_mao / total) * 100)
        : 100;

    const segundos = (amostra.duration_ms / 1000)
        .toFixed(1)
        .replace(".", ",");

    reviewBox.classList.toggle("is-invalid", !amostra.valid);

    reviewTitle.textContent = amostra.valid
        ? `Amostra ${amostra.sample_index} de "${amostra.label}" pronta`
        : "Amostra com problema";

    reviewDetail.textContent =
        `${total} quadros · ${porcentagem}% sem mão · ${segundos} s` +
        (amostra.valid ? "" : ` — ${amostra.motivos.join("; ")}`);

    saveSampleButton.textContent = amostra.valid
        ? "Guardar amostra"
        : "Guardar mesmo assim";

    saveSampleButton.classList.remove("btn-primary", "btn-secondary");
    saveSampleButton.classList.add(
        amostra.valid ? "btn-primary" : "btn-secondary"
    );

    discardSampleButton.classList.remove("btn-secondary", "btn-danger");
    discardSampleButton.classList.add(
        amostra.valid ? "btn-secondary" : "btn-danger"
    );

    captureMessage.textContent = amostra.valid
        ? "Confira a amostra e escolha: guardar ou descartar."
        : "Recomendamos descartar esta amostra e gravar de novo.";
}

// 4a) Guardar a amostra no navegador
async function guardarAmostra() {

    if (estado !== "revisando" || !amostraPendente) {
        return;
    }

    const amostra = amostraPendente;

    saveSampleButton.disabled = true;

    try {

        await salvarAmostra(amostra);

    } catch (erro) {

        console.error("Erro ao guardar amostra:", erro);

        captureMessage.textContent =
            "Não foi possível guardar a amostra. Tente de novo.";

        saveSampleButton.disabled = false;

        return;
    }

    saveSampleButton.disabled = false;

    totalSalvas++;
    ultimoIndice[amostra.label] = amostra.sample_index;

    if (amostra.valid) {
        contagens[amostra.label] = (contagens[amostra.label] || 0) + 1;
    }

    amostraPendente = null;
    estado = "parado";

    zerarContadoresDeQuadros();
    atualizarProgresso();
    atualizarControles();

    const atual = contagens[amostra.label] || 0;

    let mensagem;

    if (!amostra.valid) {
        mensagem = "Amostra guardada com aviso (não conta no progresso).";
    } else if (atual === META_AMOSTRAS) {
        mensagem =
            `Sinal "${amostra.label}" completo (${atual}/${META_AMOSTRAS})! ` +
            "Escolha o próximo sinal.";
    } else {
        mensagem =
            `Amostra guardada: ${atual} de ${META_AMOSTRAS} ` +
            `de "${amostra.label}".`;
    }

    if (!armazenamentoPersistente()) {
        mensagem +=
            " Atenção: o navegador não permite guardar dados; " +
            "baixe o CSV antes de fechar a página.";
    }

    captureMessage.textContent = mensagem;
}

// 4b) Descartar a amostra
function descartarAmostra() {

    if (estado !== "revisando") {
        return;
    }

    amostraPendente = null;
    estado = "parado";

    zerarContadoresDeQuadros();
    atualizarControles();

    captureMessage.textContent =
        "Amostra descartada. Você pode gravar de novo.";
}

// ---------------------------------------------------------
// CSV
// ---------------------------------------------------------

function obterColunasCSV() {

    const colunas = [
        "sample_id",
        "participant_id",
        "label",
        "category",
        "sample_index",
        "recorded_at",
        "valid",
        "video_width",
        "video_height",
        "frame",
        "timestamp_ms",
        "hand_count"
    ];

    for (let mao = 1; mao <= 2; mao++) {

        colunas.push(`hand_${mao}_handedness`);

        for (let ponto = 0; ponto < 21; ponto++) {

            colunas.push(`hand_${mao}_landmark_${ponto}_x`);
            colunas.push(`hand_${mao}_landmark_${ponto}_y`);
            colunas.push(`hand_${mao}_landmark_${ponto}_z`);
        }
    }

    return colunas;
}

function criarSlug(texto) {
    return texto
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .toLowerCase();
}

function idDaAmostra(amostra) {
    return `${amostra.participant_id}_${criarSlug(amostra.label)}_` +
        String(amostra.sample_index).padStart(3, "0");
}

// Uma linha do CSV por quadro
function linhasDaAmostra(amostra) {

    const sampleId = idDaAmostra(amostra);

    return amostra.quadros.map((quadro, posicao) => {

        const linha = [
            sampleId,
            amostra.participant_id,
            amostra.label,
            amostra.category,
            amostra.sample_index,
            amostra.recorded_at,
            amostra.valid ? 1 : 0,
            amostra.video_width,
            amostra.video_height,
            posicao + 1,
            quadro.t,
            quadro.n
        ];

        for (let mao = 0; mao < 2; mao++) {

            const dados = quadro.maos[mao];

            linha.push(dados ? dados.h : "");

            for (let i = 0; i < 63; i++) {
                linha.push(dados ? dados.p[i] : "");
            }
        }

        return linha;
    });
}

function escaparCSV(valor) {

    if (valor === null || valor === undefined) {
        return "";
    }

    return `"${String(valor).replace(/"/g, '""')}"`;
}

function dataParaNomeDeArquivo() {

    const agora = new Date();

    const parte = numero => String(numero).padStart(2, "0");

    return `${agora.getFullYear()}${parte(agora.getMonth() + 1)}` +
        `${parte(agora.getDate())}-${parte(agora.getHours())}` +
        `${parte(agora.getMinutes())}`;
}

// Baixa TODAS as amostras guardadas do participante em um único CSV
async function baixarCSV() {

    const id = obterIdParticipante();

    if (!id) {

        captureMessage.textContent =
            "Informe o ID do participante para baixar os dados.";

        return;
    }

    const amostras = await listarAmostras(id);

    if (amostras.length === 0) {

        captureMessage.textContent =
            "Não existem amostras guardadas para exportar.";

        return;
    }

    amostras.sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));

    const linhas = [
        obterColunasCSV().map(escaparCSV).join(";")
    ];

    for (const amostra of amostras) {
        for (const linha of linhasDaAmostra(amostra)) {
            linhas.push(linha.map(escaparCSV).join(";"));
        }
    }

    const arquivo = new Blob(
        ["\uFEFF" + linhas.join("\r\n")],
        { type: "text/csv;charset=utf-8;" }
    );

    const url = URL.createObjectURL(arquivo);

    const link = document.createElement("a");

    link.href = url;
    link.download = `libras_${id}_${dataParaNomeDeArquivo()}.csv`;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setTimeout(() => URL.revokeObjectURL(url), 1000);

    const validas = amostras.filter(amostra => amostra.valid).length;

    captureMessage.textContent =
        `CSV baixado: ${amostras.length} amostras ` +
        `(${validas} válidas) do participante ${id}.`;
}

async function apagarDados() {

    const id = obterIdParticipante();

    if (!id || totalSalvas === 0) {
        return;
    }

    const confirmado = window.confirm(
        `Apagar as ${totalSalvas} amostras salvas do participante ${id}?\n\n` +
        "Baixe o CSV antes, se ainda não baixou. " +
        "Esta ação não pode ser desfeita."
    );

    if (!confirmado) {
        return;
    }

    await apagarAmostrasDoParticipante(id);

    await recarregarContagens();

    captureMessage.textContent =
        `Dados do participante ${id} apagados.`;
}

// ---------------------------------------------------------
// ERROS
// ---------------------------------------------------------

function obterMensagemErro(erro) {

    switch (erro.name) {

        case "NotAllowedError":
            return "Acesso à câmera negado. Permita o acesso no navegador.";

        case "NotFoundError":
            return "Nenhuma câmera foi encontrada.";

        case "NotReadableError":
            return "A câmera está sendo utilizada por outro aplicativo.";

        case "SecurityError":
            return "O navegador bloqueou o acesso à câmera.";

        default:
            return erro.message || "Ocorreu um erro inesperado.";
    }
}

// ---------------------------------------------------------
// EVENTOS
// ---------------------------------------------------------

startCameraButton.addEventListener("click", ativarCamera);
stopCameraButton.addEventListener("click", desativarCamera);

startCaptureButton.addEventListener("click", iniciarCaptura);
stopCaptureButton.addEventListener("click", finalizarCaptura);

saveSampleButton.addEventListener("click", guardarAmostra);
discardSampleButton.addEventListener("click", descartarAmostra);

downloadCsvButton.addEventListener("click", baixarCSV);
clearDataButton.addEventListener("click", apagarDados);

signLabel.addEventListener("change", atualizarProgresso);

let temporizadorParticipante = null;

participantId.addEventListener("input", () => {

    participantId.value =
        participantId.value.replace(/[^a-zA-Z0-9_-]/g, "");

    participantId.classList.remove("is-invalid");

    salvarParticipante();

    clearTimeout(temporizadorParticipante);
    temporizadorParticipante = setTimeout(recarregarContagens, 250);
});

// Evita perder uma gravação ou amostra ainda não guardada
window.addEventListener("beforeunload", evento => {

    if (estado !== "parado") {
        evento.preventDefault();
        evento.returnValue = "";
    }
});

// LIBERAR CÂMERA AO SAIR DA PÁGINA
window.addEventListener("pagehide", () => {

    clearInterval(intervaloCronometro);
    clearInterval(intervaloContagem);

    if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
    }

    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
    }
});

// INÍCIO
restaurarParticipante();
atualizarProgresso();
atualizarControles();
recarregarContagens();
