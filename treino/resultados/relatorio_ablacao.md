# Ablação de características

Validação cruzada por articulador (treino com 2, teste no 3º). Médias das 3 rodadas
(e de 1 semente(s) no GRU). Acaso: 5.0% de acurácia.
Cada rodada de teste tem 20 vídeos, então 1 acerto = 5 pontos percentuais:
diferenças de poucos pontos NÃO são conclusivas.

## Regressão logística
| Conjunto | Acurácia | Precisão | Recall | F1 | teste Art1 | teste Art2 | teste Art3 |
|---|---|---|---|---|---|---|---|
| E só corpo | 0.283 | 0.188 | 0.283 | 0.215 | 0.100 | 0.400 | 0.350 |
| F forma + corpo + vel. de tudo | 0.233 | 0.153 | 0.233 | 0.174 | 0.150 | 0.250 | 0.300 |
| D forma + corpo + vel. do corpo | 0.217 | 0.142 | 0.217 | 0.160 | 0.150 | 0.250 | 0.250 |
| B forma + pulso na imagem (atual) | 0.200 | 0.130 | 0.200 | 0.144 | 0.100 | 0.200 | 0.300 |
| A forma da mão | 0.183 | 0.112 | 0.183 | 0.127 | 0.100 | 0.200 | 0.250 |
| C forma + corpo | 0.183 | 0.101 | 0.183 | 0.121 | 0.100 | 0.200 | 0.250 |

## GRU
| Conjunto | Acurácia | Precisão | Recall | F1 | teste Art1 | teste Art2 | teste Art3 |
|---|---|---|---|---|---|---|---|
| D forma + corpo + vel. do corpo | 0.167 | 0.094 | 0.167 | 0.108 | 0.050 | 0.200 | 0.250 |
| E só corpo | 0.150 | 0.084 | 0.150 | 0.099 | 0.150 | 0.200 | 0.100 |
| A forma da mão | 0.133 | 0.088 | 0.133 | 0.098 | 0.100 | 0.200 | 0.100 |
| F forma + corpo + vel. de tudo | 0.133 | 0.086 | 0.133 | 0.096 | 0.000 | 0.200 | 0.200 |
| C forma + corpo | 0.100 | 0.035 | 0.100 | 0.046 | 0.050 | 0.100 | 0.150 |
| B forma + pulso na imagem (atual) | 0.050 | 0.050 | 0.050 | 0.050 | 0.000 | 0.100 | 0.050 |

## Como ler
- Se **C** (forma + corpo) for bem melhor que **B** (atual): a posição das mãos em
  relação ao corpo é o que faltava; ela entra no site com a pose do MediaPipe.
- Se **E** (só corpo) for bom: parte dos sinais se distingue pelo lugar onde a
  mão está, mais do que pela forma.
- Se **A** (só forma) for tão bom quanto os outros: a posição não ajudou.
- Se nada passar de ~20%: o gargalo são os dados (poucos articuladores), e o
  próximo passo é coletar mais pessoas.
