const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
// One hook store for the header component: every render call forwards to the same cells.
// Effects run synchronously so a render kicks off its status read like React's commit would.
function hooksFor(){
  const cells=[];let i=0;
  const cell=()=>{const n=i++;return cells[n]??(cells[n]={});};
  const same=(a,b)=>a&&b&&a.length===b.length&&a.every((v,j)=>Object.is(v,b[j]));
  return {
    beginRender:()=>{i=0;},
    useState:init=>{const s=cell();if(!('v' in s))s.v=typeof init==='function'?init():init;return[s.v,v=>{s.v=typeof v==='function'?v(s.v):v;}];},
    useRef:init=>{const s=cell();if(!('v' in s))s.v={current:init};return s.v;},
    useMemo:(fn,deps)=>{const s=cell();if(!('v' in s)||!same(deps,s.deps))s.v=fn();s.deps=deps;return s.v;},
    useEffect:(fn,deps)=>{const s=cell();if(!('e' in s)||!same(deps,s.deps)){s.e=true;s.deps=deps;fn();}},
  };
}
const flush=()=>new Promise(r=>setImmediate(r));

test('header shortcut opens once, targets the existing pane and ignores a departed session',async()=>{
  let mod, registration, Body, tabs=[], calls=[], rpc=[];
  const status=id=>({ok:true,value:{status:'ok',files:id==='here'?[{id:'f1',x:' ',y:'M',path:'a.js'}]:[]}});
  const React=Object.assign({createElement:(type,props,...children)=>({type,props,children})},hooksFor());
  vm.runInNewContext(fs.readFileSync(require.resolve('../client.js'),'utf8'),{window:{__ModuleLoader__:{load:m=>mod=m}},AbortController,setTimeout,clearTimeout,setInterval,clearInterval});
  const plugin=mod.factory(()=>React);
  plugin.apply({locale:{bind:()=>k=>k,register(){}},effect:fn=>fn(),sidebarRightTabs:{register(){}},sidebarRight:{mounted:{getSnapshot:()=> 'here'},tabsIn:()=>tabs,openTab:(...args)=>calls.push(args)},slots:{inject:(k,fn)=>fn(),register:(r,c)=>{if(r.name==='conversation.session.header.utilities'){registration=r;Body=c;}}},
    connection:{rpc:{call:(route,name,payload,signal)=>{rpc.push([route,name,payload,signal]);return Promise.resolve(status(payload.args.sessionId));}}}});
  assert.equal(registration.order,-9);
  const buttons=id=>{React.beginRender();return Body({sessionId:id}).children.filter(c=>c.type==='button');};
  const dot=b=>b.children.some(c=>c?.props?.className==='gg-header-dot');
  // Before the first read settles there is no verdict yet: no dot and the plain label.
  const before=buttons('here');
  assert.deepEqual(Array.from(before,b=>b.props['aria-label']),['openWorkspace','openGraph']);
  assert.equal(dot(before[0]),false);
  await flush();
  // Session-scoped status RPC, aborted through a signal, never a path from the client.
  assert.equal(rpc[0][0],'/api');assert.equal(rpc[0][1],'gitGraph/status');assert.deepEqual(Object.keys(rpc[0][2]),['args']);assert.equal(rpc[0][2].args.sessionId,'here');assert.equal(typeof rpc[0][3].aborted,'boolean');
  // Uncommitted files light the dot and the label names the count for assistive tech.
  const dirty=buttons('here')[0];
  assert.equal(dot(dirty),true);assert.equal(dirty.props['aria-label'],'openWorkspace · fileCount');assert.equal(dirty.props.title,dirty.props['aria-label']);
  assert.equal(dot(buttons('here')[1]),false,'the graph button never carries a dot');
  const button=id=>buttons(id)[1];
  assert.equal(button('here').props['aria-label'],'openGraph');
  button('here').props.onClick(); assert.equal(calls[0][0],'git-graph'); assert.equal(calls[0][1],undefined);
  tabs=[{kind:'git-graph',id:'tab-in-other-pane'}]; button('here').props.onClick();assert.equal(calls[1][1].replaceTab,tabs[0].id);
  button('old').props.onClick();assert.equal(calls.length,2);
  const ws=id=>buttons(id)[0];ws('here').props.onClick();assert.equal(calls[2][0],'git-working-tree');assert.equal(calls[2][1],undefined);
  tabs.push({kind:'git-working-tree',id:'workspace-tab'});ws('here').props.onClick();assert.equal(calls[3][1].replaceTab,'workspace-tab');
  ws('old').props.onClick();assert.equal(calls.length,4);
  // A clean repository for another session reads as clean once its own status settles.
  await flush();
  assert.equal(dot(ws('old')),false);assert.equal(ws('old').props['aria-label'],'openWorkspace');
  assert.equal(rpc.at(-1)[1],'gitGraph/status');assert.equal(rpc.at(-1)[2].args.sessionId,'old');
});

test('workspaceDirty needs at least one listed file, partial listings included',()=>{
  const m={exports:{}};vm.runInNewContext(fs.readFileSync(require.resolve('../client.js'),'utf8'),{module:m});
  const {workspaceDirty}=m.exports;
  assert.equal(workspaceDirty(undefined),false);assert.equal(workspaceDirty({status:'not-repo'}),false);
  assert.equal(workspaceDirty({files:[]}),false);assert.equal(workspaceDirty({files:[{}],truncated:true}),true);
});
