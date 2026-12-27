const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const pluginDir=path.resolve(__dirname,".."),core=require(path.join(pluginDir,"src/core.js"));
let passed=0;async function test(name,fn){await fn();console.log(`PASS ${name}`);passed++;}
function editor(value,from=value.length,to=from){return {value,from,to,transactions:0,
    getValue(){return this.value;},getSelection(){return this.value.slice(this.from,this.to);},getCursor(which){return this.offsetToPos(which==="from"?this.from:this.to);},
    posToOffset(p){const lines=this.value.split("\n");return lines.slice(0,p.line).reduce((n,l)=>n+l.length+1,0)+p.ch;},
    offsetToPos(n){const a=this.value.slice(0,n).split("\n");return {line:a.length-1,ch:a.at(-1).length};},
    setCursor(p){this.from=this.to=this.posToOffset(p);},
    transaction({changes}){this.transactions++;const ops=changes.map(c=>({start:this.posToOffset(c.from),end:this.posToOffset(c.to||c.from),text:c.text})).sort((a,b)=>b.start-a.start);
        for(const c of ops)this.value=this.value.slice(0,c.start)+c.text+this.value.slice(c.end);}};}
const notices=[];class Plugin{registerEvent(){}registerDomEvent(){}register(){}addCommand(){}registerEditorExtension(){}addSettingTab(tab){this.settingTab=tab;}}
class PluginSettingTab{constructor(app,plugin){this.app=app;this.plugin=plugin;this.containerEl={empty(){},items:[]};}}
class Setting{constructor(el){this.el=el;this.item={name:"",desc:"",heading:false,buttons:[]};el.items?.push(this.item);}setName(n){this.item.name=n;return this;}setDesc(d){this.item.desc=d;return this;}setHeading(){this.item.heading=true;return this;}addButton(fn){const btn={text:"",onClick(cb){this.cb=cb;return this;},setButtonText(t){this.text=t;return this;},setCta(){return this;},setWarning(){return this;}};fn(btn);this.item.buttons.push(btn);return this;}}
class Notice{constructor(t){notices.push(t);}hide(){}}
const context={require:id=>id==="obsidian"?{Plugin,PluginSettingTab,Setting,Notice,MarkdownView:class {},SuggestModal:class{},editorLivePreviewField:{}}:id==="@codemirror/state"?{StateField:{define:s=>s},Prec:{highest:value=>value}}:id==="@codemirror/view"?{EditorView:{baseTheme:()=>[],decorations:{from:()=>[]}},WidgetType:class{},ViewPlugin:{fromClass:()=>[]},Decoration:{none:[]}}:core,module:{exports:{}},setTimeout,clearTimeout,document:{}};
vm.runInNewContext(fs.readFileSync(path.join(pluginDir,"main.js"),"utf8"),context);const C=context.module.exports;
function plugin(){const p=new C();p.alive=true;p.copy=null;p.reads=0;
    p.app={vault:{getAbstractFileByPath:()=>({path:"Books/很旧的大文件.md",extension:"md"}),getMarkdownFiles:()=>[],cachedRead:async()=>{p.reads++;return "";}}};return p;}
