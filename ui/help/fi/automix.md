---
id: automix
title: Miksaus automixerilla
applies-to: []
commands: [export.automix, export.earshot, transport.preview_mix, transport.render_listen, nav.home]
related: [track, timeline]
---
Automixer miksaa valmiin leikkauksen puolestasi: puhe tasataan ja viimeistellään, musiikki painuu puheen alle ja kokonaisuus saatetaan tavoiteäänekkyyteen. Kuulas antaa sille leikkauksen erillisinä raitoina, joten et vie tai siirrä tiedostoja itse.

- Käynnistä Tiedosto-valikosta Vie miksaus (automixer)… tai komentopaletista: {key:export.automix}
- Aseta tavoiteäänekkyys ja halutessasi mainoskohta ja mainoksen pituus.
- Miksaus ajetaan taustalla. Ilmoitus näyttää automixerin viimeisimmän viestin; Peruuta pysäyttää sen.
- Miksaus tallentuu projektin .kuulas-kansion viereen (kansioon, jossa se on, ei koskaan sen sisään), nimenä leikkaus ja kellonaika. Dialogissa voi valita toisen kansion. Näytä Finderissä avaa kansion.

Miksataan vain puhe- ja musiikkiraidat. Väylät ovat oman kuunteluvalvontasi tasapainoa ja toiseen sovellukseen vietäviä kiinteitä vientejä varten; automixer ei käytä niitä, joten ne jätetään tästä ajosta pois (tavalliset viennit eivät muutu). Raitojen liukusäätimiä ja panorointia ei myöskään käytetä: automixer tasaa raidat ja levittää puhujat itse. Leikkeen vahvistus ja leikkauksesi otetaan huomioon. Äänitteet voivat olla missä tahansa muodossa ja näytteenottotaajuudella, koska kuulas renderöi ne automixerille; itse projektin on oltava 48000 Hz. Miksaus on 16-bittinen WAV.

Tarkista ensimmäisellä kerralla komento dialogin kohdasta Automixer. Se on ohjelma, jonka kuulas ajaa, yleensä `uv run automixer` podcast-kansiossasi. Jos ohjelmaa ei löydy, viesti kertoo sen nimen.

Mykistetyt raidat ja raidat, joita ei ole soolotettu toisen ollessa soolossa, jätetään pois kuten missä tahansa viennissä. Katso myös [[track]].

**Puheen korjaus Earshotilla.** Apple silicon -Maceissa puheen korjaa Earshot, erillinen ilmainen ohjelma, kunnes valitset Puheen liitännäisiin jotain muuta. Jos se puuttuu tai on vanhempi kuin se, jonka kanssa tämä Kuulas on tehty, dialogi kertoo sen ja siinä on painike, joka asentaa tai päivittää sen. Saman tekee Tiedosto > Lisää vientejä > Asenna tai päivitä Earshot. Kuulas asentaa version, jonka kanssa se on testattu, eikä vaihda sitä kysymättä, koska eri versio tekee eri äänen. Päivityksen jälkeen jokainen raita korjataan seuraavassa miksauksessa uudelleen. Jos olet päivittänyt Earshotin Päätteessä tätä uudemmaksi, se jätetään rauhaan.

**Yhdessä korjattavat raidat.** Puheen liitännäisten alla valitset kullekin puheraidalle: Yksin (oletus), Yhdessä tai Ei korjata. Yhdessä-raidat summataan ja liitännäinen ajetaan summalle kerran, mikä on nopeampaa kuin oma ajo jokaiselle. Miksauksessa ne ovat silloin yksi ääni, jolla on yksi taso ja yksi paikka stereossa, ja muutos yhdessä korjaa kaikki uudelleen. Valinta tallentuu projektiin, ja Esikuuntele miksaus noudattaa sitä. Se toimii yhden puheen liitännäisen kanssa ja näkyy vain, kun asennettu automixer osaa sen.

