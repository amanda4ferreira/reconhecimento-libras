# Relatório de treino e avaliação

Validação cruzada por articulador: em cada rodada, treino com 2 articuladores e
teste no terceiro, que o modelo não viu. Média ± desvio padrão das 3 rodadas.
Precisão, recall e F1 são médias macro (todas as classes com o mesmo peso).

| Modelo | Acurácia | Precisão | Recall | F1 |
|---|---|---|---|---|
| GRU | 0.117 ± 0.058 | 0.061 ± 0.010 | 0.117 ± 0.058 | 0.073 ± 0.021 |
| Referencia_RegLog | 0.200 ± 0.100 | 0.130 ± 0.065 | 0.200 ± 0.100 | 0.144 ± 0.073 |

## Parâmetros
- Amostras: 60 (20 classes x 3 articuladores), formato 30x132
- Épocas: 60 | variações por amostra (aumento de dados): 40 | semente: 42
- Modelo GRU: GRU(64) -> Dense(64) -> Dropout(0,4) -> Dense(20, softmax)
- Referência: regressão logística sobre média e desvio de cada característica

## Taxa de acerto por classe (fração das 3 rodadas em que o sinal foi reconhecido)
- Banana: 0.00
- Batata: 0.00
- Cafe: 0.00
- Carne: 0.00
- Dinheiro: 0.00
- Doente: 0.00
- Feijoes: 0.00
- Dor_de_garganta: 0.00
- Medicina: 0.00
- Medico: 0.00
- Medicamento: 0.00
- Leite: 0.00
- Tomate: 0.00
- Tosse: 0.00
- Sangue: 0.00
- Hospital: 0.33
- Dor_de_cabeca: 0.33
- Pagar: 0.33
- Enfermeira: 0.67
- Comprar: 0.67

## Limitações a registrar
- Cada rodada de teste tem 20 vídeos (1 por classe): a acurácia varia em passos de 5%.
- Só 3 articuladores: o resultado mede generalização para poucas pessoas.
- O número de épocas foi fixado antes do teste, sem ajuste nos dados de teste.
