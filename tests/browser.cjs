// Real CM6 + installed Obsidian app.css + community theme. No Obsidian app launch.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const deps=process.env.QUOTE_TEST_DEPS;
if(!deps)throw Error('Set QUOTE_TEST_DEPS to temporary CodeMirror/esbuild node_modules.');
const esbuild=require(path.join(deps,'esbuild')),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dir=root,runtime=path.join(dir,'main.js');
function installedAppCss(){
 const asar=process.env.OBSIDIAN_APP_ASAR||'/Applications/Obsidian.app/Contents/Resources/obsidian.asar';
 const data=fs.readFileSync(asar),size=data.readUInt32LE(4),jsonSize=data.readUInt32LE(12);
 const header=JSON.parse(data.subarray(16,16+jsonSize).toString()),entry=header.files['app.css'];
 if(!entry||entry.unpacked)throw Error('Could not find packaged Obsidian app.css');
 const start=8+size+Number(entry.offset);const css=data.subarray(start,start+entry.size).toString();
 assert.ok(css.includes('.HyperMD-quote:before')&&css.includes('.cm-blockquote-border:before'));
 return css;
}
const entry=`
const {EditorState,StateField,StateEffect,Compartment,Prec}=require('@codemirror/state');
const {EditorView,Decoration,lineNumbers}=require('@codemirror/view');
const {markdown}=require('@codemirror/lang-markdown');
const obsidian=require('obsidian'),core=require(${JSON.stringify(path.join(dir,'src/core.js'))});
const QuoteSource=require(${JSON.stringify(runtime)});
let view,compartment,opened=[],measureCalls=0;const originalMeasure=EditorView.prototype.requestMeasure;EditorView.prototype.requestMeasure=function(...args){measureCalls++;return originalMeasure.apply(this,args)};const p=new QuoteSource();p.manifest={version:'0.4.11'};
p.app={workspace:{getLeavesOfType:()=>[],getActiveFile:()=>({path:'target.md'}),openLinkText:(...args)=>opened.push(args),getActiveViewOfType:()=>({containerEl:document.getElementById('host'),editor:{getValue:()=>view?.state.doc.toString()||''}}),on:()=>{}},vault:{on:()=>{},getAbstractFileByPath:path=>({path,extension:'md'}),getMarkdownFiles(){throw Error('Quote rendering must not enumerate the vault')},cachedRead(){throw Error('Quote rendering must not read notes')}}};p.onload();
// Native token fixture: first > is transparent. Formatting delimiters are
// hidden independently while source text remains real editor text. Border
// geometry comes from actual app.css; no synthetic enclosing quote wrapper.
const nativeHideEffect=StateEffect.define();
const nativeHideField=StateField.define({create:()=>false,update(value,tr){
 for(const effect of tr.effects)if(effect.is(nativeHideEffect))return effect.value;
 return tr.selection?false:value;
}});
function nativeTokens(state){
 const ranges=[];const live=state.field(obsidian.editorLivePreviewField);
 for(let n=1;n<=state.doc.lines;n++){
  const line=state.doc.line(n);if(!/^>/.test(line.text))continue;
  const selected=state.selection.ranges.some(r=>r.from<=line.to&&r.to>=line.from);
  ranges.push(Decoration.line({attributes:{class:'HyperMD-quote HyperMD-quote-1',style:'text-indent:-1.25em;padding-inline-start:1.25em;'}}).range(line.from));
  ranges.push(Decoration.mark({class:'cm-formatting cm-formatting-quote cm-quote cm-quote-1'+(live&&!selected?' cm-transparent':'')}).range(line.from,line.from+1));
 }
 for(const source of core.sourceLines(state.doc.toString())){
  const line=state.doc.lineAt(source.from),selected=state.selection.ranges.some(r=>r.from<=line.to&&r.to>=line.from);
  if(live&&!selected&&state.field(nativeHideField)){
   ranges.push(Decoration.replace({inclusive:false}).range(source.contentFrom,source.contentTo));
  }else if(live&&!selected){
   ranges.push(Decoration.replace({}).range(source.contentFrom,source.contentFrom+3));
   ranges.push(Decoration.mark({class:'cm-em cm-hmd-internal-link',tagName:'a',attributes:{href:'#'}}).range(source.contentFrom+3,source.contentTo-3));
   ranges.push(Decoration.replace({}).range(source.contentTo-3,source.contentTo));
  }
  else ranges.push(Decoration.mark({class:'cm-em'}).range(source.contentFrom,source.contentTo));
 }
 return Decoration.set(ranges,true);
}
const tokens=StateField.define({create:nativeTokens,update(value,tr){return tr.docChanged||tr.selection||tr.startState.field(obsidian.editorLivePreviewField)!==tr.state.field(obsidian.editorLivePreviewField)||tr.startState.field(nativeHideField)!==tr.state.field(nativeHideField)?nativeTokens(tr.state):value},provide:f=>EditorView.decorations.from(f)});
const legacySourceField=StateField.define({
 create(state){return Decoration.set(core.sourceLines(state.doc.toString()).map(line=>Decoration.line({attributes:{class:'quote-source-line'}}).range(line.from)),true)},
 update(value,tr){return tr.docChanged?this.create(tr.state):value},provide:f=>EditorView.decorations.from(f)
});
const legacyTheme=EditorView.baseTheme({'.quote-source-line':{textAlign:'right'}});
window.audit={mount(doc,live=true,legacy=false){
 if(view)view.destroy();document.body.innerHTML='<div class="markdown-source-view mod-cm6 is-live-preview cm-s-obsidian" style="font-size:18px" id="host"></div>';
 compartment=new Compartment();
 view=new EditorView({parent:document.getElementById('host'),state:EditorState.create({doc,extensions:[markdown(),lineNumbers(),EditorView.lineWrapping,obsidian.editorLivePreviewField.init(()=>live),nativeHideField,Prec.high(tokens),EditorView.domEventHandlers({mousedown(event){if(!event.target.closest('.cm-hmd-internal-link'))return false;event.preventDefault();return true},click(event,editor){if(event.target.closest('.cm-line.HyperMD-quote'))editor.dispatch({effects:nativeHideEffect.of(false)});const link=event.target.closest('.cm-hmd-internal-link');if(!link)return false;event.preventDefault();opened.push([link.textContent,'target.md']);return true}}),compartment.of(legacy?[legacySourceField,legacyTheme]:p.extensions)]})});
},text:()=>view.state.doc.toString(),edit:(from,to,insert)=>view.dispatch({changes:{from,to,insert}}),cursor:pos=>{view.dispatch({selection:{anchor:pos}});view.focus()},
 toggleLive:value=>view.dispatch({effects:obsidian.setLive.of(value)}),
 sources:()=>[...document.querySelectorAll('.quote-source-inline')].map(e=>({text:e.textContent,align:getComputedStyle(e).textAlign,size:getComputedStyle(e).fontSize,opacity:e.querySelector('.quote-source-text')&&getComputedStyle(e.querySelector('.quote-source-text')).opacity})),
 geometry(){return [...document.querySelectorAll('.cm-line.HyperMD-quote')].map(e=>{
 const pos=view.posAtDOM(e),block=view.lineBlockAt(pos),r=e.getBoundingClientRect();return {text:e.textContent,source:view.state.field(p.extensions[0][0]).sources.some(l=>l.from===view.state.doc.lineAt(pos).from),align:getComputedStyle(e).textAlign,width:r.width,domTop:r.top-view.documentTop,cmTop:block.top,domHeight:r.height,cmHeight:block.height};
 })},
 nativeSourceRows:()=>[...document.querySelectorAll('.cm-line.HyperMD-quote')].filter(e=>{const pos=view.posAtDOM(e);return view.state.field(p.extensions[0][0]).sources.some(l=>l.from===view.state.doc.lineAt(pos).from)}),
 nativeHide:value=>view.dispatch({effects:nativeHideEffect.of(value)}),
 expectsSource:()=>{const state=view.state,line=state.field(p.extensions[0][0]).sources.find(line=>window.audit.nativeSourceRows().some(row=>state.doc.lineAt(view.posAtDOM(row)).from===line.from));return !!line&&!state.selection.ranges.some(r=>r.from<=line.to&&r.to>=line.from)},
 upgrade:()=>view.dispatch({effects:compartment.reconfigure(p.extensions)}),
 measureCalls:()=>measureCalls,
 opened:()=>opened,scrollTo(pos){view.dispatch({effects:EditorView.scrollIntoView(pos)})},
 sourceState(){return view.state.field(p.extensions[0][0]).sources.map(l=>view.state.doc.sliceString(l.contentFrom,l.contentTo))},
 addRecycledClasses(){for(const row of document.querySelectorAll('.cm-line.HyperMD-quote'))if(!row.querySelector('.quote-source-inline'))row.classList.add('quote-source-line')},
 status(){p.commands.find(c=>c.id==='check-status').callback();return window.notice},
 paste(raw){const posToOffset=p=>view.state.doc.line(p.line+1).from+p.ch,offsetToPos=n=>{const l=view.state.doc.lineAt(n);return {line:l.number-1,ch:n-l.from}};
 const editor={getValue:()=>view.state.doc.toString(),getCursor:which=>offsetToPos(which==='from'?view.state.selection.main.from:view.state.selection.main.to),posToOffset,offsetToPos,setCursor:p=>view.dispatch({selection:{anchor:posToOffset(p)}}),transaction:({changes})=>view.dispatch({changes:changes.map(c=>({from:posToOffset(c.from),to:posToOffset(c.to||c.from),insert:c.text}))})};
 p.copy={text:core.normalize(raw),path:'Books/粘贴来源.md'};const evt={defaultPrevented:false,clipboardData:{files:[],getData:()=>raw},preventDefault(){this.defaultPrevented=true}};p.onPaste(evt,editor,{file:{path:'目标.md'}});return evt.defaultPrevented;
}};
`;
const obsidian=`const {StateField,StateEffect}=require('@codemirror/state');const setLive=StateEffect.define();module.exports={setLive,editorLivePreviewField:StateField.define({create:()=>true,update(v,tr){for(const e of tr.effects)if(e.is(setLive))v=e.value;return v}}),Plugin:class{constructor(){this.extensions=[];this.commands=[]}registerEditorExtension(e){this.extensions.push(e)}registerDomEvent(){}registerEvent(){}addCommand(c){this.commands.push(c)}},MarkdownView:class{},Notice:class{constructor(t){window.notice=t}}};`;
(async()=>{
 const css=installedAppCss();
 const bundle=await esbuild.build({stdin:{contents:entry,resolveDir:root},bundle:true,write:false,format:'iife',nodePaths:[deps],plugins:[{name:'host',setup(b){b.onResolve({filter:/^obsidian$/},()=>({path:'obsidian',namespace:'host'}));b.onLoad({filter:/.*/,namespace:'host'},()=>({contents:obsidian,resolveDir:path.dirname(deps)}))}}]});
 const browser=await chromium.launch({headless:true,executablePath:process.env.QUOTE_BROWSER});try{
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setContent('<body class="theme-light" style="--theme-color:#23b4d0;--blockquote-border-color:#23b4d0"></body>');
 await page.addStyleTag({content:css});await page.addStyleTag({content:fs.readFileSync(process.env.QUOTE_THEME,'utf8')});
 await page.addStyleTag({content:'html,body{height:100%;min-height:100%}body{display:block;height:100vh;overflow:hidden}.markdown-source-view{display:block;height:auto;width:100%}.markdown-source-view .cm-scroller{height:650px;overflow:auto}.markdown-source-view .cm-content{font-family:Arial;font-size:18px;line-height:1.6}'});
 await page.addScriptTag({content:bundle.outputFiles[0].text});
 const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))));
 const assertSurface=async()=>{
  const result=await page.evaluate(()=>{
   const source=window.audit.nativeSourceRows()[0],rows=[...document.querySelectorAll('.cm-line.HyperMD-quote')],body=rows.findLast(e=>e!==source),a=getComputedStyle(source),b=getComputedStyle(body),ar=source.getBoundingClientRect(),br=body.getBoundingClientRect();
   const borderCount=row=>[row,...row.querySelectorAll('*')].reduce((count,e)=>count+['','::before','::after'].filter(p=>{const s=getComputedStyle(e,p);return (p===''||!['none','normal'].includes(s.content))&&parseFloat(s.borderInlineStartWidth)>0&&s.display!=='none'}).length,0);
   const before=getComputedStyle(source,'::before'),bodyBefore=getComputedStyle(body,'::before'),widget=source.querySelector('.quote-source-inline'),link=widget?.querySelector('a'),wr=widget?.getBoundingClientRect(),lr=link?.getBoundingClientRect();
   let visible=!!link;for(let e=link;e&&source.contains(e);e=e.parentElement){const s=getComputedStyle(e);if(s.display==='none'||s.visibility==='hidden'||Number(s.opacity)===0)visible=false;}
   return {native:source.matches('.cm-line.HyperMD-quote'),background:a.backgroundColor,bodyBackground:b.backgroundColor,ownBorder:a.borderInlineStartWidth,border:before.borderInlineStartWidth,bodyBorder:bodyBefore.borderInlineStartWidth,sourceBorderCount:borderCount(source),bodyBorderCount:borderCount(body),gap:ar.top-br.bottom,left:ar.left-br.left,right:ar.right-br.right,widgets:document.querySelectorAll('.quote-source-attribution').length,lineAlign:a.textAlign,inlineAlign:widget&&getComputedStyle(widget).textAlign,labelGap:lr&&ar.right-(parseFloat(a.paddingRight)||0)-lr.right,overlap:wr&&wr.bottom-ar.bottom,prefix:!!source.querySelector('.cm-formatting-quote'),expectsSource:window.audit.expectsSource(),hasSource:!!widget,visible:visible&&lr.width>2&&lr.height>2,sourceText:link?.textContent};
  });
  assert.equal(result.native,true);assert.equal(result.widgets,0);assert.notEqual(result.lineAlign,'right','source CM line must retain native alignment');assert.equal(result.prefix,true);assert.equal(result.hasSource,result.expectsSource,'expected source must exist before any corrective click: '+JSON.stringify(result));if(result.expectsSource){assert.equal(result.visible,true,'source link must be visible without clicking: '+JSON.stringify(result));assert.ok(result.sourceText?.trim());}if(result.hasSource){assert.equal(result.inlineAlign,'right');assert.ok(Math.abs(result.labelGap)<1.5,JSON.stringify(result));assert.ok(result.overlap<1.5,JSON.stringify(result));}assert.equal(result.background,result.bodyBackground);assert.notEqual(result.background,'rgba(0, 0, 0, 0)');assert.equal(result.ownBorder,'0px');assert.equal(result.border,result.bodyBorder);assert.ok(parseFloat(result.border)>0);assert.equal(result.sourceBorderCount,1,JSON.stringify(result));assert.equal(result.bodyBorderCount,1,JSON.stringify(result));
  for(const key of ['gap','left','right'])assert.ok(Math.abs(result[key])<1,JSON.stringify(result));
 };
 const short='正文\n> node "/example/archive/seasonal-notes/observations/collect-notes.cjs" --apply\n> *[[Field Notes 春季观察记录]]*';
 // Reproduce click-to-recover with a later native Markdown replacement.
 if(process.env.QUOTE_REPRO_MISSING_SOURCE==='1'){
  await page.evaluate(d=>window.audit.mount(d),short);await settle();
  assert.equal((await page.evaluate(()=>window.audit.sources())).length,1);
  await page.evaluate(()=>window.audit.edit(0,0,'\n'));await page.evaluate(()=>window.audit.nativeHide(true));await settle();
  assert.equal((await page.evaluate(()=>window.audit.sources())).length,0,'0.4.9 source disappears after overlapping native render');
  await page.locator('.cm-line.HyperMD-quote').last().click();await settle();
  assert.equal(await page.evaluate(()=>window.audit.nativeSourceRows()[0].textContent.includes('Field Notes 春季观察记录')),true,'clicking the quote makes source text visible again');
  console.log('REPRODUCED 0.4.9: source disappears after native replacement update and returns only on quote click');return;
 }
 await page.evaluate(d=>window.audit.mount(d,true,true),short);await settle();
 assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.quote-source-line')).textAlign),'right');
 await page.evaluate(()=>window.audit.upgrade());await settle();await assertSurface();
 await page.evaluate(()=>window.audit.addRecycledClasses());await settle();
 for(const row of await page.evaluate(()=>window.audit.geometry()))assert.notEqual(row.align,'right');await assertSurface();
 console.log('PASS in-place upgrade from the legacy line theme neutralizes retained style modules and stale row classes');
 for(const width of [1100,472,390])for(const dark of [false,true]){
  await page.setViewportSize({width,height:1000});await page.evaluate(([d,text])=>{document.body.className=d?'theme-dark':'theme-light';window.audit.mount(text)},[dark,short]);await settle();await assertSurface();
  const source=(await page.evaluate(()=>window.audit.sources()))[0];assert.equal(source.align,'right');assert.equal(source.size,'18px');assert.equal(source.opacity,'0.78');
 }
 console.log('PASS actual Obsidian app.css + theme: desktop/mobile, light/dark, body/source each retain exactly one native pseudo border');

 await page.evaluate(()=>document.body.className='theme-light');
 const doc='前面的正文\n\n> '+'用于检查编辑换行的长引用正文。'.repeat(25)+'\n> 第二行引用。\n> *[[来源笔记]]*\n\n后文';
 for(const width of [1100,472,390]){
  await page.setViewportSize({width,height:1000});await page.evaluate(d=>window.audit.mount(d),doc);await settle();
  for(let n=0;n<20;n++){
   await page.evaluate(n=>{const at=window.audit.text().indexOf('> ');window.audit.edit(at,at,'\n');if(n%2)window.audit.edit(0,0,'编辑')},n);await settle();
   const rows=await page.evaluate(()=>window.audit.geometry());assert.equal(rows.filter(r=>r.source).length,1);
   for(const row of rows){assert.notEqual(row.align,'right');assert.ok(row.width>width*.7);assert.ok(Math.abs(row.domTop-row.cmTop)<2,JSON.stringify(row));assert.ok(Math.abs(row.domHeight-row.cmHeight)<2,JSON.stringify(row));}
   await assertSurface();
  }
 }
 console.log('PASS 60 edits above long wrapped quotes: native line alignment, measured height, right-aligned inline source and continuous borders pass together');
 // Reproduce 0.4.8's failure mode: a recycled CM line can carry a stale source
 // class. New styling must be incapable of aligning that body line to the right.
 await page.evaluate(()=>window.audit.addRecycledClasses());
 const legacy=await page.addStyleTag({content:'.cm-line.quote-source-line{text-align:right!important}'});
 assert.ok((await page.evaluate(()=>window.audit.geometry())).some(row=>!row.source&&row.align==='right'));
 await legacy.evaluate(node=>node.remove());await settle();
 for(const row of await page.evaluate(()=>window.audit.geometry()))assert.notEqual(row.align,'right');await assertSurface();
 console.log('PASS stale source classes cannot change quote-body alignment with the current stylesheet');
 // Use real keyboard input, not just programmatic transactions. The new blank
 // line and caret must remain above the quote, as in the user's screenshot.
 for(const width of [1100,472,390]){
  await page.setViewportSize({width,height:1000});await page.evaluate(d=>window.audit.mount(d),doc);await settle();
  for(let n=0;n<8;n++){
   const oldLength=await page.evaluate(()=>window.audit.text().length);
   await page.evaluate(()=>window.audit.cursor(window.audit.text().indexOf('\n')));await page.keyboard.press('Enter');await page.evaluate(()=>window.audit.nativeHide(true));await settle();
   assert.equal(await page.evaluate(()=>window.audit.text().length),oldLength+1);
   await assertSurface();for(const row of await page.evaluate(()=>window.audit.geometry()))assert.notEqual(row.align,'right');
   await page.keyboard.press('Backspace');await page.evaluate(()=>window.audit.nativeHide(true));await settle();assert.equal(await page.evaluate(()=>window.audit.text().length),oldLength);await assertSurface();
  }
 }
 console.log('PASS 24 real Enter/Backspace cycles above quotes preserve body wrapping, right alignment, gray background and exactly one border');

 // A renderer can update after the document transaction, without changing
 // the selection. Check every frame boundary before any corrective action.
 for(const hidden of [false,true,false,true]){
  await page.evaluate(value=>window.audit.nativeHide(value),hidden);await settle();await assertSurface();
  assert.equal(await page.locator('.quote-source-inline a').count(),1);
 }
 await page.waitForTimeout(100);await assertSurface();
 await page.locator('.quote-source-inline a').click();
 assert.equal((await page.evaluate(()=>window.audit.opened())).at(-1)[0],'来源笔记');
 console.log('PASS delayed native replacement redraws retain one visible, clickable source without refocusing');

 await page.evaluate(d=>window.audit.mount(d),short);await settle();try{await page.locator('.quote-source-inline a').click({timeout:3000})}catch(error){
 await page.screenshot({path:path.join(require('node:os').tmpdir(),'quote-native-click-failure.png')});
 console.log(await page.evaluate(()=>[document.documentElement,document.body,document.querySelector('#host'),document.querySelector('.cm-editor'),document.querySelector('.cm-scroller'),document.querySelector('.quote-source-inline').closest('.cm-line'),document.querySelector('.quote-source-inline a')].map(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {tag:e.tagName,cls:e.className,rect:{x:r.x,y:r.y,w:r.width,h:r.height},pointer:s.pointerEvents,position:s.position,overflow:s.overflow}})));
 throw error;
 }assert.equal((await page.evaluate(()=>window.audit.opened())).at(-1)[0],'Field Notes 春季观察记录');
 await page.evaluate(()=>window.audit.cursor(window.audit.text().indexOf('Field Notes')));await settle();assert.equal((await page.evaluate(()=>window.audit.sources())).length,0);await assertSurface();
 await page.keyboard.type('编辑');await settle();await assertSurface();assert.ok((await page.evaluate(()=>window.audit.text())).includes('编辑Field'));
 await page.evaluate(()=>window.audit.cursor(0));await settle();await assertSurface();
 await page.evaluate(()=>window.audit.toggleLive(false));assert.equal((await page.evaluate(()=>window.audit.sources())).length,0);
 await page.evaluate(()=>window.audit.toggleLive(true));await settle();assert.equal((await page.evaluate(()=>window.audit.sources())).length,1);await assertSurface();
 console.log('PASS attribution stays a native editable quote row, link navigation and source/live mode switches preserve it');
 for(const width of [472,390]){
  await page.setViewportSize({width,height:1000});await page.evaluate(text=>window.audit.mount(text),'正文\n> 引用正文\n> *[['+'很长的来源标题用于检查行高和换行。'.repeat(10)+']]*');await settle();await assertSurface();
  const rows=await page.evaluate(()=>window.audit.geometry());for(const row of rows){assert.ok(Math.abs(row.domTop-row.cmTop)<2,JSON.stringify(row));assert.ok(Math.abs(row.domHeight-row.cmHeight)<2,JSON.stringify(row));}
 }
 console.log('PASS wrapped source labels fit their own native row without overlapping following content');
 await page.setViewportSize({width:1100,height:1000});await page.evaluate(d=>window.audit.mount(d),short);await settle();
 for(const width of [472,390,1100,390]){await page.setViewportSize({width,height:1000});await settle();await assertSurface();}
 const beforeIdle=await page.evaluate(()=>window.audit.measureCalls());await page.waitForTimeout(250);
 const idleDelta=(await page.evaluate(()=>window.audit.measureCalls()))-beforeIdle;assert.ok(idleDelta<=4,'sizing must settle instead of measuring continuously: '+idleDelta);
 console.log('PASS resizing the same editor preserves inline alignment; idle sizing settles without vault reads');


 await page.evaluate(()=>{window.audit.mount('> ');window.audit.cursor(2)});assert.equal(await page.evaluate(()=>window.audit.paste('跨笔记引用')),true);assert.match(await page.evaluate(()=>window.audit.text()),/> 跨笔记引用  \n> \*\[\[粘贴来源\]\]\*/);
 await page.evaluate(()=>window.audit.cursor(0));await settle();await assertSurface();console.log('PASS generated plugin paste keeps native quote Markdown and one undo operation');
 const long=Array.from({length:200},(_,i)=>`第${i}段正文\n> 引用${i}。\n> *[[来源${i}]]*\n`).join('\n');await page.evaluate(d=>window.audit.mount(d),long);await settle();await page.evaluate(()=>window.audit.scrollTo(window.audit.text().indexOf('第150段')));await settle();await page.evaluate(()=>window.audit.edit(0,0,'一行\n'));await settle();assert.equal((await page.evaluate(()=>window.audit.sourceState())).length,200);
 const geometry=await page.evaluate(()=>window.audit.geometry());for(const row of geometry)assert.ok(Math.abs(row.domTop-row.cmTop)<2,JSON.stringify(row));console.log('PASS virtual scrolling and edits outside viewport retain source offsets');
 await page.evaluate(d=>window.audit.mount(d),short);await settle();await page.addStyleTag({content:fs.readFileSync(path.join(dir,'styles.css'),'utf8')});await assertSurface();assert.match(await page.evaluate(()=>window.audit.status()),/CSS file: loaded/);
 await page.screenshot({path:process.env.QUOTE_TEST_SCREENSHOT||path.join(require('node:os').tmpdir(),'quote-source-coupled.png')});assert.deepEqual(errors,[]);console.log('PASS actual plugin CSS and bundled styling both preserve native borders; no browser errors');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
