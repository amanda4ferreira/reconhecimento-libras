from pathlib import Path
import re
import unicodedata
import pandas as pd
import requests
from tqdm import tqdm

# Este script seleciona e baixa somente os vídeos dos 20 sinais do TCC.
# Estrutura esperada:
# projeto/
#   treino/
#     baixar_videos.py
#     dados/
#       annotations.csv
#       bruto/

PASTA_SCRIPT = Path(__file__).resolve().parent
PASTA_DADOS = PASTA_SCRIPT / "dados"
ARQUIVO_ANNOTATIONS = PASTA_DADOS / "annotations.csv"
ARQUIVO_SELECIONADOS = PASTA_DADOS / "anotacoes_20_sinais.csv"
PASTA_VIDEOS = PASTA_DADOS / "bruto"

# Nome do sinal no projeto : nome(s) que podem aparecer na coluna "class"
SINAIS = {
    "Medicamento": ["Medicamento"],
    "Medicina": ["Medicina"],
    "Comprar": ["Comprar"],
    "Pagar": ["Pagar"],
    "Dinheiro": ["Dinheiro"],
    "Hospital": ["Hospital"],
    "Médico (doutor)": ["Médico (doutor)", "Médico", "Doutor"],
    "Enfermeira": ["Enfermeira"],
    "Sangue": ["Sangue"],
    "Doente": ["Doente"],
    "Tosse": ["Tosse"],
    "Dor de cabeça": ["Dor de cabeça"],
    "Dor de garganta": ["Dor de garganta"],
    "Banana": ["Banana"],
    "Batata": ["Batata"],
    "Café": ["Café"],
    "Carne": ["Carne"],
    "Leite": ["Leite"],
    "Feijões": ["Feijões"],
    "Tomate": ["Tomate"],
}


def normalizar(texto):
    """Remove acentos e diferenças de caixa/pontuação para comparar nomes."""
    texto = unicodedata.normalize("NFD", str(texto))
    texto = "".join(
        caractere for caractere in texto
        if unicodedata.category(caractere) != "Mn"
    )
    return re.sub(r"[^a-zA-Z0-9]+", " ", texto).lower().strip()


def main():
    if not ARQUIVO_ANNOTATIONS.exists():
        print(f"ERRO: não encontrei o arquivo:\n{ARQUIVO_ANNOTATIONS}")
        print("Coloque annotations.csv dentro da pasta treino/dados.")
        return

    print("Lendo annotations.csv...")
    df = pd.read_csv(ARQUIVO_ANNOTATIONS)

    colunas_obrigatorias = {"class", "video_name", "url_download"}
    faltando = colunas_obrigatorias - set(df.columns)
    if faltando:
        print("ERRO: faltam colunas no CSV:", ", ".join(sorted(faltando)))
        print("Colunas encontradas:", ", ".join(df.columns))
        return

    df["classe_normalizada"] = df["class"].map(normalizar)
    registros = []

    for nome_projeto, nomes_base in SINAIS.items():
        nomes_normalizados = {normalizar(nome) for nome in nomes_base}
        encontrados = df[df["classe_normalizada"].isin(nomes_normalizados)].copy()

        if encontrados.empty:
            print(f"AVISO: sinal não encontrado na base: {nome_projeto}")
            continue

        encontrados["classe_projeto"] = nome_projeto
        registros.append(encontrados)

    if not registros:
        print("Nenhum vídeo dos sinais selecionados foi encontrado.")
        return

    selecionados = pd.concat(registros, ignore_index=True)
    selecionados.drop(columns=["classe_normalizada"], inplace=True)
    PASTA_DADOS.mkdir(parents=True, exist_ok=True)
    selecionados.to_csv(
        ARQUIVO_SELECIONADOS,
        index=False,
        encoding="utf-8-sig"
    )

    print("\nResumo dos vídeos encontrados:")
    resumo = selecionados.groupby("classe_projeto").size()

    for classe in SINAIS:
        print(f"  {classe}: {int(resumo.get(classe, 0))} vídeo(s)")

    print(f"\nTotal selecionado: {len(selecionados)} vídeos")
    print(f"CSV filtrado salvo em: {ARQUIVO_SELECIONADOS}")

    resposta = input("\nDeseja baixar esses vídeos agora? (s/n): ").strip().lower()

    if resposta != "s":
        print("Download cancelado. O CSV filtrado foi criado.")
        return

    PASTA_VIDEOS.mkdir(parents=True, exist_ok=True)
    erros = []

    for _, linha in tqdm(
        selecionados.iterrows(),
        total=len(selecionados),
        desc="Baixando"
    ):
        classe = str(linha["classe_projeto"])
        url = str(linha["url_download"]).strip()
        nome_video = Path(str(linha["video_id"])).name

        if not url or url.lower() == "nan":
            erros.append(f"{nome_video}: URL vazia")
            continue

        pasta_classe = PASTA_VIDEOS / classe
        pasta_classe.mkdir(parents=True, exist_ok=True)
        destino = pasta_classe / nome_video

        if destino.exists() and destino.stat().st_size > 0:
            continue  # não baixa novamente arquivos já existentes

        try:
            resposta_http = requests.get(url, stream=True, timeout=60)
            resposta_http.raise_for_status()

            with open(destino, "wb") as arquivo:
                for bloco in resposta_http.iter_content(chunk_size=1024 * 64):
                    if bloco:
                        arquivo.write(bloco)

            if destino.stat().st_size == 0:
                destino.unlink()
                erros.append(f"{nome_video}: arquivo baixado vazio")

        except requests.RequestException as erro:
            if destino.exists():
                destino.unlink()
            erros.append(f"{nome_video}: {erro}")

    print("\nDownload finalizado.")
    print(f"Vídeos organizados em: {PASTA_VIDEOS}")

    if erros:
        print(f"\nOcorreram {len(erros)} erro(s):")
        for erro in erros:
            print(" -", erro)
    else:
        print("Nenhum erro informado durante os downloads.")


if __name__ == "__main__":
    main()