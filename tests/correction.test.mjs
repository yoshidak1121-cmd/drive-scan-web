import test from 'node:test';
import assert from 'node:assert/strict';
import {createCorrectionHandler} from '../server/correction.mjs';
import {validateCorrectionPlan} from '../src/correction-plan.mjs';

const plan=()=>({document_detected:true,confidence:.96,
  corners:[{x:.06,y:.04},{x:.95,y:.06},{x:.92,y:.96},{x:.04,y:.94}],
  rotation_clockwise:90,deskew_degrees:-2,brightness:10,contrast:12});
const env={ENABLE_DRIVESCAN_AI:'true',DRIVESCAN_ALLOWED_ORIGIN:'https://golf.example.test',SG_REPORT_API_KEY:'synthetic-test-key'};
function request(body={consent:true,image:'data:image/jpeg;base64,/9j/2Q=='},options={}){
  return new Request('https://golf.example.test/api/drivescan/correct',{method:'POST',headers:{Origin:'https://golf.example.test','Content-Type':'application/json',...options.headers},body:JSON.stringify(body)});
}
function setup(overrides={}){
  const stats={calls:0,reservations:0,completed:0,uncertain:0,payload:null,record:null};
  const adapters={
    authenticate:async()=>({authorized:true,id:'test-owner'}),
    reserve:async()=>{stats.reservations++;return{id:'test-reservation'};},
    complete:async(id,value)=>{stats.completed++;stats.record=value;},
    markUncertain:async()=>{stats.uncertain++;},
    fetchImpl:async(url,options)=>{
      stats.calls++;stats.payload=JSON.parse(options.body);
      return Response.json({status:'completed',usage:{input_tokens:123,output_tokens:80},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(plan())}]}]});
    },...overrides
  };
  return {handler:createCorrectionHandler(adapters),stats};
}
test('AI plan validates geometry and preserves a safety margin',()=>{
  const value=validateCorrectionPlan(plan());assert(!value.needsReview);
  assert(value.safeCorners[0][0]<.06);assert(value.safeCorners[0][1]<.04);
});
test('uncertain, undetected or aggressive crops require review',()=>{
  assert(validateCorrectionPlan({...plan(),confidence:.6}).needsReview);
  assert(validateCorrectionPlan({...plan(),document_detected:false}).needsReview);
  assert(validateCorrectionPlan({...plan(),corners:[{x:.3,y:.3},{x:.7,y:.3},{x:.7,y:.7},{x:.3,y:.7}]}).needsReview);
});
test('invalid AI geometry and unsupported commands are rejected',()=>{
  assert.throws(()=>validateCorrectionPlan({...plan(),rotation_clockwise:45}));
  assert.throws(()=>validateCorrectionPlan({...plan(),deskew_degrees:40}));
  assert.throws(()=>validateCorrectionPlan({...plan(),corners:[{x:0,y:0},{x:1,y:1},{x:1,y:0},{x:0,y:1}]}));
  assert.throws(()=>validateCorrectionPlan({...plan(),rewriteText:'change invoice'}));
});
test('disabled endpoint never calls OpenAI or reserves a budget',async()=>{
  const {handler,stats}=setup();const result=await handler(request(),{...env,ENABLE_DRIVESCAN_AI:'false'});
  assert.equal(result.status,503);assert.equal(stats.calls,0);assert.equal(stats.reservations,0);
});
test('untrusted origin is rejected without authentication or provider calls',async()=>{
  const {handler,stats}=setup({authenticate:()=>{throw Error('must not run');}});
  assert.equal((await handler(request(undefined,{headers:{Origin:'https://attacker.example'}}),env)).status,403);
  assert.equal(stats.calls,0);
});
test('missing integration adapters and unauthorized users fail closed',async()=>{
  const {handler,stats}=setup({authenticate:async()=>({authorized:false})});
  assert.equal((await handler(request(),env)).status,403);assert.equal(stats.reservations,0);
  const empty=createCorrectionHandler({});assert.equal((await empty(request(),env)).status,503);
});
test('image consent and size are checked before reserving a budget',async()=>{
  const {handler,stats}=setup();
  assert.equal((await handler(request({consent:false,image:'data:image/jpeg;base64,/9j/2Q=='}),env)).status,400);
  assert.equal((await handler(request({consent:true,image:'data:image/png;base64,aaaa'}),env)).status,400);
  assert.equal((await handler(request({consent:true,image:'a'.repeat(2100001)}),env)).status,400);
  assert.equal(stats.reservations,0);assert.equal(stats.calls,0);
});
test('budget rejection prevents a provider call',async()=>{
  const {handler,stats}=setup({reserve:async()=>null});
  assert.equal((await handler(request(),env)).status,429);assert.equal(stats.calls,0);
});
test('valid request uses existing server key and records usage without document data',async()=>{
  const {handler,stats}=setup();const result=await handler(request(),env),value=await result.json();
  assert.equal(result.status,200);assert.equal(value.plan.rotation_clockwise,90);assert(!value.needsReview);
  assert(!validateCorrectionPlan(value.plan).needsReview);
  assert.equal(stats.payload.store,false);assert.equal(stats.payload.max_output_tokens,1200);
  assert.equal(stats.payload.text.format.type,'json_schema');
  assert.equal(stats.calls,1);assert.equal(stats.completed,1);assert.equal(stats.uncertain,0);
  assert.equal(stats.record.usage.input_tokens,123);assert(!JSON.stringify(stats.record).includes('base64'));
  assert(!JSON.stringify(value).includes('synthetic-test-key'));
});
test('provider failure keeps an uncertain reservation and never retries',async()=>{
  const {handler,stats}=setup({fetchImpl:async()=>{stats.calls++;return new Response('provider error',{status:503});}});
  const response=await handler(request(),env);assert.equal(response.status,502);assert.equal(stats.calls,1);assert.equal(stats.uncertain,1);
});
test('bad model output is not applied and is tracked as uncertain',async()=>{
  const {handler,stats}=setup({fetchImpl:async()=>Response.json({status:'completed',usage:{input_tokens:10,output_tokens:10},output:[{type:'message',content:[{type:'output_text',text:'{"rewriteText":"wrong"}'}]}]})});
  const result=await handler(request(),env);assert.equal(result.status,502);assert.equal(stats.completed,0);assert.equal(stats.uncertain,1);
});
