"""
Extrai os pontos do CORPO (pose) de cada vídeo, para saber onde as mãos
estão em relação ao rosto e aos ombros.

Uso (na raiz do projeto, com o .venv ativado):
    python treino/extracao_pose.py

Lê:    treino/dados/bruto/<classe>/*.mp4
Grava: treino/dados/processado/pose_videos.npz
       treino/modelos/pose_landmarker_lite.task   (baixado na 1ª vez, ~6 MB)

Os quadros são lidos na mesma ordem do extracao_pontos.py, então o quadro N
daqui corresponde ao quadro N do pontos_maos.csv.
"""
import shutil
import sys
import tempfile
import urllib.request
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np

PASTA_TREINO = Path(__file__).resolve().parent
PASTA_VIDEOS = PASTA_TREINO / "dados" / "bruto"
SAIDA = PASTA_TREINO / "dados" / "processado" / "pose_videos.npz"
MODELO = PASTA_TREINO / "modelos" / "pose_landmarker_lite.task"
URL_MODELO = ("https://storage.googleapis.com/mediapipe-models/pose_landmarker/"
              "pose_landmarker_lite/float16/1/pose_landmarker_lite.task")
EXTENSOES = {".mp4", ".avi", ".mov", ".mkv", ".webm"}
N_PONTOS = 33


def garantir_modelo():
    if MODELO.exists() and MODELO.stat().st_size > 1_000_000:
        return
    MODELO.parent.mkdir(parents=True, exist_ok=True)
    print(f"Baixando o modelo de pose (uma vez só)...\n  {URL_MODELO}")
    try:
        urllib.request.urlretrieve(URL_MODELO, MODELO)
    except Exception as erro:
        MODELO.unlink(missing_ok=True)
        sys.exit(f"\nERRO ao baixar o modelo: {erro}\n"
                 f"Baixe esse endereço no navegador e salve em:\n  {MODELO}")


def videos():
    achados = []
    for pasta in sorted(PASTA_VIDEOS.iterdir()):
        if pasta.is_dir():
            for arq in sorted(pasta.rglob("*")):
                if arq.is_file() and arq.suffix.lower() in EXTENSOES:
                    achados.append((pasta.name, arq))
    return achados


def abrir(caminho):
    cap = cv2.VideoCapture(str(caminho))
    pasta_temp = None
    if not cap.isOpened():          # caminho com acento no Windows
        pasta_temp = tempfile.mkdtemp(prefix="libras_pose_")
        copia = Path(pasta_temp) / ("video" + caminho.suffix)
        shutil.copy2(caminho, copia)
        cap = cv2.VideoCapture(str(copia))
    return cap, pasta_temp


def extrair(opcoes, caminho):
    """Devolve (T, 33, 3) com x, y, z normalizados; NaN onde não achou o corpo."""
    cap, pasta_temp = abrir(caminho)
    if not cap.isOpened():
        return None
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    if fps <= 0:
        fps = 30.0
    quadros, n = [], 0
    with mp.tasks.vision.PoseLandmarker.create_from_options(opcoes) as detector:
        while True:
            ok, quadro = cap.read()
            if not ok:
                break
            imagem = mp.Image(image_format=mp.ImageFormat.SRGB,
                              data=cv2.cvtColor(quadro, cv2.COLOR_BGR2RGB))
            res = detector.detect_for_video(imagem, round(n / fps * 1000))
            pts = np.full((N_PONTOS, 3), np.nan, dtype=np.float32)
            if res.pose_landmarks:
                for i, p in enumerate(res.pose_landmarks[0]):
                    pts[i] = (p.x, p.y, p.z)
            quadros.append(pts)
            n += 1
    cap.release()
    if pasta_temp:
        shutil.rmtree(pasta_temp, ignore_errors=True)
    return np.stack(quadros) if quadros else None


def main():
    if not PASTA_VIDEOS.exists():
        sys.exit(f"ERRO: pasta de vídeos não encontrada: {PASTA_VIDEOS}")
    garantir_modelo()
    lista = videos()
    if not lista:
        sys.exit("Nenhum vídeo encontrado.")

    opcoes = mp.tasks.vision.PoseLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_buffer=MODELO.read_bytes()),
        running_mode=mp.tasks.vision.RunningMode.VIDEO,
        num_poses=1,
    )

    nomes, series, sem_corpo = [], [], []
    for i, (classe, arq) in enumerate(lista, 1):
        pts = extrair(opcoes, arq)
        if pts is None:
            print(f"[{i}/{len(lista)}] ERRO ao abrir {arq.name}")
            continue
        achou = np.isfinite(pts[:, 11, 0]) & np.isfinite(pts[:, 12, 0])
        pct = 100 * achou.mean()
        if pct < 90:
            sem_corpo.append((arq.name, pct))
        print(f"[{i}/{len(lista)}] {arq.name}: {len(pts)} quadros, "
              f"ombros em {pct:.0f}% dos quadros")
        nomes.append(arq.name)
        series.append(pts)

    SAIDA.parent.mkdir(parents=True, exist_ok=True)
    dados = {f"p{i}": s for i, s in enumerate(series)}
    np.savez_compressed(SAIDA, nomes=np.array(nomes), **dados)

    print(f"\nVídeos: {len(series)} | com ombros em menos de 90% dos quadros: {len(sem_corpo)}")
    for nome, pct in sem_corpo:
        print(f"  - {nome}: {pct:.0f}%")
    print(f"Salvo em: {SAIDA}")


if __name__ == "__main__":
    main()
