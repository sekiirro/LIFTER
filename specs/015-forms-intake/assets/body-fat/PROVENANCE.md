# Body-fat reference asset provenance

- Authority: D-S14-1 (2026-10-30).
- Source: YBS SYSTEM repository, `public/body-fat/` (read-only; the local checkout path is supplied at run time through `--source-root` or `BODY_FAT_SOURCE_ROOT`).
- Source repository HEAD observed read-only: `db9749a282a3acc37a967c0ce4763d88460b458b`.
- Scope hashed: original image files under `female/`, `male/`, and `male-cinematic/` only. No original image binaries are committed. No YBS terms-and-conditions card or design was copied.
- Output convention: optimized derivatives only under `public/images/body-fat/`; no originals are committed. A reproducible media script must read this source directory read-only, preserve the originals, emit WebP/AVIF at no more than 2x display width, and target <=150 KB per derivative.
- Each original is listed with its original byte length and SHA-256 for provenance verification. Hashes identify source inputs; they do not indicate that image binaries are present in this repository.

| Relative source path     |   Bytes | SHA-256                                                            |
| ------------------------ | ------: | ------------------------------------------------------------------ |
| `female/18.png`          | 1106633 | `1009ca1d22759b3abfd96ff68311e9903c6f414dfd398476a4af7d61a493a9cc` |
| `female/20.png`          | 1085397 | `48ba791dd86b81dec0076ab85679f7e4ce7e93a722d569d018ecf30cacdbece5` |
| `female/22.png`          | 1047716 | `01a01acd515f718b589012965a27d03985544a4b72348fbf80e614ba9ac68cdd` |
| `female/25.png`          | 1093522 | `bd8032bc107f334b50c4c6a0db44f4b7a3c154ca4b47aac3344497208bfaa13e` |
| `female/28.png`          | 1001523 | `6d0752b1a73ada46b5a3d20370c284251f8f597e318d1cc2f4648ded5f676ff9` |
| `female/30.png`          | 1149829 | `9b48b0e6034a0d83570d4d8151c3ba2650dd1b5b4aa376e3b7f94e56c746bfc9` |
| `female/32.png`          | 1138189 | `028f41ec73ce06729c4b1e01b6895329b4c60301aa4e2d0ee0bd3b7822549d75` |
| `female/35.png`          | 1062499 | `d1952ea113aa703fd692d8f2e944e6aef644123485b588cc0f49543ff9234fc0` |
| `female/38.png`          | 1023346 | `51b677f19f43544f04210758a6b94f33ee4987eaa83414c7da8b49edbdee1f52` |
| `female/40.png`          | 1018340 | `f1d57857f505c18e3c5a61153aff84a001dc185d147116a87dee28d04f18c08b` |
| `female/42.png`          |  944161 | `a748358f1fcb2ba87675ca33e283c68993f4167a6d5d831a76f7c362109ac298` |
| `female/45.png`          | 1038829 | `43fb7102998490217dfbc1586e249a58b05d52a7b919cddc32e967e94c7a8837` |
| `female/50.png`          |  763576 | `25e2af7e2172cad36154eefb111acd5e2e31a6afbf95b7c9d94b7937ecdcbff9` |
| `male-cinematic/10.png`  |  838888 | `99426e5e09603203907b7dfc4977c4bed7d348d14909f6de7dbcb9bfe44fb19e` |
| `male-cinematic/12.png`  |  919612 | `71265f2d3c5efe32ef72689193eb6cde9c2b197a45dd45a1c8dd82aeeea2b3c5` |
| `male-cinematic/15.jpeg` | 1621846 | `111307790a56561efbeb523727749db237555cd4acccd1829b417e8edb1833b2` |
| `male-cinematic/15.png`  | 2068057 | `03a7007fe4c43628818b4822192b685798cc94bcb26b673e18c95ae10d7f9b31` |
| `male-cinematic/18.jpeg` | 1684820 | `835e8f376282c17143ed461c69f20f427da572da8ba381f545f5ff42c028aea6` |
| `male-cinematic/18.png`  | 2360395 | `c68415a2840e1da4e288ec11d65d1e0c705b3e3472b2ae855e9144fe06a5c933` |
| `male-cinematic/20.jpeg` | 1682921 | `bbdf07390145cf83ab07ce0a00e7737db2802ebde657a715b9c4e04b66b16ba8` |
| `male-cinematic/20.png`  | 2008496 | `6e477fb565af9919f6f46ba6819b56128dc05fc754b2e12e47b16edac1ff4061` |
| `male-cinematic/22.png`  |  959853 | `9df1eba3eec17a8a122711ca764f6f661af9405386c87c72581f6ca11bb66c71` |
| `male-cinematic/25.png`  |  924145 | `352a72f13b05ab8b3cfcda419f6c142148ac8f08e5afec2db2c0b5266cc8a26a` |
| `male-cinematic/28.png`  | 2588474 | `896c13e089f6aac341b4bc6e3c8337cd408e2fd388c1ee7f0a8f009aab0a2e07` |
| `male-cinematic/30.png`  | 1523099 | `7e1946de16a262cc9c72ee3e5600856b41440186a340c1000a360292e76ed74e` |
| `male-cinematic/32.png`  |  948915 | `0efab16f7b324f07822962a97943c9c00fec14ba537d9be8f7df23c906da9ac1` |
| `male-cinematic/35.png`  |  941290 | `b8b73326efad9473764b25522be9b7827a01e54745c5a35319aedf347b71a6fd` |
| `male-cinematic/40.png`  | 2793581 | `525f637586cc6fca98109089fe699ee05470b8f9791eaa09e840b5dbc1c3490f` |
| `male/10.png`            | 1982763 | `aa77d8d455e34473589a1b400f22dd3375e3a88fd30cc5f7c0f3868fc4eee496` |
| `male/12.png`            | 1000660 | `dc01e02ef390da55040f3dc5a650ca52c1dbc69be8420c97b043b6ba9632939c` |
| `male/15.png`            |  950984 | `686b03b08bf740e74cf2fa2068d27413ef7e1aaeae2fb9733a07817a993b8951` |
| `male/18.png`            |  746779 | `821b8468afbfb2609fd3f1076be9bd9527d9bb1233a63ac6e4af1ceb6acead31` |
| `male/20.png`            |  904911 | `f88dd85af14d8aebab73805da7b24e6c35739027203fd08c0dd98791aa5f7659` |
| `male/22.png`            |  937780 | `f80704e8de5a15f0d0b0d16d9415e71700f5ba927c09725092d43e6fc38aacbd` |
| `male/25.png`            |  972740 | `f59a9d52a9ec5a65005b33dec88d81d8ffc80beb027111f4e687021ca81e58e2` |
| `male/28.png`            | 1078585 | `4c097afe2e3a7177c6954ea1effd6c4fe8ce478ce0f68d145d02419d547e35d4` |
| `male/30.png`            | 1164190 | `91764a6d3420a8f80a53b82b72740f169df2f55d4e52b9cfc75f1c48b8543700` |
| `male/32.png`            |  916738 | `379c81ae60213e0bfef4eb0f383dad2cbdc36523b14d5145e77fe45e2d225c70` |
| `male/35.png`            | 1143434 | `2e665355a41f20ce398e1eac78ad860d5dd1b2d59258c1e2f2dc9a8b275ba8db` |
| `male/40.png`            |  981945 | `894bc7ec31e0bef7933b15f2abd475e9dc554b2692684224a8d176c2299802dc` |

