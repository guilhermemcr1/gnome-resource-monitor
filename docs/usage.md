# Uso

[← README](../README.md)

## O que é monitorado

| Categoria | Leituras | Fonte |
|---|---|---|
| Processador | uso total e por núcleo, frequência média e por núcleo, carga média (1, 5 e 15 min) | `/proc/stat`, `cpufreq`, `/proc/loadavg` |
| Memória | RAM e swap: uso, usado e total | `/proc/meminfo` |
| Discos | leitura e escrita por disco, espaço por partição local, temperatura do disco | `/proc/diskstats`, `statfs`, hwmon |
| Rede | download e upload por interface e o total das interfaces físicas | `/proc/net/dev` |
| Gráficos | uso, VRAM, temperatura, frequência, potência e ventoinha | sysfs (AMD e Intel), `nvidia-smi` (NVIDIA) |
| Sensores | temperaturas, ventoinhas (RPM e % de PWM), tensões, correntes e potências; ventoinhas ACPI | `/sys/class/hwmon`, `/sys/class/thermal` |
| Bateria | carga, estado, tempo restante, potência, tensão, saúde e ciclos; adaptador de energia | `/sys/class/power_supply` |
| Processos | os 5 que mais usam CPU e os 5 que mais usam memória (só no menu) | `/proc/<pid>/stat` |

## Barra superior

Cada item mostra uma leitura, com ou sem ícone e nome:

| Formato | Exemplo | Serve para |
|---|---|---|
| Texto | `CPU 12,5%` | qualquer leitura |
| Barra de nível | ▮ | leituras com escala (porcentagens ou com máximo definido) |
| Gráfico | ▁▂▅▃▆ | histórico recente de qualquer leitura numérica |

Itens especiais:

- **Uso por núcleo**: uma barra para cada núcleo, no lugar da média.
- **Frequência da CPU**: o clock médio dos núcleos, ao lado do uso.
- **Rede compacta**: upload em cima e download embaixo, num item só.
- **Temperatura da CPU (automática)**: escolhe o sensor certo (`coretemp`, `k10temp` e outros).
- **GPU principal**: a GPU dedicada, se houver, ou a integrada.

O tamanho dos itens vai de 60% a 120%. Se eles não couberem na barra, os excedentes são
ocultados e aparece "…".

## Menu de detalhes

Clique no indicador para abrir o menu, com uma seção por categoria. Ele mostra todas as
leituras disponíveis, não só as da barra, e o estado de cada fonte: em repouso, sem suporte ou
indisponível.

No **Processador**, uso e frequência de cada núcleo ficam numa tabela:

```
Núcleo        Uso   Frequência
Núcleo 0     0,0%     2,50 GHz
Núcleo 1     8,1%     2,44 GHz
```

O menu também lista os processos que mais usam CPU e memória (dá para desligar) e tem um atalho
para as preferências.

## Preferências

Abra pelo menu da extensão, pelo app **Extensões** ou com
`gnome-extensions prefs gnome-resource-monitor@localhost`.

| Página | O que dá para fazer |
|---|---|
| **Barra superior** | adicionar, ordenar (↑ ↓), editar (✎) e remover itens; formato, ícone, nome e escala de cada um; uso por núcleo; frequência da CPU; tamanho dos itens |
| **Sensores** | renomear sensores (vale na barra e no menu) e ocultá-los do menu |
| **Geral** | idioma; intervalo de atualização (1–60 s); unidades (°C/°F, bytes/bits); casas decimais; posição na barra; processos no menu; presets; restaurar padrões |
| **Sobre** | versão, autor, links e diagnóstico: cada fonte de dados detectada, se responde e quais programas ou módulos opcionais faltam |

<img src="screenshots/prefs-general.png" alt="Preferências: página Geral" width="420">

### Idioma

Em **Geral → Idioma da interface**: *Automático* (segue o sistema), *English* ou *Português
(Brasil)*. A troca vale na hora para a barra, o menu e as preferências. Os números seguem o
idioma: `45,3%` em português, `45.3%` em inglês.

### Presets

Em **Geral → Preset**, **Exportar preset…** salva a configuração num arquivo JSON: itens da
barra, nomes e sensores ocultos, unidades, intervalo, posição e tamanho. **Importar preset…**
aplica um arquivo desses, depois de confirmar.

Cada valor é conferido contra o schema da extensão (tipo e faixa). Valores inválidos ou
desconhecidos são ignorados e avisados, sem afetar o resto. O idioma não faz parte do preset.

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

## Atualizar e desinstalar

Para atualizar, rode `git pull`, repita o `pack` e o `install --force` do README e entre de
novo na sessão. As configurações são mantidas.

```bash
gnome-extensions uninstall gnome-resource-monitor@localhost
```
