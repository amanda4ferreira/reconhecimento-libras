"""Configurações da preparação dos dados.

Altere aqui os parâmetros; os scripts leem tudo deste arquivo.
"""

from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent

# Pastas (a pasta de dados brutos NÃO deve ir para o repositório público)
PASTA_BRUTA = RAIZ / "dados_brutos"
PASTA_SAIDA = RAIZ / "dados_preparados"

# ---------------------------------------------------------------------
# Validação (devem ser iguais ou mais rígidos que os critérios do site)
# ---------------------------------------------------------------------
MIN_QUADROS = 20             # mínimo de quadros por amostra
LIMITE_SEM_MAO = 0.20        # proporção máxima de quadros sem nenhuma mão

# ---------------------------------------------------------------------
# Representação dos dados
# ---------------------------------------------------------------------
QUADROS_POR_AMOSTRA = 30     # toda amostra é reamostrada para T quadros
PRESENCA_MINIMA_SLOT = 0.30  # uma mão só conta se aparece em >= 30% dos quadros

# ---------------------------------------------------------------------
# Divisão treino / validação / teste (feita POR PARTICIPANTE)
# ---------------------------------------------------------------------
PROPORCAO_VALIDACAO = 0.20
PROPORCAO_TESTE = 0.20
SEMENTE = 42

# Só usado quando há menos de 3 participantes (veja docs/preparacao_dados.md)
FALLBACK_TREINO = 0.70
FALLBACK_VALIDACAO = 0.15

# ---------------------------------------------------------------------
# Esquema do CSV gerado pelo site
# ---------------------------------------------------------------------
COLUNAS_META = [
    "sample_id", "participant_id", "label", "category", "sample_index",
    "recorded_at", "valid", "video_width", "video_height",
    "frame", "timestamp_ms", "hand_count",
]

N_PONTOS = 21
