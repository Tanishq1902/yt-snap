# Bundled libraries

Copied here so the extension works offline (no CDN). Do not edit these files.

| File | Library | Version | Source | SHA-256 | License |
|---|---|---|---|---|---|
| `jspdf.umd.min.js` | jsPDF | 2.5.2 | npm `jspdf@2.5.2/dist/jspdf.umd.min.js` (jsDelivr; identical on unpkg) | `85ba2cc3ff858a20fa49fe6e457bec863ea40b55a9f3725e58a940e62f6f61a4` | MIT |
| `jszip.min.js` | JSZip | 3.10.1 | npm `jszip@3.10.1/dist/jszip.min.js` (cdnjs; identical on jsDelivr) | `acc7e41455a80765b5fd9c7ee1b8078a6d160bbbca455aeae854de65c947d59e` | MIT or GPLv3 (dual) |

Both are loaded as classic `<script>` tags in `gallery/gallery.html` and expose globals:
`window.jspdf.jsPDF` and `window.JSZip`.
