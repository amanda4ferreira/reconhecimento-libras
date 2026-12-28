// Mostra em letras grandes o que o atendente escreve para a pessoa surda.
// O texto digitado não é salvo nem enviado. A voz (botão Falar) é convertida no
// próprio computador quando o navegador permite; senão, pelo serviço on-line dele.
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

const ERROS = {
    "not-allowed": "Permita o uso do microfone no navegador.",
    "service-not-allowed": "Este navegador não permite converter voz em texto.",
    "audio-capture": "Nenhum microfone foi encontrado.",
    "network": "Sem internet, e a voz offline não está disponível. Digite a resposta.",
    "language-not-supported": "A voz offline em português não está instalada.",
    "no-speech": "Não ouvi nada. Tente de novo."
};

function avisar(texto) {
    aviso.textContent = texto;
    aviso.hidden = !texto;
}

if (Reconhecedor) {
    const voz = new Reconhecedor();
    voz.lang = "pt-BR";
    voz.interimResults = true;
    let ouvindo = false;

    // Voz sem internet (Chrome 139 ou mais novo): o idioma é baixado uma vez
    const OFFLINE = { langs: ["pt-BR"], processLocally: true };
    let situacao = "unavailable";
    Reconhecedor.available?.(OFFLINE).then(valor => { situacao = valor; }).catch(() => {});

    const marcar = estado => {
        ouvindo = estado;
        botaoFalar.setAttribute("aria-pressed", estado);
        botaoFalar.textContent = estado ? "■ Parar" : "🎤 Falar";
    };

    botaoFalar.hidden = false;
    botaoFalar.addEventListener("click", async () => {
        if (botaoFalar.disabled) {
            return;
        }

        if (ouvindo) {
            voz.stop();
            return;
        }

        // Evita que o microfone ouça a voz do próprio site
        window.speechSynthesis?.cancel();

        if (situacao === "downloadable" || situacao === "downloading") {
            botaoFalar.disabled = true;
            avisar("Baixando o português para usar a voz sem internet…");
            const instalou = await Reconhecedor.install(OFFLINE).catch(() => false);
            situacao = instalou ? "available" : "unavailable";
            botaoFalar.disabled = false;
        }

        const local = situacao === "available";
        if ("processLocally" in voz) {
            voz.processLocally = local;
        }
        avisar(local ? "Ouvindo (sem internet)… fale a resposta." : "Ouvindo (on-line)… fale a resposta.");
        marcar(true);
        voz.start();
    });

    voz.onresult = evento => {
        const texto = Array.from(evento.results, r => r[0].transcript).join("").trim();
        campo.value = texto;
        mostrar(texto);
        avisar("Confira se o texto está certo.");
    };

    voz.onerror = evento => avisar(ERROS[evento.error] || "Não foi possível ouvir. Digite a resposta.");

    voz.onend = () => {
        marcar(false);
        if (aviso.textContent.startsWith("Ouvindo")) {
            avisar("");
        }
    };
}