"""
Ablação de características: compara quais informações ajudam o modelo a
reconhecer sinais de uma PESSOA NOVA (validação cruzada por articulador).

Combinações testadas (todas com a presença de cada mão):
    A  só forma das mãos
    B  forma + posição do pulso na imagem        (o que o site usa hoje)
    C  forma + posição das mãos em relação ao corpo
    D  C + velocidade da posição em relação ao corpo
    E  só a posição em relação ao corpo (sem a forma da mão)
    F  C + velocidade de tudo (forma e corpo)

"Em relação ao corpo": pulso e ponta do indicador medidos a partir do centro
dos ombros e do nariz, em unidades de largura de ombros. Assim o resultado
não depende de a pessoa estar mais perto ou mais longe da câmera.

Antes, rode (nesta ordem):
    python treino/extracao_pose.py
    python treino/preparar_videos.py        (se ainda não rodou)

Uso (na raiz do projeto):
    python treino/ablacao.py                 # completo (uns 20 a 40 min)
    python treino/ablacao.py --rapido        # teste de funcionamento
    python treino/ablacao.py --sementes 3    # repete o GRU com 3 sementes (mais confiável)

Grava: treino/resultados/ablacao.csv  e  treino/resultados/relatorio_ablacao.md
"""
import argparse
import os
import sys
from pathlib import Path

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, precision_recall_fscore_support
from sklearn.preprocessing import StandardScaler

PASTA = Path(__file__).resolve().parent
sys.path.insert(0, str(PASTA))

import preparar_videos as pv                     # noqa: E402  (ajusta o sys.path de ferramentas)
from preparar_dados import organizar_em_slots, config  # noqa: E402

DATASET = PASTA / "dados" / "preparado" / "dataset_videos.npz"
PONTOS = PASTA / "dados" / "processado" / "pontos_maos.csv"
POSE = PASTA / "dados" / "processado" / "pose_videos.npz"
RESULTADOS = PASTA / "resultados"

T = 30
POR_SLOT = 66
PRES = [65, 131]
FORMA = [i for s in (0, POR_SLOT) for i in range(s, s + 63)]
PULSO = [63, 64, 129, 130]
N_CORPO = 6          # por mão: pulso-ombros (2), pulso-nariz (2), ponta do indicador-nariz (2)


# ---------------------------------------------------------------------
# Características em relação ao corpo
# ---------------------------------------------------------------------
def preencher(serie):
    """Preenche quadros sem corpo com o valor válido mais próximo."""
    s = serie.copy()
    ok = np.isfinite(s[:, 0])
    if not ok.any():
        return None
    idx = np.arange(len(s))
    for c in range(s.shape[1]):
        s[:, c] = np.interp(idx, idx[ok], s[ok, c])
    return s


def corpo_amostra(g_site, pose, larg, alt):
    """(30, 12): posição das mãos em relação ao corpo, com o mesmo recorte e
    a mesma reamostragem que o processar_amostra usa para a forma da mão."""
    g = g_site.sort_values("frame")
    slots = organizar_em_slots(g)                                  # (T, 2, 21, 3)
    presentes = ~np.isnan(slots[:, :, 0, 0])
    com_alguma = presentes.any(axis=1)
    if not com_alguma.any():
        return None, None
    primeiro = int(np.argmax(com_alguma))
    ultimo = len(com_alguma) - 1 - int(np.argmax(com_alguma[::-1]))
    rec = slice(primeiro, ultimo + 1)

    quadros = g["frame"].to_numpy(dtype=int)
    if quadros.max() >= len(pose):
        raise ValueError(f"o vídeo tem {len(pose)} quadros de pose, "
                         f"mas o CSV de mãos cita o quadro {quadros.max()}")
    p = pose[quadros]                                              # (T, 33, 3)

    ombro_e, ombro_d, nariz = p[:, 11, :2], p[:, 12, :2], p[:, 0, :2]
    dim = np.array([larg, alt])
    centro = (ombro_e + ombro_d) / 2
    escala = np.linalg.norm((ombro_e - ombro_d) * dim, axis=1)

    # corpo ausente em alguns quadros: usa o valor vizinho
    base = preencher(np.column_stack([centro, nariz, escala]))
    if base is None:
        return None, None
    centro, nariz, escala = base[:, 0:2], base[:, 2:4], np.maximum(base[:, 4], 1e-6)

    por_mao = np.full((len(g), 2, N_CORPO), np.nan)
    for s in range(2):
        punho = slots[:, s, 0, :2]
        ponta = slots[:, s, 8, :2]
        por_mao[:, s, 0:2] = (punho - centro) * dim / escala[:, None]
        por_mao[:, s, 2:4] = (punho - nariz) * dim / escala[:, None]
        por_mao[:, s, 4:6] = (ponta - nariz) * dim / escala[:, None]

    tempos = g["timestamp_ms"].to_numpy(dtype=float)[rec]
    alvo = (np.linspace(tempos[0], tempos[-1], T) if tempos[-1] > tempos[0]
            else np.full(T, tempos[0]))
    saida = np.zeros((T, 2 * N_CORPO))
    ativos = []
    for s in range(2):
        pres = presentes[rec, s]
        ativo = pres.mean() >= config.PRESENCA_MINIMA_SLOT and pres.any()
        ativos.append(bool(ativo))
        if not ativo:
            continue
        for c in range(N_CORPO):
            saida[:, s * N_CORPO + c] = np.interp(
                alvo, tempos[pres], por_mao[rec][pres, s, c])
    return saida.astype(np.float32), ativos


