# The Arukura brand

![The logo, its versions, its motion, its sizes and its colours](assets/brand/board.png)

## The idea

Arukura reads the same from both ends: A-R-U · K · U-R-A. The K is the middle, so everything that moves
starts there, goes out to both ends, and comes back the same way.

The mark is a storehouse (*kura*) with its door. When the door rolls up, it becomes the bar of the letter A.

## How the name is written

- **In the logo:** ARUKURA, in capitals. "A" and "a" do not match, so the word is the same both ways only in one case.
- **In a sentence:** Arukura.
- The pages keep "Arukura" in the HTML and CSS makes the capitals, so a screen reader reads a word.

## Versions

| Version | When | File |
| --- | --- | --- |
| Teal mark, ink name | Paper pages | [`lockup.svg`](assets/brand/lockup.svg) |
| All white | On teal and on photos | [`lockup-reversed.svg`](assets/brand/lockup-reversed.svg) |
| All black | Print in one colour | [`lockup-black.svg`](assets/brand/lockup-black.svg) |
| All ink `#14120c` | The yellow station pages | made by CSS |
| Mark alone | Where the name stands beside it already | [`brand-mark-v3.svg`](../public/brand-mark-v3.svg) |

## Space and size

- Keep the width of the door free on every side of the logo.
- Smallest: 28 px high with the name. Below that, use the app icon, which has a larger mark and a wider door and works at 16 px.

## Colours

| Name | Value | For |
| --- | --- | --- |
| Teal | `#135861` | The mark, buttons, links |
| Ink | `#191816` | Text and the name |
| Paper | `#f8f6f2` | Pages |
| Station yellow | `#ffcb05` | The landing page and drops |
| Signal red | `#c1271d` | The light in the name on yellow |

The dark admin uses the lighter teal of `--color-accent`. The full list is in [`v3/tokens-v3.json`](v3/tokens-v3.json).

## Motion

Every 12 seconds the logo moves once. The door rolls up while the light runs from the K to both ends, then all of it goes
backwards. That takes under two seconds, and nothing runs in the page until the next time. It does not start in a hidden tab, while a
dialog is open, or for people who asked their device for less motion.

## Please do not

- mirror or redraw the letters to make the palindrome "real"
- colour single letters, except for the light that runs from the K
- stretch the mark, turn it, or give it a shadow
- put the teal mark on a photo

## Where it lives

| File | Use |
| --- | --- |
| `public/drop-v3.css`, `.d3-brand` and `.d3-mark` | The logo on every page: size, colour and motion |
| `public/brand-v3.js` | Starts the motion every 12 seconds |
| `public/brand-roof-v3.svg` | The roof alone; CSS draws the door, so that it can move |
| `public/favicon-v3.svg`, `favicon-v3.png` | Browser tab |
| `public/apple-touch-icon-v3.png` | Home screen of a phone |
| `public/og-v3.png` | Picture in a shared link |

The old pages (`?ui=2`) keep the old droplet until they are deleted.
