import type { HistoryEntry } from './graph';

export function pendingRestaurantSearch(history:HistoryEntry[]):{dish:string;excludedRestaurant?:string}|null {
  const last=history.at(-1);if(last?.role!=='assistant'||!last.content.includes('?'))return null;
  const question=last.content;
  const clarified=question.match(/\bsearch\s+for\s+([^?.!]{2,80}?)\s+at\s+restaurants\s+other\s+than\s+([^?.!]{1,80})\?/i);
  if(clarified){const dish=clarified[1].trim(),excludedRestaurant=clarified[2].trim();return /^[\p{L}\p{N} '\-]+$/u.test(dish)?{dish,excludedRestaurant}:null;}
  const match=question.match(/\b(?:search|look)\s+for\s+(?:a\s+)?(?:different|another|other)\s+restaurants?\s+(?:that|which)\s+(?:offers?|serves?|has)\s+([^?.!]{2,80})\?/i)
    ??question.match(/\b(?:search|look)\s+(?:for\s+)?(?:other|different|another)\s+restaurants?\s+for\s+([^?.!]{2,80})\?/i);
  const dish=match?.[1]?.trim();if(!dish||!/^[\p{L}\p{N} '\-]+$/u.test(dish))return null;
  const excludedRestaurant=question.match(/^([^.!?]{1,80}?)\s+(?:does not|doesn't)\s+(?:serve|offer)\b/i)?.[1]?.trim();
  return {dish,...(excludedRestaurant?{excludedRestaurant}:{})};
}

export function searchAnswer(text:string):'yes'|'no'|'ambiguous'|'other' {
  const value=text.trim().toLowerCase().replace(/[.!?]+$/,'').trim();
  if(/^(?:yes|yeah|yep|yup|sure|ok|okay|please|go ahead|sounds good)(?:\s+(?:yes|yeah|sure|please|okay|ok|go ahead))*$/.test(value))return 'yes';
  if(/^(?:no|nope|nah|not now|no thanks|no thank you)$/.test(value))return 'no';
  if(/^(?:maybe|not sure|unsure|hmm+|i don't know|i dont know|i am not sure)$/.test(value))return 'ambiguous';
  return 'other';
}