def construir_corpo(X, videos):
    if not POSE.exists():
        sys.exit(f"ERRO: {POSE} não encontrado. Rode extracao_pose.py antes.")
    if not PONTOS.exists():
        sys.exit(f"ERRO: {PONTOS} não encontrado.")
    pose_npz = np.load(POSE, allow_pickle=True)
    pose = {str(n): pose_npz[f"p{i}"] for i, n in enumerate(pose_npz["nomes"])}

    df = pd.read_csv(PONTOS, encoding="utf-8-sig", low_memory=False)
    meta = pd.read_csv(PASTA / "dados" / "preparado" / "metadados_videos.csv",
                       encoding="utf-8-sig")
    dim = {r.video: (r.largura, r.altura) for r in meta.itertuples()}
    por_video = {v: g for v, g in df.groupby("video")}

    corpo, divergentes = [], []
    for i, v in enumerate(videos):
        v = str(v)
        if v not in pose:
            sys.exit(f"ERRO: sem pose para {v}. Rode extracao_pose.py de novo.")
        larg, alt = dim[v]
        c, ativos = corpo_amostra(pv.para_esquema_do_site(por_video[v], larg, alt),
                                  pose[v], larg, alt)
        if c is None:
            sys.exit(f"ERRO: não foi possível calcular a posição do corpo em {v}.")
        esperado = [bool(X[i, 0, PRES[0]]), bool(X[i, 0, PRES[1]])]
        if ativos != esperado:
            divergentes.append(v)
        corpo.append(c)
    if divergentes:
        print(f"AVISO: {len(divergentes)} vídeo(s) com mãos ativas diferentes entre "
              f"os dois cálculos: {divergentes[:5]}")
    else:
        print("Conferência: as mãos ativas coincidem com o dataset em todos os vídeos.")
    return np.stack(corpo)


def velocidade(a):
    d = np.diff(a, axis=1, prepend=a[:, :1])
    return d


def conjuntos(X, corpo):
    forma, pres = X[:, :, FORMA], X[:, :, PRES]
    vel_corpo, vel_forma = velocidade(corpo), velocidade(forma)
    cat = lambda *p: np.concatenate(p, axis=2).astype(np.float32)
    return {
        "A forma da mão": cat(forma, pres),
        "B forma + pulso na imagem (atual)": X,
        "C forma + corpo": cat(forma, corpo, pres),
        "D forma + corpo + vel. do corpo": cat(forma, corpo, vel_corpo, pres),
        "E só corpo": cat(corpo, pres),
        "F forma + corpo + vel. de tudo": cat(forma, corpo, vel_forma, vel_corpo, pres),
    }


# ---------------------------------------------------------------------
# Modelos
# ---------------------------------------------------------------------
def aumentar(x, rng):
    n = len(x)
    frac = rng.uniform(0.8, 1.0)
    ini = rng.uniform(0, (1 - frac) * (n - 1))
    pos = np.linspace(ini, ini + frac * (n - 1), n)
    y = np.stack([np.interp(pos, np.arange(n), x[:, c]) for c in range(x.shape[1])], axis=1)
    y[:, -2:] = np.round(y[:, -2:])                      # presença continua 0/1
    ativo = (y != 0)
    ativo[:, -2:] = False
    y = y * (1 + rng.normal(0, 0.05)) * 1.0
    y = y + rng.normal(0, 0.02, y.shape) * ativo
    return y.astype(np.float32)


def expandir(X, y, copias, rng):
    Xs, ys = [X], [y]
    for _ in range(copias):
        Xs.append(np.stack([aumentar(x, rng) for x in X]))
        ys.append(y)
    return np.concatenate(Xs), np.concatenate(ys)


def gru(entrada, n_classes):
    from tensorflow import keras
    from tensorflow.keras import layers
    m = keras.Sequential([
        layers.Input((T, entrada)),
        layers.GRU(64, dropout=0.3, reset_after=False),
        layers.Dense(64, activation="relu"),
        layers.Dropout(0.4),
        layers.Dense(n_classes, activation="softmax"),
    ])
    m.compile(optimizer=keras.optimizers.Adam(1e-3),
              loss="sparse_categorical_crossentropy", metrics=["accuracy"])
    return m


def resumo(X):
    return np.concatenate([X.mean(axis=1), X.std(axis=1)], axis=1)


