// Alterna entre as telas de Atendimento e Coleta de dados.
const botoes = document.querySelectorAll(".modos button");

for (const botao of botoes) {
    botao.addEventListener("click", () => {
        // Não troca de tela no meio de uma gravação
        const gravando = ["recStop", "stopCapture"]
            .some(id => !document.getElementById(id).disabled);
        const revisando = !document.getElementById("reviewBox").hidden;

        if (gravando || revisando) {
            return;
        }

        document.body.dataset.modo = botao.dataset.modo;
        botoes.forEach(b => b.setAttribute("aria-pressed", b === botao));
    });
}