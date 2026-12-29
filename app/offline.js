// Liga o funcionamento sem internet e mostra no rodapé quando está pronto.
const aviso = document.getElementById("offlineStatus");

if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", ({ data }) => {
        aviso.textContent = !data.site ? "Ainda não está pronto para usar sem internet"
            : data.voz ? "✓ Pronto para usar sem internet, com voz"
            : "✓ Pronto para usar sem internet (sem a voz do atendente)";
    });

    navigator.serviceWorker.register("./sw.js")
        .then(() => navigator.serviceWorker.ready)
        .then(registro => {
            aviso.textContent = "Guardando para usar sem internet…";
            registro.active.postMessage("completar");
        })
        .catch(erro => console.warn("Sem modo offline:", erro));
}