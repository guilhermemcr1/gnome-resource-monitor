# Resource Monitor

Monitor de hardware para a barra superior do **GNOME Shell 51**: processador, memória, discos,
rede, GPU (AMD, Intel e NVIDIA), temperaturas, ventoinhas, bateria e processos, lidos direto do
kernel, sem programas extras e sem root.

![Barra superior com CPU, frequência, RAM, temperatura, gráfico de CPU e rede](docs/screenshots/panel.png)

<table>
  <tr>
    <td><img src="docs/screenshots/menu-cpu.png" alt="Menu do processador com uso e frequência por núcleo" width="280"></td>
    <td><img src="docs/screenshots/prefs-top-bar.png" alt="Preferências: itens da barra superior" width="400"></td>
  </tr>
</table>

## Recursos

- Itens da barra em **texto, barra de nível ou gráfico**, com nome, ícone e escala editáveis.
- Menu com todas as leituras, incluindo uso e frequência **por núcleo**.
- **Leve e local**: ≈ 0,6% de um núcleo; só lê `/proc` e `/sys`; sem rede nem telemetria;
  não acorda a GPU dedicada em repouso.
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

**Opcional:** `nvidia-smi` para GPUs NVIDIA com driver proprietário e o módulo `drivetemp` para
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

**English:** GNOME Shell 51 extension that shows CPU (per core, usage and frequency), memory,
disks, network, GPU (AMD, Intel and NVIDIA), sensors, fans, battery and top processes in the
top bar. It reads only `/proc` and `/sys` (no network, no root) and never wakes a suspended
discrete GPU. The interface is available in English and Brazilian Portuguese. Install with the
commands above.
