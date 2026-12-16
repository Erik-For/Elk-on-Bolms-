# Så bidrar du till Älgen på Bolmsö

Med den här guiden kan du lägga till saker i älgspelet genom att bara beskriva dem för Claude. Du behöver inte kunna programmera. Claude gör ändringen, och Gösta tittar på den innan den kommer med i spelet, så du kan inte förstöra något.

Du behöver ett Claude-konto med Pro eller högre.

## Del 1: Det här gör du en gång

1. **Skapa ett GitHub-konto.** GitHub är platsen där spelets kod ligger. Gå till [github.com/signup](https://github.com/signup), fyll i e-post, lösenord och ett användarnamn, och bekräfta med koden du får på mejlen. Gratiskontot räcker.
2. **Skicka ditt GitHub-användarnamn till Gösta.** Han bjuder in dig till spelet.
3. **Tacka ja till inbjudan.** Du får ett mejl från GitHub. Klicka på knappen i mejlet, eller gå till [github.com/ghosthugger/Elk-on-Bolms-/invitations](https://github.com/ghosthugger/Elk-on-Bolms-/invitations) och klicka **Accept invitation**.
4. **Koppla ihop Claude med GitHub.** Gå till [claude.ai/code](https://claude.ai/code) och logga in med ditt vanliga Claude-konto. Claude ber dig koppla GitHub. Följ knappen, klicka **Authorize** på GitHubs sida, så kommer du tillbaka till Claude. Om du får frågan att installera "Claude GitHub App" kan du klicka **Skip**, den behövs inte för spelet.

## Del 2: Varje gång du vill lägga till något

1. Öppna [claude.ai/code med spelet förvalt](https://claude.ai/code?repositories=ghosthugger%2FElk-on-Bolms-) (eller fliken **Code** i Claude-appen i mobilen).
2. Kolla att **ghosthugger/Elk-on-Bolms-** är valt i knappen under textrutan. Låt grenen vara **main**.
3. Välj läget **Auto** (eller **Accept edits** om Auto inte finns). Då slipper du godkänna varje litet steg.
4. Kopiera texten i rutan längre ner, klistra in den, skriv din idé sist och tryck Enter.
5. Svara på Claudes frågor. Claude berättar vad den tänker göra innan den gör det.
6. När Claude är klar säger den till. Klicka då på **Create PR** i rutan **Changes** bredvid chatten (om Claude inte redan har gjort det). En "PR" (pull request) är ett förslag på ändring som Gösta får titta på.
7. Några minuter senare skriver en granskningsrobot en kommentar på förslaget, och Gösta tittar på det. Om något behöver ändras: gå tillbaka till samma chatt hos Claude och skriv vad som ska ändras, eller be Claude läsa kommentarerna och fixa dem.

**Tips:** Börja en ny chatt för varje ny idé. Små idéer blir klara snabbare än stora. Claude minns inte förra chatten, så klistra in texten nedan varje gång.

## Texten att klistra in

```
Hej! Jag heter Åsa och vill bidra till spelet Älgen på Bolmsö, som min bror Gösta har gjort. Jag kan ingenting om programmering, så du gör det tekniska och förklarar för mig på enkel svenska.

Så här vill jag att du jobbar:

1. Läs CONSTITUTION.md, AGENTS.md, gamedescription.md och README.md innan du gör något. Konstitutionen går före allt. Om min idé bryter mot en regel där, säg det enkelt och föreslå en variant som fungerar. Ändra aldrig CONSTITUTION.md och inget under .github/.
2. Prata svenska med mig, utan facktermer. Om du måste använda ett ord som "gren" eller "pull request", förklara det kort första gången.
3. Innan du ändrar något: berätta med egna ord vad du har förstått att jag vill och hur det kommer att märkas när man spelar, och fråga om det stämmer. Fråga hellre en gång för mycket. Om idén är stor, föreslå en liten första del att börja med.
4. Gör ändringen på en egen gren, aldrig direkt på main. En idé per ändring.
5. Följ AGENTS.md: kör python3 tools/build.py efter ändringar i src/ och ta med den nya game.html, och uppdatera gamedescription.md om spelet eller världen ändras.
6. Kontrollera så gott du kan att spelet fortfarande startar och fungerar på både dator och mobil.
7. När du är klar: berätta i några meningar vad som har ändrats för den som spelar. Pusha grenen och skapa en pull request om du kan, annars ber du mig klicka på Create PR. Skriv pull requestens titel och beskrivning på svenska, säg vad som ändras för spelaren och att det är Åsa som bett om det. Gösta granskar innan något kommer med i spelet.
8. Om granskningen eller Gösta hittar något att rätta, förklara vad det betyder och fixa det i samma gren.

Min idé:
[Skriv din idé här, till exempel: "Jag vill att det står en röd jordkällare bakom ladugården" eller "Jag vill ha ett minispel där älgen plockar lingon".]
```

## Om något krånglar

- **Spelet syns inte i listan när du väljer projekt:** Kolla att du har tackat ja till Göstas inbjudan (steg 3 i del 1), och ladda om sidan.
- **Claude säger att den inte får skicka upp (pusha) ändringen:** Inbjudan är troligen inte accepterad än. Säg till Gösta.
- **Du vill se ändringen innan den är med i spelet:** Fråga Gösta. Det som kommer in i spelet syns på den vanliga spelsidan när han har godkänt det.
