// Mostra em letras grandes o que o atendente escreve para a pessoa surda.
// O texto digitado não é salvo nem enviado. A voz (botão Falar) usa o serviço do
// navegador; sem internet, usa o Vosk, que roda no próprio computador.
const formulario = document.getElementById("respostaForm");
const campo = document.getElementById("respostaTexto");
const tela = document.getElementById("respostaTela");

function mostrar(texto) {
    tela.textContent = texto;
    tela.hidden = !texto;

    if (texto) {
        tela.scrollIntoView({ block: "nearest" });
    }
}

formulario.addEventListener("submit", evento => {
    evento.preventDefault();
    mostrar(campo.value.trim());
    campo.select();
});

document.getElementById("respostaLimpar").addEventListener("click", () => {
    campo.value = "";
    mostrar("");
    campo.focus();
});

for (const botao of document.querySelectorAll(".resposta-frases button")) {
    botao.addEventListener("click", () => mostrar(botao.textContent));
}

// ---------- Resposta falada: a voz do atendente vira texto ----------
const Reconhecedor = window.SpeechRecognition || window.webkitSpeechRecognition;
const botaoFalar = document.getElementById("respostaFalar");
const aviso = document.getElementById("respostaAviso");

// Arquivos baixados por ferramentas/preparar_offline.py
const VOSK_BIBLIOTECA = "./vendor/vosk.js";
const VOSK_MODELO = "./vendor/vosk-pt.tar.gz";

const ERROS = {
    "not-allowed": "Permita o uso do microfone no navegador.",
    "service-not-allowed": "Este navegador não permite converter voz em texto.",
    "audio-capture": "Nenhum microfone foi encontrado.",
    "network": "Sem internet, e a voz offline não está disponível. Digite a resposta.",
    "language-not-supported": "A voz offline em português não está instalada.",
    "no-speech": "Não ouvi nada. Tente de novo."
};
// Erros do navegador em que vale tentar o Vosk
const FALHAS_DO_NAVEGADOR = ["network", "service-not-allowed", "language-not-supported"];

let parar = null;          // função que encerra a escuta em andamento
let navegadorFalhou = false;
let modeloVosk = null;

function avisar(texto) {
    aviso.textContent = texto;
    aviso.hidden = !texto;
}

function marcar(funcaoParar) {
    parar = funcaoParar;
    botaoFalar.setAttribute("aria-pressed", Boolean(parar));
    botaoFalar.textContent = parar ? "■ Parar" : "🎤 Falar";
}

function preencher(texto) {
    campo.value = texto;
    mostrar(texto);
}

// ----- Voz offline (Vosk) -----
const temVosk = fetch(VOSK_MODELO, { method: "HEAD" }).then(r => r.ok, () => false);

function carregarVosk() {
    modeloVosk ??= new Promise((ok, falha) => {
        const script = document.createElement("script");
        script.src = VOSK_BIBLIOTECA;
        script.onload = ok;
        script.onerror = falha;
        document.head.append(script);
    })
        // Com um arquivo com defeito o Vosk não responde, por isso o limite de tempo
        .then(() => Promise.race([
            window.Vosk.createModel(new URL(VOSK_MODELO, location.href).href),
            new Promise((_, falha) => setTimeout(() => falha(new Error("Vosk demorou demais")), 90000))
        ]))
        .catch(erro => {
            modeloVosk = null;
            throw erro;
        });
    return modeloVosk;
}

