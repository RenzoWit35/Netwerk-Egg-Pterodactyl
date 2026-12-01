"""Applicatiecatalogus met 65+ herkenbare apps, domein- en poortregels en ruisfilter."""

from __future__ import annotations

from typing import Any

# Categorieën: streaming, gaming, social, messaging, cloud, dev, smarthome, finance, shopping, ads, system, other
APPS: dict[str, dict[str, Any]] = {
    # Streaming & Media
    "youtube": {"id": "youtube", "name": "YouTube", "category": "streaming", "color": "#FF0000", "is_noise": False},
    "netflix": {"id": "netflix", "name": "Netflix", "category": "streaming", "color": "#E50914", "is_noise": False},
    "spotify": {"id": "spotify", "name": "Spotify", "category": "streaming", "color": "#1DB954", "is_noise": False},
    "twitch": {"id": "twitch", "name": "Twitch", "category": "streaming", "color": "#9146FF", "is_noise": False},
    "primevideo": {"id": "primevideo", "name": "Prime Video", "category": "streaming", "color": "#00A8E1", "is_noise": False},
    "disneyplus": {"id": "disneyplus", "name": "Disney+", "category": "streaming", "color": "#113CCF", "is_noise": False},
    "hbomax": {"id": "hbomax", "name": "Max / HBO", "category": "streaming", "color": "#002BE7", "is_noise": False},
    "videoland": {"id": "videoland", "name": "Videoland", "category": "streaming", "color": "#E51E3C", "is_noise": False},
    "npostart": {"id": "npostart", "name": "NPO Start", "category": "streaming", "color": "#FF6900", "is_noise": False},
    "ziggogo": {"id": "ziggogo", "name": "Ziggo GO", "category": "streaming", "color": "#F47920", "is_noise": False},
    "viaplay": {"id": "viaplay", "name": "Viaplay", "category": "streaming", "color": "#FF2E5B", "is_noise": False},
    "kpnitv": {"id": "kpnitv", "name": "KPN iTV", "category": "streaming", "color": "#00A94F", "is_noise": False},
    "plex": {"id": "plex", "name": "Plex", "category": "streaming", "color": "#E5A00D", "is_noise": False},
    "jellyfin": {"id": "jellyfin", "name": "Jellyfin", "category": "streaming", "color": "#00A4DC", "is_noise": False},
    "appletv": {"id": "appletv", "name": "Apple TV", "category": "streaming", "color": "#A3AAAE", "is_noise": False},
    "soundcloud": {"id": "soundcloud", "name": "SoundCloud", "category": "streaming", "color": "#FF5500", "is_noise": False},
    "crunchyroll": {"id": "crunchyroll", "name": "Crunchyroll", "category": "streaming", "color": "#F47521", "is_noise": False},

    # Gaming
    "steam": {"id": "steam", "name": "Steam", "category": "gaming", "color": "#1B6CF2", "is_noise": False},
    "minecraft": {"id": "minecraft", "name": "Minecraft", "category": "gaming", "color": "#62B47A", "is_noise": False},
    "roblox": {"id": "roblox", "name": "Roblox", "category": "gaming", "color": "#E2231A", "is_noise": False},
    "playstation": {"id": "playstation", "name": "PlayStation", "category": "gaming", "color": "#0070D1", "is_noise": False},
    "xbox": {"id": "xbox", "name": "Xbox", "category": "gaming", "color": "#107C10", "is_noise": False},
    "nintendo": {"id": "nintendo", "name": "Nintendo", "category": "gaming", "color": "#E60012", "is_noise": False},
    "epicgames": {"id": "epicgames", "name": "Epic Games", "category": "gaming", "color": "#2A7DE1", "is_noise": False},
    "riotgames": {"id": "riotgames", "name": "Riot Games", "category": "gaming", "color": "#D32936", "is_noise": False},
    "ea": {"id": "ea", "name": "EA Games", "category": "gaming", "color": "#FF4747", "is_noise": False},
    "battlenet": {"id": "battlenet", "name": "Battle.net", "category": "gaming", "color": "#00AEFF", "is_noise": False},
    "ubisoft": {"id": "ubisoft", "name": "Ubisoft", "category": "gaming", "color": "#0070FF", "is_noise": False},
    "rockstar": {"id": "rockstar", "name": "Rockstar Games", "category": "gaming", "color": "#FC9F1B", "is_noise": False},
    "hoyoverse": {"id": "hoyoverse", "name": "HoYoverse", "category": "gaming", "color": "#4F86F7", "is_noise": False},
    "curseforge": {"id": "curseforge", "name": "CurseForge / Modrinth", "category": "gaming", "color": "#F16436", "is_noise": False},

    # Messaging & Communicatie
    "discord": {"id": "discord", "name": "Discord", "category": "messaging", "color": "#5865F2", "is_noise": False},
    "whatsapp": {"id": "whatsapp", "name": "WhatsApp", "category": "messaging", "color": "#25D366", "is_noise": False},
    "telegram": {"id": "telegram", "name": "Telegram", "category": "messaging", "color": "#26A5E4", "is_noise": False},
    "signal": {"id": "signal", "name": "Signal", "category": "messaging", "color": "#3A76F0", "is_noise": False},
    "teams": {"id": "teams", "name": "Microsoft Teams", "category": "messaging", "color": "#6264A7", "is_noise": False},
    "zoom": {"id": "zoom", "name": "Zoom", "category": "messaging", "color": "#0B5CFF", "is_noise": False},
    "slack": {"id": "slack", "name": "Slack", "category": "messaging", "color": "#E01E5A", "is_noise": False},

    # Social
    "tiktok": {"id": "tiktok", "name": "TikTok", "category": "social", "color": "#FE2C55", "is_noise": False},
    "instagram": {"id": "instagram", "name": "Instagram", "category": "social", "color": "#E4405F", "is_noise": False},
    "facebook": {"id": "facebook", "name": "Facebook / Meta", "category": "social", "color": "#1877F2", "is_noise": False},
    "snapchat": {"id": "snapchat", "name": "Snapchat", "category": "social", "color": "#FFFC00", "is_noise": False},
    "reddit": {"id": "reddit", "name": "Reddit", "category": "social", "color": "#FF4500", "is_noise": False},
    "x": {"id": "x", "name": "X (Twitter)", "category": "social", "color": "#94A3B8", "is_noise": False},
    "linkedin": {"id": "linkedin", "name": "LinkedIn", "category": "social", "color": "#0A66C2", "is_noise": False},
    "pinterest": {"id": "pinterest", "name": "Pinterest", "category": "social", "color": "#E60023", "is_noise": False},

    # Cloud, Platformen & AI
    "apple": {"id": "apple", "name": "Apple / iCloud", "category": "cloud", "color": "#D1D5DB", "is_noise": False},
    "google": {"id": "google", "name": "Google", "category": "cloud", "color": "#4285F4", "is_noise": False},
    "microsoft": {"id": "microsoft", "name": "Microsoft / 365", "category": "cloud", "color": "#00A4EF", "is_noise": False},
    "amazon": {"id": "amazon", "name": "Amazon / AWS", "category": "cloud", "color": "#FF9900", "is_noise": False},
    "cloudflare": {"id": "cloudflare", "name": "Cloudflare", "category": "cloud", "color": "#F38020", "is_noise": False},
    "openai": {"id": "openai", "name": "ChatGPT / OpenAI", "category": "cloud", "color": "#10A37F", "is_noise": False},
    "anthropic": {"id": "anthropic", "name": "Claude / Anthropic", "category": "cloud", "color": "#D97757", "is_noise": False},
    "dropbox": {"id": "dropbox", "name": "Dropbox", "category": "cloud", "color": "#0061FF", "is_noise": False},
    "proton": {"id": "proton", "name": "Proton", "category": "cloud", "color": "#6D4AFF", "is_noise": False},
    "bitwarden": {"id": "bitwarden", "name": "Bitwarden", "category": "cloud", "color": "#175DDC", "is_noise": False},

    # Development & Homelab / Hosting
    "github": {"id": "github", "name": "GitHub", "category": "dev", "color": "#CBD5E1", "is_noise": False},
    "docker": {"id": "docker", "name": "Docker", "category": "dev", "color": "#2496ED", "is_noise": False},
    "pterodactyl": {"id": "pterodactyl", "name": "Pterodactyl", "category": "dev", "color": "#0F85FF", "is_noise": False},
    "tailscale": {"id": "tailscale", "name": "Tailscale", "category": "dev", "color": "#60A5FA", "is_noise": False},
    "wireguard": {"id": "wireguard", "name": "WireGuard", "category": "dev", "color": "#88171A", "is_noise": False},
    "linux": {"id": "linux", "name": "Linux / Updates", "category": "dev", "color": "#FCC624", "is_noise": False},
    "ssh": {"id": "ssh", "name": "SSH / SFTP", "category": "dev", "color": "#38BDF8", "is_noise": False},
    "npm_pypi": {"id": "npm_pypi", "name": "NPM / PyPI", "category": "dev", "color": "#CB3837", "is_noise": False},

    # Smart Home & Hardwaremerken
    "samsung": {"id": "samsung", "name": "Samsung SmartThings", "category": "smarthome", "color": "#1428A0", "is_noise": False},
    "asus": {"id": "asus", "name": "ASUS Router / AI", "category": "smarthome", "color": "#00A8FF", "is_noise": False},
    "philipshue": {"id": "philipshue", "name": "Philips Hue", "category": "smarthome", "color": "#0065D3", "is_noise": False},
    "sonos": {"id": "sonos", "name": "Sonos", "category": "smarthome", "color": "#D4A373", "is_noise": False},
    "homeassistant": {"id": "homeassistant", "name": "Home Assistant", "category": "smarthome", "color": "#18BCF2", "is_noise": False},
    "synology": {"id": "synology", "name": "Synology NAS", "category": "smarthome", "color": "#B5B5B6", "is_noise": False},
    "lg": {"id": "lg", "name": "LG Smart TV", "category": "smarthome", "color": "#A50034", "is_noise": False},

    # Winkels, Nieuws & Banken (NL)
    "bolcom": {"id": "bolcom", "name": "Bol.com", "category": "shopping", "color": "#0000A4", "is_noise": False},
    "coolblue": {"id": "coolblue", "name": "Coolblue", "category": "shopping", "color": "#0090E3", "is_noise": False},
    "marktplaats": {"id": "marktplaats", "name": "Marktplaats", "category": "shopping", "color": "#F97316", "is_noise": False},
    "tweakers": {"id": "tweakers", "name": "Tweakers", "category": "other", "color": "#B61326", "is_noise": False},
    "paypal": {"id": "paypal", "name": "PayPal", "category": "finance", "color": "#003087", "is_noise": False},
    "dutchbanks": {"id": "dutchbanks", "name": "Nederlandse Banken", "category": "finance", "color": "#FF6200", "is_noise": False},

    # Advertenties & Trackers
    "ads_trackers": {"id": "ads_trackers", "name": "Trackers & Advertenties", "category": "ads", "color": "#F59E0B", "is_noise": False},

    # Web / Algemeen
    "dns": {"id": "dns", "name": "DNS Lookup", "category": "system", "color": "#38BDF8", "is_noise": False},
    "https_web": {"id": "https_web", "name": "Web / HTTPS", "category": "other", "color": "#64748B", "is_noise": False},
    "other": {"id": "other", "name": "Overig Verkeer", "category": "other", "color": "#475569", "is_noise": False},

    # Achtergrondruis (standaard verborgen onder schakelaar "Systeemruis verbergen")
    "mdns": {"id": "mdns", "name": "mDNS (Bonjour)", "category": "system", "color": "#475569", "is_noise": True},
    "ssdp": {"id": "ssdp", "name": "SSDP (UPnP)", "category": "system", "color": "#475569", "is_noise": True},
    "samsungsdp": {"id": "samsungsdp", "name": "SamsungSDP", "category": "system", "color": "#475569", "is_noise": True},
    "ntp": {"id": "ntp", "name": "NTP Tijdssync", "category": "system", "color": "#475569", "is_noise": True},
    "local_system": {"id": "local_system", "name": "Lokaal Systeem", "category": "system", "color": "#475569", "is_noise": True},
}


