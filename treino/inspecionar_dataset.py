
import numpy as np
from pathlib import Path

caminho = Path("dados/preparado/dataset_videos.npz")

if not caminho.exists():
    print("Dataset não encontrado:", caminho.resolve())
    exit()

dataset = np.load(caminho, allow_pickle=True)

print("\n===== ESTRUTURA DO DATASET =====")

for nome in dataset.files:
    dados = dataset[nome]

    print(f"\nArray: {nome}")
    print(f"Formato: {dados.shape}")
    print(f"Tipo: {dados.dtype}")

    if dados.dtype == object:
        print("Exemplos:", dados[:3])
    elif dados.ndim == 1:
        print("Valores únicos:", np.unique(dados)[:30])

print("\n===== VERIFICAÇÃO CONCLUÍDA =====")
