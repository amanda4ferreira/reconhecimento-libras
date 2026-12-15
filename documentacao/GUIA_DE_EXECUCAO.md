# Guia de Execução — Reconhecimento de Sinais Isolados em Libras

Este documento apresenta as instruções para configurar o ambiente de desenvolvimento e executar a aplicação web e os scripts Python do projeto.

## 1. Pré-requisitos

Antes de começar, é necessário ter instalado:

- Git;
- Python;
- Visual Studio Code;
- Navegador atualizado, como Google Chrome ou Microsoft Edge;
- Extensão Live Server no Visual Studio Code.

Para executar a aplicação web, é necessária uma conexão com a internet, pois o MediaPipe carrega seu modelo por uma URL externa.

## 2. Clonar o repositório

Abra o terminal e execute:

```bash
git clone https://github.com/amanda4ferreira/reconhecimento-libras.git
```

Entre na pasta do projeto:

```bash
cd reconhecimento-libras
```

Abra o projeto no Visual Studio Code:

```bash
code .
```

## 3. Configurar o ambiente Python

A aplicação web não depende da instalação do Python. Entretanto, para executar os scripts de processamento, é necessário configurar o ambiente Python.

### 3.1. Criar o ambiente virtual

Na raiz do projeto, execute:

```powershell
python -m venv .venv
```

### 3.2. Ativar o ambiente virtual

No Windows PowerShell:

```powershell
.\.venv\Scripts\Activate.ps1
```

Se aparecer um bloqueio de execução de scripts, consulte as configurações de segurança do PowerShell antes de alterar a política de execução.

### 3.3. Instalar as bibliotecas

Com o ambiente virtual ativado, execute:

```powershell
python -m pip install --upgrade pip
pip install mediapipe opencv-python
```

As bibliotecas utilizadas incluem:

- **MediaPipe:** detecção e extração dos pontos das mãos.
- **OpenCV:** leitura e processamento de vídeos.

## 4. Preparar o modelo do MediaPipe

O script de extração utiliza o modelo Hand Landmarker.

Baixe o arquivo pelo endereço:

https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task

Após o download, coloque o arquivo na seguinte localização:

```text
reconhecimento-libras/
└── treino/
    └── modelos/
        └── hand_landmarker.task
```

**Importante:** o arquivo do modelo não é enviado pelo GitHub. Cada integrante deverá baixá-lo individualmente.

## 5. Executar a aplicação web

A aplicação permite acessar a câmera, detectar as mãos, visualizar os pontos de referência e realizar capturas dos sinais.

### Passo a passo

1. Abra a pasta do projeto no Visual Studio Code.
2. Localize o arquivo `app/index.html`.
3. Clique com o botão direito sobre ele.
4. Selecione **Open with Live Server**.
5. Aguarde a abertura da aplicação no navegador.
6. Autorize o acesso à câmera.

### Utilizar a captura de sinais

1. Selecione uma categoria.
2. Escolha o sinal desejado.
3. Clique em **Iniciar captura**.
4. Realize o sinal diante da câmera.
5. Clique em **Finalizar captura**.
6. Clique em **Baixar CSV** para salvar os dados.

O arquivo CSV registra os pontos de referência detectados durante a captura, além da identificação do sinal selecionado.

## 6. Organizar os vídeos para processamento

Para executar a extração de pontos com Python, os vídeos precisam estar organizados por classe.

Estrutura esperada:

```text
treino/
└── dados/
    └── bruto/
        ├── Banana/
        │   ├── Banana.mp4
        │   └── Banana_02.mp4
        │
        ├── Hospital/
        │   └── Hospital.mp4
        │
        └── Medicamento/
            └── Medicamento.mp4
```

Cada pasta representa uma classe de sinal.

São aceitos vídeos nos formatos:

- MP4;
- AVI;
- MOV;
- MKV;
- WEBM.

Os vídeos devem ser obtidos e utilizados respeitando as condições de autorização e uso dos dados da pesquisa.

## 7. Executar a extração dos pontos das mãos

Depois de configurar o ambiente Python, baixar o modelo e organizar os vídeos, execute na raiz do projeto:

```powershell
python treino/extracao_pontos.py
```

O script realizará as seguintes operações:

1. Localizar os vídeos dentro das pastas das classes.
2. Abrir os vídeos utilizando OpenCV.
3. Processar os quadros com MediaPipe.
4. Detectar até duas mãos por quadro.
5. Registrar os 21 pontos de referência de cada mão.
6. Organizar os resultados em um arquivo CSV.

O arquivo gerado será:

```text
treino/dados/processado/pontos_maos.csv
```

O CSV contém informações sobre a classe, o vídeo, o quadro, o tempo e as coordenadas X, Y e Z dos pontos de referência das mãos.

## 8. Scripts auxiliares

O diretório `treino/` também contém scripts auxiliares:

| Arquivo | Finalidade |
|---|---|
| `extracao_pontos.py` | Extrair os pontos de referência das mãos dos vídeos. |
| `listar_classes.py` | Auxiliar na listagem das classes. |
| `verificar_base.py` | Auxiliar na verificação da base de dados. |

Para executá-los, utilize o terminal na raiz do projeto:

```powershell
python treino/listar_classes.py
```

```powershell
python treino/verificar_base.py
```

## 9. Problemas comuns

### A câmera não abre

- Verifique se o navegador recebeu permissão para acessar a câmera.
- Confira se outro programa não está utilizando a câmera.
- Execute a aplicação pelo Live Server, utilizando localhost ou HTTPS.

### O modelo Hand Landmarker não foi encontrado

- Verifique se o arquivo `hand_landmarker.task` foi baixado.
- Confira se ele está dentro de `treino/modelos/`.
- Verifique se o caminho configurado em `extracao_pontos.py` está correto.

### Nenhum vídeo foi encontrado

- Verifique se existem vídeos dentro de `treino/dados/bruto/`.
- Confira se cada vídeo está dentro de uma pasta com o nome da respectiva classe.
- Verifique se o formato do vídeo é aceito pelo script.

### Erro ao importar bibliotecas Python

Verifique se o ambiente virtual está ativado e se as dependências foram instaladas corretamente.

## 10. Observações importantes

- A aplicação web já realiza a detecção das mãos e a captura dos pontos de referência.
- O reconhecimento automático dos sinais ainda está em desenvolvimento.
- Os arquivos CSV gerados durante a coleta devem ser armazenados de maneira organizada.
- Os vídeos e dados de pesquisa não devem ser compartilhados sem verificar as condições de autorização.
- O modelo de classificação será desenvolvido e integrado em etapas posteriores.

---

**Projeto:** Reconhecimento de Sinais Isolados em Libras

**Instituição:** Universidade do Estado do Pará (UEPA)

**Curso:** Engenharia de Software

**Finalidade:** Trabalho de Conclusão de Curso (TCC)