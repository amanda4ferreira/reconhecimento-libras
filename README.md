

# Reconhecimento de Sinais Isolados em Libras

Protótipo web desenvolvido como parte de um Trabalho de Conclusão de Curso (TCC), com foco no reconhecimento de sinais isolados da Língua Brasileira de Sinais (Libras) utilizando visão computacional e aprendizado de máquina.

O sistema utiliza a câmera do navegador e o MediaPipe HandLandmarker para detectar as mãos, registrar seus pontos de referência e coletar amostras de sinais. Os dados coletados são exportados em CSV e preparados por scripts Python para o treinamento de um modelo de reconhecimento.

> **Estado atual:** coleta de dados e preparação do conjunto de dados.
>
> O reconhecimento automático dos sinais ainda não está implementado.

## Estrutura do projeto

```text
reconhecimento-libras/
│
├── app/
│   ├── assets/
│   ├── ferramentas/
│   ├── model/
│   ├── index.html
│   ├── style.css
│   ├── script.js
│   └── armazenamento.js
│
├── treino/
│   ├── dados/
│   ├── modelos/
│   ├── notebooks/
│   ├── extracao_pontos.py
│   ├── listar_classes.py
│   └── verificar_base.py
│
├── ferramentas/
│   ├── config.py
│   ├── validar_dados.py
│   ├── preparar_dados.py
│   └── requirements.txt
│
├── dados_brutos/
│   └── CSVs dos participantes
│
├── dados_preparados/
│   └── Conjunto de dados processado
│
├── docs/
│   └── preparacao_dados.md
│
├── documentacao/
│   └── GUIA_DE_EXECUCAO.md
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
pip install -r ferramentas/requirements.txt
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

## 8. Estado atual e próximas etapas

O projeto está em desenvolvimento e contempla a coleta e preparação dos dados para o futuro sistema de reconhecimento.

As próximas etapas previstas são:

3. Treinar o primeiro modelo de reconhecimento;
4. Integrar o modelo ao site;
5. Avaliar os resultados por meio de métricas como acurácia, F1-score e matriz de confusão;
6. Refinar a interface, a documentação e a metodologia do TCC.

