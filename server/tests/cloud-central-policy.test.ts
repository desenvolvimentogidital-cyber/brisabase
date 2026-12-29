import assert from 'node:assert/strict';
import { validateWorkload, assertQuota, limits, mayManage, CentralError } from '../infrastructure/cloudCentralPolicy';
const spec={requestKey:'test_request_123456',name:'app-one',image:'nginx@sha256:'+'a'.repeat(64),cpuMillis:500,memoryMiB:512,port:8080};
assert.deepEqual(validateWorkload(spec),spec);
for(const input of [{...spec,image:'nginx:latest'},{...spec,image:'--privileged@sha256:'+'a'.repeat(64)},{...spec,port:80},{...spec,memoryMiB:1025},{...spec,cpuMillis:NaN},{...spec,env:{SECRET:'no'}},{...spec,hostPort:80},{...spec,volumes:['/:/host']},{...spec,requestKey:'short'}]) assert.throws(()=>validateWorkload(input),CentralError);
assert.doesNotThrow(()=>assertQuota({workloads:3,cpuMillis:1500,memoryMiB:1536},spec));
assert.throws(()=>assertQuota({workloads:limits.workloads,cpuMillis:0,memoryMiB:0},spec),CentralError);
assert.throws(()=>assertQuota({workloads:1,cpuMillis:1600,memoryMiB:0},spec),CentralError);
assert.throws(()=>assertQuota({workloads:1,cpuMillis:0,memoryMiB:1800},spec),CentralError);
for(const role of ['developer','viewer','billing','service',undefined]) assert.equal(mayManage(role),false);
assert.equal(mayManage('owner'),true);assert.equal(mayManage('admin'),true);
console.log('Cloud central policy: PASS');

assert.equal(validateWorkload({...spec,image:'sha256:'+'b'.repeat(64)}).image,'sha256:'+'b'.repeat(64));
