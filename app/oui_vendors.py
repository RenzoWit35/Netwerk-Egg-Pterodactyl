"""Offline MAC OUI fabrikant-lookup en apparaattype-herkenning."""

from __future__ import annotations

# Veelvoorkomende OUI-prefixes (AA:BB:CC) voor consumentenapparatuur, routers, IoT en servers
OUI_VENDORS: dict[str, str] = {
    # Apple
    "00:03:93": "Apple",
    "00:17:F2": "Apple",
    "00:1E:C2": "Apple",
    "04:0C:CE": "Apple",
    "14:10:9F": "Apple",
    "28:CF:DA": "Apple",
    "3C:15:C2": "Apple",
    "40:CB:C0": "Apple",
    "5C:F9:38": "Apple",
    "68:DB:CA": "Apple",
    "70:56:81": "Apple",
    "7C:D1:C3": "Apple",
    "84:38:35": "Apple",
    "8C:85:90": "Apple",
    "98:01:A7": "Apple",
    "A4:83:E7": "Apple",
    "AC:BC:32": "Apple",
    "B8:E8:56": "Apple",
    "BC:9F:EF": "Apple",
    "C8:2A:14": "Apple",
    "D0:03:4B": "Apple",
    "DC:A9:04": "Apple",
    "E0:AC:CB": "Apple",
    "F0:18:98": "Apple",
    "F4:5C:89": "Apple",

    # Samsung
    "00:07:AB": "Samsung",
    "00:12:47": "Samsung",
    "00:16:32": "Samsung",
    "00:21:19": "Samsung",
    "18:22:7E": "Samsung",
    "28:CC:01": "Samsung",
    "34:23:BA": "Samsung",
    "38:AA:3C": "Samsung",
    "4C:BC:A5": "Samsung",
    "50:B7:C3": "Samsung",
    "5C:0A:5B": "Samsung",
    "6C:B7:F4": "Samsung",
    "78:47:1D": "Samsung",
    "84:25:DB": "Samsung",
    "90:18:7C": "Samsung",
    "A0:82:1F": "Samsung",
    "B4:79:A7": "Samsung",
    "C4:73:1E": "Samsung",
    "D0:22:BE": "Samsung",
    "E4:7C:F9": "Samsung",
    "F0:25:B7": "Samsung",

    # ASUS (Routers, Moederborden, Laptops)
    "00:0C:6E": "ASUS",
    "00:11:D8": "ASUS",
    "00:15:F2": "ASUS",
    "00:1D:60": "ASUS",
    "04:92:26": "ASUS",
    "08:60:6E": "ASUS",
    "10:BF:48": "ASUS",
    "14:DA:E9": "ASUS",
    "1C:87:2C": "ASUS",
    "2C:56:DC": "ASUS",
    "30:5A:3A": "ASUS",
    "38:D5:47": "ASUS",
    "4C:ED:FB": "ASUS",
    "50:46:5D": "ASUS",
    "60:45:CB": "ASUS",
    "70:8B:CD": "ASUS",
    "74:D0:2B": "ASUS",
    "88:D7:F6": "ASUS",
    "AC:9E:17": "ASUS",
    "B0:6E:BF": "ASUS",
    "BC:EE:7B": "ASUS",
    "D4:5D:64": "ASUS",
    "F0:2F:74": "ASUS",
    "FC:34:97": "ASUS",

    # Intel
    "00:02:B3": "Intel",
    "00:1B:21": "Intel",
    "00:1E:64": "Intel",
    "00:21:6A": "Intel",
    "18:3D:A2": "Intel",
    "34:13:E8": "Intel",
    "48:51:B7": "Intel",
    "5C:E0:C5": "Intel",
    "68:05:CA": "Intel",
    "7C:7A:91": "Intel",
    "8C:EC:4B": "Intel",
    "A0:36:9F": "Intel",
    "B4:B6:76": "Intel",
    "D4:3D:7E": "Intel",
    "E8:B1:FC": "Intel",
    "F8:63:3F": "Intel",

    # Realtek
    "00:E0:4C": "Realtek",
    "10:7B:44": "Realtek",
    "20:89:84": "Realtek",
    "80:FA:5B": "Realtek",
    "98:28:A6": "Realtek",
    "B8:AE:ED": "Realtek",
    "D8:CB:8A": "Realtek",

    # Sony / PlayStation
    "00:04:1F": "Sony PlayStation",
    "00:13:15": "Sony PlayStation",
    "00:19:C5": "Sony PlayStation",
    "00:24:8D": "Sony",
    "28:0D:FC": "Sony PlayStation",
    "70:9E:29": "Sony PlayStation",
    "AC:89:95": "Sony",
    "BC:60:A7": "Sony PlayStation",
    "F8:46:1C": "Sony PlayStation",

    # Nintendo
    "00:09:BF": "Nintendo",
    "00:17:AB": "Nintendo",
    "00:1F:C5": "Nintendo",
    "34:AF:2C": "Nintendo",
    "40:D2:8A": "Nintendo",
    "58:BD:A3": "Nintendo",
    "7C:BB:8A": "Nintendo",
    "98:B6:E9": "Nintendo",
    "B8:78:26": "Nintendo",
    "E8:4E:CE": "Nintendo",

    # Microsoft / Xbox
    "00:0D:3A": "Microsoft",
    "00:50:F2": "Microsoft",
    "28:18:78": "Microsoft Xbox",
    "50:1A:C5": "Microsoft Xbox",
    "60:45:BD": "Microsoft Xbox",
    "7C:1E:52": "Microsoft",
    "98:5F:D3": "Microsoft",
    "B4:AE:2B": "Microsoft",
    "C8:3F:26": "Microsoft Xbox",

    # Google
    "00:1A:11": "Google",
    "3C:5A:B4": "Google",
    "54:60:09": "Google",
    "6C:AD:F8": "Google",
    "94:EB:2C": "Google",
    "A4:77:33": "Google",
    "D8:6C:63": "Google",
    "F4:F5:D8": "Google",
    "F8:8F:CA": "Google",

    # ISP Modems: Ziggo / Sagemcom / Arris / Technicolor / Compal / AVM Fritz!Box
    "00:1E:69": "Arris / Modem",
    "00:23:74": "Arris / Modem",
    "00:26:24": "Technicolor / Modem",
    "18:1E:78": "Sagemcom / Modem",
    "2C:95:69": "Sagemcom / Modem",
    "38:3B:C8": "Compal / Ziggo Modem",
    "44:AA:E8": "Sagemcom / Modem",
    "50:7E:5D": "Arcadyan / KPN Modem",
    "68:15:90": "Sagemcom / Modem",
    "70:54:25": "Arcadyan / KPN Modem",
    "90:5C:44": "Compal / Ziggo Modem",
    "A4:08:F5": "Technicolor / Modem",
    "C0:05:C2": "Arris / Modem",
    "D4:3F:CB": "Sagemcom / Modem",
    "E4:5D:51": "Sagemcom / Modem",
    "F4:F5:24": "Compal / Ziggo Modem",
    "00:04:0E": "AVM Fritz!Box",
    "00:1F:3F": "AVM Fritz!Box",
    "24:65:11": "AVM Fritz!Box",
    "34:31:C4": "AVM Fritz!Box",
    "38:10:D5": "AVM Fritz!Box",
    "44:4E:6D": "AVM Fritz!Box",
    "5C:49:79": "AVM Fritz!Box",
    "9C:C7:A6": "AVM Fritz!Box",
    "C8:0E:14": "AVM Fritz!Box",
    "E0:28:6D": "AVM Fritz!Box",

    # Netgear, TP-Link, Ubiquiti
    "00:27:19": "TP-Link",
    "14:CC:20": "TP-Link",
    "50:C7:BF": "TP-Link",
    "60:E3:27": "TP-Link",
    "84:16:F9": "TP-Link",
    "98:DA:C4": "TP-Link",
    "B0:4E:26": "TP-Link",
    "C0:25:E9": "TP-Link",
    "EC:08:6B": "TP-Link",
    "F4:F2:6D": "TP-Link",
    "00:15:6D": "Ubiquiti",
    "04:18:D6": "Ubiquiti",
    "18:E8:29": "Ubiquiti",
    "24:A4:3C": "Ubiquiti",
    "44:D9:E7": "Ubiquiti",
    "68:72:51": "Ubiquiti",
    "74:83:C2": "Ubiquiti",
    "80:2A:A8": "Ubiquiti",
    "B4:FB:E4": "Ubiquiti",
    "DC:9F:DB": "Ubiquiti",
    "F0:9F:C2": "Ubiquiti",
    "FC:EC:DA": "Ubiquiti",

    # Smart Home, TV, NAS, SBC, Virtual
    "00:17:88": "Philips Hue",
    "EC:B5:FA": "Philips Hue",
    "00:0E:58": "Sonos",
    "34:7E:5C": "Sonos",
    "48:A6:B8": "Sonos",
    "54:2A:1B": "Sonos",
    "5C:AA:FD": "Sonos",
    "78:28:CA": "Sonos",
    "94:9F:3E": "Sonos",
    "B8:E9:37": "Sonos",
    "00:1C:62": "LG Electronics",
    "00:1E:75": "LG Electronics",
    "10:68:3F": "LG Electronics",
    "34:4D:F7": "LG Electronics",
    "64:99:5D": "LG Electronics",
    "78:5D:C8": "LG Electronics",
    "A8:23:FE": "LG Electronics",
    "C4:36:6C": "LG Electronics",
    "00:11:32": "Synology",
    "90:09:D0": "Synology",
    "B8:27:EB": "Raspberry Pi",
    "DC:A6:32": "Raspberry Pi",
    "E4:5F:01": "Raspberry Pi",
    "2C:CF:67": "Raspberry Pi",
    "D8:3A:DD": "Raspberry Pi",
    "18:FE:34": "Espressif IoT",
    "24:0A:C4": "Espressif IoT",
    "30:AE:A4": "Espressif IoT",
    "5C:CF:7F": "Espressif IoT",
    "84:CC:A8": "Espressif IoT",
    "A4:CF:12": "Espressif IoT",
    "DC:4F:22": "Espressif IoT",
    "EC:FA:BC": "Espressif IoT",
    "02:42:AC": "Docker",
    "00:0C:29": "VMware",
    "00:50:56": "VMware",
    "52:54:00": "QEMU / KVM",
    "BC:24:11": "Proxmox",
}


