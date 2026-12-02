/* NetScope — Offline SVG-iconenbibliotheek (65+ applicaties + apparaattypes) */
(function (global) {
  "use strict";

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function badge(bg, inner, fg) {
    var textCol = fg || "#FFFFFF";
    return (
      '<svg viewBox="0 0 36 36" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<rect x="1" y="1" width="34" height="34" rx="9" fill="' + bg + '"/>' +
      '<g fill="' + textCol + '" stroke="' + textCol + '">' + inner + "</g>" +
      "</svg>"
    );
  }

  function txtMark(bg, text, fg, fontSize) {
    var sz = fontSize || (text.length >= 3 ? "11" : text.length === 2 ? "14" : "17");
    return badge(
      bg,
      '<text x="18" y="22.5" text-anchor="middle" stroke="none" font-family="system-ui,-apple-system,sans-serif" font-weight="800" font-size="' +
        sz +
        '">' +
        escapeHtml(text) +
        "</text>",
      fg || "#FFFFFF"
    );
  }

  var APP_SVGS = {
    // Streaming & Media
    youtube: badge(
      "#FF0000",
      '<rect x="7" y="10.5" width="22" height="15" rx="4" fill="#FFFFFF" stroke="none"/>' +
        '<polygon points="15.5,14 15.5,22 22.5,18" fill="#FF0000" stroke="none"/>'
    ),
    netflix: badge(
      "#141414",
      '<path d="M12 27V9h3.5l5 11.5V9H24v18h-3.4l-5.1-11.8V27H12z" fill="#E50914" stroke="none"/>'
    ),
    spotify: badge(
      "#1DB954",
      '<path d="M10 14.5c5.2-1.5 11.4-1.2 16 1.2" fill="none" stroke="#111" stroke-width="2.6" stroke-linecap="round"/>' +
        '<path d="M11.5 19c4.2-1.1 9.2-.9 13 1" fill="none" stroke="#111" stroke-width="2.3" stroke-linecap="round"/>' +
        '<path d="M13 23.2c3.2-.8 6.8-.6 9.8.8" fill="none" stroke="#111" stroke-width="2" stroke-linecap="round"/>'
    ),
    twitch: badge(
      "#9146FF",
      '<polygon points="10,9 26,9 26,21 21,25 17,25 14,28 14,25 10,25" fill="#FFFFFF" stroke="none"/>' +
        '<rect x="16" y="13.5" width="2" height="5.5" fill="#9146FF" stroke="none"/>' +
        '<rect x="21" y="13.5" width="2" height="5.5" fill="#9146FF" stroke="none"/>'
    ),
    primevideo: txtMark("#00A8E1", "PV", "#FFFFFF", "13"),
    disneyplus: txtMark("#113CCF", "D+", "#FFFFFF", "14"),
    hbomax: txtMark("#002BE7", "MAX", "#FFFFFF", "10"),
    videoland: badge(
      "#E51E3C",
      '<polygon points="11,11 15.5,11 18,21 20.5,11 25,11 19.8,26 16.2,26" fill="#FFFFFF" stroke="none"/>'
    ),
    npostart: txtMark("#FF6900", "NPO", "#FFFFFF", "10.5"),
    ziggogo: txtMark("#F47920", "ZIG", "#FFFFFF", "10.5"),
    viaplay: badge(
      "#FF2E5B",
      '<circle cx="18" cy="18" r="9.5" fill="none" stroke="#FFFFFF" stroke-width="2.4"/>' +
        '<polygon points="15.5,13.5 15.5,22.5 23,18" fill="#FFFFFF" stroke="none"/>'
    ),
    kpnitv: txtMark("#00A94F", "KPN", "#FFFFFF", "10.5"),
    plex: badge(
      "#1F242B",
      '<polygon points="13,10 19,10 25,18 19,26 13,26 19,18" fill="#E5A00D" stroke="none"/>'
    ),
    jellyfin: badge(
      "#00A4DC",
      '<path d="M18 8c-4.5 0-9.5 11.5-8 15s5 4.5 8 4.5 6.5-1 8-4.5S22.5 8 18 8zm0 7.5c1.8 0 3.4 4.2 2.8 5.6-.5 1.1-1.7 1.4-2.8 1.4s-2.3-.3-2.8-1.4c-.6-1.4 1-5.6 2.8-5.6z" fill="#FFFFFF" stroke="none"/>'
    ),
    appletv: txtMark("#1E293B", "TV+", "#F8FAFC", "11"),
    soundcloud: badge(
      "#FF5500",
      '<path d="M10 23h13.5a3.5 3.5 0 0 0 .5-6.9 5.2 5.2 0 0 0-9.8-1.5A3.2 3.2 0 0 0 10 23z" fill="#FFFFFF" stroke="none"/>'
    ),
    crunchyroll: badge(
      "#F47521",
      '<circle cx="18" cy="18" r="8.5" fill="#FFFFFF" stroke="none"/>' +
        '<circle cx="20" cy="16.5" r="4" fill="#F47521" stroke="none"/>'
    ),

    // Gaming
    steam: badge(
      "#171A21",
      '<circle cx="21" cy="14" r="4.5" fill="none" stroke="#66C0F4" stroke-width="2.4"/>' +
        '<circle cx="13.5" cy="22.5" r="3.5" fill="none" stroke="#66C0F4" stroke-width="2.4"/>' +
        '<line x1="15.8" y1="20.2" x2="18.8" y2="16.6" stroke="#66C0F4" stroke-width="2.6" stroke-linecap="round"/>'
    ),
    minecraft: badge(
      "#4E8C45",
      '<rect x="9" y="9" width="18" height="18" rx="2" fill="#62B47A" stroke="none"/>' +
        '<rect x="12" y="13" width="4" height="4" fill="#1B2A19" stroke="none"/>' +
        '<rect x="20" y="13" width="4" height="4" fill="#1B2A19" stroke="none"/>' +
        '<rect x="15" y="17" width="6" height="6" fill="#1B2A19" stroke="none"/>' +
        '<rect x="13" y="19" width="2" height="5" fill="#1B2A19" stroke="none"/>' +
        '<rect x="21" y="19" width="2" height="5" fill="#1B2A19" stroke="none"/>'
    ),
    roblox: badge(
      "#1E293B",
      '<g transform="rotate(14 18 18)">' +
        '<rect x="9.5" y="9.5" width="17" height="17" rx="2" fill="#E2231A" stroke="none"/>' +
        '<rect x="15.5" y="15.5" width="5" height="5" fill="#1E293B" stroke="none"/>' +
        "</g>"
    ),
    playstation: txtMark("#0070D1", "PS", "#FFFFFF", "13.5"),
    xbox: badge(
      "#107C10",
      '<circle cx="18" cy="18" r="9.5" fill="none" stroke="#FFFFFF" stroke-width="2"/>' +
        '<path d="M12.5 12.5L23.5 23.5M23.5 12.5L12.5 23.5" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round"/>'
    ),
    nintendo: txtMark("#E60012", "NIN", "#FFFFFF", "10.5"),
    epicgames: txtMark("#1F2937", "EPIC", "#FFFFFF", "9.5"),
    riotgames: txtMark("#D32936", "RIOT", "#FFFFFF", "9.5"),
    ea: txtMark("#FF4747", "EA", "#FFFFFF", "14"),
    battlenet: txtMark("#00AEFF", "BNET", "#0F172A", "9"),
    ubisoft: txtMark("#0070FF", "UBI", "#FFFFFF", "11"),
    rockstar: txtMark("#FC9F1B", "R*", "#111827", "15"),
    hoyoverse: txtMark("#4F86F7", "HYV", "#FFFFFF", "10.5"),
    curseforge: txtMark("#F16436", "CF", "#FFFFFF", "13.5"),

    // Messaging & Communicatie
    discord: badge(
      "#5865F2",
      '<path d="M12 13.5c2-1 4-1.3 6-1.3s4 .3 6 1.3c1.2 2.2 1.8 4.8 1.5 8-1.6 1.2-3.2 1.9-4.7 2.3l-.9-1.6c-.6.2-1.2.3-1.9.3s-1.3-.1-1.9-.3l-.9 1.6c-1.5-.4-3.1-1.1-4.7-2.3-.3-3.2.3-5.8 1.5-8z" fill="#FFFFFF" stroke="none"/>' +
        '<circle cx="15" cy="18" r="1.4" fill="#5865F2" stroke="none"/>' +
        '<circle cx="21" cy="18" r="1.4" fill="#5865F2" stroke="none"/>'
    ),
    whatsapp: badge(
      "#25D366",
      '<path d="M18 9.5a8.5 8.5 0 0 0-7.4 12.7L9.5 26.5l4.5-1.1A8.5 8.5 0 1 0 18 9.5z" fill="none" stroke="#FFFFFF" stroke-width="2.2"/>' +
        '<path d="M15 14.5c.3 2.5 2.5 4.7 5 5l1.3-1.3c.3-.3.8-.3 1.1 0l1.1 1.1c.3.3.3.8 0 1.1-1 .9-2.4 1.1-3.8.6-2.5-.9-4.8-3.2-5.7-5.7-.5-1.4-.3-2.8.6-3.8.3-.3.8-.3 1.1 0l1.1 1.1c.3.3.3.8 0 1.1L15 14.5z" fill="#FFFFFF" stroke="none" transform="scale(0.82) translate(3.5 3.5)"/>'
    ),
    telegram: badge(
      "#26A5E4",
      '<polygon points="9,18 26,11 22.5,26 17.5,21.5 14.5,24 14.5,19.8" fill="#FFFFFF" stroke="none"/>'
    ),
    signal: badge(
      "#3A76F0",
      '<path d="M18 10a8 8 0 0 0-6.8 12.2L10 26l3.9-1.1A8 8 0 1 0 18 10z" fill="#FFFFFF" stroke="none"/>'
    ),
    teams: txtMark("#6264A7", "TM", "#FFFFFF", "13"),
    zoom: badge(
      "#0B5CFF",
      '<rect x="9" y="13" width="12" height="10" rx="2.5" fill="#FFFFFF" stroke="none"/>' +
        '<polygon points="22,15.5 27,13 27,23 22,20.5" fill="#FFFFFF" stroke="none"/>'
    ),
    slack: badge(
      "#4A154B",
      '<rect x="11" y="15" width="5" height="2.4" rx="1.2" fill="#36C5F0" stroke="none"/>' +
        '<rect x="15" y="10" width="2.4" height="5" rx="1.2" fill="#2EB67D" stroke="none"/>' +
        '<rect x="20" y="18.6" width="5" height="2.4" rx="1.2" fill="#ECB22E" stroke="none"/>' +
        '<rect x="18.6" y="21" width="2.4" height="5" rx="1.2" fill="#E01E5A" stroke="none"/>'
    ),

    // Social
    tiktok: badge(
      "#0F172A",
      '<path d="M20.5 10v10.2a3.8 3.8 0 1 1-3.2-3.7v2.8a1.2 1.2 0 1 0 1 1.2V10h2.2c.6 2.1 2.2 3.5 4.5 3.8v2.4c-1.8-.1-3.4-.8-4.5-2" fill="#25F4EE" stroke="none"/>' +
        '<path d="M21.4 10.6v10.2a3.8 3.8 0 1 1-3.2-3.7v2.8a1.2 1.2 0 1 0 1 1.2V10.6h2.2c.6 2.1 2.2 3.5 4.5 3.8v2.4c-1.8-.1-3.4-.8-4.5-2" fill="#FE2C55" stroke="none" opacity="0.85"/>'
    ),
    instagram: badge(
      "#E4405F",
      '<rect x="10" y="10" width="16" height="16" rx="4.5" fill="none" stroke="#FFFFFF" stroke-width="2.2"/>' +
        '<circle cx="18" cy="18" r="3.6" fill="none" stroke="#FFFFFF" stroke-width="2.2"/>' +
        '<circle cx="22.8" cy="13.2" r="1.1" fill="#FFFFFF" stroke="none"/>'
    ),
    facebook: badge(
      "#1877F2",
      '<path d="M20.5 27v-8.5h2.8l.5-3.3h-3.3v-2.1c0-1 .3-1.6 1.7-1.6h1.7V8.6c-.8-.1-1.7-.2-2.6-.2-2.6 0-4.3 1.6-4.3 4.4v2.4H14v3.3h3V27h3.5z" fill="#FFFFFF" stroke="none"/>'
    ),
    snapchat: badge(
      "#FFFC00",
      '<path d="M18 10c-3.1 0-5 2.1-5 5.2v2.1c-.8.3-1.6.7-1.6 1.3 0 .6.9 1 1.7 1.2-.3 1.5-1.5 2.7-3.1 3.3 1.1.7 2.7 1 4 .9.7.8 2 1.5 4 1.5s3.3-.7 4-1.5c1.3.1 2.9-.2 4-.9-1.6-.6-2.8-1.8-3.1-3.3.8-.2 1.7-.6 1.7-1.2 0-.6-.8-1-1.6-1.3v-2.1c0-3.1-1.9-5.2-5-5.2z" fill="#FFFFFF" stroke="#111827" stroke-width="1.6"/>'
    ),
    reddit: badge(
      "#FF4500",
      '<circle cx="18" cy="19.5" r="7.5" fill="#FFFFFF" stroke="none"/>' +
        '<circle cx="15" cy="19" r="1.3" fill="#FF4500" stroke="none"/>' +
        '<circle cx="21" cy="19" r="1.3" fill="#FF4500" stroke="none"/>' +
        '<path d="M18 12l1.6-3.5 3.4.8" fill="none" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round"/>' +
        '<circle cx="23.5" cy="9.5" r="1.5" fill="#FFFFFF" stroke="none"/>'
    ),
    x: badge(
      "#111827",
      '<path d="M11 10h3.2l4.3 6 5.2-6H26l-6.4 7.3L26.5 26h-3.2l-4.7-6.5L13 26h-2.3l6.8-7.8L11 10z" fill="#F8FAFC" stroke="none"/>'
    ),
    linkedin: txtMark("#0A66C2", "in", "#FFFFFF", "16"),
    pinterest: txtMark("#E60023", "P", "#FFFFFF", "17"),

    // Cloud, AI & Security
    apple: badge(
      "#1E293B",
      '<path d="M22.2 18.7c0-2.4 2-3.6 2.1-3.7-1.1-1.7-2.9-1.9-3.5-1.9-1.5-.2-2.9.9-3.7.9-.8 0-2-.9-3.2-.9-1.6 0-3.2 1-4 2.5-1.7 3-.4 7.4 1.2 9.8.8 1.2 1.8 2.5 3.1 2.4 1.2 0 1.7-.8 3.2-.8s1.9.8 3.2.8c1.3 0 2.2-1.2 3-2.4.9-1.4 1.3-2.7 1.3-2.8-.1 0-2.7-1-2.7-3.9zM19.8 11.4c.7-.8 1.1-1.9 1-3-1 0-2.2.7-2.9 1.5-.6.7-1.1 1.8-1 2.9 1.1.1 2.2-.5 2.9-1.4z" fill="#F8FAFC" stroke="none"/>'
    ),
    google: badge(
      "#FFFFFF",
      '<path d="M26.5 18.2c0-.6-.1-1.2-.2-1.8H18v3.5h4.8c-.2 1.1-.8 2-1.8 2.6v2.2h2.9c1.7-1.6 2.6-3.9 2.6-6.5z" fill="#4285F4" stroke="none"/>' +
        '<path d="M18 27c2.4 0 4.4-.8 5.9-2.2l-2.9-2.2c-.8.5-1.8.9-3 .9-2.3 0-4.3-1.5-5-3.6h-3v2.3C11.5 25.1 14.5 27 18 27z" fill="#34A853" stroke="none"/>' +
        '<path d="M13 19.9c-.2-.6-.3-1.2-.3-1.9s.1-1.3.3-1.9v-2.3h-3a9 9 0 0 0 0 8.4l3-2.3z" fill="#FBBC05" stroke="none"/>' +
        '<path d="M18 12.5c1.3 0 2.5.5 3.4 1.3l2.5-2.5C22.4 9.8 20.4 9 18 9c-3.5 0-6.5 1.9-8 4.8l3 2.3c.7-2.1 2.7-3.6 5-3.6z" fill="#EA4335" stroke="none"/>'
    ),
    microsoft: badge(
      "#1E293B",
      '<rect x="10" y="10" width="7.2" height="7.2" fill="#F25022" stroke="none"/>' +
        '<rect x="18.8" y="10" width="7.2" height="7.2" fill="#7FBA00" stroke="none"/>' +
        '<rect x="10" y="18.8" width="7.2" height="7.2" fill="#00A4EF" stroke="none"/>' +
        '<rect x="18.8" y="18.8" width="7.2" height="7.2" fill="#FFB900" stroke="none"/>'
    ),
    amazon: badge(
      "#232F3E",
      '<text x="18" y="19" text-anchor="middle" stroke="none" fill="#FFFFFF" font-family="system-ui,sans-serif" font-weight="800" font-size="13">a</text>' +
        '<path d="M11 23.5c4.5 2.5 9.5 2.5 14 0" fill="none" stroke="#FF9900" stroke-width="2.2" stroke-linecap="round"/>'
    ),
    cloudflare: badge(
      "#F38020",
      '<path d="M10 23h15.5a3.5 3.5 0 0 0 .4-6.9 5.5 5.5 0 0 0-10.5-1.2 4 4 0 0 0-5.4 8.1z" fill="#FFFFFF" stroke="none"/>'
    ),
    openai: badge(
      "#10A37F",
      '<circle cx="18" cy="18" r="7.5" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-dasharray="6 3"/>' +
        '<circle cx="18" cy="18" r="3" fill="#FFFFFF" stroke="none"/>'
    ),
    anthropic: txtMark("#D97757", "AI", "#FFFFFF", "14"),
    dropbox: badge(
      "#0061FF",
      '<polygon points="18,10 11,14.5 18,19 25,14.5" fill="#FFFFFF" stroke="none"/>' +
        '<polygon points="18,19 11,23.5 18,27 25,23.5" fill="#FFFFFF" opacity="0.82" stroke="none"/>'
    ),
    proton: txtMark("#6D4AFF", "P", "#FFFFFF", "16"),
    bitwarden: badge(
      "#175DDC",
      '<path d="M18 9l8 3.2v6.2c0 4.6-3.4 7.7-8 9.1-4.6-1.4-8-4.5-8-9.1v-6.2L18 9z" fill="#FFFFFF" stroke="none"/>' +
        '<path d="M18 11.4v13.6c3.2-1.1 5.6-3.5 5.6-6.9v-4.7l-5.6-2z" fill="#175DDC" stroke="none"/>'
    ),

    // Dev & Homelab
    github: badge(
      "#24292E",
      '<path d="M18 9.5a8.5 8.5 0 0 0-2.7 16.6c.4.1.6-.2.6-.4v-1.5c-2.4.5-2.9-1-2.9-1-.4-1-1-1.3-1-1.3-.8-.5.1-.5.1-.5.9.1 1.3.9 1.3.9.8 1.3 2 .9 2.5.7.1-.6.3-1 .6-1.2-1.9-.2-3.9-1-3.9-4.3 0-.9.3-1.7.9-2.3-.1-.2-.4-1.1.1-2.3 0 0 .7-.2 2.4.9a8.2 8.2 0 0 1 4.4 0c1.7-1.1 2.4-.9 2.4-.9.5 1.2.2 2.1.1 2.3.6.6.9 1.4.9 2.3 0 3.3-2 4.1-3.9 4.3.3.3.6.8.6 1.6v2.4c0 .2.2.5.6.4A8.5 8.5 0 0 0 18 9.5z" fill="#FFFFFF" stroke="none"/>'
    ),
    docker: badge(
      "#2496ED",
      '<rect x="11" y="15" width="3" height="3" fill="#FFFFFF" stroke="none"/>' +
        '<rect x="15" y="15" width="3" height="3" fill="#FFFFFF" stroke="none"/>' +
        '<rect x="19" y="15" width="3" height="3" fill="#FFFFFF" stroke="none"/>' +
        '<rect x="15" y="11" width="3" height="3" fill="#FFFFFF" stroke="none"/>' +
        '<path d="M9 19.5h17.5c-.7 3.8-3.8 6-8.7 6-5.2 0-8.4-2.3-8.8-6z" fill="#FFFFFF" stroke="none"/>'
    ),
    pterodactyl: badge(
      "#0F85FF",
      '<path d="M10 21c3-7 8.5-10 15.5-9.5-2.2 2-3.2 4-3 6.2 2 .5 3.3 1.7 3.8 3.3-4-.4-7.2.4-10.2 3.2-1.8-1.4-3.8-2.4-6.1-3.2z" fill="#FFFFFF" stroke="none"/>'
    ),
    tailscale: badge(
      "#1E293B",
      '<circle cx="12" cy="13" r="1.8" fill="#64748B" stroke="none"/>' +
        '<circle cx="18" cy="13" r="1.8" fill="#F8FAFC" stroke="none"/>' +
        '<circle cx="24" cy="13" r="1.8" fill="#64748B" stroke="none"/>' +
        '<circle cx="12" cy="18.5" r="1.8" fill="#F8FAFC" stroke="none"/>' +
        '<circle cx="18" cy="18.5" r="1.8" fill="#F8FAFC" stroke="none"/>' +
        '<circle cx="24" cy="18.5" r="1.8" fill="#F8FAFC" stroke="none"/>' +
        '<circle cx="12" cy="24" r="1.8" fill="#64748B" stroke="none"/>' +
        '<circle cx="18" cy="24" r="1.8" fill="#F8FAFC" stroke="none"/>' +
        '<circle cx="24" cy="24" r="1.8" fill="#64748B" stroke="none"/>'
    ),
    wireguard: txtMark("#88171A", "WG", "#FFFFFF", "13"),
    linux: txtMark("#334155", "LNX", "#FCC624", "10.5"),
    ssh: txtMark("#0EA5E9", ">_", "#FFFFFF", "14"),
    npm_pypi: txtMark("#CB3837", "PKG", "#FFFFFF", "10.5"),

    // Smart Home & Hardware
    samsung: txtMark("#1428A0", "SAM", "#FFFFFF", "10.5"),
    asus: txtMark("#0070D1", "ASUS", "#FFFFFF", "9.5"),
    philipshue: badge(
      "#0065D3",
      '<circle cx="18" cy="15.5" r="5" fill="#FDE047" stroke="none"/>' +
        '<rect x="15" y="21.5" width="6" height="4" rx="1.2" fill="#FFFFFF" stroke="none"/>'
    ),
    sonos: txtMark("#18181B", "SON", "#D4A373", "10.5"),
    homeassistant: badge(
      "#18BCF2",
      '<polygon points="18,9.5 9.5,17 12,17 12,26 24,26 24,17 26.5,17" fill="#FFFFFF" stroke="none"/>' +
        '<circle cx="18" cy="20" r="2.2" fill="#18BCF2" stroke="none"/>'
    ),
    synology: txtMark("#475569", "NAS", "#FFFFFF", "10.5"),
    lg: txtMark("#A50034", "LG", "#FFFFFF", "14"),

    // Winkels, Banken & Trackers
    bolcom: txtMark("#0000A4", "bol", "#FFFFFF", "12.5"),
    coolblue: txtMark("#0090E3", "CB", "#FFFFFF", "14"),
    marktplaats: txtMark("#F97316", "MP", "#FFFFFF", "13.5"),
    tweakers: txtMark("#B61326", "TW", "#FFFFFF", "13"),
    paypal: txtMark("#003087", "PP", "#009CDE", "14"),
    dutchbanks: badge(
      "#FF6200",
      '<polygon points="18,9.5 10,14 26,14" fill="#FFFFFF" stroke="none"/>' +
        '<rect x="11.5" y="15.5" width="2.6" height="8" fill="#FFFFFF" stroke="none"/>' +
        '<rect x="16.7" y="15.5" width="2.6" height="8" fill="#FFFFFF" stroke="none"/>' +
        '<rect x="21.9" y="15.5" width="2.6" height="8" fill="#FFFFFF" stroke="none"/>' +
        '<rect x="10" y="24.5" width="16" height="2.2" fill="#FFFFFF" stroke="none"/>'
    ),
    ads_trackers: badge(
      "#D97706",
      '<circle cx="18" cy="18" r="7.5" fill="none" stroke="#FFFFFF" stroke-width="2.2"/>' +
        '<line x1="12.5" y1="12.5" x2="23.5" y2="23.5" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round"/>'
    ),
    dns: txtMark("#0284C7", "DNS", "#FFFFFF", "10.5"),
    https_web: badge(
      "#475569",
      '<circle cx="18" cy="18" r="8" fill="none" stroke="#FFFFFF" stroke-width="1.8"/>' +
        '<ellipse cx="18" cy="18" rx="3.8" ry="8" fill="none" stroke="#FFFFFF" stroke-width="1.6"/>' +
        '<line x1="10" y1="18" x2="26" y2="18" stroke="#FFFFFF" stroke-width="1.6"/>'
    ),
    other: txtMark("#334155", "NET", "#94A3B8", "10.5"),
    mdns: txtMark("#334155", "mDNS", "#94A3B8", "9"),
    ssdp: txtMark("#334155", "SSDP", "#94A3B8", "9"),
    samsungsdp: txtMark("#334155", "SDP", "#94A3B8", "10"),
    ntp: txtMark("#334155", "NTP", "#94A3B8", "10.5"),
    local_system: txtMark("#334155", "SYS", "#94A3B8", "10.5"),
  };

  var DEVICE_SVGS = {
    router:
      '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="3" y="13" width="18" height="6" rx="2"/>' +
      '<line x1="7" y1="13" x2="7" y2="6"/><line x1="17" y1="13" x2="17" y2="6"/>' +
      '<path d="M10 8a3 3 0 0 1 4 0"/><circle cx="7" cy="16" r="1" fill="currentColor"/><circle cx="11" cy="16" r="1" fill="currentColor"/>' +
      "</svg>",
    modem:
      '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="6" y="3" width="12" height="18" rx="2.5"/>' +
      '<circle cx="12" cy="8" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>' +
      '<line x1="9" y1="17" x2="15" y2="17"/>' +
      "</svg>",
    server:
      '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="3" y="4" width="18" height="7" rx="1.5"/><rect x="3" y="13" width="18" height="7" rx="1.5"/>' +
      '<circle cx="7" cy="7.5" r="1" fill="currentColor"/><circle cx="7" cy="16.5" r="1" fill="currentColor"/>' +
      "</svg>",
    desktop:
      '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="2.5" y="4" width="19" height="12" rx="2"/><line x1="8" y1="20" x2="16" y2="20"/><line x1="12" y1="16" x2="12" y2="20"/>' +
      "</svg>",
    phone:
      '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="7" y="2.5" width="10" height="19" rx="2.2"/><line x1="11" y1="18.5" x2="13" y2="18.5"/>' +
      "</svg>",
    tv:
      '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="2.5" y="5" width="19" height="12" rx="1.5"/><line x1="8" y1="20" x2="16" y2="20"/>' +
      "</svg>",
    console:
      '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M6 10h12a4 4 0 0 1 3.8 5.1l-.9 3a2 2 0 0 1-3.5.6L15 16H9l-2.4 2.7a2 2 0 0 1-3.5-.6l-.9-3A4 4 0 0 1 6 10z"/>' +
      '<line x1="7" y1="13" x2="10" y2="13"/><line x1="8.5" y1="11.5" x2="8.5" y2="14.5"/>' +
      "</svg>",
    iot:
      '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.8.7 1.3 1.7 1.5 2.5h5c.2-.8.7-1.8 1.5-2.5A6 6 0 0 0 12 3z"/>' +
      "</svg>",
    docker:
      '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>' +
      '<polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>' +
      "</svg>",
    unknown:
      '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="12" cy="12" r="3"/>' +
      "</svg>",
  };

  var UI_SVGS = {
    overview: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
    apps: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/></svg>',
    devices: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="14" height="10" rx="2"/><line x1="6" y1="18" x2="12" y2="18"/><line x1="9" y1="14" x2="9" y2="18"/><rect x="16" y="10" width="6" height="11" rx="1.5"/></svg>',
    topology: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="19" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="M12 7.5v4.5M12 12l-6 4.5M12 12l6 4.5"/></svg>',
    dns: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a13.5 13.5 0 0 1 0 18M12 3a13.5 13.5 0 0 0 0 18"/></svg>',
    activity: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
    security: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z"/><path d="M12 8v4"/><circle cx="12" cy="15.5" r="0.8" fill="currentColor"/></svg>',
    docker: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>',
    settings: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  };

  function getAppIcon(appId, name, color) {
    if (appId && APP_SVGS[appId]) {
      return APP_SVGS[appId];
    }
    var label = (name || appId || "?").replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
    return txtMark(color || "#475569", label, "#FFFFFF");
  }

  function getDeviceIcon(deviceType) {
    return DEVICE_SVGS[deviceType] || DEVICE_SVGS.unknown;
  }

  function getUiIcon(name) {
    return UI_SVGS[name] || "";
  }

  global.NetScopeIcons = {
    getAppIcon: getAppIcon,
    getDeviceIcon: getDeviceIcon,
    getUiIcon: getUiIcon,
    escapeHtml: escapeHtml,
    APP_COUNT: Object.keys(APP_SVGS).length,
  };
})(typeof window !== "undefined" ? window : globalThis);
