# NetScope — Gratis Netwerk & App Monitor (Pterodactyl Egg)

Een **100% gratis, open-source en overzichtelijke netwerkmonitor** als vervanger van `ntopng` in [Pterodactyl Panel](https://pterodactyl.io/).

Gebouwd om precies de beperkingen van `ntopng Community Edition` op te lossen:
- **UniFi-stijl netwerk- & onderzoeksplatform** (vaste linkerzijbalk, Nederlands & Engels, donker/licht thema, strak op ultrawide én mobiel).
- **85+ herkenbare app-iconen** (YouTube, Netflix, Discord, WhatsApp, Steam, Spotify, TikTok, Instagram, Minecraft, Videoland, NPO Start, Ziggo GO, PlayStation, Xbox, ChatGPT, enz.) zonder externe CDN.
- **100% gratis zonder betaalmuren of Pro-banners**, inclusief 30 dagen persistente historie in SQLite, Network Health (latency, packet loss, jitter, uptime), DNS Analytics, Beveiligingsmeldingen en live Pterodactyl-containerverkeer.
- **Interactieve Netwerkkaart & Double NAT**: herkent automatisch je **Lokaal LAN** (bijv. `192.168.50.0/24`), **Modem NAT** (bijv. `192.168.178.0/24`) en **Docker / Pterodactyl** (`172.18.0.0/16`) met zoombare topologie, WAN-info en on-demand snelheidstest.
- **Geavanceerde bandbreedte- & apparaatonderzoek**: zoombare grafiek met crosshair, punt vastzetten, pakketten/sec & context-correlatie op pieken, en eigen detailpagina's per app en apparaat.
- **Geen ruis in je grafieken**: achtergrondverkeer zoals `mDNS`, `SSDP` en `SamsungSDP` wordt standaard netjes verborgen onder één schakelaar (*Systeemruis verbergen*).

> **Bestaande NetScope server updaten?** Als `AUTO_UPDATE=true` aanstaat in Pterodactyl, hoef je alleen maar op **Restart** te klikken — de nieuwste versie wordt automatisch binnengehaald en lokaal gebouwd met behoud van al je opgeslagen data.

---

## Waarom overgestapt van ntopng naar NetScope?

| Onderdeel | Oude `ntopng` Egg | Nieuwe **NetScope** Egg |
| --- | --- | --- |
| **Overzichtelijkheid** | Technische tabellen, verwarrende grafieken en `SamsungSDP`/`mDNS` ruis bovenaan | Overzichtelijke kaarten, live snelheidsgrafiek & ruisfilter |
| **Applicatie-iconen** | Alleen tekstlabels (zoals `TLS 8`, `Unknown`) | 85+ kleurrijke, offline SVG app- & apparaattype-iconen |
| **Prijs & Functies** | Betaalmuur & Pro/Enterprise banners, beperkte historie | **100% gratis**, geen banners, 30 dagen historie inbegrepen |
| **Double NAT** | Alleen basisherkenning, lastig in te stellen | Automatische Double NAT-detectie, multi-subnet scan & topologie |
| **Huisnetwerk zichtbaarheid** | Ziet via passief sniffen alleen eigen server + broadcast | Ingebouwde LAN DNS-monitor + optionele **AdGuard Home** koppeling |
| **Pterodactyl Containers** | Alleen totale bridge-interface | Live RX/TX snelheid, volume & geheugen per Pterodactyl container |

*(De oorspronkelijke ntopng Egg staat nog als fallback in [`legacy/egg-ntopng.json`](./legacy/egg-ntopng.json), aangevuld met Double NAT `--local-networks` ondersteuning.)*

---

## Hoe Double NAT & NetScope samenwerken

```text
  [ Internet ]
       │
       ▼
  [ Provider Modem / ISP Router ] ── Subnet 2 (Modem NAT): 192.168.178.0/24 (bijv. 192.168.178.1)
       │
       ▼
  [ Eigen Router (bijv. ASUS GT-AX6000) ] ── Subnet 1 (Lokaal LAN): 192.168.50.0/24 (bijv. 192.168.50.1)
       │
       ├── Telefoons, PC's, Smart TV, Consoles (192.168.50.x)
       └── [ Linux Wings Server ] (enp2s0, bijv. 192.168.50.49)
                 │
                 ├── NetScope Monitor (poort 3001 web UI + optionele LAN DNS op poort 53)
                 └── [ pterodactyl0 ] ── Subnet 3 (Docker): 172.18.0.0/16 (Game servers)
```

> **Beveiligingswaarschuwing:** NetScope gebruikt `/var/run/docker.sock` vanuit de Pterodactyl wrapper-container om de `netscope-host` container te beheren. Geef dit Egg en de Docker Socket mount daarom **alleen aan je eigen admin-account**, nooit aan gewone gebruikers.

---

## Benodigdheden

- Een Linux-host met Docker en Pterodactyl Wings
- Admin-toegang tot je Pterodactyl Panel
- Root- of `sudo`-toegang op je Wings-server

---

## Stap 1: Wings Host voorbereiden

> **Heb je de oude `ntopng` Egg al eerder ingesteld op deze server?**
> Dan zijn stap **2, 3 en 4** (Docker socket ACL en `allowed_mounts` in Wings) al klaar! Je hoeft dan alleen nog de datamap in **1.1** aan te maken en eventueel de firewall in **1.5** te openen.

### 1.1 Datamap aanmaken voor persistente historie

```bash
sudo mkdir -p /opt/netwerk-monitor/data
```

### 1.2 Docker socket rechten geven aan gebruiker `pterodactyl`

```bash
sudo apt-get update && sudo apt-get install -y acl
sudo setfacl -m u:pterodactyl:rw /var/run/docker.sock
```

### 1.3 Rechten behouden na een herstart van Docker

```bash
sudo mkdir -p /etc/systemd/system/docker.service.d
sudo tee /etc/systemd/system/docker.service.d/pterodactyl-acl.conf > /dev/null <<'EOF'
[Service]
ExecStartPost=/usr/bin/setfacl -m u:pterodactyl:rw /var/run/docker.sock
EOF
sudo systemctl daemon-reload
```

### 1.4 Docker socket toestaan in Wings

Maak eerst een back-up van je Wings-configuratie:

```bash
sudo cp /etc/pterodactyl/config.yml /etc/pterodactyl/config.yml.bak
```

Voeg `/var/run/docker.sock` toe onder `allowed_mounts:` in `/etc/pterodactyl/config.yml`:

```yaml
allowed_mounts:
  - /var/run/docker.sock
```

Herstart Wings en controleer de status:

```bash
sudo systemctl restart wings
systemctl is-active wings
getfacl /var/run/docker.sock
```

Controleer dat `systemctl is-active wings` `active` teruggeeft en `getfacl` de regel `user:pterodactyl:rw-` bevat.

### 1.5 Firewall poorten openen (indien je `ufw` gebruikt)

Sta de webinterface-poort (`3001/tcp`) en optioneel de ingebouwde LAN DNS-monitor (`53`) toe vanaf je lokale netwerk:

```bash
sudo ufw allow from 192.168.50.0/24 to any port 3001 proto tcp
sudo ufw allow from 192.168.50.0/24 to any port 53
```

*(Pas `192.168.50.0/24` aan als jouw router een ander lokaal subnet gebruikt, zoals `192.168.1.0/24`.)*

---

## Stap 2: NetScope Egg importeren & Server aanmaken in Pterodactyl

### 2.1 Egg importeren

1. Download [`egg-netscope.json`](./egg-netscope.json) uit deze repository.
2. Ga in Pterodactyl Panel naar **Admin** -> **Nests**.
3. Kies een bestaand Nest (bijv. **Monitoring**) of maak er een aan.
4. Klik op **Import Egg**, upload `egg-netscope.json` en klik op **Import**.

### 2.2 Docker Socket Mount aanmaken (als deze nog niet bestaat)

1. Ga naar **Admin** -> **Mounts** -> **Create New**.
2. Vul in:
   - **Name:** `Docker Socket`
   - **Description:** `Allows admin containers to control Docker on the host`
   - **Source:** `/var/run/docker.sock`
   - **Target:** `/var/run/docker.sock`
   - **Read Only:** `False`
   - **User Mountable:** `False`
3. Sla op en koppel onderaan:
   - **Eggs:** `NetScope Network Monitor`
   - **Nodes:** Jouw Wings node

*(Bestaat de `Docker Socket` mount al van `ntopng`? Open de bestaande mount en vink `NetScope Network Monitor` aan bij **Eggs**.)*

### 2.3 Dummy-allocatie aanmaken in Pterodactyl

> **Belangrijk:** Wings bindt de gekozen Pterodactyl-serverpoort aan de wrapper-container, terwijl NetScope met `--net=host` draait. Kies daarom een **aparte dummy-poort** (bijv. `3099`) die **niet gelijk is aan `WEB_PORT` (`3001`)**.

1. Ga naar **Admin** -> **Nodes** -> jouw node -> **Allocation**.
2. Maak een ongebruikte dummy-poort aan, bijvoorbeeld `3099`.

### 2.4 Server aanmaken & Mount koppelen

1. Ga naar **Admin** -> **Servers** -> **Create New**.
2. Vul de serverinstellingen in:
   - **Owner:** Jouw eigen admin-account
   - **Default Allocation:** De dummy-poort (`3099`), **niet** `3001`
   - **Nest / Egg:** `NetScope Network Monitor`
   - **Docker Image:** `ghcr.io/pterodactyl/yolks:debian`
   - **Startup Variabelen controleren:**
     - `INTERFACE_1`: Jouw fysieke netwerkkaart (check met `ip -br link`, bijv. `enp2s0`)
     - `INTERFACE_2`: `pterodactyl0` (of leeg laten)
     - `LOCAL_SUBNET`: Jouw lokale router-subnet (bijv. `192.168.50.0/24`)
     - `UPSTREAM_SUBNET`: Het subnet van je provider-modem (bijv. `192.168.178.0/24`, leeg laten bij enkele NAT)
     - `INNER_GATEWAY`: IP van je eigen router (bijv. `192.168.50.1`)
     - `OUTER_GATEWAY`: IP van je provider-modem (bijv. `192.168.178.1`)
3. Open na het aanmaken de server via **Admin** -> **Servers** -> jouw server -> **Mounts** en voeg de **Docker Socket** mount toe.

### 2.5 Starten & Openen

1. Open de server in Pterodactyl en klik op **Start**.
2. De eerste start downloadt de broncode en bouwt automatisch lokaal de Docker image (`netscope-monitor:local`). Wacht tot in de console verschijnt:
   ```text
   NetScope is gestart op http://0.0.0.0:3001
   ```
3. Open het dashboard in je browser:
   ```text
   http://<server-ip>:3001
   ```

---

## Stap 3 (Aanbevolen): Volledig huisnetwerk + App-iconen op je router activeren

Een normale Linux-server ziet via passief packet sniffen (`tcpdump`/`ntopng`) **alleen het verkeer van de server zelf en multicast/broadcast**. Verkeer van je iPhone, Gaming PC of Smart TV gaat rechtstreeks via de switch/Wi-Fi van je router en passeert de server niet.

NetScope lost dit op met een ingebouwde, supersnelle **LAN DNS-monitor** die alleen op het LAN-IP van je server luistert (dus geen conflict geeft met Ubuntu/Debian `systemd-resolved`!).

### Optie A: Via je eigen router (bijv. ASUS GT-AX6000)
1. Open je router (bijv. `http://192.168.50.1`).
2. Ga naar **LAN** -> tabblad **DHCP Server**.
3. Vul bij **DNS Server 1** het IP-adres van je Wings-server in (bijv. `192.168.50.49`).
4. Laat **DNS Server 2** leeg (of vul `1.1.1.1` in als secundaire fallback).
5. Klik op **Apply / Toepassen**.
6. Vernieuw eventueel de Wi-Fi verbinding op je telefoon/PC (of wacht tot DHCP vernieuwt). Direct verschijnen alle apparaten met app-iconen zoals YouTube, Netflix, Discord, WhatsApp, Steam en TikTok in NetScope!

### Optie B: Gebruik je al AdGuard Home?
Draai je al **AdGuard Home** in je netwerk? Dan hoef je niets op je router te veranderen:
1. Zet in de Pterodactyl **Startup**-variabelen van NetScope:
   - `ENABLE_DNS_MONITOR` = `false` (optioneel als AdGuard al op dezelfde host op poort 53 draait)
   - `ADGUARD_URL` = `http://<adguard-ip>:<poort>` (bijv. `http://192.168.50.2:3000`)
   - `ADGUARD_AUTH` = `gebruiker:wachtwoord` (indien AdGuard Home beveiligd is)
2. Herstart NetScope — alle AdGuard query-logs worden automatisch vertaald naar apps met iconen per apparaat!

---

## Stap 4: Upgraden vanaf de oude `ntopng` Egg

Wil je de oude `ntopng` container netjes stoppen en vervangen door NetScope?

1. Stop de oude `ntopng` server in het Pterodactyl Panel.
2. Verwijder op de Wings-host voor de zekerheid eventuele overgebleven container:
   ```bash
   docker rm -f ntopng-host
   ```
3. Importeer [`egg-netscope.json`](./egg-netscope.json), maak de NetScope server aan (stap 2), en start hem.
4. *(Optioneel)* Verwijder later de oude `ntopng` server in Pterodactyl en ruim `/opt/ntopng/data` op als je die niet meer nodig hebt.

---

## Overzicht van alle Egg-variabelen

| Variabele | Omschrijving | Standaardwaarde |
| --- | --- | --- |
| `WEB_PORT` | HTTP-poort voor de NetScope webinterface (moet verschillen van dummy-allocatie) | `3001` |
| `INTERFACE_1` | Primaire fysieke netwerkkaart op de host | `enp2s0` |
| `INTERFACE_2` | Optionele tweede interface (`pterodactyl0`, leeg om uit te schakelen) | `pterodactyl0` |
| `LOCAL_SUBNET` | Subnet van je eigen router (Lokaal LAN) | `192.168.50.0/24` |
| `UPSTREAM_SUBNET` | Subnet van je provider-modem (Modem NAT, leeg bij enkele NAT) | `192.168.178.0/24` |
| `DOCKER_SUBNET` | Subnet van Pterodactyl/Docker containers | `172.18.0.0/16` |
| `INNER_GATEWAY` | IP van Hop 1 (eigen router) | `192.168.50.1` |
| `OUTER_GATEWAY` | IP van Hop 2 (provider modem) | `192.168.178.1` |
| `ENABLE_DNS_MONITOR` | Start ingebouwde LAN DNS-monitor/forwarder (`true`/`false`) | `true` |
| `DNS_BIND_IP` | IP om DNS op te binden (`auto` kiest automatisch IP van `INTERFACE_1`) | `auto` |
| `DNS_PORT` | Poort van DNS-monitor | `53` |
| `UPSTREAM_DNS` | Upstream DNS-servers voor doorgifte | `1.1.1.1,9.9.9.9` |
| `MONITOR_DOCKER` | Lees container-verkeer via read-only `/var/run/docker.sock` | `true` |
| `ADGUARD_URL` | Optionele AdGuard Home URL om query-logs te synchroniseren | *(leeg)* |
| `ADGUARD_AUTH` | Optionele AdGuard Home `gebruiker:wachtwoord` | *(leeg)* |
| `RETENTION_DAYS` | Aantal dagen dat historie lokaal bewaard blijft | `30` |
| `DEFAULT_LANG` | Standaardtaal (`nl` of `en`) | `nl` |
| `AUTO_UPDATE` | Bij opstarten automatisch nieuwste code van GitHub halen en bouwen | `true` |

---

## Double NAT Tips voor Pterodactyl

- **Modem in Bridge-modus (beste optie):** Kun je op je provider-modem (bijv. Ziggo ConnectBox / KPN Box) Bridge-modus of DMZ naar het WAN-IP van je eigen router inschakelen? Dan verdwijnt de dubbele NAT-laag en werken game servers direct met enkele port-forwards.
- **Double NAT behouden:** Laat `UPSTREAM_SUBNET` en `OUTER_GATEWAY` in NetScope ingevuld staan. Voor Pterodactyl game-server poorten moet je dan op je **modem** de poort doorzetten naar het **WAN-IP van je eigen router**, en op je **eigen router** dezelfde poort doorzetten naar je **Wings-server**.

---

## Troubleshooting

- **Poort 53 bezet door `systemd-resolved`:**
  NetScope bindt standaard met `DNS_BIND_IP=auto` alleen op het fysieke LAN-IP (zoals `192.168.50.49`) en **niet** op `0.0.0.0` of `127.0.0.53`, zodat het bijna altijd zonder conflict naast `systemd-resolved` draait. Krijg je toch een melding dat poort 53 bezet is (bijv. door AdGuard Home op dezelfde machine)? Zet dan `ENABLE_DNS_MONITOR=false` en koppel AdGuard via `ADGUARD_URL`, of controleer wat poort 53 gebruikt met `sudo ss -tulnp | grep :53`.
- **Geen toegang tot `/var/run/docker.sock`:**
  Voer `sudo setfacl -m u:pterodactyl:rw /var/run/docker.sock` opnieuw uit op de host en controleer of `/var/run/docker.sock` onder `allowed_mounts:` staat in `/etc/pterodactyl/config.yml`.
- **Apparaten achter modem (`192.168.178.x`) tonen geen MAC-adres:**
  Dat hoort zo bij Layer-3 routing over Double NAT (MAC-adressen gaan niet door een router heen). NetScope herkent ze wél via `nmap` en reverse-DNS op `OUTER_GATEWAY` en plaatst ze netjes in de zone **Modem NAT**.
- **Verkeerde interfacenaam:**
  Draai `ip -br link` op de Wings-host om je exacte netwerkkaart (zoals `enp2s0`, `eth0` of `eno1`) op te zoeken en pas `INTERFACE_1` aan onder het tabblad **Startup**.
- **Oude ntopng toch nodig?**
  Gebruik [`legacy/egg-ntopng.json`](./legacy/egg-ntopng.json), inclusief de toegevoegde `LOCAL_NETWORKS` (`-m`) instelling voor Double NAT.
