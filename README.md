# Reconhecimento de Sinais Isolados em Libras

Protótipo web desenvolvido como parte de um Trabalho de Conclusão de Curso (TCC), com foco no reconhecimento de sinais isolados da Língua Brasileira de Sinais (Libras) utilizando visão computacional e aprendizado de máquina.

O sistema utiliza a câmera do navegador e o MediaPipe HandLandmarker para detectar as mãos, coletar amostras e reconhecer sinais, mostrando o resultado em português, em texto e voz. Os dados coletados são exportados em CSV e preparados por scripts Python; o modelo é treinado em Python e executado no navegador com TensorFlow.js.

> **Estado atual:** protótipo com coleta, treino e reconhecimento no navegador.
>
> A precisão ainda é baixa e não permite uso real: faltam dados de mais pessoas.

## Estrutura do projeto

```text
reconhecimento-libras/
│
├── app/                      # site (coleta e reconhecimento)
│   ├── model/                # modelo exportado para o navegador
│   ├── index.html
│   ├── style.css
│   ├── script.js
│   ├── armazenamento.js
│   ├── reconhecimento.js
│   ├── preparacao.js
│   └── modelo.js
│
├── treino/                   # vídeos, treino, avaliação e exportação
│   ├── dados/
│   ├── modelos/              # criada pelo treino (modelo não versionado)
│   ├── resultados/           # métricas e relatórios
│   ├── baixar_videos.py
│   ├── baixar_videos_hf.py
│   ├── extracao_pontos.py
│   ├── extracao_pose.py
│   ├── preparar_videos.py
│   ├── treinar_validacao_cruzada.py
│   ├── exportar_para_web.py
│   ├── ablacao.py
│   └── outros scripts de verificação
│
├── ferramentas/              # preparação das gravações do site
│   ├── config.py
│   ├── validar_dados.py
│   └── preparar_dados.py
│
├── dados_brutos/             # CSVs dos participantes (não versionado)
├── dados_preparados/         # dados processados (não versionado)
│
├── docs/
│   ├── GUIA_DE_EXECUCAO.md
│   └── preparacao_dados.md
│
├── README.md
├── requirements.txt
└── .gitignore
```

## 1. Tecnologias utilizadas

- HTML5
- CSS3
- JavaScript
- MediaPipe HandLandmarker
- TensorFlow.js (reconhecimento no navegador)
- TensorFlow/Keras e scikit-learn (treino e avaliação)
- Síntese de voz do navegador
- Python
- OpenCV
- NumPy
- Pandas
- IndexedDB

## 2. Abrir o site

O sistema utiliza módulos JavaScript e acesso à câmera, portanto não deve ser aberto diretamente com duplo clique no arquivo HTML.

Entre na pasta `app/` e execute:

```bash
python -m http.server 8000
```

Acesse pelo navegador:

```text
http://localhost:8000
```

Também é possível utilizar a extensão Live Server do Visual Studio Code.

Permita o acesso à câmera quando solicitado pelo navegador.

## Reconhecimento de sinais

1. Ative a câmera e aguarde o selo **Modelo pronto**.
2. Clique em **Reconhecer sinal** e aguarde a contagem.
3. Faça o sinal. A gravação termina quando as mãos saem da imagem, ou pelo botão **Finalizar**.
4. O site mostra a palavra, a confiança e os três sinais mais prováveis. Com a opção **Falar o resultado**, a palavra é lida em voz alta.

Abaixo de 50% de confiança, o site informa **Não tenho certeza**.

São reconhecidos 20 sinais isolados:

| Contexto | Sinais |
|---|---|
| Farmácia e comércio | Medicamento, Medicina, Comprar, Pagar, Dinheiro |
| Saúde | Hospital, Médico, Enfermeira, Sangue, Doente, Tosse, Dor de cabeça, Dor de garganta |
| Supermercado | Banana, Batata, Café, Carne, Leite, Feijões, Tomate |

O protótipo não substitui um intérprete de Libras.

## 3. Coleta de dados

O sistema permite registrar múltiplas amostras por sinal e participante.

### Procedimento

1. Abra o sistema e clique em **Ativar câmera**.
2. Permita o acesso à webcam.
3. Informe o identificador do participante, como `P01`.
4. Selecione o sinal que será registrado.
5. Inicie a captura e aguarde a contagem regressiva.
6. Realize o sinal diante da câmera.
7. Finalize a captura.
8. Revise a amostra e escolha entre guardar ou descartar.
9. Repita o procedimento até atingir a meta de 20 amostras válidas por sinal.
10. Baixe o CSV do participante ao finalizar a sessão.

A interface apresenta o progresso da coleta por sinal e o total de amostras registradas.

### Critérios de qualidade

A revisão da amostra considera:

- Quantidade de quadros capturados;
- Percentual de quadros sem detecção de mão;
- Duração da gravação;
- Indicadores de qualidade apresentados na interface.

Amostras com menos de 20 quadros ou mais de 20% dos quadros sem mão são sinalizadas para revisão.

### Armazenamento

As amostras são armazenadas localmente no navegador por meio do IndexedDB.

