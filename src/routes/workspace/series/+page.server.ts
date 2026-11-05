import { loadGroups, saveGroup } from '$lib/server/workspace/groups';
import type { PageServerLoad, Actions } from './$types';
export const load: PageServerLoad = (event) => loadGroups(event, 'series');
export const actions: Actions = { default: (event) => saveGroup(event, 'series') };
