import {
    FilesetResolver,
    HandLandmarker,
    DrawingUtils
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";

// ELEMENTOS DA CÂMERA
const video = document.getElementById("video");
const canvas = document.getElementById("outputCanvas");
const ctx = canvas.getContext("2d");

const cameraContainer = document.getElementById("cameraContainer");
const cameraStatus = document.getElementById("cameraStatus");
const cameraStatusText = document.getElementById("cameraStatusText");
const cameraMessage = document.getElementById("cameraMessage");

// ELEMENTOS DE APOIO VISUAL (sobreposições e cartão de coleta)
const handChip = document.getElementById("handChip");
const handChipText = document.getElementById("handChipText");
const recChip = document.getElementById("recChip");
const recTimer = document.getElementById("recTimer");
const signOverlay = document.getElementById("signOverlay");
const signOverlayText = document.getElementById("signOverlayText");
const categoryHint = document.getElementById("categoryHint");
const captureCard = document.querySelector(".capture-card");
const participantId = document.getElementById("participantId");
const countdownOverlay = document.getElementById("countdownOverlay");
const countdownNumber = document.getElementById("countdownNumber");
const emptyCounter = document.getElementById("emptyCounter");
const emptyBox = document.getElementById("emptyBox");
const stopCaptureText = document.getElementById("stopCaptureText");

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
const signLabel = document.getElementById("signLabel");

const startCaptureButton = document.getElementById("startCapture");
const stopCaptureButton = document.getElementById("stopCapture");
const downloadCsvButton = document.getElementById("downloadCsv");

const captureMessage = document.getElementById("captureMessage");
const frameCounter = document.getElementById("frameCounter");

// CATEGORIAS AUTOMÁTICAS DOS SINAIS
// A categoria não precisa ser escolhida na interface.
// Ela será preenchida automaticamente no CSV.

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

// NOMES AMIGÁVEIS DAS CATEGORIAS (apenas para exibir na interface)
const nomesCategorias = {
    farmacia: "Farmácia e medicamentos",
    saude: "Unidade de saúde",
    supermercado: "Supermercado"
};

// VARIÁVEIS DO MEDIAPIPE
let cameraStream = null;
let handLandmarker = null;
let drawingUtils = null;
let animationFrameId = null;
let lastVideoTime = -1;

// VARIÁVEIS DA CAPTURA
let capturaAtiva = false;
let dadosCapturados = [];
let inicioCaptura = null;
let identificadorCaptura = null;
let intervaloCronometro = null;
let contagemAtiva = false;
let intervaloContagem = null;
let framesSemMao = 0;

// Segundos de contagem regressiva antes de gravar
const SEGUNDOS_CONTAGEM = 3;

// Acima dessa proporção de quadros sem mão, a interface avisa
const LIMITE_QUADROS_SEM_MAO = 0.2;

const CHAVE_PARTICIPANTE = "libras_participante";

// VARIÁVEIS DA INTERFACE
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

function atualizarCategoria() {
    const categoria = categoriasSinais[signLabel.value];
    categoryHint.textContent = nomesCategorias[categoria] || "Outros";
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

function atualizarQuadrosSemMao() {

    emptyCounter.textContent = framesSemMao;

    const total = dadosCapturados.length;

    const muitos = total >= 10 &&
        framesSemMao / total > LIMITE_QUADROS_SEM_MAO;

    emptyBox.classList.toggle("has-warning", muitos);
}

function atualizarCronometro() {
    recTimer.textContent = formatarTempo(performance.now() - inicioCaptura);
}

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
            "A câmera está ativa. Apresente um sinal " +
            "com as mãos visíveis para iniciar a detecção.";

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
        " A classificação do sinal ainda não está integrada.";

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

// ATIVAR CÂMERA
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
            "As mãos serão detectadas em tempo real. " +
            "A classificação automática da palavra ainda será integrada.";

        resultIndicator.classList.add("active");

        stopCameraButton.disabled = false;
        startCaptureButton.disabled = false;

        lastVideoTime = -1;

        detectarMaos();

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
        startCaptureButton.disabled = true;

        detectionBadge.textContent = "Indisponível";
        detectionBadge.classList.remove("is-active");
        detectionBadge.classList.add("is-error");
        recognitionStatus.textContent = "Erro ao iniciar detecção";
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

        // REGISTRAR QUADRO SE A CAPTURA ESTIVER ATIVA
        if (capturaAtiva) {
            registrarQuadro(resultado);
        }
    }

    animationFrameId = requestAnimationFrame(detectarMaos);
}

