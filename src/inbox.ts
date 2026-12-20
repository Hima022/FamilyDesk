export const categories = [
 {id:"gov",name:"Government jobs",short:"Govt jobs",emoji:"🏛️",color:"blue",description:"Public sector & notifications"},
 {id:"private",name:"Private jobs",short:"Private jobs",emoji:"💼",color:"violet",description:"Company openings & referrals"},
 {id:"exams",name:"Exams",short:"Exams",emoji:"📝",color:"amber",description:"Applications & preparation"},
 {id:"faith",name:"Devotional",short:"Devotional",emoji:"🙏",color:"rose",description:"Spiritual & temple updates"},
 {id:"health",name:"Health & fitness",short:"Health",emoji:"🌿",color:"green",description:"Wellbeing & exercise"},
 {id:"other",name:"Other",short:"Other",emoji:"📌",color:"slate",description:"Everything else"},
] as const;
export function categoryFor(id:string){return categories.find(c=>c.id===id)||categories[5]}
export function classify(content:string){
 const s=content.toLowerCase();
 if(/\b(temple|god|prayer|devotional|bhakti|puja|pooja|mantra|darshan|tirupati|spiritual|hanuman|shiva|vishnu|krishna|stotram)\b|దేవు|పూజ|భక్తి/.test(s))return "faith";
 if(/\b(health|fitness|workout|exercise|walking|yoga|nutrition|wellness|gym|medical|diet|doctor)\b|ఆరోగ్య/.test(s))return "health";
 if(/\b(exam|gate|admit card|hall ticket|syllabus|mock test|entrance|answer key|result|cutoff|exam date)\b|పరీక్ష/.test(s))return "exams";
 if(/\b(government|govt|psu|upsc|ssc|railway|rrb|isro|drdo|bank po|ibps|apsc|appsc|tspsc|icar|asrb|public sector|sarkari)\b|ప్రభుత్వ/.test(s))return "gov";
 if(/\b(job|hiring|recruitment|career|vacanc(y|ies)|walk-in|walk in|opening|referral|developer|internship|fresher|linkedin|software engineer|sap ariba)\b/.test(s))return "private";
 return "other";
}
export function safeLink(s:string){try{const u=new URL(s);return u.protocol==="https:"||u.protocol==="http:"?u.href:null}catch{return null}}
export function titleFrom(body:string,link:string|null,name:string|null){
 let first=body.replace(/https?:\/\/\S+/g,"").trim().split(/\n+/)[0]?.trim();
 if(first)return first.length>85?first.slice(0,82)+"…":first;
 if(name)return name;
 if(link){try{return "Link from "+new URL(link).hostname.replace(/^www\./,"")}catch{}}
 return "Shared update";
}
export type Item={id:string;sender:string;title:string;body:string;category:string;link:string|null;fileName:string|null;fileSize:number|null;createdAt:string;viewedAt:string|null};
export function dayKey(value:string|Date){return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value))}
export function dayLabel(value:string){const date=dayKey(value), today=dayKey(new Date()), yesterday=dayKey(new Date(Date.now()-86400000));return date===today?"Today":date===yesterday?"Yesterday":new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",weekday:"long",day:"numeric",month:"long"}).format(new Date(value))}
export function clock(value:string){return new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",hour:"numeric",minute:"2-digit",hour12:true}).format(new Date(value))}
export function fullDate(value:string){return new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",year:"numeric",hour:"numeric",minute:"2-digit",hour12:true}).format(new Date(value))}
export function overview(m:Item){const body=m.body.replace(/https?:\/\/\S+/g," ").replace(/\s+/g," ").trim(); if(body)return body.length>155?body.slice(0,152)+"…":body;if(m.fileName)return "Attachment: "+m.fileName;if(m.link)return "Shared link · "+new URL(m.link).hostname;return "No additional notes."}
