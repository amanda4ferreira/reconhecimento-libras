from pathlib import Path
import csv
import shutil
import tempfile
import cv2
import mediapipe as mp


# ==========================================
# CONFIGURAÇÕES DO PROJETO
# ==========================================

PASTA_TREINO = Path(__file__).resolve().parent

PASTA_VIDEOS = PASTA_TREINO / "dados" / "bruto"
PASTA_PROCESSADOS = PASTA_TREINO / "dados" / "processado"
ARQUIVO_CSV = PASTA_PROCESSADOS / "pontos_maos.csv"

ARQUIVO_MODELO = PASTA_TREINO / "modelos" / "hand_landmarker.task"

EXTENSOES_VIDEO = {
    ".mp4",
    ".avi",
    ".mov",
    ".mkv",
    ".webm"
}

NUM_PONTOS = 21


# ==========================================
# CRIAÇÃO DAS COLUNAS DO CSV
# ==========================================

def criar_colunas():

    colunas = [
        "classe",
        "video",
        "quadro",
        "tempo_ms",
        "fps",
        "mao_esquerda_detectada",
        "mao_direita_detectada"
    ]

    for lado in ["esquerda", "direita"]:

        for ponto in range(NUM_PONTOS):

            colunas.extend([
                f"{lado}_x_{ponto}",
                f"{lado}_y_{ponto}",
                f"{lado}_z_{ponto}"
            ])

    return colunas


# ==========================================
# IDENTIFICAÇÃO DOS VÍDEOS
# ==========================================

def localizar_videos():

    videos = []

    for pasta_classe in sorted(PASTA_VIDEOS.iterdir()):

        if not pasta_classe.is_dir():
            continue

        classe = pasta_classe.name

        for arquivo in sorted(pasta_classe.rglob("*")):

            if arquivo.is_file() and arquivo.suffix.lower() in EXTENSOES_VIDEO:

                videos.append((classe, arquivo))

    return videos


# ==========================================
# EXTRAÇÃO DOS PONTOS DAS MÃOS
# ==========================================

def extrair_pontos(landmarker, video_path, classe, escritor):

    captura = cv2.VideoCapture(str(video_path))
    pasta_temp = None

    if not captura.isOpened():
        # Caminhos com acento podem falhar no OpenCV (Windows):
        # tenta de novo a partir de uma cópia em uma pasta temporária.
        pasta_temp = tempfile.mkdtemp(prefix="libras_")
        copia = Path(pasta_temp) / ("video" + video_path.suffix)
        shutil.copy2(video_path, copia)
        captura = cv2.VideoCapture(str(copia))

    if not captura.isOpened():

        print(f"[ERRO] Não foi possível abrir: {video_path.name}")
        if pasta_temp:
            shutil.rmtree(pasta_temp, ignore_errors=True)
        return 0

    fps = captura.get(cv2.CAP_PROP_FPS)

    if fps <= 0:
        fps = 30.0

    numero_quadro = 0
    quadros_processados = 0

    while True:

        sucesso, quadro = captura.read()

        if not sucesso:
            break

        tempo_ms = round((numero_quadro / fps) * 1000)

        # Converte BGR (OpenCV) para RGB (MediaPipe)
        quadro_rgb = cv2.cvtColor(
            quadro,
            cv2.COLOR_BGR2RGB
        )

        imagem_mp = mp.Image(
            image_format=mp.ImageFormat.SRGB,
            data=quadro_rgb
        )

        resultado = landmarker.detect_for_video(
            imagem_mp,
            tempo_ms
        )

        registro = {
            "classe": classe,
            "video": video_path.name,
            "quadro": numero_quadro,
            "tempo_ms": tempo_ms,
            "fps": round(fps, 2),
            "mao_esquerda_detectada": 0,
            "mao_direita_detectada": 0
        }

        # Inicializa as coordenadas vazias
        for lado in ["esquerda", "direita"]:

            for ponto in range(NUM_PONTOS):

                registro[f"{lado}_x_{ponto}"] = ""
                registro[f"{lado}_y_{ponto}"] = ""
                registro[f"{lado}_z_{ponto}"] = ""

        # Organiza as mãos identificadas
        for indice, pontos_mao in enumerate(resultado.hand_landmarks):

            categoria = "Nao identificada"

            if indice < len(resultado.handedness):

                classificacoes = resultado.handedness[indice]

                if classificacoes:
                    categoria = classificacoes[0].category_name

            if categoria.lower() == "left":
                lado = "esquerda"

            elif categoria.lower() == "right":
                lado = "direita"

            else:
                # Alternativa para uma classificação não identificada
                if registro["mao_esquerda_detectada"] == 0:
                    lado = "esquerda"
                elif registro["mao_direita_detectada"] == 0:
                    lado = "direita"
                else:
                    continue

            # Evita sobrescrever uma mão já registrada
            if registro[f"mao_{lado}_detectada"] == 1:
                continue

            registro[f"mao_{lado}_detectada"] = 1

            # Registra os 21 pontos X, Y e Z
            for indice_ponto, ponto in enumerate(pontos_mao):

                registro[f"{lado}_x_{indice_ponto}"] = ponto.x
                registro[f"{lado}_y_{indice_ponto}"] = ponto.y
                registro[f"{lado}_z_{indice_ponto}"] = ponto.z

        escritor.writerow(registro)

        quadros_processados += 1
        numero_quadro += 1

    captura.release()

    if pasta_temp:
        shutil.rmtree(pasta_temp, ignore_errors=True)

    return quadros_processados


