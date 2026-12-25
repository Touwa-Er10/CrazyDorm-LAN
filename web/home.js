const $=id=>document.getElementById(id);
const nick=$('nick'), addr=$('addr'), tip=$('tip'), create=$('create'), guest=$('guest');
try {nick.value=localStorage.getItem('nick')||'';}catch{}
const initial=tip.innerHTML;
document.body.append(langButton());
guest.onclick=()=>{
  addr.hidden=!addr.hidden;
  create.textContent=addr.hidden?tr('开房间'):tr('连接房主');
  guest.textContent=addr.hidden?tr('加入房间'):tr('返回');
  tip.innerHTML=addr.hidden?initial:tr('输入房主「叫舍友」里显示的局域网地址。');
  if(!addr.hidden)addr.focus();
};
create.onclick=()=>{
  const name=nick.value.trim()||tr('夜猫子');
  try {localStorage.setItem('nick',name);}catch{}
  if(!window.Launcher){tip.textContent=tr('请在安卓局域网版里开房或加入。');return;}
  if(addr.hidden)return Launcher.host(name);
  const ip=addr.value.trim().replace(/^http:\/\//,'').replace(/(:8123)?\/?$/,'');
  if(!/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip) || ip.split('.').length!==4 || !ip.split('.').every(n=>/^\d{1,3}$/.test(n)&&String(+n)===n&&+n<256)){
    tip.textContent=tr('地址有误，请核对房主显示的四段数字。');return;
  }
  Launcher.join(ip,name);
};
