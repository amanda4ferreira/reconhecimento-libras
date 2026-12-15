# Reconhecimento de Sinais Isolados em Libras

## Sobre o projeto

Este projeto consiste no desenvolvimento de uma aplicação para reconhecimento de sinais isolados da Língua Brasileira de Sinais (Libras), utilizando técnicas de Inteligência Artificial e Aprendizado de Máquina.

A proposta é desenvolver um modelo capaz de identificar sinais realizados por meio de movimentos das mãos, contribuindo para pesquisas e soluções tecnológicas voltadas à acessibilidade e à comunicação em Libras.

O projeto está sendo desenvolvido como Trabalho de Conclusão de Curso (TCC) do curso de Engenharia de Software da Universidade do Estado do Pará (UEPA), Campus XV.

## Objetivo geral

Desenvolver um sistema de reconhecimento de sinais isolados em Libras, utilizando extração de pontos de referência das mãos e técnicas de classificação para identificar os sinais apresentados.

## Tecnologias e ferramentas

- **Python:** processamento dos dados e desenvolvimento dos modelos de Aprendizado de Máquina.
- **MediaPipe:** detecção das mãos e extração de pontos de referência (landmarks).
- **OpenCV:** processamento de imagens e vídeos.
- **NumPy e Pandas:** manipulação e organização dos dados.
- **HTML:** estrutura da aplicação web.
- **CSS:** estilização da interface.
- **JavaScript:** funcionamento da aplicação e integração com a câmera.
- **Git e GitHub:** versionamento e colaboração no projeto.

## Estrutura do projeto

```text
reconhecimento-libras/
│
├── app/
│   ├── assets/
│   ├── model/
│   ├── index.html
│   ├── style.css
│   └── script.js
│
├── treino/
│   ├── notebooks/
│   ├── modelos/
│   ├── dados/
│   │   ├── bruto/
│   │   └── processado/
│   ├── extracao_pontos.py
│   ├── listar_classes.py
│   └── verificar_base.py
│
├── documentacao/
│
├── .gitignore
└── README.md
```

**Observação:** algumas pastas são utilizadas localmente para armazenar modelos e dados de coleta. Nem todos esses arquivos são disponibilizados no GitHub.

## Funcionalidades implementadas

Atualmente, a aplicação web permite:

- Acessar a câmera do dispositivo;
- Detectar as mãos utilizando o MediaPipe;
- Identificar os pontos de referência das mãos;
- Exibir os landmarks detectados na interface;
- Selecionar categorias e sinais;
- Iniciar e finalizar a captura de dados;
- Registrar os pontos de referência de cada quadro;
- Exportar os dados coletados em formato CSV.

### Reconhecimento dos sinais

A classificação automática dos sinais ainda está em desenvolvimento.

Nesta etapa, o foco está na coleta, organização e preparação dos dados que serão utilizados posteriormente no treinamento e na avaliação do modelo.

## Classes de sinais selecionadas

Foram selecionadas inicialmente 20 classes, organizadas em três categorias:

**Farmácia e medicamentos**
- Medicamento
- Medicina
- Comprar
- Pagar
- Dinheiro

**Unidade de saúde**
- Hospital
- Médico (doutor)
- Enfermeira
- Sangue
- Doente
- Tosse
- Dor de cabeça
- Dor de garganta

**Supermercado**
- Banana
- Batata
- Café
- Carne
- Leite
- Feijões
- Tomate

A meta inicial prevê a utilização de 60 vídeos nos experimentos, distribuídos entre as classes selecionadas. A quantidade e a diversidade das amostras poderão ser ampliadas durante a pesquisa.

## Como executar a aplicação web

### 1. Clonar o repositório

```bash
git clone https://github.com/amanda4ferreira/reconhecimento-libras.git
```

### 2. Acessar a pasta do projeto

```bash
cd reconhecimento-libras
```

### 3. Abrir a aplicação

Abra a pasta do projeto no Visual Studio Code.

Utilize a extensão **Live Server** para executar o arquivo `app/index.html`.

A aplicação deve ser acessada por um endereço local, como `http://127.0.0.1:5500/app/`, ou por HTTPS.

### 4. Permitir o acesso à câmera

Ao abrir a aplicação, o navegador solicitará autorização para utilizar a câmera.

Permita o acesso para que a detecção das mãos funcione corretamente.

**Importante:** a aplicação web utiliza o modelo do MediaPipe disponibilizado por uma URL externa. Portanto, é necessário ter conexão com a internet para carregar essa dependência.

## Coleta de dados

Para realizar uma captura:

1. Abra a aplicação web.
2. Permita o acesso à câmera.
3. Selecione a categoria desejada.
4. Escolha o sinal que será realizado.
5. Clique em **Iniciar captura**.
6. Realize o sinal diante da câmera.
7. Clique em **Finalizar captura**.
8. Clique em **Baixar CSV** para exportar os dados.

Os arquivos CSV contêm informações sobre a identificação da captura, o sinal selecionado, a categoria, os quadros registrados e os pontos de referência das mãos.

## Processamento dos dados com Python

O diretório `treino/` contém scripts utilizados no desenvolvimento da etapa de preparação dos dados.

Entre eles:

- `extracao_pontos.py`: realiza a extração dos pontos de referência das mãos a partir de vídeos.
- `listar_classes.py`: auxilia na listagem das classes disponíveis.
- `verificar_base.py`: auxilia na verificação da base de dados.

A execução desses scripts depende da configuração do ambiente Python, da instalação das bibliotecas necessárias e da disponibilização do modelo do MediaPipe.

As instruções detalhadas de instalação e execução serão disponibilizadas em `documentacao/GUIA_DE_EXECUCAO.md`.

## Situação do conjunto de dados

O projeto considera inicialmente a utilização do conjunto de dados **V-Librasil**, disponibilizado originalmente pela Universidade Federal de Pernambuco (UFPE).

Foi realizada uma seleção inicial de 20 classes de sinais, totalizando 60 vídeos previstos para utilização nos experimentos.

### Autorização de uso

Em 15/12/2026, foi enviada uma solicitação de esclarecimento à UFPE sobre as condições de utilização do conjunto de dados.

A solicitação contempla:

- Uso dos vídeos para pesquisa e treinamento do modelo;
- Utilização no Trabalho de Conclusão de Curso;
- Publicação do código-fonte no GitHub;
- Possibilidade de disponibilização pública do modelo treinado;
- Divulgação dos resultados e métricas dos experimentos.

**Status:** Aguardando retorno sobre as condições de uso e autorização.

Os vídeos originais não serão redistribuídos sem a devida autorização. Até a confirmação das condições de uso, os dados que possam estar sujeitos a restrições permanecerão fora do repositório público.

## Próximas etapas

- [x] Criar a estrutura inicial do projeto.
- [x] Configurar o ambiente de desenvolvimento.
- [x] Integrar o MediaPipe à aplicação web.
- [x] Implementar a detecção das mãos.
- [x] Implementar a captura dos pontos de referência.
- [x] Implementar a exportação dos dados em CSV.
- [ ] Organizar e ampliar a base de dados.
- [ ] Realizar o processamento e a preparação dos dados.
