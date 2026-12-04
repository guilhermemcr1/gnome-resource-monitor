# Resource Monitor

**Monitor de hardware para a barra superior do GNOME Shell.** Mostra processador, memória,
discos, rede, GPU (AMD, Intel e NVIDIA), temperaturas, ventoinhas, tensões, bateria e os
processos que mais consomem recursos, lendo os dados direto do kernel, sem programas extras
e sem root.

![GNOME Shell 51](https://img.shields.io/badge/GNOME%20Shell-51-4a86cf)
![Licença GPL-2.0-or-later](https://img.shields.io/badge/licen%C3%A7a-GPL--2.0--or--later-blue)
![Idiomas: pt-BR e en](https://img.shields.io/badge/idiomas-pt--BR%20%7C%20en-green)

![Barra superior com CPU, frequência, RAM, temperatura, gráfico de CPU e rede](docs/screenshots/panel.png)

<table>
  <tr>
    <td><img src="docs/screenshots/menu-cpu.png" alt="Menu de detalhes: processador com tabela de uso e frequência por núcleo" width="300"></td>
    <td><img src="docs/screenshots/prefs-top-bar.png" alt="Preferências: itens da barra superior" width="420"></td>
  </tr>
</table>

*English summary at the [end of this page](#english).*

---

## Sumário

- [Destaques](#destaques)
- [O que é monitorado](#o-que-é-monitorado)
- [Barra superior](#barra-superior)
- [Menu de detalhes](#menu-de-detalhes)
- [Preferências](#preferências)
- [Requisitos](#requisitos)
- [Instalação](#instalação)
- [Testar sem mexer na sua sessão](#testar-sem-mexer-na-sua-sessão)
- [Suporte a hardware](#suporte-a-hardware)
- [Solução de problemas](#solução-de-problemas)
- [Privacidade e desempenho](#privacidade-e-desempenho)
- [Desenvolvimento](#desenvolvimento)
- [Traduções](#traduções)
- [Licença e autor](#licença-e-autor)
- [English](#english)

## Destaques

- **Leve**: cerca de 0,6% de um núcleo com os itens padrão, medido num GNOME Shell real com
  atualização a cada 2 s. Só lê o que está sendo exibido; os processos só são lidos com o
  menu aberto.
- **100% local**: lê `/proc` e `/sys`. Sem rede, sem telemetria, sem root, sem
  `lm_sensors` nem UPower.
- **Não acorda a GPU dedicada**: em notebooks híbridos, a GPU em repouso continua em repouso.
- **Configurável**: escolha, ordene e renomeie os itens da barra, com texto, barra de nível
  ou gráfico.
- **Português e inglês**, com troca ao vivo, e **presets** para levar a configuração para
  outro computador.

## O que é monitorado

| Categoria | Leituras | Fonte |
|---|---|---|
| Processador | uso total e por núcleo, frequência média e por núcleo, carga média (1, 5 e 15 min) | `/proc/stat`, `cpufreq`, `/proc/loadavg` |
| Memória | RAM e swap: uso, usado e total | `/proc/meminfo` |
| Discos | leitura e escrita por disco, espaço por partição local, temperatura do disco | `/proc/diskstats`, `statfs`, hwmon |
| Rede | download e upload por interface e o total das interfaces físicas | `/proc/net/dev` |
| Gráficos | uso, VRAM, temperatura, frequência, potência e ventoinha | sysfs (AMD e Intel), `nvidia-smi` (NVIDIA) |
| Sensores | todas as temperaturas, ventoinhas (RPM e % de PWM), tensões, correntes e potências do hwmon; ventoinhas ACPI | `/sys/class/hwmon`, `/sys/class/thermal` |
| Bateria | carga, estado, tempo restante, potência, tensão, saúde e ciclos; adaptador de energia | `/sys/class/power_supply` |
| Processos | os 5 que mais usam CPU e os 5 que mais usam memória (só no menu) | `/proc/<pid>/stat` |

## Barra superior

Cada item da barra mostra uma leitura, com ou sem ícone e nome, em um destes formatos:

| Formato | Exemplo | Serve para |
|---|---|---|
| Texto | `CPU 12,5%` | qualquer leitura |
| Barra de nível | ▮ | leituras com escala (porcentagens ou com máximo definido) |
| Gráfico | ▁▂▅▃▆ | histórico recente de qualquer leitura numérica |

Itens especiais:

- **Uso por núcleo**: uma barra para cada núcleo, no lugar da média.
- **Frequência da CPU**: o clock médio dos núcleos, ao lado do uso.
- **Rede compacta**: upload em cima e download embaixo, num item só.
- **Temperatura da CPU (automática)**: escolhe sozinha o sensor certo (`coretemp`, `k10temp`
  e outros).
- **GPU principal**: a GPU dedicada, se houver, ou a integrada.

O tamanho de todos os itens pode ser reduzido ou aumentado (60–120%). Se os itens não couberem,
os excedentes são ocultados e aparece um indicador "…".

## Menu de detalhes

Clique no indicador para abrir o menu, com uma seção por categoria. Ali aparecem todas as
leituras disponíveis, não só as fixadas na barra, e cada fonte de dados mostra seu estado: em
repouso, sem suporte ou indisponível.

No **Processador**, o uso e a frequência de cada núcleo aparecem numa tabela compacta:

```
Núcleo        Uso   Frequência
Núcleo 0     0,0%     2,50 GHz
Núcleo 1     8,1%     2,44 GHz
…
```

O menu também lista os processos que mais usam CPU e memória (pode ser desligado) e tem um
atalho para as preferências.

## Preferências

Abra pelo menu da extensão, pelo app **Extensões** ou com
`gnome-extensions prefs gnome-resource-monitor@localhost`.

| Página | O que dá para fazer |
|---|---|
| **Barra superior** | adicionar, ordenar (↑ ↓), editar (✎) e remover itens; escolher formato, ícone, nome e escala de cada um; uso por núcleo; frequência da CPU; tamanho dos itens |
| **Sensores** | renomear cada sensor (o nome vale na barra e no menu) e ocultá-lo do menu |
| **Geral** | idioma da interface; intervalo de atualização (1–60 s); unidades (°C/°F, bytes/bits); casas decimais; posição na barra; processos no menu; exportar e importar preset; restaurar padrões |
| **Sobre** | versão, autor, links do projeto e um diagnóstico do computador: cada fonte de dados detectada, se está respondendo e quais programas ou módulos opcionais faltam |

<img src="docs/screenshots/prefs-general.png" alt="Preferências: página Geral com idioma, unidades e preset" width="420">

### Idioma

Em **Geral → Idioma da interface**: *Automático* (segue o sistema), *English* ou *Português
(Brasil)*. A troca vale para a barra, o menu e as preferências, na hora. Os números seguem o
idioma: `45,3%` em português, `45.3%` em inglês.

### Presets

Em **Geral → Preset**, **Exportar preset…** salva a configuração num arquivo JSON: itens da
barra, nomes e sensores ocultos, unidades, intervalo, posição e tamanho. **Importar preset…**
aplica um arquivo desses, depois de confirmar.

- Cada valor é conferido contra o schema da extensão (tipo e faixa). Valores inválidos ou
  desconhecidos são ignorados e avisados, sem afetar o resto.
- O idioma da interface não faz parte do preset.

```json
{
  "format": "gnome-resource-monitor-preset",
  "version": 1,
  "extensionVersion": "0.1.0",
  "settings": {
    "panel-items": "[{'id': <'cpu/total/usage'>, 'show-label': <true>}, {'id': <'net/total/rxtx'>}]",
    "update-interval": "2.0",
    "temperature-unit": "'celsius'"
  }
}
```

## Requisitos

- **GNOME Shell 51**
- Opcional, conforme o hardware:
  - `nvidia-smi`, para GPUs NVIDIA com o driver proprietário (vem com o driver; no Fedora com
    RPM Fusion, pacote `xorg-x11-drv-nvidia-cuda`);
  - módulo `drivetemp` (`sudo modprobe drivetemp`), para temperatura de discos SATA.

A página **Sobre** das preferências diz se algum desses faz falta no seu computador.

## Instalação

### A partir do código

```bash
git clone https://github.com/guilhermemcr1/gnome-resource-monitor.git
cd gnome-resource-monitor
gnome-extensions pack --force --extra-source=src --extra-source=icons --podir=po .
gnome-extensions install --force gnome-resource-monitor@localhost.shell-extension.zip
```

No **Wayland**, o Shell só enxerga uma extensão recém-instalada depois de encerrar a sessão e
entrar de novo. Depois disso:

```bash
gnome-extensions enable gnome-resource-monitor@localhost
```

Também dá para ativar pelo app **Extensões**.

### Atualizar

Repita `git pull`, o `pack` e o `install --force`, e entre de novo na sessão. As configurações
são mantidas.

### Desinstalar

```bash
gnome-extensions uninstall gnome-resource-monitor@localhost
```

## Testar sem mexer na sua sessão

O script `tools/devkit.sh` empacota a extensão e a roda num GNOME Shell **virtual e isolado**,
com D-Bus, diretórios XDG e GSettings próprios (em `~/.cache/gnome-resource-monitor-devkit`).
Sua sessão, seu dconf e `~/.local/share/gnome-shell` não são tocados, e não precisa de logout.

```bash
tools/devkit.sh              # abre o Shell virtual numa janela (requer o pacote mutter-devkit)
tools/devkit.sh --headless   # roda um Shell invisível por 15 s e diz se a extensão ativou sem erros
tools/devkit.sh --reset      # começa de uma configuração virtual limpa
```

Para testar uma alteração, feche a janela e rode o script de novo.

## Suporte a hardware

- **Ventoinhas**: RPM e % dependem de o driver do kernel expor `fanN_input` e `pwmN` no
  hwmon. Isso é comum em desktops (chips Nuvoton e ITE) e em notebooks ThinkPad, Dell, ASUS e
  alguns Acer. Muitos notebooks só expõem ventoinhas ACPI, que aparecem como "nível X de Y". A
  extensão nunca lê o embedded controller, o que exigiria root.
- **NVIDIA** com driver proprietário usa o `nvidia-smi`. A extensão mantém no máximo **um**
  processo `nvidia-smi`, só enquanto alguma leitura NVIDIA é exibida. Com o driver `nouveau`
  aparecem só temperatura e ventoinha, via hwmon.
- **Intel**: o uso da GPU é **aproximado**, calculado pelo tempo em repouso (RC6), porque o
  contador exato exige root. Aparece como "Uso (aprox.)".
- **AMD**: uso, VRAM, temperatura, clock, potência e ventoinha via sysfs (`amdgpu`).
- **GPU dedicada em repouso** (runtime PM): não é acordada. Aparece "em repouso", com as
  últimas leituras conhecidas, e só `power/runtime_status` é lido até ela acordar.
- **Processos**: o percentual de CPU segue o estilo do `top`, em que 100% é um núcleo inteiro.

## Solução de problemas

| Sintoma | O que fazer |
|---|---|
| `gnome-extensions enable` diz que a extensão "não existe" | No Wayland, encerre a sessão e entre de novo depois de instalar. |
| GPU NVIDIA aparece como "sem suporte" | Instale o `nvidia-smi` (veja [Requisitos](#requisitos)). |
| Ventoinha só mostra "nível 0 de 1" | O driver do seu notebook só expõe ventoinhas ACPI; veja [Suporte a hardware](#suporte-a-hardware). |
| Sem temperatura em disco SATA | `sudo modprobe drivetemp` (para carregar sempre: `echo drivetemp \| sudo tee /etc/modules-load.d/drivetemp.conf`). |
| Sem temperatura da CPU | Confira se o módulo `coretemp` (Intel) ou `k10temp` (AMD) está carregado: `lsmod`. |
| Algum item some da barra | Os itens não couberam; reduza o tamanho em **Barra superior → Aparência** ou remova itens. |
| Quero ver o que foi detectado | Preferências → **Sobre** → *Fontes de dados neste computador*. |

Erros da extensão aparecem no log do Shell:

```bash
journalctl -f -o cat /usr/bin/gnome-shell | grep -i resource-monitor
```

## Privacidade e desempenho

- Nenhum acesso à rede. Nada é enviado a lugar nenhum.
- Nenhum privilégio extra: só leitura de arquivos públicos de `/proc` e `/sys`.
- Toda leitura é assíncrona, sem travar o Shell.
- Só as leituras exibidas são coletadas. Ao fechar o menu, a coleta volta ao mínimo, e a
  varredura de processos só roda com o menu aberto.
- Com os itens padrão e intervalo de 2 s, o custo medido foi de **≈ 0,6% de um núcleo** no
  processo do GNOME Shell, incluindo o redesenho da barra.

## Desenvolvimento

```
extension.js        ponto de entrada no Shell (enable/disable)
prefs.js            janela de preferências
src/core/           lógica sem interface: registro de leituras, agendador, formatação,
                    idioma, presets, diagnóstico
src/providers/      um provedor por fonte: cpu, memory, disk, filesystem, network,
                    gpu-amd, gpu-intel, gpu-nvidia, hwmon, acpifan, battery, processes
src/ui/             barra superior e menu (St/Clutter)
src/prefs/          páginas das preferências (GTK 4 + libadwaita)
schemas/            schema GSettings
po/                 traduções
icons/              ícones simbólicos próprios
tests/              testes (gjs) e fixtures de /proc e /sys anonimizadas
tools/              devkit.sh (Shell virtual) e capture-fixture.sh
```

```bash
gjs -m tests/run.js           # testes: parsers, provedores contra fixtures, presets, idioma
npm install && npx eslint .   # lint (só para desenvolvimento; requer Node.js)
tools/devkit.sh --headless    # teste rápido num Shell virtual
```

- As regras do ESLint proíbem E/S síncrona e acesso à rede no código da extensão.
- `tools/capture-fixture.sh <pasta>` gera uma fixture nova a partir do seu computador. Ela copia
  só uma lista de atributos permitidos, nunca números de série, modelos ou endereços MAC, e
  falha se o seu nome de usuário aparecer na saída.

Contribuições são bem-vindas: abra uma [issue](https://github.com/guilhermemcr1/gnome-resource-monitor/issues)
ou um pull request. Para hardware não suportado, uma fixture gerada com
`tools/capture-fixture.sh` ajuda muito.

## Traduções

Os textos-fonte estão em inglês. Para atualizar o catálogo depois de mudar textos:

```bash
xgettext --from-code=UTF-8 -L JavaScript -k_ -kN_ -kngettext:1,2 \
  --package-name=gnome-resource-monitor -f po/POTFILES.in -o po/gnome-resource-monitor.pot
msgmerge --update po/pt_BR.po po/gnome-resource-monitor.pot
```

Para adicionar um idioma: crie `po/<código>.po` a partir do `.pot` (por exemplo com
`msginit`), inclua o código em `po/LINGUAS` e na lista `LANGUAGES` de `src/core/i18n.js`, e
acrescente a opção à chave `language` do schema.

## Licença e autor

Criado por **Guilherme Galarça** ([@guilhermemcr1](https://github.com/guilhermemcr1)).

Distribuído sob a licença **GPL-2.0-or-later**. Veja [LICENSE](LICENSE).

---

## English

**Resource Monitor** is a GNOME Shell 51 extension that shows CPU (total and per core, usage
and frequency), memory, disks, network, GPU (AMD, Intel and NVIDIA), temperatures, fans,
voltages, battery and top processes in the top bar.

- Reads only `/proc` and `/sys`: no network, no telemetry, no root, no extra programs. It
  never wakes a suspended discrete GPU.
- Each top-bar item can be text, a level bar or a graph, with an editable name, icon and
  scale; the whole bar can be scaled from 60% to 120%.
- The details menu lists every reading, with a per-core usage and frequency table.
- The interface is available in English and Brazilian Portuguese (switchable live in
  **General → Interface language**). Settings can be exported to and imported from a JSON
  preset.
- The **About** page shows which data sources were detected on your computer and which
  optional tools (`nvidia-smi`, `drivetemp`) are missing.

Install from source with the commands in [Instalação](#instalação), then log out and back in
(Wayland) and run `gnome-extensions enable gnome-resource-monitor@localhost`. Run
`tools/devkit.sh` to try it in an isolated virtual GNOME Shell first.

License: GPL-2.0-or-later. Author: Guilherme Galarça.
