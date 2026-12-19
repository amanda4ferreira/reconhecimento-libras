"""Prepara os dados coletados para o treinamento.

Uso:
    python ferramentas/preparar_dados.py

Etapas (detalhes em docs/preparacao_dados.md):
    1. valida os CSVs de dados_brutos/ e descarta amostras inválidas;
    2. organiza as mãos em dois "espaços" fixos (esquerda e direita);
    3. normaliza os pontos (posição e tamanho da mão);
    4. reamostra cada amostra para um número fixo de quadros;
    5. divide em treino / validação / teste POR PARTICIPANTE.

Gera em dados_preparados/:
    dataset.npz               X, y, classes, divisão e metadados
    metadados.csv             uma linha por amostra, com a divisão
    relatorio_preparacao.md   resumo do que foi feito
"""

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))

import config  # noqa: E402
from validar_dados import validar  # noqa: E402

ESQUERDA, DIREITA = 0, 1
NOMES_SLOT = ["maoE", "maoD"]
ROTULO_PARA_SLOT = {"Left": ESQUERDA, "Right": DIREITA}

COLUNAS_MAO = {
    mao: [
        f"hand_{mao}_landmark_{ponto}_{eixo}"
        for ponto in range(config.N_PONTOS)
        for eixo in "xyz"
    ]
    for mao in (1, 2)
}

FEATURES_POR_SLOT = config.N_PONTOS * 3 + 2 + 1   # forma + pulso (x, y) + presença


def nomes_das_features():
    nomes = []
    for slot in NOMES_SLOT:
        for ponto in range(config.N_PONTOS):
            for eixo in "xyz":
                nomes.append(f"{slot}_p{ponto}_{eixo}_norm")
        nomes += [f"{slot}_pulso_x", f"{slot}_pulso_y", f"{slot}_presente"]
    return nomes


# ---------------------------------------------------------------------
# 1) Organização das mãos em slots fixos
# ---------------------------------------------------------------------

def organizar_em_slots(grupo):
    """Devolve (T, 2, 21, 3) com NaN onde não há mão.

    O slot é definido pelo rótulo de lateralidade do MediaPipe. Se as duas
    mãos receberem o mesmo rótulo, a de menor x (na imagem) fica na esquerda.
    """

    quadros = len(grupo)
    slots = np.full((quadros, 2, config.N_PONTOS, 3), np.nan)

    pontos = {
        mao: grupo[COLUNAS_MAO[mao]].to_numpy(dtype=float).reshape(
            quadros, config.N_PONTOS, 3
        )
        for mao in (1, 2)
    }
    rotulos = {
        mao: grupo[f"hand_{mao}_handedness"].fillna("").to_numpy()
        for mao in (1, 2)
    }

    for i in range(quadros):

        maos = [
            (rotulos[mao][i], pontos[mao][i])
            for mao in (1, 2)
            if not np.isnan(pontos[mao][i]).all()
        ]

        if len(maos) == 1:
            rotulo, pts = maos[0]
            slot = ROTULO_PARA_SLOT.get(
                rotulo, ESQUERDA if pts[0, 0] < 0.5 else DIREITA
            )
            slots[i, slot] = pts

        elif len(maos) == 2:
            (r1, p1), (r2, p2) = maos

            if ROTULO_PARA_SLOT.get(r1) is not None and \
                    ROTULO_PARA_SLOT.get(r1) != ROTULO_PARA_SLOT.get(r2):
                slots[i, ROTULO_PARA_SLOT[r1]] = p1
                if ROTULO_PARA_SLOT.get(r2) is not None:
                    slots[i, ROTULO_PARA_SLOT[r2]] = p2
                else:
                    slots[i, 1 - ROTULO_PARA_SLOT[r1]] = p2
            else:
                menor, maior = (p1, p2) if p1[0, 0] <= p2[0, 0] else (p2, p1)
                slots[i, ESQUERDA] = menor
                slots[i, DIREITA] = maior

    return slots


