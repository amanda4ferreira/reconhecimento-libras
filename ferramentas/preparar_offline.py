"""
Deixa o site funcionando SEM INTERNET.

Rode UMA VEZ, com internet, na raiz do projeto:
    python ferramentas/preparar_offline.py

1. Baixa para app/vendor/ as bibliotecas, o modelo que detecta as mãos e a
   voz offline do atendente (Vosk em português, cerca de 31 MB).
2. Ajusta app/script.js e app/reconhecimento.js para usar essas cópias.
Pode rodar de novo sem problema: o que já foi feito é mantido.
"""
import shutil
import sys
import tarfile
import urllib.request
import zipfile
from pathlib import Path

APP = Path(__file__).resolve().parent.parent / "app"
VENDOR = APP / "vendor"

VISAO = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14"
TFJS = "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js"
MAOS = ("https://storage.googleapis.com/mediapipe-models/hand_landmarker/"
        "hand_landmarker/float16/1/hand_landmarker.task")
VOSK = "https://cdn.jsdelivr.net/npm/vosk-browser@0.0.8/dist/vosk.js"
VOZ = "https://alphacephei.com/vosk/models/vosk-model-small-pt-0.3.zip"

ARQUIVOS = {
    "vision_bundle.js": f"{VISAO}/vision_bundle.mjs",
    **{f"wasm/{nome}": f"{VISAO}/wasm/{nome}" for nome in (
        "vision_wasm_internal.js", "vision_wasm_internal.wasm",
        "vision_wasm_nosimd_internal.js", "vision_wasm_nosimd_internal.wasm")},
    "tf.min.js": TFJS,
    "hand_landmarker.task": MAOS,
    "vosk.js": VOSK,
}

# (arquivo do site, endereço na internet, caminho local)
TROCAS = [
    ("script.js", f'from "{VISAO}";', 'from "./vendor/vision_bundle.js";'),
    ("script.js", f'"{VISAO}/wasm"', '"./vendor/wasm"'),
    ("script.js", f'"{MAOS}"', '"./vendor/hand_landmarker.task"'),
    ("reconhecimento.js", f'"{TFJS}"', '"./vendor/tf.min.js"'),
]


def baixar(nome, url):
    destino = VENDOR / nome
    if destino.exists() and destino.stat().st_size > 0:
        print(f"já existe: {nome}")
        return
    print(f"baixando:  {nome} ...", flush=True)
    destino.parent.mkdir(parents=True, exist_ok=True)
    parcial = destino.with_name(destino.name + ".parcial")
    with urllib.request.urlopen(url, timeout=120) as resposta, open(parcial, "wb") as saida:
        shutil.copyfileobj(resposta, saida)
    parcial.replace(destino)


def preparar_voz():
    """Baixa o modelo de voz (.zip) e converte para o formato do navegador (.tar.gz)."""
    destino = VENDOR / "vosk-pt.tar.gz"
    if destino.exists():
        print(f"já existe: {destino.name}")
        return
    baixar("vosk-pt.zip", VOZ)
    print("convertendo a voz offline ...", flush=True)
    pacote = VENDOR / "vosk-pt.zip"
    parcial = VENDOR / "vosk-pt.parcial"
    with zipfile.ZipFile(pacote) as origem, tarfile.open(parcial, "w:gz") as saida:
        for item in origem.infolist():
            if item.is_dir():
                continue
            info = tarfile.TarInfo("model/" + item.filename.split("/", 1)[1])
            info.size = item.file_size
            with origem.open(item) as arquivo:
                saida.addfile(info, arquivo)
    parcial.replace(destino)
    pacote.unlink()


def main():
    try:
        for nome, url in ARQUIVOS.items():
            baixar(nome, url)
        preparar_voz()
    except (OSError, zipfile.BadZipFile) as erro:
        sys.exit(f"ERRO ao baixar: {erro}\nNada foi alterado no site. Confira a internet e rode de novo.")

    for arquivo, antigo, novo in TROCAS:
        caminho = APP / arquivo
        conteudo = caminho.read_bytes()
        if antigo.encode() in conteudo:
            caminho.write_bytes(conteudo.replace(antigo.encode(), novo.encode()))
        elif novo.encode() not in conteudo:
            sys.exit(f"ERRO: não encontrei em {arquivo} o trecho esperado: {antigo}")

    print("\nPronto! O site já funciona sem internet.")


if __name__ == "__main__":
    main()