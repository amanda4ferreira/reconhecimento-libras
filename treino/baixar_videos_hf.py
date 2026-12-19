"""
Baixa os 60 vídeos dos 20 sinais a partir do Hugging Face (V-LIBRASIL raw),
usado quando o servidor da UFPE está fora do ar (erro 502).

Pré-requisito (uma vez, com o .venv ativado):
    pip install huggingface_hub

Uso (na raiz do projeto):
    python treino/baixar_videos_hf.py --listar    # só mostra a estrutura do repositório
    python treino/baixar_videos_hf.py             # baixa os vídeos

O script não assume em qual pasta do repositório os vídeos estão: ele lista
todos os arquivos e procura cada vídeo pelo nome (video_id do CSV).
Pode ficar em treino/, não depende de outros scripts.
"""

import argparse
import shutil
import csv
import sys
import unicodedata
from collections import Counter
from pathlib import Path, PurePosixPath

PASTA_TREINO = Path(__file__).resolve().parent
PASTA_DADOS = PASTA_TREINO / "dados"
ARQUIVO_ANOTACOES = PASTA_DADOS / "annotations.csv"
ARQUIVO_FILTRADO = PASTA_DADOS / "anotacoes_20_sinais.csv"
PASTA_BRUTO = PASTA_DADOS / "bruto"

# Sinais do projeto, no formato:  nome da classe na base -> nome da pasta.
# Os nomes das pastas não têm acento nem espaço de propósito: o OpenCV
# costuma falhar ao abrir vídeos em caminhos com caracteres especiais
# no Windows.
SINAIS = {
    # Farmácia / comércio
    "Medicamento": "Medicamento",
    "Medicina": "Medicina",
    "Comprar": "Comprar",
    "Pagar": "Pagar",
    "Dinheiro": "Dinheiro",
    # Saúde
    "Hospital": "Hospital",
    "Médico (doutor)": "Medico",  # na base, "Médico" se chama "Médico (doutor)"
    "Enfermeira": "Enfermeira",
    "Sangue": "Sangue",
    "Doente": "Doente",
    "Tosse": "Tosse",
    "Dor de cabeça": "Dor_de_cabeca",
    "Dor de garganta": "Dor_de_garganta",
    # Supermercado
    "Banana": "Banana",
    "Batata": "Batata",
    "Café": "Cafe",
    "Carne": "Carne",
    "Leite": "Leite",
    "Feijões": "Feijoes",
    "Tomate": "Tomate",
}


def normalizar(texto):
    texto = unicodedata.normalize("NFKD", str(texto))
    texto = "".join(c for c in texto if not unicodedata.combining(c))
    return texto.strip().lower()


def ler_anotacoes():
    if not ARQUIVO_ANOTACOES.exists():
        sys.exit(f"ERRO: {ARQUIVO_ANOTACOES} não encontrado.")
    with open(ARQUIVO_ANOTACOES, "r", encoding="utf-8-sig", newline="") as f:
        leitor = csv.DictReader(f)
        colunas = leitor.fieldnames
        registros = list(leitor)
    obrigatorias = {"class", "user_id", "url_download"}
    faltando = obrigatorias - set(colunas or [])
    if faltando:
        sys.exit(f"ERRO: colunas ausentes em annotations.csv: {sorted(faltando)}")
    return colunas, registros


def selecionar(registros):
    """Devolve (selecionados, resumo). Comparação sem acento e sem maiúsculas."""
    por_classe = {}
    for r in registros:
        por_classe.setdefault(normalizar(r["class"]), []).append(r)

    selecionados, resumo = [], []
    for classe_base, pasta in SINAIS.items():
        encontrados = por_classe.get(normalizar(classe_base), [])
        for r in encontrados:
            r = dict(r)
            r["pasta_classe"] = pasta
            selecionados.append(r)
        resumo.append((classe_base, pasta, encontrados))
    return selecionados, resumo


def salvar_filtrado(colunas, selecionados):
    campos = list(colunas) + ["pasta_classe"]
    with open(ARQUIVO_FILTRADO, "w", encoding="utf-8-sig", newline="") as f:
        escritor = csv.DictWriter(f, fieldnames=campos)
        escritor.writeheader()
        escritor.writerows(selecionados)


def caminho_destino(r):
    return PASTA_BRUTO / r["pasta_classe"] / f"{r['pasta_classe']}_{r['user_id']}.mp4"




REPOSITORIOS = ["SchberGg/v-librasil-raw", "ibmectech/v-librasil-raw"]


def achar_repositorio():
    try:
        from huggingface_hub import list_repo_files
    except ImportError:
        sys.exit("Falta a biblioteca. Rode: pip install huggingface_hub")

    for repo in REPOSITORIOS:
        try:
            arquivos = list(list_repo_files(repo, repo_type="dataset"))
            print(f"Repositório acessado: {repo} ({len(arquivos)} arquivos)")
            return repo, arquivos
        except Exception as erro:
            print(f"Não consegui acessar {repo}: {type(erro).__name__}: {erro}")
    sys.exit("Nenhum repositório acessível.")


def indexar_por_nome(arquivos):
    """nome do arquivo -> caminho completo dentro do repositório."""
    return {PurePosixPath(a).name: a for a in arquivos}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--listar", action="store_true", help="só mostra a estrutura e o que foi encontrado")
    args = ap.parse_args()

    colunas, registros = ler_anotacoes()
    selecionados, _ = selecionar(registros)
    salvar_filtrado(colunas, selecionados)
    print(f"{len(selecionados)} vídeos selecionados.\n")

    repo, arquivos = achar_repositorio()

    extensoes = Counter(PurePosixPath(a).suffix.lower() for a in arquivos)
    pastas = Counter(str(PurePosixPath(a).parent) for a in arquivos)
    print(f"Tipos de arquivo: {dict(extensoes)}")
    print("Pastas (arquivos em cada):", dict(pastas.most_common(10)))
    print("Exemplos:", arquivos[:5], "\n")

    indice = indexar_por_nome(arquivos)
    achados, ausentes = [], []
    for r in selecionados:
        # tenta pelo video_id; se não houver, pelo video_name da base
        caminho = indice.get(r["video_id"]) or indice.get(r.get("video_name", ""))
        (achados if caminho else ausentes).append((r, caminho))

    print(f"Encontrados no repositório: {len(achados)}/{len(selecionados)}")
    for r, _ in ausentes:
        print(f"  NÃO ENCONTRADO: {r['class']} / {r['user_id']} ({r['video_id']})")

    if args.listar or not achados:
        if not achados:
            print("\nNenhum vídeo encontrado: este repositório talvez tenha só as anotações.")
        return

    from huggingface_hub import hf_hub_download

    print()
    novos = pulados = 0
    falhas = []
    for i, (r, caminho) in enumerate(achados, 1):
        destino = caminho_destino(r)
        nome = f"{destino.parent.name}/{destino.name}"
        if destino.exists() and destino.stat().st_size > 0:
            pulados += 1
            print(f"[{i}/{len(achados)}] já existe: {nome}")
            continue
        print(f"[{i}/{len(achados)}] baixando: {nome}")
        try:
            origem = hf_hub_download(repo, caminho, repo_type="dataset")
            destino.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(origem, destino)
            novos += 1
        except Exception as erro:
            print(f"    falhou: {type(erro).__name__}: {erro}")
            falhas.append(nome)

    print("\n" + "=" * 50)
    print(f"Baixados agora: {novos} | Já existiam: {pulados} | Falhas: {len(falhas)} | "
          f"Não encontrados: {len(ausentes)}")
    print("=" * 50)


if __name__ == "__main__":
    main()