def metr(y, p, n):
    pr, rc, f1, _ = precision_recall_fscore_support(
        y, p, labels=range(n), average="macro", zero_division=0)
    return accuracy_score(y, p), pr, rc, f1


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--epocas", type=int, default=40)
    ap.add_argument("--copias", type=int, default=20)
    ap.add_argument("--sementes", type=int, default=1)
    ap.add_argument("--rapido", action="store_true")
    args = ap.parse_args()
    if args.rapido:
        args.epocas, args.copias = 2, 2

    if not DATASET.exists():
        sys.exit(f"ERRO: {DATASET} não encontrado. Rode preparar_videos.py antes.")
    d = np.load(DATASET, allow_pickle=True)
    X, y, art = d["X"], d["y"], d["articulador"]
    classes, videos = [str(c) for c in d["classes"]], d["videos"]
    n = len(classes)
    print(f"Dados: {X.shape} | {n} classes | acaso = {100/n:.1f}%")

    corpo = construir_corpo(X, videos)
    sets = conjuntos(X, corpo)

    import tensorflow as tf
    linhas = []
    for nome, Xs in sets.items():
        print(f"\n##### {nome}  ({Xs.shape[2]} características)")
        for teste in sorted(set(art.tolist())):
            tr, te = art != teste, art == teste

            esc = StandardScaler().fit(resumo(Xs[tr]))
            lr = LogisticRegression(max_iter=3000).fit(esc.transform(resumo(Xs[tr])), y[tr])
            a, p, r, f = metr(y[te], lr.predict(esc.transform(resumo(Xs[te]))), n)
            linhas.append(dict(conjunto=nome, modelo="RegLog", teste=teste, semente=0,
                               acuracia=a, precisao=p, recall=r, f1=f))

            for s in range(args.sementes):
                tf.keras.utils.set_random_seed(100 * s + teste)
                rng = np.random.default_rng(100 * s + teste)
                Xa, ya = expandir(Xs[tr], y[tr], args.copias, rng)
                m = gru(Xs.shape[2], n)
                m.fit(Xa, ya, epochs=args.epocas, batch_size=32, verbose=0)
                a2, p2, r2, f2 = metr(y[te], m.predict(Xs[te], verbose=0).argmax(1), n)
                linhas.append(dict(conjunto=nome, modelo="GRU", teste=teste, semente=s,
                                   acuracia=a2, precisao=p2, recall=r2, f1=f2))
            print(f"  teste no Articulador{teste}: RegLog {a:.2f} | "
                  f"GRU {np.mean([l['acuracia'] for l in linhas[-args.sementes:]]):.2f}")

    df = pd.DataFrame(linhas)
    RESULTADOS.mkdir(exist_ok=True)
    df.to_csv(RESULTADOS / "ablacao.csv", index=False, encoding="utf-8-sig")

    por_fold = (df.groupby(["conjunto", "modelo", "teste"])["acuracia"].mean()
                  .unstack("teste"))
    tab = (df.groupby(["conjunto", "modelo"])[["acuracia", "precisao", "recall", "f1"]]
             .mean().join(por_fold).round(3).reset_index())
    tab = tab.sort_values(["modelo", "acuracia"], ascending=[True, False])

    def md_tabela(modelo):
        t = tab[tab.modelo == modelo]
        cols = [c for c in t.columns if c != "modelo"]
        cab = ["Conjunto", "Acurácia", "Precisão", "Recall", "F1"] + \
              [f"teste Art{c}" for c in cols[5:]]
        linhas_md = ["| " + " | ".join(cab) + " |", "|" + "---|" * len(cab)]
        for _, r in t.iterrows():
            linhas_md.append("| " + " | ".join(
                [str(r["conjunto"])] + [f"{r[c]:.3f}" for c in cols[1:]]) + " |")
        return "\n".join(linhas_md)

    md = f"""# Ablação de características

Validação cruzada por articulador (treino com 2, teste no 3º). Médias das 3 rodadas
(e de {args.sementes} semente(s) no GRU). Acaso: {100/n:.1f}% de acurácia.
Cada rodada de teste tem {n} vídeos, então 1 acerto = {100/n:.0f} pontos percentuais:
diferenças de poucos pontos NÃO são conclusivas.

## Regressão logística
{md_tabela("RegLog")}

## GRU
{md_tabela("GRU")}

## Como ler
- Se **C** (forma + corpo) for bem melhor que **B** (atual): a posição das mãos em
  relação ao corpo é o que faltava; ela entra no site com a pose do MediaPipe.
- Se **E** (só corpo) for bom: parte dos sinais se distingue pelo lugar onde a
  mão está, mais do que pela forma.
- Se **A** (só forma) for tão bom quanto os outros: a posição não ajudou.
- Se nada passar de ~20%: o gargalo são os dados (poucos articuladores), e o
  próximo passo é coletar mais pessoas.
"""
    (RESULTADOS / "relatorio_ablacao.md").write_text(md, encoding="utf-8")
    print("\n" + md)
    print(f"Salvo em: {RESULTADOS}")


if __name__ == "__main__":
    main()
