// Renders the history pane through its registered slot with a hooks simulator whose
// effects run at once: a folder outside Git offers its child repositories, picking one
// re-queries with the opaque tag, and the switch button returns to the picker.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const React={createElement:(type,props,...children)=>({type,props:props||{},children:children.flat(Infinity).filter(c=>c!=null&&c!==false)}),Fragment:Symbol('Fragment')};
const cells=[];let i=0;
const same=(a,b)=>a&&b&&a.length===b.length&&a.every((v,j)=>Object.is(v,b[j]));
const hooks={
  begin(){i=0;},
  useState:init=>{const n=i++,s=cells[n]??(cells[n]={});if(!('v' in s))s.v=typeof init==='function'?init():init;return[s.v,v=>{s.v=typeof v==='function'?v(s.v):v;}];},
  // Refs hold a stand-in pane so the width probe effect can run without a DOM.
  useRef:init=>{const n=i++,s=cells[n]??(cells[n]={});if(!('v' in s))s.v={current:init??{clientWidth:600}};return s.v;},
  useMemo:(fn,deps)=>{const n=i++,s=cells[n]??(cells[n]={});if(!('v' in s)||!same(deps,s.deps))s.v=fn();s.deps=deps;return s.v;},
  useEffect:(fn,deps)=>{const n=i++,s=cells[n]??(cells[n]={});if(!('e' in s)||!same(deps,s.deps)){s.e=true;s.deps=deps;fn();}},
  useLayoutEffect(){},useId:()=>'id',
};
for(const n of ['useState','useRef','useMemo','useEffect','useLayoutEffect','useId'])React[n]=hooks[n];

const calls=[];
const empty={commits:[],page:{nextCursor:null},merged:{branches:[],hiddenHashes:[],partial:false}};
const connection={rpc:{call:async(url,method,body)=>{calls.push([method,{...body.args}]);
  return {ok:true,value:body.args.repo?{status:'ok',repo:'alpha',branch:'main',head:null,...empty}:{status:'not-repo',...empty,repos:[{name:'alpha',tag:'a'.repeat(32)},{name:'beta',tag:'b'.repeat(32)}],reposTruncated:false}};}}};
const slots=[];
const ctx={effect(fn){fn();},connection,locale:{register(){},bind:()=>(k,p)=>p?`${k}:${Object.values(p).join('/')}`:k},sidebarRightTabs:{register:()=>()=>{}},
  sidebarRight:{mounted:{getSnapshot:()=> 's'},tabsIn:()=>[],openTab(){}},
  slots:{inject(s,fn){fn();},register:(opts,Comp)=>{slots.push({id:opts.key||opts.id,name:opts.name,Comp});return()=>{};}}};
vm.runInNewContext(fs.readFileSync(require.resolve('../client.js'),'utf8'),{window:{__ModuleLoader__:{load:m=>{m.factory(name=>{if(name==='react')return React;throw new Error('unexpected require '+name);}).apply(ctx);}}},
  queueMicrotask,setInterval,clearInterval,setTimeout,clearTimeout,console,AbortController,ResizeObserver:class{observe(){}disconnect(){}},
  Object,Array,String,Number,JSON,Math,Map,Set,Promise,Symbol,Error,RegExp,Date});

test('a non-repository folder lists its child repositories; picking one loads its graph by tag',async()=>{
  const {Comp}=slots.find(s=>s.name==='sidebar.right.pane.tab'&&s.id==='dsh-plugin-git-graph');
  const session={useSessions:sel=>sel({byId:{s:{cwd:process.env.HOME}}}),useTabInfo:()=>({tab:{actions:{bindCommands(){}}}})};
  // The slot body only builds the History element; render that element like React would.
  const render=()=>{hooks.begin();const el=Comp({sessionId:'s',...session,t:ctx.locale.bind()});return el.type(el.props);};
  const find=(el,pred)=>{if(el==null||typeof el!=='object')return null;if(Array.isArray(el)){for(const e of el){const r=find(e,pred);if(r)return r;}return null;}
    if(pred(el))return el;return find(el.children,pred);};
  const settle=async()=>{await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));};
  const pick=tree=>find(tree,el=>el.props?.className==='gg-repos');
  const labels=tree=>{const p=pick(tree);return find(p,el=>el.type==='ul').children.map(li=>find(li,el=>el.type==='button').children[0]);};

  let tree=render();await settle();tree=render();
  assert.deepEqual(calls[0],['gitGraph/history',{sessionId:'s'}]);
  assert.deepEqual(labels(tree),['alpha','beta'],'the child repositories are offered by name');
  assert.ok(find(tree,el=>el.props?.role==='status'&&el.children[0]==='childScope:2'),'the status line counts the repositories');
  assert.equal(find(tree,el=>el.type==='button'&&el.children[0]==='changeRepo'),null,'no switch button before a choice');

  find(pick(tree),el=>el.type==='button').props.onClick();
  tree=render();await settle();tree=render();
  assert.deepEqual(calls.at(-1),['gitGraph/history',{sessionId:'s',repo:'a'.repeat(32)}]);
  assert.equal(pick(tree),null,'the picker gives way to the graph');
  const context=find(tree,el=>el.props?.className==='gg-context');assert.equal(context.children[0],'alpha · main');
  find(tree,el=>el.type==='button'&&el.children[0]==='changeRepo').props.onClick();
  tree=render();await settle();tree=render();
  assert.deepEqual(calls.at(-1),['gitGraph/history',{sessionId:'s'}]);
  assert.deepEqual(labels(tree),['alpha','beta']);
});