// ID DO PARTICIPANTE (apenas letras, números, _ e -)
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

// INICIAR CAPTURA: valida os campos e começa a contagem regressiva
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

    contagemAtiva = true;

    let restante = SEGUNDOS_CONTAGEM;

    signLabel.disabled = true;
    participantId.disabled = true;

    startCaptureButton.disabled = true;
    stopCaptureButton.disabled = false;
    downloadCsvButton.disabled = true;
    stopCaptureText.textContent = "Cancelar";

    countdownNumber.textContent = restante;
    cameraContainer.classList.add("counting");
    countdownOverlay.hidden = false;

    captureMessage.textContent =
        `Prepare o sinal "${signLabel.value}". A gravação começa em ${restante}...`;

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
    contagemAtiva = false;

    cameraContainer.classList.remove("counting");
    countdownOverlay.hidden = true;
    stopCaptureText.textContent = "Finalizar captura";
}

function cancelarContagem() {

    encerrarContagem();

    signLabel.disabled = false;
    participantId.disabled = false;

    startCaptureButton.disabled = !cameraStream;
    stopCaptureButton.disabled = true;
    downloadCsvButton.disabled = dadosCapturados.length === 0;

    captureMessage.textContent = "Contagem cancelada.";
}

// COMEÇAR A GRAVAR (depois da contagem)
function comecarGravacao() {

    dadosCapturados = [];
    framesSemMao = 0;
    atualizarQuadrosSemMao();

    inicioCaptura = performance.now();

    identificadorCaptura = `captura_${Date.now()}`;

    capturaAtiva = true;

    frameCounter.textContent = "0";

    signLabel.disabled = true;
    participantId.disabled = true;

    startCaptureButton.disabled = true;
    stopCaptureButton.disabled = false;
    downloadCsvButton.disabled = true;

    // INDICADORES VISUAIS DE GRAVAÇÃO
    cameraContainer.classList.add("recording");
    captureCard.classList.add("is-recording");
    recChip.hidden = false;
    signOverlay.hidden = false;
    signOverlayText.textContent = signLabel.value;
    atualizarCronometro();
    intervaloCronometro = setInterval(atualizarCronometro, 500);

    captureMessage.textContent =
        `Capturando o sinal: ${signLabel.value}.`;

    console.log("Captura iniciada:", signLabel.value);
}

