"""
Treina e avalia o reconhecedor de sinais com VALIDAÇÃO CRUZADA POR PESSOA.

Em cada rodada, o modelo treina com todas as pessoas menos uma e é testado nela
(que ele nunca viu). São os 3 articuladores da V-LIBRASIL e, se existirem, os
participantes gravados pelo site (rode antes ferramentas/preparar_dados.py). Isso mede o que importa: reconhecer um sinal feito por
uma pessoa nova. Ao final, treina o modelo definitivo com os 3 articuladores.

Instalação (uma vez, com o .venv ativado):
    pip install tensorflow scikit-learn

Uso (na raiz do projeto):
    python treino/treinar_validacao_cruzada.py              # treino completo
    python treino/treinar_validacao_cruzada.py --rapido     # teste rápido (poucas épocas)

Lê:    treino/dados/preparado/dataset_videos.npz
       dados_preparados/dataset.npz   (gravações do site, opcional)
Depois do treino, exporte o modelo para o site com:
    python treino/exportar_para_web.py

Grava: treino/resultados/metricas_por_rodada.csv
       treino/resultados/matriz_confusao_rodada_N.csv
       treino/resultados/relatorio_treino.md
       treino/modelos/libras_gru.keras  e  treino/modelos/classes.json
"""
import argparse
import json
import os
import sys
from pathlib import Path

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (accuracy_score, confusion_matrix,
                             precision_recall_fscore_support)
from sklearn.preprocessing import StandardScaler

PASTA = Path(__file__).resolve().parent
DATASET = PASTA / "dados" / "preparado" / "dataset_videos.npz"
DATASET_SITE = PASTA.parent / "dados_preparados" / "dataset.npz"
RESULTADOS = PASTA / "resultados"
MODELOS = PASTA / "modelos"

T, F = 30, 132
POR_SLOT = 66                      # 63 forma + 2 pulso + 1 presença
PRESENCA = [65, 131]
PULSO = [63, 64, 129, 130]
FORMA = [i for s in (0, POR_SLOT) for i in range(s, s + 63)]


# ---------------------------------------------------------------------
# Dados: vídeos + gravações do site
# ---------------------------------------------------------------------
# O site grava o nome em português; os vídeos usam o nome da pasta.
NOME_NO_SITE = {"Médico (doutor)": "Medico", "Dor de cabeça": "Dor_de_cabeca",
                "Dor de garganta": "Dor_de_garganta", "Café": "Cafe", "Feijões": "Feijoes"}


def carregar_dados():
    """Devolve X, índices y, nomes das classes e a pessoa de cada amostra."""
    d = np.load(DATASET, allow_pickle=True)
    classes = [str(c) for c in d["classes"]]
    X = [x for x in d["X"]]
    y = [int(i) for i in d["y"]]
    pessoas = [f"Articulador{a}" for a in d["articulador"]]

    if not DATASET_SITE.exists():
        print("Sem gravações do site (dados_preparados/dataset.npz): usando só os vídeos.")
    else:
        site = np.load(DATASET_SITE, allow_pickle=True)
        nomes = [str(c) for c in site["classes"]]
        ignorados = set()
        for x, i, pessoa in zip(site["X"], site["y"], site["participantes"]):
            nome = NOME_NO_SITE.get(nomes[int(i)], nomes[int(i)])
            if nome not in classes:
                ignorados.add(nomes[int(i)])
                continue
            X.append(x)
            y.append(classes.index(nome))
            pessoas.append(f"site_{pessoa}")
        if ignorados:
            print(f"AVISO: sinais do site sem classe correspondente (ignorados): {sorted(ignorados)}")

    return np.stack(X).astype(np.float32), np.array(y), classes, np.array(pessoas)


# ---------------------------------------------------------------------
# Aumento de dados (só no treino)
# ---------------------------------------------------------------------
def aumentar(x, rng):
    """Gera uma variação plausível de uma amostra (30, 132)."""
    # 1) recorte temporal aleatório (80% a 100% do sinal), reamostrado para 30
    frac = rng.uniform(0.8, 1.0)
    ini = rng.uniform(0, (1 - frac) * (T - 1))
    pos = np.linspace(ini, ini + frac * (T - 1), T)
    base = np.arange(T)
    y = np.stack([np.interp(pos, base, x[:, c]) for c in range(F)], axis=1)
    y[:, PRESENCA] = np.round(y[:, PRESENCA])
    presente = y[:, PRESENCA]                                   # (T, 2)

    for s, col in enumerate(PRESENCA):
        m = presente[:, s:s + 1]                                 # (T, 1)
        ini_s = s * POR_SLOT
        # 2) ruído e variação de escala na forma da mão
        forma = slice(ini_s, ini_s + 63)
        y[:, forma] = (y[:, forma] * (1 + rng.normal(0, 0.05))
                       + rng.normal(0, 0.02, (T, 63))) * m
        # 3) deslocamento da posição do pulso
        y[:, ini_s + 63:ini_s + 65] += rng.normal(0, 0.03, (1, 2)) * m
    return y.astype(np.float32)


