# Scanner de pontos — conferência local de gabaritos

Aplicação local para alinhar folhas escaneadas, ler matrícula e respostas, revisar o resultado e exportar as decisões. A interface usa React, TypeScript e Tailwind; a API local usa FastAPI e os scripts do leitor em `scanner_core/`.

## Privacidade e armazenamento

PDFs de lote, imagens escaneadas, respostas e correções ficam apenas em memória durante a sessão. Encerrar o backend remove esses dados.

A única exceção persistente são os **modelos de gabarito em branco**: a imagem de referência, o nome escolhido, a quantidade de dígitos da matrícula, os pontos da calibração geométrica e, quando houver, os ajustes X/Y e escala. Como a referência não contém dados de alunos, ela pode ser reutilizada entre lotes. Por padrão, os modelos ficam em backend/saved-blank-templates. Para escolher outra pasta, defina SCITUS_TEMPLATE_DIR antes de iniciar a API. Nenhuma imagem de lote ou resposta é gravada nessa pasta.

## Requisitos

- Windows 10/11 ou Linux.
- Python 3.11+ e Node.js 20+.
- A primeira instalação de dependências requer acesso ao repositório de pacotes. Em execução, a aplicação usa apenas 127.0.0.1; não carrega fontes, ícones, analytics ou bibliotecas de terceiros pela internet.

## Iniciar no Windows

Clone o repositório e abra dois terminais PowerShell na pasta `scanner-de-pontos`.

No primeiro, inicie o backend:

```powershell
Set-Location .\backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
# O leitor em scanner_core/ é usado por padrão. SCITUS_READER_ROOT é opcional.
# Opcional: $env:SCITUS_TEMPLATE_DIR = 'D:\Scitus\modelos-em-branco'
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000 --no-access-log
```

No segundo, inicie o frontend:

```powershell
Set-Location .\frontend
npm install
npm run dev
```

Abra o endereço mostrado pelo Vite, normalmente http://127.0.0.1:5173.

A interface é uma SPA com rotas locais: `/modelo`, `/lote`, `/calibracao`, `/alinhamento`, `/revisao` e `/resumo`. A navegação entre etapas atualiza a URL sem recarregar a aplicação; Voltar/Avançar do navegador percorre o histórico enquanto a sessão temporária permanece em memória. Uma URL de etapa que exige sessão volta para `/modelo` se a sessão não existir.

## Aplicativo desktop para Windows

A branch `feature/desktop` adiciona um shell Tauri. Ele usa o WebView2 instalado no Windows em vez de embutir outra cópia do Chromium. O app inicia o backend local junto com a janela e o encerra ao fechar. As colegas não precisam abrir terminais nem instalar Python ou Node; o instalador inclui o backend e o leitor. Os modelos em branco continuam locais ao perfil de cada usuária.

Para desenvolver ou gerar o instalador, a máquina de build precisa do Rust, do Microsoft C++ Build Tools, do Python 3.11+ e do Node.js 20+. Na raiz do repositório, prepare o empacotador Python:

```powershell
Set-Location .\backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-desktop.txt
```

Depois, em outro terminal na raiz, instale as dependências e rode o app desktop:

```powershell
Set-Location .\frontend
npm install
npm run desktop:dev
```

Para gerar o instalador Windows, use `npm run desktop:build`. O script empacota o backend em modo *onedir* e o leitor junto ao app, evitando extração temporária do pacote Python a cada inicialização.

O backend desktop usa `opencv-python-headless` e `pymupdf<2`: precisa processar imagens e renderizar PDFs, sem componentes de janela ou recursos opcionais de análise de layout com ONNX.

Tauri reduz o peso do shell da interface; não reduz o custo do processamento OpenCV. O backend atual mantém as páginas renderizadas do lote em memória. Antes de distribuir para lotes grandes, a próxima etapa de desempenho deve medir o pico de memória e avaliar o processamento página a página.

## Fluxo

1. Escolha um modelo salvo ou cadastre uma referência em branco com nome e matrícula de 5 ou 7 dígitos.
2. Use **Calibrar agora** para marcar dez pontos na folha em branco. A tela pede Q1-A, Q1-E, Q45-A, Q46-A, Q90-E, os extremos da grade de inscrição e as opções 1 e 4 do campo PROVA. Para modelos de 5 dígitos, o ponto inferior da inscrição é na posição 5. Um círculo aparece em cada ponto clicado.
3. Selecione o PDF do lote, informe de 1 a 90 questões ativas e escolha 3 ou 4 blocos para o ajuste. O layout permanece em duas colunas.
4. Ajuste cada bloco com os controles X/Y e escala. Esses ajustes alinham o scan à referência e ficam separados da geometria marcada no passo anterior.
5. O leitor também analisa as bolhas da matrícula. Na revisão, confira os dígitos sugeridos; posições vazias, duplas ou fracas ficam sinalizadas. Se a grade estiver deslocada, **Ajustar alinhamento** move somente a matrícula desta folha, sem deslocar as questões.
6. Revise as respostas e seus valores de escurecimento.
7. Exporte JSON ou TXT antes de encerrar a sessão.

