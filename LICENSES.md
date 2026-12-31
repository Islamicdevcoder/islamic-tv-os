# Islamic TV OS v3.0 — licenses and attributions

This inventory covers the launcher under `app/`, the TV companion, and media they retrieve. The public installer includes these notices as `LICENSES.txt` inside the launcher ZIP. Provider names identify sources. Their own terms govern reuse of their material.

## Bundled fonts

| Family and files in `app/assets/fonts/` | Copyright notice from the bundled font | License |
| --- | --- | --- |
| Cairo · Arabic and Latin WOFF2 | Copyright 2009 The Cairo Project Authors. [Source](https://github.com/Gue3bara/Cairo) | SIL Open Font License 1.1 |
| Amiri · Regular and Bold, Arabic and Latin WOFF2 | Copyright 2010–2022 The Amiri Project Authors. [Source](https://github.com/aliftype/amiri) | SIL Open Font License 1.1 |
| Scheherazade New · Regular, Arabic and Latin WOFF2 | Copyright (c) 1994–2026, SIL Global, with Reserved Font Names “Scheherazade” and “SIL”. [Source](https://software.sil.org/scheherazade/) | SIL Open Font License 1.1 |

## Software

- **Adhan JS.** Batoul Apps' prayer-time calculation library is bundled in `app/js/adhan.js` under the MIT License. Copyright (c) 2016 Batoul Apps. [Upstream license](https://github.com/batoulapps/adhan-js/blob/master/LICENSE)
- **Afnon LG.** The prayer-time, city and calendar integration in `app/js/prayer.js` credits Afnon LG and identifies two rules from meypod/al-azan for Ramadan Isha and high latitudes. Afnon LG's MIT notice is Copyright (c) 2026 egyjs and Afnon contributors. [Afnon LG](https://github.com/alequab/afnon-lg) · [al-azan](https://github.com/meypod/al-azan)
- **Glasshouse.** The independently installed launcher host injects `/assets/home-kit.js` and exposes the Home and launcher APIs. Islamic TV's `app/js/tv-bridge.js` consumes that interface. Glasshouse's upstream MIT notice is Copyright (c) 2026 Rory Gallagher. LG and webOS are names of their respective owners. [Glasshouse](https://github.com/rorygallagher2024/glasshouse)

## Text, images and recordings

| Material | Source and reuse information |
| --- | --- |
| Qur’an text and indices | The launcher identifies the 604-page Madinah muṣḥaf in the Ḥafṣ reading. Chapter metadata credits Quran Foundation. Verse text, page coordinates and page WebP images are fetched from Hefz Moyaser. Downloading pages for household reading creates a local cache. Obtain the provider's terms for republication of its edition, artwork and digital data. [Hefz Moyaser service](https://newapi.hefzmoyaser.net) · [Quran Foundation](https://quran.foundation/) |
| Tafsir | The companion requests resource 16 from the Quran.com API and credits **التفسير الميسّر**. The local library also includes short explanations and benefits with references on the cards. [Quran.com](https://quran.com/) |
| Classical library and adhkar | The bundled library identifies its collections and cites the verse, narrator or hadith source on each entry. Collections include Riyāḍ al-Ṣāliḥīn, al-Nawawī’s Forty Hadith, al-Bukhārī’s Riqāq, material on manners, and remembrances. Preserve individual references with quotations. |
| Scholar portraits and channel avatars | The launcher bundles portraits under `app/assets/img/sheikhs/`. The Studio can also cache a channel avatar supplied by YouTube. Public distribution rights for the bundled portraits are undocumented in the source tree. Obtain rights-holder clearance before republishing them. |
| YouTube Atom feeds, thumbnails and videos | Channel names, recent titles, thumbnails, and videos come from their publishers. The launcher reads public channel feeds and opens videos in YouTube. The channels and YouTube retain their respective rights. [YouTube terms](https://www.youtube.com/static?template=terms) |
| Recitation, radio, Adhan and Eid takbīr | EveryAyah supplies verse recordings. MP3Quran supplies surah recordings. Qurango and RadioJar supply radio streams. The Adhan catalog retrieves MP3s from IslamCan and Internet Archive. Copies of the five IslamCan recordings come with the app for use without internet. Attribution and rights are recording-specific. The code license grants no rights to redistribute these recordings. [EveryAyah](https://everyayah.com/) · [MP3Quran](https://mp3quran.net/) · [IslamCan](https://www.islamcan.com/) · [Internet Archive](https://archive.org/) |
| Weather | Forecasts use Open-Meteo. Preserve provider attribution and check the applicable data and API terms when redistributing weather data. [Open-Meteo terms and data sources](https://open-meteo.com/en/terms) |
| Launcher artwork | Room backgrounds, parchment, Mushaf desk and lamp images, and illustrated cards ship under `app/assets/img/` and `app/assets/img/cards/`. The project tree does not identify a separate redistribution license for these files. |

## License texts

The MIT terms below apply to the MIT components credited above with their respective copyright notices. The SIL Open Font License below applies to the three font families with the notices and reserved names listed above.


### MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

### SIL Open Font License 1.1

SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded, 
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