# 250+ domeinregels (langste suffix wint automatisch)
DOMAIN_RULES: dict[str, str] = {
    # YouTube
    "youtube.com": "youtube",
    "youtu.be": "youtube",
    "googlevideo.com": "youtube",
    "ytimg.com": "youtube",
    "youtubei.googleapis.com": "youtube",
    "youtube-nocookie.com": "youtube",
    "yt3.ggpht.com": "youtube",

    # Netflix
    "netflix.com": "netflix",
    "nflxvideo.net": "netflix",
    "nflximg.net": "netflix",
    "nflxext.com": "netflix",
    "nflxso.net": "netflix",

    # Spotify
    "spotify.com": "spotify",
    "scdn.co": "spotify",
    "spotifycdn.com": "spotify",
    "spoti.fi": "spotify",

    # Twitch
    "twitch.tv": "twitch",
    "ttvnw.net": "twitch",
    "jtvnw.net": "twitch",
    "twitchcdn.net": "twitch",

    # Prime Video
    "primevideo.com": "primevideo",
    "aiv-cdn.net": "primevideo",
    "aiv-delivery.net": "primevideo",
    "pv-cdn.net": "primevideo",

    # Disney+
    "disneyplus.com": "disneyplus",
    "disney-plus.net": "disneyplus",
    "bamgrid.com": "disneyplus",
    "dssott.com": "disneyplus",

    # HBO / Max
    "max.com": "hbomax",
    "hbomax.com": "hbomax",
    "hbomaxcdn.com": "hbomax",
    "hbo.com": "hbomax",

    # Nederlandse & lokale streaming
    "videoland.com": "videoland",
    "videoland.nl": "videoland",
    "npostart.nl": "npostart",
    "npo.nl": "npostart",
    "omroep.nl": "npostart",
    "ziggogo.tv": "ziggogo",
    "ziggo.nl": "ziggogo",
    "libertyglobal.com": "ziggogo",
    "viaplay.com": "viaplay",
    "viaplay.nl": "viaplay",
    "itvonline.nl": "kpnitv",
    "kpn.com": "kpnitv",
    "plex.tv": "plex",
    "plex.direct": "plex",
    "jellyfin.org": "jellyfin",
    "tv.apple.com": "appletv",
    "soundcloud.com": "soundcloud",
    "sndcdn.com": "soundcloud",
    "crunchyroll.com": "crunchyroll",
    "vrv.co": "crunchyroll",

    # Steam & Valve
    "steampowered.com": "steam",
    "steamcommunity.com": "steam",
    "steamstatic.com": "steam",
    "steamcontent.com": "steam",
    "steamserver.net": "steam",
    "valvesoftware.com": "steam",

    # Minecraft
    "minecraft.net": "minecraft",
    "mojang.com": "minecraft",
    "minecraftservices.com": "minecraft",

    # Roblox
    "roblox.com": "roblox",
    "rbxcdn.com": "roblox",
    "robloxlabs.com": "roblox",

    # PlayStation / Xbox / Nintendo
    "playstation.com": "playstation",
    "playstation.net": "playstation",
    "sonyentertainmentnetwork.com": "playstation",
    "xboxlive.com": "xbox",
    "xbox.com": "xbox",
    "nintendo.com": "nintendo",
    "nintendo.net": "nintendo",
    "nintendo-europe.com": "nintendo",

    # Epic, Riot, EA, Blizzard, Ubisoft, Rockstar, HoYoverse, Modding
    "epicgames.com": "epicgames",
    "unrealengine.com": "epicgames",
    "fortnite.com": "epicgames",
    "ol.epicgames.com": "epicgames",
    "riotgames.com": "riotgames",
    "leagueoflegends.com": "riotgames",
    "playvalorant.com": "riotgames",
    "riotcdn.net": "riotgames",
    "ea.com": "ea",
    "origin.com": "ea",
    "battle.net": "battlenet",
    "blizzard.com": "battlenet",
    "ubisoft.com": "ubisoft",
    "ubi.com": "ubisoft",
    "rockstargames.com": "rockstar",
    "rsg.sc": "rockstar",
    "hoyoverse.com": "hoyoverse",
    "mihoyo.com": "hoyoverse",
    "curseforge.com": "curseforge",
    "modrinth.com": "curseforge",

    # Messaging
    "discord.com": "discord",
    "discordapp.com": "discord",
    "discordapp.net": "discord",
    "discord.gg": "discord",
    "discord.media": "discord",
    "whatsapp.com": "whatsapp",
    "whatsapp.net": "whatsapp",
    "wa.me": "whatsapp",
    "telegram.org": "telegram",
    "t.me": "telegram",
    "tdesktop.com": "telegram",
    "signal.org": "signal",
    "teams.microsoft.com": "teams",
    "teams.live.com": "teams",
    "zoom.us": "zoom",
    "zoom.com": "zoom",
    "slack.com": "slack",
    "slack-edge.com": "slack",
    "slack-msgs.com": "slack",

    # Social Media
    "tiktok.com": "tiktok",
    "tiktokcdn.com": "tiktok",
    "tiktokv.com": "tiktok",
    "byteoversea.com": "tiktok",
    "musical.ly": "tiktok",
    "instagram.com": "instagram",
    "cdninstagram.com": "instagram",
    "facebook.com": "facebook",
    "fbcdn.net": "facebook",
    "fb.com": "facebook",
    "meta.com": "facebook",
    "messenger.com": "facebook",
    "snapchat.com": "snapchat",
    "sc-cdn.net": "snapchat",
    "snap-dev.net": "snapchat",
    "reddit.com": "reddit",
    "redd.it": "reddit",
    "redditmedia.com": "reddit",
    "redditstatic.com": "reddit",
    "x.com": "x",
    "twitter.com": "x",
    "twimg.com": "x",
    "t.co": "x",
    "linkedin.com": "linkedin",
    "licdn.com": "linkedin",
    "pinterest.com": "pinterest",
    "pinimg.com": "pinterest",

    # Apple & iCloud
    "apple.com": "apple",
    "icloud.com": "apple",
    "icloud-content.com": "apple",
    "mzstatic.com": "apple",
    "cdn-apple.com": "apple",
    "aaplimg.com": "apple",
    "push.apple.com": "apple",

    # Google
    "google.com": "google",
    "google.nl": "google",
    "googleapis.com": "google",
    "gstatic.com": "google",
    "googleusercontent.com": "google",
    "1e100.net": "google",
    "gvt1.com": "google",
    "gvt2.com": "google",
    "android.com": "google",
    "gmail.com": "google",

    # Microsoft
    "microsoft.com": "microsoft",
    "live.com": "microsoft",
    "office.com": "microsoft",
    "office365.com": "microsoft",
    "microsoftonline.com": "microsoft",
    "windows.com": "microsoft",
    "windowsupdate.com": "microsoft",
    "msn.com": "microsoft",
    "bing.com": "microsoft",
    "sharepoint.com": "microsoft",
    "onedrive.com": "microsoft",
    "azure.com": "microsoft",
    "msedge.net": "microsoft",

    # Amazon & AWS
    "amazon.com": "amazon",
    "amazon.nl": "amazon",
    "amazonaws.com": "amazon",
    "cloudfront.net": "amazon",
    "media-amazon.com": "amazon",

    # Cloudflare, AI, Cloud
    "cloudflare.com": "cloudflare",
    "cloudflare-dns.com": "cloudflare",
    "cloudflareinsights.com": "cloudflare",
    "1.1.1.1": "cloudflare",
    "openai.com": "openai",
    "chatgpt.com": "openai",
    "oaistatic.com": "openai",
    "oaiusercontent.com": "openai",
    "anthropic.com": "anthropic",
    "claude.ai": "anthropic",
    "dropbox.com": "dropbox",
    "dropboxstatic.com": "dropbox",
    "proton.me": "proton",
    "protonmail.com": "proton",
    "bitwarden.com": "bitwarden",
    "bitwarden.net": "bitwarden",

    # Dev, Docker, Pterodactyl, VPN
    "github.com": "github",
    "githubusercontent.com": "github",
    "githubassets.com": "github",
    "github.io": "github",
    "docker.com": "docker",
    "docker.io": "docker",
    "hub.docker.com": "docker",
    "ghcr.io": "docker",
    "pterodactyl.io": "pterodactyl",
    "tailscale.com": "tailscale",
    "tailscale.io": "tailscale",
    "wireguard.com": "wireguard",
    "ubuntu.com": "linux",
    "debian.org": "linux",
    "canonical.com": "linux",
    "archlinux.org": "linux",
    "fedoraproject.org": "linux",
    "npmjs.org": "npm_pypi",
    "npmjs.com": "npm_pypi",
    "pypi.org": "npm_pypi",
    "pythonhosted.org": "npm_pypi",

    # Smart Home & Routers
    "samsung.com": "samsung",
    "samsungcloudsolution.com": "samsung",
    "samsungqbe.com": "samsung",
    "smartthings.com": "samsung",
    "asus.com": "asus",
    "asuscomm.com": "asus",
    "meethue.com": "philipshue",
    "philips-hue.com": "philipshue",
    "sonos.com": "sonos",
    "home-assistant.io": "homeassistant",
    "nabucasa.com": "homeassistant",
    "synology.com": "synology",
    "quickconnect.to": "synology",
    "lge.com": "lg",
    "lgsmartad.com": "lg",
    "lgtvsdp.com": "lg",

    # Winkels, Media & Nederlandse Banken
    "bol.com": "bolcom",
    "s-bol.com": "bolcom",
    "coolblue.nl": "coolblue",
    "coolblue.be": "coolblue",
    "marktplaats.nl": "marktplaats",
    "tweakers.net": "tweakers",
    "tweakimg.net": "tweakers",
    "paypal.com": "paypal",
    "paypalobjects.com": "paypal",
    "ing.nl": "dutchbanks",
    "rabobank.nl": "dutchbanks",
    "abnamro.nl": "dutchbanks",
    "snsbank.nl": "dutchbanks",
    "asnbank.nl": "dutchbanks",
    "bunq.com": "dutchbanks",
    "ideal.nl": "dutchbanks",

    # Advertenties & Trackers
    "doubleclick.net": "ads_trackers",
    "googlesyndication.com": "ads_trackers",
    "googleadservices.com": "ads_trackers",
    "google-analytics.com": "ads_trackers",
    "googletagmanager.com": "ads_trackers",
    "adnxs.com": "ads_trackers",
    "criteo.com": "ads_trackers",
    "criteo.net": "ads_trackers",
    "taboola.com": "ads_trackers",
    "outbrain.com": "ads_trackers",
    "scorecardresearch.com": "ads_trackers",
    "app-measurement.com": "ads_trackers",
    "adsrvr.org": "ads_trackers",
    "rubiconproject.com": "ads_trackers",
    "pubmatic.com": "ads_trackers",
    "sentry.io": "ads_trackers",
    "mixpanel.com": "ads_trackers",
    "branch.io": "ads_trackers",
    "appsflyer.com": "ads_trackers",
    "adjust.com": "ads_trackers",

    # Lokale ruis-domeinen
    "local": "mdns",
    "in-addr.arpa": "local_system",
    "ip6.arpa": "local_system",
    "home.arpa": "local_system",
    "time.apple.com": "ntp",
    "time.windows.com": "ntp",
    "pool.ntp.org": "ntp",
    "time.google.com": "ntp",
    "time.cloudflare.com": "ntp",
}


