// The limit of categories per profile: one rule for the panel editor, registration and the assistant.
import test from 'node:test';
import assert from 'node:assert/strict';
import {MAX_PROFILE_CATEGORIES,CATEGORY_LIMIT_MESSAGE,canAddCategory,categoriesChangeAllowed,distinctCategoryCount} from '../../src/lib/profile-categories-limit.ts';

const ids=n=>Array.from({length:n},(_,i)=>`cat_${i}`);

test('the limit is five and the message names it in both languages',()=>{
 assert.equal(MAX_PROFILE_CATEGORIES,5);
 assert.equal(CATEGORY_LIMIT_MESSAGE.es,'Puede tener hasta 5 categorías. Quite una para agregar otra.');
 assert.equal(CATEGORY_LIMIT_MESSAGE.en,'You can have up to 5 categories. Remove one to add another.');
});

test('counts distinct ids and ignores empty or non-text entries',()=>{
 assert.equal(distinctCategoryCount(['a','a',' a ','b','',null,3]),2);
 assert.equal(distinctCategoryCount(null),0);
});

test('a new profile may reach five and not six',()=>{
 assert.equal(categoriesChangeAllowed([],ids(5)),true);
 assert.equal(categoriesChangeAllowed([],ids(6)),false);
 assert.equal(categoriesChangeAllowed(ids(4),ids(5)),true);
 assert.equal(categoriesChangeAllowed(ids(5),ids(6)),false);
});

test('adding is offered only below five',()=>{
 assert.equal(canAddCategory(ids(4)),true);
 assert.equal(canAddCategory(ids(5)),false);
 assert.equal(canAddCategory(ids(12)),false);
});

test('a profile that already has more keeps editing, reordering, swapping and removing',()=>{
 const doce=ids(12);
 assert.equal(categoriesChangeAllowed(doce,doce),true);
 assert.equal(categoriesChangeAllowed(doce,[...doce].reverse()),true);
 assert.equal(categoriesChangeAllowed(doce,[...doce.slice(1),'otra']),true);
 assert.equal(categoriesChangeAllowed(doce,doce.slice(0,11)),true);
 assert.equal(categoriesChangeAllowed(doce,doce.slice(0,3)),true);
});

test('a profile that already has more cannot grow',()=>{
 const doce=ids(12);
 assert.equal(categoriesChangeAllowed(doce,[...doce,'otra']),false);
 assert.equal(categoriesChangeAllowed(ids(7),[...ids(7),'otra']),false);
});

test('repeating a category it already has is not an increase',()=>{
 assert.equal(categoriesChangeAllowed(ids(5),[...ids(5),'cat_0']),true);
});
