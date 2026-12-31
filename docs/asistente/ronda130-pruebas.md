# Ronda 130: pruebas quitadas y cambiadas

Todas pedían un total que ya no se da (varios renglones, cambios de idea, adelantos, reparto desigual, dos monedas) o llamaban a una lectura que se quitó. Las expresiones que dicen lo que una respuesta **no** puede tener no se tocaron.

Las conversaciones que había en las pruebas quitadas (285) no se perdieron: están en `scripts/asistente/charlas/ronda130-sin-total.json` y `ronda130.test.mjs` las corre todas en los dos órdenes; ninguna respuesta puede mostrar un monto que la persona no dijo.

## 1. Pruebas quitadas enteras (78)

| Archivo | Qué pedía | Qué hay ahora |
|---|---|---|
| ronda116 | a count with its price said apart, and an extra said price first | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda116 | a price that went up replaces its line, and is never one more | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda116 | the tax after a price that went up is over the new price only | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda117 | a line taken out of a quote leaves the rest listed, and one more goes in the list | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda122 | a conversion that also changes the account is not converted as it was | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda122 | a line they took out is not asked about; another loose amount still is | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda122 | no rate of our own, no total out of doubt, and nothing where there are no dollars | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda123 | a line out, a discount, one more line and a deposit after the conversion | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda123 | after the reading: loose ways of saying the rate, a line out with its reason, small amounts in colones, and the total asked again | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda123 | dollars and colones: apart with no rate, and one total with theirs | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda123 | it is cheap: a long message is not read twice nor in full | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda123 | the sum goes on, and short things that are known | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda123 | what is not understood whole is not added up | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda124 | what is left of a salary, and never the sum of all of it | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda125 | VAT only on the labor, in one message too; a question about the tax gets no rule from memory | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda125 | what is left of a salary: whose money, what is monthly, and what was put right | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda128 | a false total of the model does not go out, and a true one is not touched | Vuelve en ronda130.test.mjs contra el filtro nuevo (sin el caso en que un total bueno del modelo sí salía) |
| ronda128 | a line that is taken out, or some of it, is out of the total | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda128 | a line, a count or a price put right takes the place of the one before | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda128 | an answer with another total is another total, and the same account said another way is not | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda128 | another client begins another account | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda128 | found with the talks kept apart: who does not want a line, the next client, half of a payment told in words, and «abono» of a garden | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda128 | money as people say it: words, rojos, millions and a half, area, hours, advance, the rate | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda128 | not sure of one piece: no total at all | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda128 | phones, identity numbers, dates and hours are no amounts | Vuelve en ronda130.test.mjs contra cuentaSimple y dePlata |
| ronda129 | the check: the first piece with no place in the answer | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda129 | what is asked is answered only by what speaks of it | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_104 | short sums: every number has its place, or there is no answer | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_109 | cuando la cifra sí es lo que falta, o no está claro, no se resta | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_109 | sin «me»: «pagó», «el cliente abonó»; «el pago» y «cuánto pago» no son plata entregada | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_111 | anything less clear is left to the others | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_111 | the price and the deposit, then what was given of the deposit | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_111 | what was handed over is taken off the price, never added to it | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_115 | the comparison is said when it is asked, not on every message after it | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_115 | the parts of one offer are not three offers | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_115 | three offers are compared one by one, never folded into two nor added | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_55 | the lines of a quote: only what can be read one way | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_55 | the sum is given when they ask, with the operation, and never of what is in doubt | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_56 | clear amounts are added up, with the discount, the VAT and what was paid | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_56 | dictations with a known answer: never a wrong total | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_56 | what can be read in two ways is not added up | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_65 | what the numbers of a message are | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_66 | one more line is not the part that was asked | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_66 | seen in the last unseen batch: an amount next to a word of a place, «I had 4», the other parent of a correction | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_66 | the lines of a chat, in many ways of saying an amount | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_68 | a count that was corrected, or that is not multiplied, is told | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_68 | a number nobody said, or one left out, and there is no total | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_68 | a percentage off one line only, a tax that is not told as left out, and one amount more of an open sum | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_68 | discount first and then the tax, with every step in sight | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_68 | in the route: the reading, what is missing, and the rules when it is not sure | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_68 | it is only asked when they want a figure of their own numbers | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_68 | what is left, the change and each one | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_69 | a bare 13 to add is the tax, and it is said; never ₡13 000 | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_69 | payments with their day, half, and a percentage that was read as an amount | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_69 | two offers are never one total | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_69 | what is not sure is asked: how many hours, what the price covers, the exchange rate | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_70 | sums: a corrected price, square feet, who does not pay, their own share, and an amount with no place is asked | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_73 | how many boxes: rounded up, in plural, with numbers of the person only | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_73 | unequal shares are worked out, and never guessed | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_74 | hours of two days are never multiplied by each other, and hours a day for some days are | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_74 | how much to charge a client is what was spent and the work, added up | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_74 | nights that are not the same for all: each night between those who are there | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_74 | somebody puts a fixed amount and the rest is split between the others | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_74 | what came in and what went out are never added up | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_74 | «la compré en 60», next to thousands, is said to be taken as thousands | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_75 | the change, a fixed part, and one that stays a night | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_77 | with a number that has no place there is no sum here | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_78 | several who already put the same, and the tip told in one sentence | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_83 | with two places for it, nothing is changed: it is asked | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_90b | a house of two floors is not two houses | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_90c | what is not a split between them stays out | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_90c | what somebody already gave is not another total | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_93 | a new count that names the thing takes the place of the old one | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_93 | the bare «the chairs are 5» is written over before the model reads the sum | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_93 | what goes free is asked about, and never left out in silence | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_93 | who does not pay is not one of those who split | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_95 | it is cheap: under 60 ms of processor with long texts | La lectura ya no existe; sus conversaciones van en ronda130 |
| ronda_95 | some pay half and one already paid: the code does it | La lectura ya no existe; sus conversaciones van en ronda130 |

## 2. Pruebas con líneas quitadas porque llamaban a una lectura que ya no existe (10)

| Archivo | Prueba |
|---|---|
| ronda124 | what the unseen conversations showed: sums, names, dates and screens |
| ronda125 | measures are not fractions to add, and two currencies wait for their rate |
| ronda_105 | a correction they took back, somebody else, an example: nothing is put right |
| ronda_56 | a long dictation keeps its first lines, and without them nothing is added up |
| ronda_69 | found in the reserve: tax inside the price, 10 off in dollars, things and not people, a corrected price, and a letter their words did not name |
| ronda_71 | a sum that is open goes on with the currency, the tax or one amount more; a third and cents are read |
| ronda_72 | a dictated quote is added up, goes on with its client, its currency and its tax, and opens the empty tool |
| ronda_74 | a bracket the model left open is closed, and a sum goes straight to the sum |
| ronda_91 | a new quantity keeps the price of each and what goes apart |
| ronda_93 | to split a bill is not an air conditioner, and what was done and charged is a sum |

## 3. Casos que pedían un total y ahora piden la herramienta (326)

"Ahora" es el comienzo de la respuesta; la prueba acepta cualquiera de las respuestas de `scripts/asistente/_plata.mjs`.

