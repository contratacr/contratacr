/**
 * Monogram of a business without a real logo (owner 2026-12-10): 1–2 initials of its name on the tint of its category.
 * Pure and drawn in code (nothing is stored). Generic words («Soda», «Restaurante», «El», «La»…) are skipped when a
 * distinctive word exists.
 */
const SKIP=new Set(('el la los las lo un una de del y e en al a por para con the of and mi su tu '
 +'soda restaurante restaurant marisqueria pizzeria cafeteria cafe coffee bar cantina panaderia reposteria heladeria carniceria '
 +'supermercado super minisuper mini pulperia abastecedor tienda tiendas almacen distribuidora importadora comercial '
 +'farmacia farmacias clinica consultorio laboratorio laboratorios optica opticas veterinaria dr dra '
 +'hotel hostel hostal cabinas apartamentos lodge posada '
 +'taller talleres ferreteria deposito gasolinera servicentro estacion servicio lavacar parqueo '
 +'salon sala barberia belleza peluqueria spa gimnasio gym '
 +'escuela colegio liceo kinder universidad instituto academia centro banco agencia sucursal oficina cajero automatico').split(' '));
const plain=(w:string)=>w.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();

export function monogramInitials(name:string):string{
 // Apostrophes stay inside the word («Papa John's» → PJ, not JS).
 const words=String(name??'').replace(/['’´`]/g,'').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
 const own=words.filter(w=>!SKIP.has(plain(w)));
 // Nothing distinctive («La Soda»): the generic words themselves, minus articles when possible.
 const noArticles=words.filter(w=>!/^(el|la|los|las|de|del|y|the|of|and)$/.test(plain(w)));
 const pick=own.length?own:noArticles.length?noArticles:words;
 // A number says little on its own («Bar 33» keeps it, «Pizza 2 Hermanos» → PH uses the words).
 const letters=pick.filter(w=>/^\p{L}/u.test(w));
 const use=letters.length?letters:pick;
 return use.slice(0,2).map(w=>Array.from(w)[0]!.toLocaleUpperCase('es-CR')).join('')||'•';
}

type Tint={bg:string;fg:string};
const FOOD:Tint={bg:'#fdf0e3',fg:'#9a4a0a'},SHOP:Tint={bg:'#e6f4fb',fg:'#0b5f85'},HEALTH:Tint={bg:'#e5f6ec',fg:'#14673c'},
 BEAUTY:Tint={bg:'#fcebf3',fg:'#9c2a63'},MOTOR:Tint={bg:'#eceff4',fg:'#33425c'},MONEY:Tint={bg:'#ecedfb',fg:'#383c97'},
 STAY:Tint={bg:'#e2f5f4',fg:'#0d6661'},LEARN:Tint={bg:'#fdf5dc',fg:'#80590a'},CIVIC:Tint={bg:'#f0eef6',fg:'#51477a'};
const TINTS:Record<string,Tint>={
 restaurant:FOOD,cafe_bar:FOOD,food_shop:FOOD,grocery:SHOP,convenience:SHOP,retail:SHOP,shopping_center:SHOP,hardware:LEARN,
 pharmacy:HEALTH,health:HEALTH,vet_pets:HEALTH,fitness:HEALTH,beauty:BEAUTY,auto_services:MOTOR,fuel:MOTOR,parking:MOTOR,
 car_wash:MOTOR,transport:MOTOR,vehicle_dealer:MOTOR,banking:MONEY,real_estate:MONEY,lodging:STAY,attraction:STAY,tour_agency:STAY,
 education:LEARN,government:CIVIC,
};
export const monogramTint=(verticalId:string):Tint=>TINTS[verticalId]??SHOP;
