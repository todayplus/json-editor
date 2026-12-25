"""루트의 원본(index.html, *.js, vendor.css, icons)으로 확장앱 zip과 PC용 단일 파일을 다시 만든다.
사용: python3 extension/build.py   (버전은 아래 V 한 곳과 sw.js 의 캐시 이름을 함께 올린다)"""
import os,re,json,shutil,zipfile
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
V='1.1.1'; R='.'; rd=lambda f:open(f,encoding='utf-8').read()
def wr(p,s): os.makedirs(os.path.dirname(p),exist_ok=True); open(p,'w',encoding='utf-8',newline='\n').write(s)
assert f"'json-editor-{V}'" in rd('sw.js'),'sw.js 의 캐시 이름 버전을 맞춰 주세요'
src=rd('index.html'); FONT=re.search(r'<link rel="stylesheet" href="https://cdn[^>]*>\n',src).group(0)
src=re.sub(r'<link rel="(?:manifest|icon|apple-touch-icon)"[^>]*>\n|<meta name="theme-color"[^>]*>\n','',src)
DESC=json.loads(rd('manifest.webmanifest'))['description']
JSF=['vendor','core','big','app']; code={f:rd(f+'.js') for f in JSF}
assert all('</script' not in s.lower() for s in code.values())
# 1) PC용 단일 파일
h=src.replace('<link rel="stylesheet" href="vendor.css">','<style>'+rd('vendor.css')+'</style>')
h=h.replace('<script src="vendor.js"></script>','<script>'+code['vendor']+'</script>').replace('<script src="core.js"></script>','<script id="coresrc">'+code['core']+'</script>\n<script type="text/plain" id="bigsrc">'+code['big']+'</script>').replace('<script src="app.js"></script>','<script>'+code['app']+'</script>')
assert 'src="' not in re.sub(r'<script.*?</script>','',h,flags=re.S); wr('download/json-editor.html',h)
# 3) 크롬·웨일 확장앱
eh=src.replace(FONT,'<link rel="icon" href="icons/icon-32.png">\n').replace('<claude-share></claude-share>',''); eh=re.sub(r'<meta name="claude:search"[^>]*>\n','',eh); assert not re.search(r'<script>|\son\w+="',eh)
BG="""// 확장앱 단추나 오른쪽 메뉴를 누르면 편집기를 새 탭으로 열고, 보고 있던 탭 번호를 넘긴다.
const open = (tab, hash) => chrome.tabs.create({ url: 'editor.html' + (hash || (tab?.id >= 0 ? '#tab=' + tab.id : '')), ...(tab?.index >= 0 ? { index: tab.index + 1 } : {}) });
chrome.runtime.onInstalled.addListener(() => chrome.contextMenus.removeAll(() => {
  chrome.contextMenus.create({ id: 'page', title: 'JSON 편집기로 열기', contexts: ['page', 'selection'] });
  chrome.contextMenus.create({ id: 'link', title: '링크의 JSON을 편집기로 열기', contexts: ['link'], targetUrlPatterns: ['http://*/*', 'https://*/*'] });
}));
chrome.action.onClicked.addListener(tab => open(tab));
chrome.contextMenus.onClicked.addListener((i, tab) => open(tab, i.menuItemId === 'link' ? '#url=' + encodeURIComponent(i.linkUrl) : ''));
"""
ic={str(n):f"icons/icon-{n}.png" for n in (16,32,48,128)}
man={"manifest_version":3,"name":"JSON 편집기","short_name":"JSON 편집기","version":V,"description":DESC,"icons":ic,"action":{"default_title":"JSON 편집기로 열기","default_icon":{k:ic[k] for k in ('16','32','48')}},"background":{"service_worker":"background.js"},"permissions":["activeTab","scripting","contextMenus"],"optional_host_permissions":["https://*/*","http://*/*"]}
os.makedirs(R+'/extension/dist',exist_ok=True)
for k in ('chrome','whale'):
    E=f'{R}/extension/{k}'; os.makedirs(E+'/icons',exist_ok=True); wr(E+'/editor.html',eh); wr(E+'/background.js',BG); wr(E+'/manifest.json',json.dumps(man,ensure_ascii=False,indent=2)+'\n')
    for f in ['vendor.css']+[f+'.js' for f in JSF]: shutil.copy(f,E)
    for n in (16,32,48,128): shutil.copy(f'{R}/icons/icon-{n}.png',E+'/icons')
    for nm in (f'json-editor-{k}-{V}.zip',f'json-editor-{k}.zip'):
        with zipfile.ZipFile(f'{R}/extension/dist/{nm}','w',zipfile.ZIP_DEFLATED) as z:
            for r,_,fs in os.walk(E):
                for f in sorted(fs): p=os.path.join(r,f); z.write(p,os.path.relpath(p,E))
with zipfile.ZipFile('download/json-editor-pc.zip','w',zipfile.ZIP_DEFLATED) as z: z.write('download/json-editor.html','JSON편집기.html')
print('만들었습니다:',V)
