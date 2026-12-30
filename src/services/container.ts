import { getDatabaseContext } from '../database/connection';
import { createAppServices, type AppServices } from './factory';

export { createAppServices, type AppServices };

let cachedServices: AppServices | null = null;

export function getServices(): AppServices {
  if (!cachedServices) {
    const { executor, uow } = getDatabaseContext();
    cachedServices = createAppServices(executor, uow);
  }
  return cachedServices;
}

export function resetServicesCache(): void {
  cachedServices = null;
}
