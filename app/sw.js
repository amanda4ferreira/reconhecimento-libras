// Guarda o site no aparelho para funcionar sem internet (service worker).
// Se trocar algum arquivo da pasta vendor/, aumente o número da versão.
const CACHE = "libras-v1";

const OBRIGATORIOS = [
    "./", "index.html", "style.css", "favicon.png",
    "script.js", "abas.js", "armazenamento.js", "modelo.js", "preparacao.js",
    "reconhecimento.js", "resposta.js", "offline.js",
    "model/modelo.json", "model/pesos.bin",
    "vendor/vision_bundle.js", "vendor/tf.min.js", "vendor/hand_landmarker.task",
    "vendor/wasm/vision_wasm_internal.js", "vendor/wasm/vision_wasm_internal.wasm",
    "vendor/wasm/vision_wasm_nosimd_internal.js", "vendor/wasm/vision_wasm_nosimd_internal.wasm"
];
// Voz offline do atendente (só existe depois de ferramentas/preparar_offline.py)
const VOZ = ["vendor/vosk.js", "vendor/vosk-pt.tar.gz"];

// Baixa o que ainda falta e diz o que ficou guardado
async function completar() {
    const cache = await caches.open(CACHE);

    for (const arquivo of [...OBRIGATORIOS, ...VOZ]) {
        if (!await cache.match(arquivo)) {
            await cache.add(new Request(arquivo, { cache: "no-cache" })).catch(() => {});
        }
    }

    const tem = async lista => (await Promise.all(lista.map(a => cache.match(a)))).every(Boolean);
    return { site: await tem(OBRIGATORIOS), voz: await tem(VOZ) };
}

self.addEventListener("install", evento => {
    self.skipWaiting();
    evento.waitUntil(completar());
});

self.addEventListener("activate", evento => {
    evento.waitUntil((async () => {
        for (const nome of await caches.keys()) {
            if (nome.startsWith("libras-") && nome !== CACHE) {
                await caches.delete(nome);
            }
        }
        await self.clients.claim();
    })());
});

self.addEventListener("message", evento => {
    evento.waitUntil(completar().then(estado => evento.source.postMessage(estado)));
});

self.addEventListener("fetch", evento => {
    const pedido = evento.request;
    const url = new URL(pedido.url);

    if (url.origin !== location.origin || !["GET", "HEAD"].includes(pedido.method)) {
        return;
    }

    evento.respondWith((async () => {
        const cache = await caches.open(CACHE);
        const guardado = await cache.match(pedido.url, { ignoreSearch: true });

        // Arquivos grandes que quase não mudam: usa a cópia guardada
        if (guardado && url.pathname.includes("/vendor/")) {
            return pedido.method === "HEAD" ? new Response(null, { headers: guardado.headers }) : guardado;
        }

        // O restante vem da internet, para as atualizações aparecerem
        try {
            const resposta = await fetch(pedido);
            if (resposta.status === 200 && pedido.method === "GET") {
                await cache.put(pedido.url, resposta.clone()).catch(() => {});
            }
            return resposta;
        } catch (erro) {
            if (!guardado) {
                throw erro;
            }
            return pedido.method === "HEAD" ? new Response(null, { headers: guardado.headers }) : guardado;
        }
    })());
});