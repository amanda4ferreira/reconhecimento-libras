// Mostra em letras grandes o que o atendente escreve para a pessoa surda.
// O texto não é salvo nem enviado para lugar nenhum.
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