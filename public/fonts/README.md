# Fonts

LIFTER uses Apple SF Pro / SF Pro Rounded / SF Arabic / SF Arabic Rounded.
The files are proprietary: they live ONLY in `public/fonts/apple/`, which is git-ignored.
Copy them from the PO font folder (`~/.lifter/fonts/apple/fonts`): `SF-Pro.ttf`, `SF-Pro-Italic.ttf`,
`SF-Arabic.ttf`, `SF-Arabic-Rounded.ttf`, `SF-Pro-Rounded-{Regular,Medium,Semibold,Bold}.otf`.
Never commit them and never serve them from a CDN until the PO authorises distribution.
Without the files the stack falls back to `-apple-system, BlinkMacSystemFont, system-ui`.