## S14 derivative verification

- Generator: `scripts/media/optimize-body-fat-assets.mjs`; source inventory and every byte length/SHA-256 above are checked before encoding. The full source inventory (including the unused `male-cinematic/` files) was verified: 40/40 files matched.
- Encoder runtime: FFmpeg `9.0.2-full_build-www.gyan.dev`, with `libwebp` and `libaom-av1` plus the WebP/AVIF muxers available. Single-thread encoding, stripped metadata, fixed scaling and fixed quality steps keep repeated runs deterministic on this encoder build.
- Derivative settings: maximum image display width 384 CSS pixels, maximum source width 768 pixels (2x), preserved aspect ratio, and a 150,000-byte budget per file. Only `female/` and standard `male/` sources are emitted; `male-cinematic/` is hash-checked but never emitted.
- Verified output: 25 standard-series sources produced 25 WebP and 25 AVIF files at 768 × 658. Each is below 150,000 bytes; smallest 6,260 bytes, largest 20,380 bytes. The catalog records each derivative SHA-256 and its matching source SHA-256.
- The tracked asset set contains only optimized `.webp`/`.avif` derivatives under `public/images/body-fat/`; original binaries remain outside this repository.

## Transparent intake derivatives

- Authority: D-S14-1 (2026-10-30), same YBS source inventory above.
- Derivative files: optimized transparent WebP outputs from the listed standard `female/` and `male/` PNG sources. The corresponding source entry above records the source SHA-256; rows below record the committed derivative's bytes and SHA-256.

