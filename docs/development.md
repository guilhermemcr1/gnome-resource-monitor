# Desenvolvimento

[← README](../README.md)

## Estrutura

```
extension.js        ponto de entrada no Shell (enable/disable)
prefs.js            janela de preferências
src/core/           lógica sem interface: registro de leituras, agendador, formatação,
                    histórico, níveis, alertas, idioma, presets, diagnóstico
src/providers/      um provedor por fonte: cpu, memory, disk, filesystem, network, ping,
                    gpu-amd, gpu-intel, gpu-nvidia, hwmon, acpifan, battery, processes
src/ui/             barra superior e menu (St/Clutter)
src/prefs/          páginas das preferências (GTK 4 + libadwaita)
schemas/            schema GSettings
po/                 traduções
icons/              ícones simbólicos próprios
tests/              testes (gjs) e fixtures de /proc e /sys anonimizadas
tools/              devkit.sh (Shell virtual), test-shells.sh (GNOME 48 a 51) e capture-fixture.sh
docs/               documentação e capturas de tela
```

## Testes e lint

```bash
gjs -m tests/run.js           # testes: parsers, provedores contra fixtures, presets, idioma
npm install && npx eslint .   # lint (só para desenvolvimento; requer Node.js)
```

As regras do ESLint proíbem E/S síncrona e acesso à rede no código da extensão. A única exceção à
regra de rede é o monitor de ping, que usa o programa `ping` e só os endereços do usuário.

## Shell virtual

`tools/devkit.sh` empacota a extensão e a roda num GNOME Shell **virtual e isolado**, com D-Bus,
diretórios XDG e GSettings próprios (em `~/.cache/gnome-resource-monitor-devkit`). Sua sessão,
seu dconf e `~/.local/share/gnome-shell` não são tocados, e não precisa de logout.

```bash
tools/devkit.sh              # abre o Shell virtual numa janela (requer o pacote mutter-devkit)
tools/devkit.sh --headless   # roda um Shell invisível por 15 s e diz se a extensão ativou sem erros
tools/devkit.sh --reset      # começa de uma configuração virtual limpa
```

Para testar uma alteração, feche a janela e rode o script de novo.

### Todas as versões suportadas

`tools/test-shells.sh` roda os testes unitários e um roteiro de uso em Shells **reais** de cada
versão: GNOME 48, 49 e 50 em contêineres do Fedora 42, 43 e 44, e o Shell instalado na máquina.
O roteiro clica no indicador com cada botão, abre o menu e todas as páginas e janelas das
preferências, dispara alertas, muda as configurações, desliga e religa a extensão e confere o log.

```bash
tools/test-shells.sh         # 48, 49, 50 e o instalado (a primeira vez baixa uns 2 GB por versão)
tools/test-shells.sh 48      # só uma versão
tools/test-shells.sh host    # só o Shell instalado, sem contêiner
```

Requer Docker ou Podman. As capturas de tela e os logs ficam em
`~/.cache/gnome-resource-monitor-shells/<versão>`.

Uma diferença entre as versões tem código próprio: até o GNOME 49 o botão do painel abre o menu
por evento, e a partir do 50 por gesto (`src/ui/indicator.js`).

## Fixtures de hardware

`tools/capture-fixture.sh <pasta>` gera uma fixture a partir do seu computador. Ela copia só uma
lista de atributos permitidos, nunca números de série, modelos ou endereços MAC, e falha se o
seu nome de usuário aparecer na saída. Para hardware ainda não suportado, uma fixture dessas
anexada a uma issue ajuda muito.

## Traduções

Os textos-fonte estão em inglês. Depois de mudar textos, atualize o catálogo:

```bash
xgettext --from-code=UTF-8 -L JavaScript -k_ -kN_ -kngettext:1,2 \
  --package-name=gnome-resource-monitor -f po/POTFILES.in -o po/gnome-resource-monitor.pot
msgmerge --update po/pt_BR.po po/gnome-resource-monitor.pot
```

Para adicionar um idioma:

1. Crie `po/<código>.po` a partir do `.pot` (por exemplo com `msginit`).
2. Inclua o código em `po/LINGUAS`.
3. Adicione o idioma à lista `LANGUAGES` de `src/core/i18n.js` e às opções da chave `language`
   do schema.

## Contribuindo

Abra uma [issue](https://github.com/guilhermemcr1/gnome-resource-monitor/issues) ou um pull
request. Antes de enviar, rode os testes, o lint e `tools/test-shells.sh`.