# ---------------------------------------------------------------------
# 2) Reamostragem e 3) normalização
# ---------------------------------------------------------------------

def reamostrar_slot(serie, presente, tempos, alvo):
    """Interpola a série (T, 21, 3) nos instantes `alvo`, preenchendo lacunas."""

    plana = serie.reshape(len(serie), -1)
    saida = np.empty((len(alvo), plana.shape[1]))

    for coluna in range(plana.shape[1]):
        saida[:, coluna] = np.interp(
            alvo, tempos[presente], plana[presente, coluna]
        )

    return saida.reshape(len(alvo), config.N_PONTOS, 3)


def normalizar(pontos, largura, altura):
    """Forma da mão: pulso na origem, tamanho unitário, proporções reais.

    `pontos` está em coordenadas da imagem (0 a 1). Antes de normalizar,
    x e z são multiplicados pela largura e y pela altura do vídeo, para que
    a mão não fique "esticada" em vídeos 16:9.
    """

    px = pontos * np.array([largura, altura, largura])

    centrado = px - px[:, :1, :]

    escala = np.linalg.norm(px[:, 9, :] - px[:, 0, :], axis=1)
    escala = np.maximum(escala, 1e-6)

    return centrado / escala[:, None, None]


def processar_amostra(grupo):
    """Converte uma amostra em um array (T, F). Devolve (array, info)."""

    grupo = grupo.sort_values("frame")

    slots = organizar_em_slots(grupo)
    presentes = ~np.isnan(slots[:, :, 0, 0])            # (T, 2)

    com_alguma = presentes.any(axis=1)

    if not com_alguma.any():
        return None, {"motivo": "nenhuma mão"}

    primeiro = int(np.argmax(com_alguma))
    ultimo = len(com_alguma) - 1 - int(np.argmax(com_alguma[::-1]))

    # Apara o início e o fim sem mão
    recorte = slice(primeiro, ultimo + 1)
    slots = slots[recorte]
    presentes = presentes[recorte]
    tempos = grupo["timestamp_ms"].to_numpy(dtype=float)[recorte]

    largura = float(grupo["video_width"].iloc[0])
    altura = float(grupo["video_height"].iloc[0])

    if tempos[-1] > tempos[0]:
        alvo = np.linspace(tempos[0], tempos[-1], config.QUADROS_POR_AMOSTRA)
    else:
        alvo = np.full(config.QUADROS_POR_AMOSTRA, tempos[0])

    saida = np.zeros((config.QUADROS_POR_AMOSTRA, 2 * FEATURES_POR_SLOT))
    ativos = []

    for slot in (ESQUERDA, DIREITA):

        proporcao = presentes[:, slot].mean()
        ativo = proporcao >= config.PRESENCA_MINIMA_SLOT and presentes[:, slot].any()
        ativos.append(bool(ativo))

        if not ativo:
            continue

        bruto = reamostrar_slot(slots[:, slot], presentes[:, slot], tempos, alvo)
        forma = normalizar(bruto, largura, altura)

        inicio = slot * FEATURES_POR_SLOT
        saida[:, inicio:inicio + 63] = forma.reshape(len(alvo), 63)
        saida[:, inicio + 63:inicio + 65] = bruto[:, 0, :2]      # pulso (x, y)
        saida[:, inicio + 65] = 1.0                               # presente

    info = {
        "quadros_usados": int(ultimo - primeiro + 1),
        "mao_esquerda": ativos[ESQUERDA],
        "mao_direita": ativos[DIREITA],
    }

    return saida.astype(np.float32), info


# ---------------------------------------------------------------------
# 4) Divisão treino / validação / teste
# ---------------------------------------------------------------------

