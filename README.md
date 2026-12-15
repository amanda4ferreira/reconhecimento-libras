# Reconhecimento de Sinais em Libras

## Sobre o projeto

Este projeto consiste no desenvolvimento de uma aplicação para reconhecimento de sinais isolados da Língua Brasileira de Sinais (Libras), utilizando técnicas de Inteligência Artificial e Aprendizado de Máquina.

A proposta é desenvolver um modelo capaz de identificar sinais realizados por meio de movimentos das mãos, contribuindo para pesquisas e soluções tecnológicas voltadas à acessibilidade e à comunicação em Libras.

O projeto está sendo desenvolvido como Trabalho de Conclusão de Curso (TCC) do curso de Engenharia de Software da Universidade do Estado do Pará (UEPA), Campus XV.

## Objetivo geral

Desenvolver um sistema de reconhecimento de sinais isolados em Libras, utilizando extração de pontos de referência das mãos e técnicas de classificação para identificar os sinais apresentados.

## Tecnologias e ferramentas

- Python
- MediaPipe
- Inteligência Artificial
- Aprendizado de Máquina
- HTML
- CSS
- JavaScript
- Git e GitHub

## Estrutura do projeto

```text
reconhecimento-libras/
├── treino/
│   ├── notebooks/
│   ├── dados/
│   ├── extracao_pontos.py
│   ├── treinamento.py
│   └── avaliacao.py
├── app/
│   ├── model/
│   ├── assets/
│   ├── index.html
│   ├── style.css
│   └── script.js
├── documentacao/
└── README.md
```

## Situação do conjunto de dados

O projeto considera inicialmente a utilização do conjunto de dados V-Librasil, disponibilizado originalmente pela Universidade Federal de Pernambuco (UFPE).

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

Os vídeos originais não serão redistribuídos sem a devida autorização.