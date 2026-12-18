import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function controller(file:string,name:string){
  const elements:Record<string,any>={};
  const calls:any[]=[];const notices:any[]=[];
  const context:any={window:{},document:{getElementById:(id:string)=>elements[id]},API:{post:async(...args:any[])=>{calls.push(args);return {};},get:async()=>({customer:{id:'customer-1',full_name:'Test Customer'}})},SyncEngine:{isOnline:true,isSimulatedOffline:false,enqueueMutation:async(...args:any[])=>{calls.push(args);}},Auth:{canAccessCustomer:async()=>true},showToast:(...args:any[])=>notices.push(args),closeModal:()=>{},openModal:(options:any)=>{context.modal=options;}};
  vm.runInNewContext(readFileSync(file,'utf8'),context);
  return {view:context.window[name],elements,calls,notices,context};
}

test('lead popup offers all three recipients, requires a choice and preserves queued choices offline',async()=>{
  const {view,elements,calls,notices,context}=controller('public/js/views/leads.js','LeadsView');
  elements['asgn-leader-customer']={value:''};
  await view.openAssignForCustomer('customer-1');
  for(const option of ['admin','team_lead','both'])assert.ok(context.modal.content.includes(`value="${option}"`));
  elements['asgn-review-recipient']={value:''};
  await view.submitAssignToLeader();assert.equal(calls.length,0);assert.equal(notices.at(-1)[0],'Choose recipient');
  Object.assign(elements,{'asgn-share-submit':{disabled:false},'asgn-leader-reason':{value:'Review'},'asgn-leader-priority':{value:'HIGH'},'asgn-leader-notes':{value:'Context'}});
  view.fetchLeads=async()=>{};
  for(const recipient of ['admin','team_lead','both']){
    elements['asgn-review-recipient'].value=recipient;
    await view.submitAssignToLeader();
    assert.equal(calls.at(-1)[1].recipient,recipient);assert.equal(elements['asgn-share-submit'].disabled,false);
  }
  context.SyncEngine.isOnline=false;elements['asgn-review-recipient'].value='both';
  await view.submitAssignToLeader();assert.equal(calls.at(-1)[3].recipient,'both');
});

test('sharing page offers recipient choices and submits the selected reviewer',async()=>{
  const {view,elements,calls,context}=controller('public/js/views/lead_transfer.js','LeadTransferView');
  context.Auth.getUser=()=>({role:'agent'});view.initData=async()=>{};
  const container={innerHTML:''};await view.render(container);
  for(const option of ['admin','team_lead','both'])assert.ok(container.innerHTML.includes(`value="${option}"`));
  Object.assign(elements,{'transfer-cust-select':{value:'customer-1'},'transfer-reason':{value:'Review'},'transfer-notes':{value:''},'transfer-recipient':{value:'both'},'transfer-share-submit':{disabled:false}});
  view.render=async()=>{};
  await view.submitTransferRequest();assert.equal(calls[0][1].recipient,'both');
  assert.equal(elements['transfer-share-submit'].disabled,false);
});
