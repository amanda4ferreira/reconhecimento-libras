# Preparação dos dados

Este documento descreve o que `ferramentas/validar_dados.py` e
`ferramentas/preparar_dados.py` fazem, e por quê. Os parâmetros ficam em
`ferramentas/config.py`.

## 1. Formato do CSV coletado

Separador `;`, codificação UTF-8 com BOM. **Uma linha por quadro.**

| Coluna | Significado |
|---|---|
| `sample_id` | Identifica a amostra: `participante_sinal_NNN` |
| `participant_id` | Código do participante |
| `label`, `category` | Sinal gravado e sua categoria |
| `sample_index` | Número da amostra desse sinal para o participante |
| `recorded_at` | Data e hora da gravação (ISO 8601, UTC) |
| `valid` | `1` se passou nos critérios do site, `0` se foi guardada com aviso |
| `video_width`, `video_height` | Resolução do vídeo (usada na normalização) |
| `frame`, `timestamp_ms` | Número do quadro e tempo desde o início da gravação |
| `hand_count` | Mãos detectadas no quadro (0, 1 ou 2) |
| `hand_N_handedness` | Lateralidade dada pelo MediaPipe (`Left`/`Right`) |
| `hand_N_landmark_P_x/y/z` | Ponto `P` (0 a 20) da mão `N` (1 ou 2). x e y de 0 a 1 |

## 2. Validação

Uma amostra é **rejeitada** se tiver:

- menos de 20 quadros;
- mais de 20% dos quadros sem nenhuma mão;
- rótulo ou participante inconsistentes, ou quadros faltando;
- coordenadas vazias em quadros que dizem ter mão;
- marca `valid = 0` do site (sem outro motivo).

Quadros repetidos (o mesmo CSV baixado duas vezes) são removidos. Arquivos no
formato antigo, sem as colunas novas, são ignorados com aviso.

## 3. Preparação

1. **Duas mãos em espaços fixos.** Toda amostra tem sempre dois "espaços":
   mão esquerda e mão direita, conforme a lateralidade do MediaPipe. Se as
   duas mãos recebem o mesmo rótulo, a de menor `x` fica na esquerda. Um sinal
   de uma mão deixa o outro espaço zerado, com a marca `presente = 0`. Um
   espaço só é usado se a mão aparece em pelo menos 30% dos quadros.
   > O MediaPipe supõe imagem espelhada. Como o site grava a imagem sem
   > espelhar, "esquerda" aqui costuma ser a mão **direita** do participante.
   > Isso é consistente em todos os dados, então não atrapalha o treino.
2. **Aparar.** Quadros sem mão no começo e no fim são cortados.
3. **Reamostrar para 30 quadros.** Interpolação linear no tempo. Lacunas no
   meio (a mão some por instantes) são preenchidas por interpolação.
4. **Normalizar a forma da mão.** Os pontos são convertidos para a proporção
   real da imagem (x e z × largura, y × altura), o pulso vira a origem e o
   tamanho é dividido pela distância pulso → base do dedo médio (pontos 0 e 9).
   Assim o formato da mão não depende da distância da câmera.
5. **Guardar a posição.** Além da forma, o pulso (x, y na imagem) é mantido,
   porque o lugar onde o sinal é feito faz parte do sinal.

Cada amostra vira uma matriz `30 × 132`: por mão, 63 valores de forma, 2 de
posição do pulso e 1 de presença.

## 4. Divisão treino / validação / teste

A divisão é **por participante**: todas as amostras de uma pessoa ficam no
mesmo conjunto (60% / 20% / 20% dos participantes, sorteio com semente fixa).
Isso evita que gravações quase idênticas da mesma pessoa apareçam no treino e
no teste, o que inflaria o resultado.

Com **menos de 3 participantes** isso não é possível. Os scripts então dividem
em blocos, na ordem de gravação, e avisam que os resultados serão otimistas.
Colete com 5 participantes ou mais.

## 5. Como carregar o resultado

```python
import numpy as np

d = np.load("dados_preparados/dataset.npz")
X, y, split = d["X"], d["y"], d["split"]      # X: (amostras, 30, 132)

X_treino = X[split == "treino"]
y_treino = y[split == "treino"]
classes = d["classes"]                          # nome de cada índice de y
```
