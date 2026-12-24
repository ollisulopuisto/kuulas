---
id: record
title: Oton äänittäminen
applies-to: [index]
commands: [transport.record, record.stop_mode, record.preroll, record.live_transcript, marker.add]
related: [track, timeline]
---
Äänitä yksi tai useampi tulokanava omille raidoilleen: {key:transport.record} avaa äänitysnäkymän. Valitse tulo, kanava ja raita (tai uusi raita) ja paina Äänitä. Otto alkaa toistokohdasta ja ilmestyy siihen leikkeenä, kun pysäytät.

- Reaaliaikainen litterointi on oletuksena pois päältä. Ota **Reaaliaikainen litterointi** käyttöön äänitysnäkymässä ennen äänitystä tai napsauta valintaa punaisen Äänitetään-merkin vieressä äänityksen aikana. Asetusta voi muuttaa myös äänitysnäkymässä, komennolla {key:record.live_transcript} tai valikosta Toisto > Äänityksen asetukset. Kuulas käyttää paikallista Orukeetia; sanat näkyvät pienellä viiveellä ja lisätään oton litteraattiin, kun otto tuodaan projektiin. Valinta muistetaan.

- Ennakko: et voi painaa Äänitä liian myöhään. Kun äänitysnäkymä on auki, tuloa kuunnellaan ja viimeiset 60 sekuntia pidetään muistissa; otto alkaa niin paljon ennen Äänitä-painallusta, ja leike sijoitetaan niin, että ennakko päättyy toistokohtaan (aikajanan alun yli menevä osa leikataan pois). Valitse pois, 10, 30, 60 tai 120 sekuntia: {key:record.preroll} tai Ennakko-asetus Lisäasetuksissa. Näkymä kertoo "Valmiina: kuunnellaan, ei äänitetä", kun tämä on päällä. Levylle ei kirjoiteta mitään ennen kuin painat Äänitä; näkymän sulkeminen, sovelluksen sulkeminen tai kaatuminen hävittää puskurin.

- Kuuntele mikrofonia äänikortin omasta suoramonitoroinnista. Lisäasetuksissa voit ottaa muiden raitojen toiston käyttöön; käytä kuulokkeita, jotta mikrofoni ei tallenna niitä.
- Pysäyttäminen vaatii oletuksena kaksi painallusta Pysäytä-painikkeesta (tai välilyönnistä): ensimmäinen kysyy "Pysäytetäänkö äänitys?", toinen neljän sekunnin sisällä pysäyttää. Jos et paina uudelleen, äänitys vain jatkuu. Voit valita sen sijaan yhden painalluksen tai 2 sekunnin painalluksen: {key:record.stop_mode} tai asetus Lisäasetuksissa.
- Äänitysnäkymän piilottaminen, ikkunan sulkeminen tai edes editorin kaatuminen ei pysäytä ottoa. Toistosäätimien vieressä oleva punainen "Äänitetään"-merkki tuo näkymän takaisin, ja projektin avaaminen uudelleen näyttää sen.
- Tiedostot ovat tavallisia WAV-tiedostoja projektin äänityskansiossa, ja ne kirjoitetaan niin, että kaikki viimeiseen sekuntiin asti säilyy kaatumisen tai irronneen johdon jälkeen. Kaatumisen keskeyttämä otto tarjotaan tuotavaksi, kun avaat projektin seuraavan kerran; sitä ei koskaan tuoda kysymättä.
- Jos tulo irrotetaan, otto odottaa sitä ja jatkuu; aukko jää aikajanalle aukoksi. Vähäisestä levytilasta kerrotaan, kun jäljellä on 30, 10 ja 2 minuuttia.

Macissa ensimmäinen äänitys kysyy lupaa käyttää mikrofonia. Kun kuulas ajetaan päätteestä, lupa tarvitaan päätteelle (Järjestelmäasetukset, Tietosuoja ja suojaus, Mikrofoni). Ilman lupaa tulo on hiljainen: seuraa tasomittaria.

Katso myös [[track]].

Kun äänite on käynnissä, Lisää merkki (tai {key:marker.add}) laittaa merkin kohtaan, jossa äänite on nyt, ei toistokursorin kohtaan, joten voit merkitä hyvän vastauksen tai virheen heti. Merkit pysyvät paikoillaan, kun äänitteen leikkeet tulevat aikajanalle.

Jos haluat äänittää usealta laitteelta yhtä aikaa, yhdistä ne ensin macOS:ssä: Audio MIDI Setup > Create Aggregate Device, valitse laitteet (ja Drift Correction kaikille paitsi kellolaitteelle). Kuulas näkee silloin yhden laitteen, jolla on kaikki kanavat, ja jokaisen kanavan voi ohjata omalle raidalleen.

Kun äänite on käynnissä, sen raidat piirtyvät aikajanalle sitä mukaa kuin ääni tulee: palkki jokaiselle pikselille kovimman näytteen mukaan ja punainen kärki siihen, missä äänite on nyt. Myös uusi raita näyttää kasvavan aaltomuodon ennen pysäyttämistä. Käynnissä olevan ja tallennetun äänitteen aaltomuoto noudattaa samoja näyttöasetuksia. Leikkeet ottavat piirroksen paikan, kun pysäytät.

Kun painat Äänitä, äänitysnäkymä väistyy ja aikajana on edessä, äänite piirtyy sen raidoille (uusi raita luodaan juuri silloin). Näkymä seuraa äänitettä niin kauan kuin katsot sitä ja jättää sen rauhaan, kun vierität pois. Äänitä-painikkeen vieressä oleva merkki tuo äänitysnäkymän takaisin; Pysäytä ja Lisää merkki ovat sen vieressä. Äänitteen aikana muokkaus on tauolla (leikkaus tai siirto ennen äänitettä veisi sen väärään paikkaan); voit vierittää, zoomata, valita, lukea ja lisätä merkkejä.

Asetuksissa "Soitetut leikkeet menevät raidalle" valitsee raidan leikkeille, joita soitat leikepöydältä (leikepöytävälilehden numeronäppäimillä tai merkinnän soittopainikkeella) äänityksen aikana: uusi raita nimeltä Kysymykset tai mikä tahansa raita, jolle ei äänitetä. Jokainen soittamasi leike asetetaan myös tälle raidalle kohtaan, jossa äänite on sillä hetkellä, joten kysymys on vastauksen vieressä. Jos raidalla on jo ääntä toistokursorista eteenpäin, varoitus kertoo että leikkeet kirjoittavat sen päälle.

Ennen äänitystä tulomittarit näyttävät huipputason dBFS-asteikolla. Äänityksen aikana ne näyttävät kolmen sekunnin äänekkyyskeskiarvon LUFS-asteikolla sekä −23- ja −16-merkit. Äänekkyys tulee näkyviin, kun tallennettua ääntä on riittävästi. Säröytymisvaroitus reagoi erikseen huippuihin.

Jos äänitulo ylivuotuu tai äänitin joutuu lisäämään hiljaisuutta ajoituksen säilyttämiseksi, Kuulas varoittaa siitä äänityksen aikana ja kertoo määrän sekä lisätyn hiljaisuuden keston, kun äänite on aikajanalla. Ilmoitus pysyy näkyvissä, kunnes suljet sen.

Otto, jota et näe, on yhä tallessa: Materiaali-välilehti luettelee kaikki otot, ja **Palauta otto** vie oton takaisin äänityskohtaansa uusille raidoille.
