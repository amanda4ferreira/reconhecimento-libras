"""
Verifica se o MediaPipe está trocando o rótulo esquerda/direita da MESMA mão
entre quadros seguidos.

Para cada par de quadros consecutivos em que há uma única mão nos dois, mas
com rótulos diferentes (esquerda -> direita ou o contrário), mede a distância
entre os pulsos. Se a distância é pequena, a mão praticamente não se moveu:
é a mesma mão com rótulo trocado.

Uso (na raiz do projeto):
    python treino/diagnostico_lateralidade.py
"""
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ARQUIVO = Path(__file__).resolve().parent / "dados" / "processado" / "pontos_maos.csv"
LIMITE = 0.10   # distância (fração da imagem) abaixo da qual é "a mesma mão"

if not ARQUIVO.exists():
    sys.exit(f"ERRO: {ARQUIVO} não encontrado.")

df = pd.read_csv(ARQUIVO, encoding="utf-8-sig", low_memory=False)
linhas = []

for (classe, video), g in df.groupby(["classe", "video"], sort=True):
    g = g.sort_values("quadro")
    e = g["mao_esquerda_detectada"].to_numpy() == 1
    d = g["mao_direita_detectada"].to_numpy() == 1
    pulso = {
        "e": np.column_stack([pd.to_numeric(g["esquerda_x_0"], errors="coerce"),
                              pd.to_numeric(g["esquerda_y_0"], errors="coerce")]),
        "d": np.column_stack([pd.to_numeric(g["direita_x_0"], errors="coerce"),
                              pd.to_numeric(g["direita_y_0"], errors="coerce")]),
    }
    so_e, so_d = e & ~d, d & ~e
    trocas = provaveis = 0
    for t in range(1, len(g)):
        if so_e[t - 1] and so_d[t]:
            dist = np.linalg.norm(pulso["e"][t - 1] - pulso["d"][t])
        elif so_d[t - 1] and so_e[t]:
            dist = np.linalg.norm(pulso["d"][t - 1] - pulso["e"][t])
        else:
            continue
        trocas += 1
        provaveis += dist < LIMITE
    linhas.append((classe, video, len(g), int(so_e.sum()), int(so_d.sum()), trocas, int(provaveis)))

r = pd.DataFrame(linhas, columns=["classe", "video", "quadros", "so_esq", "so_dir",
                                  "mudancas_de_rotulo", "provavel_troca"])
r["pct_troca"] = (100 * r["provavel_troca"] / r["quadros"]).round(1)

print("\nVídeos com troca provável de rótulo (mesma mão rotulada esquerda/direita):\n")
suspeitos = r[r["provavel_troca"] >= 3].sort_values("provavel_troca", ascending=False)
if suspeitos.empty:
    print("  Nenhum. A mão 'esquerda' que aparece sozinha é uma mão diferente da direita.")
else:
    print(suspeitos.to_string(index=False))
print(f"\nTotal: {len(suspeitos)} de {len(r)} vídeos com 3 ou mais trocas prováveis")
print(f"Trocas prováveis em todos os vídeos: {int(r['provavel_troca'].sum())}")