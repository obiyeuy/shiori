import {getPublicUpdates,validatePage} from '$lib/server/public-queries';
import {getDb} from '$lib/server/db/client';
import type {PageServerLoad} from './$types';
export const load:PageServerLoad=async({url})=>{
 const page=validatePage(Number(url.searchParams.get('page')??1));
 return getPublicUpdates(getDb(),page);
};
