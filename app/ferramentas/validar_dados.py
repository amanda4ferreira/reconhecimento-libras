"""Valida os CSVs coletados no site e separa as amostras utilizáveis.

Uso:
    python ferramentas/validar_dados.py

Lê todos os arquivos *.csv de dados_brutos/, confere o formato, remove
duplicatas e aplica os critérios de qualidade. Gera:
    dados_preparados/relatorio_validacao.md
    dados_preparados/amostras.csv   (uma linha por amostra, com o motivo
                                     quando ela é rejeitada)
"""

import sys
import warnings
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))

import config  # noqa: E402

# O CSV tem ~270 colunas; o aviso de fragmentação do pandas não é útil aqui
warnings.filterwarnings("ignore", category=pd.errors.PerformanceWarning)


def colunas_esperadas():
    colunas = list(config.COLUNAS_META)
    for mao in (1, 2):
        colunas.append(f"hand_{mao}_handedness")
        for ponto in range(config.N_PONTOS):
            for eixo in "xyz":
                colunas.append(f"hand_{mao}_landmark_{ponto}_{eixo}")
    return colunas


def carregar_csvs(pasta=None):
    """Lê todos os CSVs da pasta e devolve (dados, avisos)."""

    pasta = Path(pasta or config.PASTA_BRUTA)
    arquivos = sorted(pasta.glob("*.csv"))
    avisos = []

    if not arquivos:
        raise SystemExit(
            f"Nenhum arquivo .csv encontrado em {pasta}.\n"
            "Baixe os CSVs no site e coloque-os nessa pasta."
        )

    esperadas = colunas_esperadas()
    tabelas = []

    for arquivo in arquivos:

        tabela = pd.read_csv(
            arquivo, sep=";", encoding="utf-8-sig", dtype={"participant_id": str}
        )

        faltando = [c for c in esperadas if c not in tabela.columns]

        if faltando:
            avisos.append(
                f"{arquivo.name}: ignorado (formato antigo ou incompleto; "
                f"faltam {len(faltando)} colunas, ex.: {faltando[0]})."
            )
            continue

        tabela = tabela.assign(arquivo=arquivo.name)
        tabelas.append(tabela)

    if not tabelas:
        raise SystemExit("Nenhum arquivo com o formato esperado.\n" + "\n".join(avisos))

    dados = pd.concat(tabelas, ignore_index=True)

    # O mesmo CSV baixado duas vezes (ou dois CSVs com as mesmas amostras)
    antes = len(dados)
    dados = dados.drop_duplicates(subset=["sample_id", "frame"], keep="first")

    if len(dados) < antes:
        avisos.append(
            f"{antes - len(dados)} quadros duplicados removidos "
            "(mesmo sample_id e frame em mais de um arquivo)."
        )

    return dados, avisos


def avaliar_amostras(dados):
    """Resumo por amostra, com o status e o motivo da rejeição."""

    linhas = []

    for sample_id, grupo in dados.groupby("sample_id", sort=False):

        primeira = grupo.iloc[0]
        total = len(grupo)
        sem_mao = int((grupo["hand_count"] == 0).sum())
        proporcao = sem_mao / total

        motivos = []

        if total < config.MIN_QUADROS:
            motivos.append(f"poucos quadros ({total})")

        if proporcao > config.LIMITE_SEM_MAO:
            motivos.append(f"{proporcao:.0%} dos quadros sem mão")

        if grupo[["label", "participant_id"]].nunique().max() > 1:
            motivos.append("rótulo ou participante inconsistente")

        if (grupo["frame"].diff().dropna() != 1).any():
            motivos.append("quadros fora de ordem ou faltando")

        com_mao = grupo[grupo["hand_count"] > 0]

        if len(com_mao) and com_mao["hand_1_landmark_0_x"].isna().any():
            motivos.append("coordenadas vazias")

        if int(primeira["valid"]) == 0 and not motivos:
            motivos.append("marcada como inválida no site")

        linhas.append({
            "sample_id": sample_id,
            "participant_id": str(primeira["participant_id"]),
            "label": primeira["label"],
            "category": primeira["category"],
            "sample_index": int(primeira["sample_index"]),
            "arquivo": primeira["arquivo"],
            "quadros": total,
            "quadros_sem_mao": sem_mao,
            "proporcao_sem_mao": round(proporcao, 3),
            "duas_maos": int((grupo["hand_count"] == 2).sum()),
            "aprovada": not motivos,
            "motivo_rejeicao": "; ".join(motivos),
        })

    return pd.DataFrame(linhas)


def escrever_relatorio(amostras, avisos, caminho):

    aprovadas = amostras[amostras["aprovada"]]
    rejeitadas = amostras[~amostras["aprovada"]]

    linhas = [
        "# Relatório de validação dos dados",
        "",
        f"- Amostras encontradas: **{len(amostras)}**",
        f"- Aprovadas: **{len(aprovadas)}**",
        f"- Rejeitadas: **{len(rejeitadas)}**",
        f"- Participantes: **{amostras['participant_id'].nunique()}**",
        f"- Sinais (classes): **{amostras['label'].nunique()}**",
        "",
        "Critérios: "
        f"mínimo de {config.MIN_QUADROS} quadros e no máximo "
        f"{config.LIMITE_SEM_MAO:.0%} dos quadros sem mão.",
        "",
    ]

    if avisos:
        linhas += ["## Avisos", ""] + [f"- {a}" for a in avisos] + [""]

    if len(rejeitadas):
        linhas += ["## Amostras rejeitadas", "",
                   "| sample_id | motivo |", "|---|---|"]
        for _, r in rejeitadas.iterrows():
            linhas.append(f"| {r['sample_id']} | {r['motivo_rejeicao']} |")
        linhas.append("")

    tabela = (
        aprovadas.pivot_table(
            index="label", columns="participant_id",
            values="sample_id", aggfunc="count", fill_value=0,
        )
    )

    linhas += ["## Amostras aprovadas por sinal e participante", ""]
    linhas.append("| sinal | " + " | ".join(tabela.columns) + " | total |")
    linhas.append("|---|" + "---|" * (len(tabela.columns) + 1))

    for sinal, linha in tabela.iterrows():
        linhas.append(
            f"| {sinal} | " + " | ".join(str(int(v)) for v in linha)
            + f" | {int(linha.sum())} |"
        )

    caminho.write_text("\n".join(linhas) + "\n", encoding="utf-8")


def validar(pasta=None, escrever=True):
    """Executa a validação. Devolve (dados, amostras, avisos)."""

    dados, avisos = carregar_csvs(pasta)
    amostras = avaliar_amostras(dados)

    if escrever:
        config.PASTA_SAIDA.mkdir(parents=True, exist_ok=True)
        amostras.to_csv(
            config.PASTA_SAIDA / "amostras.csv", index=False, sep=";",
            encoding="utf-8-sig",
        )
        escrever_relatorio(
            amostras, avisos, config.PASTA_SAIDA / "relatorio_validacao.md"
        )

    return dados, amostras, avisos


if __name__ == "__main__":

    _, amostras, avisos = validar()

    aprovadas = int(amostras["aprovada"].sum())

    print(f"Amostras: {len(amostras)} | aprovadas: {aprovadas} | "
          f"rejeitadas: {len(amostras) - aprovadas}")

    for aviso in avisos:
        print("AVISO:", aviso)

    print(f"Relatório: {config.PASTA_SAIDA / 'relatorio_validacao.md'}")
