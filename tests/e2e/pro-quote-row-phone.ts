import {expect,type Locator} from 'playwright/test';

/**
 * A quote of the list is the record row of the panel at every width (ProRecordCard): its arrow is the main action
 * («Vista previa», «Revisar versión compartida», «Abrir cotización») and the rest waits in its one «…». Returns the named
 * action, opening the «…» when it lives there.
 */
export async function rowButton(row:Locator,name:string){
 await expect(row).toBeVisible({timeout:60000});
 const own=row.getByRole('button',{name,exact:true});
 if(/^(?:Acciones de cotización|Quote actions)$/.test(name))return own;
 const menu=row.getByRole('button',{name:/^(?:Acciones de cotización|Quote actions)$/});
 await expect(menu).toBeVisible({timeout:60000});if(await own.count())return own;
 if((await menu.getAttribute('aria-expanded'))!=='true')await menu.click();
 return row.page().getByRole('menuitem',{name,exact:true});
}
