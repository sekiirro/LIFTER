# pdf.js

Mozilla pdf.js 6.5.438 (npm `pdfjs-dist`, Apache-2.0, https://github.com/mozilla/pdf.js), the `legacy/build` files, unchanged. Only renamed from `.mjs` to `.js`, so every server sends them as JavaScript.

Used by one screen: `components/po/documents/own/read.ts` draws the pages of a design the Platform Owner uploads. It is loaded when a file is chosen and never by a client. To update: `npm pack pdfjs-dist@<version>`, copy the same files, write the new sums here, run `tests/unit/documents/own-design.test.ts` and the browser check of the sample files.

| File                             | SHA-256                                                            |
| -------------------------------- | ------------------------------------------------------------------ |
| LICENSE                          | `0d542e0c8804e39aa7f37eb00da5a762149dc682d7829451287e11b938e94594` |
| iccs/CGATS001Compat-v2-micro.icc | `73e1ba37d2bad5bab2a964f40a9eed96209666efc067c3322626214bbef234a0` |
| iccs/LICENSE                     | `286e4fd7b447330b2c88e23890e3cd0a9d38cb398d4a59cb247f578ccbda3213` |
| pdf.js                           | `522ad2c83bc8a0010e7f0cc60d0892b77c8d2bf2c9702dc12288311d94270f42` |
| pdf.worker.js                    | `b4c8353ded0d88d2e2009574a29eb4e0c3ff7e942ecdf51ef5f71566a9667f31` |
| wasm/LICENSE_JBIG2               | `9e66b7f1b934a28b37f3bc4dac97915de1674271e79a0a88182a18ed9731b4d1` |
| wasm/LICENSE_OPENJPEG            | `a6af136f3e15038a666b61f376612a07d9a4e48cb7c01adbf3e33b3f14ab49b6` |
| wasm/LICENSE_PDFJS_JBIG2         | `aad3cce09842e00e9e11ad5e8fef8cc02fbc3a3768fe2f007443b9cee37aaee5` |
| wasm/LICENSE_PDFJS_OPENJPEG      | `717fc62da03292dbb4dd0c8280bd4ce7bb8550dcf31d772bc93455fb50313425` |
| wasm/LICENSE_PDFJS_QCMS          | `508a77d2e7b51d98adeed32648ad124b7b30241a8e70b2e72c99f92d8e5874d1` |
| wasm/LICENSE_QCMS                | `36d847ae882f6574ebc72f56a4f354e4f104fde4a584373496482e97d52d31bc` |
| wasm/jbig2.wasm                  | `466f45c2a61a698152fb5400c27e56ff2ceb73dcb71fde3fc366a502308eaab0` |
| wasm/jbig2_nowasm_fallback.js    | `70150223396487e1ccfef7eac61fc780074ad7fcc9e843b702a8a3bc23107494` |
| wasm/openjpeg.wasm               | `7ea4b2b04613370ad4e9c1162da750cc88b4b176eac0d0c164b3caff23fc0a46` |
| wasm/openjpeg_nowasm_fallback.js | `2855f1590e7fd7abbbf204cd13a5c09d30c92fe2c9313fb72b64aa763fe8b4f3` |
| wasm/qcms_bg.wasm                | `663d86126d5f5fcb1c61490f94353e2a8375660b8c5498ab3ebab5a34b08800e` |
