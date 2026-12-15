import {expect,type Locator} from 'playwright/test';

/**
 * Pro quote rows are compact on phones (<640 px): their buttons wait behind the row's «…» (`[data-pro-row-more]`, pro-mobile.css).
 * Opens the row when it is collapsed and returns the named button; on tablets and desktop the row is always open.
 */
export async function rowButton(row:Locator,name:string){
 await expect(row).toBeVisible({timeout:60000});
 const more=row.locator('[data-pro-row-more]');
 if(await more.isVisible()&&(await more.getAttribute('aria-expanded'))==='false')await more.click();
 return row.getByRole('button',{name,exact:true});
}
