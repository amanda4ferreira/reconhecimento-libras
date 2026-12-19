import csv
from pathlib import Path

arquivo = Path(__file__).parent / "dados" / "annotations.csv"

with open(arquivo, "r", encoding="utf-8-sig", newline="") as f:
    leitor = csv.DictReader(f)
    classes = sorted(set(
        registro["class"]
        for registro in leitor
        if registro["class"].strip()
    ))

print(f"\nTotal de classes encontradas: {len(classes)}\n")

for classe in classes:
    print(classe)

# Salvar a lista em um arquivo de texto
saida = arquivo.parent / "lista_classes.txt"

with open(saida, "w", encoding="utf-8") as f:
    for classe in classes:
        f.write(classe + "\n")

print(f"\nLista salva em: {saida}")