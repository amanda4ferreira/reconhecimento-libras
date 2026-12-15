
import {
    FilesetResolver,
    HandLandmarker,
    DrawingUtils
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";

const video = document.getElementById("video");
const canvas = document.getElementById("outputCanvas");
const ctx = canvas.getContext("2d");

const cameraContainer = document.getElementById("cameraContainer");
const cameraStatus = document.getElementById("cameraStatus");
const cameraMessage = document.getElementById("cameraMessage");

const startCameraButton = document.getElementById("startCamera");
const stopCameraButton = document.getElementById("stopCamera");

const recognitionStatus = document.getElementById("recognitionStatus");

// ELEMENTOS DA CAPTURA
const signCategory = document.getElementById("signCategory");
const signLabel = document.getElementById("signLabel");

const startCaptureButton = document.getElementById("startCapture");
const stopCaptureButton = document.getElementById("stopCapture");
const downloadCsvButton = document.getElementById("downloadCsv");

const captureMessage = document.getElementById("captureMessage");
const frameCounter = document.getElementById("frameCounter");

// SINAIS ORGANIZADOS POR CATEGORIA
const sinais = {
    farmacia: [
        "Medicamento",
        "Medicina",
        "Comprar",
        "Pagar",
        "Dinheiro"
    ],

    saude: [
        "Hospital",
        "Médico (doutor)",
        "Enfermeira",
        "Sangue",
        "Doente",
        "Tosse",
        "Dor de cabeça",
        "Dor de garganta"
    ],

    supermercado: [
        "Banana",
        "Batata",
        "Café",
        "Carne",
        "Leite",
        "Feijões",
        "Tomate"
    ]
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


// ATUALIZAR A LISTA DE SINAIS
function atualizarSinais() {

    const categoriaSelecionada = signCategory.value;
    const listaSinais = sinais[categoriaSelecionada];

    signLabel.innerHTML = "";

    listaSinais.forEach(sinal => {

        const opcao = document.createElement("option");

        opcao.value = sinal;
        opcao.textContent = sinal;

        signLabel.appendChild(opcao);

    });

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

        cameraStatus.textContent = "Câmera ativa";
        cameraStatus.classList.add("active");

        cameraMessage.textContent =
            "Câmera ativa! Posicione suas mãos diante dela.";

        recognitionStatus.textContent = "Procurando mãos...";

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

    }

}


// DETECTAR AS MÃOS EM TEMPO REAL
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

        // DESENHAR OS PONTOS E AS CONEXÕES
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

        // ATUALIZAR STATUS
        if (quantidadeMaos === 0) {

            recognitionStatus.textContent =
                "Nenhuma mão detectada";

            cameraMessage.textContent =
                "Posicione suas mãos dentro da área da câmera.";

        } else {

            recognitionStatus.textContent =
                quantidadeMaos === 1
                    ? "1 mão detectada"
                    : quantidadeMaos + " mãos detectadas";

            cameraMessage.textContent =
                "Mãos detectadas! Acompanhando os pontos em tempo real.";

        }

        // REGISTRAR QUADRO
        if (capturaAtiva) {
            registrarQuadro(resultado);
        }

    }

    animationFrameId = requestAnimationFrame(detectarMaos);

}


// INICIAR CAPTURA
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

    dadosCapturados = [];

    inicioCaptura = performance.now();

    identificadorCaptura =
        `captura_${Date.now()}`;

    capturaAtiva = true;

    frameCounter.textContent = "0";

    signCategory.disabled = true;
    signLabel.disabled = true;

    startCaptureButton.disabled = true;
    stopCaptureButton.disabled = false;
    downloadCsvButton.disabled = true;

    captureMessage.textContent =
        `Capturando o sinal: ${signLabel.value}.`;

    console.log("Captura iniciada:", signLabel.value);

}


// COLUNAS DO CSV
function obterColunasCSV() {

    const colunas = [
        "capture_id",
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

    const quadro = {

        capture_id: identificadorCaptura,

        label: signLabel.value,

        category: signCategory.value,

        frame: numeroQuadro,

        timestamp_ms: tempoDecorrido,

        hand_count: resultado.landmarks.length

    };

    // REGISTRAR AS DUAS MÃOS
    for (let mao = 0; mao < 2; mao++) {

        const prefixo = `hand_${mao + 1}`;

        const landmarks = resultado.landmarks[mao];

        // IDENTIFICAÇÃO DA MÃO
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

    frameCounter.textContent = dadosCapturados.length;

}


// FINALIZAR CAPTURA
function finalizarCaptura() {

    if (!capturaAtiva) {
        return;
    }

    capturaAtiva = false;

    signCategory.disabled = false;
    signLabel.disabled = false;

    startCaptureButton.disabled = !cameraStream;
    stopCaptureButton.disabled = true;

    downloadCsvButton.disabled =
        dadosCapturados.length === 0;

    captureMessage.textContent =
        `Captura de "${signLabel.value}" finalizada! ` +
        `${dadosCapturados.length} quadros registrados.`;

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

    link.download =
        `libras_${signLabel.value}_${Date.now()}.csv`;

    document.body.appendChild(link);

    link.click();

    document.body.removeChild(link);

    setTimeout(() => URL.revokeObjectURL(url), 1000);

    captureMessage.textContent =
        `CSV do sinal "${signLabel.value}" baixado com sucesso!`;

}


// DESATIVAR CÂMERA
function desativarCamera() {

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

    cameraStatus.textContent = "Câmera desligada";
    cameraStatus.classList.remove("active");

    cameraMessage.textContent =
        "A câmera foi desativada.";

    recognitionStatus.textContent =
        "Detecção não iniciada";

    startCameraButton.disabled = false;
    stopCameraButton.disabled = true;
    startCaptureButton.disabled = true;

    captureMessage.textContent =
        dadosCapturados.length > 0
            ? "Dados preservados. Você ainda pode baixar o CSV."
            : "Ative a câmera e selecione um sinal para começar.";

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

signCategory.addEventListener("change", atualizarSinais);


// INICIALIZAR LISTA DE SINAIS
atualizarSinais();


// LIBERAR CÂMERA AO SAIR DA PÁGINA
window.addEventListener("pagehide", () => {

    capturaAtiva = false;

    if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
    }

    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
    }

});