function pasteEvent(text,handled=false){return {defaultPrevented:handled,clipboardData:{files:[],getData:()=>text},preventDefault(){this.defaultPrevented=true;}};}
(async()=>{
await test("普通正文、代码块、行中、已有脚注均不接管",()=>{
    for(const [doc,raw,at]of [["正文","长长的文字"],["> ```js\n> 内容","新内容"],["> 已经有[^quote-source-1]\n> ","内容"],["> 前后", "内容",3],["> ```", "内容"]])
        assert.equal(core.quotePaste(doc,at??doc.length,at??doc.length,raw),null,doc);
    assert.equal(core.quotePaste("",0,0,"> 引用\n普通正文"),null);
    assert.equal(core.quotePaste("> ",2,2,"```js\n代码\n```"),null);
});
await test("引用块多行粘贴保留 > 前缀，忽略空白核对来源",()=>{
    assert.equal(core.quotePaste("> ",2,2,"第一行\n第二行").text,"第一行\n> 第二行");
    assert.equal(core.quotePaste("> ",2,2,"> 第一行\n> 第二行").text,"第一行\n> 第二行");
    assert.equal(core.normalize("> 一行\n> 二行"),"一行二行");assert.equal(core.quotePaste("> ",2,2,"引用[^1]"),null);
});
await test("网页粘贴移除所有空白引用行，但保留每段为独立行",()=>{
    const raw="示例空行\n\n\n由此观之，生命何等壮丽恢宏。\n\n科学证明，积极错觉能够帮助我们实现目标。\n\n\n从某个角度来说，乔伊就像是大卫斯塔尔乔丹。";
    assert.equal(core.hasBlankLines(raw),true);
    assert.equal(core.quotePaste("> ",2,2,raw).text,
        "示例空行\n> 由此观之，生命何等壮丽恢宏。\n> 科学证明，积极错觉能够帮助我们实现目标。\n> 从某个角度来说，乔伊就像是大卫斯塔尔乔丹。");
    assert.equal(core.quotePaste("> ",2,2,"> 第一段\n> \n> \n> 第二段").text,"第一段\n> 第二段");
    assert.equal(core.quotePaste("> ",2,2,"> 原文\n> *[[原始来源]]*") ,null);
});
await test("库内复制在引用下一行补紧凑 Wiki 链接，不读文件；一次操作可撤销",()=>{
    const doc="正文\n\n> \n\n## 后续\n保持内容",at=doc.indexOf("> ")+2;
    const p=plugin(),raw="很早的文件里的长引用，原文件再长也不需要为这次粘贴读取。",e=editor(doc,at,at),evt=pasteEvent(raw);
    p.copy={text:core.normalize(raw),path:"Books/很旧的大文件.md"};p.onPaste(evt,e,{file:{path:"Compose/目标.md"}});
    assert.equal(evt.defaultPrevented,true);assert.match(e.value,/> 很早的文件里的长引用，原文件再长也不需要为这次粘贴读取。 {2}\n> \*\[\[很旧的大文件\]\]\*/);
    assert.doesNotMatch(e.value,/\[\^quote-source-/);assert.match(e.value,/## 后续\n保持内容/);assert.equal(e.transactions,1);assert.equal(p.reads,0);
});
await test("引用末尾链接不重复、旧脚注不被新逻辑改写、特殊路径不猜",()=>{
    const p=plugin(),raw="短引用",e=editor("[^quote-source-1]: 旧脚注\n\n> "),evt=pasteEvent(raw);p.copy={text:core.normalize(raw),path:"Books/来源.md"};
    p.onPaste(evt,e,{file:{path:"Compose/目标.md"}});assert.match(e.value,/> 短引用 {2}\n> \*\[\[来源\]\]\*/);assert.doesNotMatch(e.value,/quote-source-2/);assert.equal(e.transactions,1);
    const existing="> 已有链接 [[来源]]";assert.equal(core.quotePaste(existing,existing.length,existing.length,"另一个引用"),null);
    assert.throws(()=>core.sourceLink("Books/危险#标题.md"));assert.equal(core.sourceLink("Books/正常 空格.md"),"[[正常 空格]]");
});
await test("粘贴已处理或图片时不操作，复制文本不一致不用旧来源",()=>{
    const p=plugin(),e=editor("> ");p.copy={text:"不是本次内容",path:"Books/旧.md"};const evt=pasteEvent("本次内容");p.onPaste(evt,e,{file:{path:"Compose/目标.md"}});assert.equal(evt.defaultPrevented,false);
    p.onPaste(pasteEvent("内容",true),e,{file:{path:"Compose/目标.md"}});assert.equal(e.transactions,0);
    const image=pasteEvent("内容");image.clipboardData.files=[{}];p.onPaste(image,e,{file:{path:"Compose/目标.md"}});assert.equal(e.transactions,0);
});
await test("已带来源的引用复制到新文章时不把中间文章当成出处",()=>{
    const p=plugin(),raw="这段原文已经在中间文章保留了原始来源，不应继续生成来源链。",e=editor("> "),evt=pasteEvent(raw);
    p.copy={text:core.normalize(raw),path:"Compose/B.md",attributed:true};
    p.onPaste(evt,e,{file:{path:"Compose/C.md"}});
    assert.equal(evt.defaultPrevented,false);assert.equal(e.transactions,0);
    assert.equal(core.hasAttributionForSelection("> "+raw+"\n> *[[A]]*",2,2+raw.length),true);
    assert.equal(core.hasAttributionForSelection("> "+raw+"\n> 普通说明",2,2+raw.length),false);
});
await test("带空行的已归属引用只清理空行，不追加中间来源",()=>{
    const p=plugin(),raw="第一段\n\n\n第二段",e=editor("> "),evt=pasteEvent(raw);
    p.copy={text:core.normalize(raw),path:"Compose/B.md",attributed:true};
    p.onPaste(evt,e,{file:{path:"Compose/C.md"}});
    assert.equal(evt.defaultPrevented,true);assert.equal(e.transactions,1);assert.equal(e.value,"> 第一段\n> 第二段");
});
await test("外部网页粘贴也实际清理空行，不依赖匹配到库内来源",async()=>{
    const p=plugin(),raw="网页第一段\n\n\n网页第二段",e=editor("> "),evt=pasteEvent(raw);
    p.lookup=async()=>[];p.onPaste(evt,e,{file:{path:"Compose/C.md"}});
    assert.equal(evt.defaultPrevented,true);assert.equal(e.transactions,1);assert.equal(e.value,"> 网页第一段\n> 网页第二段");
    await new Promise(resolve=>setTimeout(resolve,15));assert.equal(e.transactions,1);
});
await test("异步来源在继续编辑或切换文件后不写错位置",()=>{
    const p=plugin(),e=editor("> 引用文本"),snapshot=e.value,info={file:{path:"Compose/原.md"}};
    e.value+="继续输入";p.attach(e,info,snapshot,snapshot.length,"[[Books/来源]]","Compose/原.md");assert.equal(e.transactions,0);
    e.value=snapshot;info.file.path="Compose/另一个.md";p.attach(e,info,snapshot,snapshot.length,"[[Books/来源]]","Compose/原.md");assert.equal(e.transactions,0);
    info.file.path="Compose/原.md";p.attach(e,info,snapshot,snapshot.length,"[[Books/来源]]","Compose/原.md");assert.equal(e.transactions,1);
});
await test("多来源完整文本匹配，不把短句或部分命中当出处",()=>{
    const raw="这段完整的文字会同时出现在书籍文件和摘抄笔记中需要候选。";
    assert.equal(core.matches(raw,[{path:"Books/a",content:raw},{path:"Clippings/b",content:"> "+raw},{path:"Books/c",content:raw.slice(0,20)}]).length,2);
    assert.equal(core.matches("几个字",[{content:"几个字"}]).length,0);
});
await test("回退查找每次至多24个文件且排除目标和过大文件",async()=>{
    const p=plugin();p.folders=["Books"];const raw="这是一段足够长的引用文字，用来验证有限范围回退读取没有全库扫描。";
    p.app.vault.getMarkdownFiles=()=>Array.from({length:60},(_,i)=>({path:`Books/${i}.md`,stat:{mtime:i,size:i===59?999999:100}}));
    p.app.vault.cachedRead=async()=>{p.reads++;return raw;};const found=await p.lookup(raw,"Books/58.md");assert.equal(p.reads,24);assert.equal(found.length,24);
});
await test("copy 接入记住编辑与阅读来源，复制其他界面内容时清除",()=>{
    const p=plugin();let handler;const raw="这是从阅读视图或编辑器复制的原文。";
    const view={file:{path:"Books/原文.md"},containerEl:{contains:t=>t.inside},editor:{getSelection:()=>raw}};
    const doc={getSelection:()=>({toString:()=>raw})};p.app.workspace={getActiveViewOfType:()=>view};p.registerDomEvent=(d,type,fn)=>{assert.equal(type,"copy");handler=fn;};
    p.hookDocument(doc);handler({target:{inside:true,closest:()=>null}});assert.equal(p.copy.path,"Books/原文.md");assert.equal(p.copy.text,core.normalize(raw));
    handler({target:{inside:false}});assert.equal(p.copy,null);
    handler({target:{inside:true,closest:()=>({})}});assert.equal(p.copy.path,"Books/原文.md");
});
await test("复制引用正文时识别同一引用块已有来源",()=>{
    const p=plugin(),raw="这段正文在当前引用块末尾已经有一个原始来源链接。",anchor={nodeType:1};let handler;
    const docText=`> ${raw}\n> *[[A]]*`,view={file:{path:"Compose/B.md"},containerEl:{ownerDocument:{},contains:n=>n===anchor},editor:{
        getSelection:()=>raw,getValue:()=>docText,getCursor:which=>({line:0,ch:which==="from"?2:2+raw.length}),posToOffset:p=>p.ch}};
    const doc={getSelection:()=>({anchorNode:anchor,toString:()=>raw})};view.containerEl.ownerDocument=doc;
    p.app.workspace={getActiveViewOfType:()=>view,getLeavesOfType:()=>[{view}]};p.registerDomEvent=(_doc,_type,fn)=>{handler=fn;};p.hookDocument(doc);
    handler({target:{closest:()=>null}});assert.equal(p.copy.attributed,true);assert.equal(p.copy.path,"Compose/B.md");
});
await test("未知来源保持原生粘贴，异步匹配只补 Wiki 链接，不替换引用正文",async()=>{
    const p=plugin(),raw="这是一段从其他地方复制的长文字，库内有原文时也能补上来源。",e=editor("> "),evt=pasteEvent(raw);
    p.lookup=async()=>[{path:"Books/回退来源.md"}];p.onPaste(evt,e,{file:{path:"Compose/目标.md"}});
    assert.equal(evt.defaultPrevented,false);e.value+=raw;
    await new Promise(resolve=>setTimeout(resolve,15));assert.equal(e.transactions,1);assert.match(e.value,/ {2}\n> \*\[\[回退来源\]\]\*/);assert.ok(e.value.startsWith("> "+raw));assert.doesNotMatch(e.value,/\[\^quote-source-/);
});
await test("阅读选择来自非活动分栏且 copy 目标是 document 时，仍记住真正原文",()=>{
    const p=plugin(),anchor={nodeType:1,closest:()=>({})},raw="引用块补上来源，最好是自动添加wiki链接";
    const doc={getSelection:()=>({anchorNode:anchor,toString:()=>raw})};let handler,calls=0;
    const source={file:{path:"Field/春季观察.md"},containerEl:{ownerDocument:doc,contains:n=>n===anchor},editor:{getSelection:()=>""}};
    const target={file:{path:"引用测试.md"},containerEl:{ownerDocument:doc,contains:()=>false},editor:{getSelection:()=>""}};
    p.app.workspace={getActiveViewOfType:()=>target,getLeavesOfType:()=>[{view:target},{view:source}]};
    p.registerDomEvent=(_doc,_type,fn)=>{calls++;handler=fn;};p.hookDocument(doc);p.hookDocument(doc);
    assert.equal(calls,1);handler({target:doc});assert.equal(p.copy.path,source.file.path);
    const e=editor("> "),evt=pasteEvent(raw);p.onPaste(evt,e,{file:target.file});
    assert.equal(evt.defaultPrevented,true);assert.match(e.value,/ {2}\n> \*\[\[春季观察\]\]\*/);assert.equal(p.reads,0);
});
await test("历史引用问题的固定样例接受粘贴并匹配完整来源，不依赖用户测试笔记",()=>{
    const quotes=[
        "引用块补上来源，最好是自动添加wiki链接",
        "春天的第一场雨后，观察站的记录员在河边发现了刚刚萌芽的野花，连续三天记录花瓣颜色和气温。",
    ];
    const paths=["Field/春季观察.md","Library/花期.md"];
    const candidates=paths.map((p,i)=>({path:p,content:quotes[i]}));
    for(const raw of quotes){assert.ok(core.quotePaste("> ",2,2,raw));assert.equal(core.matches(raw,candidates).length,1);}
});
await test("加载时覆盖已存在的弹出窗口，检查命令报告版本与复制来源",async()=>{
    const p=plugin(),popout={getSelection:()=>null},events={},commands=[];let documents=0;
    p.manifest={version:"0.5.0"};p.app.workspace={getActiveViewOfType:()=>null,getLeavesOfType:()=>[{view:{containerEl:{ownerDocument:popout}}}],on:(name,fn)=>{events[name]=fn;return {};}};
    p.app.vault.on=()=>({});p.registerDomEvent=()=>documents++;p.addCommand=command=>commands.push(command);
    await p.onload();assert.equal(documents,2);events["window-open"](null,{document:popout});assert.equal(documents,2);
    const status=commands.find(c=>c.id==="check-status");assert.match(status.name,/Check status/);status.callback();assert.match(notices.at(-1),/Quote Source Links 0\.5\.0 loaded/);
    p.copy={text:"复制",path:"Books/来源.md"};status.callback();assert.doesNotMatch(notices.at(-1),/来源.md/);assert.match(notices.at(-1),/Vault copy source remembered/);p.onunload();
});
await test("同笔记复制引用静默跳过，即使别的笔记也有相同原文也不查来源",async()=>{
    const p=plugin(),raw="同一篇文章内复制的长引用，即使它也出现在其他笔记中，也不用标来源。",target="Compose/当前文章.md",e=editor("> "),evt=pasteEvent(raw);
    p.copy={text:core.normalize(raw),path:target};
    p.app.vault.getMarkdownFiles=()=>[{path:"Books/重复原文.md",stat:{mtime:1,size:100}}];
    p.app.vault.cachedRead=async()=>{p.reads++;return raw;};
    p.onPaste(evt,e,{file:{path:target}});assert.equal(evt.defaultPrevented,false);assert.equal(p.pending,undefined);
    e.value+=raw;await new Promise(resolve=>setTimeout(resolve,15));
    assert.equal(e.transactions,0);assert.equal(p.reads,0);assert.equal(e.value,"> "+raw);
    assert.deepEqual(Array.from(await p.lookup(raw,target)),[]);assert.equal(p.reads,0);
});
await test("来源装饰只识别独立 Wiki 来源行；普通斜体、正文链接、代码、YAML不变",()=>{
    const doc='---\nexample: |\n  > *[[YAML]]*\n---\n> 普通 *斜体*\n> 正文 *[[内联]]*\n> *[[来源]]*\n\n*[[正文]]*\n```md\n> *[[代码]]*\n```\n> ```md\n> *[[引用代码]]*\n> ```\n>     *[[缩进代码]]*\n> *[[另一来源]]*';
    const lines=core.sourceLines(doc);assert.equal(lines.length,2);
    assert.equal(doc.slice(lines[0].contentFrom,lines[0].contentTo),'*[[来源]]*');
    assert.equal(doc.slice(lines[1].contentFrom,lines[1].contentTo),'*[[另一来源]]*');
});
await test("来源装饰保留CRLF偏移和中文文本，不因前面未闭合引用代码块漏掉下一引用",()=>{
    const doc='> ```md\r\n> 示例\r\n\r\n> 中文引文\r\n> *[[来源😀]]*\r\n';
    const lines=core.sourceLines(doc);assert.equal(lines.length,1);
    assert.equal(doc.slice(lines[0].contentFrom,lines[0].contentTo),'*[[来源😀]]*');
});
await test("多来源需要选择，取消不写入",()=>{
    const p=plugin(),files=[{path:"Z/a.md"},{path:"A/b.md"}];
    let selected,accept;
    p.pick=(rows,prompt,fn)=>{assert.equal(rows[0].path,"A/b.md");accept=fn};
    p.offer(files,file=>selected=file);
    assert.equal(selected,undefined);assert.equal(files[0].path,"Z/a.md");
    accept(files[0]);assert.equal(selected.path,"Z/a.md");
});
await test("关闭搜索不枚举库，目录按路径边界匹配",async()=>{
    const p=plugin(),raw="long example matching a single folder";
    p.app.vault.getMarkdownFiles=()=>{throw Error("unexpected scan")};
    assert.equal((await p.lookup(raw,"a.md")).length,0);
    p.saveData=async data=>{assert.equal(data.folders[0],"Ref")};
    await p.setFolders(["Ref"]);
    p.app.vault.getMarkdownFiles=()=>["Ref/sub/a.md","Ref2/b.md"].map(path=>({path,stat:{size:10,mtime:1}}));
    p.app.vault.cachedRead=async f=>{assert.equal(f.path,"Ref/sub/a.md");return raw};
    assert.equal((await p.lookup(raw,"a.md")).length,1);
});
await test("重名笔记采用可解析路径，错误解析拒绝写入",()=>{
    const p=plugin(),path="Ref/Entry.md";
    p.app.vault.getAbstractFileByPath=()=>({path,extension:"md"});
    p.app.metadataCache={fileToLinktext:()=>"Ref/Entry",getFirstLinkpathDest:()=>({path})};
    assert.equal(p.sourceLink(path,"Here.md"),"[[Ref/Entry|Entry]]");
    p.app.metadataCache.getFirstLinkpathDest=()=>({path:"Other/Entry.md"});
    assert.throws(()=>p.sourceLink(path,"Here.md"));
});
await test("设置页可渲染并移除补充搜索目录，目录规范化去重",async()=>{
    assert.deepEqual(core.normalizeFolders(["/Ref/","Notes","Ref","","/"]),["Notes","Ref"]);
    const p=plugin();
    p.manifest={version:"0.5.0"};
    p.loadData=async()=>({folders:["/Books/","Notes","Books"]});
    p.saveData=async()=>{};
    p.app.workspace={getActiveViewOfType:()=>null,getLeavesOfType:()=>[],on:()=>({})};
    p.app.vault.on=()=>({});
    await p.onload();
    assert.deepEqual(Array.from(p.folders),["Books","Notes"]);
    assert.ok(p.settingTab);
    p.settingTab.display();
    const removeButtons=p.settingTab.containerEl.items.flatMap(i=>i.buttons).filter(b=>b.text==="Remove");
    assert.equal(removeButtons.length,2);
    await removeButtons[0].cb();
    assert.deepEqual(Array.from(p.folders),["Notes"]);
    p.onunload();
});
console.log(`${passed} quote-source tests passed`);
})().catch(e=>{console.error(e);process.exitCode=1;});