A referência usada pelo leitor precisa ter 946 × 3425 px a 300 dpi. Os dez pontos marcados geram os vetores das alternativas, linhas das questões, dígitos e opções PROVA; ficam salvos com o modelo e são aplicados ao layout usado pelo leitor. Cada referência ainda precisa de ajustes X/Y e escala próprios antes de habilitar o processamento direto com alinhamento salvo. Modelos de 5 dígitos começam sem geometria e exibem um aviso até que seus pontos sejam marcados. No ajuste individual da matrícula, a camada do scan se move instantaneamente no navegador; o cálculo do dígito é atualizado quando o controle é solto. Confira o resultado em papel real antes do uso operacional.

As questões acima do total ativo, até 90, aparecem como **Não aplicável**. Não contam como vazias e não entram no TXT. As duas colunas sempre exibem 45 posições cada.

## Leitura e estados

O leitor mantém suas pontuações brutas; a interface não altera o algoritmo. Cada alternativa exibe o valor de escurecimento calculado pelo leitor. O limiar inicial de marcação improvável é 80 e pode ser ajustado na configuração do lote. Valores entre 80 e 100 aparecem como incertos; valores acima de 100 representam marcação bem definida. Duas alternativas acima do limiar são sinalizadas como dupla (W). Na revisão, os botões **Anular (W)** e **Deixar em branco (Z)** aplicam esses códigos manualmente; a ação pode ser revertida para a leitura automática.

A matrícula é lida como texto, uma posição por linha da grade, comparando a escuridão das dez bolhas com a referência em branco. Seu limiar inicial é 65 (escala de escurecimento, não porcentagem); posições entre 65 e 100 aparecem como incertas e acima de 100 como leitura definida. Linha sem marcação, dupla ou abaixo do limiar exige conferência manual. O limiar 80 das respostas é independente. O ajuste X/Y da matrícula fica separado e temporário por folha. A geometria atual depende dos pontos de calibração do modelo; valide o resultado com scans reais antes de uso operacional.

A captura de QR Scitus ainda não está conectada. Com a opção habilitada, nenhum dado de aluno é resolvido nesta versão. O JSON e o TXT usam a matrícula lida na grade, inclusive após correção manual; se a leitura estiver incompleta, usam a matrícula local associada quando existir, ou zeros.

## Exportações

### JSON

O JSON scitus-gabarito-revisao-v2 tem metadados do lote e, por folha, matricula, matrícula lida automaticamente e após conferência manual, estado de leitura da matrícula e pontuações por posição, estado da folha, QR e respostas ativas. Cada resposta inclui a questão, a alternativa automática, a selecionada, a correção manual, o estado (confirmed, manual, double, empty, improbable ou uncertain) e os valores por alternativa. Questões não aplicáveis ficam fora da lista. O gabarito oficial nunca é exportado.

O campo de identificação é chamado matricula no JSON e no TXT. Ele prioriza a matrícula lida na grade, depois uma inscrição de student.inscription, e usa zeros à esquerda se nenhuma das duas estiver disponível.

### TXT de integração

O TXT contém uma linha por folha concluída. A linha concatena a matrícula completa com os códigos de resposta de todas as questões ativas, na ordem, sem separadores:

- A, B, C, D ou E: alternativa selecionada;
- W: duas marcações;
- Z: questão vazia;
- questões não aplicáveis: omitidas.

Exemplo de uma folha com matrícula de sete dígitos e respostas A, E, W e Z: 0000000AEWZ. Para matrícula de cinco dígitos, o prefixo tem cinco zeros. A próxima folha começa na linha seguinte.

O JSON exportado é salvo pelo navegador no computador local. Antes de fechar ou atualizar a aba com alterações não exportadas, o navegador avisa sobre perda de dados.

## Desenvolvimento e validação

Frontend:

```powershell
cd frontend
npm test
npm run build
npm run format
npm run format:check
```

Backend:

```powershell
cd backend
python -m pip install -r requirements-dev.txt
python -m pytest
```

## Limites atuais

- A geometria do leitor de respostas continua sendo a calibração atual de 90 questões em duas colunas. O contador do lote limita quais questões são ativas.
- Os valores de escurecimento são exploratórios; 80 e 100 são limites visuais iniciais, não uma pontuação oficial validada.
- A identificação Scitus via QR e a associação a metadados locais ainda não foram implementadas.
- O limiar de 80 é mantido na sessão; calibrar novamente o modelo não grava correções de alunos.
