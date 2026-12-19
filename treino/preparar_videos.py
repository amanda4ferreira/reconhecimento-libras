"""
Transforma os pontos extraídos dos vídeos (pontos_maos.csv) em amostras
prontas para o treino: uma matriz 30 x 132 por vídeo.

Reaproveita a MESMA normalização e reamostragem de ferramentas/preparar_dados.py,
então as amostras dos vídeos e as coletadas pelo site ficam no mesmo formato.

Uso (na raiz do projeto):
    python treino/preparar_videos.py

Lê:    treino/dados/processado/pontos_maos.csv
       treino/dados/anotacoes_20_sinais.csv   (resolução dos vídeos)
Grava: treino/dados/preparado/dataset_videos.npz
       treino/dados/preparado/metadados_videos.csv

No .npz:
    X            (n, 30, 132)  características
    y            (n,)          índice da classe
    classes      (20,)         nome de cada classe
    articulador  (n,)          1, 2 ou 3 (para a validação cruzada por articulador)
    videos       (n,)          nome do vídeo de origem
"""
import re
import sys
from pathlib import Path

import numpy as np
import pandas as pd

PASTA_TREINO = Path(__file__).resolve().parent
RAIZ = PASTA_TREINO.parent
sys.path.insert(0, str(RAIZ / "ferramentas"))

import config  # noqa: E402
from preparar_dados import processar_amostra, nomes_das_features  # noqa: E402

ENTRADA = PASTA_TREINO / "dados" / "processado" / "pontos_maos.csv"
ANOTACOES = PASTA_TREINO / "dados" / "anotacoes_20_sinais.csv"
SAIDA = PASTA_TREINO / "dados" / "preparado"
LARGURA_PADRAO, ALTURA_PADRAO = 1920.0, 1080.0

# Esquerda do vídeo -> "hand_1" (Left); direita -> "hand_2" (Right),
# que é o esquema do CSV do site.
LADOS = {"esquerda": (1, "Left"), "direita": (2, "Right")}


def resolucoes():
    """(pasta_classe, user_id) -> (largura, altura)."""
    if not ANOTACOES.exists():
        return {}
    df = pd.read_csv(ANOTACOES, encoding="utf-8-sig")
    if "pasta_classe" not in df.columns:
        return {}
    return {(r.pasta_classe, r.user_id): (float(r.width), float(r.height))
            for r in df.itertuples()}


def para_esquema_do_site(g, largura, altura):
    """Converte um vídeo do pontos_maos.csv para o esquema do CSV do site."""
    out = pd.DataFrame({
        "frame": g["quadro"].to_numpy(),
        "timestamp_ms": g["tempo_ms"].to_numpy(dtype=float),
        "video_width": largura,
        "video_height": altura,
    })
    for lado, (n, rotulo) in LADOS.items():
        detectada = g[f"mao_{lado}_detectada"].to_numpy() == 1
        out[f"hand_{n}_handedness"] = np.where(detectada, rotulo, None)
        for ponto in range(config.N_PONTOS):
            for eixo in "xyz":
                valores = pd.to_numeric(g[f"{lado}_{eixo}_{ponto}"], errors="coerce").to_numpy()
                out[f"hand_{n}_landmark_{ponto}_{eixo}"] = np.where(detectada, valores, np.nan)
    return out


def main():
    if not ENTRADA.exists():
        sys.exit(f"ERRO: {ENTRADA} não encontrado. Rode extracao_pontos.py antes.")

    df = pd.read_csv(ENTRADA, encoding="utf-8-sig", low_memory=False)
    res = resolucoes()
    classes = sorted(df["classe"].unique())
    indice = {c: i for i, c in enumerate(classes)}

    X, y, arts, videos, meta = [], [], [], [], []
    rejeitados = []

    for (classe, video), g in df.groupby(["classe", "video"], sort=True):
        m = re.search(r"_Articulador(\d+)", video)
        art = int(m.group(1)) if m else 0
        larg, alt = res.get((classe, f"Articulador{art}"), (LARGURA_PADRAO, ALTURA_PADRAO))

        amostra, info = processar_amostra(para_esquema_do_site(g.sort_values("quadro"), larg, alt))
        if amostra is None:
            rejeitados.append((video, info.get("motivo", "?")))
            continue

        X.append(amostra)
        y.append(indice[classe])
        arts.append(art)
        videos.append(video)
        meta.append({"classe": classe, "video": video, "articulador": art,
                     "quadros_usados": info["quadros_usados"],
                     "mao_esquerda": info["mao_esquerda"],
                     "mao_direita": info["mao_direita"],
                     "largura": larg, "altura": alt})

    if not X:
        sys.exit("Nenhuma amostra gerada.")

    X = np.stack(X).astype(np.float32)
    SAIDA.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        SAIDA / "dataset_videos.npz",
        X=X, y=np.array(y), classes=np.array(classes),
        articulador=np.array(arts), videos=np.array(videos),
        features=np.array(nomes_das_features()),
    )
    meta = pd.DataFrame(meta)
    meta.to_csv(SAIDA / "metadados_videos.csv", index=False, encoding="utf-8-sig")

    print(f"\nAmostras geradas: {len(X)}  |  formato de X: {X.shape}")
    print(f"Classes: {len(classes)}  |  articuladores: {sorted(set(arts))}")
    print(f"Valores inválidos (NaN/inf) em X: {int((~np.isfinite(X)).sum())}")

    print("\nMãos usadas por articulador (quantas amostras usam cada mão):")
    print(meta.groupby("articulador")[["mao_esquerda", "mao_direita"]].sum().to_string())
    uma_mao = meta[~(meta.mao_esquerda & meta.mao_direita)]
    print(f"\nAmostras que usam só uma mão: {len(uma_mao)}/{len(meta)}")
    if len(uma_mao):
        print(uma_mao[["classe", "articulador", "mao_esquerda", "mao_direita"]].to_string(index=False))
    for v, motivo in rejeitados:
        print(f"REJEITADO: {v} ({motivo})")
    print(f"\nSalvo em: {SAIDA}")


if __name__ == "__main__":
    main()