def expandir(X, y, copias, rng):
    Xs, ys = [X], [y]
    for _ in range(copias):
        Xs.append(np.stack([aumentar(x, rng) for x in X]))
        ys.append(y)
    return np.concatenate(Xs), np.concatenate(ys)


# ---------------------------------------------------------------------
# Modelos
# ---------------------------------------------------------------------
def criar_gru(n_classes):
    import tensorflow as tf
    from tensorflow import keras
    from tensorflow.keras import layers
    modelo = keras.Sequential([
        layers.Input((T, F)),
        # reset_after=False: o TensorFlow.js (site) não suporta o padrão do Keras
        layers.GRU(64, dropout=0.3, reset_after=False),
        layers.Dense(64, activation="relu"),
        layers.Dropout(0.4),
        layers.Dense(n_classes, activation="softmax"),
    ])
    modelo.compile(optimizer=keras.optimizers.Adam(1e-3),
                   loss="sparse_categorical_crossentropy", metrics=["accuracy"])
    return modelo


def resumo_amostra(X):
    """Média e desvio ao longo do tempo: entrada do modelo de referência."""
    return np.concatenate([X.mean(axis=1), X.std(axis=1)], axis=1)


def metricas(y_real, y_prev, n_classes):
    p, r, f, _ = precision_recall_fscore_support(
        y_real, y_prev, labels=range(n_classes), average="macro", zero_division=0)
    return {"acuracia": accuracy_score(y_real, y_prev),
            "precisao": p, "recall": r, "f1": f}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--epocas", type=int, default=60)
    ap.add_argument("--copias", type=int, default=40, help="variações geradas por amostra")
    ap.add_argument("--semente", type=int, default=42)
    ap.add_argument("--rapido", action="store_true", help="teste rápido: 3 épocas, 5 cópias")
    args = ap.parse_args()
    if args.rapido:
        args.epocas, args.copias = 3, 5

    if not DATASET.exists():
        sys.exit(f"ERRO: {DATASET} não encontrado. Rode preparar_videos.py antes.")

    import tensorflow as tf
    X, y, classes, pessoas = carregar_dados()
    n = len(classes)
    grupos = sorted(set(pessoas.tolist()))
    print(f"Dados: {X.shape} | {n} classes | {len(grupos)} pessoas: {grupos}")

    # Com mais amostras, gera menos variações de cada uma (mantém o treino rápido).
    # Só com os 60 vídeos, continua com as 40 de antes.
    def n_copias(amostras):
        return min(args.copias, max(2, 2400 // amostras))

    for antiga in RESULTADOS.glob("matriz_confusao_rodada_*.csv"):
        antiga.unlink()

    RESULTADOS.mkdir(exist_ok=True)
    MODELOS.mkdir(exist_ok=True)
    linhas, por_classe = [], []

    for rodada, teste in enumerate(grupos, start=1):
        tr, te = pessoas != teste, pessoas == teste
        print(f"\n=== Rodada {rodada}/{len(grupos)}: teste em {teste} "
              f"(treino {tr.sum()} amostras, teste {te.sum()}) ===")
        rng = np.random.default_rng(args.semente + rodada)
        tf.keras.utils.set_random_seed(args.semente + rodada)

        # modelo de referência (sem aumento de dados)
        esc = StandardScaler().fit(resumo_amostra(X[tr]))
        ref = LogisticRegression(max_iter=3000).fit(esc.transform(resumo_amostra(X[tr])), y[tr])
        m_ref = metricas(y[te], ref.predict(esc.transform(resumo_amostra(X[te]))), n)

        # GRU
        Xa, ya = expandir(X[tr], y[tr], n_copias(int(tr.sum())), rng)
        modelo = criar_gru(n)
        hist = modelo.fit(Xa, ya, epochs=args.epocas, batch_size=32, verbose=0, shuffle=True)
        prev = modelo.predict(X[te], verbose=0).argmax(axis=1)
        m_gru = metricas(y[te], prev, n)

        print(f"  Referência (regressão logística): acurácia {m_ref['acuracia']:.3f} | F1 {m_ref['f1']:.3f}")
        print(f"  GRU: acurácia {m_gru['acuracia']:.3f} | precisão {m_gru['precisao']:.3f} | "
              f"recall {m_gru['recall']:.3f} | F1 {m_gru['f1']:.3f} "
              f"(acurácia no treino: {hist.history['accuracy'][-1]:.3f})")

        linhas.append({"rodada": f"teste_{teste}", "modelo": "GRU", **m_gru})
        linhas.append({"rodada": f"teste_{teste}", "modelo": "Referencia_RegLog", **m_ref})

        cm = confusion_matrix(y[te], prev, labels=range(n))
        pd.DataFrame(cm, index=classes, columns=classes).to_csv(
            RESULTADOS / f"matriz_confusao_rodada_{rodada}.csv", encoding="utf-8-sig")
        for i, c in enumerate(classes):
            idx = y[te] == i
            if idx.any():
                por_classe.append({"classe": c, "rodada": rodada,
                                   "acertou": float((prev[idx] == i).mean())})

    df = pd.DataFrame(linhas)
    df.to_csv(RESULTADOS / "metricas_por_rodada.csv", index=False, encoding="utf-8-sig")
    resumo = df.groupby("modelo")[["acuracia", "precisao", "recall", "f1"]].agg(["mean", "std"])

    pc = pd.DataFrame(por_classe).groupby("classe")["acertou"].mean().sort_values()

    # modelo definitivo com todos os articuladores
    print(f"\nTreinando o modelo definitivo com as {len(grupos)} pessoas...")
    rng = np.random.default_rng(args.semente)
    tf.keras.utils.set_random_seed(args.semente)
    Xa, ya = expandir(X, y, n_copias(len(X)), rng)
    final = criar_gru(n)
    final.fit(Xa, ya, epochs=args.epocas, batch_size=32, verbose=0, shuffle=True)
    final.save(MODELOS / "libras_gru.keras")
    (MODELOS / "classes.json").write_text(json.dumps(classes, ensure_ascii=False, indent=2), encoding="utf-8")

    # relatório
    def tabela(g):
        linhas_md = ["| Modelo | Acurácia | Precisão | Recall | F1 |", "|---|---|---|---|---|"]
        for nome, r in g.iterrows():
            f = lambda m: f"{r[(m, 'mean')]:.3f} ± {r[(m, 'std')]:.3f}"
            linhas_md.append(f"| {nome} | {f('acuracia')} | {f('precisao')} | {f('recall')} | {f('f1')} |")
        return "\n".join(linhas_md)

    fracos = pc[pc < 0.5]
    md = f"""# Relatório de treino e avaliação

Validação cruzada por pessoa: em cada rodada, treino com todas menos uma e
teste nela, que o modelo não viu. Média ± desvio padrão das {len(grupos)} rodadas.
Precisão, recall e F1 são médias macro (todas as classes com o mesmo peso).

{tabela(resumo)}

## Parâmetros
- Amostras: {len(X)} ({n} classes, {len(grupos)} pessoas: {", ".join(grupos)}), formato {X.shape[1]}x{X.shape[2]}
- Épocas: {args.epocas} | variações por amostra no modelo final: {n_copias(len(X))} | semente: {args.semente}
- Modelo GRU: GRU(64) -> Dense(64) -> Dropout(0,4) -> Dense({n}, softmax)
- Referência: regressão logística sobre média e desvio de cada característica

## Taxa de acerto por classe (média das rodadas)
{chr(10).join(f"- {c}: {v:.2f}" for c, v in pc.items())}

## Limitações a registrar
- Cada rodada testa uma única pessoa; o número de amostras varia entre as rodadas.
- Só {len(grupos)} pessoas: o resultado mede generalização para poucas pessoas.
- O número de épocas foi fixado antes do teste, sem ajuste nos dados de teste.
"""
    (RESULTADOS / "relatorio_treino.md").write_text(md, encoding="utf-8")

    print("\n" + "=" * 60)
    print(tabela(resumo))
    if len(fracos):
        print("\nSinais com acerto abaixo de 50%:", ", ".join(fracos.index))
    print(f"\nRelatório: {RESULTADOS / 'relatorio_treino.md'}")
    print(f"Modelo:    {MODELOS / 'libras_gru.keras'}")


if __name__ == "__main__":
    main()