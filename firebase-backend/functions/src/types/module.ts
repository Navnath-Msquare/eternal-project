/**
 * Week 1 foundation descriptor for a Cloud Functions domain module.
 * Business logic triggers and endpoints are implemented in future weeks.
 */
export interface FunctionModuleDescriptor {
  readonly domain: string;
  readonly version: string;
  readonly status: 'foundation_ready';
}

export function createModuleDescriptor(domain: string): FunctionModuleDescriptor {
  return {
    domain,
    version: 'week-1',
    status: 'foundation_ready',
  };
}
