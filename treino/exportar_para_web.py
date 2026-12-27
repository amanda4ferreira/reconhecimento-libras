"""
Exporta o modelo treinado para o site (TensorFlow.js), sem usar o conversor
oficial, que não instala no Windows.

Uso (na raiz do projeto, depois do treino):
    python treino/exportar_para_web.py
    python treino/exportar_para_web.py --modelo treino/modelos/libras_gru.keras

Lê:    treino/modelos/libras_gru.keras  e  treino/modelos/classes.json
Grava: app/model/modelo.json   (arquitetura, classes e autoteste)
       app/model/pesos.bin     (pesos em float32)

Camadas aceitas: GRU, LSTM, Dense, Dropout, Flatten, Conv1D, MaxPooling1D,
GlobalAveragePooling1D, GlobalMaxPooling1D.
ATENÇÃO: GRU precisa ser criada com reset_after=False (o TensorFlow.js não
suporta o padrão do Keras). O treinar_validacao_cruzada.py já faz isso.
"""
import argparse
import json
import os
import sys
from pathlib import Path

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")

import numpy as np

PASTA = Path(__file__).resolve().parent
RAIZ = PASTA.parent

# Nome da pasta de cada sinal -> como aparece em português na tela
ROTULOS = {
    "Medicamento": "Medicamento", "Medicina": "Medicina", "Comprar": "Comprar",
    "Pagar": "Pagar", "Dinheiro": "Dinheiro", "Hospital": "Hospital",
    "Medico": "Médico", "Enfermeira": "Enfermeira", "Sangue": "Sangue",
    "Doente": "Doente", "Tosse": "Tosse", "Dor_de_cabeca": "Dor de cabeça",
    "Dor_de_garganta": "Dor de garganta", "Banana": "Banana", "Batata": "Batata",
    "Cafe": "Café", "Carne": "Carne", "Leite": "Leite", "Feijoes": "Feijões",
    "Tomate": "Tomate",
}


def entrada_de_autoteste(quadros, caracteristicas):
    """Mesma entrada que o JavaScript gera em modelo.js."""
    i = np.arange(quadros * caracteristicas, dtype=np.float64)
    return (0.5 * np.sin(0.01 * i)).astype(np.float32).reshape(1, quadros, caracteristicas)


def descrever_camada(camada):
    tipo = camada.__class__.__name__
    cfg = camada.get_config()

    if tipo in ("GRU", "LSTM"):
        if tipo == "GRU" and cfg.get("reset_after", True):
            sys.exit(
                "ERRO: a camada GRU foi criada com reset_after=True (padrão do Keras), "
                "que o TensorFlow.js não suporta.\n"
                "Treine de novo com GRU(..., reset_after=False) "
                "(o treinar_validacao_cruzada.py atual já faz isso)."
            )
        if cfg.get("go_backwards"):
            sys.exit("ERRO: GRU/LSTM com go_backwards não é suportada.")
        return {"tipo": tipo, "unidades": cfg["units"], "ativacao": cfg["activation"],
                "ativacao_recorrente": cfg["recurrent_activation"],
                "retornar_sequencias": bool(cfg["return_sequences"])}

    if tipo == "Dense":
        return {"tipo": tipo, "unidades": cfg["units"], "ativacao": cfg["activation"]}

    if tipo == "Conv1D":
        if cfg.get("dilation_rate", [1])[0] != 1 or cfg.get("groups", 1) != 1:
            sys.exit("ERRO: Conv1D com dilatação ou grupos não é suportada.")
        return {"tipo": tipo, "filtros": cfg["filters"], "tamanho_kernel": cfg["kernel_size"][0],
                "passo": cfg["strides"][0], "padding": cfg["padding"], "ativacao": cfg["activation"]}

    if tipo == "MaxPooling1D":
        return {"tipo": tipo, "tamanho": cfg["pool_size"][0], "passo": cfg["strides"][0]}

    if tipo in ("GlobalAveragePooling1D", "GlobalMaxPooling1D", "Flatten"):
        return {"tipo": tipo}

    if tipo == "Dropout":
        return {"tipo": tipo, "taxa": cfg["rate"]}

    sys.exit(f"ERRO: camada {tipo} não é suportada na exportação para o navegador.")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--modelo", default=str(PASTA / "modelos" / "libras_gru.keras"))
    ap.add_argument("--classes", default=str(PASTA / "modelos" / "classes.json"))
    ap.add_argument("--saida", default=str(RAIZ / "app" / "model"))
    args = ap.parse_args()

    from tensorflow import keras

    caminho = Path(args.modelo)
    if not caminho.exists():
        sys.exit(f"ERRO: modelo não encontrado: {caminho}\nRode treinar_validacao_cruzada.py antes.")

    modelo = keras.models.load_model(caminho)
    quadros, caracteristicas = modelo.input_shape[1], modelo.input_shape[2]

    classes_arq = Path(args.classes)
    classes = json.loads(classes_arq.read_text(encoding="utf-8")) if classes_arq.exists() else None
    saida_unidades = modelo.output_shape[-1]
    if classes is None or len(classes) != saida_unidades:
        sys.exit(f"ERRO: {classes_arq} não tem {saida_unidades} classes como o modelo.")

    camadas = [descrever_camada(c) for c in modelo.layers]
    pesos = modelo.get_weights()

    saida = Path(args.saida)
    saida.mkdir(parents=True, exist_ok=True)

    with open(saida / "pesos.bin", "wb") as f:
        for p in pesos:
            f.write(np.ascontiguousarray(p, dtype="<f4").tobytes())

    esperado = modelo.predict(entrada_de_autoteste(quadros, caracteristicas), verbose=0)[0]

    descricao = {
        "versao": 1,
        "entrada": [int(quadros), int(caracteristicas)],
        "camadas": camadas,
        "pesos": [{"forma": [int(d) for d in p.shape]} for p in pesos],
        "classes": classes,
        "rotulos": [ROTULOS.get(c, c.replace("_", " ")) for c in classes],
        "autoteste": {"saida": [float(v) for v in esperado]},
    }
    (saida / "modelo.json").write_text(json.dumps(descricao, ensure_ascii=False), encoding="utf-8")

    tamanho = sum(p.size for p in pesos) * 4 / 1024
    print(f"Modelo exportado: {len(camadas)} camadas, {sum(p.size for p in pesos)} parâmetros ({tamanho:.0f} KB)")
    print(f"Classes: {len(classes)} | entrada: {quadros} x {caracteristicas}")
    print(f"Arquivos em: {saida}")


if __name__ == "__main__":
    main()
