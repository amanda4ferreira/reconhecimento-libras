# Relatório de treino e avaliação

Validação cruzada por pessoa: em cada rodada, treino com todas menos uma e
teste nela, que o modelo não viu. Média ± desvio padrão das 4 rodadas.
Precisão, recall e F1 são médias macro (todas as classes com o mesmo peso).

| Modelo | Acurácia | Precisão | Recall | F1 |
|---|---|---|---|---|
| GRU | 0.062 ± 0.063 | 0.020 ± 0.019 | 0.062 ± 0.063 | 0.029 ± 0.028 |
| Referencia_RegLog | 0.138 ± 0.138 | 0.084 ± 0.085 | 0.138 ± 0.138 | 0.095 ± 0.096 |

## Parâmetros
- Amostras: 61 (20 classes, 4 pessoas: Articulador1, Articulador2, Articulador3, site_P01), formato 30x132
- Épocas: 60 | variações por amostra no modelo final: 39 | semente: 42
- Modelo GRU: GRU(64) -> Dense(64) -> Dropout(0,4) -> Dense(20, softmax)
- Referência: regressão logística sobre média e desvio de cada característica

## Taxa de acerto por classe (média das rodadas)
- Banana: 0.00
- Batata: 0.00
- Cafe: 0.00
- Carne: 0.00
- Dinheiro: 0.00
- Doente: 0.00
- Dor_de_cabeca: 0.00
- Dor_de_garganta: 0.00
- Medicina: 0.00
- Feijoes: 0.00
- Medicamento: 0.00
- Leite: 0.00
- Medico: 0.00
- Sangue: 0.00
- Tomate: 0.00
- Comprar: 0.33
- Enfermeira: 0.33
- Hospital: 0.33
- Pagar: 0.33
- Tosse: 0.33

## Limitações a registrar
- Cada rodada testa uma única pessoa; o número de amostras varia entre as rodadas.
- Só 4 pessoas: o resultado mede generalização para poucas pessoas.
- O número de épocas foi fixado antes do teste, sem ajuste nos dados de teste.