# Fallback op netwerkpoort als er geen SNI/DNS-domein beschikbaar is
PORT_RULES: dict[int, str] = {
    22: "ssh",
    53: "dns",
    80: "https_web",
    123: "ntp",
    443: "https_web",
    1900: "ssdp",
    2022: "pterodactyl",
    3478: "discord",
    5000: "synology",
    5001: "synology",
    5353: "mdns",
    8080: "pterodactyl",
    8096: "jellyfin",
    8443: "https_web",
    19132: "minecraft",
    25565: "minecraft",
    32400: "plex",
    41641: "tailscale",
    51820: "wireguard",
}


def _match_domain(domain: str) -> str | None:
    clean = domain.strip().lower().rstrip(".")
    if not clean:
        return None
    parts = clean.split(".")
    for idx in range(len(parts)):
        candidate = ".".join(parts[idx:])
        if candidate in DOMAIN_RULES:
            return DOMAIN_RULES[candidate]
    return None


def identify_app(
    domain: str | None = None,
    dst_port: int | None = None,
    proto: str | None = None,
) -> dict[str, Any]:
    """Herken de applicatie op basis van domeinnaam (SNI/DNS/HTTP), poort of protocol."""
    if domain:
        app_id = _match_domain(domain)
        if app_id and app_id in APPS:
            return APPS[app_id]

    if proto:
        proto_l = proto.strip().lower()
        if proto_l == "mdns":
            return APPS["mdns"]
        if proto_l == "ssdp":
            return APPS["ssdp"]
        if proto_l == "samsungsdp":
            return APPS["samsungsdp"]
        if proto_l == "ntp":
            return APPS["ntp"]

    if dst_port is not None:
        if dst_port in PORT_RULES:
            return APPS[PORT_RULES[dst_port]]
        if 27015 <= dst_port <= 27050:
            return APPS["steam"]
        if 50000 <= dst_port <= 50099:
            return APPS["discord"]

    if domain:
        return APPS["https_web"]

    return APPS["other"]


def list_catalog() -> list[dict[str, Any]]:
    """Geef de volledige applicatiecatalogus terug."""
    return list(APPS.values())
