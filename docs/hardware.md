# Hardware e solução de problemas

[← README](../README.md)

A página **Sobre** das preferências mostra o que foi detectado no seu computador e o que falta.

## Requisitos opcionais

| Para | Precisa de |
|---|---|
| GPU NVIDIA com driver proprietário | `nvidia-smi` (vem com o driver; no Fedora com RPM Fusion, pacote `xorg-x11-drv-nvidia-cuda`) |
| Temperatura de discos SATA | módulo do kernel `drivetemp` |

Nada mais é necessário: a extensão não usa `lm_sensors`, UPower nem root.

## Suporte por hardware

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
| GPU NVIDIA aparece como "sem suporte" | Instale o `nvidia-smi`. |
| Ventoinha só mostra "nível 0 de 1" | O driver do notebook só expõe ventoinhas ACPI (veja acima). |
| Sem temperatura em disco SATA | `sudo modprobe drivetemp`; para carregar sempre: `echo drivetemp \| sudo tee /etc/modules-load.d/drivetemp.conf` |
| Sem temperatura da CPU | Confira se o módulo `coretemp` (Intel) ou `k10temp` (AMD) está carregado: `lsmod`. |
| Algum item some da barra | Os itens não couberam: reduza o tamanho em **Barra superior → Aparência** ou remova itens. |

Erros da extensão aparecem no log do Shell:

```bash
journalctl -f -o cat /usr/bin/gnome-shell | grep -i resource-monitor
```

## Privacidade e desempenho

- Sem privilégios extras: só leitura de arquivos públicos de `/proc` e `/sys`.
- A rede só é usada pelo monitor de ping, com o programa `ping` do sistema e só para os endereços
  que você cadastrar. Sem endereços, nada é enviado.
- Toda leitura é assíncrona, sem travar o Shell.
- Com o menu fechado, são coletadas as leituras da barra e as do histórico (CPU, memória, rede,
  disco e temperatura da CPU). Dá para desligar o histórico em **Menu → Guardar o histórico com o
  menu fechado**. A GPU e os processos só são lidos enquanto são exibidos.
- Com os itens padrão, o histórico ligado e intervalo de 2 s, o custo medido foi de **≈ 0,4% de um
  núcleo** no processo do GNOME Shell com o menu fechado, incluindo o redesenho da barra.
- Com o menu aberto, os cartões recebem os valores novos aos poucos, alguns por quadro, para que a
  atualização não trave a animação.
