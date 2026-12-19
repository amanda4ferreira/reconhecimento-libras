// =========================================================
// Armazenamento das amostras no navegador (IndexedDB)
// Se o IndexedDB não estiver disponível, usa a memória da página.
// =========================================================

const NOME_BANCO = "libras-coleta";
const NOME_STORE = "amostras";

let promessaBanco = null;
let persistente = true;

const memoria = new Map();

export function armazenamentoPersistente() {
    return persistente;
}

function abrirBanco() {

    if (promessaBanco) {
        return promessaBanco;
    }

    promessaBanco = new Promise((resolve, reject) => {

        if (!("indexedDB" in window)) {
            reject(new Error("IndexedDB indisponível"));
            return;
        }

        const pedido = indexedDB.open(NOME_BANCO, 1);

        pedido.onupgradeneeded = () => {
            const loja = pedido.result.createObjectStore(
                NOME_STORE,
                { keyPath: "id" }
            );
            loja.createIndex("participante", "participant_id");
        };

        pedido.onsuccess = () => resolve(pedido.result);
        pedido.onerror = () => reject(pedido.error);
    });

    return promessaBanco;
}

// Tenta o banco; se falhar, passa a usar a memória
async function executar(comBanco, comMemoria) {

    if (persistente) {
        try {
            const banco = await abrirBanco();
            return await comBanco(banco);
        } catch (erro) {
            console.warn("IndexedDB indisponível, usando memória:", erro);
            persistente = false;
        }
    }

    return comMemoria();
}

function aguardar(pedido) {
    return new Promise((resolve, reject) => {
        pedido.onsuccess = () => resolve(pedido.result);
        pedido.onerror = () => reject(pedido.error);
    });
}

function aguardarTransacao(transacao) {
    return new Promise((resolve, reject) => {
        transacao.oncomplete = () => resolve();
        transacao.onerror = () => reject(transacao.error);
        transacao.onabort = () => reject(transacao.error);
    });
}

export function salvarAmostra(amostra) {
    return executar(
        async banco => {
            const transacao = banco.transaction(NOME_STORE, "readwrite");
            transacao.objectStore(NOME_STORE).put(amostra);
            await aguardarTransacao(transacao);
        },
        () => { memoria.set(amostra.id, amostra); }
    );
}

export function listarAmostras(participante) {
    return executar(
        banco => aguardar(
            banco.transaction(NOME_STORE, "readonly")
                .objectStore(NOME_STORE)
                .index("participante")
                .getAll(participante)
        ),
        () => [...memoria.values()].filter(
            amostra => amostra.participant_id === participante
        )
    );
}

export function apagarAmostrasDoParticipante(participante) {
    return executar(
        async banco => {
            const transacao = banco.transaction(NOME_STORE, "readwrite");
            const loja = transacao.objectStore(NOME_STORE);

            const chaves = await aguardar(
                loja.index("participante").getAllKeys(participante)
            );

            chaves.forEach(chave => loja.delete(chave));

            await aguardarTransacao(transacao);
        },
        () => {
            for (const [id, amostra] of memoria) {
                if (amostra.participant_id === participante) {
                    memoria.delete(id);
                }
            }
        }
    );
}
