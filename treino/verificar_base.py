
import csv
import unicodedata
from pathlib import Path
from collections import Counter

# Localização do arquivo CSV
arquivo = Path(__file__).parent / "dados" / "annotations.csv"

if not arquivo.exists():
    print("ERRO: annotations.csv não encontrado!")
    print("Verifique se ele está dentro de treino/dados/")
    raise SystemExit

def normalizar(texto):
    texto = unicodedata.normalize("NFKD", str(texto))
    texto = "".join(c for c in texto if not unicodedata.combining(c))
    return texto.strip().lower()

# Vocabulário selecionado para o projeto
sinais = {
    "Farmácia": ["farmacia"],
    "Remédio": ["remedio"],
    "Comprimido": ["comprimido"],
    "Receita médica": ["receita medica", "receita"],
    "Dor": ["dor"],
    "Febre": ["febre"],
    "Arroz": ["arroz"],
    "Feijão": ["feijao"],
    "Leite": ["leite"],
    "Água": ["agua"],
    "Pão": ["pao"],
    "Carne": ["carne"],
    "Açúcar": ["acucar"],
    "Médico": ["medico"],
    "Hospital": ["hospital"],
    "Consulta": ["consulta"],
    "Vacina": ["vacina"],
    "Sangue": ["sangue"],
    "Enfermeiro": ["enfermeiro"],
    "Saúde": ["saude"]
}

# Leitura do CSV
with open(arquivo, "r", encoding="utf-8-sig", newline="") as f:
    amostra = f.read(4096)
    f.seek(0)

    try:
        dialect = csv.Sniffer().sniff(amostra)
    except csv.Error:
        dialect = csv.excel

    leitor = csv.DictReader(f, dialect=dialect)
    registros = list(leitor)

if not registros or "class" not in registros[0]:
    print("ERRO: não foi encontrada a coluna 'class'.")
    raise SystemExit

print(f"\nTotal de registros: {len(registros)}")

classes = sorted(set(r["class"] for r in registros))
selecionados = []

print("\n========== RESULTADO DA BUSCA ==========\n")

for nome, aliases in sinais.items():
    encontrados = [
        r for r in registros
        if normalizar(r["class"]) in aliases
    ]

    selecionados.extend(encontrados)

    articuladores = Counter(
        r.get("user_id", "Não informado")
        for r in encontrados
    )

    if encontrados:
        print(f"[ENCONTRADO] {nome}: {len(encontrados)} vídeos")
        print(f"  Articuladores: {dict(articuladores)}")
        print(f"  Classes: {sorted(set(r['class'] for r in encontrados))}")
    else:
        print(f"[NÃO ENCONTRADO] {nome}")

# Salvar somente os registros encontrados
saida = arquivo.parent / "anotacoes_20_sinais.csv"

if selecionados:
    with open(saida, "w", encoding="utf-8-sig", newline="") as f:
        escritor = csv.DictWriter(
            f,
            fieldnames=registros[0].keys()
        )
        escritor.writeheader()
        escritor.writerows(selecionados)

print("\n========================================")
print(f"Total de vídeos selecionados: {len(selecionados)}")
print(f"Arquivo filtrado: {saida}")
print("========================================")