| Derivative file                                     | Bytes | SHA-256                                                            | Derived from    |
| --------------------------------------------------- | ----: | ------------------------------------------------------------------ | --------------- |
| `public/images/body-fat-transparent/female-18.webp` | 25524 | `cfd531b9f2db0c04f00c38aec99e279c4e72080c26e56a8d87e9ee8b883e1217` | `female/18.png` |
| `public/images/body-fat-transparent/female-20.webp` | 25014 | `de4f7aa627ebde241455c4c0b56bb0b6d521b09e17818b46c6d0214c6e052b68` | `female/20.png` |
| `public/images/body-fat-transparent/female-22.webp` | 24906 | `c2139b480542f11e6ee52b9f505838fdfb056a410f17bec45903a80b0f3b879c` | `female/22.png` |
| `public/images/body-fat-transparent/female-25.webp` | 27414 | `0b82fc23ff5e3ddaa7485b4cebd5096053cd2d275d6e117a37d7ec24eb5a4359` | `female/25.png` |
| `public/images/body-fat-transparent/female-28.webp` | 24388 | `b93fd9b968d50eb5e7eb9df9389a1b6acb3d031e6abcb95d678a1302ee7f448b` | `female/28.png` |
| `public/images/body-fat-transparent/female-30.webp` | 26614 | `7871f4eb24b542b17a6ce1239438122128f0109e271b75f92d5f8149dd343afe` | `female/30.png` |
| `public/images/body-fat-transparent/female-32.webp` | 31632 | `b9b2a3227c5e6965dce0e95d6d13528e3aff74b43789c7f8ebba835e6bb57295` | `female/32.png` |
| `public/images/body-fat-transparent/female-35.webp` | 28152 | `3f32df55dba1ac05d68e36685cc941e739e212d733c6e8657eac5768ba95e077` | `female/35.png` |
| `public/images/body-fat-transparent/female-38.webp` | 27252 | `1e6c017ee1f1fd43e6948670c12babf595c98829268832e53175a2bc56fc81ee` | `female/38.png` |
| `public/images/body-fat-transparent/female-40.webp` | 28064 | `d24d2ac33e6e5df1e02eb660899c92a6a052fc8adff6e9b56013e4adbccec57f` | `female/40.png` |
| `public/images/body-fat-transparent/female-42.webp` | 25256 | `c8c92f9141855db84b6fbf95bc5446b302d6e8282906be3bfefc4676d31704e1` | `female/42.png` |
| `public/images/body-fat-transparent/female-45.webp` | 29180 | `d85523eb63f6211f8aa12f9849cceac1f9a25ecc6e18291609f99af9f2d85534` | `female/45.png` |
| `public/images/body-fat-transparent/female-50.webp` | 23696 | `bdda8e29155c982ee92e70dbb9854dc83c727099fa7488a52cc73497eb610d83` | `female/50.png` |
| `public/images/body-fat-transparent/male-10.webp`   | 37684 | `247f16c36503767bd197ae784144e27ca7a06460cabdd0fd55570b4f6beee4d3` | `male/10.png`   |
| `public/images/body-fat-transparent/male-12.webp`   | 27886 | `adadabc2813fab62f3ebb5635bb6a713ead5ba328f067bc35eb0b012f97ecd04` | `male/12.png`   |
| `public/images/body-fat-transparent/male-15.webp`   | 24852 | `12ede1be5bea65a6729a8654ca6ac781c7363e8e4bda4d7b1a6062dfd6a5592b` | `male/15.png`   |
| `public/images/body-fat-transparent/male-18.webp`   | 26440 | `e45b3397244490544403ab405390a5e94d7258b6482814ad3f4206f09362137b` | `male/18.png`   |
| `public/images/body-fat-transparent/male-20.webp`   | 25756 | `352ce11ccdef5a041dd26a2d70033f4382ef3a0cefdda1fb7f8bead76ac97ea8` | `male/20.png`   |
| `public/images/body-fat-transparent/male-22.webp`   | 25426 | `6424b58e9537589799fb37b900b6b7eb892c4ee6ecf9ba8dbff77b66b173f104` | `male/22.png`   |
| `public/images/body-fat-transparent/male-25.webp`   | 28140 | `7d0ad80cf0442b4c18dd3efe694eb395fd9d54d810c00d3a8be3aca07f413b49` | `male/25.png`   |
| `public/images/body-fat-transparent/male-28.webp`   | 29600 | `cdac69e506a8200a76bf08d5c18e086e5376773dce663d0bf3d2a24967940840` | `male/28.png`   |
| `public/images/body-fat-transparent/male-30.webp`   | 29702 | `615cd3d7ebaef50547e5eda0a0fcaa0aa3be4c062aa1de63f04c76e5ba51a479` | `male/30.png`   |
| `public/images/body-fat-transparent/male-32.webp`   | 26324 | `8b002db1781bb02f3824ad54e489d03bd77c4faeec9f9d5c2460308d264066ac` | `male/32.png`   |
| `public/images/body-fat-transparent/male-35.webp`   | 26962 | `c9e47f9997e2db75ea5ea4e7398ec7c003ffddc954addb79f47db9717b39fb86` | `male/35.png`   |
| `public/images/body-fat-transparent/male-40.webp`   | 28608 | `7d66bacf26aafdbdb12578212b4999d532fed32b5f041d1a0bc9419a517d38c2` | `male/40.png`   |