Esse mecanismo permite preservar os dados mesmo após recarregar a página. Entretanto, recomenda-se baixar os CSVs ao final de cada sessão para manter uma cópia de segurança.

Os dados são organizados por participante, e cada CSV contém as amostras registradas durante a coleta.

## 4. Preparação dos dados

A preparação dos dados é realizada por scripts Python localizados na pasta `ferramentas/`.

### Requisitos

- Python 3.10 ou superior;
- Bibliotecas especificadas em `ferramentas/requirements.txt`.

Na raiz do projeto, execute:

```bash
pip install -r requirements.txt
```

### Organização dos dados

Coloque os CSVs exportados da interface dentro da pasta:

```text
dados_brutos/
```

Os dados podem ser organizados por participante, facilitando o controle das amostras.

### Validação

Execute:

```bash
python ferramentas/validar_dados.py
```

O script verifica os arquivos de coleta, identifica problemas nas amostras e gera um relatório de validação.

Entre os critérios considerados estão:

- Quantidade mínima de quadros;
- Percentual de quadros sem mão;
- Consistência dos rótulos e participantes;
- Presença dos quadros esperados;
- Integridade das coordenadas;
- Identificação de quadros duplicados;
- Compatibilidade do formato CSV.

Arquivos no formato antigo, sem as novas colunas de controle, não são compatíveis com os scripts atuais.

### Preparação

Execute:

```bash
python ferramentas/preparar_dados.py
```

O processo realiza:

- Validação dos dados;
- Organização das mãos em espaços fixos;
- Remoção de quadros sem mão no início e no final;
- Reamostragem temporal para 30 quadros;
- Normalização das coordenadas;
- Preparação das características das mãos;
- Divisão dos dados em treino, validação e teste.

O conjunto preparado é armazenado em:

```text
dados_preparados/
```

Os arquivos gerados incluem:

- `dataset.npz`
- `metadados.csv`
- `relatorio_validacao.md`
- `relatorio_preparacao.md`

Mais detalhes estão disponíveis em [docs/preparacao_dados.md](docs/preparacao_dados.md).

## 5. Organização e normalização das mãos

Cada amostra é organizada em dois espaços fixos, correspondentes às mãos esquerda e direita, conforme a lateralidade identificada pelo MediaPipe.

O processamento considera:

- 21 pontos de referência por mão;
- Coordenadas tridimensionais;
- Normalização da forma da mão;
- Posição do pulso na imagem;
- Presença ou ausência de cada mão;
- Reamostragem para 30 quadros.

Cada amostra preparada resulta em uma matriz de dimensão:

```text
30 × 132
```

A normalização busca reduzir variações relacionadas ao tamanho e à distância da mão em relação à câmera, preservando informações relevantes para o reconhecimento dos sinais.

## 6. Divisão dos dados

O conjunto de dados é dividido em:

- Treino;
- Validação;
- Teste.

A divisão é realizada por participante, evitando que amostras de uma mesma pessoa sejam distribuídas entre os conjuntos.

Essa estratégia busca reduzir o risco de resultados artificialmente elevados causados por gravações muito semelhantes entre treino e teste.

Com menos de três participantes, a divisão por participante não é possível. Nesse caso, os scripts utilizam uma divisão alternativa e emitem um aviso sobre as limitações da avaliação.

Recomenda-se coletar dados de pelo menos cinco participantes.

## 7. Privacidade e segurança dos dados

Os dados da pesquisa devem ser armazenados localmente e protegidos.

CSVs de participantes, vídeos brutos, conjuntos processados e modelos grandes não devem ser enviados ao repositório público do GitHub.

O arquivo `.gitignore` exclui os principais diretórios de dados e arquivos locais.

A coleta deve utilizar apenas participantes que tenham consentido com a participação na pesquisa, conforme os procedimentos e autorizações aplicáveis ao TCC.

## 8. Treino e exportação do modelo

O modelo é uma rede GRU que recebe 30 quadros com 132 características das mãos. Os vídeos são da base V-LIBRASIL (3 articuladores por sinal).

Com o ambiente Python ativado, na raiz do projeto:

```bash
pip install tensorflow scikit-learn
python ferramentas/preparar_dados.py            # só se houver gravações do site
python treino/treinar_validacao_cruzada.py
python treino/exportar_para_web.py
```

O treino usa os vídeos já preparados (`treino/preparar_videos.py`) e as gravações do site, avaliando sempre com uma pessoa que ficou fora do treino.

### Resultados iniciais

Validação cruzada por articulador, apenas com os 60 vídeos (média das 3 rodadas; o acaso seria 5% de acurácia):

| Modelo | Acurácia | Precisão | Recall | F1 |
|---|---|---|---|---|
| GRU | 11,7% | 6,1% | 11,7% | 7,3% |
| Regressão logística (referência) | 20,0% | 13,0% | 20,0% | 14,4% |

Os relatórios ficam em `treino/resultados/` e são sobrescritos a cada novo treino.

## 9. Próximas etapas

- Coletar amostras de pelo menos cinco participantes;
- Conferir os sinais com pessoas surdas ou intérpretes;
- Avaliar novamente (acurácia, precisão, recall, F1-score e matriz de confusão);
- Avaliar a usabilidade do site e atualizar a documentação do TCC.