# Resource Monitor

Monitor de hardware para a barra superior do **GNOME Shell 48 a 51**: processador, memória, discos,
rede, ping, GPU (AMD, Intel e NVIDIA), temperaturas, ventoinhas, bateria e processos, lidos direto
do kernel e sem root.

![Barra superior com CPU, RAM, temperatura e rede, coloridas por nível](docs/screenshots/panel.png)

<table>
  <tr>
    <td><img src="docs/screenshots/menu.png" alt="Menu com os cartões em duas colunas e uma faixa para cada núcleo da CPU" width="460"></td>
    <td><img src="docs/screenshots/prefs-top-bar.png" alt="Preferências: itens da barra superior, com as abas embaixo" width="400"></td>
  </tr>
</table>

## Recursos

- Itens da barra em **texto, barra de nível ou gráfico**, com nome, ícone e escala editáveis.
- **Cores por nível**: normal, médio e alto, com limites e cores editáveis.
- Menu em cartões, em duas colunas, com **gráfico de histórico** de cada recurso e uma faixa para
  cada núcleo da CPU; cada cartão abre os detalhes das suas leituras.
- **Monitor de ping**: último tempo, média e perda de pacotes dos endereços que você escolher.
- **Alertas** quando uma leitura fica alta por um tempo ou um endereço para de responder.
- **Leve e local**: ≈ 0,4% de um núcleo com o menu fechado; só lê `/proc` e `/sys`; sem
  telemetria; a rede só é usada para pingar os endereços que você cadastrar; não acorda a GPU
  dedicada em repouso.
- Interface em **português e inglês**, com troca ao vivo.
- **Presets**: exporte a configuração para JSON e importe em outro computador.
- Página **Sobre** com o diagnóstico do que foi detectado no seu computador.

## Instalação

```bash
git clone https://github.com/guilhermemcr1/gnome-resource-monitor.git
cd gnome-resource-monitor
gnome-extensions pack --force --extra-source=src --extra-source=icons --podir=po .
gnome-extensions install --force gnome-resource-monitor@localhost.shell-extension.zip
```

No Wayland, encerre a sessão e entre de novo. Depois ative:

```bash
gnome-extensions enable gnome-resource-monitor@localhost
```

Para experimentar antes num GNOME Shell virtual, sem mexer na sua sessão, rode
`tools/devkit.sh`.

**Opcional:** `ping` (pacote `iputils`) para o monitor de ping, `nvidia-smi` para GPUs NVIDIA com driver proprietário e o módulo `drivetemp` para
temperatura de discos SATA.

## Documentação

| | |
|---|---|
| [Uso](docs/usage.md) | barra, menu, preferências, idioma e presets |
| [Hardware e solução de problemas](docs/hardware.md) | o que cada hardware expõe e o que fazer quando algo não aparece |
| [Desenvolvimento](docs/development.md) | estrutura do código, testes, Shell virtual, traduções e como contribuir |

## Licença

GPL-2.0-or-later ([LICENSE](LICENSE)). Criado por **Guilherme Galarça**
([@guilhermemcr1](https://github.com/guilhermemcr1)).

---

**English:** GNOME Shell 48–51 extension that shows CPU (per core, usage and frequency), memory,
disks, network, ping, GPU (AMD, Intel and NVIDIA), sensors, fans, battery and top processes in the
top bar, with a history graph for each of them, level colors and alerts. It reads only `/proc` and
`/sys`, uses the network only to ping the addresses you add, and never wakes a suspended discrete GPU. The interface is available in English and Brazilian Portuguese. Install with the
commands above.
