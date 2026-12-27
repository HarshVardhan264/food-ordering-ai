import { contextualBudget } from './constraints';
import type { HistoryEntry } from './graph';

export function budgetReply(text:string,history:HistoryEntry[]):{amount:number;authorizeIncrease:boolean}|null {
  if(/\b(?:don't|do not|never)\b.{0,30}\b(?:raise|increase|change|adjust)\b/i.test(text))return null;
  const amount=contextualBudget(text,history);if(amount===undefined)return null;
  const last=history.at(-1),budgetQuestion=last?.role==='assistant'&&last.content.includes('?')&&/\b(?:budget|maximum|limit|spend)\b/i.test(last.content);
  const bare=/^\s*(?:₹|rs\.?\s*)?\d+(?:\.\d{1,2})?\s*[.!]?\s*$/i.test(text);
  const affirmative=/\b(?:yes|yeah|yah|yep|sure|okay|ok)\b/i.test(text);
  const explicit=/\b(?:raise|increase)\b.{0,50}\b(?:budget|limit|maximum)\b|\b(?:budget|limit|maximum)\b.{0,50}\b(?:raise|increase)\b/i.test(text);
  const priorUser=history.at(-2),priorQuestion=history.at(-3);
  const continuedAgreement=bare&&priorUser?.role==='user'&&/\b(?:yes|yeah|yah|yep|sure|okay|ok)\b/i.test(priorUser.content)&&priorQuestion?.role==='assistant'&&/\b(?:adjust|raise|increase)\b.{0,80}\b(?:budget|limit)\b/i.test(priorQuestion.content);
  if(!bare&&!budgetQuestion&&!/\b(?:budget|max|maximum|upt|upto|up\s+to)\b/i.test(text))return null;
  return {amount,authorizeIncrease:!!(explicit||(budgetQuestion&&affirmative&&/\b(?:adjust|raise|increase|allow)\b/i.test(last!.content))||continuedAgreement)};
}
