# Så byggde vi Stone Age Racer

Vi började med en stenåldersbuggy på en platt grusyta och en fråga: var den rolig att köra? Därifrån växte prototypen till ett top-down-racingspel för webben med fyra banor, tre fordonstyper, datorförare och flerspelarlopp. Kameran, körkänslan och de små reaktionerna i världen gav spelet sin identitet långt innan alla delar av ett lopp fanns på plats.

## Från en buggy till ett helt lopp

1. **Börja med körningen.** Den första prompten kombinerade en referensbild av buggyn, 90-talets top-down-racing och en miniatyrkänsla inspirerad av Micro Machines. Den avgränsade också första leveransen: ”lets start with one vehicle.. on a flat ground”. Vi byggde bilen av 3D-geometri med separata hjul och en kaross som kunde röra sig. På den öppna ytan gick det att prova gas, broms, styrning och handbromssladd med tangentbord och touch.
2. **Bygg en bana som gör körningen intressant.** Dirt Loop fick snäva kurvor för sladdar. Kameran flyttades ut för att visa vad som väntade längre fram. Kravet att tre bilar skulle få plats i bredd med marginal gav oss konkreta mått: banan var 6,1 meter bred och bilen cirka 1,73 meter som bredast. Vi använde fem stenvalv som kontrollpunkter. Föraren måste passera dem i rätt ordning och riktning för att varvet ska räknas.
3. **Låt bilarna reagera på underlaget och varandra.** Varje hjul känner av underlaget. Hjul utanför banan sänker bilens fart, och en sten under ett enskilt hjul kan få karossen att luta. En träff nära bakhörnet kan vrida en annan bil eftersom kraften appliceras där kollisionen sker. Damm, grus och hjulspår hjälper spelaren att läsa vad däcken gör.
4. **Återanvänd samma regler på nya banor.** The Eight gav oss en korsning med en plan körväg och ett hopp över den. Crossroads använde samma typ av stockhopp vid två korsningar. Stoneback Run blev den fjärde banan. Senare tillkom flerspelarlobbyn, tävlingsljud och en utvecklad tävlingsvy. Online kan upp till tolv förare dela ett lopp, inklusive AI-förare på lediga platser.

## Tekniken bakom

| Del | Så gjorde vi |
| --- | --- |
| Grafik och gränssnitt | JavaScript, Three.js och WebGL 2 för 3D-världen. HTML och CSS för menyer, tävlingsinformation och touchkontroller. Bilarna byggdes av geometri i kod, och flera ytor fick texturer ritade med Canvas. |
| Körning och banor | Egen arkadfysik i JavaScript för grepp, kollisioner, hjulkontakt, fjädring och gravitation. Banans synliga höjdprofil används också av hjulen. Three.js står för renderingen. |
| Figurer och vägvisning | Dinosaurien och kontrollpunktsfågeln fick modeller som deformeras med skelett. Fågeln flyger till nästa valv när spelaren passerar en kontrollpunkt. Den fungerar som vägvisare inne i själva spelvärlden. |
| Ljud och nätverk | Web Audio API spelar upp och mixar musik och ljudeffekter. En Node.js-server med `ws` hanterar flerspelarrum och förmedlar speldata över WebSocket. Värdens klient kör AI-förarna och styr dinosaurien. |
| Utveckling och verifiering | Vite och pnpm för lokal utveckling och produktionsbyggen. Git för historiken. Vi använde webbläsaren för visuella kontroller, körsimuleringar för jämförbara tester och nedladdningsbara tävlingsloggar för att undersöka vad som hände under loppen. |

## Promptarna som förändrade hur vi arbetade

Exemplen nedan är utdrag ur våra ursprungliga promptar.

### Ge en sinnesbild och ett sätt att kontrollera den

> zoom the camera out, a lot

Den korta prompten fungerade eftersom vi redan hade en scen att jämföra med. Vi flyttade kameran till mer än dubbla avståndet och justerade övergången till oskärpan så att den nu vidare vyn fortfarande gick att läsa. När skärpedjupet sedan blev tungt gav frågan ”could we instead use a filter to fake it as the camera is at a fixed position and angle from the player vehicle?” en riktning för implementationen. Vi utnyttjade kameravinkeln och bytte till ett filter som håller ett band av bilden skarpt och mjukar upp över- och underkanten.