def dividir(metadados):
    """Devolve (coluna 'split', modo, avisos)."""

    rng = np.random.default_rng(config.SEMENTE)
    avisos = []

    participantes = sorted(metadados["participant_id"].unique())
    n = len(participantes)

    divisao = pd.Series("treino", index=metadados.index)

    if n >= 3:

        ordem = list(rng.permutation(participantes))

        n_teste = max(1, round(n * config.PROPORCAO_TESTE))
        n_val = max(1, round(n * config.PROPORCAO_VALIDACAO))

        teste = ordem[:n_teste]
        validacao = ordem[n_teste:n_teste + n_val]

        divisao[metadados["participant_id"].isin(teste)] = "teste"
        divisao[metadados["participant_id"].isin(validacao)] = "validacao"

        modo = "por_participante"

    else:

        modo = "por_amostra_em_blocos"

        avisos.append(
            f"Só há {n} participante(s). Com menos de 3 não dá para separar "
            "por participante, então as amostras de cada sinal foram divididas "
            "em blocos na ordem em que foram gravadas. Amostras do mesmo "
            "participante são muito parecidas: os resultados de teste ficam "
            "OTIMISTAS e só valem para pessoas já vistas no treino. Colete "
            "com mais participantes (ideal: 5 ou mais)."
        )

        for _, indices in metadados.groupby(
            ["participant_id", "label"]
        ).groups.items():

            ordenados = metadados.loc[indices].sort_values("sample_index").index
            total = len(ordenados)

            if total < 3:
                continue

            n_treino = max(1, int(total * config.FALLBACK_TREINO))
            n_val = max(1, int(total * config.FALLBACK_VALIDACAO))

            divisao[ordenados[n_treino:n_treino + n_val]] = "validacao"
            divisao[ordenados[n_treino + n_val:]] = "teste"

    for nome in ("treino", "validacao", "teste"):

        faltando = sorted(
            set(metadados["label"]) - set(metadados.loc[divisao == nome, "label"])
        )

        if faltando:
            avisos.append(
                f"Conjunto de {nome}: sem amostras de {len(faltando)} sinal(is): "
                + ", ".join(faltando[:6]) + ("..." if len(faltando) > 6 else "")
            )

    return divisao, modo, avisos


# ---------------------------------------------------------------------
# Relatório
# ---------------------------------------------------------------------

def tabela_markdown(df):
    colunas = [str(c) for c in df.columns]
    linhas = ["| " + " | ".join([df.index.name or ""] + colunas) + " |",
              "|" + "---|" * (len(colunas) + 1)]
    for indice, linha in df.iterrows():
        linhas.append(
            "| " + " | ".join([str(indice)] + [str(v) for v in linha]) + " |"
        )
    return "\n".join(linhas)


def escrever_relatorio(metadados, modo, avisos, avisos_validacao, rejeitadas):

    por_split = metadados.groupby(["split"]).agg(
        amostras=("sample_id", "count"),
        participantes=("participant_id", "nunique"),
    )

    por_classe = metadados.pivot_table(
        index="label", columns="split", values="sample_id",
        aggfunc="count", fill_value=0,
    )
    por_classe.index.name = "sinal"

    maos = metadados.assign(
        somente_E=metadados["mao_esquerda"] & ~metadados["mao_direita"],
        somente_D=~metadados["mao_esquerda"] & metadados["mao_direita"],
        duas_maos=metadados["mao_esquerda"] & metadados["mao_direita"],
    ).groupby("label")[["somente_E", "somente_D", "duas_maos"]].sum().astype(int)

    maos.insert(0, "amostras", metadados.groupby("label").size())
    maos.index.name = "sinal"

    texto = [
        "# Relatório de preparação dos dados",
        "",
        f"- Amostras no conjunto final: **{len(metadados)}**",
        f"- Amostras rejeitadas na validação: **{rejeitadas}**",
        f"- Sinais (classes): **{metadados['label'].nunique()}**",
        f"- Participantes: **{metadados['participant_id'].nunique()}**",
        f"- Modo de divisão: **{modo}**",
        "",
        "## Parâmetros",
        "",
        f"- Quadros por amostra (reamostragem): {config.QUADROS_POR_AMOSTRA}",
        f"- Presença mínima para uma mão contar: {config.PRESENCA_MINIMA_SLOT:.0%}",
        f"- Features por quadro: {2 * FEATURES_POR_SLOT} "
        f"(2 mãos × {FEATURES_POR_SLOT})",
        f"- Semente: {config.SEMENTE}",
        "",
    ]

    if avisos or avisos_validacao:
        texto += ["## Avisos", ""]
        texto += [f"- {a}" for a in avisos_validacao + avisos]
        texto.append("")

    texto += ["## Divisão dos dados", "", tabela_markdown(por_split), "",
              "## Amostras por sinal e conjunto", "",
              tabela_markdown(por_classe), "",
              "## Uso das mãos por sinal", "",
              "Mostra quantas amostras de cada sinal usam só a mão esquerda "
              "(E), só a direita (D) ou as duas. "
              "E/D seguem o rótulo do MediaPipe em imagem não espelhada.", "",
              tabela_markdown(maos), ""]

    caminho = config.PASTA_SAIDA / "relatorio_preparacao.md"
    caminho.write_text("\n".join(texto), encoding="utf-8")

    return caminho


