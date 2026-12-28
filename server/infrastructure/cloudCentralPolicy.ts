// No deployment is performed by this module. Only immutable desired specs.
export const limits = Object.freeze({ workloads: 4, cpuMillis: 2000, memoryMiB: 2048 });
export class CentralError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}
export type WorkloadSpec = { requestKey: string; name: string; image: string; cpuMillis: number; memoryMiB: number; port: number };
export function validateWorkload(input: unknown): WorkloadSpec {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new CentralError(400, 'Invalid workload specification.');
  const x = input as Record<string, unknown>;
  if (Object.keys(x).some(key => !['requestKey','name','image','cpuMillis','memoryMiB','port'].includes(key))) throw new CentralError(400, 'Unsupported workload field.');
  const { requestKey, name, image, cpuMillis, memoryMiB, port } = x;
  if (typeof requestKey !== 'string' || !/^[a-zA-Z0-9_-]{16,80}$/.test(requestKey)) throw new CentralError(400, 'Invalid request key.');
  if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(name)) throw new CentralError(400, 'Invalid workload name.');
  if (typeof image !== 'string' || image.length > 512 || !/^(?:sha256:[a-f0-9]{64}|[a-z0-9][a-z0-9./:_-]*@sha256:[a-f0-9]{64})$/.test(image)) throw new CentralError(400, 'An immutable sha256 image reference is required.');
  const integer = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
  if (!integer(cpuMillis,100,1000) || !integer(memoryMiB,128,1024) || !integer(port,1024,65535)) throw new CentralError(400, 'Invalid CPU, memory or internal port.');
  return { requestKey, name, image, cpuMillis, memoryMiB, port };
}
export function assertQuota(used: { workloads: number; cpuMillis: number; memoryMiB: number }, spec: WorkloadSpec) {
  if (used.workloads + 1 > limits.workloads || used.cpuMillis + spec.cpuMillis > limits.cpuMillis || used.memoryMiB + spec.memoryMiB > limits.memoryMiB) throw new CentralError(409, 'Project reservation limit exceeded.');
}
export function mayManage(role: string | undefined): boolean { return role === 'owner' || role === 'admin'; }
export const catalog = [
  { id:'postgresql', name:'PostgreSQL', path:'/database', mode:'existing-engine' },
  { id:'storage', name:'Storage S3', path:'/storage', mode:'existing-engine' },
  { id:'auth', name:'Autenticação', path:'/auth', mode:'existing-engine' },
  { id:'realtime', name:'Realtime', path:'/realtime', mode:'existing-engine' },
  { id:'hosting', name:'Hospedagem', path:'/hosting', mode:'existing-engine' },
  { id:'backups', name:'Backups', path:'/backups', mode:'existing-engine' },
  { id:'containers', name:'Containers próprios', path:null, mode:'pending-worker' },
  { id:'external', name:'Provedores externos', path:null, mode:'disabled' },
] as const;