Med hoppet i The Eight ändrade frågan ”did you render and verify the look before you decided it was done?” också vad som räknades som verifiering. Stocken stack upp för mycket och jordbanken behövde omsluta den. När rampen hade byggts om granskade vi den från flera vinklar, och den efterföljande prompten ”check it from the normal race camera” gjorde spelarens vy till en uttrycklig del av kontrollen.

### Gör spelkänslan till en regel som går att testa

> Once airborn.. cars goes where cars go. Turning the wheel turns the .. wheels.. not the car. Being airborn means you have zero grip

Här specificerade du vad som skulle hända med både styrningen och bilens rörelse. Framhjulen kan fortfarande vridas i luften, medan bilen behåller sin horisontella hastighet från avstampet. Grepp, gas och broms börjar påverka bilen igen vid markkontakt. Vi provade bland annat fulla styrutslag under ett hopp och en AI-förare med en parkerad bil i landningsvägen.

### Be om ett experiment med samma villkor

> keep the 15 point budget and run another 4 AI-only races at 5 laps each, then compare wins, lap times and stuns

De tre biltyperna hade samma budget för massa, väghållning och fart. Din prompt bestämde hur ändringen skulle utvärderas: fyra AI-lopp mot samma tidigare startuppställningar och tre mått att jämföra. När Heavy blev svårare att slå ut vid stenkollisioner gick den från 17 till 0 sådana incidenter i den jämförelsen. Den vann fortfarande inget lopp. När vi sedan flyttade en poäng från väghållning till fart blev dess genomsnittliga varvtid sämre i de tre jämförda loppen. Det gav oss två skilda frågor att följa upp: vad gör bilen tåligare, och vad gör den snabbare runt banan?

### Kräv en lösning som följer med till nästa bana

> no, cant be a fix for that specific curve.. as the track might change, new tracks be added etc

Tävlingsloggen visade att två stenblock stod för 194 registrerade kontakter, inklusive upprepade skrapningar. Din instruktion styrde ändringen till den gemensamma AI-planeringen. Förarna började planera från sin faktiska position, ta hänsyn till hur snabbt de kunde byta spår och bromsa efter avståndet till hindret. Vi flyttade också stenarna mellan olika testpositioner för att se om samma regler fungerade där.

## En arbetsgång för ett eget racingspel

1. Bygg en liten scen där du kan köra direkt. Prova först en bil, en kamera och ett underlag.
2. Lägg till en kort bana med en kurva som kräver ett beslut. Mät banbredden mot bilens bredd och prova hur långt fram spelaren behöver se.
3. Formulera feedback som en observerbar situation: vilken bil, var på banan, vilken manöver och vilken reaktion ska synas? Ange kameravyn när resultatet är visuellt.
4. Logga händelser när du behöver förstå körningen. Jämför samma startvillkor före och efter en ändring och titta på flera mått, till exempel varvtid, kollisioner och hur ofta en bil fastnar.
5. Lägg till en andra bana för att pröva om reglerna håller. Ge den ett nytt problem, som en korsning i två nivåer, och återanvänd körning, kontrollpunkter och AI.
6. Spara prompt, beslut och resultat tillsammans med ändringen. Redan i första omgången bad du oss föra en utvecklingslogg och committa ändringarna vi behöll. Det gjorde att vi kunde följa både hur spelet växte och hur återkopplingen påverkade arbetet.

Originalpromptarna och de dokumenterade testerna finns i [utvecklingsloggen](documentary.md). De senare tilläggen med flerspelarläge, Stoneback Run och ljud går att följa i Git-historiken. Balanskörningarna sparades i [första jämförelsen](balance-results.json), [Heavy med bättre motståndskraft](balance-results-heavy.json) och [Heavy med högre fart](balance-results-heavy-speed.json). Startkommandon och kontroller finns i [README](README.md).