async function ouvirComVosk() {
    botaoFalar.disabled = true;
    avisar("Preparando a voz sem internet (na primeira vez demora um pouco)…");

    let microfone, audio;
    try {
        const modelo = await carregarVosk();
        microfone = await navigator.mediaDevices.getUserMedia({
            audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }
        });
        audio = new AudioContext();

        const reconhecedor = new modelo.KaldiRecognizer(audio.sampleRate);
        const origem = audio.createMediaStreamSource(microfone);
        const processador = audio.createScriptProcessor(4096, 1, 1);
        let texto = "";
        let encerrando = false;

        const terminar = () => {
            if (encerrando) {
                return;
            }
            encerrando = true;
            clearTimeout(limite);
            processador.disconnect();
            origem.disconnect();
            microfone.getTracks().forEach(faixa => faixa.stop());
            reconhecedor.retrieveFinalResult();

            // Dá tempo de chegar o último resultado
            setTimeout(() => {
                reconhecedor.remove();
                audio.close();
                marcar(null);
                botaoFalar.disabled = false;
                avisar(texto ? "Confira se o texto está certo." : ERROS["no-speech"]);
            }, 700);
        };
        const limite = setTimeout(terminar, 15000);

        reconhecedor.on("partialresult", ({ result }) => {
            if (result.partial && !encerrando) {
                preencher(result.partial);
            }
        });
        reconhecedor.on("result", ({ result }) => {
            if (result.text) {
                texto = result.text;
                preencher(texto);
                terminar();   // uma frase por vez, como na voz do navegador
            }
        });

        processador.onaudioprocess = evento => reconhecedor.acceptWaveform(evento.inputBuffer);
        origem.connect(processador);
        processador.connect(audio.destination);

        botaoFalar.disabled = false;
        marcar(() => {
            botaoFalar.disabled = true;
            terminar();
        });
        avisar("Ouvindo (sem internet)… fale a resposta.");
    } catch (erro) {
        console.error(erro);
        microfone?.getTracks().forEach(faixa => faixa.stop());
        audio?.close();
        botaoFalar.disabled = false;
        avisar(erro?.name === "NotAllowedError" ? ERROS["not-allowed"]
            : "A voz offline não funcionou. Digite a resposta.");
    }
}

// Sem internet, já deixa o Vosk carregado para o botão Falar responder rápido
async function adiantarVosk() {
    if (!navigator.onLine && await temVosk) {
        carregarVosk().catch(erro => console.warn("Voz offline:", erro));
    }
}
adiantarVosk();
window.addEventListener("offline", adiantarVosk);

// ----- Voz do navegador -----
let voz = null;
let situacao = "unavailable";
// Voz local do próprio navegador (Chrome 139 ou mais novo)
const OFFLINE = { langs: ["pt-BR"], processLocally: true };

if (Reconhecedor) {
    voz = new Reconhecedor();
    voz.lang = "pt-BR";
    voz.interimResults = true;
    Reconhecedor.available?.(OFFLINE).then(valor => { situacao = valor; }).catch(() => {});

    let tentarVosk = false;

    voz.onresult = evento => {
        preencher(Array.from(evento.results, r => r[0].transcript).join("").trim());
        avisar("Confira se o texto está certo.");
    };

    voz.onerror = async evento => {
        if (FALHAS_DO_NAVEGADOR.includes(evento.error)) {
            tentarVosk = true;
        }
        avisar(ERROS[evento.error] || "Não foi possível ouvir. Digite a resposta.");
    };

    voz.onend = async () => {
        marcar(null);
        if (tentarVosk && await temVosk) {
            tentarVosk = false;
            navegadorFalhou = true;
            ouvirComVosk();
        } else if (aviso.textContent.startsWith("Ouvindo")) {
            avisar("");
        }
    };
}

temVosk.then(existe => {
    botaoFalar.hidden = !voz && !existe;
});

botaoFalar.addEventListener("click", async () => {
    if (botaoFalar.disabled) {
        return;
    }

    if (parar) {
        parar();
        return;
    }

    // Evita que o microfone ouça a voz do próprio site
    window.speechSynthesis?.cancel();

    if (navigator.onLine && (situacao === "downloadable" || situacao === "downloading")) {
        botaoFalar.disabled = true;
        avisar("Baixando o português para usar a voz sem internet…");
        const instalou = await Reconhecedor.install(OFFLINE).catch(() => false);
        situacao = instalou ? "available" : "unavailable";
        botaoFalar.disabled = false;
    }

    const local = situacao === "available";
    const semServico = !voz || (!local && (!navigator.onLine || navegadorFalhou));

    if (semServico && await temVosk) {
        ouvirComVosk();
        return;
    }

    if (!voz) {
        avisar("A voz não está disponível. Digite a resposta.");
        return;
    }

    if ("processLocally" in voz) {
        voz.processLocally = local;
    }
    avisar(local ? "Ouvindo (sem internet)… fale a resposta." : "Ouvindo (on-line)… fale a resposta.");
    marcar(() => voz.stop());
    voz.start();
});