# Uso

[← README](../README.md)

## O que é monitorado

| Categoria | Leituras | Fonte |
|---|---|---|
| Processador | uso total e por núcleo, frequência média e por núcleo, carga média (1, 5 e 15 min) | `/proc/stat`, `cpufreq`, `/proc/loadavg` |
| Memória | RAM e swap: uso, usado e total | `/proc/meminfo` |
| Discos | leitura e escrita por disco, espaço por partição local, temperatura do disco | `/proc/diskstats`, `statfs`, hwmon |
| Rede | download e upload por interface e o total das interfaces físicas | `/proc/net/dev` |
| Ping | último tempo, média e perda de pacotes de cada endereço cadastrado | programa `ping` |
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

O tamanho dos itens vai de 60% a 120%. No modo **compacto** (ligado por padrão), porcentagens,
temperaturas e taxas aparecem sem casas decimais e com menos espaço entre os itens. Se eles não
couberem na barra, os excedentes são ocultados e aparece "…".

### Cores por nível

Uso de CPU, memória e GPU, temperaturas, espaço em disco e ping mudam de cor conforme o valor:
**normal**, **médio** e **alto**. O nível normal é branco por padrão (a cor do texto do tema); só o
médio e o alto chamam atenção. As três cores e os limites ficam em **Cores e alertas**. Para desligar
a cor em um item só, use ✎ na lista de itens da barra.

### Ações do mouse

| Botão | Ação |
|---|---|
| Esquerdo | abre o menu |
| Do meio | abre o monitor do sistema instalado (Monitor do Sistema, Resources, Mission Center…) |
| Direito | abre as preferências |

## Menu de detalhes

Clique no indicador para abrir o menu. Os gráficos cobrem os últimos 60 ciclos (2 minutos no
intervalo padrão), e cada cartão usa a forma que melhor responde à pergunta daquele dado:

- **Processador**: uso e temperatura com a tendência, e uma faixa por núcleo em que a cor mais forte
  significa mais uso.
- **Memória**: quanto da RAM e da Swap está ocupado, e as duas curvas no mesmo gráfico.
- **Rede** e **Discos**: entrada acima da linha e saída abaixo, na mesma escala; o pico fica no topo.
- **GPUs**: uso, frequência e memória de vídeo.
- **Temperaturas**: o sensor mais quente de cada componente, com a marca do limite alto. As
  ventoinhas ficam no topo do cartão e todos os sensores, nos detalhes.
- **Ping** de cada endereço: uma barra por ping enviado; sem resposta, a barra ocupa toda a altura na
  cor de nível alto.
- **Espaço em disco**, **bateria** e os **processos** que mais usam CPU e memória.

O cartão da CPU ocupa toda a largura e os outros ficam em duas colunas. Em monitores com menos de
1000 px de largura o menu usa uma coluna só.

Cartões com uma seta abrem os detalhes ao clicar. Os gráficos usam a cor do recurso; eles e os
números passam para a cor de médio ou alto quando a leitura chega lá. O histórico da GPU só é
gravado enquanto ela está sendo exibida, para que a GPU dedicada possa entrar em repouso.

O menu tem fundo próprio e não usa o desfoque do Blur my Shell: numa área desse tamanho ele deixa o
menu lento, e o que está atrás atrapalha a leitura.

Os botões do topo abrem o monitor do sistema, copiam um resumo das leituras e abrem as preferências.

## Monitor de ping

Em **Rede → Adicionar**, informe um endereço (nome ou IP) e, se quiser, um nome. Para cada um,
escolha o que mostrar na barra: **último ping**, **ping médio** ou **perda de pacotes**.

O intervalo entre pings (1–60 s) e o período da média e da perda (10–3600 s) valem para todos os
endereços. Um endereço que não responde aparece como "—" na cor de nível alto.

O ping roda enquanto o endereço estiver cadastrado. Alguns servidores e redes bloqueiam ping: nesse
caso, "sem resposta" não quer dizer que estão fora do ar.

## Alertas

Em **Cores e alertas → Alertas** (desligados por padrão). Você recebe uma notificação quando uma
leitura fica no nível alto pelo tempo escolhido, ou quando um endereço para de responder. O alerta
só se repete depois que o valor cair, e no máximo uma vez a cada 5 minutos por leitura.

## Preferências

Abra pelo menu da extensão, pelo app **Extensões** ou com
`gnome-extensions prefs gnome-resource-monitor@localhost`.

| Página | O que dá para fazer |
|---|---|
| **Barra superior** | adicionar, ordenar (↑ ↓), editar (✎) e remover itens; formato, ícone, nome, escala e cor por nível de cada um; uso por núcleo; frequência da CPU; tamanho, modo compacto e posição |
| **Menu** | histórico com o menu fechado, processos e cor de cada gráfico |
| **Cores e alertas** | as três cores de nível, os limites de cada leitura e as notificações |
| **Rede** | endereços para ping, o que cada um mostra na barra, intervalo e período da média |
| **Sensores** | renomear sensores (vale na barra e no menu) e ocultá-los do menu |
| **Geral** | idioma; intervalo de atualização (1–60 s); unidades (°C/°F, bytes/bits); casas decimais; presets; sobre e diagnóstico; restaurar padrões |

As abas ficam na parte inferior da janela.

<img src="screenshots/prefs-colors.png" alt="Preferências: página Cores e alertas" width="420">

### Idioma

Em **Geral → Idioma da interface**: *Automático* (segue o sistema), *English* ou *Português
(Brasil)*. A troca vale na hora para a barra, o menu e as preferências. Os números seguem o
idioma: `45,3%` em português, `45.3%` em inglês.

### Presets

Em **Geral → Preset**, **Exportar preset…** salva a configuração num arquivo JSON: itens da
barra, cores, limites, alertas, endereços de ping, nomes e sensores ocultos, unidades, intervalo,
posição e tamanho. **Importar preset…**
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