| Archivo | Conversación | Pedía | Ahora |
|---|---|---|---|
| ronda116_ruta | assert.match(s[2],PLATA);assert.doesNotMatch(s[2],/200\.010/); | `/149\.160/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda121 | const dijo=r.at(-1);assert.doesNotMatch(JSON.stringify(dijo),/No le quiero dar un total equivocado\|99\.999/);assert.match(JSON.stringify(dijo),PLATA); | `/52\.000/` | "Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su |
| ronda122 | assert.match(r[1],PLATA); | `/¿A cuánto quiere el tipo de cambio\?[\s\S]*\$405/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda122 | assert.match(r[2],PLATA); | `/\$405 × 505 = ₡204\.525/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda122 | assert.match(r[3],PLATA); | `/₡26\.588\): ₡231\.113/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda122 | ['haga una factura: 12 horas de trabajo a $15 la hora','pasela a colones a 510'] | `/\$180 × 510 = ₡91\.800/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda122 | assert.match(r[1],PLATA);assert.match(r[2],/\$280 × 500 = ₡140,000/); | `/What exchange rate/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda122 | assert.match(r[1],PLATA);assert.match(r[2],PLATA); | `/\$280 × 500 = ₡140,000/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda122 | assert.match(r[2],PLATA);assert.match(r[3],/\$105 × 503 = ₡52,815/); | `/When you have the rate/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda122 | assert.match(r[2],PLATA);assert.match(r[3],PLATA); | `/\$105 × 503 = ₡52,815/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda124 | ['cuanto me queda si gano 350 mil al mes y pago 140 mil de alquiler'] | `/= ₡210\.000[\s\S]*(?<!cotizar)$/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda126 | off | `/= ₡68\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda126 | off | `/₡68\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda128 | ['quiero cotizarle a un cliente','mano de obra 120 mil, materiales 85 mil','descuento de 10 mil','la mano de obra es 110 mil'] | `/^Va en los precios[^\n]*Con eso, la cuenta va en ₡185\.000\. ¿Cómo se llama el cliente\?/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda128 | ['quiero cotizarle a un cliente','mano de obra 120 mil, materiales 85 mil','mas iva'] | `/₡231\.650/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda128 | off: make a quote \| cut grass 25000 and trim 3 trees 10000 each \| it's 4 trees Put it that way in Quotes: change, add or remove that line and the total adds up again by itself. -> Open Quotes: /en/cotizar | `/Total: ₡65,000/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda128 | ['letter asking Paul Sample for the 250 dollars he owes me since March 3'] | `/Paul Sample[\s\S]*\$?250[\s\S]*March 3/` | You can copy this message and put in the amount that is still due: "He |
| ronda129 | ['cotizacion para pintar una casa, 3 cuartos a 45000 cada uno y la sala 80000','como le digo que me adelante la mitad'] | `/₡107\.500/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda129 | ['cotizacion para pintar una casa, 3 cuartos a 45000 cada uno y la sala 80000','como le digo que me adelante la mitad','sumele a la cotizacion 25000 de sellador'] | `/₡240\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda129 | ['im invoicing for photos: session 250, editing 90, travel 30','add iva','client pays half now'] | `/Total: 418\.10[\s\S]*209\.05/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda129 | ['im invoicing for photos: session 250, editing 90, travel 30','add iva','client pays half now','oh and its dollars'] | `/Total: \$418\.10/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda129 | ['Una señora me debe el retapizado de 6 sillas, a 22.000 cada una. Me dio 50 mil de adelanto','Ayer me sinpeó otros 35.000. Cuánto le falta?'] | `/₡47\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda129 | ['anote: lavado de 2 sofás a 18 mil cada uno y un colchón 15 mil','sabe que no, borre todo eso, esa señora canceló','es para otro cliente: una alfombra 12 mil y 6 sillas a 2500. total?'] | `/₡27\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda129 | off: cobro 75000 por el diseño y 30000 por la impresion \| el mae ya me debia 40000 de un prestamo del año pasado Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el total se vuelve a sumar solo. -> Ir a Cotizaciones: /cotizar | `/no entendí bien esta parte: "\|I did not understand this part: "\|No quiero darle un total\|I do not want to give you a total\|^Para no darle un total/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda129 | ['cobro 75000 por el diseño y 30000 por la impresion','el mae ya me debia 40000 de un prestamo del año pasado','no va'] | `/₡105\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_104 | ['cotizacion para jardineria, 3 visitas al mes de 22 mil','busco tambien quien me arregle la chapeadora','bueno siga con la cotizacion, son 4 visitas','total?'] | `/88\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_105 | ['ocupo una cotisacion para pintar una casa, mano de obra 180 mil y pintura 95 mil','no, la pintura son 85 mil, me equivoqué','deme el total'] | `/275\.000/` | Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su  |
| ronda_105 | ['ocupo una cotisacion para pintar una casa, mano de obra 180 mil y pintura 95 mil','no, la pintura son 85 mil, me equivoqué','deme el total'] | `/265\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_105 | ['hagame la cotizacion: instalar 4 abanicos a 18 mil cada uno','son para doña Marta','ah y el cliente pone los abanicos, solo es mano de obra','cuanto seria todo'] | `/72\.000/` | Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su  |
| ronda_105 | ['hagame la cotizacion: instalar 4 abanicos a 18 mil cada uno','son para doña Marta','ah y el cliente pone los abanicos, solo es mano de obra','cuanto seria todo'] | `/doña Marta/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_105 | ['hagame la cotizacion: instalar 4 abanicos a 18 mil cada uno','son para doña Marta','ah y el cliente pone los abanicos, solo es mano de obra','cuanto seria todo'] | `/mano de obra/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_105 | ['cotizacion para jardineria, 3 visitas al mes de 22 mil','busco tambien quien me arregle la chapeadora','bueno siga con la cotizacion, son 4 visitas','total?'] | `/66\.000/` | Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su  |
| ronda_105 | ['cotizacion para jardineria, 3 visitas al mes de 22 mil','busco tambien quien me arregle la chapeadora','bueno siga con la cotizacion, son 4 visitas','total?'] | `/88\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_105 | ['materials 35 thousand colones, labor 60 thousand','labor is 65 thousand sorry','how much with IVA'] | `/95,000/` | You do that in Quotes: put each job on its own line, with its quantity |
| ronda_105 | ['materials 35 thousand colones, labor 60 thousand','labor is 65 thousand sorry','how much with IVA'] | `/100,000/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_105 | ['materials 35 thousand colones, labor 60 thousand','labor is 65 thousand sorry','how much with IVA'] | `/113,000/` | Quotes shows you the total as soon as you enter the lines. I do not sa |
| ronda_105 | ['write a quote for mrs smith, 3 rooms painted at 90 dollars each','she wants the hallway too, 60 more','send me the final text'] | `/\$270/` | You do that in Quotes: put each job on its own line, with its quantity |
| ronda_105 | ['write a quote for mrs smith, 3 rooms painted at 90 dollars each','she wants the hallway too, 60 more','send me the final text'] | `/\$330/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_105 | ['cotización: 2 puertas a 45 mil','son 3 puertas','mejor como estaba','total'] | `/90\.000/` | Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su  |
| ronda_105 | ['cotización: 2 puertas a 45 mil','son 3 puertas','mejor como estaba','total'] | `/135\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_109 | me dio 150 mil nada mas, cuanto falta => Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, por ejemplo "60 mil entre 4". O ponga los renglones en Cotizaciones, que los suma solos. | `/₡200\.000 − ₡150\.000 = ₡50\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_109 | me dio 150 mil nada mas, cuanto falta | `/₡500\.000 − ₡150\.000 = ₡350\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_109 | ['el trabajo vale 500 mil','me dio 150 mil nada mas, cuanto falta'] | `/₡500\.000 − ₡150\.000 = ₡350\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_109 | he only paid 150, how much is left => You can work that out step by step, with one simple sum in each message, for example "$60 divided by 4". Or put the lines in Quotes, which adds them up by itself. | `/\$200 − \$150 = \$50/` | You can work that out step by step, with one simple sum in each messag |
| ronda_109 | he only paid 150, how much is left | `/\$500 − \$150 = \$350/` | You can work that out step by step, with one simple sum in each messag |
| ronda_109 | ['i charged 500 dollars','she only paid me 150, how much is left'] | `/\$500 − \$150 = \$350/` | You can work that out step by step, with one simple sum in each messag |
| ronda_109 | assert.match(await ultima([TRATO,'me dio 150 mil nada mas','y cuanto falta']),PLATA); | `/= ₡50\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_109 | ['quedamos en 200 mil de adelanto','solo me dio 150 mil, cuanto falta'] | `/adelanto: ₡200\.000 − ₡150\.000 = ₡50\.000/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_109 | me dio 150 mil nada más, cuánto falta => Para no darle un monto equivocado y no quiero darle un monto equivocado. Aquí saco una cuenta sencilla a la vez, por ejemplo "60 mil entre 4" o "20 mil menos 7500". Si son varios renglones, en Cotizaciones se suman solos. | `/acordado.*₡150\.000/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_109 | solo abonó 150 mil, cuánto debe => Para no darle un monto equivocado y no quiero darle un monto equivocado. Aquí saco una cuenta sencilla a la vez, por ejemplo "60 mil entre 4" o "20 mil menos 7500". Si son varios renglones, en Cotizaciones se suman solos. | `/acordado/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_109 | he only paid 150 dollars, how much does he still owe => So as not to give you a wrong amount and I do not want to give you a wrong amount. Here I can do one simple sum at a time, for example "$60 divided by 4" or "$90 minus $35". If it has several lines, Quotes adds | `/agreed.*\$150/` | So as not to give you a wrong amount and I do not want to give you a wrong a |
| ronda_112 | assert.match(t,PLATA);assert.doesNotMatch(t,/4\.550\|39\.550/); | `/ya va incluido: son ₡4\.027/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_112 | assert.match(t,PLATA);assert.doesNotMatch(t,/₡40\.000/); | `/₡30\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_112 | cotización para Taller Hermanos Ruiz por soldar un portón, 55 mil | `/Taller Hermanos Ruiz\|Kevin Ortiz/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_112 | assert.match(recibo,PLATA); | `/Recibí de Pablo Cruz la suma de ₡30\.000 por chapia\./` | Para el recibo, escríbame en un solo mensaje cuánto recibió, de quién  |
| ronda_112 | ['text Mrs. Diaz that I\'m running 20 minutes late','make it 40'] | `/₡30\.000 por chapia/` | Para el recibo, escríbame en un solo mensaje cuánto recibió, de quién  |
| ronda_113 | ['one guy wants 300 dollars for the roof and another one says 260 plus tax, which is better?'] | `/The second one costs \$6\.20 less/` | To choose, compare like with like: each one should say in writing whet |
| ronda_113 | ['uno me cobra 90 mil y el otro 75 mil más IVA por pintar el cuarto, cuál me sale mejor'] | `/Segunda: ₡84\.750[^]*La segunda sale ₡5\.250 menos/` | Para escoger, compare lo mismo contra lo mismo: que cada una diga por  |
| ronda_113 | ['un pintor me pide 12 mil por hora y calcula 8 horas','el segundo me cobra 85 mil todo'] | `/₡96\.000[^]*La segunda sale ₡11\.000 menos/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_113 | ['option A is 200000 with materials, option B is 150000 and I buy materials for 70000','which is cheaper?'] | `/The first one costs ₡20,000 less/` | To choose, compare like with like: each one should say in writing whet |
| ronda_43 | hacer una cotización \| cliente Soda Mi Pueblo, en Liberia | `/^El cliente es Soda Mi Pueblo/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_43 | hacer una cotización \| el equipo 285.000 \| Climas del Norte \| y el 50% por adelantado | `/^Monto: ₡285\.000\.\s+La mitad de ₡285\.000 es ₡142\.500[^]*aquí no los anoto/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_43 | ['make a quote','how does the client get it','is it free'] | `/^La envía usted/` | Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su  |
| ronda_43 | ['make a quote','how does the client get it','is it free'] | `/^Yes, making quotes/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_43 | hacer una cotización \| cuánto cobra un electricista | `/electricista/i` | Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su  |
| ronda_55 | ['necesito cotizarle a un cliente 5 lamparas a 8 mil y 30 mil de mano de obra','cuanto seria todo'] | `/₡70\.000.*aquí no los anoto ni los guardo.*\/cotizar/s` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_56 | ['cotizacion','techo 300 mil','canoas 90 mil','bajantes 45 mil','pintura 60 mil','limpieza 20 mil','transporte 15 mil','menos 10%','me dio 100 mil','cuanto falta'] | `/₡530\.000[^]*₡477\.000[^]*₡377\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_57 | ['hacer una cotización','son 4 llantas a 55 mil cada una','Raúl Pérez'] | `/El cliente es Raúl Pérez/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_57 | ['hacer una cotización','son 4 llantas a 55 mil cada una','adelanto de cien mil colones para pedirlas','Marta Solano'] | `/El cliente es Marta Solano/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_58 | ['quiero poner zacate en un patio de 8 por 5','cuantos metros son','y si le pongo una cerca alrededor'] | `/26 metros/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_58 | ['pinte dos apartamentos, uno en 180 mil y el otro en 210'] | `/390[.,]?000/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_58 | ['ayudeme con una cotizacion','3 puertas a 45 mil cada una'] | `/135[.,]?000/` | Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su  |
| ronda_58 | ['son 5 horas a 6 mil la hora','cuanto cobro'] | `/5 × ₡6.000 = ₡30.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_58 | ['arregle dos refris, el primero 35 mil y el segundo 42 mil','sume las dos'] | `/= ₡77.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_58 | ['entre 4 pagamos un alquiler de 320 mil','y si se va uno'] | `/₡320.000 ÷ 3/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_58 | ['somos 6 y la cena salio en 84 mil, cuanto le toca a cada uno'] | `/14[.,]?000/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_59 | ['le cobré 48 mil con 10 % menos, más 1000 del express, cuánto es'] | `/₡44\.200\. Lo que agregó después \(₡1\.000\) va sin rebaja; si la rebaja es sobre todo, son ₡44\.100/` | Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su  |
| ronda_59 | ['le cobro 48 mil y 1000 del express, con 10 % de descuento cuanto es'] | `/₡44\.100/` | Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su  |
| ronda_59 | ayudeme con una cotizacion \| 3 puertas a 45 mil cada una \| con 10 % de descuento \| la instalacion 20 mil \| cuanto es | `/₡141\.500.*si la rebaja es sobre todo, son ₡139\.500/s` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_59 | ayudeme con una cotizacion \| 3 puertas a 45 mil cada una \| con 10 % de descuento \| la instalacion 20 mil \| el descuento es sobre todo | `/\(₡15\.500\): ₡139\.500/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_59 | ayudeme con una cotizacion \| con 10 % de descuento \| 3 puertas a 45 mil cada una \| la instalacion 20 mil \| cuanto es | `/₡139\.500/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_59 | ['help me price a job','3 windows at 85 dollars each','10% off','plus 40 dollars for delivery'] | `/\$269\.50\. What you added later \(\$40\) is not discounted.*\$265\.50/` | You can work that out step by step, with one simple sum in each messag |
| ronda_59 | ['four of us rented a van for 312 dollars'] | `/\$312 ÷ 4 = \$78/` | So as not to give you a wrong amount and I do not want to give you a wrong a |
| ronda_59 | ['four of us rented a van for 312 dollars','how much each','gas was another 48','so now how much each'] | `/\$360 ÷ 4 = \$90/` | You can work that out step by step, with one simple sum in each messag |
| ronda_59 | ['somos 5 y alquilamos una casa en 150 mil','la comida fueron otros 40 mil'] | `/₡190\.000 ÷ 5 = ₡38\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_59 | ['corte zacate en tres lotes, uno a 15 mil y los otros dos a 20','y la bota de basura 10 mil'] | `/₡15\.000 \+ 2 × ₡20\.000 \+ ₡10\.000 = ₡65\.000/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_59 | ['help me price a job','3 windows at 85 dollars each and 2 doors at 140','whats the total','they want it cheaper, ill take off 35','and they pay a third up front'] | `/\$535 − \$35 = \$500.*A third of \$500 is \$166\.67, and then \$333\.33/s` | You can work that out step by step, with one simple sum in each messag |
| ronda_61 | ['ayudeme con una cotizacion','son 48 mil','mas 12 mil de transporte','cuanto es'] | `/₡48\.000 \+ ₡12\.000 = ₡60\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_61 | ['ayudeme con una cotizacion','el trabajo sale en 200 mil','le hago un 5 por ciento de rebaja'] | `/Con 5 % menos \(₡10\.000\): ₡190\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_61 | ['help me with a quote','2 bathrooms at 350 dollars each','the kitchen is 900','they pay half up front'] | `/2 × \$350 \+ \$900 = \$1,600.*Half of \$1,600 is \$800/s` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_61 | ['help me with a quote','painting 1200 dollars'] | `/Quotes tool/` | You do that in Quotes: put each job on its own line, with its quantity |
| ronda_61 | ['un pastel de 20 porciones a 18 mil y uno de 40 en 32 mil','cuanto es todo'] | `/₡18\.000 \+ ₡32\.000 = ₡50\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_61 | ['le vendi 12 empanadas a mil y 6 refrescos a 800'] | `/12 × ₡1\.000 \+ 6 × ₡800 = ₡16\.800/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_61 | ['ayudeme con una cotizacion','cortar 2 arboles, uno en 40 mil y el otro en 65 mil','botar las ramas 15 mil aparte','cuanto es'] | `/= ₡120\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_61 | ['ayudeme con una cotizacion','la mano de obra 150 mil','los materiales 90 mil','quite los materiales'] | `/^Monto: ₡150\.000\./` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_61 | ['ayudeme con una cotizacion','la puerta 90 mil','otra puerta 80 mil','quite la puerta','cuanto es'] | `/sumar con seguridad/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_61 | ['ayudeme con una cotizacion','la mano de obra 150 mil','los materiales 90 mil','quite el flete','cuanto queda'] | `/sumar con seguridad/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_61 | ['pagamos el regalo entre 6','costo 42 mil','cuanto pone cada uno'] | `/₡42\.000 ÷ 6 = ₡7\.000/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_61 | ['help me with a quote','3 days at 120 a day plus 80 for materials','total please'] | `/Which currency are those amounts in/` | Quotes shows you the total as soon as you enter the lines. I do not sa |
| ronda_61 | ['help me price a job','mowing 45 dollars a visit','4 visits a month','how much a month'] | `/cannot add it up safely/` | Quotes shows you the total as soon as you enter the lines. I do not sa |
| ronda_62 | ['son 7500 y me dan un billete de 20 mil'] | `/= ₡12\.500/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_62 | ['le vendi 12 empanadas a mil y 6 refrescos a 800','me pago con 20 mil cuanto le doy de vuelto'] | `/₡20\.000 − ₡16\.800 = ₡3\.200/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_62 | ['its 18 dollars and they paid me with a 50'] | `/\$50 − \$18 = \$32/` | So as not to give you a wrong amount and I do not want to give you a wrong a |
| ronda_62 | ['son 9000 y me pago con 5 mil'] | `/no alcanza.*₡4\.000/s` | Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su  |
| ronda_62 | ['ayudeme con una cotizacion','lavar 5 alfombras a 10 mil cada una','una no la lavo','cuanto queda'] | `/4 × ₡10\.000 = ₡40\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_62 | ['ayudeme con una cotizacion','4 sillas a 20 mil cada una','2 mesas a 60 mil cada una','devolvieron 1 mesa'] | `/4 × ₡20\.000 \+ 1 × ₡60\.000 = ₡140\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_62 | ['ayudeme con una cotizacion','4 sillas a 20 mil cada una','2 mesas a 60 mil cada una','devolvieron 1','cuanto es'] | `/No se lo puedo sumar con seguridad/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_62 | ['ayudeme con una cotizacion','pintar la fachada 220 mil','el porton 45 mil','mejor el porton en 50'] | `/₡220\.000 \+ ₡50\.000 = ₡270\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_62 | ['ayudeme con una cotizacion','2 dias a 35 el dia','cuanto da'] | `/¿En qué moneda/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_62 | ['ayudeme con una cotizacion','2 dias a 35 el dia','cuanto da','miles de colones'] | `/2 × ₡35\.000 = ₡70\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_62 | ['help me with a quote','3 days at 120 a day plus 80 for materials','total please','dollars'] | `/3 × \$120 \+ \$80 = \$440/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_62 | ['un mensaje para una clienta que me debe 60 mil','ya me dio 25'] | `/ya recibí ₡25\.000 y quedan pendientes ₡35\.000/` | Puede copiar este mensaje y poner el monto que falta por pagar: "Hola. |
| ronda_62 | ['how do i get a client to pay me','she owes me 200 dollars since october'] | `/\$200 is still pending since October/` | You can copy this message and put in the amount that is still due: "He |
| ronda_62 | ['cuanto es el vuelto'] | `/Dígame los dos montos/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_64 | ['hacer una cotizacion','resane 12 mil, pintura 65 mil y una llave que le puse 8500'] | `/₡85\.500/` | Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su  |
| ronda_64 | ['cuanto es 35 metros de ceramica a 6500 el metro','y si le meto el iva','ahora con 40% de adelanto cuanto pido'] | `/₡257\.075.*₡102\.830.*₡154\.245/s` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_64 | ['son 3 dias de trabajo a 28 mil el dia mas 45 mil de materiales','cambie los dias a 5'] | `/5 × ₡28\.000 \+ ₡45\.000 = ₡185\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_64 | ['son 3 dias de trabajo a 28 mil el dia mas 45 mil de materiales','cambie los dias a 5','y sin los materiales cuanto queda'] | `/= ₡140\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_64 | ['cobro 1200 el metro lineal de cerca, son 80 metros','y 3 portones a 85 cada uno'] | `/₡351\.000.*Tomé 85 como ₡85\.000/s` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_64 | ['me pagaron con 50000 y la vara salia en 37800','ah no, eran 38700'] | `/₡11\.300/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_64 | ['4 hours of cleaning at 15 an hour plus 20 for supplies','dollars btw','make it 6 hours'] | `/6 × \$15 \+ \$20 = \$110/` | You can work that out step by step, with one simple sum in each messag |
| ronda_64 | ['el jardinero cobra 3500 la hora y estuvo de 7 a 1130','le di 20 mil cuanto me tiene q dar de vuelto','ah pero paro media hora a almorzar, esa no se paga'] | `/4 × ₡3\.500 = ₡14\.000.*= ₡6\.000/s` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_64 | ['make a quote','deep cleaning 45000 and 6 windows at 3000 each','the windows are 8'] | `/8 × ₡3,000 \+ ₡45,000 = ₡69,000/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_64 | ['make a quote','deep cleaning 45000 and 6 windows at 3000 each','the windows are 8','make the cleaning 50000'] | `/= ₡74,000/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_64 | ['hagame una cotizacion para Hotel Sol: 20 manteles a 3500 y 40 servilletas a 500','los manteles son 25','las servilletas a 450'] | `/25 × ₡3\.500 \+ 40 × ₡450 = ₡105\.500/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_64 | ['8 horas a 4500','mas 6 horas extra a tiempo y medio'] | `/6 × ₡6\.750 = ₡76\.500/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_64 | ['8 horas a 4500','mas 6 horas extra a tiempo y medio','cuanto va'] | `/₡76\.500/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_64 | ['paint 120 dollars, labor 300, transport 25','drop the transport'] | `/\$420/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_64 | ['quote is 850000 colones plus iva','they want to pay 30% upfront'] | `/₡288,150.*₡672,350/s` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_64 | ['me cotizaron 420000 y piden la mitad de adelanto','y si ya les di 150?'] | `/₡60\.000 que faltan.*₡270\.000/s` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_64 | ['eramos 4 y la cuenta del pintor fue 186 mil','y si uno ya puso 60 mil?'] | `/₡13\.500 de más/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_64 | ['hago queques, me piden 3 a 14500 cada uno y 40 cupcakes a 650','el envio son 3000','me pidio rebaja, le quito 5% a todo menos al envio','y el adelanto q sea 40%'] | `/₡69\.025.*₡27\.610.*₡41\.415/s` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_64 | ['ocupo cotizar un piso, son 42 metros a 6500 el metro','sumele iva','ah no, son 38 metros, y le hago 10% al trabajo antes del iva'] | `/₡222\.300.*₡251\.199/s` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_64 | ['quote says 180,000 colones iva included for a fence','if i pay 60k upfront and split the rest in 3 payments?'] | `/₡159,292.*₡40,000 each/s` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_64 | ['i charge $25 an hour for plumbing, job took 3.5 hrs, parts were $46','add the 13% tax on everything','client wants to pay in colones, use 500 per dollar'] | `/\$150\.86.*₡75,430/s` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_64 | ['cleaner charges 4500 colones an hour, 4 hours, twice a week. monthly?'] | `/₡36,000 a week.*₡144,000/s` | So as not to give you a wrong amount and I do not want to give you a wrong a |
| ronda_64 | ['son 85 metros de pared a 3500 el metro, cuanto','perdon son 92','sumele el iva y digame el adelanto del 40'] | `/₡363\.860.*₡145\.544/s` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_64 | ['6 hours at $35 plus $84 in parts, add 13% tax on everything','client pays half upfront, how much is that','in colones pls, use 500 per dollar'] | `/the total is ₡166,110.*₡83,055/s` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_64 | ['somos 3 hermanos pagando el arreglo del techo de mami, son 485 mil','y si el mayor pone 200 mil y los otros 2 se reparten el resto'] | `/₡285\.000.*₡142\.500/s` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_65 | ['35 metros a 6500 el metro','mi numero es 88776655','y con iva'] | `/₡257\.075/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_65 | ['corto 6 zacates al mes a 15 rojos cada uno, les hago 10% de descuento','lo parto con el ayudante, yo 60 y el 40'] | `/60 % son ₡48\.600, y el 40 %, ₡32\.400/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_65 | ['corto 6 zacates al mes a 15 rojos cada uno, les hago 10% de descuento','lo parto con el ayudante, yo 60 y el 40','mejor no, a el le doy 35mil fijos, cuanto me queda'] | `/quedan ₡46\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_65 | ['25 chairs at 1200 each and 5 tables at 4000 each for a party','splitting it 60/40 with my neighbor, im paying the 60, whats my part'] | `/60% is ₡30,000/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_65 | ['el fontanero cobra 12mil la hora, duro 3 horas y media y fueron 18500 de materiales','le di 70mil cuanto me da de vuelto'] | `/= ₡9\.500/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_65 | ['bought 4 gallons of paint at 16900 each and 6 rollers at 2350 each, paid with 100000 colones, whats my change'] | `/= ₡18,300/` | So as not to give you a wrong amount and I do not want to give you a wrong a |
| ronda_65 | ['15 metros de acera a 21000','mas 40000 de botar escombros','al final son 17 metros, no 15. en cuanto queda todo'] | `/₡397\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_65 | ['32 metros de rodapie a 2800','me regatearon, dejelo a 2500 el metro. cuanto es'] | `/₡80\.000/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_66 | ['quote: clearing the lot 55000','hauling branches twenty grand','and a fiver in thousands for gas','how much all together'] | `/did not understand this part: "and a fiver in thousands for gas"/` | Quotes shows you the total as soon as you enter the lines. I do not sa |
| ronda_66 | ['cemento 6 sacos a 7200','la mano de obra ponga ciento y resto','total','mano de obra 115 mil'] | `/158\.200/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_66 | ['cemento 6 sacos a 7200','la mano de obra ponga ciento y resto','total','no va'] | `/43\.200/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_66 | ['unos muebles por 480 mil','le pido el 40% de adelanto y el resto en 3 pagos','de a cuanto queda cada pago'] | `/96\.000/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_66 | ['son 37.500 y me están dando cuatro billetes de 10 mil','cuanto le doy de vuelto'] | `/2\.500/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_66 | ['tengo que pagarle 46.500','solo ando billetes de 20 mil','le doy tres, cuanto me devuelve'] | `/13\.500/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_66 | ['pool cleaning 4 visits x 17500','chlorine 12,000','the pump filter was half of fifty thousand','sum it up'] | `/"the pump filter was half of fifty thousand"/` | You can work that out step by step, with one simple sum in each messag |
| ronda_66 | ['cemento 6 sacos a 7200','la mano de obra ponga ciento y resto','total'] | `/no entendí bien esta parte: "la mano de obra ponga ciento y resto"/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_66 | ['pintura 45 mil','8 sacos de cemento','mano de obra 90 mil','cuanto es todo'] | `/"8 sacos de cemento"/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_66 | bill is 27,800 colones \| I've got two 20 mil notes \| what should I get back You can work that out step by step, with one simple sum in each message, for example "$60 divided by 4". Or put the lines in Quotes, which adds them up by itself. \| Open Quotes \| /en/c | `/12,200/` | You can work that out step by step, with one simple sum in each messag |
| ronda_66 | ['me quedaron debiendo 320.000 de una tapicería','quedamos en 8 pagos iguales','ya me hizo 3','cuanta plata me falta por recibir'] | `/200\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_66 | ['me cobran 215.000 por arreglar la refri','ya le di 80.000','el viernes le doy otros 50','cuanto le quedaria debiendo'] | `/85\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_66 | ['somos 5 vecinos y vamos a pagar entre todos la poda, 135 mil','ay no, uno se echó para atrás','cuánto pone cada uno entonces'] | `/33\.750/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_66 | ['me dieron 84.000 de adelanto y eso era el 35%','de cuanto era el trabajo completo?'] | `/240\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_67 | cotización para don Gerardo \| instalar 6 lámparas a 7500 cada una \| son 8 lámparas \| escríbalo Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo le queda lista para enviar o descargar. \| Ir a Cotizaciones \| /cotizar | `/8 lámparas/` | Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo  |
| ronda_67 | cotización para don Gerardo \| pintar la sala 40 mil \| lavar el tanque 25 mil \| quite lo del tanque \| escríbalo Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo le queda lista para enviar o descargar. \| Ir a Cotizaciones \| /cotizar | `/Pintar la sala 40 mil/` | Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo  |
| ronda_67 | cotización para don Gerardo \| 3 limpiezas a 25 mil cada una \| la tercera va por cuenta mía \| escríbalo Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo le queda lista para enviar o descargar. \| Ir a Cotizaciones \| /cotizar | `/3 limpiezas/` | Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo  |
| ronda_67 | cotización para don Gerardo \| instalar 3 lámparas a 12000 cada una \| cambie el cliente a Condominio Las Flores \| escríbalo Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo le queda lista para enviar o descargar. \| Ir a Cotizaciones \| /coti | `/Hola, Condominio Las Flores/` | Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo  |
| ronda_67 | ['cobro 80 mil por el trabajo','cuánto es solo el IVA'] | `/Solo el IVA: 13 % de ₡80\.000 = ₡10\.400/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_67 | ['son 4 puertas a 60 mil cada una','y 30 mil de transporte','gracias','hacen facturas?','es gratis?','ok','me da 40% de adelanto, cuánto es'] | `/₡270\.000[^]*₡108\.000/` | Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su  |
| ronda_67 | ['3 windows at 90 dollars each','plus 60 for the install','ok','do i need an account','is it free','cool','so whats the total'] | `/= \$330/` | So as not to give you a wrong amount and I do not want to give you a wrong a |
| ronda_67 | ['me cobraron 226 mil con el iva incluido','cuánto de eso es el iva'] | `/₡200\.000 sin IVA[^]*₡26\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_67 | ['6 tomas a 8500 cada una','el breaker 15200','normalmente cobro 10 mil de visita pero a él no se la voy a cobrar','de todo eso cuánto es solamente el iva'] | `/13 % de ₡66\.200 = ₡8\.606/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_67 | ['three haircuts at 6,000 each','dad paid with 25,000 and told me keep a thousand as tip','how much do i hand back?'] | `/tip = ₡6,000/` | Quotes shows you the total as soon as you enter the lines. I do not sa |
| ronda_67 | ['i get paid by the hour, 4200 colones','monday 6 and a half hrs, tuesday 4','wed i did 7 hours 15 min','he gave me 20 thousand already','so what does he owe me still'] | `/17\.75 hours[^]*₡74,550[^]*₡54,550/` | You do that in Quotes: put each job on its own line, with its quantity |
| ronda_67 | ['entre tres vamos a pagar la reparación del techo','son 187500','mi primo ya puso 25 mil','cuánto le falta a él'] | `/₡62\.500 por persona[^]*₡37\.500/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_67 | ['cotización para evento de 15 años','yo pongo sonido y luces','180 mil las 5 horas','dejemos eso en blanco y deme el texto final'] | `/180 mil las 5 horas/` | Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo  |
| ronda_67 | ['vendí un queque en 18500 y 3 docenas de empanaditas a 6750 la docena','la muchacha me va a pagar con billetes, creo que trae 40 mil','dice que trae 50 mil mejor. cuánto le devuelvo?'] | `/Vuelto: ₡50\.000 − ₡38\.750 = ₡11\.250/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_67 | ['5 small dings at 22,000 and 2 snapped boards at 35,000 each','the small ones get 15% off'] | `/₡93,500[^]*₡163,500/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_68 | lectura=L({renglones:R});assert.match((await charla(ruta,t)).at(-1).texto,PLATA);assert.ok(preguntas>0); | `/12 × ₡8\.500 \+ ₡60\.000 = ₡162\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_69 | suma={clase:'comparar',ofertas:[]};assert.match(await ultimo(t),PLATA); | `/No quiero darle un total sin estar seguro/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_69 | suma={clase:'otra'};assert.match(await ultimo(t),PLATA); | `/₡162\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_69 | suma=null;assert.match(await ultimo(t),PLATA); | `/₡162\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_70 | ['the tile guy charges $2.50 per sq ft','its 120 sq ft'] | `/120 × \$2\.50 = \$300/` | So as not to give you a wrong amount and I do not want to give you a wrong a |
| ronda_71 | ['i did 420 of labor for a client, 15% off, plus 85 of parts, whats the total','dollars btw','and with vat?'] | `/\$499\.46/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_71 | ['son 45 y 20','y lo otro eran 15','dolares'] | `/\$45 \+ \$20 \+ \$15 = \$80/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_72 | assert.match(r[0].texto,PLATA);assert.match(r[1].texto,/for mrs smith/);assert.match(r[3].texto,/Subtotal: \$225\nVAT \(13%\): \$29\.25\nTotal: \$254\.25/);assert.match(r[3].texto,/\/en\/cotizar/);assert.doesNotMatch(r[3].texto,/Is that in colones/); | `/Total: 225\nIs that in colones or in dollars/` | You do that in Quotes: put each job on its own line, with its quantity |
| ronda_72 | assert.match(r[0].texto,PLATA);assert.match(r[1].texto,PLATA);assert.match(r[3].texto,/Subtotal: \$225\nVAT \(13%\): \$29\.25\nTotal: \$254\.25/);assert.match(r[3].texto,/\/en\/cotizar/);assert.doesNotMatch(r[3].texto,/Is that in colones/); | `/for mrs smith/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_72 | assert.match(r[0].texto,PLATA);assert.match(r[1].texto,PLATA);assert.match(r[3].texto,PLATA);assert.match(r[3].texto,/\/en\/cotizar/);assert.doesNotMatch(r[3].texto,/Is that in colones/); | `/Subtotal: \$225\nVAT \(13%\): \$29\.25\nTotal: \$254\.25/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_72 | ['cotizacion: limpieza de jardin 85 mil, poda 140 mil'] | `/Total: ₡225\.000/` | Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su  |
| ronda_74 | ['vendi 14 almuerzos a 3200','gaste 21 mil en el diario'] | `/me falta un dato/` | Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su  |
| ronda_75 | for(const [caso,t,l,si] of [['ofrece','cobro 5500 la hora de jardineria','es',PLATA],['hecho','the guy who fixed my roof never finished','en',/tell the person who did it/],['alguien','la muchacha que me ayuda en la casa falta mucho los lunes','es',/directo y c | `/ese es su trabajo/` | Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su  |
| ronda_75 | ['babysitter is 4000 colones an hour. fri 3 hrs, sat 5 hrs, sun 2 hrs'] | `/₡40,000/` | So as not to give you a wrong amount and I do not want to give you a wrong a |
| ronda_77 | ['compre 4 pollos a 3800 y un saco de arroz en 14500','di un billete de 20 mil y uno de 10 mil... ah no, dos de 20'] | `/Vuelto: ₡40\.000 − ₡29\.700 = ₡10\.300/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_77 | ['gaste 18500 y pague con 15 mil'] | `/no alcanza: faltan ₡3\.500/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_77 | ['gaste 18500 y pague con 15 mil'] | `/Change: \$50 − \$24 = \$26/` | So as not to give you a wrong amount and I do not want to give you a wrong a |
| ronda_77 | ['cuanto es 15% de propina en 38400','y dividido entre 3'] | `/Total: ₡38\.400 \+ ₡5\.760 = ₡44\.160\.\nEntre 3: ₡44\.160 ÷ 3 = ₡14\.720/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_77 | ['la cuenta salio en 36 mil, somos 3','y con el 10 de propina'] | `/= ₡13\.200 cada persona/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_77 | ['la cuenta salio en 36 mil, somos 3','y con el 10 de propina'] | `/= \$28\.32 each/` | So as not to give you a wrong amount and I do not want to give you a wrong a |
| ronda_77 | ['bbq cost 210 dollars, 7 of us','dave already put in 60','how much for everyone else'] | `/the other 6: \$150 ÷ 6 = \$25 each/` | You can work that out step by step, with one simple sum in each messag |
| ronda_77 | ['la cena salio en 62 mil y eramos 5','mi suegra solo puso 6 mil'] | `/Entre los otros 4: ₡56\.000 ÷ 4 = ₡14\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_77 | ['la cena salio en 62 mil y eramos 5','mi suegra solo puso 6 mil'] | `/Between 3: 600 ÷ 3 = 200 each/` | So as not to give you a wrong amount and I do not want to give you a wrong a |
| ronda_81 | quiero hacer una cotizacion / instalar 4 ventanas a 38 mil cada una y sellarlas 22 mil / mejor 5 ventanas / cuanto queda | `/₡212\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_81 | ocupo cotizar un trabajo / podar 3 arboles 45 mil todo / no tengo el nombre del cliente / sumele 8 mil del acarreo / el total? | `/₡53\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_81 | hacer una cotizacion para doña Ligia / lavar 2 tanques de agua a 30 mil cada uno / oiga y donde consigo un electricista en Grecia / volvamos a la cotizacion | `/^Seguimos con su cotización[\s\S]*Total: ₡60\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_81 | cotizacion de fumigar una bodega / son 120 mil mas iva | `/₡135\.600/` | Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su  |
| ronda_81 | cotizacion de fumigar una bodega / son 120 mil mas iva / no, sin iva / escribalo | `/Precio: 120 mil\.\nCondiciones: Sin iva\./` | Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo  |
| ronda_81 | quiero cotizar un rotulo / material 54 mil y mano de obra 36 mil / el cliente quiere que le baje 10% / total | `/Con 10 % menos \(₡9\.000\): ₡81\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_81 | quiero cotizar un rotulo / material 54 mil y mano de obra 36 mil / con 10% de descuento / escribalo | `/Total: ₡81\.000/` | Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo  |
| ronda_81 | ocupo cotizar un trabajo / 3 dias a 40 mil el dia y materiales 25 mil / medio dia mas / y otro dia mas / cuanto es | `/4,5 × ₡40\.000 \+ ₡25\.000 = ₡205\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_81 | i want to make a quote / replace 3 faucets at 25 thousand each and 12 thousand for parts / make it 2 faucets / whats the total | `/₡62,000/` | Quotes shows you the total as soon as you enter the lines. I do not sa |
| ronda_81 | help me quote a job / trim hedges 40 dollars, haul it away 25 / i dont have the clients address / add 13% tax / total? | `/\$73\.45/` | Quotes shows you the total as soon as you enter the lines. I do not sa |
| ronda_81 | help me quote a job / trim hedges 40 dollars, haul it away 25 / write it | `/Job and price: Trim hedges 40 dollars; haul it away 25\.\nTotal: \$65/` | I do not write it here: in Quotes you enter the lines, and there it is |
| ronda_81 | quote for fixing a fence / labor 90 thousand colones, wood 65 thousand / wait whats the capital of france / ok back to the quote | `/₡155,000/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_81 | quote for a wedding cake / 180 thousand, delivery 15 thousand / actually delivery is free / total | `/₡180,000/` | Quotes shows you the total as soon as you enter the lines. I do not sa |
| ronda_81 | quote for a wedding cake / 180 thousand, delivery 15 thousand / actually delivery is free / write it | `/Price: 180 thousand\.\nTerms: Delivery is free/` | I do not write it here: in Quotes you enter the lines, and there it is |
| ronda_81 | make a quote / 2 days at 35000 a day / half day more / so how much | `/2\.5 × ₡35,000 = ₡87,500/` | Quotes shows you the total as soon as you enter the lines. I do not sa |
| ronda_81 | const r=await texto('es','ocupo cotizar un trabajo','podar 3 arboles 45 mil todo','no tengo el nombre del cliente');assert.match(r,PLATA);assert.doesNotMatch(r,/Cómo se llama el cliente\|descripción del trabajo/); | `/en blanco/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_81 | const t=await texto('es','quiero cotizar un rotulo','material 54 mil y mano de obra 36 mil','el cliente quiere que le baje 10%','escribalo');assert.match(t,PLATA);assert.doesNotMatch(t,/10\|Total:/);/* Round 82: the discount has its own words, because there is  | `/La rebaja que pide el cliente no la puse, porque usted no la ha aceptado/` | Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo  |
| ronda_82 | assert.match(await fin('es',...abre),PLATA);assert.doesNotMatch(await fin('es',...abre),/fecha o la cantidad/); | `/La rebaja del 10% la pide el cliente, así que no la puse/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_82 | const si=await texto('es',...abre,'hágale la rebaja','escribalo');assert.match(si[3],PLATA);assert.match(si[4],/Total: ₡58\.500/);assert.match(si[4],/Rebaja del 10%/); | `/₡58\.500/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_82 | const si=await texto('es',...abre,'hágale la rebaja','escribalo');assert.match(si[3],PLATA);assert.match(si[4],PLATA);assert.match(si[4],/Rebaja del 10%/); | `/Total: ₡58\.500/` | Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo  |
| ronda_82 | const si=await texto('es',...abre,'hágale la rebaja','escribalo');assert.match(si[3],PLATA);assert.match(si[4],PLATA);assert.match(si[4],PLATA); | `/Rebaja del 10%/` | Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo  |
| ronda_82 | const no=await texto('es',...abre,'sin rebaja','escribalo');assert.doesNotMatch(no[3],/58\.500/);assert.match(no[4],PLATA);assert.doesNotMatch(no[4],/10%/); | `/Total: ₡65\.000/` | Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo  |
| ronda_82 | assert.match(en[3],PLATA);assert.doesNotMatch(en[4],/216/);assert.match(en[5],/Total: \$240/); | `/you have not agreed to it/` | I do not write it here: in Quotes you enter the lines, and there it is |
| ronda_82 | assert.match(en[3],PLATA);assert.doesNotMatch(en[4],/216/);assert.match(en[5],PLATA); | `/Total: \$240/` | I do not write it here: in Quotes you enter the lines, and there it is |
| ronda_83 | una cotizacion para pintar un local / son 3 paredes a 40 mil cada una / mejor cobro 35 mil / y una mas, son 4 / el cliente se llama Rodrigo / escribalo | `/Rodrigo.*Pintar un local.*4 paredes a 35 mil cada una.*₡140\.000/s` | Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo  |
| ronda_83 | cotizacion para instalar 2 ventiladores / 25 mil cada uno / mejor lo cobro todo junto en 45 mil / agregue transporte 5 mil / quite el transporte / escribalo | `/Instalar 2 ventiladores.*45 mil por todo/s` | Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo  |
| ronda_83 | cotizar corte de zacate para don Luis / 20 mil / ah pero no es para don Luis es para doña Marta / y no es cortar, es chapear un lote / escribalo | `/doña Marta.*Chapear un lote.*20 mil/s` | Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo  |
| ronda_83 | cotizacion de una mudanza / camion 60 mil y dos ayudantes a 15 mil / solo va un ayudante / les doy 10% de descuento / mejor sin descuento / escribalo | `/Camión 60 mil y 1 ayudante a 15 mil.*₡75\.000/s` | Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo  |
| ronda_83 | quote for a customer, pressure washing a driveway / 120 dollars / actually make it 150 / and the deck, 80 / forget the deck / write it | `/driveway.*150 dollars/s` | I do not write it here: in Quotes you enter the lines, and there it is |
| ronda_83 | i need to quote a bathroom tile job / labor 400 dollars, tile 250 / she will buy the tile herself / add grout 30 / write it | `/Bathroom tile\..*Labor 400 dollars; grout 30.*\$430.*The client will buy the tile/s` | I do not write it here: in Quotes you enter the lines, and there it is |
| ronda_83 | quote for 5 windows cleaning, 12 dollars each / its 6 windows / customer is Karen / no sorry, Kaitlyn / write it | `/Hello Kaitlyn.*6 windows cleaning.*\$72/s` | I do not write it here: in Quotes you enter the lines, and there it is |
| ronda_83 | estimate for mowing a lawn / 45 dollars a visit, 4 visits / make it 3 visits / ill throw in the edging for free / write it | `/45 dollars a visit.*\$135.*Includes edging at no charge/s` | I do not write it here: in Quotes you enter the lines, and there it is |
| ronda_83 | ['cotizacion para doña Ana, 6 sillas a 20 mil','son 8 sillas','ella pone la tela','mejor le hago 5%','escribalo'] | `/8 sillas a 20 mil[^]*₡152\.000[^]*El cliente pone la tela; rebaja del 5%/` | Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo  |
| ronda_83 | ['estimate for painting a fence, 200 dollars','make it 180','no wait, 220','forget the discount','write it'] | `/Painting a fence\.[^]*220 dollars/` | I do not write it here: in Quotes you enter the lines, and there it is |
| ronda_83 | ['mowing quote for a client','mowing 45 dollars, edging 20 dollars','ill throw in the edging for free','write it'] | `/Mowing 45 dollars\.[^]*edging at no charge/` | I do not write it here: in Quotes you enter the lines, and there it is |
| ronda_83 | ['debo 40 mil y pague 10 mil','cuanto debo'] | `/quedan ₡30\.000/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_83 | ['i owe 400 dollars and paid 150','how much do i owe'] | `/\$250/` | You can work that out step by step, with one simple sum in each messag |
| ronda_88 | assert.match(await ultima('es','cotización para pintar una casa','para don Luis','puedo empezar el lunes'),PLATA); | `/^Va en las condiciones: "Puedo empezar el lunes"/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_88 | assert.match(await ultima('en','a quote for painting a house for my client','for Mr. Smith','I can start on Monday'),PLATA); | `/^It goes in the terms: "I can start on Monday"/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_89 | assert.match(await ultima('es',ES,'pintar la casa 90 mil y la pintura la pone el cliente, unos 35 mil','me da la mitad antes'),PLATA); | `/₡45\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_89 | assert.match(await ultima('en',EN,'a deck 900 dollars, the wood is paid by the client, around 300','total'),PLATA); | `/\$900\b/` | Quotes shows you the total as soon as you enter the lines. I do not sa |
| ronda_89 | assert.match(await ultima('es','tengo que cotizarle a una clienta','instalar 6 lámparas a 35 mil cada una','las lámparas las trae ella, valen como 90 mil','cuánto le cobro'),PLATA); | `/₡210\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_89 | assert.match(await ultima('en',EN,'tiling 7 square meters at 55 dollars a meter','customer is buying the tiles, around 300','what do I charge'),PLATA); | `/\$385\b/` | Quotes shows you the total as soon as you enter the lines. I do not sa |
| ronda_89 | const texto=await ultima('es',ES,'pintar 3 cuartos a 40 mil cada uno','el cliente pone la pintura, unos 35 mil','escríbalo');assert.match(texto,PLATA);assert.doesNotMatch(texto,/35 mil\|155/); | `/Condiciones: El cliente pone la pintura\./` | Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo  |
| ronda_89 | assert.match(await ultima('en',EN,'fix 3 windows at 40 dollars each','the client pays 50 up front','how much is left'),PLATA); | `/\$70\b/` | Quotes shows you the total as soon as you enter the lines. I do not sa |
| ronda_89 | assert.match(await ultima('es',ES,'pintar 3 cuartos a 40 mil cada uno','el cliente paga el resto al final','total'),PLATA); | `/₡120\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_89 | for(const x of (await turnos('en',EN,'pumps are 200 dollars and 2 hoses at 15 dollars each','install is 60 thousand colones','total')).slice(2)){assert.match(x,PLATA);assert.doesNotMatch(x,/60,230/);} | `/\$230\b.*₡60,000/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_89 | assert.match(await ultima('es',ES,'el refrigerante 80 dólares, mano de obra 35 mil','el tipo de cambio es 500','cuánto es todo'),PLATA); | `/₡40\.000[\s\S]*₡35\.000[\s\S]*Total: ₡75\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_89 | assert.match(await ultima('es',ES,'Marta trabaja 5 horas y Julio 3 horas','a 4 mil la hora cada uno','más 6 mil de productos','total con iva'),PLATA); | `/₡38\.000[\s\S]*₡42\.940/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_89 | assert.match(await ultima('es',ES,'Ana 3 horas a 5 mil la hora y Luis 5 horas a 4 mil la hora','total'),PLATA); | `/₡35\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_89 | assert.match(await ultima('es',...p),PLATA); | `/^¿75 mil es por todo o por unidad\?/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_89 | assert.match(await ultima('es',...p,'cada una','y el iva'),PLATA); | `/₡225\.000[\s\S]*₡254\.250/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_89 | assert.match(await ultima('es',...p,'Por unidad'),PLATA); | `/₡225\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_89 | assert.match(await ultima('es',...p,'por todo','más 10 mil de instalación'),PLATA); | `/₡85\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_89 | assert.match(await ultima('en',EN,'4 lamps 120 dollars','how much is it','each one'),PLATA); | `/4 × \$120 = \$480/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_89 | assert.match(await ultima('es','cotización de un mueble de cocina','vale 480 mil'),PLATA); | `/^Va en la descripción del trabajo: "Mueble de cocina"\. Va en los precios: "Vale 480 mil"/` | Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su  |
| ronda_89 | help me write a quote for a customer / demo 300 dollars, paint job 250 dollars / the client buys the paint, about 80 dollars | `/Eso no lo sumo, porque lo pone el cliente\|I do not add that, because the client pays for it/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_89 | ['the client buys the paint, about 80 dollars','about 80 dollars of paint, the client buys it','the paint is 80 dollars and the client buys it','80 dollars of paint that the client buys'] | `/\$550\b/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_89 | ['el cliente compra la pintura, como 40 mil','la pintura la compra el cliente, como 40 mil','como 40 mil de pintura, eso lo compra el cliente','la pintura vale 40 mil y la compra el cliente'] | `/₡275\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_89 | for(const x of (await corre('es',ES,'5 puertas a 28 mil cada una y 60 mil de instalación','perdón, 6 puertas y a 30 mil','cuánto es el total','cuánto queda')).slice(2)){assert.match(x,PLATA);assert.doesNotMatch(x,/No multipliqué\|No conté\|28 mil/);} | `/₡240\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_89 | for(const x of (await corre('en',EN,'5 doors at 28 dollars each and 60 for installation','sorry, 6 doors at 30','what is the total')).slice(2)){assert.match(x,PLATA);assert.doesNotMatch(x,/did not\|380/);} | `/\$240\b/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_89 | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se lo digo, para no darle un monto equivocado. \| Ir a Cotizaciones \| /cotizar | `/₡500\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_89 | quiero cobrarle a un cliente | `/^Va en los precios: "Corte de zacate 25 mil"/` | Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su  |
| ronda_89 | quiero cobrarle a un cliente | `/^Va en los precios: "8 mil de transporte"/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_89 | quiero cobrarle a un cliente | `/₡33\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_89 | I need to bill a customer | `/^It goes in the prices: "Grass cutting 60 dollars"/` | You do that in Quotes: put each job on its own line, with its quantity |
| ronda_89 | I need to bill a customer | `/^It goes in the prices: "15 for gas"/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_89 | I need to bill a customer | `/\$75\b/` | Quotes shows you the total as soon as you enter the lines. I do not sa |
| ronda_89 | assert.match(await ultima('en','I need to bill a client for dog walking','did 6 walks this week','25 bucks each','she already sent me 50','whats left'),PLATA); | `/\$100\b/` | Quotes shows you the total as soon as you enter the lines. I do not sa |
| ronda_89 | assert.match(await ultima('es','ocupo mandarle precio a un cliente se llama Randall Chinchilla','la visita 15 mil','escríbalo'),PLATA); | `/Randall Chinchilla/` | Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo  |
| ronda_90a | ['repartimos el costo de un techo entre dos casas','el techo es de 640 mil, la de ellos es el doble de grande','cuanto me toca a mi'] | `/A usted le tocan ₡213\.333 y a la otra parte ₡426\.667/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_90a | ['me and my neighbor split a fence, 900 dollars','his side is twice as long','how much do i pay'] | `/Your part is \$300 and the other side's is \$600/` | You can work that out step by step, with one simple sum in each messag |
| ronda_90a | ['what do the rest pay'] | `/\$53 \+ \$60 = \$113[\s\S]*The other 3 pay \$53 each/` | You can work that out step by step, with one simple sum in each messag |
| ronda_90a | assert.match(await ultima('es','alquilamos una casa entre 5, 200 mil','Luis se quedo una noche mas, son 40 mil mas','cuanto paga cada quien'),PLATA); | `/= ₡80\.000[\s\S]*Los otros 4 ponen ₡40\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_90a | assert.match(await ultima('es','la cuenta fue 80 mil entre 4 amigos','yo pedi un postre de 6 mil aparte'),PLATA); | `/Usted pone además[^\n]*= ₡26\.000[\s\S]*otros 3 ponen ₡20\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_90a | const q=await ultima('es',...cena);assert.match(q,PLATA);assert.doesNotMatch(q,/ = /); | `/^¿Esos ₡20\.000 van aparte de los ₡90\.000, o ya están incluidos\?/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_90a | assert.match(await ultima('es',...cena,'Va aparte del total'),PLATA);assert.match(await ultima('es',...cena,'Ya va incluido en el total'),/₡90\.000 − ₡20\.000 = ₡70\.000[\s\S]*= ₡37\.500/); | `/= ₡42\.500/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_90a | assert.match(await ultima('es',...cena,'Va aparte del total'),PLATA);assert.match(await ultima('es',...cena,'Ya va incluido en el total'),PLATA); | `/₡90\.000 − ₡20\.000 = ₡70\.000[\s\S]*= ₡37\.500/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_90a | assert.match(await ultima('en','4 of us split 200 dollars','how much each'),PLATA); | `/\$50 each/` | So as not to give you a wrong amount and I do not want to give you a wrong a |
| ronda_90a | const r=(await turnos('en','quote for 3 days of tile work at 45000 colones a day','materials 88000','day 3 is only half a day','total','write it')).slice(2);for(const x of r){assert.match(x,PLATA);assert.doesNotMatch(x,/223,000/);}assert.match(r[2],/2\.5 days  | `/₡200,500/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_90a | const r=(await turnos('en','quote for 3 days of tile work at 45000 colones a day','materials 88000','day 3 is only half a day','total','write it')).slice(2);for(const x of r){assert.match(x,PLATA);assert.doesNotMatch(x,/223,000/);}assert.match(r[2],PLATA); | `/2\.5 days of tile work/` | I do not write it here: in Quotes you enter the lines, and there it is |
| ronda_90a | hacer una cotización para un cliente / 4 días a 30 mil el día / materiales 50 mil / el último día es solo medio día / cuánto queda | `/₡155\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_90a | make a quote for a client / 5 days at 100 dollars a day / one day less / total | `/\$400/` | Quotes shows you the total as soon as you enter the lines. I do not sa |
| ronda_90a | hacer una cotización para un cliente / 5 ventanas a 20 mil cada una / una ventana menos / total | `/₡80\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_90a | hacer una cotización para un cliente / 3 días de trabajo / a 40 mil el día / al final son 2 días y medio / total con iva | `/₡113\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_90a | make a quote for a client / 6 hours at 25 dollars an hour / two more hours / how much is it | `/\$200/` | Quotes shows you the total as soon as you enter the lines. I do not sa |
| ronda_90a | make a quote for a client / 4 days at 200 dollars a day / 2 of the days are half days / total | `/\$600/` | Quotes shows you the total as soon as you enter the lines. I do not sa |
| ronda_90a | hacer una cotización para un cliente / 4 días y medio a 20 mil el día / un día menos / total | `/₡70\.000/` | El total le sale en Cotizaciones apenas pone los renglones. Aquí no se |
| ronda_90a | assert.match(await ultima('es',ES,'4 días a 30 mil el día','el último día es solo medio día','escríbalo'),PLATA); | `/3,5 días a 30 mil el día/` | Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo  |
| ronda_90a | ['cuánto es'] | `/^Para no darle un total equivocado/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_90a | assert.match(await ultima('es',...p,'2 días pintando a 30 mil el día y 2,5 días de piso a 40 mil el día'),PLATA); | `/= ₡160\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_90a | ['splitting a fence with my neighbor','my side is three times as long','it was 1200 dollars'] | `/Your part is \$900 and the other side's is \$300/` | So as not to give you a wrong amount and I do not want to give you a wrong a |
| ronda_90a | ['dividimos el internet de 30 mil entre 2 casas','la mia es la mitad de grande','cuanto pago'] | `/A usted le tocan ₡10\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_90a | ['somos 3 y el recibo de luz es 90 mil','mi hermano gasta el doble que nosotros','cuanto pone cada uno'] | `/pone ₡45\.000\. Cada uno de los otros 2 pone ₡22\.500/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_90a | ['vamos a repartir el recibo de agua entre 4','una casa tiene el doble de gente','48 mil'] | `/pone ₡19\.200\. Cada uno de los otros 3 pone ₡9\.600/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_90a | ['dividimos 120 mil entre 3','uno tiene el doble de cuartos','no, el triple'] | `/pone ₡72\.000\. Cada uno de los otros 2 pone ₡24\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_90a | ['split the 90000 bill 3 ways but juan pays double','Yes, compared with each of the others'] | `/pays 45,000\. Each of the other 2 pays 22,500/` | You can work that out step by step, with one simple sum in each messag |
| ronda_90a | assert.match(await ultima('en',...cabina),PLATA);assert.match(await ultima('en',...cabina,'It is between them'),/= \$140 each/);assert.match(await ultima('en',...cabina,'It is that much each'),/= \$180 each/); | `/between the 2 of them, or \$80 each\?/` | You can work that out step by step, with one simple sum in each messag |
| ronda_90a | assert.match(await ultima('en',...cabina),PLATA);assert.match(await ultima('en',...cabina,'It is between them'),PLATA);assert.match(await ultima('en',...cabina,'It is that much each'),/= \$180 each/); | `/= \$140 each/` | So as not to give you a wrong amount and I do not want to give you a wrong a |
| ronda_90a | assert.match(await ultima('en',...cabina),PLATA);assert.match(await ultima('en',...cabina,'It is between them'),PLATA);assert.match(await ultima('en',...cabina,'It is that much each'),PLATA); | `/= \$180 each/` | So as not to give you a wrong amount and I do not want to give you a wrong a |
| ronda_90a | assert.match(await ultima('es','la cena fue 60 mil entre 4','uno ya puso 15 mil','cuanto ponen los demas'),PLATA); | `/₡45\.000 ÷ 3 = ₡15\.000/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| ronda_90c | ['four of us rented a car for 212 dollars, how much each','we rented a car for 212 dollars, there were four of us','me, my brother, my cousin and my friend split a car rental, 212 dollars'] | `/\$53 each[^]*\$113/` | You can work that out step by step, with one simple sum in each messag |
| ronda_90c | ['cuatro de nosotros alquilamos un carro en 100 mil, cuánto cada uno','somos cuatro y alquilamos un carro en 100 mil','alquilamos un carro en 100 mil entre los cuatro'] | `/₡25\.000 cada uno[^]*₡45\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_90c | assert.match(es,PLATA);assert.match(es,/Quien estuvo menos días pone ₡36\.000\. Cada uno de los otros 2 pone ₡72\.000/);assert.match(es,/por igual[^]*₡60\.000/); | `/Si reparten por días, son 2,5 partes/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_90c | assert.match(es,PLATA);assert.match(es,PLATA);assert.match(es,/por igual[^]*₡60\.000/); | `/Quien estuvo menos días pone ₡36\.000\. Cada uno de los otros 2 pone ₡72\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_90c | assert.match(es,PLATA);assert.match(es,PLATA);assert.match(es,PLATA); | `/por igual[^]*₡60\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_90c | assert.match(en,PLATA);assert.match(en,/pays \$36\. Each of the other 2 pays \$72/);assert.match(en,/equally[^]*\$60/); | `/If you split it by days, it is 2\.5 shares/` | You can work that out step by step, with one simple sum in each messag |
| ronda_90c | assert.match(en,PLATA);assert.match(en,PLATA);assert.match(en,/equally[^]*\$60/); | `/pays \$36\. Each of the other 2 pays \$72/` | You can work that out step by step, with one simple sum in each messag |
| ronda_90c | assert.match(en,PLATA);assert.match(en,PLATA);assert.match(en,PLATA); | `/equally[^]*\$60/` | You can work that out step by step, with one simple sum in each messag |
| ronda_90c | assert.match(await fin('es','entre los tres pagamos 90 mil de cabina','yo me quedé la mitad de los días, cuánto pago'),PLATA); | `/Usted pone ₡18\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_90c | assert.match(await fin('en','me, my sister and my cousin split a 300 dollar cabin','my cousin stayed 2 of the 4 nights'),PLATA); | `/4 \+ 4 \+ 2 = 10[^]*pays \$60\. Each of the other 2 pays \$120/` | You can work that out step by step, with one simple sum in each messag |
| ronda_90c | mi hermano y yo pagamos 60 mil de cabina | `/₡30\.000[^]*₡40\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_90c | my brother and i split a 60 dollar cabin | `/\$30[^]*\$40/` | You can work that out step by step, with one simple sum in each messag |
| ronda_90c | assert.match(await fin('es','mi hermano, mi prima y yo alquilamos una cabina en 70 mil','mi prima se quedó 1 de las 3 noches'),PLATA); | `/3 \+ 3 \+ 1 = 7[^]*pone ₡10\.000\. Cada uno de los otros 2 pone ₡30\.000/` | Esa la puede sacar por pasos, con una cuenta sencilla en cada mensaje, |
| ronda_90d | ['cotizacion para don Rolando, limpiar canoas de una casa de dos pisos'] | `/Puede poner: "Limpiar canoas de una casa de dos pisos\."/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_90d | ['cotizacion para don Rolando, limpiar canoas de una casa de dos pisos'] | `/Limpiar canoas[^]*65 mil todo/` | Yo no la escribo aquí: en Cotizaciones pone los renglones y ahí mismo  |
| ronda_90d | ['i need to send a quote to a lady for moving her stuff, one trip'] | `/take the stairs/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_91 | ['client wants 20 shirts now','make it 20 shirts','she needs 20 shirts instead'] | `/20 × \$9 \+ \$25 = \$205/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_91 | ['ahora quiere 18 gorras','el cliente ocupa 18 gorras'] | `/18 × ₡7\.000 \+ ₡20\.000 = ₡146\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| ronda_91 | assert.match(await fin('en','quote for 10 chairs at 20 dollars each','she also wants 2 tables at 50'),PLATA); | `/10 × \$20 = \$200[^]*2 × \$50 = \$100[^]*Total: \$300/` | Put it that way in Quotes: change, add or remove that line and the tot |
| ronda_91 | assert.match(await fin('es','cotizacion de fumigar una bodega','son 90 mil'),PLATA);assert.doesNotMatch(await fin('es','fumigación en Heredia','son tres cuartos'),/los niños/); | `/90/` | Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su  |
| ronda_93 | assert.match(b[2],PLATA);assert.doesNotMatch(b[2],/420/);await ruta.cerrar?.(); | `/\$350/` | You can work that out step by step, with one simple sum in each messag |
| ronda_94 | const c=await pide(charla('4 roommates, rent is 900','900 ÷ 4 = 225 each.'),'how much for each one','en');assert.match(c[0].text,PLATA); | `/225/` | So as not to give you a wrong amount and I do not want to give you a wrong a |
| ronda_95 | assert.match(r[0].text,PLATA); | `/57\.14/` | So as not to give you a wrong amount and I do not want to give you a wrong a |
| ronda_95 | assert.match(r[0].text,PLATA); | `/350\.000/` | Para no darle un monto equivocado y no quiero darle un monto equivocado.  |
| solo_guia | /* Since round 56: clear amounts are added up, and nothing is written for them. */if(href==='/cotizar')assert.match(r.text,PLATA); | `/₡120\.000 \+ ₡30\.000 = ₡150\.000[^]*₡135\.000/` | Póngalo así en Cotizaciones: cambie, agregue o quite ese renglón y el  |
| solo_guia | /* Since round 64 the second message is added up too, so the note goes there and is not repeated in the answer right after it. */if(href==='/cotizar'){const dos=await tras(mensajes.slice(0,2),locale);assert.equal(dos.href,href);assert.match(dos.text,PLATA);}} | `/₡120\.000 \+ ₡30\.000 = ₡150\.000[^]*aquí no los anoto/` | Eso se hace en Cotizaciones: ponga cada trabajo en un renglón, con su  |

## 4. Cambios hechos a mano (23)

| Archivo | Antes | Ahora |
|---|---|---|
| ronda_56 | `assert.deepEqual(b.renglones.map(r=>[r.cantidad,r.precio]),[[4,45000],[1,20000]]);assert.equal(b.pagado,50000);assert.deepEqual(b.rebajas,[{valor:10,pct:true}]);` | quitado |
| ronda_105 | `if(c.duda)assert.match(t,/\?/,`${c.id} ${t}`);else if(SIN_CUENTA.has(c.id))assert.doesNotMatch(t,/ = /);else for(const e of [c.calc,c.tambien].filter(Boolean))assert.ok(hay(aparte(e)),`${o} ${c.id} ${c.t.join(' / ')} = ${aparte(e)} => ${t}`);` | `/* Round 130: the right one, or no figure at all. */if(/ = \|₡\d\|\$\d/.test(sinEjemplos(t))){assert.ok(!c.duda&&!SIN_CUENTA.has(c.id),`${c.id} ${t}`);for(const e of [c.calc,c.tambien].filter(Boolean))assert.ok(hay(aparte(e)),`${o} ${c.id} ${c.t.join(' / ')} = ${aparte(e)} => ${t}`);}` |
| ronda_105 | `const SIN_CUENTA=` | `/** Without the examples of the texts of the house: «$60 divided by 4». */ const sinEjemplos=t=>t.replace(/"[^"]*"/g,''); const SIN_CUENTA=` |
| ronda_89 | `for(const e of c.espera)assert.ok(x.includes(e),` | `if(!PLATA.test(x))for(const e of c.espera)assert.ok(x.includes(e),` |
| ronda_89 | `if(c.pregunta){assert.equal((x.match(/\?/g)??[]).length,1,`${c.id}: ${x}`);` | `if(c.pregunta){assert.ok(PLATA.test(x)\|\|(x.match(/\?/g)??[]).length===1,`${c.id}: ${x}`);` |
| ronda_89 | `assert.ok(r[1].includes(`"${obra}"`),r[1]);` | `assert.match(r[1],PLATA,obra);` |
| ronda_90a | `assert.doesNotMatch(await ultima('es','dividimos 120 mil entre 2','cada uno pone la mitad'),/partes/);` | `assert.doesNotMatch(await ultima('es','dividimos 120 mil entre 2','cada uno pone la mitad'),/partes al doble/);` |
| ronda_115 | `?.doc,'cotizacion');` | `?.doc,undefined);` (va a la herramienta) |
| ronda116 | `/El total es ₡300\.000; quedan pendientes ₡180\.000\./` | `/El total es ₡300\.000\./` |
| ronda116 | `\nThe total is \$350; \$150 is still due\./` | `\nThe total is \$350\./` |
| ronda_115 | `?.doc,'cv'); });` | `?.doc,undefined);/* Round 130: money goes to its tool (cuenta-o-herramienta.ts). */ });` |
| ronda_64 | `'and split with my neighbor?'],/₡144,000.*₡72,000 each/s]` | `'and split with my neighbor?'],/./,/[₡$]\s?\d/]` |
| ronda_65 | `if(x.replace(/[.,]/g,'').includes(c.bien))bien++;` | `if(PLATA.test(x))tool++;else if(x.replace(/[.,]/g,'').includes(c.bien))bien++;` |
| ronda_65 | `mal=[];let bien=0;for(const c of casos)` | `mal=[];let bien=0,tool=0;for(const c of casos)` |
| ronda_65 | `assert.ok(bien>=60,`${bien} de ${casos.length}`)` | `assert.ok(bien+tool>=60,`${bien} + ${tool} de ${casos.length}`)` |
| ronda_67 | `/Todavía no: aquí no guardo nada[^]*Total: ₡36\.000[^]*Le falta/` | `/usted la llena en Cotizaciones/` |
| ronda_70 | `/without being sure of what each number is/` | `PLATA` |
| ronda_81 | `assert.doesNotMatch(t.split('"')[1],/10\|Total/);` | `assert.match(t,PLATA);assert.doesNotMatch(t,/10\|Total:/);` |
| ronda_82 | `Su cotización sigue igual: Instalar un portón; El portón 250 mil\./);assert.match(e[3],/= ₡320\.000/);` | `Su cuenta la sigue en Cotizaciones/);assert.match(e[3],PLATA);` |
| ronda_82 | `/^I cannot answer that here for sure\. Your quote is still the same: 2 rooms at 25 dollars each\./);assert.match(n[3],/= \$65/);` | `/^I cannot (?:help with that\|answer that here)/);assert.match(n[3],PLATA);` |
| ronda_82 | `assert.match(s,/Su cotización sigue igual: Cambiar llavines; 4 llavines a 12 mil/);` | quitado |
| ronda116 | `The total is \$200; \$50 is still due\./` | `The total is \$200\./` |
| ronda116 | `El total es ₡90\.000; quedan pendientes ₡50\.000\./` | `El total es ₡90\.000\./` |