# ==========================================
# EXECUÇÃO PRINCIPAL
# ==========================================

def executar_extracao():

    print("=" * 50)
    print(" RECONHECIMENTO DE SINAIS ISOLADOS EM LIBRAS")
    print(" EXTRAÇÃO DE PONTOS DAS MÃOS")
    print("=" * 50)

    if not PASTA_VIDEOS.exists():

        print("\n[ERRO] Pasta de vídeos não encontrada.")
        return

    videos = localizar_videos()

    if not videos:

        print("\nNenhum vídeo encontrado.")
        print("As pastas das classes estão vazias.")
        print("Nenhuma extração foi realizada.")
        return

    if not ARQUIVO_MODELO.exists():

        print("\n[ERRO] Modelo do MediaPipe não encontrado.")
        print(f"Local esperado: {ARQUIVO_MODELO}")
        print("Consulte as instruções para adicionar o modelo.")
        return

    PASTA_PROCESSADOS.mkdir(parents=True, exist_ok=True)

    # Configuração do MediaPipe Tasks
    opcoes = mp.tasks.vision.HandLandmarkerOptions(
        # O modelo é lido para a memória e entregue como bytes: o MediaPipe
        # falha ao abrir arquivos por caminhos com acento (ex.: "Área de Trabalho").
        base_options=mp.tasks.BaseOptions(
            model_asset_buffer=ARQUIVO_MODELO.read_bytes()
        ),
        running_mode=mp.tasks.vision.RunningMode.VIDEO,
        num_hands=2,
        min_hand_detection_confidence=0.5,
        min_hand_presence_confidence=0.5,
        min_tracking_confidence=0.5
    )

    total_quadros = 0
    total_videos = 0

    with open(
        ARQUIVO_CSV,
        mode="w",
        newline="",
        encoding="utf-8-sig"
    ) as arquivo:

        colunas = criar_colunas()

        escritor = csv.DictWriter(
            arquivo,
            fieldnames=colunas
        )

        escritor.writeheader()

        for classe, video_path in videos:

            print(f"\nProcessando classe: {classe}")
            print(f"Vídeo: {video_path.name}")

            # Um landmarker novo para cada vídeo: no modo VIDEO o MediaPipe
            # exige timestamps sempre crescentes e mantém o rastreamento entre
            # quadros. Reiniciar a cada vídeo zera os dois, e cada sinal é
            # processado de forma independente.
            with mp.tasks.vision.HandLandmarker.create_from_options(
                opcoes
            ) as landmarker:

                quadros = extrair_pontos(
                    landmarker,
                    video_path,
                    classe,
                    escritor
                )

            total_quadros += quadros

            if quadros > 0:
                total_videos += 1

            print(f"Quadros processados: {quadros}")

    print("\n" + "=" * 50)
    print(" EXTRAÇÃO FINALIZADA")
    print("=" * 50)

    print(f"Vídeos processados: {total_videos}")
    print(f"Quadros registrados: {total_quadros}")
    print(f"Arquivo CSV: {ARQUIVO_CSV}")


if __name__ == "__main__":
    executar_extracao()