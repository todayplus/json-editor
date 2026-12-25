// 확장앱 단추나 오른쪽 메뉴를 누르면 편집기를 새 탭으로 열고, 보고 있던 탭 번호를 넘긴다.
const open = (tab, hash) => chrome.tabs.create({ url: 'editor.html' + (hash || (tab?.id >= 0 ? '#tab=' + tab.id : '')), ...(tab?.index >= 0 ? { index: tab.index + 1 } : {}) });
chrome.runtime.onInstalled.addListener(() => chrome.contextMenus.removeAll(() => {
  chrome.contextMenus.create({ id: 'page', title: 'JSON 편집기로 열기', contexts: ['page', 'selection'] });
  chrome.contextMenus.create({ id: 'link', title: '링크의 JSON을 편집기로 열기', contexts: ['link'], targetUrlPatterns: ['http://*/*', 'https://*/*'] });
}));
chrome.action.onClicked.addListener(tab => open(tab));
chrome.contextMenus.onClicked.addListener((i, tab) => open(tab, i.menuItemId === 'link' ? '#url=' + encodeURIComponent(i.linkUrl) : ''));
