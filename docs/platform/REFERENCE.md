# Reference audit

Baseline main: d5f9158b296ea78384e5a59bbdc2946f3946742c. Owner Studio baseline: 8abf95e4c501fd9f6a56745ea0cb51f6aaa9c20d. All changes are additive on the staging branch.

| Archive path | Bytes | SHA-256 |
|---|---:|---|
| README.txt | 344 | 862351da2c745d429bbb2a72e8c453bbf4f92113141c34838204388599028464 |
| SYSONE_Project_One_Full_Concept.pdf | 2017036 | 74e8f61827410c88668aa4c012d1e269aa0e6123f5138e75f655475338a8ca2b |
| SYSONE_Work_Mode_Master_Prompt.md | 61236 | 4a653b01688f0ac08e05764d9d8513dc9a9ca372e13567d95d3848f3e9dd71f8 |
| existing/SysOne-Brand-Kit.zip | 1942481 | e34fbfb8e665e845e0490bf4ffbbadb867f92bf58767c33b962fe7c7d6d26d50 |
| existing/SysOne-Project-One-Source.zip | 4600593 | d578ccd4486ec69f67f13026cce070d1c279ad9270de1ef2b18a5d5f129a6ef0 |
| references/IMG_20261009_150704(1).webp | 96950 | c191e101dcb52d6071fddce1477a23f901283cf39bfc9f3f6868fbf2542295de |
| references/SysOne-Startup.ogg | 17853 | fa024a808cbbd1b6ef268c9ff91c2be3b3f7422daabe12b918ad6b79f4d1d825 |
| references/SysOne-Startup.wav | 374444 | 071efbacdde7567be2f58103b49150338ed2efeadf460da67e7848fcb882f80a |
| references/a_cinematic_high_resolution_abstract_wallpaper_n.png | 1581400 | 84603bd98ccb5866358b0784544a41187dcb00de01ecc805059480f7c604d284 |
| references/a_clean_high_resolution_4_4_spritesheet_16_frame.png | 154824 | 2f2e0c07b07a466f7302b1c5e94b25ba7b0d6c3c54508ac9f6a0b849041ccb4b |
| references/a_detailed_polished_dark_themed_ui_screenshot_of.png | 1930886 | d885b0030d7421618f2b70e81e1159fee92dd582cd7d803054bf1aeb266cdad8 |
| references/a_detailed_realistic_dark_mode_ui_screenshot_of_a.png | 1898592 | ed0690d29d9dc26eb8042e5080d843ef276bd194bab77f124bf8196479676a0c |
| references/a_high_resolution_ultra_clean_minimalist_wallpap.png | 1596154 | 1629d4c2cef37f42d69ff662d08c901d62759a6978dc244a891a9f64f9e1ce21 |
| references/sysone-os-prototype-v3.html | 204576 | 717b4583a52194957c69647f5522df831b33b8f4d5debd4d55079828e339d1d9 |
| references/sysone-os-v3-control.png | 325023 | caf6a8000f4ac41fdd1474a6953ac539a88d36ed72c08ac9d51b929a24209836 |
| references/sysone-os-v3-preview.png | 884108 | b745072158bdc9d815fd3cf22cc685e8836ec78ad1f346bfbb9951de06dfdaf4 |
| references/sysone_profilni_tanlang.png | 1623080 | 23b4927182ef6e19005a41633db1b97963149dcc2b9ff610d391a78b9a272ee7 |
| references/sysone_store_dark_ui_showcase.png | 1814183 | 75fce079c7e8f4cc8a1c76e7e8f6d04c29f2ff5e20d8c47b5088972ec9f318ca |

The boot reference is a 12-frame 307×307 GIF. The approved bytes are served as instant.gif. The static rest frame supports reduced motion. Original full resolution logo, wallpaper and startup audio are preserved. The storefront and library drawings provide layout references only.

Existing account/session, catalog, order, entitlement, support and notification tables remain authoritative. The original branch provided a working versioned design store, an offline design preview and a WebView2 shell. It did not supply a signed product runtime, Bucks ledger or a verified merchant integration. The archive contains no merchant or product signing identity.

Build order: preserve and test the baseline → signed package lifecycle and in-window runtime → session, permission and ledger constraints → service-backed shell and ecosystem flows → browser, SQL, package and recovery tests → separate device and provider qualification. No remote database migrations.
