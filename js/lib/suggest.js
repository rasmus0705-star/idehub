import { allowedUrl } from './labels.js';
const words = text => (text.toLocaleLowerCase('da').match(/[\p{L}\p{N}]+/gu)||[]);
export function suggestProject(text, projects, links) {
  const tokens=new Set(words(text));
  const domains=[...text.matchAll(/https?:\/\/[^\s<>"']+/gi)].map(match=>allowedUrl(match[0])?.hostname.replace(/^www\./,'')).filter(Boolean);
  const candidates=projects.filter(p=>p.status!=='archived').map(project=>{
    const projectDomains=[project.status_url,project.freshness_url,...links.filter(l=>l.project_id===project.id).map(l=>l.url)]
      .map(value=>allowedUrl(value)?.hostname.replace(/^www\./,'')).filter(Boolean);
    const domainHit=domains.some(domain=>projectDomains.some(target=>domain===target||domain.endsWith('.'+target)));
    const terms=new Set(words([project.name,project.slug,...(project.keywords||[])].join(' ')).filter(word=>word.length>2));
    return {project,score:(domainHit?100:0)+[...terms].filter(word=>tokens.has(word)).length};
  }).sort((a,b)=>b.score-a.score);
  return candidates[0]?.score && candidates[0].score!==candidates[1]?.score?candidates[0].project:null;
}
