let region: HTMLElement | null = null;

/** 念給螢幕報讀軟體聽。畫面上已經看得到、但沒有移動焦點的變化都該說一聲 */
export function say(text: string): void {
  if (!region?.isConnected) {
    region = document.createElement('div');
    region.className = 'sr';
    region.setAttribute('role', 'status');
    document.body.append(region);
  }
  region.textContent = '';
  // 連續兩次一樣的字要先清空再填，不然不會念第二次
  setTimeout(() => region && (region.textContent = text), 60);
}