// COLUNAS DO CSV
function obterColunasCSV() {

    const colunas = [
        "capture_id",
        "participant_id",
        "label",
        "category",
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

// REGISTRAR OS PONTOS DE UM QUADRO
function registrarQuadro(resultado) {

    const numeroQuadro = dadosCapturados.length + 1;

    const tempoDecorrido = Math.round(
        performance.now() - inicioCaptura
    );

    const sinalSelecionado = signLabel.value;

    const quadro = {

        capture_id: identificadorCaptura,
        participant_id: obterIdParticipante(),
        label: sinalSelecionado,
        category: categoriasSinais[sinalSelecionado] || "outros",
        frame: numeroQuadro,
        timestamp_ms: tempoDecorrido,
        hand_count: resultado.landmarks.length
    };

    // REGISTRAR AS DUAS MÃOS
    for (let mao = 0; mao < 2; mao++) {

        const prefixo = `hand_${mao + 1}`;
        const landmarks = resultado.landmarks[mao];

        const handedness =
            resultado.handedness?.[mao]?.[0]?.categoryName || "";

        quadro[`${prefixo}_handedness`] = handedness;

        // REGISTRAR OS 21 PONTOS
        for (let ponto = 0; ponto < 21; ponto++) {

            const coordenada = landmarks?.[ponto];

            quadro[`${prefixo}_landmark_${ponto}_x`] =
                coordenada ? coordenada.x : "";

            quadro[`${prefixo}_landmark_${ponto}_y`] =
                coordenada ? coordenada.y : "";

            quadro[`${prefixo}_landmark_${ponto}_z`] =
                coordenada ? coordenada.z : "";
        }
    }

    dadosCapturados.push(quadro);

    if (resultado.landmarks.length === 0) {
        framesSemMao++;
    }

    frameCounter.textContent = dadosCapturados.length;
    atualizarQuadrosSemMao();
}

// FINALIZAR CAPTURA
function finalizarCaptura() {

    // Durante a contagem, o botão funciona como "Cancelar"
    if (contagemAtiva) {
        cancelarContagem();
        return;
    }

    if (!capturaAtiva) {
        return;
    }

    capturaAtiva = false;

    // REMOVER INDICADORES DE GRAVAÇÃO
    clearInterval(intervaloCronometro);
    intervaloCronometro = null;
    cameraContainer.classList.remove("recording");
    captureCard.classList.remove("is-recording");
    recChip.hidden = true;
    signOverlay.hidden = true;

    signLabel.disabled = false;
    participantId.disabled = false;

    startCaptureButton.disabled = !cameraStream;
    stopCaptureButton.disabled = true;

    downloadCsvButton.disabled =
        dadosCapturados.length === 0;

    captureMessage.textContent =
        `Captura de "${signLabel.value}" finalizada! ` +
        `${dadosCapturados.length} quadros registrados.`;

    if (framesSemMao > 0) {

        const porcentagem = Math.round(
            (framesSemMao / dadosCapturados.length) * 100
        );

        captureMessage.textContent +=
            ` Atenção: ${framesSemMao} quadros (${porcentagem}%) ` +
            "estavam sem mão detectada.";

        if (porcentagem >= LIMITE_QUADROS_SEM_MAO * 100) {
            captureMessage.textContent +=
                " Considere gravar de novo.";
        }
    }

    console.log(
        "Captura finalizada. Quadros registrados:",
        dadosCapturados.length
    );
}

// ESCAPAR VALORES DO CSV
function escaparCSV(valor) {

    if (valor === null || valor === undefined) {
        return "";
    }

    const texto = String(valor);

    return `"${texto.replace(/"/g, '""')}"`;
}

// BAIXAR CSV
function baixarCSV() {

    if (dadosCapturados.length === 0) {

        captureMessage.textContent =
            "Não existem dados para exportar.";

        return;
    }

    const colunas = obterColunasCSV();

    const linhas = [
        colunas.map(escaparCSV).join(";")
    ];

    for (const quadro of dadosCapturados) {

        const linha = colunas.map(coluna => {
            return escaparCSV(quadro[coluna]);
        }).join(";");

        linhas.push(linha);
    }

    const conteudoCSV =
        "\uFEFF" + linhas.join("\r\n");

    const arquivo = new Blob(
        [conteudoCSV],
        { type: "text/csv;charset=utf-8;" }
    );

    const url = URL.createObjectURL(arquivo);

    const link = document.createElement("a");

    link.href = url;

    const nomeSinal = signLabel.value
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9_-]/g, "_");

    const idArquivo = obterIdParticipante() || "sem_id";

    link.download =
        `libras_${idArquivo}_${nomeSinal}_${Date.now()}.csv`;

    document.body.appendChild(link);

    link.click();

    document.body.removeChild(link);

    setTimeout(() => URL.revokeObjectURL(url), 1000);

    captureMessage.textContent =
        `CSV do sinal "${signLabel.value}" baixado com sucesso!`;
}

// DESATIVAR CÂMERA
function desativarCamera() {

    if (contagemAtiva) {
        cancelarContagem();
    }

    if (capturaAtiva) {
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
    startCaptureButton.disabled = true;

    captureMessage.textContent =
        dadosCapturados.length > 0
            ? "Dados preservados. Você ainda pode baixar o CSV."
            : "Ative a câmera para iniciar a coleta.";
}

// TRATAR ERROS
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

// EVENTOS
startCameraButton.addEventListener("click", ativarCamera);

stopCameraButton.addEventListener("click", desativarCamera);

startCaptureButton.addEventListener("click", iniciarCaptura);

stopCaptureButton.addEventListener("click", finalizarCaptura);

downloadCsvButton.addEventListener("click", baixarCSV);

signLabel.addEventListener("change", atualizarCategoria);

participantId.addEventListener("input", () => {
    participantId.value = participantId.value.replace(/[^a-zA-Z0-9_-]/g, "");
    participantId.classList.remove("is-invalid");
    salvarParticipante();
});

restaurarParticipante();

atualizarCategoria();

// LIBERAR CÂMERA AO SAIR DA PÁGINA
window.addEventListener("pagehide", () => {

    capturaAtiva = false;
    clearInterval(intervaloCronometro);
    clearInterval(intervaloContagem);

    if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
    }

    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
    }
});