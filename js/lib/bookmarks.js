import { allowedUrl, linkTypes } from './labels.js';

export function parseLinkList(text) {
  return text.split(/\r?\n/).flatMap(line => {
    const parts=line.split('|').map(value=>value.trim());
    const [title,address,type]=parts.length===1?['',parts[0],'live']:parts;
    const url=allowedUrl(address);
    return url?[{title:title||url.hostname,url:url.href,type:Object.hasOwn(linkTypes,type)?type:'live'}]:[];
  });
}

export function parseBookmarks(text) {
  const doc=new DOMParser().parseFromString(text,'text/html');
  const root=doc.querySelector('dl');
  if(!root)return [];
  function read(list){
    const folder={name:'Bogmærker',links:[],children:[]};
    for(const entry of list.children){
      if(entry.tagName!=='DT')continue;
      const name=entry.querySelector(':scope > h3');
      const nested=entry.querySelector(':scope > dl, :scope > p > dl')||(entry.nextElementSibling?.tagName==='DL'?entry.nextElementSibling:null);
      if(name&&nested){const child=read(nested);child.name=name.textContent.trim()||'Mappe';folder.children.push(child);continue;}
      const anchor=entry.querySelector(':scope > a');
      const url=allowedUrl(anchor?.getAttribute('href'));
      if(url)folder.links.push({title:anchor.textContent.trim()||url.hostname,url:url.href,type:'live'});
    }
    return folder;
  }
  return [read(root)];
}