**Valmis tiedosto lukuineen.** Kohdassa Tulos valinta "Valmis tiedosto" tekee WAVin viereen myös MP3-, M4A- tai FLAC-tiedoston. Merkit-välilehden luvut kirjoitetaan tiedostoon, joten podcast-sovellus voi näyttää ne. Automixer avaa tiedoston vielä uudelleen ja tarkistaa, että se soi loppuun, on oikean pituinen, sisältää ääntä ja kaikki luvut. Ilmoitus sanoo "Tehty ja tarkistettu" tai kertoo, mikä oli vialla; tarkistamatonta tiedostoa ei säilytetä, ja WAV on tallessa joka tapauksessa. Jokaisella luvulla on oltava nimi. Valinta näkyy, kun asennettu automixer osaa tämän.

**Esikuuntele miksaus.** Kun haluat kuulla, miltä jokin kohta tulee kuulostamaan, paina {key:transport.preview_mix} (myös Toisto > Esikuuntele miksaus tai Esikuuntele Äänet-työtilan työkalupalkissa). Mukaan tulee In- ja Out-merkkien väli, muuten valittujen leikkeiden väli, muuten puoli minuuttia toistokohdasta, aina kaikki raidat. Kohta käy automixerissa viimeisimmän Vie miksaus -ajosi asetuksilla ja soi sitten paikallaan yhä uudelleen. {key:transport.preview_mix} uudelleen soittaa leikkauksen ja vielä kerran miksauksen; saman tekevät Leikkaus ja Miksaus aikajanan alareunan palkissa. {key:nav.home} sulkee palkin.

Voit jatkaa muokkaamista palkin ollessa auki. Muutos kohdan sisällä palauttaa leikkauksen, ja palkki tarjoaa Miksaa taas; muutos muualla ei haittaa. Muualta toistettaessa kuulet aina leikkauksen. Projektin viereen ei tallennu tiedostoa eikä synny kumottavaa vaihetta: esikuuntelu katoaa, kun suljet projektin. Tasot, puhujien tasapaino ja musiikin taso mitataan pelkästä kohdasta, joten koko miksauksessa ne voivat asettua hieman toisin.

**Väli tiedostona.** Kun haluat yhden kohdan miksauksen tiedostoksi, aseta In ja Out sen ympärille ja valitse "Vain valinta (nopea esikuuntelu)": vain se väli miksataan, parin minuutin leikkauksesta muutamassa minuutissa. Tiedoston nimi on kuin koko miksauksen, lisänä "preview" ja väli, eikä se koskaan korvaa koko miksausta. Tasot, puhujien tasapaino, taustamusiikin taso ja masterointi mitataan pelkästä otteesta, joten esikuuntelu on kuuntelua varten tehty arvio, ei lopullinen miksaus.

**Valmis ääni.** Raita, jonka rooli on Masteroitu, siirretään puheen tasolle yhdellä vahvistuksella, eikä sille tehdä muuta. Leikkeiden väliset erot säilyvät, joten hiljentämäsi leike pysyy hiljaisena.

**Soita miksaus.** Kun miksaus on valmis, ilmoituksessa on Soita miksaus. Sama painike on viimeisenä Äänet-työtilan työkalupalkissa (myös Toisto > Kuuntele miksausta). Se soittaa tiedoston raitojen sijaan sen omalla paikallaan aikajanalla (välin esikuuntelu välin kohdalla), joten toisto, siirtyminen, silmukka ja nopea kuuntelu toimivat tavalliseen tapaan ja kuulet kaiken, mitä automixer teki. Raitojen päällä oleva palkki kertoo, mikä soi; palkin Takaisin leikkaukseen tai työkalupalkin Leikkaukseen palauttaa leikkauksen. Mykistys, soolo ja vahvistus ovat sillä aikaa himmennettyjä: ne eivät muuta tiedostoa. Tiedosto on masteroitu (noin -16 LUFS), joten se kuulostaa leikkausta kovemmalta; tasoja ei soviteta.

Miksaus vastaa leikkausta vain niin kauan kuin leikkaus soi kuten silloin: mikä tahansa muutos leikkeisiin, vahvistuksiin, mykistyksiin, portteihin, duckaukseen tai raitojen ja väylien asetuksiin vanhentaa sen, ja kuuntelu palaa itsestään leikkaukseen ja kertoo sen. Merkit, nimet ja toistokohta eivät vaikuta. Painikkeessa lukee silloin Miksaa taas, ja syy näkyy, kun osoitat sitä. Vanhaa tiedostoa ei koskaan poisteta.