# ---------------------------------------------------------------------
# Programa principal
# ---------------------------------------------------------------------

def main():

    dados, amostras, avisos_validacao = validar()

    aprovadas = amostras[amostras["aprovada"]]
    rejeitadas = len(amostras) - len(aprovadas)

    if aprovadas.empty:
        raise SystemExit(
            "Nenhuma amostra aprovada. Veja o relatório de validação."
        )

    arrays, linhas = [], []

    grupos = dados[dados["sample_id"].isin(aprovadas["sample_id"])].groupby(
        "sample_id", sort=False
    )

    for sample_id, grupo in grupos:

        sequencia, info = processar_amostra(grupo)

        if sequencia is None:
            rejeitadas += 1
            continue

        primeira = grupo.iloc[0]

        arrays.append(sequencia)
        linhas.append({
            "sample_id": sample_id,
            "participant_id": str(primeira["participant_id"]),
            "label": primeira["label"],
            "category": primeira["category"],
            "sample_index": int(primeira["sample_index"]),
            "quadros_originais": len(grupo),
            "quadros_usados": info["quadros_usados"],
            "mao_esquerda": info["mao_esquerda"],
            "mao_direita": info["mao_direita"],
        })

    metadados = pd.DataFrame(linhas)

    classes = sorted(metadados["label"].unique())
    indice_classe = {nome: i for i, nome in enumerate(classes)}
    metadados["y"] = metadados["label"].map(indice_classe)

    metadados["split"], modo, avisos = dividir(metadados)

    config.PASTA_SAIDA.mkdir(parents=True, exist_ok=True)

    np.savez_compressed(
        config.PASTA_SAIDA / "dataset.npz",
        X=np.stack(arrays),
        y=metadados["y"].to_numpy(dtype=np.int64),
        classes=np.array(classes),
        participantes=metadados["participant_id"].to_numpy(dtype=str),
        sample_ids=metadados["sample_id"].to_numpy(dtype=str),
        split=metadados["split"].to_numpy(dtype=str),
        feature_names=np.array(nomes_das_features()),
        parametros=np.array(json.dumps({
            "quadros_por_amostra": config.QUADROS_POR_AMOSTRA,
            "presenca_minima_slot": config.PRESENCA_MINIMA_SLOT,
            "semente": config.SEMENTE,
            "modo_divisao": modo,
        })),
    )

    metadados.to_csv(
        config.PASTA_SAIDA / "metadados.csv", index=False, sep=";",
        encoding="utf-8-sig",
    )

    relatorio = escrever_relatorio(
        metadados, modo, avisos, avisos_validacao, rejeitadas
    )

    print(f"Amostras preparadas: {len(metadados)} "
          f"(rejeitadas: {rejeitadas}) | classes: {len(classes)} | "
          f"modo: {modo}")
    print(metadados["split"].value_counts().to_string())

    for aviso in avisos:
        print("AVISO:", aviso)

    print(f"Dataset:   {config.PASTA_SAIDA / 'dataset.npz'}")
    print(f"Relatório: {relatorio}")


if __name__ == "__main__":
    main()