def normalize_mac(mac: str | None) -> str:
    """Normaliseer een MAC-adres naar hoofdletters met dubbele punten."""
    if not mac:
        return ""
    cleaned = mac.strip().upper().replace("-", ":").replace(".", ":")
    hex_only = cleaned.replace(":", "")
    if len(hex_only) == 12:
        return ":".join(hex_only[i : i + 2] for i in range(0, 12, 2))
    return cleaned


def lookup_vendor(mac: str | None) -> str:
    """Zoek fabrikantnaam op basis van MAC OUI-prefix."""
    norm = normalize_mac(mac)
    if len(norm) < 8:
        return ""
    prefix = norm[:8]
    if prefix in OUI_VENDORS:
        return OUI_VENDORS[prefix]
    # Check lokaal geadministreerd (gerandomiseerd MAC-adres op iOS/Android)
    try:
        first_octet = int(norm[:2], 16)
        if first_octet & 0x02:
            return "Privé-MAC (Mobiel)"
    except ValueError:
        pass
    return ""


def infer_device_type(
    hostname: str = "",
    vendor: str = "",
    subnet_zone: str = "",
    ip: str = "",
    inner_gateway: str = "",
    outer_gateway: str = "",
) -> str:
    """Schat het apparaattype op basis van subnet, hostnaam en fabrikant."""
    if subnet_zone == "docker":
        return "docker"
    if outer_gateway and ip == outer_gateway:
        return "modem"
    if inner_gateway and ip == inner_gateway:
        return "router"

    h = (hostname or "").lower()
    v = (vendor or "").lower()

    if any(k in h for k in ("gt-ax", "rt-ax", "router", "fritz.box", "unifi", "gateway")):
        return "router"
    if any(k in h or k in v for k in ("modem", "sagemcom", "compal", "arris", "technicolor", "ziggo", "arcadyan")):
        return "modem"
    if any(k in h for k in ("playstation", "ps5", "ps4", "xbox", "nintendo", "switch")) or any(
        k in v for k in ("playstation", "nintendo", "xbox")
    ):
        return "console"
    if any(k in h for k in ("tv", "bravia", "chromecast", "appletv", "shield", "tizen", "webos")) or "lg electronics" in v:
        return "tv"
    if any(k in h for k in ("iphone", "ipad", "galaxy", "pixel", "oneplus", "xiaomi", "huawei", "phone")) or "privé-mac" in v:
        return "phone"
    if any(k in h for k in ("hue", "sonos", "esp", "shelly", "tuya", "nest", "echo", "homepod", "ring")) or any(
        k in v for k in ("hue", "sonos", "espressif")
    ):
        return "iot"
    if any(k in h for k in ("server", "nas", "synology", "proxmox", "pterodactyl", "wings", "ubuntu", "debian")) or any(
        k in v for k in ("synology", "raspberry", "proxmox", "qemu")
    ):
        return "server"
    if any(k in h for k in ("desktop", "laptop", "macbook", "imac", "pc", "workstation", "win-")):
        return "desktop"
    if "apple" in v or "samsung" in v:
        return "phone"
    if "asus" in v or "intel" in v or "realtek" in v:
        return "desktop"
    return "unknown"
