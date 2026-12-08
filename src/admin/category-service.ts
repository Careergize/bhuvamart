import type { AdminCategory, Result } from "./model";
import { adminRequest } from "./live-services";
import { isLiveAdmin } from "./services";

let demoCategories: AdminCategory[] = [];
export const listCategories = (): Promise<Result<AdminCategory[]>> => isLiveAdmin
  ? adminRequest("listAdminCategories") : Promise.resolve({ ok: true, data: demoCategories });

export function saveDemoCategory(category: AdminCategory) {
  demoCategories = [...demoCategories.filter(item => item.id !== category.id), { ...category, id: category.id || crypto.randomUUID() }];
}

