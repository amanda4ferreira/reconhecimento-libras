"""
Confere a qualidade da extração de pontos: em quantos quadros de cada vídeo
o MediaPipe detectou ao menos uma mão.

Uso (na raiz do projeto):
    python treino/verificar_extracao.py

Lê:    treino/dados/processado/pontos_maos.csv
Grava: treino/dados/processado/relatorio_extracao.csv
"""
import csv
import sys
from collections import defaultdict
from pathlib import Path

PASTA = Path(__file__).resolve().parent
ARQUIVO = PASTA / "dados" / "processado" / "pontos_maos.csv"
SAIDA = PASTA / "dados" / "processado" / "relatorio_extracao.csv"
LIMITE_ALERTA = 0.60   # alerta se menos de 60% dos quadros tiverem mão
MIN_QUADROS = 20       # alerta se o vídeo tiver menos quadros que isso

if not ARQUIVO.exists():
    sys.exit(f"ERRO: {ARQUIVO} não encontrado. Rode extracao_pontos.py antes.")

videos = defaultdict(lambda: {"q": 0, "alguma": 0, "duas": 0, "esq": 0, "dir": 0})
with open(ARQUIVO, newline="", encoding="utf-8-sig") as f:
    for r in csv.DictReader(f):
        v = videos[(r["classe"], r["video"])]
        e, d = r["mao_esquerda_detectada"] == "1", r["mao_direita_detectada"] == "1"
        v["q"] += 1
        v["esq"] += e
        v["dir"] += d
        v["alguma"] += e or d
        v["duas"] += e and d

linhas = []
for (classe, video), v in sorted(videos.items()):
    linhas.append({
        "classe": classe, "video": video, "quadros": v["q"],
        "pct_com_mao": round(100 * v["alguma"] / v["q"], 1),
        "pct_duas_maos": round(100 * v["duas"] / v["q"], 1),
        "pct_esquerda": round(100 * v["esq"] / v["q"], 1),
        "pct_direita": round(100 * v["dir"] / v["q"], 1),
    })

with open(SAIDA, "w", newline="", encoding="utf-8-sig") as f:
    w = csv.DictWriter(f, fieldnames=list(linhas[0]))
    w.writeheader()
    w.writerows(linhas)

print(f"\n{'Classe':<17}{'Vídeo':<30}{'Quadros':>8}{'Com mão':>9}{'2 mãos':>8}")
print("-" * 72)
alertas = []
for l in linhas:
    flag = ""
    if l["pct_com_mao"] < LIMITE_ALERTA * 100 or l["quadros"] < MIN_QUADROS:
        flag = "  <-- ATENÇÃO"
        alertas.append(l)
    print(f"{l['classe']:<17}{l['video']:<30}{l['quadros']:>8}"
          f"{l['pct_com_mao']:>8.1f}%{l['pct_duas_maos']:>7.1f}%{flag}")

por_classe = defaultdict(list)
for l in linhas:
    por_classe[l["classe"]].append(l)
print("\nResumo por classe")
print(f"{'Classe':<17}{'Vídeos':>7}{'Com mão (média)':>17}")
for c, ls in sorted(por_classe.items()):
    print(f"{c:<17}{len(ls):>7}{sum(x['pct_com_mao'] for x in ls)/len(ls):>16.1f}%")

print("\n" + "=" * 50)
print(f"Vídeos: {len(linhas)} | Classes: {len(por_classe)} | Com alerta: {len(alertas)}")
extras = [c for c, ls in por_classe.items() if len(ls) != 3]
if extras:
    print(f"Classes com número de vídeos diferente de 3: {sorted(extras)}")
print(f"Relatório salvo em: {SAIDA}")