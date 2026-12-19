
import numpy as np
import tensorflow as tf
from pathlib import Path
from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    classification_report
)

# ==========================================
# CONFIGURAÇÕES
# ==========================================

PASTA = Path(__file__).resolve().parent
CAMINHO_DATASET = PASTA / "dados" / "preparado" / "dataset_videos.npz"
PASTA_MODELOS = PASTA / "modelos"

EPOCAS = 60
BATCH_SIZE = 8

SEMENTE = 42

np.random.seed(SEMENTE)
tf.random.set_seed(SEMENTE)

# ==========================================
# CARREGAMENTO DO DATASET
# ==========================================

print("\nCarregando dataset...")

dataset = np.load(CAMINHO_DATASET, allow_pickle=True)

X = dataset["X"].astype(np.float32)
y = dataset["y"].astype(np.int64)
classes = dataset["classes"]
articuladores = dataset["articulador"]

NUM_CLASSES = len(classes)
NUM_FRAMES = X.shape[1]
NUM_FEATURES = X.shape[2]

print("\n===== INFORMAÇÕES DO DATASET =====")
print("Vídeos:", len(X))
print("Classes:", NUM_CLASSES)
print("Frames por vídeo:", NUM_FRAMES)
print("Características por frame:", NUM_FEATURES)
print("Articuladores:", np.unique(articuladores))

# ==========================================
# CONSTRUÇÃO DO MODELO
# ==========================================

def criar_modelo():

    modelo = tf.keras.Sequential([
        tf.keras.layers.Input(
            shape=(NUM_FRAMES, NUM_FEATURES)
        ),

        tf.keras.layers.LSTM(
            64,
            return_sequences=False
        ),

        tf.keras.layers.Dropout(0.3),

        tf.keras.layers.Dense(
            32,
            activation="relu"
        ),

        tf.keras.layers.Dropout(0.2),

        tf.keras.layers.Dense(
            NUM_CLASSES,
            activation="softmax"
        )
    ])

    modelo.compile(
        optimizer="adam",
        loss="sparse_categorical_crossentropy",
        metrics=["accuracy"]
    )

    return modelo

# ==========================================
# AVALIAÇÃO POR ARTICULADOR
# ==========================================

resultados = []

print("\n===== AVALIAÇÃO POR ARTICULADOR =====")

for articulador_teste in np.unique(articuladores):

    print("\n------------------------------------------")
    print(f"Teste com articulador {articulador_teste}")
    print("------------------------------------------")

    mascara_teste = articuladores == articulador_teste
    mascara_treino = articuladores != articulador_teste

    X_treino = X[mascara_treino]
    y_treino = y[mascara_treino]

    X_teste = X[mascara_teste]
    y_teste = y[mascara_teste]

    print("Vídeos de treinamento:", len(X_treino))
    print("Vídeos de teste:", len(X_teste))

    modelo = criar_modelo()

    modelo.fit(
        X_treino,
        y_treino,
        epochs=EPOCAS,
        batch_size=BATCH_SIZE,
        verbose=0,
        shuffle=True
    )

    probabilidades = modelo.predict(
        X_teste,
        verbose=0
    )

    previsoes = np.argmax(
        probabilidades,
        axis=1
    )

    acuracia = accuracy_score(
        y_teste,
        previsoes
    )

    precisao = precision_score(
        y_teste,
        previsoes,
        average="macro",
        zero_division=0
    )

    recall = recall_score(
        y_teste,
        previsoes,
        average="macro",
        zero_division=0
    )

    f1 = f1_score(
        y_teste,
        previsoes,
        average="macro",
        zero_division=0
    )

    resultados.append({
        "articulador": int(articulador_teste),
        "acuracia": acuracia,
        "precisao": precisao,
        "recall": recall,
        "f1": f1
    })

    print(f"Acurácia:  {acuracia:.4f}")
    print(f"Precisão:  {precisao:.4f}")
    print(f"Recall:    {recall:.4f}")
    print(f"F1-score:  {f1:.4f}")

    print("\nRelatório por classe:")

    print(
        classification_report(
            y_teste,
            previsoes,
            labels=np.arange(NUM_CLASSES),
            target_names=classes,
            zero_division=0
        )
    )

# ==========================================
# RESULTADO FINAL DA AVALIAÇÃO
# ==========================================

print("\n==========================================")
print("RESULTADO GERAL DA AVALIAÇÃO")
print("==========================================")

for nome_metrica in [
    "acuracia",
    "precisao",
    "recall",
    "f1"
]:

    valores = [
        resultado[nome_metrica]
        for resultado in resultados
    ]

    media = np.mean(valores)

    print(
        f"{nome_metrica.capitalize()} média: "
        f"{media:.4f}"
    )

# ==========================================
# TREINAMENTO DO MODELO FINAL
# ==========================================

print("\nTreinando modelo final com todos os vídeos...")

modelo_final = criar_modelo()

modelo_final.fit(
    X,
    y,
    epochs=EPOCAS,
    batch_size=BATCH_SIZE,
    verbose=1,
    shuffle=True
)

# ==========================================
# SALVAMENTO
# ==========================================

PASTA_MODELOS.mkdir(
    parents=True,
    exist_ok=True
)

CAMINHO_MODELO = PASTA_MODELOS / "modelo_libras.keras"

modelo_final.save(CAMINHO_MODELO)

CAMINHO_CLASSES = PASTA_MODELOS / "classes.npy"

np.save(
    CAMINHO_CLASSES,
    classes
)

print("\n==========================================")
print("TREINAMENTO CONCLUÍDO")
print("==========================================")

print("Modelo salvo em:")
print(CAMINHO_MODELO)

print("\nClasses salvas em:")
print(CAMINHO_CLASSES)
